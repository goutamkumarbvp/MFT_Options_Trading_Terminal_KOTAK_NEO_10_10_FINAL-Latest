// Writes a Word file: what has changed on the page goes into the XML, everything else stays as it was in the file.
import { EMU, TYPE, W, settings } from './docx.js';
import { join } from './format.js';
import { REL, TOP } from './parts.js';
import { encode } from './xml.js';
import { zip } from './zip.js';

/** Writes the blocks of one part of the file: of its body, a header or a footer. */
export class Writer {
  added = [];                                                                   // new relationships of this part

  /** used: { lists, photos }, to which the lists and the new pictures in it are added. */
  constructor(file, rels, used) { Object.assign(this, { file, rels, used, looks: new Map() }); }

  /** The number of the relationship to something, a new one when there is none yet. */
  link(type, target, outside = false) {
    for (const id in this.rels) if (this.rels[id].target === target && this.rels[id].type.endsWith('/' + type)) return id;
    let n = 1;
    while (this.rels['rId' + n]) n++;
    this.rels['rId' + n] = { type: REL + '/' + type, target, outside }; this.added.push('rId' + n);
    return 'rId' + n;
  }

  /** Fields, bookmarks and comments have a beginning and an end. Those that have lost one of them are left out. */
  pairs(root) {
    this.marks = root.querySelector('.m[data-a],.m[data-z]') !== null;
    this.good = new Set();
    const open = new Map(), done = new Set();
    for (const m of root.querySelectorAll('.m[data-a],.m[data-z]')) {
      const a = m.dataset.a, z = m.dataset.z;
      if (a && !done.has(a) && !open.has(a)) open.set(a, m);
      else if (z && open.has(z)) { this.good.add(open.get(z)).add(m); open.delete(z); done.add(z); }
    }
  }

  whole(e) { return !this.marks || [...e.querySelectorAll('.m[data-a],.m[data-z]')].every((m) => this.good.has(m)); }

  blocks(list) {
    let out = '', frame = null;                                                 // frame: of the content control that is open, as of a table of contents
    for (const e of list) {
      const now = this.file.raw[e.dataset.sdt] ?? null;
      if (now !== frame) { out += (frame?.[1] ?? '') + (now?.[0] ?? ''); frame = now; }
      out += (this.whole(e) ? this.file.source.get(e.dataset.k) : undefined) ?? (e.localName === 'table' ? this.table(e) : this.paragraph(e));       // whoever changes a block takes its key away
    }
    return out + (frame?.[1] ?? '');
  }

  paragraph(e) {
    const { file } = this, d = e.dataset, parts = { ...file.p.get(+d.p || 0).parts }, style = d.s ?? (/^h[123]$/.test(e.localName) ? file.styles.for(e.localName) : undefined), base = file.styles.p(style).num;
    if (style) parts.pStyle = `<w:pStyle w:val="${encode(style)}"/>`;
    if (d.num !== undefined ? +d.num !== base?.id || +(d.lv ?? 0) !== base?.level : base) parts.numPr = `<w:numPr><w:ilvl w:val="${d.lv ?? 0}"/><w:numId w:val="${d.num ?? 0}"/></w:numPr>`;
    if (+d.num) this.used.lists.add(+d.num);
    if (d.sect) parts.sectPr = section(file.sections[d.sect]);
    this.out = ''; this.open = '';
    const inside = [...e.childNodes], empty = e.textContent === '' && !e.querySelector('img,.x,.m,br:not(:last-child)') && e.querySelector('span[data-r]');
    if (empty) parts.rPr = `<w:rPr>${file.r.get(+empty.dataset.r).xml}</w:rPr>`;
    this.end = lastBreak(e);
    this.runs(inside, { r: 0 });
    this.shut();
    const p = join('p', parts);
    return p || this.out ? `<w:p>${p && `<w:pPr>${p}</w:pPr>`}${this.out}</w:p>` : '<w:p/>';
  }

  shut() { if (this.open) { this.out += '</w:r>'; this.open = ''; } }

