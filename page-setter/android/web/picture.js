// Photos for the page.
const MOST = 2400;                                                              // px; more than that nobody sees on paper

/** A photo as a Word file takes it: { bytes, kind, wide, high }, its size in pt. One of a camera is made smaller and turned upright; undefined when it is none. */
export async function photo(blob) {
  const map = await createImageBitmap(blob).catch(() => undefined);
  if (!map) return;
  const by = Math.min(1, MOST / Math.max(map.width, map.height)), wide = Math.round(map.width * by), high = Math.round(map.height * by), kind = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif' }[blob.type];
  const turned = kind === 'jpeg' && new TextDecoder('latin1').decode(await blob.slice(0, 4096).arrayBuffer()).includes('Exif\0\0');
  const size = { wide: wide * 0.75, high: high * 0.75 };
  if (kind && by === 1 && !turned) { map.close(); return { bytes: new Uint8Array(await blob.arrayBuffer()), kind, ...size }; }
  const c = new OffscreenCanvas(wide, high), type = kind === 'jpeg' || wide * high > 1e6 ? 'image/jpeg' : 'image/png', to = c.getContext('2d', { alpha: type === 'image/png' });
  if (type === 'image/jpeg') { to.fillStyle = '#fff'; to.fillRect(0, 0, wide, high); }
  to.drawImage(map, 0, 0, wide, high); map.close();
  return { bytes: new Uint8Array(await (await c.convertToBlob({ type, quality: 0.9 })).arrayBuffer()), kind: type.slice(6), ...size };
}
