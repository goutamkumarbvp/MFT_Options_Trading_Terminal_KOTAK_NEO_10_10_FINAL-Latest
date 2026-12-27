// Reads a Word file, and gives its text as HTML for the page.
// Every paragraph and table is one block. data-k: where its XML is kept, so that an unchanged one is written back just as it was; data-s: its style; data-p: the number of its
// own format; data-num and data-lv: its list and the level there; data-sect: a section ends with it. Letters: <b> <i> <u> <s> <sup> <sub> <a>, and data-r for the number of any
// other format. What a page cannot show or change is kept as it is: data-x is the number of its XML.
import { ink, lines } from './change.js';
import { Formats, attribute, border, join, letters, lettersCss, paragraph, paragraphCss, partsOf } from './format.js';
import { Lists, sign } from './lists.js';
import { CM } from './plan.js';
import { Styles } from './styles.js';
import { decode, encode, parse } from './xml.js';
import { unzip, zip } from './zip.js';

export const EMU = 12700;                                                       // in one pt
export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', TOP = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
const chip = (n, text, more = '') => `<span class="x" contenteditable="false" data-x="${n}"${more}>${text}</span>`;
const pt = (n) => Math.round(n * 100) / 100 + 'pt';

/** The name of a file that a relationship of another file points to. */
export function resolve(from, target) {
  if (target.startsWith('/')) return target.slice(1);
  const path = from.split('/').slice(0, -1);
  for (const part of target.split('/')) if (part === '..') path.pop(); else if (part !== '.') path.push(part);
  return path.join('/');
}

export class WordFile {
  raw = [''];                                                                   // XML that is kept as it is
  source = new Map();                                                           // the XML of each block when the file was opened, by its key
  sections = [];                                                                // those that end in the text; the last one, or the only one, is in last
  edges = {};                                                                   // the headers and footers, by the number of their relationship
  notes = {}; fields = []; keys = 0; ends = 0;
  added = new Map();                                                            // the pictures that were put in here

