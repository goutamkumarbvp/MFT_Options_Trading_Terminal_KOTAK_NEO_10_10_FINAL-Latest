// Takes text from one document into another one.
import { join } from './format.js';
import { inside } from './paras.js';
import { altered, fill, read, seen } from './runs.js';

const NONE = {};                                                                // no style: a letterhead says all of its look itself

/** The pictures of a document that carry() will need, by their names. rels: also those that these relationships point to. */
export async function media(all, from, rels = {}) {
  const names = new Set(all.flatMap((e) => [e, ...e.querySelectorAll('[data-m]')]).map((e) => e.dataset.m).filter(Boolean)), found = new Map();
  for (const r of Object.values(rels)) if (/\/image$/.test(r.type) && !r.outside) names.add(r.target);
  for (const n of names) { const bytes = from.added.get(n) ?? await from.files.get(n)?.bytes(); if (bytes) found.set(n, bytes); }
  return found;
}

/**
 * Copies of elements of a document for another one, or for another place in it: their formats, styles, lists and pictures come along, but not what only the old file can explain.
 * part: { old, rels } for a letterhead: nothing of it may be lost, and it looks as it did there. old: the relationships of the part it comes from; rels takes the new ones.
 */
export function carry(all, from, to, photos, part) {
  const home = from === to, lists = new Map(), copies = all.map((e) => e.cloneNode(true)), box = document.createElement('div');
  const photo = (name) => photos.has(name) ? to.add(photos.get(name), /\w+$/.exec(name)[0].toLowerCase()) : undefined;
  const link = (id) => {
    const r = part.old[id], target = r && (r.outside ? r.target : photo(r.target));
    if (!target) return id;
    const known = Object.keys(part.rels).find((k) => part.rels[k].target === target);
    if (known) return known;
    const n = 'rId' + (Object.keys(part.rels).length + 1);
    part.rels[n] = { ...r, target };
    return n;
  };
  const raw = (n) => to.raw.push(from.raw[n].replace(/\b(r:\w+)="([^"]*)"/g, (_, name, id) => `${name}="${link(id)}"`)) - 1;
  box.append(...copies);
  for (const e of box.querySelectorAll('*')) {
    const d = e.dataset;
    if (d.num !== undefined && +d.num) {
      if (!lists.has(d.num)) lists.set(d.num, home ? +d.num : from.lists.nums.has(+d.num) ? to.lists.add(Array.from({ length: 9 }, (_, l) => { const v = from.lists.of(+d.num, l); return { format: v?.format ?? 'decimal', text: v?.text ?? `%${l + 1}.`, start: v?.start || 1 }; })) : 0);
      d.num = lists.get(d.num); to.lists.use(+d.num, +(d.lv ?? 0));
    }
    if (d.m) { const name = photo(d.m); if (name) d.m = name; e.removeAttribute('src'); }
    if (d.t && !home) {
      const { parts, columns } = from.raw[d.t];
      if (part && d.ts) for (const s of from.styles.chain(d.ts)) if (!to.styles.list.has(s.id)) { to.styles.list.set(s.id, { ...s, e: undefined, xml: s.e.xml }); to.styles.changed.add(s.id); }
      d.t = to.raw.push({ parts: part ? parts : { ...parts, tblStyle: undefined }, columns }) - 1;
    }
    if (part) { if (d.x) d.x = raw(d.x); } else if (e.matches('.m,.x,del')) { e.remove(); continue; } else { delete d.x; if (!home) delete d.ts; }
    for (const k of ['k', 'sdt', 'sect', 'n', 'z', 'e', 'tall']) delete d[k];
  }
  if (!part) for (const e of box.querySelectorAll('ins')) e.replaceWith(...e.childNodes);
  for (const p of copies.flatMap(inside)) if (part) same(p, from, to); else {
    const { s } = p.dataset, all = read(p, from), name = from.styles.list.get(s)?.name.toLowerCase(), here = to.styles.named(name)?.id ?? (from.styles.role(s) && to.styles.for(from.styles.role(s)));
    if (here && here !== to.styles.normal) p.dataset.s = here; else delete p.dataset.s;
    format(p, to.p.of(from.p.get(+p.dataset.p || 0).parts));
    fill(p, all.map((x) => ({ ...x, look: { ...x.look, r: letters(x.look.r, from, to) } })), { ...all.look, r: letters(all.look.r, from, to) });
  }
  return copies;
}

const format = (p, n) => { if (n) p.dataset.p = n; else delete p.dataset.p; };
/** The number that a format for letters has there. A style for letters stays behind. */
function letters(n, from, to) { const { rStyle, ...parts } = from.r.get(n).parts; return to.r.of(parts); }

/** Gives a paragraph the look that it had in the other document, whatever the styles here say. */
function same(p, from, to) {
  const { s } = p.dataset, all = read(p, from), style = from.styles.r(s), own = from.p.get(+p.dataset.p || 0), { align, before, after, lines, rule, left, right, first } = { ...from.styles.p(s), ...own.look };
  const more = Object.assign({}, ...from.styles.chain(s ?? from.styles.normal).map(({ p: { pBdr, shd, tabs } }) => ({ ...(pBdr && { pBdr }), ...(shd && { shd }), ...(tabs && { tabs }) })), own.parts);
  const look = (k) => {
    const { font, hindi = font, size, sizeBi, bold = false, italic = false, under = false, strike = false, color = 'auto' } = seen(k, style, from);
    return altered({ ...k, r: letters(k.r, from, to) }, { font, hindi, size, sizeBi, bold, italic, under, strike, color }, NONE, to);
  };
  delete p.dataset.s;
  format(p, to.p.change(to.p.of(more), { align, before, after, lines, rule, left, right, first }, NONE));
  fill(p, all.map((x) => ({ ...x, look: look(x.look) })), look(all.look));
}

/** The content of a header or footer, for comparing: what differs only in the numbers that this file gives is the same. */
export function content(html, file) {
  return html.replace(/ data-(x|t|p|r)="(\d+)"/g, (_, k, n) => ` ${k}=${k === 'p' || k === 'r' ? file[k].get(+n).xml : k === 't' ? join('t', file.raw[n]?.parts ?? {}) : file.raw[n]}`);
}
