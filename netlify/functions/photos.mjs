import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

const STORE_NAME = 'shiguang-photos';
const MANIFEST_KEY = '__manifest__';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      ...CORS_HEADERS,
    },
  });
}

function getPhotoStore() {
  return getStore({ name: STORE_NAME, consistency: 'strong' });
}

async function readManifest(store) {
  const data = await store.get(MANIFEST_KEY, { type: 'json' });
  if (!data || !Array.isArray(data.photos)) {
    return { version: 1, photos: [] };
  }
  return {
    version: Number(data.version) || 1,
    photos: data.photos,
  };
}

function parseImageDataUrl(dataUrl) {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  return { mime, buffer };
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);
  // Normalize path whether called at /api/photos... or /.netlify/functions/photos...
  const relPath = url.pathname
    .replace(/^\/\.netlify\/functions\/photos/, '')
    .replace(/^\/api\/photos/, '');

  const store = getPhotoStore();

  try {
    // 1) GET / — list all cloud-synced photos
    if (req.method === 'GET' && (relPath === '' || relPath === '/')) {
      const manifest = await readManifest(store);
      const photos = manifest.photos.map((p) => ({
        id: p.id,
        title: p.title,
        url: `./api/photos/${encodeURIComponent(p.id)}/image`,
        createdAt: p.createdAt,
      }));
      return jsonResponse({ version: manifest.version, photos });
    }

    // 2) GET /:id/image — serve binary photo blob directly
    const imgMatch = /^\/([^/]+)\/image$/.exec(relPath);
    if (req.method === 'GET' && imgMatch) {
      const id = decodeURIComponent(imgMatch[1]);
      if (!SAFE_ID_RE.test(id)) {
        return jsonResponse({ error: 'Invalid photo ID' }, 400);
      }
      const entry = await store.getWithMetadata(`img/${id}`, { type: 'arrayBuffer' });
      if (entry === null || !entry.data) {
        return jsonResponse({ error: 'Photo not found' }, 404);
      }
      return new Response(entry.data, {
        status: 200,
        headers: {
          'Content-Type': entry.metadata?.mime || 'image/jpeg',
          'Cache-Control': 'public, max-age=31536000, immutable',
          ...CORS_HEADERS,
        },
      });
    }

    // 3) POST / — upload 1 photo OR a batch `{ items: [{ title, dataUrl }, ...] }` to Netlify Blobs
    if (req.method === 'POST' && (relPath === '' || relPath === '/')) {
      const body = await req.json();
      const rawItems = Array.isArray(body?.items)
        ? body.items.slice(0, 12)
        : [{ title: body?.title, dataUrl: body?.dataUrl }];

      const validItems = [];
      for (const it of rawItems) {
        const title = String(it?.title || '圣诞回忆').trim().slice(0, 60) || '圣诞回忆';
        const img = parseImageDataUrl(String(it?.dataUrl || ''));
        if (img && img.buffer.length > 0) {
          const id = `p_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
          validItems.push({ id, title, mime: img.mime, buffer: img.buffer, createdAt: Date.now() });
        }
      }

      if (validItems.length === 0) {
        return jsonResponse({ error: 'Invalid image data' }, 400);
      }

      await Promise.all(
        validItems.map((it) =>
          store.set(`img/${it.id}`, it.buffer, {
            metadata: { mime: it.mime, title: it.title },
          })
        )
      );

      const manifest = await readManifest(store);
      const createdPhotos = [];
      for (const it of validItems) {
        manifest.photos.push({
          id: it.id,
          title: it.title,
          mime: it.mime,
          createdAt: it.createdAt,
        });
        createdPhotos.push({
          id: it.id,
          title: it.title,
          url: `./api/photos/${encodeURIComponent(it.id)}/image`,
          createdAt: it.createdAt,
        });
      }
      manifest.version = (manifest.version || 1) + 1;
      await store.setJSON(MANIFEST_KEY, manifest);

      return jsonResponse(
        {
          version: manifest.version,
          photo: createdPhotos[0],
          photos: createdPhotos,
        },
        201
      );
    }

    // 4) DELETE /:id — remove a single photo
    const delMatch = /^\/([^/]+)$/.exec(relPath);
    if (req.method === 'DELETE' && delMatch) {
      const id = decodeURIComponent(delMatch[1]);
      if (!SAFE_ID_RE.test(id)) {
        return jsonResponse({ error: 'Invalid photo ID' }, 400);
      }
      const manifest = await readManifest(store);
      const idx = manifest.photos.findIndex((p) => p.id === id);
      if (idx !== -1) {
        manifest.photos.splice(idx, 1);
        manifest.version = (manifest.version || 1) + 1;
        await store.delete(`img/${id}`);
        await store.setJSON(MANIFEST_KEY, manifest);
      }
      return jsonResponse({ ok: true, version: manifest.version });
    }

    // 5) DELETE / — clear all photos
    if (req.method === 'DELETE' && (relPath === '' || relPath === '/')) {
      const manifest = await readManifest(store);
      await Promise.all(manifest.photos.map((p) => store.delete(`img/${p.id}`)));
      manifest.photos = [];
      manifest.version = (manifest.version || 1) + 1;
      await store.setJSON(MANIFEST_KEY, manifest);
      return jsonResponse({ ok: true, version: manifest.version });
    }

    return jsonResponse({ error: 'Method not allowed' }, 405);
  } catch (err) {
    console.error('Netlify photos function error:', err);
    return jsonResponse({ error: err?.message || 'Server error' }, 500);
  }
};
