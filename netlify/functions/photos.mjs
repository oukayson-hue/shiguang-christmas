import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

const STORE_NAME = 'shiguang-photos';
const TITLES_CACHE_KEY = '__titles__';
const LEGACY_MANIFEST_KEY = '__manifest__';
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

function parseCreatedAtFromId(id) {
  // IDs follow `p_<timestampBase36>_<hex>`
  const parts = String(id).split('_');
  if (parts.length >= 2) {
    const parsed = parseInt(parts[1], 36);
    if (Number.isFinite(parsed) && parsed > 1_500_000_000_000) {
      return parsed;
    }
  }
  return 0;
}

function parseImageDataUrl(dataUrl) {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  return { mime, buffer };
}

/**
 * Race-free, authoritative photo listing built directly from `store.list({ prefix: 'img/' })`.
 * Every photo is stored as its own immutable blob key `img/<id>` with metadata `{ mime, title, createdAt }`,
 * so concurrent uploads from multiple devices can NEVER overwrite or drop each other's photos.
 */
async function listAuthoritativePhotos(store) {
  const [{ blobs }, titlesCache, legacyManifest] = await Promise.all([
    store.list({ prefix: 'img/' }),
    store.get(TITLES_CACHE_KEY, { type: 'json' }).catch(() => null),
    store.get(LEGACY_MANIFEST_KEY, { type: 'json' }).catch(() => null),
  ]);

  const titleMap = Object.assign({}, titlesCache || {});
  if (legacyManifest && Array.isArray(legacyManifest.photos)) {
    for (const p of legacyManifest.photos) {
      if (p?.id && !titleMap[p.id]) {
        titleMap[p.id] = {
          title: p.title || '圣诞回忆',
          createdAt: p.createdAt || parseCreatedAtFromId(p.id),
        };
      }
    }
  }

  const ids = blobs
    .map((b) => b.key.replace(/^img\//, ''))
    .filter((id) => SAFE_ID_RE.test(id));

  // Hydrate metadata for any recovered or newly uploaded blobs missing from titleMap
  const missingIds = ids.filter((id) => !titleMap[id]);
  let cacheDirty = false;

  if (missingIds.length > 0) {
    const CONCURRENCY = 20;
    for (let i = 0; i < missingIds.length; i += CONCURRENCY) {
      const chunk = missingIds.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map(async (id) => {
          try {
            const meta = await store.getMetadata(`img/${id}`);
            titleMap[id] = {
              title: meta?.metadata?.title || '圣诞回忆',
              createdAt: Number(meta?.metadata?.createdAt) || parseCreatedAtFromId(id) || Date.now(),
            };
          } catch {
            titleMap[id] = {
              title: '圣诞回忆',
              createdAt: parseCreatedAtFromId(id) || 0,
            };
          }
        })
      );
    }
    cacheDirty = true;
  }

  // Prune stale deleted IDs from cache
  const idSet = new Set(ids);
  for (const cachedId of Object.keys(titleMap)) {
    if (!idSet.has(cachedId)) {
      delete titleMap[cachedId];
      cacheDirty = true;
    }
  }

  if (cacheDirty) {
    // Non-critical performance cache; even if raced, `store.list` stays 100% authoritative
    await store.setJSON(TITLES_CACHE_KEY, titleMap).catch(() => {});
  }

  const photos = ids
    .map((id) => ({
      id,
      title: titleMap[id]?.title || '圣诞回忆',
      url: `./api/photos/${encodeURIComponent(id)}/image`,
      createdAt: Number(titleMap[id]?.createdAt) || parseCreatedAtFromId(id) || 0,
    }))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  const version = crypto
    .createHash('sha1')
    .update(photos.map((p) => p.id).join(','))
    .digest('hex')
    .slice(0, 12);

  return { version, photos };
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);
  const relPath = url.pathname
    .replace(/^\/\.netlify\/functions\/photos/, '')
    .replace(/^\/api\/photos/, '');

  const store = getPhotoStore();

  try {
    // 1) GET / — list all cloud-synced photos directly from authoritative blob keys
    if (req.method === 'GET' && (relPath === '' || relPath === '/')) {
      const result = await listAuthoritativePhotos(store);
      return jsonResponse(result);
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

    // 3) POST / — upload 1 photo OR a batch `{ items: [{ title, dataUrl }, ...] }` atomically per photo
    if (req.method === 'POST' && (relPath === '' || relPath === '/')) {
      const body = await req.json();
      const rawItems = Array.isArray(body?.items)
        ? body.items.slice(0, 12)
        : [{ title: body?.title, dataUrl: body?.dataUrl }];

      const baseNow = Date.now();
      const validItems = [];
      for (let i = 0; i < rawItems.length; i++) {
        const it = rawItems[i];
        const title = String(it?.title || '圣诞回忆').trim().slice(0, 60) || '圣诞回忆';
        const img = parseImageDataUrl(String(it?.dataUrl || ''));
        if (img && img.buffer.length > 0) {
          const createdAt = baseNow + i;
          const id = `p_${createdAt.toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
          validItems.push({ id, title, mime: img.mime, buffer: img.buffer, createdAt });
        }
      }

      if (validItems.length === 0) {
        return jsonResponse({ error: 'Invalid image data' }, 400);
      }

      // Write each photo to its own isolated blob key — zero shared manifest lock/race!
      await Promise.all(
        validItems.map((it) =>
          store.set(`img/${it.id}`, it.buffer, {
            metadata: { mime: it.mime, title: it.title, createdAt: it.createdAt },
          })
        )
      );

      const createdPhotos = validItems.map((it) => ({
        id: it.id,
        title: it.title,
        url: `./api/photos/${encodeURIComponent(it.id)}/image`,
        createdAt: it.createdAt,
      }));

      // Return current authoritative version so clients stay cleanly synced
      const { version } = await listAuthoritativePhotos(store);

      return jsonResponse(
        {
          version,
          photo: createdPhotos[0],
          photos: createdPhotos,
        },
        201
      );
    }

    // 4) DELETE /:id — remove a single photo blob cleanly
    const delMatch = /^\/([^/]+)$/.exec(relPath);
    if (req.method === 'DELETE' && delMatch) {
      const id = decodeURIComponent(delMatch[1]);
      if (!SAFE_ID_RE.test(id)) {
        return jsonResponse({ error: 'Invalid photo ID' }, 400);
      }
      await store.delete(`img/${id}`);
      const { version } = await listAuthoritativePhotos(store);
      return jsonResponse({ ok: true, version });
    }

    // 5) DELETE / — clear all photo blobs
    if (req.method === 'DELETE' && (relPath === '' || relPath === '/')) {
      const { blobs } = await store.list({ prefix: 'img/' });
      const CONCURRENCY = 20;
      for (let i = 0; i < blobs.length; i += CONCURRENCY) {
        const chunk = blobs.slice(i, i + CONCURRENCY);
        await Promise.all(chunk.map((b) => store.delete(b.key)));
      }
      await Promise.all([
        store.delete(TITLES_CACHE_KEY).catch(() => {}),
        store.delete(LEGACY_MANIFEST_KEY).catch(() => {}),
      ]);
      const { version } = await listAuthoritativePhotos(store);
      return jsonResponse({ ok: true, version });
    }

    return jsonResponse({ error: 'Method not allowed' }, 405);
  } catch (err) {
    console.error('Netlify photos function error:', err);
    return jsonResponse({ error: err?.message || 'Server error' }, 500);
  }
};