  /** Something that belongs into a run with this look. */
  put(xml, look) {
    const key = JSON.stringify(look);
    if (this.open !== key) { this.shut(); this.out += '<w:r>' + this.look(key, look); this.open = key; }
    this.out += xml;
  }

  look(key, k) {
    let xml = this.looks.get(key);
    if (xml === undefined) {
      const parts = { ...this.file.r.get(k.r).parts };
      if (k.b !== undefined) { parts.b = k.b ? '<w:b/>' : '<w:b w:val="0"/>'; parts.bCs = k.b ? '<w:bCs/>' : '<w:bCs w:val="0"/>'; }
      if (k.i !== undefined) { parts.i = k.i ? '<w:i/>' : '<w:i w:val="0"/>'; parts.iCs = k.i ? '<w:iCs/>' : '<w:iCs w:val="0"/>'; }
      if (k.u) parts.u ??= '<w:u w:val="single"/>';
      if (k.s) parts.strike = '<w:strike/>';
      if (k.up) parts.vertAlign = `<w:vertAlign w:val="${k.up}script"/>`;
      xml = join('r', parts);
      this.looks.set(key, xml = xml && `<w:rPr>${xml}</w:rPr>`);
    }
    return xml;
  }

  runs(nodes, look) {
    for (const n of nodes) {
      if (n.nodeType === 3) {
        for (const t of n.data.split(/([\t\n\u2011\u00AD])/)) if (t) this.put({ '\t': '<w:tab/>', '\n': '<w:br/>', '\u2011': '<w:noBreakHyphen/>', '\u00AD': '<w:softHyphen/>' }[t] ?? `<w:t xml:space="preserve">${encode(t.replaceAll('\u200B', ''))}</w:t>`, look);
        continue;
      }
      if (n.nodeType !== 1) continue;
      const tag = n.localName, raw = this.file.raw[n.dataset.x];
      if (tag === 'img') { const xml = raw ? sized(n, raw) : this.picture(n); if (xml) { this.shut(); this.out += xml; } continue; }
      if (raw !== undefined && tag !== 'ins') { if (n.matches('.m[data-a],.m[data-z]') && !this.good.has(n)) continue; this.shut(); this.out += raw; continue; }
      if (tag === 'br') { if (n !== this.end) this.put(n.className ? `<w:br w:type="${n.className}"/>` : '<w:br/>', look); continue; }
      if (tag === 'ins') { this.shut(); this.out += raw ?? ''; this.runs(n.childNodes, look); this.shut(); this.out += raw ? raw.startsWith('<w:moveTo') ? '</w:moveTo>' : '</w:ins>' : ''; continue; }
      if (tag === 'a') {
        const to = n.getAttribute('href') ?? '';
        if (to === '' || this.inLink) { this.runs(n.childNodes, look); continue; }
        this.shut();
        this.out += to[0] === '#' ? `<w:hyperlink w:anchor="${encode(to.slice(1))}" w:history="1">` : `<w:hyperlink r:id="${this.link('hyperlink', to, true)}" xmlns:r="${REL}" w:history="1">`;
        this.inLink = true; this.runs(n.childNodes, look); this.inLink = false;
        this.shut(); this.out += '</w:hyperlink>'; continue;
      }
      const more = { ...look }, weight = n.style.fontWeight, slant = n.style.fontStyle;
      if (n.dataset.r) { more.r = +n.dataset.r; const own = this.file.r.get(more.r).look; if (own.bold !== undefined) delete more.b; if (own.italic !== undefined) delete more.i; }
      if (tag === 'b' || tag === 'strong') more.b = true; else if (tag === 'i' || tag === 'em') more.i = true; else if (tag === 'u') more.u = true; else if (tag === 's' || tag === 'strike' || tag === 'del') more.s = true;
      else if (tag === 'sup' || tag === 'sub') more.up = tag === 'sup' ? 'super' : 'sub';
      if (weight) more.b = weight === 'bold' || +weight > 500; if (slant) more.i = slant === 'italic';
      this.runs(n.childNodes, more);
    }
  }

