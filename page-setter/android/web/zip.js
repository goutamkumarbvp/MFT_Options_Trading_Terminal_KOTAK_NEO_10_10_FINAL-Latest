// Zip files: a Word or Excel file is one. What nobody has changed goes into the new file just as it was in the old one.
const table = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
function crc(bytes) { let c = -1; for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ c >>> 8; return ~c >>> 0; }

const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** One file in a zip file. */
class Entry {
  constructor(name, method, sum, size, packed) { Object.assign(this, { name, method, sum, size, packed }); }

  async bytes() {
    if (this.method === 0) return this.packed;
    if (this.method !== 8) throw new Error('zip method ' + this.method);
    return through(this.packed, new DecompressionStream('deflate-raw'));
  }

  async text() {
    const b = await this.bytes(), wide = b[0] === 0xFF && b[1] === 0xFE ? 'utf-16le' : b[0] === 0xFE && b[1] === 0xFF ? 'utf-16be' : 'utf-8';
    return new TextDecoder(wide).decode(b);
  }

  static async of(name, data) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    const packed = bytes.length > 100 && !/\.(png|jpe?g|gif|webp|mp4|zip)$/i.test(name) ? await through(bytes, new CompressionStream('deflate-raw')) : bytes;
    return packed.length < bytes.length ? new Entry(name, 8, crc(bytes), bytes.length, packed) : new Entry(name, 0, crc(bytes), bytes.length, bytes);
  }
}

/** The files in a zip file, by name. Throws when it is none, or a damaged one. */
export function unzip(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), names = new TextDecoder(), all = new Map();
  let end = bytes.length - 22;
  while (end >= 0 && d.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file');
  for (let i = d.getUint32(end + 16, true), n = d.getUint16(end + 10, true); n > 0; n--) {
    if (d.getUint32(i, true) !== 0x02014b50) throw new Error('damaged zip file');
    const long = d.getUint16(i + 28, true), size = d.getUint32(i + 20, true), at = d.getUint32(i + 42, true);
    const name = names.decode(bytes.subarray(i + 46, i + 46 + long)), from = at + 30 + d.getUint16(at + 26, true) + d.getUint16(at + 28, true);
    if (from + size > bytes.length) throw new Error('damaged zip file');
    all.set(name, new Entry(name, d.getUint16(i + 10, true), d.getUint32(i + 16, true), d.getUint32(i + 24, true), bytes.subarray(from, from + size)));
    i += 46 + long + d.getUint16(i + 30, true) + d.getUint16(i + 32, true);
  }
  return all;
}

/** A zip file of these files. changed: [name, text or bytes], in the place of those with the same name, or new. */
export async function zip(old, changed) {
  const all = new Map(old);
  for (const [name, data] of changed) if (data === null) all.delete(name); else all.set(name, await Entry.of(name, data));
  const parts = [], central = [], names = new TextEncoder(), now = new Date();
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, day = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
  let at = 0;
  for (const e of all.values()) {
    const name = names.encode(e.name), local = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
    for (const [d, i] of [[local, 4], [entry, 6]]) {
      d.setUint16(i, 20, true); d.setUint16(i + 2, 0x800, true); d.setUint16(i + 4, e.method, true); d.setUint16(i + 6, time, true); d.setUint16(i + 8, day, true);
      d.setUint32(i + 10, e.sum, true); d.setUint32(i + 14, e.packed.length, true); d.setUint32(i + 18, e.size, true); d.setUint16(i + 22, name.length, true);
    }
    local.setUint32(0, 0x04034b50, true);
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint32(42, at, true);
    parts.push(new Uint8Array(local.buffer), name, e.packed); central.push(new Uint8Array(entry.buffer), name);
    at += 30 + name.length + e.packed.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, all.size, true); end.setUint16(10, all.size, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  const bytes = new Uint8Array(at + size + 22);
  let i = 0;
  for (const p of [...parts, ...central, new Uint8Array(end.buffer)]) { bytes.set(p, i); i += p.length; }
  return bytes;
}
