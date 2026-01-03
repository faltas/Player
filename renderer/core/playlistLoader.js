// core/loadPlaylist.js

export function loadPlaylist(raw) {
  if (!raw || !raw.data) {
    return [];
  }

  const row = raw.data;

  // La playlist contiene un array di items
  // Assicuriamoci che sia sempre un array valido
  const items = Array.isArray(row.items) ? row.items : [];

  return items.map(item => ({
    id: item.id,
    type: item.type,
    duration: item.duration,
    contentUrl: item.content_url
  }));
}