  /** A picture that was put in here. */
  picture(img) {
    const name = img.dataset.m;
    if (!name) return '';
    this.used.photos.add(name);
    const cx = Math.round((parseFloat(img.style.width) || 100) * EMU), cy = Math.round((parseFloat(img.style.height) || 100) * EMU), n = ++this.file.keys, a = 'http://schemas.openxmlformats.org/drawingml/2006/';
    return `<w:r><w:drawing><wp:inline xmlns:wp="${a}wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/><a:graphic xmlns:a="${a}main"><a:graphicData uri="${a}picture"><pic:pic xmlns:pic="${a}picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Picture ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="${REL}" r:embed="${this.link('image', name)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  table(e) {
    const { parts, columns } = this.file.raw[e.dataset.t], open = [];           // open: the cells above that go on downwards, by their column
    let out = `<w:tbl><w:tblPr>${join('t', parts)}</w:tblPr><w:tblGrid>${columns.map((c) => `<w:gridCol w:w="${Math.round(c)}"/>`).join('')}</w:tblGrid>`;
    for (const tr of e.rows) {
      const raw = this.file.raw[tr.dataset.x] ?? '';
      let at = 0;
      out += `<w:tr>${tr.dataset.h !== undefined && !raw.includes('tblHeader') ? raw.includes('<w:trPr>') ? raw.replace('</w:trPr>', '<w:tblHeader/></w:trPr>') : raw + '<w:trPr><w:tblHeader/></w:trPr>' : raw}`;
      const below = () => { for (let o; (o = open[at])?.left > 0; at += o.wide) { o.left--; out += this.cell(o.kept, o.wide, '<w:vMerge/>', '<w:p/>'); } };
      for (const td of tr.cells) {
        below();
        const wide = td.colSpan, kept = this.file.raw[td.dataset.x] ?? '';
        open[at] = td.rowSpan > 1 ? { left: td.rowSpan - 1, wide, kept } : undefined;
        out += this.cell(kept, wide, td.rowSpan > 1 ? '<w:vMerge w:val="restart"/>' : '', this.inside(td));
        at += wide;
      }
      below();
      out += '</w:tr>';
    }
    return out + '</w:tbl>';
  }

  cell(kept, wide, merge, inside) {
    const first = /^(?:<w:(?:cnfStyle|tcW)\b[^>]*\/>)*/.exec(kept)[0], p = first + (wide > 1 ? `<w:gridSpan w:val="${wide}"/>` : '') + merge + kept.slice(first.length);
    return `<w:tc>${p && `<w:tcPr>${p}</w:tcPr>`}${inside}</w:tc>`;
  }

  /** What is in a cell. A paragraph always comes last there. */
  inside(td) {
    const blocks = [...td.children].filter((c) => /^(p|h[123]|table)$/.test(c.localName)), out = blocks.map((c) => c.localName === 'table' ? this.table(c) : this.paragraph(c)).join('');
    return blocks.length && blocks.at(-1).localName !== 'table' ? out : out + '<w:p/>';
  }
}

/** The line end that a browser needs at the end of a paragraph; it is not one of the text. */
function lastBreak(e) { let n = e.lastChild; while (n?.nodeType === 1 && n.lastChild && !n.matches('.x,.m')) n = n.lastChild; return n?.localName === 'br' && !n.className ? n : null; }

/** A picture that was in the file, with the size that it has now. */
function sized(img, xml) {
  const wide = parseFloat(img.style.width), high = parseFloat(img.style.height), now = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(xml);
  if (!now || !wide || !high || Math.abs(now[1] / EMU - wide) < 0.5 && Math.abs(now[2] / EMU - high) < 0.5) return xml;
  const size = `cx="${Math.round(wide * EMU)}" cy="${Math.round(high * EMU)}"`;
  return xml.replace(/<wp:extent cx="\d+" cy="\d+"/, `<wp:extent ${size}`).replace(new RegExp(`(<a:ext) cx="${now[1]}" cy="${now[2]}"`, 'g'), `$1 ${size}`);
}

/** A section as XML. */
export function section(s) {
  if (s.xml) return s.xml;
  const edges = Object.entries(s.edges).sort().reverse().map(([k, id]) => { const [side, kind] = k.split(' '); return `<w:${side}Reference xmlns:r="${REL}" w:type="${kind}" r:id="${id}"/>`; });
  return `<w:sectPr>${edges.join('')}${join('s', s.parts)}</w:sectPr>`;
}

/** The files of the package with their changes, as one new file. blocks: the elements on the page. */
export async function write(file, root) {
  const changed = new Map(), used = { lists: new Set(), photos: new Set() }, body = new Writer(file, { ...file.links }, used), types = [];
  const seen = new Set([...file.sections, file.last].flatMap((s) => Object.values(s.edges)));                 // a step back leaves headers that nobody needs
  for (const id of seen) if (!file.links[id]) { const { name } = file.edges[id]; body.rels[id] = { type: REL + (name.includes('header') ? '/header' : '/footer'), target: name, outside: false }; body.added.push(id); }
  body.pairs(root);
  const { source, open, shut } = file.body, text = body.blocks(root.children);
  changed.set(file.main, source.slice(0, open) + text + section(file.last) + source.slice(shut));

  const other = (name, type, kind, xml) => { const old = file.names[kind]; if (xml === undefined) return; if (!old) { body.link(kind, name); types.push([name, type]); } changed.set(old ?? name, xml); };
  other('word/styles.xml', TYPE + 'styles+xml', 'styles', file.styles.xml);
  other('word/settings.xml', TYPE + 'settings+xml', 'settings', settings(file));

  for (const id of seen) {                                                      // headers and footers that were changed or made here
    const e = file.edges[id];
    if (!e?.changed) continue;
    const w = new Writer(file, { ...e.rels }, used), box = document.createElement('div'), kind = e.name.includes('header') ? 'hdr' : 'ftr';
    box.innerHTML = e.html; w.pairs(box);
    changed.set(e.name, `${TOP}${e.top ?? `<w:${kind} xmlns:w="${W}" xmlns:r="${REL}">`}${w.blocks(box.children) || '<w:p/>'}</w:${kind}>`);
    if (!file.files.has(e.name)) types.push([e.name, TYPE + (kind === 'hdr' ? 'header+xml' : 'footer+xml')]);
    if (!file.files.has(e.name)) for (const id in e.rels) { w.added.push(id); used.photos.add(e.rels[id].target); }                 // a letterhead that came from a template
    relations(e.name, w, changed);
  }
  other('word/numbering.xml', TYPE + 'numbering+xml', 'numbering', file.lists.xml(used.lists));
  relations(file.main, body, changed);
  for (const name of used.photos) if (file.added.has(name)) changed.set(name, file.added.get(name));

  const list = '[Content_Types].xml';
  let kinds = await file.files.get(list).text();
  for (const [name, type] of types) if (!kinds.includes(`"/${name}"`)) kinds = kinds.replace('</Types>', `<Override PartName="/${name}" ContentType="${type}"/></Types>`);
  for (const [ext, type] of [['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['gif', 'image/gif']]) if ([...changed.keys()].some((n) => n.endsWith('.' + ext)) && !new RegExp(`Extension="${ext}"`, 'i').test(kinds)) kinds = kinds.replace(/<Types[^>]*>/, (t) => `${t}<Default Extension="${ext}" ContentType="${type}"/>`);
  changed.set(list, kinds);
  return zip(file.files, changed);
}

/** Writes all relationships of a part when there are new ones. */
function relations(name, writer, changed) {
  if (!writer.added.length) return;
  const path = name.split('/'), here = path.slice(0, -1).join('/') + '/', file = here + '_rels/' + path.at(-1) + '.rels';
  const one = ([id, r]) => `<Relationship Id="${id}" Type="${r.type}" Target="${encode(r.outside ? r.target : r.target.startsWith(here) ? r.target.slice(here.length) : '/' + r.target)}"${r.outside ? ' TargetMode="External"' : ''}/>`;
  changed.set(file, `${TOP}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Object.entries(writer.rels).map(one).join('')}</Relationships>`);
}