  /** A new, empty document. */
  static async blank() {
    const side = (n) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`, table = '<w:style w:type="table" ', cells = [['top', 0], ['left', 108], ['bottom', 0], ['right', 108]].map(([n, w]) => `<w:${n} w:w="${w}" w:type="dxa"/>`).join('');
    const part = (name, type) => `<Override PartName="/word/${name}.xml" ContentType="${TYPE}${type}+xml"/>`, rel = (id, type, target) => `<Relationship Id="rId${id}" Type="${REL}/${type}" Target="${target}"/>`, rels = (all) => `${TOP}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all}</Relationships>`;
    return WordFile.open(await zip([], [
      ['[Content_Types].xml', `${TOP}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('document', 'document.main')}${part('styles', 'styles')}${part('settings', 'settings')}</Types>`],
      ['_rels/.rels', rels(rel(1, 'officeDocument', 'word/document.xml'))], ['word/_rels/document.xml.rels', rels(rel(1, 'styles', 'styles.xml') + rel(2, 'settings', 'settings.xml'))],
      ['word/document.xml', `${TOP}<w:document xmlns:w="${W}" xmlns:r="${REL}"><w:body><w:p/><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`],
      ['word/settings.xml', `${TOP}<w:settings xmlns:w="${W}"><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`],
      ['word/styles.xml', `${TOP}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Mangal"/><w:lang w:val="en-IN" w:eastAsia="en-US" w:bidi="hi-IN"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>${table}w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar>${cells}</w:tblCellMar></w:tblPr></w:style>${table}w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side).join('')}</w:tblBorders></w:tblPr></w:style></w:styles>`],
    ]));
  }

  /** Opens a file. Throws when it is none that Word made after 2003. */
  static async open(bytes) {
    const w = new WordFile();
    w.files = unzip(bytes);
    const top = await w.relations('');
    w.main = Object.values(top).find((r) => /\/officeDocument$/.test(r.type))?.target ?? 'word/document.xml';
    if (!w.files.has(w.main)) throw new Error('no document in this file');
    const [text, rels] = await Promise.all([w.xml(w.main), w.relations(w.main)]);
    w.rels = w.links = rels;
    const part = async (type) => { const r = Object.values(rels).find((r) => r.type.endsWith('/' + type)); return r && !r.outside && w.files.has(r.target) ? { name: r.target, root: await w.xml(r.target).catch(() => undefined) } : {}; };
    const [styles, numbering, settings, theme, foot, end] = await Promise.all(['styles', 'numbering', 'settings', 'theme', 'footnotes', 'endnotes'].map(part));
    w.names = { styles: styles.name, numbering: numbering.name, settings: settings.name };
    w.theme = fonts(theme.root);
    w.styles = new Styles(styles.root, w.theme); w.lists = new Lists(numbering.root, w.theme); w.settings = settings.root;
    w.vars = new Map(settings.root?.one('w:docVars')?.all('w:docVar').map((v) => [v.get('w:name'), v.get('w:val')]));
    for (const [kind, root] of [['footnote', foot.root], ['endnote', end.root]]) for (const n of root?.kids ?? []) w.notes[kind + n.get('w:id')] = n.all('w:p').map((p) => p.deep('w:t').map((t) => t.text).join('')).join('\n').trim();
    w.formats();
    w.root = text; w.body = text.one('w:body');
    if (!w.body) throw new Error('no text in this file');
    w.last = w.section(w.body.one('w:sectPr'));
    for (const e of w.body.deep('w:sectPr')) if (e.from !== w.body.one('w:sectPr')?.from) w.sections.push(w.section(e));
    for (const id in rels) if (/\/(header|footer)$/.test(rels[id].type) && w.files.has(rels[id].target)) w.edges[id] = await w.edge(rels[id].target);
    w.tracked = w.settings?.one('w:trackRevisions') !== undefined;
    w.locked = ['1', 'true', 'on'].includes(w.settings?.one('w:documentProtection')?.get('w:enforcement'));
    return w;
  }

  /** The formats that paragraphs and letters in this document have. */
  formats() {
    this.p = new Formats('p', paragraph, lines, paragraphCss);
    this.r = new Formats('r', (all) => ({ ...(all.rStyle ? this.styles.letters(attribute(all.rStyle, 'val')) : {}), ...letters(all, this.theme) }), ink, lettersCss);
  }

  /** What belongs to the document beside its text: kept for a step back. Sections, headers and footers are never changed, only replaced by new ones. */
  get state() { const { list, changed } = this.styles.state; return { list, changed, sections: [...this.sections], last: this.last, edges: new Map(Object.entries(this.edges)), vars: new Map(this.vars), varied: this.varied, plain: this.plain }; }
  set state({ list, changed, sections, last, edges, vars, varied, plain }) { this.styles.state = { list, changed }; Object.assign(this, { sections: [...sections], last, edges: Object.fromEntries(edges), vars: new Map(vars), varied, plain }); }

  async xml(name) {
    let s = await this.files.get(name).text();
    const other = /xmlns:(\w+)="http:\/\/(?:schemas\.openxmlformats\.org|purl\.oclc\.org\/ooxml)\/wordprocessingml\/(?:2006\/)?main"/.exec(s)?.[1];
    if (other && other !== 'w') s = s.replace(new RegExp(`(</?|\\s|xmlns:)${other}(?=:|=)`, 'g'), '$1w');
    return parse(s);
  }

  /** What a file in the package points to: { id: { type, target, outside } }. */
  async relations(name) {
    const path = name.split('/'), file = [...path.slice(0, -1), '_rels', path.at(-1) + '.rels'].join('/'), all = {};
    if (this.files.has(file)) for (const r of parse(await this.files.get(file).text()).kids) { const outside = r.get('TargetMode') === 'External'; all[r.get('Id')] = { type: r.get('Type'), target: outside ? r.get('Target') : resolve(name, r.get('Target')), outside }; }
    return all;
  }

  /** A header or footer: its file, and its content as HTML. */
  async edge(name) {
    const root = await this.xml(name).catch(() => undefined), rels = await this.relations(name);
    if (!root) return { name, html: '', rels };
    this.rels = rels;
    const html = this.blocks(root.kids).join('');
    this.rels = this.links;
    return { name, html, rels, top: root.source.slice(root.from, root.open).replace(/\/>$/, '>') };
  }

  /** The bytes of a picture, as an address that the page can show. */
  picture(name) {
    this.shown ??= new Map();
    if (!this.shown.has(name)) this.shown.set(name, (async () => URL.createObjectURL(new Blob([this.added.get(name) ?? await this.files.get(name).bytes()], { type: 'image/' + ({ jpg: 'jpeg', svg: 'svg+xml' }[/\w+$/.exec(name)[0].toLowerCase()] ?? /\w+$/.exec(name)[0].toLowerCase()) })))());
    return this.shown.get(name);
  }

  /** Takes a new picture into the file, and tells its name there. */
  add(bytes, kind) {
    for (const [name, old] of this.added) if (old === bytes) return name;
    let n = 1;
    while (this.files.has(`word/media/photo${n}.${kind}`) || this.added.has(`word/media/photo${n}.${kind}`)) n++;
    this.added.set(`word/media/photo${n}.${kind}`, bytes);
    return `word/media/photo${n}.${kind}`;
  }

  /** A section: its page, the size in pt and the margins in cm, and the relationships of its headers and footers. Whoever changes one makes a new object, without xml. */
  section(e) {
    const size = e?.one('w:pgSz'), margin = e?.one('w:pgMar'), t = (n, name, usual) => (parseFloat(n?.get(name)) || usual) / 20, cm = (name) => { const v = parseFloat(margin?.get(name)); return (v === v ? Math.abs(v) : 1440) / 1440 * 2.54; };
    const s = { xml: e?.xml, parts: partsOf(e), kind: e?.one('w:type')?.get('w:val') ?? 'nextPage', wide: t(size, 'w:w', 11906), high: t(size, 'w:h', 16838), top: cm('w:top'), bottom: cm('w:bottom'), left: cm('w:left') + (parseFloat(margin?.get('w:gutter')) || 0) / 1440 * 2.54, right: cm('w:right'), start: +(e?.one('w:pgNumType')?.get('w:start') ?? NaN),
      head: (parseFloat(margin?.get('w:header')) || 720) / 1440 * 2.54, foot: (parseFloat(margin?.get('w:footer')) || 720) / 1440 * 2.54, first: e?.one('w:titlePg') !== undefined && !['0', 'false'].includes(e.one('w:titlePg').get('w:val')), edges: {} };
    for (const r of [...(e?.all('w:headerReference') ?? []), ...(e?.all('w:footerReference') ?? [])]) s.edges[r.name.slice(2, 8) + ' ' + (r.get('w:type') ?? 'default')] = r.get('r:id');
    delete s.parts.headerReference; delete s.parts.footerReference;
    return s;
  }

  // ---------- blocks ----------
  /** The HTML of each block in the body, some of them at a time, so that the first page can be seen at once. */
  *text(size = 60) { const kids = this.body.kids.filter((k) => k.name !== 'w:sectPr'); for (let i = 0; i < kids.length; i += size) yield this.blocks(kids.slice(i, i + size), true); }

  /** The HTML of each block. keep: they may be written back as they are; frame: what they get as an attribute. */
  blocks(kids, keep, frame = '') {
    const html = [];
    for (const e of kids) {
      const key = () => { if (!keep) return frame; this.source.set(String(++this.keys), e.xml); return ` data-k="${this.keys}"${frame}`; };
      switch (e.name) {
        case 'w:p': html.push(this.paragraph(e, key())); break;
        case 'w:tbl': html.push(this.table(e, key())); break;
        case 'w:sdt': {                                                         // a table of contents or cover page: its frame goes around these blocks again when they are written
          const inside = e.one('w:sdtContent');
          if (!inside) break;
          html.push(...this.blocks(inside.kids, keep, keep ? ` data-sdt="${this.raw.push([e.source.slice(e.from, inside.open), e.source.slice(inside.shut, e.to)]) - 1}"` : ''));
          break;
        }
        case 'w:ins': case 'w:customXml': case 'w:moveTo': html.push(...this.blocks(e.kids, keep, frame)); break;
        case 'mc:AlternateContent': html.push(...this.blocks((e.one('mc:Choice') ?? e).kids, keep, frame)); break;
        case 'w:altChunk': html.push(`<p${key()} contenteditable="false">[ Doosri file ka hissa ]</p>`); break;
        default: if (/^w:(bookmark|comment|move|perm)/.test(e.name)) this.waiting = (this.waiting ?? '') + this.mark(e);
      }
    }
    return html;
  }

  paragraph(e, key = '') {
    const parts = partsOf(e.one('w:pPr')), style = attribute(parts.pStyle, 'val') ?? this.styles.normal, base = this.styles.p(style), sect = parts.sectPr, mark = parts.rPr;
    const own = attribute(parts.numPr?.slice(parts.numPr.indexOf('<w:numId')), 'val'), level = attribute(parts.numPr?.slice(parts.numPr.indexOf('<w:ilvl')), 'val');
    for (const n of ['pStyle', 'numPr', 'sectPr', 'rPr', 'pPrChange']) delete parts[n];
    const num = parts.numPr !== undefined || own !== undefined ? +own : base.num?.id, role = this.styles.role(style), outline = +attribute(parts.outlineLvl, 'val'), tag = role[0] === 'h' ? role : outline < 9 ? 'h' + Math.min(3, outline + 1) : 'p';
    let a = key;
    if (style !== this.styles.normal) a += ` data-s="${encode(style)}"`;
    if (num > 0 && this.lists.nums.has(num)) { const l = +(level ?? base.num?.level ?? 0); a += ` data-num="${num}" data-lv="${l}"`; this.lists.use(num, l); }
    else if (own === '0' && base.num) a += ' data-num="0"';
    const p = this.p.of(parts);
    if (p) a += ` data-p="${p}"`;
    if (sect) a += ` data-sect="${this.ends++}"`;
    this.like = undefined;
    let inside = (this.waiting ?? '') + this.runs(e.kids);
    this.waiting = '';
    if (/[\u0900-\u097F]/.test(inside)) a += ' lang="hi"';
    if (!/<br|<img|class="[xt]|>[^<]|^[^<]/.test(inside)) { const r = mark && this.r.of(this.plain(partsOf(e.one('w:pPr', 'w:rPr')))); inside += r ? `<span data-r="${r}"><br></span>` : '<br>'; a += ' data-e=""'; }
    else if (/<br>(<\/\w+>)*$/.test(inside)) inside += '<br>';                  // a line end at the end of a paragraph is only seen when something follows it
    return `<${tag}${a}>${inside}</${tag}>`;
  }

  /** The parts of a format for letters that no tag says. */
  plain(parts) {
    for (const n of ['b', 'i', 'strike']) if (parts[n] && !/w:val="(0|false|off)"/.test(parts[n])) delete parts[n];
    if (/w:val="single"/.test(parts.u ?? '')) delete parts.u;
    for (const n of ['bCs', 'iCs', 'vertAlign', 'rPrChange', 'ins', 'del', 'moveFrom', 'moveTo']) delete parts[n];
    return parts;
  }

  /** The tags around letters with this format: [open, close]. */
  tags(e) {
    if (!e?.kids.length) return ['', ''];
    if (this.like?.xml === e.xml) return this.like.tags;
    const parts = partsOf(e), look = letters(parts), up = attribute(parts.vertAlign, 'val');
    const on = [look.bold && 'b', look.italic && 'i', look.under && look.line === 'single' && 'u', look.strike && 's', up === 'superscript' && 'sup', up === 'subscript' && 'sub'].filter(Boolean), r = this.r.of(this.plain(parts));
    const tags = [(r ? `<span data-r="${r}">` : '') + on.map((t) => `<${t}>`).join(''), on.reverse().map((t) => `</${t}>`).join('') + (r ? '</span>' : '')];
    this.like = { xml: e.xml, tags };
    return tags;
  }

  /** A mark that is not seen: where a bookmark or a comment begins or ends. */
  mark(e) { if (e.name === 'w:bookmarkStart' && e.get('w:name') === '_GoBack') { this.gone = e.get('w:id'); return ''; } return e.name === 'w:bookmarkEnd' && e.get('w:id') === this.gone ? '' : `<i class="m" data-x="${this.raw.push(e.xml) - 1}"${/Start$/.test(e.name) ? ` data-a="${e.name.slice(2, 5)}${encode(e.get('w:id') ?? '')}"` : /End$/.test(e.name) ? ` data-z="${e.name.slice(2, 5)}${encode(e.get('w:id') ?? '')}"` : ''}></i>`; }

  runs(kids) {
    let html = '', now = ['', ''];                                              // neighbours with the same format share their tags
    const put = (text, tags = ['', '']) => { if (text === '') return; if (tags[0] !== now[0]) { html += now[1] + tags[0]; now = tags; } html += text; };
    for (const e of kids) {
      if (e.name === 'w:r') { this.run(e, put); continue; }
      switch (e.name) {
        case 'w:hyperlink': {
          const link = this.rels[e.get('r:id')]?.target ?? (e.get('w:anchor') ? '#' + e.get('w:anchor') : '');
          put(link ? `<a href="${encode(link)}">${this.runs(e.kids)}</a>` : this.runs(e.kids)); break;
        }
        case 'w:ins': case 'w:moveTo': put(`<ins data-x="${this.raw.push(e.source.slice(e.from, e.open)) - 1}">${this.runs(e.kids)}</ins>`); break;
        case 'w:del': case 'w:moveFrom': put(`<del contenteditable="false" data-x="${this.raw.push(e.xml) - 1}">${encode(e.deep('w:delText', 'w:t').map((t) => t.text).join(''))}</del>`); break;
        case 'w:fldSimple': {
          const code = e.get('w:instr') ?? '', char = (kind) => `<w:r><w:fldChar w:fldCharType="${kind}"/></w:r>`, id = 'f' + ++this.keys;
          put(this.field(code, e.xml) ?? `<i class="m" data-x="${this.raw.push(`${char('begin')}<w:r><w:instrText xml:space="preserve">${encode(code)}</w:instrText></w:r>${char('separate')}`) - 1}" data-a="${id}"></i>${this.runs(e.kids)}<i class="m" data-x="${this.raw.push(char('end')) - 1}" data-z="${id}"></i>`); break;
        }
        case 'w:smartTag': case 'w:customXml': put(this.runs(e.kids)); break;
        case 'w:sdt': put(this.runs(e.one('w:sdtContent')?.kids ?? [])); break;
        case 'm:oMath': case 'm:oMathPara': put(chip(this.raw.push(e.xml) - 1, formula(e), ' data-f="math"')); break;
        case 'mc:AlternateContent': put(this.runs((e.one('mc:Choice') ?? e).kids)); break;
        case 'w:proofErr': case 'w:pPr': break;
        default: if (/(Start|End)$/.test(e.name)) put(this.mark(e));
      }
    }
    return html + now[1];
  }

  run(e, put) {
    const tags = this.tags(e.one('w:rPr'));
    for (const k of e.kids) {
      const open = this.fields.at(-1);
      if (open && !open.shown && k.name !== 'w:fldChar') { if (k.name === 'w:instrText') { open.code += k.text; } if (k.name !== 'w:rPr') open.xml += wrap(e, k); continue; }                    // the code of a field, not its result
      if (open?.whole && k.name !== 'w:fldChar') { if (k.name !== 'w:rPr') open.xml += wrap(e, k); continue; }
      switch (k.name) {
        case 'w:t': { const t = k.text.replace(/[\t\n\r]/g, ' '); put(encode(k.get('xml:space') === 'preserve' ? t : t.trim()), tags); break; }
        case 'w:tab': case 'w:ptab': put('<span class="t">\t</span>', tags); break;
        case 'w:br': case 'w:cr': { const kind = k.get('w:type'); put(kind === 'page' || kind === 'column' ? `<br class="${kind}">` : '<br>', tags); break; }
        case 'w:noBreakHyphen': put('\u2011', tags); break;
        case 'w:softHyphen': put('\u00AD', tags); break;
        case 'w:sym': { const c = String.fromCharCode(parseInt(k.get('w:char'), 16)); put(chip(this.raw.push(wrap(e, k)) - 1, encode(sign(c < '\uF000' ? String.fromCharCode(c.charCodeAt(0) + 0xF000) : c))), tags); break; }
        case 'w:fldChar': this.char(e, k, put, tags); break;
        case 'w:footnoteReference': case 'w:endnoteReference': {
          const kind = k.name.slice(2, -9), id = k.get('w:id'), n = this.notes['n' + kind] = (this.notes['n' + kind] ?? 0) + 1;
          put(chip(this.raw.push(wrap(e, k)) - 1, `<sup>${kind === 'footnote' ? n : 'abcdefghijklmnopqrstuvwxyz'[(n - 1) % 26]}</sup>`, ` data-note="${encode(this.notes[kind + id] ?? '')}"`)); break;
        }
        case 'w:drawing': case 'w:pict': case 'w:object': put(this.drawing(k, wrap(e, k)), tags); break;
        case 'mc:AlternateContent': { const d = (k.one('mc:Choice') ?? k).deep('w:drawing', 'w:pict')[0] ?? k.deep('w:pict')[0]; if (d) put(this.drawing(d, wrap(e, k)), tags); break; }
        case 'w:commentReference': case 'w:annotationRef': case 'w:footnoteRef': case 'w:endnoteRef': case 'w:separator': case 'w:continuationSeparator': put(`<i class="m" data-x="${this.raw.push(wrap(e, k)) - 1}"></i>`); break;
        case 'w:rPr': case 'w:lastRenderedPageBreak': case 'w:instrText': case 'w:delText': break;
      }
    }
  }

  /** Page numbers are shown as such; undefined for a field whose result is text. */
  field(code, xml) {
    const what = /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.exec(code)?.[1].toUpperCase();
    return what && chip(this.raw.push(xml) - 1, '1', ` data-f="${what}"`);
  }

  /** A field in many pieces: { begin, its code, separate, its result, end }. The code is kept, the result is text; for page numbers all of it is one mark. */
  char(e, k, put, tags) {
    const kind = k.get('w:fldCharType'), xml = wrap(e, k), open = this.fields.at(-1);
    if (kind === 'begin') { this.fields.push({ xml, code: '', id: 'f' + ++this.keys }); return; }
    if (!open) return;
    if (kind === 'separate') {
      open.shown = true; open.xml += xml;
      if (/^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.test(open.code)) open.whole = true;
      else put(`<i class="m" data-x="${this.raw.push(open.xml) - 1}" data-a="${open.id}"></i>`);
    } else {
      this.fields.pop();
      const outer = this.fields.at(-1);
      if (outer && !outer.shown) { outer.xml += open.xml + xml; outer.code += open.code; }
      else if (open.whole || !open.shown) put(this.field(open.code, open.xml + xml) ?? `<i class="m" data-x="${this.raw.push(open.xml + xml) - 1}"></i>`, tags);
      else put(`<i class="m" data-x="${this.raw.push(xml) - 1}" data-z="${open.id}"></i>`);
    }
  }

  // ---------- pictures and drawings ----------
  drawing(e, xml) {
    const n = this.raw.push(xml) - 1, box = e.one('wp:inline') ?? e.one('wp:anchor'), size = box?.one('wp:extent'), old = /style="([^"]*)"/.exec(e.deep('v:shape', 'v:rect', 'v:textbox', 'v:oval', 'v:roundrect')[0]?.xml ?? '')?.[1] ?? '';
    const length = (name) => { const m = new RegExp(`(?:^|;)\\s*${name}:\\s*([\\d.]+)(pt|in|cm|px)?`).exec(old); return m ? m[1] * { pt: 1, in: 72, cm: 28.35, px: 0.75 }[m[2] ?? 'px'] : 0; };
    const wide = size ? size.get('cx') / EMU : length('width'), high = size ? size.get('cy') / EMU : length('height');
    const id = e.deep('a:blip')[0]?.get('r:embed') ?? e.deep('v:imagedata')[0]?.get('r:id'), file = this.rels[id]?.target, text = e.deep('w:txbxContent')[0];
    const place = box?.name === 'wp:anchor' ? this.place(box, wide) : '', look = (wide ? `width:${pt(wide)};` : '') + (high ? `height:${pt(high)};` : '') + place;
    if (text) return `<span class="x box" contenteditable="false" data-x="${n}" style="${look.replace('height', 'min-height')}">${text.all('w:p').map((p) => encode(p.deep('w:t').map((t) => t.text).join(''))).join('<br>')}</span>`;
    if (file && /\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(file) && this.files.has(file)) return `<img data-x="${n}" data-m="${encode(file)}" alt="${encode(box?.one('wp:docPr')?.get('descr') ?? '')}" style="${look}">`;
    const what = file ? 'Photo' : e.deep('c:chart').length ? 'Chart' : e.deep('dgm:relIds').length ? 'SmartArt' : '';
    return `<span class="x box" contenteditable="false" data-x="${n}" style="${look}">${what}</span>`;
  }

  /** Where a picture stands that text flows around, or that lies over or under the text. */
  place(box, wide) {
    const h = box.one('wp:positionH'), v = box.one('wp:positionV'), side = h?.one('wp:align')?.text, x = (h?.one('wp:posOffset')?.text ?? 0) / EMU, y = (v?.one('wp:posOffset')?.text ?? 0) / EMU;
    const around = ['wp:wrapSquare', 'wp:wrapTight', 'wp:wrapThrough'].some((n) => box.one(n));
    if (box.one('wp:wrapTopAndBottom')) return 'display:block;margin:0 auto;';
    if (around) return side === 'right' || !side && x > 200 ? 'float:right;margin:0 0 6pt 9pt;' : 'float:left;margin:0 9pt 6pt 0;';
    const from = h?.get('relativeFrom'), left = from === 'page' ? x - this.last.left * CM : x;
    return `position:absolute;${side === 'center' ? `left:calc(50% - ${pt(wide / 2)})` : side === 'right' ? 'right:0' : `left:${pt(left || 0)}`};top:${pt(/paragraph|line/.test(v?.get('relativeFrom') ?? '') ? y : 0)};${['1', 'true'].includes(box.get('behindDoc')) ? 'z-index:-1;' : ''}`;
  }

  // ---------- tables ----------
  table(e, key = '') {
    const pr = e.one('w:tblPr'), style = pr?.one('w:tblStyle')?.get('w:val'), look = this.tableLook(style, pr), grid = (e.one('w:tblGrid')?.all('w:gridCol') ?? []).map((c) => +c.get('w:w') || 0);
    const rows = [], open = [];                                                 // open: the cell above in each column that goes on downwards
    const all = (kids) => kids.flatMap((k) => k.name === 'w:tr' ? [k] : k.name === 'w:sdt' ? all(k.one('w:sdtContent')?.kids ?? []) : ['w:ins', 'w:customXml'].includes(k.name) ? all(k.kids) : []);
    for (const tr of all(e.kids)) {
      const trPr = tr.one('w:trPr'), row = { cells: [], x: trPr || tr.one('w:tblPrEx') ? this.raw.push((tr.one('w:tblPrEx')?.xml ?? '') + (trPr?.xml ?? '')) - 1 : 0, head: trPr?.one('w:tblHeader') !== undefined, high: parseFloat(trPr?.one('w:trHeight')?.get('w:val')) / 20 || 0 };
      let at = +(trPr?.one('w:gridBefore')?.get('w:val') ?? 0);
      const cells = (kids) => kids.flatMap((k) => k.name === 'w:tc' ? [k] : k.name === 'w:sdt' ? cells(k.one('w:sdtContent')?.kids ?? []) : k.name === 'w:customXml' ? cells(k.kids) : []);
      for (const tc of cells(tr.kids)) {
        const p = tc.one('w:tcPr'), wide = +(p?.one('w:gridSpan')?.get('w:val') ?? 1), merge = p?.one('w:vMerge');
        const below = merge && merge.get('w:val') !== 'restart' && open[at];
        if (below) { below.high++; for (let i = 0; i < wide; i++) open[at + i] = below; }
        else {
          const c = { tc, p, at, wide, high: 1 };
          row.cells.push(c);
          for (let i = 0; i < wide; i++) open[at + i] = merge ? c : undefined;
        }
        at += wide;
      }
      row.wide = at; rows.push(row);
    }
    const n = Math.max(1, ...rows.map((r) => r.wide)), columns = Array.from({ length: n }, (_, i) => grid[i] || 1000), parts = partsOf(pr);
    let html = `<table${key} data-t="${this.raw.push({ parts, columns }) - 1}"${style ? ` data-ts="${encode(style)}"` : ''} style="${tableCss(parts, columns)}">`, left = 0;
    rows.forEach((row, y) => {
      const tied = Math.max(1, ...row.cells.map((c) => c.high));                // rows that a cell ties together stand in a <tbody class="g">
      if (y === 0 || left === 0) html += `${y ? '</tbody>' : ''}<tbody${tied > 1 ? ' class="g"' : ''}>`;
      left = Math.max(left, tied) - 1;
      html += `<tr${row.x ? ` data-x="${row.x}"` : ''}${row.head ? ' data-h=""' : ''}${row.high ? ` style="min-height:${pt(row.high)}"` : ''}>`;
      for (const c of row.cells) {
        const shade = attribute(c.p?.one('w:shd')?.xml, 'fill'), fill = shade && /^[0-9a-f]{6}$/i.test(shade) ? shade : shade === undefined ? look.fill(y, c.at, rows.length, n) : undefined, valign = { center: 'center', bottom: 'end' }[c.p?.one('w:vAlign')?.get('w:val')], edge = c.p?.one('w:tcBorders');
        const last = { top: y === 0, bottom: y + c.high >= rows.length, left: c.at === 0, right: c.at + c.wide >= n };
        const line = ['top', 'right', 'bottom', 'left'].map((s) => border(edge?.one('w:' + s) ?? edge?.one('w:' + { left: 'start', right: 'end' }[s])) ?? look.line(last[s] ? s : s === 'top' || s === 'bottom' ? 'insideH' : 'insideV'));
        const css = look.letters(y, c.at) + (c.wide > 1 ? `grid-column:span ${c.wide};` : '') + (c.high > 1 ? `grid-row:span ${c.high};` : '') + (fill ? `background:#${fill};` : '') + (valign ? `align-content:${valign};` : '') + (line.every((l) => l === line[0]) ? line[0] === '0' ? '' : `border:${line[0]};` : ['top', 'right', 'bottom', 'left'].map((s, i) => `border-${s}:${line[i]};`).join(''));
        const { gridSpan, vMerge, hMerge, ...own } = partsOf(c.p), kept = join('c', own);
        html += `<td${c.wide > 1 ? ` colspan="${c.wide}"` : ''}${c.high > 1 ? ` rowspan="${c.high}"` : ''}${kept ? ` data-x="${this.raw.push(kept) - 1}"` : ''}${css ? ` style="${css}"` : ''}>${this.blocks(c.tc.kids).join('') || '<p><br></p>'}</td>`;
      }
      html += '</tr>';
    });
    return html + '</tbody></table>';
  }

  /** The lines and backgrounds that the style of a table brings. */
  tableLook(style, pr) {
    const chain = this.styles.chain(style).map((s) => s.e).filter(Boolean), own = pr?.one('w:tblBorders'), flags = pr?.one('w:tblLook'), hex = parseInt(flags?.get('w:val') ?? '04A0', 16);
    const flag = (name, bit) => { const v = flags?.get('w:' + name); return v === undefined ? (hex & bit) !== 0 : v === '1' || v === 'true'; };
    const top = flag('firstRow', 0x20), side = flag('firstColumn', 0x80), bands = !flag('noHBand', 0x200);
    const fills = {}, texts = {};
    for (const e of chain) {
      texts.all = { ...texts.all, ...letters(partsOf(e.one('w:rPr')), this.theme) };
      for (const k of e.all('w:tblStylePr')) {
        const kind = k.get('w:type'), f = attribute(k.one('w:tcPr', 'w:shd')?.xml, 'fill');
        if (/^[0-9a-f]{6}$/i.test(f ?? '')) fills[kind] = f;
        texts[kind] = { ...texts[kind], ...letters(partsOf(k.one('w:rPr')), this.theme) };
      }
    }
    const line = (s) => { const other = { left: 'start', right: 'end' }[s]; for (const b of [own, ...chain.map((e) => e.one('w:tblPr', 'w:tblBorders')).reverse()]) { const l = border(b?.one('w:' + s) ?? b?.one('w:' + other)); if (l !== undefined) return l; } return '0'; };
    const band = (y) => bands ? (y - (top ? 1 : 0)) % 2 === 0 ? 'band1Horz' : 'band2Horz' : '';
    return {
      line, fill: (y, x) => top && y === 0 && fills.firstRow || side && x === 0 && fills.firstCol || fills[band(y)] || undefined,
      letters: (y, x) => { const css = lettersCss({ ...texts.all, ...texts[band(y)], ...(side && x === 0 ? texts.firstCol : {}), ...(top && y === 0 ? texts.firstRow : {}) }); return css && css.replaceAll('"', "'") + ';'; },
    };
  }
}

