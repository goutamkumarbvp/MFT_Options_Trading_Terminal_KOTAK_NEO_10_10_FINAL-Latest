// A small reader for the XML in Word and Excel files. Every element knows its place in the source, so that it can be written back exactly as it was.
const names = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** The text of XML source. */
export const decode = (s) => s.includes('&') ? s.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(\w+));/g, (all, hex, n, name) => name ? names[name] ?? all : String.fromCodePoint(Math.min(0x10FFFF, hex ? parseInt(hex, 16) : +n))) : s;

/** Text as XML source, without letters that XML does not allow. */
export const encode = (s) => s.replace(/[&<>"\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? '');

export class Element {
  kids = [];                                                                    // the elements in it

  /** from, to: its place in the source; open: the end of its first tag, shut: the beginning of its last one. */
  constructor(source, name, from) { this.source = source; this.name = name; this.from = from; this.open = this.shut = this.to = from; }

  /** An attribute, or undefined. */
  get(name) {
    const s = this.source.slice(this.from, this.open);
    let i = this.name.length;
    while ((i = s.indexOf(name, i + 1)) > 0) {
      if (s.charCodeAt(i - 1) > 32) continue;
      const m = /^\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(s.slice(i + name.length));
      if (m) return decode(m[1] ?? m[2]);
    }
  }

  /** The first element in it with this name; or in the first one with the first of these names, and so on. */
  one(...names) {
    let e = this;
    for (const name of names) { e = e.kids.find((k) => k.name === name); if (!e) return; }
    return e;
  }

  all(name) { return this.kids.filter((k) => k.name === name); }

  /** All elements with one of these names, at any depth. */
  deep(...names) { return this.kids.flatMap((k) => names.includes(k.name) ? [k, ...k.deep(...names)] : k.deep(...names)); }

  get xml() { return this.source.slice(this.from, this.to); }

  /** All text in it. */
  get text() {
    const inside = this.source.slice(this.open, this.shut);
    return inside.includes('<') ? decode(inside.replace(/<!\[CDATA\[([\s\S]*?)\]\]>|<[^>]*>/g, (_, c) => c === undefined ? '' : encode(c))) : decode(inside);
  }
}

/** The root element of a source. Throws when it is cut off. */
export function parse(source) {
  const top = new Element(source, '', 0), stack = [];
  let now = top;
  for (let i = source.indexOf('<'); i >= 0;) {
    const c = source.charCodeAt(i + 1);
    let z;
    if (c === 47) {                                                             // </
      z = source.indexOf('>', i) + 1;
      now.shut = i; now.to = z; now = stack.pop();
      if (!now) throw new Error('XML: ' + source.slice(i, z));
    } else if (c === 33) z = source.startsWith('<!--', i) ? source.indexOf('-->', i) + 3 : source.startsWith('<![CDATA[', i) ? source.indexOf(']]>', i) + 3 : source.indexOf('>', i) + 1;
    else if (c === 63) z = source.indexOf('?>', i) + 2;
    else {
      z = i + 1;
      while (source.charCodeAt(z) > 32 && source.charCodeAt(z) !== 47 && source.charCodeAt(z) !== 62) z++;
      const e = new Element(source, source.slice(i + 1, z), i);
      for (let k; (k = source.charCodeAt(z)) !== 62; z++) if (k === 34 || k === 39) z = source.indexOf(k === 34 ? '"' : "'", z + 1); else if (k !== k) throw new Error('XML: cut off');
      z++;
      e.open = e.shut = e.to = z;
      now.kids.push(e);
      if (source.charCodeAt(z - 2) !== 47) { stack.push(now); now = e; }
    }
    if (z < i + 2) throw new Error('XML: cut off');
    i = source.indexOf('<', z);
  }
  if (now !== top || !top.kids.length) throw new Error('XML: cut off');
  return top.kids[0];
}
