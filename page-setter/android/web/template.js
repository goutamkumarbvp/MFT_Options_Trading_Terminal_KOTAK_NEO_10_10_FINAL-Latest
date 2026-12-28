// A template of the user's own: a Word file from which the page, the letterhead and the look of each part of a letter are taken.
// The same as Template.cs of Page Setter for Windows. Kept are a copy of the file and, as JSON, what was read from it.
import { media } from './carry.js';
import { WordFile } from './docx.js';
import { first, isPart, kind, label, parts as lettersOf } from './letter.js';
import { paras } from './paras.js';
import { Standard, isHead, points, roles as judge, withParts } from './plan.js';
import * as R from './rules/template.js';
import { cut, seen } from './runs.js';
import { prints } from './setter.js';

const NAMES = { ref: 'ref no.', date: 'date', from: 'bhejne wale ka pata', to: 'To (pata)', subject: 'subject', greeting: 'sambodhan', closing: 'closing', sign: 'sign', copy: 'copy to', place: 'place' };
const MOST = 60000;                                                             // letters that are read
const plain = (line) => line.replace(/[\s\x07|]+/g, ' ').trim().toLowerCase();
const isEmpty = (x) => !x.table && !x.keep && x.text.trim() === '';

/** A name for a file, made of this text. */
export function named(text) {
  const t = text.replace(/[\x00-\x1f"<>|:*?\\/]/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '');
  return t === '' ? 'Template' : [...t].slice(0, 50).join('').trim();
}

export class Template extends Standard {
  numbers = false; wide = 595.3; high = 841.9; headAt = 1.27; footAt = 1.27;    // the paper in pt; in cm from its edge
  apart = 8;                                                                    // between two parts of a letter, where the file has no such place
  letterhead = false; firstPage = false;                                        // it has one; the first page has another header than the others
  lines = []; blanks = 0; blocks = 0;                                           // the lines of a letterhead that is typed into the text, how many empty ones are below it, and how many blocks of the file it takes
  looks = {};

  constructor(name, all) { super(); this.name = name; Object.assign(this, all); }

  get head() { return this.headAt; }
  get foot() { return this.footAt; }

  /** What is kept of it, beside the copy of the file. */
  toJSON() { const { top, bottom, left, right, gap, wide, high, headAt, footAt, apart, letterhead, firstPage, lines, blanks, blocks, looks } = this; return { top, bottom, left, right, gap, wide, high, headAt, footAt, apart, letterhead, firstPage, lines, blanks, blocks, looks }; }

  // ---------- how it looks ----------
  /** What the file does not have looks as the text in it does; a heading is larger, as on the standard page. */
  of(role) {
    if (this.looks[role]) return this.looks[role];
    const part = isPart(role), main = part ? kind(role) : role, head = isHead(role), { above, inner, ...k } = main !== role ? this.of(role.endsWith('2') ? main + '1' : main) : this.looks.body;
    if (main !== role || !part && !head) return k;
    k.left = k.right = k.first = 0;
    if (part) { if (k.align === 3) k.align = 0; return k; }
    Object.assign(k, { align: role === 'title' ? 1 : 0, bold: true, color: 'auto', size: points(k.size, role), sizeBi: points(k.sizeBi, role) });
    if (k.rule !== 5) Object.assign(k, { rule: 5, lines: 12 });                 // lines of a fixed height would cut the larger letters
    return k;
  }

  between(role, next) {
    const part = isPart(role);
    if (part ? kind(role) === kind(next) : role === next) return this.of(part ? kind(role) : role).inner ?? (part ? 0 : this.gap);
    return (next === 'body' && !part ? undefined : this.of(next).above) ?? (part || isPart(next) ? this.apart : this.gap);
  }

  /** How many of the first lines of a document are the letterhead of this template, typed into its text. */
  typed(lines) {
    const { lines: all } = this;
    let n = 0, k = 0;
    for (let i = 0; i < lines.length && k < all.length; i++) {
      const t = plain(lines[i]);
      if (t === '') continue;
      if (t !== all[k]) break;
      k++; n = i + 1;
    }
    if (k * 2 <= all.length) return 0;
    for (let i = 0; i < this.blanks && n < lines.length && plain(lines[n]) === ''; i++) n++;
    return n;
  }

  /** What was found in the file, for the user. */
  get found() {
    const { body } = this.looks;
    return [...(this.letterhead ? ['letterhead'] : []), ...Object.keys(NAMES).filter((p) => this.looks[p]).map((p) => NAMES[p]), `${body.font} ${body.size}`].join(', ');
  }

  // ---------- the file ----------
  /** Opens the copy of the file, which setter.js takes the letterhead from. */
  async open(bytes) {
    const file = this.paper = await WordFile.open(bytes), box = document.createElement('div');
    box.innerHTML = [...file.text()].flat().join('');
    this.opening = file.sections[0] ?? file.last;
    this.block = this.blocks ? [...box.children].slice(0, this.blocks) : undefined;
    const edges = Object.values(this.opening.edges).map((id) => file.edges[id]).filter(Boolean), found = await Promise.all(edges.map((e) => media([parsed(e.html)], file, e.rels)));
    this.photos = new Map([...(this.block ? await media(this.block, file, file.links) : []), ...found.flatMap((m) => [...m])]);
    return [...box.children];
  }

  /** Makes a template of a Word file. */
  static async make(bytes, name) {
    const t = new Template(name), blocks = await t.open(bytes), { opening: s, paper: file } = t;
    Object.assign(t, { wide: s.wide, high: s.high, top: s.top, bottom: s.bottom, left: s.left, right: s.right, headAt: s.head, footAt: s.foot, firstPage: s.first });
    t.letterhead = ['header', 'footer'].some((side) => prints(s, side, file) !== '');
    t.looks.body = style(file);
    const read = [];
    for (let n = 0, i = 0; i < blocks.length && n < MOST; n += blocks[i++].textContent.length) read.push(blocks[i]);
    const ps = paras(read, file), lines = ps.map((x) => x.line), top = t.heading(ps, lines, read);
    if (top > 0) {
      t.letterhead = true;
      t.blocks = read.indexOf(ps[top - 1].e) + 1; t.block = blocks.slice(0, t.blocks);
      for (const l of lines.slice(0, top)) if (plain(l) !== '') { t.lines.push(plain(l)); t.blanks = 0; } else t.blanks++;
      t.photos = new Map([...t.photos, ...await media(t.block, file, file.links)]);
    }
    for (const side of ['top', 'bottom', 'left', 'right']) t[side] = Math.max(0.5, Math.min(10, t[side]));
    t.learn(ps.slice(top), lines.slice(top));
    return t;
  }

  /**
   * How many paragraphs at the top are a letterhead typed into the text: what stands above the first part of the letter and has a picture,
   * a table, a line below it, or the address of an office in the middle or under a larger name. Empty lines alone leave room for a printed one.
   */
  heading(ps, lines) {
    const { file } = ps[0] ?? {}, text = ps.findIndex((x) => !isEmpty(x));
    if (text < 0) return 0;                                                     // an empty page
    let end = first(lines);
    if (end < 0) for (end = text; end < ps.length && ps[end].text.length <= 160;) end++;                               // no letter below: up to the text itself
    if (end === ps.length && !ps[end - 1].table && ps[end - 1].text.trim() === '') end--;
    if (end <= text) return text > 2 ? text : 0;
    const all = ps.slice(text, end), size = (x) => seen(x.all.find((y) => y.text?.trim())?.look ?? x.all.look, file.styles.r(x.p.dataset.s), file).size;
    if (all.some((x) => x.table || x.e.querySelector('img,.box') || (file.p.get(+x.p.dataset.p || 0).parts.pBdr ?? file.styles.chain(x.p.dataset.s ?? file.styles.normal).some((s) => s.p.pBdr)))) return end;
    if (!R.contact.test(all.map((x) => x.text).join('\r'))) return 0;
    const full = all.filter((x) => x.text.trim() !== ''), middle = full.filter((x) => x.align === 1).length;
    return middle * 2 > full.length || size(ps[text]) > (end < ps.length ? size(ps[end]) : file.styles.r().size) + 1.9 ? end : 0;
  }

  /** Takes the look of each kind of text, and the spaces between them. */
  learn(ps, lines) {
    const { paper: file, looks } = this, usual = file.styles.p().after;
    this.gap = this.apart = usual > 0 ? usual : 8;                              // when there is no text that shows it
    if (!ps.length) return;
    const roles = withParts(judge(ps, true, true, true), lettersOf(lines)), much = new Map(), apart = [], inner = [], round = (n) => Math.round(Math.min(200, n) * 2) / 2;
    let empty = 0, after = 0, last, before, most = 0, blank, body = false, above;                  // last: what stands above, before: its style
    ps.forEach((x, i) => {
      if (x.table) { last = undefined; return; }
      const role = roles[i], { s } = x.p.dataset, now = { ...file.styles.p(s), ...file.p.get(+x.p.dataset.p || 0).look };
      let { before: up = 0, after: down = 0 } = now;
      if (x.text.trim() === '') {
        if (blank === undefined && (last === 'greeting' || i === ps.length - 1)) blank = x;
        empty += (now.rule === 4 ? now.lines : (seen(x.all.look, file.styles.r(s), file).size ?? 12) * 1.17 * (now.rule === 5 ? now.lines / 12 : 1)) + up + down;
        return;
      }
      const k = look(x, role);
      if (role === 'body') {
        const key = [k.font, k.size, k.align, k.left, k.first, k.rule, k.lines].join('|'), n = (much.get(key) ?? 0) + x.text.length;
        much.set(key, n);
        if (n > most) { most = n; looks.body = k; }
        body = true;
      } else looks[role] ??= k;
      const name = s ?? file.styles.normal;
      if (name === before && now.same) after = up = 0;
      if (last !== undefined) {
        const gap = round(empty + Math.max(after, up)), part = isPart(role), one = part ? kind(last) === kind(role) : last === role;
        if (role === 'body' && last === 'body') inner.push(gap);
        else if (one) looks[part ? kind(role) : role].inner ??= gap;
        else if (role !== 'body') looks[role].above ??= gap;
        else above ??= gap;
        if (!one && (part || isPart(last))) apart.push(gap);
      }
      last = role; before = name; after = down; empty = 0;
    });
    if (!body && blank) looks.body = look(blank, 'body');                       // only the frame of a letter: the empty line in it is where the text goes
    this.apart = often(apart) ?? often(inner) ?? this.gap;
    this.gap = often(inner) ?? this.apart;
    looks.body = { ...looks.body, above, inner: this.gap };
  }
}

function parsed(html) { const e = document.createElement('div'); e.innerHTML = html; return e; }

/** The number that comes most often. */
function often(all) {
  const n = new Map();
  let most = 0, best;
  for (const v of all) { n.set(v, (n.get(v) ?? 0) + 1); if (n.get(v) > most) { most = n.get(v); best = v; } }
  return best;
}

/** How a paragraph stands, as a look has it. */
const stands = ({ align = 0, left = 0, right = 0, first = 0, rule, lines = 12 }) => ({ align, left, right, first, rule: rule === 3 || rule === 4 ? rule : 5, lines });

/** The look of plain text in a file. */
function style(file) { const { font, size } = file.styles.r(); return { font, hindi: new Standard().of('body').hindi, size, sizeBi: size, ...stands(file.styles.p()) }; }

/** The look of a paragraph. Where its letters differ, one in the middle counts. */
function look(x, role) {
  const { file } = x, part = isPart(role), head = isHead(role), t = x.text.trimEnd(), lead = /^[ \t\u00a0]*/.exec(t)[0].length, name = part ? label(t) : 0, { s } = x.p.dataset, letters = file.styles.r(s);
  const own = { ...file.styles.p(s), ...file.p.get(+x.p.dataset.p || 0).look };
  const of = (a, z) => { const all = cut(cut(x.all, z)[0], a)[1].filter((y) => y.text).map((y) => seen(y.look, letters, file)); return all.length ? all : [seen(x.all.look, letters, file)]; };
  const a = Math.min(name < t.length ? Math.max(lead, name) : lead, t.length), all = of(a, Math.max(a, t.length)), same = (k, list = all) => list.every((y) => y[k] === list[0][k]) ? list[0][k] : undefined, bool = (k, list) => { const v = list.every((y) => !!y[k] === !!list[0][k]) ? !!list[0][k] : undefined; return v; };
  const one = same('font') !== undefined && same('size') !== undefined ? all[0] : of((a + t.length) >> 1, ((a + t.length) >> 1) + 1)[0], hindi = /[\u0900-\u097F]/.test(t);
  const k = { font: one.font, hindi: hindi ? one.hindi ?? one.font : new Standard().of('body').hindi, size: one.size, sizeBi: hindi ? one.sizeBi ?? one.size : one.size, ...stands(own) };
  let color = all.every((y) => (y.color ?? 'auto') === (all[0].color ?? 'auto')) ? all[0].color ?? 'auto' : undefined;
  if (color === '000000') color = 'auto';
  if (part || head) {
    Object.assign(k, { bold: bool('bold', all), italic: bool('italic', all), under: bool('under', all), color });
    k.labelBold = k.bold; k.labelUnder = k.under;
    if (name > lead) { const f = of(lead, name); k.labelBold = bool('bold', f); k.labelUnder = bool('under', f); }
  } else if (color !== undefined && color !== 'auto') k.color = color;
  if (head) k.bold ??= true;

  const stops = (own.tabs ?? []).filter((q) => q.side !== 'clear').sort((p, q) => p.at - q.at), tab = (file.settings?.one('w:defaultTabStop')?.get('w:val') ?? 720) / 20;
  let at = 0;                                                                   // moved to the right with the space bar or with tabs
  for (const c of t.slice(0, lead)) at = c !== '\t' ? at + k.size / 4 : stops.find((q) => q.at > at + 0.1)?.at ?? (Math.floor(at / tab + 0.01) + 1) * tab;
  if (stops.length && t.includes('\t', lead)) k.tabs = stops;
  if (at > 0 && (k.align === 0 || k.align === 3)) if (part) k.left += at; else k.first += at;
  return k;
}
