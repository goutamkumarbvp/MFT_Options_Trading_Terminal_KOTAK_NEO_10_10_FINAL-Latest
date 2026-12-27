// The styles of a Word file.
import { join, letters, paragraph, partsOf } from './format.js';
import { encode } from './xml.js';

/** What Word takes where a file says nothing. */
const USUAL = { p: { before: 0, after: 0, lines: 12, rule: 5, left: 0, right: 0, first: 0, align: 0 }, r: { font: 'Times New Roman', size: 10, sizeBi: 10 } };

export class Styles {
  list = new Map(); normal = 'Normal'; changed = new Set(); known = new Map();

  /** root: of styles.xml, or undefined; theme: the fonts of the theme. */
  constructor(root, theme) {
    this.root = root; this.theme = theme;
    const usual = root?.one('w:docDefaults');
    this.first = { p: partsOf(usual?.one('w:pPrDefault', 'w:pPr')), r: partsOf(usual?.one('w:rPrDefault', 'w:rPr')) };
    for (const e of root?.all('w:style') ?? []) {
      const s = { id: e.get('w:styleId'), type: e.get('w:type') ?? 'paragraph', name: e.one('w:name')?.get('w:val') ?? '', based: e.one('w:basedOn')?.get('w:val'), p: partsOf(e.one('w:pPr')), r: partsOf(e.one('w:rPr')), e };
      this.list.set(s.id, s);
      if (s.type === 'paragraph' && ['1', 'true', 'on'].includes(e.get('w:default'))) this.normal = s.id;
    }
  }

  chain(id) { const all = []; for (let s = this.list.get(id); s && !all.includes(s) && all.length < 20; s = this.list.get(s.based)) all.unshift(s); return all; }

  /** How a paragraph of this style looks, in numbers, with all that it takes from other styles. table: the parts that the style of its table adds. */
  p(id = this.normal, table) {
    const key = 'p' + id;
    if (!table && this.known.has(key)) return this.known.get(key);
    const all = Object.assign({ ...USUAL.p }, paragraph(this.first.p), table && paragraph(table), ...this.chain(this.list.has(id) ? id : this.normal).map((s) => paragraph(s.p)));
    if (!table) this.known.set(key, all);
    return all;
  }

  /** The same for its letters. What no style says is undefined. */
  r(id = this.normal) {
    const key = 'r' + id;
    if (!this.known.has(key)) this.known.set(key, Object.assign({ ...USUAL.r }, letters(this.first.r, this.theme), ...this.chain(this.list.has(id) ? id : this.normal).map((s) => letters(s.r, this.theme))));
    return this.known.get(key);
  }

  /** What a style is built on: another one, or what holds in the whole file. */
  under(id) {
    const { based } = this.list.get(id);
    return this.list.has(based) && based !== id ? { p: this.p(based), r: this.r(based) } : { p: { ...USUAL.p, ...paragraph(this.first.p) }, r: { ...USUAL.r, ...letters(this.first.r, this.theme) } };
  }

  /** What a style for letters adds. */
  letters(id) { return Object.assign({}, ...this.chain(id).map((s) => letters(s.r, this.theme))); }

  named(name) { for (const s of this.list.values()) if (s.name.toLowerCase() === name && s.type === 'paragraph') return s; }

  /** title, h1, h2 or h3 when it is the style of a heading, else "". */
  role(id) { const s = this.list.get(id); return s?.name.toLowerCase() === 'title' ? 'title' : this.p(id).outline ? 'h' + Math.min(3, this.p(id).outline) : ''; }

  /** The style that Word gives a title, h1, h2, h3 or list; it is made when the file has none. */
  for(role) {
    const name = { title: 'title', h1: 'heading 1', h2: 'heading 2', h3: 'heading 3', list: 'list paragraph', body: 'normal' }[role];
    const s = role === 'body' ? this.list.get(this.normal) : this.named(name);
    if (s) return s.id;
    const id = { title: 'Title', h1: 'Heading1', h2: 'Heading2', h3: 'Heading3', list: 'ListParagraph', body: 'Normal' }[role], level = /^h(\d)/.exec(role)?.[1];
    this.list.set(id, { id, type: 'paragraph', name: name[0].toUpperCase() + name.slice(1), based: role === 'body' ? undefined : this.normal, p: level ? { outlineLvl: `<w:outlineLvl w:val="${level - 1}"/>` } : {}, r: {} });
    this.changed.add(id); this.known.clear();
    return id;
  }

  /** Changes what a style says itself. A copy is made, for a step back needs the old one. */
  set(id, p, r) {
    const s = this.list.get(id);
    if (join('p', s.p) === join('p', p) && join('r', s.r) === join('r', r)) return;
    this.list.set(id, { ...s, p, r }); this.changed.add(id); this.known.clear();
  }

  /** What has to be kept for a step back, and how it is taken again. */
  get state() { return { list: new Map(this.list), changed: new Set(this.changed) }; }
  set state(s) { this.list = new Map(s.list); this.changed = new Set(s.changed); this.known.clear(); }

  /** The new content of styles.xml, or undefined when nothing has changed. */
  get xml() {
    if (!this.changed.size) return;
    const one = (s) => {
      if (s.xml) return s.xml;                                                  // it came from another file
      const p = join('p', s.p), r = join('r', s.r), look = (p && `<w:pPr>${p}</w:pPr>`) + (r && `<w:rPr>${r}</w:rPr>`);
      if (!s.e) return `<w:style w:type="paragraph"${s.id === this.normal ? ' w:default="1"' : ''} w:styleId="${encode(s.id)}"><w:name w:val="${encode(s.name)}"/>${s.based ? `<w:basedOn w:val="${encode(s.based)}"/>` : ''}<w:qFormat/>${look}</w:style>`;
      const kids = s.e.kids.filter((k) => k.name !== 'w:pPr' && k.name !== 'w:rPr'), late = kids.findIndex((k) => /^w:(tblPr|trPr|tcPr|tblStylePr)$/.test(k.name)), at = late < 0 ? kids.length : late;
      return this.root.source.slice(s.e.from, s.e.open).replace(/\/>$/, '>') + kids.slice(0, at).map((k) => k.xml).join('') + look + kids.slice(at).map((k) => k.xml).join('') + '</w:style>';
    };
    if (!this.root) return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${[...this.list.values()].map(one).join('')}</w:styles>`;
    let out = '', at = 0;
    const { source } = this.root;
    for (const s of this.list.values()) if (s.e && this.changed.has(s.id)) { out += source.slice(at, s.e.from) + one(s); at = s.e.to; }
    return out + source.slice(at, this.root.shut) + [...this.list.values()].filter((s) => !s.e).map(one).join('') + source.slice(this.root.shut);
  }
}
