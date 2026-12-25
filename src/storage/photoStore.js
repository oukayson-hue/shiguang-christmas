/**
 * Shared Cloud Photo Store — syncs uploaded & deleted photos across
 * Computer, Phone, and all visitors via the backend `/api/photos` API.
 */

export async function fetchCloudPhotos() {
  const res = await fetch('./api/photos', { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return {
    version: data.version || 1,
    photos: (data.photos || []).map((p) => ({
      id: p.id,
      title: p.title,
      dataUrl: p.url,
      createdAt: p.createdAt,
    })),
  };
}

export async function uploadCloudPhoto({ title, dataUrl }) {
  const res = await fetch('./api/photos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, dataUrl }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return {
    version: data.version,
    photo: {
      id: data.photo.id,
      title: data.photo.title,
      dataUrl: data.photo.url,
      createdAt: data.photo.createdAt,
    },
  };
}

export async function deleteCloudPhoto(id) {
  const res = await fetch(`./api/photos/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function clearCloudPhotos() {
  const res = await fetch('./api/photos', { method: 'DELETE' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