/** The columns, the width and the place of a table. */
export function tableCss(parts, columns) {
  const kind = attribute(parts.tblW, 'type'), wide = kind === 'pct' ? Math.min(100, parseFloat(attribute(parts.tblW, 'w')) / 50) + '%' : columns.reduce((a, c) => a + c, 0) / 20 + 'pt', side = attribute(parts.jc, 'val');
  return `--c:${columns.map((c) => `minmax(var(--k,0px),${c}fr)`).join(' ')};--w:${wide}${side === 'center' ? ';--a:auto;--z:auto' : side === 'right' || side === 'end' ? ';--a:auto' : ''}`;
}

/** The settings of a file with these variables, or undefined when nothing has changed. */
export function settings(file) {
  if (!file.varied) return;
  const root = file.settings ?? parse(`<w:settings xmlns:w="${W}"></w:settings>`), vars = file.vars.size ? `<w:docVars>${[...file.vars].map(([n, v]) => `<w:docVar w:name="${encode(n)}" w:val="${encode(v)}"/>`).join('')}</w:docVars>` : '';
  const kids = root.kids.filter((k) => k.name !== 'w:docVars' && !(file.plain && k.name === 'w:mirrorMargins')), late = kids.findIndex((k) => /^(w:(rsids|attachedSchema|themeFontLang|clrSchemeMapping|doNot(Include|Auto|Embed)\w*|forceUpgrade|captions|readModeInkLockDown|smartTagType|shapeDefaults|decimalSymbol|listSeparator)|m:mathPr|\w+1\d:\w+|sl:\w+)$/.test(k.name)), at = late < 0 ? kids.length : late;
  return root.source.slice(0, root.open).replace(/\/>$/, '>') + kids.slice(0, at).map((k) => k.xml).join('') + vars + kids.slice(at).map((k) => k.xml).join('') + '</w:settings>';
}

