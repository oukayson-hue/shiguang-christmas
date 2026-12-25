import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB per uploaded photo
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

export function getPhotoDataDir() {
  if (process.env.PHOTO_DATA_DIR) return process.env.PHOTO_DATA_DIR;
  if (fs.existsSync('/data')) return '/data/photos';
  return path.resolve(process.cwd(), '.local-photos');
}

function ensureStorageDir() {
  const dir = getPhotoDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getManifestPath() {
  return path.join(ensureStorageDir(), 'manifest.json');
}

function readManifest() {
  const manifestPath = getManifestPath();
  if (!fs.existsSync(manifestPath)) {
    return { version: 1, photos: [] };
  }
  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.photos)) {
      return { version: 1, photos: [] };
    }
    return {
      version: Number(parsed.version) || 1,
      photos: parsed.photos,
    };
  } catch {
    return { version: 1, photos: [] };
  }
}

function writeManifest(manifest) {
  const manifestPath = getManifestPath();
  const tmpPath = `${manifestPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(tmpPath, manifestPath);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseImageDataUrl(dataUrl) {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  return { mime, ext, buffer };
}

/**
 * Handles all `/api/photos` routes cleanly (shared by Vite dev server & Node production server).
 * Returns true if the request was handled, false otherwise.
 */
export async function handlePhotoApi(req, res) {
  const urlObj = new URL(req.url, 'http://localhost');
  const pathname = urlObj.pathname;

  if (!pathname.startsWith('/api/photos')) {
    return false;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return true;
  }

  // 1) GET /api/photos — list all synced photos
  if (req.method === 'GET' && pathname === '/api/photos') {
    const manifest = readManifest();
    const photos = manifest.photos.map((p) => ({
      id: p.id,
      title: p.title,
      url: `./api/photos/${encodeURIComponent(p.id)}/image`,
      createdAt: p.createdAt,
    }));
    sendJson(res, 200, { version: manifest.version, photos });
    return true;
  }

  // 2) GET /api/photos/:id/image — serve binary photo file directly
  const imageMatch = /^\/api\/photos\/([^/]+)\/image$/.exec(pathname);
  if (req.method === 'GET' && imageMatch) {
    const id = decodeURIComponent(imageMatch[1]);
    if (!SAFE_ID_RE.test(id)) {
      sendJson(res, 400, { error: 'Invalid photo ID' });
      return true;
    }
    const manifest = readManifest();
    const record = manifest.photos.find((p) => p.id === id);
    if (!record) {
      sendJson(res, 404, { error: 'Photo not found' });
      return true;
    }
    const filePath = path.join(ensureStorageDir(), `${record.id}.${record.ext || 'jpg'}`);
    if (!fs.existsSync(filePath)) {
      sendJson(res, 404, { error: 'Image file missing' });
      return true;
    }
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      'Content-Type': record.mime || 'image/jpeg',
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  }

  // 3) POST /api/photos — upload 1 photo OR a batch `{ items: [{ title, dataUrl }, ...] }`
  if (req.method === 'POST' && pathname === '/api/photos') {
    try {
      const rawBody = await readRequestBody(req);
      const parsed = JSON.parse(rawBody || '{}');
      const rawItems = Array.isArray(parsed.items)
        ? parsed.items.slice(0, 12)
        : [{ title: parsed.title, dataUrl: parsed.dataUrl }];

      const dir = ensureStorageDir();
      const manifest = readManifest();
      const createdPhotos = [];

      for (const it of rawItems) {
        const title = String(it?.title || '圣诞回忆').trim().slice(0, 60) || '圣诞回忆';
        const img = parseImageDataUrl(String(it?.dataUrl || ''));
        if (!img || img.buffer.length === 0) continue;

        const id = `p_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
        const filePath = path.join(dir, `${id}.${img.ext}`);
        fs.writeFileSync(filePath, img.buffer);

        const record = {
          id,
          title,
          mime: img.mime,
          ext: img.ext,
          createdAt: Date.now(),
        };
        manifest.photos.push(record);
        createdPhotos.push({
          id: record.id,
          title: record.title,
          url: `./api/photos/${encodeURIComponent(record.id)}/image`,
          createdAt: record.createdAt,
        });
      }

      if (createdPhotos.length === 0) {
        sendJson(res, 400, { error: 'Invalid image data' });
        return true;
      }

      manifest.version = (manifest.version || 1) + 1;
      writeManifest(manifest);

      sendJson(res, 201, {
        version: manifest.version,
        photo: createdPhotos[0],
        photos: createdPhotos,
      });
    } catch (err) {
      const status = err?.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      sendJson(res, status, { error: err?.message || 'Upload failed' });
    }
    return true;
  }

  // 4) DELETE /api/photos/:id — delete a single photo across all devices
  const deleteMatch = /^\/api\/photos\/([^/]+)$/.exec(pathname);
  if (req.method === 'DELETE' && deleteMatch) {
    const id = decodeURIComponent(deleteMatch[1]);
    if (!SAFE_ID_RE.test(id)) {
      sendJson(res, 400, { error: 'Invalid photo ID' });
      return true;
    }
    const manifest = readManifest();
    const idx = manifest.photos.findIndex((p) => p.id === id);
    if (idx !== -1) {
      const [removed] = manifest.photos.splice(idx, 1);
      const filePath = path.join(ensureStorageDir(), `${removed.id}.${removed.ext || 'jpg'}`);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      manifest.version = (manifest.version || 1) + 1;
      writeManifest(manifest);
    }
    sendJson(res, 200, { ok: true, version: manifest.version });
    return true;
  }

  // 5) DELETE /api/photos — clear all photos across all devices
  if (req.method === 'DELETE' && pathname === '/api/photos') {
    const manifest = readManifest();
    const dir = ensureStorageDir();
    for (const p of manifest.photos) {
      const filePath = path.join(dir, `${p.id}.${p.ext || 'jpg'}`);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    manifest.photos = [];
    manifest.version = (manifest.version || 1) + 1;
    writeManifest(manifest);
    sendJson(res, 200, { ok: true, version: manifest.version });
    return true;
  }

  sendJson(res, 405, { error: 'Method not allowed' });
  return true;
}