/** One child of a run, as a run of its own with the same format. */
const wrap = (run, kid) => `<w:r>${run.one('w:rPr')?.xml ?? ''}${kid.xml}</w:r>`;

/** The fonts that the names in the theme stand for. */
function fonts(root) {
  const all = {}, scheme = root?.deep('a:fontScheme')[0];
  for (const [name, short] of [['a:majorFont', 'major'], ['a:minorFont', 'minor']]) {
    const f = scheme?.one(name), latin = f?.one('a:latin')?.get('typeface'), hindi = f?.all('a:font').find((x) => x.get('script') === 'Deva')?.get('typeface') ?? f?.one('a:cs')?.get('typeface');
    if (latin) all[short + 'HAnsi'] = all[short + 'Ascii'] = latin;
    if (hindi) all[short + 'Bidi'] = hindi;
  }
  return all;
}

/** A formula as text that can be read. */
function formula(e) {
  const of = (...names) => { const k = e.one(...names); return k ? formula(k) : ''; }, group = (s) => /^(<[^>]*>|[\p{L}\p{N}.])*$/u.test(s) ? s : `(${s})`;
  switch (e.name) {
    case 'm:t': return encode(e.text);
    case 'm:f': return group(of('m:num')) + '/' + group(of('m:den'));
    case 'm:sSup': return of('m:e') + `<sup>${of('m:sup')}</sup>`;
    case 'm:sSub': return of('m:e') + `<sub>${of('m:sub')}</sub>`;
    case 'm:sSubSup': return of('m:e') + `<sub>${of('m:sub')}</sub><sup>${of('m:sup')}</sup>`;
    case 'm:rad': return `${of('m:deg') && `<sup>${of('m:deg')}</sup>`}√${group(of('m:e'))}`;
    case 'm:nary': return `${encode(e.one('m:naryPr', 'm:chr')?.get('m:val') ?? '∫')}<sub>${of('m:sub')}</sub><sup>${of('m:sup')}</sup> ${of('m:e')}`;
    case 'm:d': return encode(e.one('m:dPr', 'm:begChr')?.get('m:val') ?? '(') + e.all('m:e').map(formula).join(', ') + encode(e.one('m:dPr', 'm:endChr')?.get('m:val') ?? ')');
    case 'm:eqArr': case 'm:m': return e.kids.filter((k) => k.name === 'm:e' || k.name === 'm:mr').map(formula).join('; ');
    case 'w:rPr': case 'm:rPr': case 'm:ctrlPr': return '';
    default: return e.kids.map(formula).join('');
  }
}
