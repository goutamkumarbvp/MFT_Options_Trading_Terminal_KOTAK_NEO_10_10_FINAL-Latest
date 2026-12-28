// Puts the page design on a document, the standard or a template: on all of it, or only on the part that was just written or pasted.
// The same work, by the same rules, as Setter.cs of Page Setter for Windows does in Word.
import { carry, content } from './carry.js';
import { paper } from './change.js';
import { attribute } from './format.js';
import { TABLE, isLong, isPart, label, parts as lettersOf } from './letter.js';
import { dress, inside, linesOf, paras, say, shape, twin } from './paras.js';
import { CM, Standard, family, isHead, isOldHindi, isReplaceable, roles as judge, withParts } from './plan.js';
import { PLAIN, altered, cut, fill, read } from './runs.js';
import { shape as frame } from './table.js';

export const MARK = 'PageSetter';                                               // of our notes in a document: the name of its template, and what we have put into header and footer
export const USUAL = '*';                                                       // in place of that name: the user wants the standard here
const FAR = 20000, NEAR = 3000, NONE = {}, SIDES = ['header', 'footer'];        // how many letters above and below are looked at for the parts of a letter
const isTable = (e) => e?.localName === 'table', INK = ['font', 'hindi', 'size', 'sizeBi'];

/** A piece of HTML as an element. */
function box(html) { const e = document.createElement('div'); e.innerHTML = html ?? ''; return e; }

/** What a header or footer says, with # for its numbers, and how many pictures it has; "" when it is empty. */
export function print(edge) {
  if (!edge?.html) return '';
  const e = box(edge.html), n = e.querySelectorAll('img,.box').length;
  return [...e.children].flatMap(inside).map((p) => p.textContent).join('\r').replace(/\d+/g, '#').trim() + (n ? `[${n}]` : '');
}

/** The same for all pages and for the first one. */
export function prints(section, side, file) {
  const all = print(file.edges[section.edges[side + ' default']]), first = section.first ? print(file.edges[section.edges[side + ' first']]) : '';
  return all + first && all + ' | ' + first;
}

/** Whether two of them say the same. Word writes other signs for pictures and line ends than this app. */
const alike = (a, b) => a.replace(/[\s/\x00-\x1f\uFFFC]/g, '') === b.replace(/[\s/\x00-\x1f\uFFFC]/g, '');

/** Whether the page number there is ours. */
const isCount = (edge) => { const e = box(edge?.html); return e.querySelectorAll('[data-f]').length === 2 && /^Page \d+ of \d+$/.test(e.textContent.trim()); };

export class Setter {
  headings = 0; dropped = 0;
  kept = false;                                                                 // the letterhead was not put in, because of the user's own header
  typing = false;                                                               // the user has just pressed Enter: empty lines above the cursor stay until there is text below them
  done = new WeakSet();                                                         // the tables that are set already
  next = '';                                                                    // what stands right below the text to set, "" when that is not written yet

  /** ed: the editor, or { file, doc } for a document that nobody sees. design: the standard or a template; templates: all there are, by their names. */
  constructor(ed, design, templates = new Map()) { Object.assign(this, { ed, file: ed.file, s: design, t: design.name ? design : undefined, templates }); }

  // ---------- a new, empty document ----------
  /** Page and styles only, so that text is in standard from its first letter. */
  prepare() {
    this.old = this.leaves();
    this.page(); this.styles(); this.head(false); this.numbers(); this.named();
  }

  // ---------- the whole document ----------
  /** asked: the user has pressed something for it. If not, a file keeps its header as it is. */
  whole(asked) {
    const { file, t, ed } = this, was = this.templates.get(file.vars.get(MARK));
    this.old = this.leaves();
    this.page(); this.styles();
    if (was && was.name !== t?.name) for (const e of this.top(was)) e.remove();                    // the letterhead of the template before, where it was typed into the text
    if (asked) this.head(t !== undefined && this.top(t).length > 0);
    this.numbers();
    this.paragraphs([...ed.doc.children], true, false);
    this.named();
    ed.dressed();
  }

  /** Whether the document had a template until now, and gets the standard. */
  leaves() { const note = this.file.vars.get(MARK); return !this.t && note !== undefined && note !== USUAL; }

  /** Notes in the document what it follows, so that it keeps that when another template is chosen. */
  named() { this.note(MARK, this.t ? this.t.name : this.templates.size ? USUAL : ''); }

  note(name, value) {
    const { vars } = this.file;
    if ((vars.get(name) ?? '') === value) return;
    if (value) vars.set(name, value); else vars.delete(name);
    this.file.varied = true;
  }

  /** Only the blocks from one to another. Pasted text also loses its colours and backgrounds. Returns the first one, which may be another element now. */
  part(from, to, pasted) {
    let blocks = [];
    for (let e = from; e; e = e === to ? null : e.nextElementSibling) blocks.push(e);
    if (pasted && blocks.some(isTable) && this.page()) this.ed.dressed();
    if (this.t) blocks = this.around(blocks);
    return this.paragraphs(blocks, !blocks[0].previousElementSibling, pasted);
  }

  /** The line above a paste or an answer: now it is known what follows it, so it may be a heading. */
  above(from) {
    const line = from.previousElementSibling, p = inside(from)[0];
    if (!line || this.t || isTable(line) || this.file.styles.role(p.dataset.s) || say(read(p, this.file)).trim() === '') return;                    // with a template, part() has looked at it
    this.paragraphs([line, from], !line.previousElementSibling, false);
  }

  /** Only margins and page numbers, after the user changed them. */
  pages() { this.page(); this.numbers(); this.ed.dressed(); }

  // ---------- pages ----------
  /** The numbers of the sections in the order of the text; undefined is the last one. */
  get order() { return [...[...this.ed.doc.children].map((e) => e.dataset.sect).filter((n) => n !== undefined), undefined]; }

  /** A section; with one given, that takes its place. */
  section(n, z) {
    const { file } = this;
    if (z && n === undefined) file.last = z; else if (z) file.sections = file.sections.map((s, i) => i === n ? z : s);
    return n === undefined ? file.last : file.sections[n];
  }

  /** The paper and the margins. Returns whether something is different now. */
  page() {
    const { file, s } = this, narrow = Math.min(s.wide, s.high), wide = Math.max(s.wide, s.high), { top, bottom, left, right, head, foot } = s, across = new Set();
    let tables = false, other = false;
    for (const e of this.ed.doc.children) {                                     // a table of seven or more columns needs a page on its side
      tables ||= isTable(e) && file.raw[e.dataset.t].columns.length > 6;
      if (e.dataset.sect !== undefined) { if (tables) across.add(e.dataset.sect); tables = false; }
    }
    if (tables) across.add(undefined);
    for (const n of this.order) {
      const z = this.section(n), land = s.wide > s.high || across.has(n) || !this.old && z.wide > z.high, now = paper(z, { wide: land ? wide : narrow, high: land ? narrow : wide, top, bottom, left, right, head, foot });
      if (now !== z) { this.section(n, now); other = true; }
    }
    if (file.settings?.one('w:mirrorMargins') && !file.plain) file.plain = file.varied = other = true;                    // else left and right swap on every second page
    return other;
  }

  /** "Page 1 of 3", only where the footer is empty. When it is not wanted, only our own is taken away. */
  numbers() {
    const { file, s, t } = this;
    if (!s.numbers && file.vars.has(MARK + 'Footers')) return;                  // the footer is the template's
    this.order.forEach((n, i) => {
      const z = this.section(n), one = (name) => {
        const edge = file.edges[z.edges[name]];
        if (!s.numbers) { if (isCount(edge)) this.give(n, name, ''); return; }
        if (print(edge) !== '' || box(edge?.html).querySelector('[data-x]')) return;
        const p = file.p.change(0, { align: 1, before: 0, after: 0, lines: 12, rule: 5 }, NONE), field = (what) => `<span class="x" contenteditable="false" data-x="${file.raw.push(`<w:fldSimple w:instr=" ${what} "><w:r><w:t>1</w:t></w:r></w:fldSimple>`) - 1}" data-f="${what}">1</span>`;
        this.give(n, name, `<p data-p="${p}">Page ${field('PAGE')} of ${field('NUMPAGES')}</p>`);
      };
      if (i === 0 || z.edges['footer default']) one('footer default');          // else it has that of the section before
      if (t && i === 0 && z.first) one('footer first');
    });
  }

  /** Gives a section a header or footer, or takes it away when html is empty. rels: what the raw parts in it point to. */
  give(n, name, html, rels = {}) {
    const { file } = this, { xml, ...z } = this.section(n), { [name]: id, ...others } = z.edges;
    if (!html) { if (id) this.section(n, { ...z, edges: others }); return; }
    const mine = content(html, file), side = name.slice(0, 6), is = (e) => e?.name.includes(side) && content(e.html, file) === mine;
    if (id && is(file.edges[id])) return;
    const old = Object.keys(file.edges).find((key) => key.startsWith('edge') && is(file.edges[key]) && JSON.stringify(file.edges[key].rels) === JSON.stringify(rels));
    if (old) { this.section(n, { ...z, edges: { ...others, [name]: old } }); return; }                  // made here before
    let k = 1;
    const path = () => `${file.main.replace(/[^/]*$/, '')}${side}${k}.xml`, taken = new Set(Object.values(file.edges).map((e) => e.name));
    while (file.files.has(path()) || taken.has(path()) || file.edges['edge' + k]) k++;
    file.edges = { ...file.edges, ['edge' + k]: { name: path(), html, rels, changed: true } };
    this.section(n, { ...z, edges: { ...others, [name]: 'edge' + k } });
  }

  // ---------- the letterhead of a template: it goes into the header and footer, so that the text below can be set freely ----------
  /** Gives the pages the header and footer of the template, or takes away those of the one before. The user's own stay. typed: the letterhead stands in the text of this document already. */
  head(typed) {
    const { file, t } = this, [n] = this.order, from = t?.letterhead ? t.paper : undefined, free = SIDES.map((side) => this.free(n, side)), source = from && t.opening;
    let block = typed ? undefined : from && t.block;
    const set = (what) => { const { xml, ...z } = this.section(n); this.section(n, paper(z, what)); }, first = MARK + 'First';
    if (block && !free[0]) { block = undefined; this.kept = true; }
    const own = from !== undefined && (t.firstPage || block !== undefined);     // the first page has another header than the others
    if (own && !this.section(n).first) {
      set({ first: true }); this.note(first, '1');
      SIDES.forEach((side, i) => { const e = file.edges[this.section(n).edges[side + ' default']]; if (!free[i] && e) this.give(n, side + ' first', e.html, { ...e.rels }); });             // the user's own, on the first page too
    } else if (!own && file.vars.has(first)) {
      SIDES.forEach((side, i) => { if (free[i]) this.give(n, side + ' first', ''); });
      set({ first: false }); this.note(first, '');
    }
    SIDES.forEach((side, i) => {
      if (!free[i]) { this.kept ||= from !== undefined && prints(source, side, from) !== ''; return; }
      for (const kind of ['default', 'first']) {
        if (kind === 'first' && !this.section(n).first) continue;
        const edge = from?.edges[source.edges[`${side} ${t.firstPage ? kind : 'default'}`]], rels = {};
        let html = print(edge) ? this.bring([...box(edge.html).children], edge.rels, rels) : '';
        if (kind === 'first' && i === 0 && block) {
          const room = (t.top - t.head) * CM;                                   // the header begins higher up than the text did
          if (!html && room > 1) html = `<p data-p="${file.p.change(0, { before: 0, after: 0, lines: room, rule: 4 }, NONE)}"><span data-r="${file.r.change(0, { size: 1, sizeBi: 1 }, NONE)}"><br></span></p>`;
          html += this.bring(block, from.links, rels);
        }
        this.give(n, side + ' ' + kind, html, rels);
      }
      this.note(MARK + side[0].toUpperCase() + side.slice(1) + 's', prints(this.section(n), side, file));
    });
  }

  /** Part of a letterhead as HTML for this file. */
  bring(all, old, rels) { return carry(all, this.t.paper, this.file, this.t.photos, { old, rels }).map((e) => e.outerHTML).join(''); }

  /** Whether there is no header (or footer), or only what we have put there. */
  free(n, side) {
    const { file } = this, z = this.section(n), now = prints(z, side, file), note = file.vars.get(`${MARK}${side[0].toUpperCase()}${side.slice(1)}s`);
    return now === '' || note !== undefined && alike(now, note) || side === 'footer' && isCount(file.edges[z.edges['footer default']]);
  }

  /** The first blocks of the document that are the letterhead of a template, typed into the text. */
  top(t) {
    const lines = [], blocks = [];
    for (let e = this.ed.doc.firstElementChild, n = 0; e && n < 5000; e = e.nextElementSibling) for (const l of linesOf(e, this.file)) { lines.push(l); blocks.push(e); n += l.length + 1; }
    return [...new Set(blocks.slice(0, t.typed(lines)))];
  }

  // ---------- styles, so that new typing follows the same standard ----------
  styles() {
    const { file: { styles }, s, t, old } = this;
    for (const role of ['body', 'title', 'h1', 'h2', 'h3', 'list']) {           // list: what the buttons for bullets and numbers use
      const id = styles.for(role), one = styles.list.get(id), up = styles.under(id), head = isHead(role), what = { before: 0, after: s.between(role, 'body') };
      let k = s.of(role);
      if (isOldHindi(k.font) && this.ed.doc.textContent.trim() !== '') k = plain(k, role);         // what is written already would turn into other letters
      const ink = !isOldHindi(styles.r(id).font) || isOldHindi(k.font) ? only(k, INK) : {};
      Object.assign(what, { lines: k.lines, rule: k.rule }, role === 'list' ? { same: false } : { align: k.align }, head && { keepNext: true }, role === 'title' && { bare: true });
      if (head) Object.assign(ink, { bold: k.bold ?? true, italic: k.italic ?? false, apart: 0 });                             // Word's own title has its letters closer together
      if (head || t || old) ink.color = k.color ?? 'auto';
      styles.set(id, this.file.p.alter(one.p, what, up.p), this.file.r.alter(one.r, ink, up.r));
    }
  }

  // ---------- the parts of a letter, for a template ----------
  /** The lines above a block, or below it: [block, line], from top to bottom. */
  lines(e, way, most) {
    const all = [];
    for (let n = 0; (e = e[way]) && n < most;) { const l = linesOf(e, this.file); n += l.reduce((a, x) => a + x.length + 1, 0); all.push(l.map((x) => [e, x])); }
    return (way === 'previousElementSibling' ? all.reverse() : all).flat();
  }

  /** Lines of an address that end in Shift+Enter become paragraphs of their own. Returns the blocks that stand there now. */
  split(blocks) {
    const { file, ed } = this, text = (e) => say(read(e, file));
    if (!blocks.some((e) => !isTable(e) && text(e).includes('\n'))) return blocks;
    const all = this.lines(blocks[0], 'previousElementSibling', FAR).map((x) => x[1]), at = [];
    for (const e of blocks) { at.push(all.length); all.push(...(isTable(e) ? linesOf(e, file) : text(e).split('\n'))); }
    at.push(all.length); all.push(...this.lines(blocks.at(-1), 'nextElementSibling', NEAR).map((x) => x[1]));
    const parts = lettersOf(all), { place } = ed;
    return blocks.flatMap((e, i) => {
      if (isTable(e) || at[i + 1] - at[i] < 2 || !parts.slice(at[i], at[i + 1]).some(Boolean)) return [e];
      const made = [e], end = e.dataset.sect, here = place && [place.a, place.z].map((x) => ({ ...x }));
      for (let rest = read(e, file), n; (n = say(rest).indexOf('\n')) >= 0;) {
        const p = made.at(-1), next = twin(p), [a, z] = cut(rest, n);
        rest = z.slice(z.findIndex((x) => x.node) + 1); rest.look = rest[0]?.look ?? a.at(-1)?.look ?? PLAIN;
        fill(p, a, rest.look); fill(next, rest, rest.look); p.after(next); made.push(next);
        shape(p, { after: 0 }, file); shape(next, { before: 0 }, file);
        for (const x of here ?? []) if (x.p === p && x.at > n) { x.p = next; x.at -= n + 1; }
      }
      if (end !== undefined) { delete e.dataset.sect; made.at(-1).dataset.sect = end; }
      if (here) ed.stay({ a: here[0], z: here[1] });
      return made;
    });
  }

  /**
   * The lines around a line tell what it is: a name below "Yours faithfully" is the signature. Where a line above has become another part
   * through what is new, the work begins there, else one line above, which may be a heading now.
   */
  around(blocks) {
    const now = this.split(blocks), { file } = this, up = this.lines(now[0], 'previousElementSibling', FAR), texts = up.map((x) => x[1]);
    if (!up.length) return now;
    const before = lettersOf(texts), after = lettersOf([...texts, ...now.flatMap((e) => linesOf(e, file)), ...this.lines(now.at(-1), 'nextElementSibling', NEAR).map((x) => x[1])]);
    let i = 0;
    while (i < up.length - 1 && before[i] === after[i]) i++;
    for (let k = i; k < up.length; k++) if (before[k] !== '' && after[k] === '') { const p = up[k][0], all = read(p, file); fill(p, all.map((x) => ({ ...x, look: altered(x.look, { clear: true }, NONE, file) })), PLAIN); }                    // no signature after all: plain letters again
    return [...new Set(up.slice(i).map((x) => x[0])), ...now];
  }

  /** Puts the parts of a letter among the roles, and gives the line above the space it needs now. */
  letters(ps, roles) {
    const { t, file } = this, first = ps[0].e, up = this.lines(first, 'previousElementSibling', FAR), lines = [...up.map((x) => x[1]), ...ps.map((x) => x.line), ...this.lines(ps.at(-1).e, 'nextElementSibling', NEAR).map((x) => x[1])], parts = lettersOf(lines), n = up.length;
    roles = withParts(roles, parts.slice(n, n + ps.length));
    if (!t) return roles;
    if (!n) roles.fill('letterhead', 0, Math.min(t.typed(lines), ps.length));
    let k = n + ps.length;
    while (k < lines.length && lines[k].trim() === '') k++;
    this.next = k === lines.length ? '' : lines[k].endsWith(TABLE) ? 'table' : parts[k] || 'body';
    if (!n || lines[n - 1].trim() === '' || lines[n - 1].endsWith(TABLE)) return roles;
    const line = up[n - 1][0];
    shape(line, { after: this.after(parts[n - 1] || file.styles.role(line.dataset.s) || (+line.dataset.num ? 'list' : 'body'), ps, roles, 0) }, file);
    return roles;
  }

  /** The space between a paragraph and the first one that stays from here on. While nothing is written there yet, an address goes on. */
  after(role, ps, roles, i) {
    while (i < ps.length && (roles[i] === 'drop' || ps[i].empty)) i++;
    const below = i < ps.length ? roles[i] : this.next;
    return this.s.between(role, below || (isLong(role) ? role : 'body'));
  }

  // ---------- setting them ----------
  /** Sets these blocks. top: they are the first of the document. Returns the first one that is there now. */
  paragraphs(blocks, top, pasted) {
    const { file, ed, s } = this, { place } = ed;
    this.here = place && [{ ...place.a }, { ...place.z }];
    const ps = paras(blocks, file);
    ps.forEach((x, i) => { if (x.role === 'title' && !(top && i < 15 && x.text.trim() !== '' && x.text.length <= 200)) x.role = ''; });                    // a logo or an empty line may stand above the title
    this.inks = new Map(); this.looks = new Map(); this.texts = new Map();
    for (const x of ps) for (const { text, look } of x.all) if (text) { const f = this.fontOf(look, x.p); if (!this.texts.has(f)) this.texts.set(f, []); this.texts.get(f).push(text); }
    let roles = this.roles(ps, s.headings, top, top || pasted);
    if (this.t || this.old) roles = this.letters(ps, roles);
    else if (ps.some((x, i) => isHead(roles[i]) && x.role === '')) { const parts = this.letters(ps, roles); roles = roles.map((r, i) => isHead(r) && ps[i].role === '' && isPart(parts[i]) ? 'body' : r); }        // a name in capitals below "Yours faithfully"
    this.restyle(ps, roles);
    ps.forEach((x, i) => { if (roles[i] !== 'drop' && roles[i] !== 'table' && roles[i] !== 'letterhead') this.dress(x, ps, roles, i, pasted); });
    const typed = new Set(ps.filter((_, i) => roles[i] === 'letterhead').map((x) => x.e));
    for (const e of blocks) if (isTable(e) && !typed.has(e) && !this.done.has(e)) this.table(e, pasted);
    this.pictures(blocks);
    const left = this.drop(ps, roles, this.t !== undefined);
    if (this.here) ed.stay({ a: this.here[0], z: this.here[1] });
    return left;
  }

  /** What each paragraph is. An empty one stays at the end of the document, where the user is about to write, and between two tables: with nothing between them, Word makes them one. */
  roles(ps, find, top, level) {
    const roles = judge(ps, find, top, level), last = ps.length - 1;
    this.below = isTable(ps[0].e.previousElementSibling);
    ps.forEach((x, i) => {
      if (roles[i] === 'drop' && (!x.e.nextElementSibling || this.writing(ps, i) || (i < last ? ps[i + 1].table : isTable(x.e.nextElementSibling)) && this.afterTable(ps, roles, i))) roles[i] = 'body';
    });
    return roles;
  }

  /** Whether the user is about to write in this empty paragraph (or, while typing, in an empty one right below it). */
  writing(ps, i) {
    if (!this.here) return false;
    const [{ p, at }] = this.here;
    for (; i < ps.length && ps[i].empty; i++) {
      if (ps[i].p === p) return true;
      if (!this.typing) return false;
      if (at === 0 && ps[i].p.nextElementSibling === p) return true;
    }
    return false;
  }

  /** Whether this comes right after a table, once the empty lines between are gone. */
  afterTable(ps, roles, i) { do i--; while (i >= 0 && roles[i] === 'drop'); return i < 0 ? this.below : ps[i].table; }

  /** Headings get their style. Parts of a letter lose it: the AI likes to make a heading of the subject. */
  restyle(ps, roles) {
    ps.forEach((x, i) => {
      const role = roles[i], head = isHead(role);
      if (role === 'drop') this.dropped++;
      if (head) this.headings++;
      if (head ? x.role !== '' : x.role === '' || !isPart(role)) return;
      const q = dress(x.p, head ? role : 'body', this.file), one = x.all.every((y) => y.look.r === x.all[0].look.r && y.look.i === x.all[0].look.i && y.look.u === x.all[0].look.u);
      for (const y of this.here ?? []) if (y.p === x.p) y.p = q;
      x.p = x.e = q;
      delete q.dataset.p;
      if (one) x.plain = true;                                                  // no part of it has a look of its own: the style says all
    });
  }

  /** Sets one paragraph. */
  dress(x, ps, roles, i, pasted) {
    const { file } = this, { p, all } = x, role = roles[i], k = this.look(role), side = this.side(x, role, k), part = isPart(role);
    const what = { before: this.afterTable(ps, roles, i) ? this.s.between('table', role) : 0, after: this.after(role, ps, roles, i + 1), lines: k.lines, rule: k.rule };
    if (role !== 'list' && role !== 'toc') Object.assign(what, { left: k.left, right: k.right, first: k.first });
    if (side !== undefined) what.align = side;
    if (isHead(role)) what.keepNext = true;
    if (pasted) what.bare = true;
    if (role === 'list') what.same = false;
    if (part && k.tabs?.length && x.text.trim().includes('\t')) what.tabs = k.tabs;
    shape(p, what, file);

    let now = this.ink(x, all, k, role, pasted);
    const n = part ? label(x.text) : 0;
    if (n > 0 && (k.labelBold !== k.bold || k.labelUnder !== k.under)) {        // the word "Subject:" in front of a line
      const [a, z] = cut(now ?? all, n), style = file.styles.r(p.dataset.s);
      now = [...a.map((y) => ({ ...y, look: altered(y.look, { bold: k.labelBold, under: k.labelUnder }, style, file) })), ...z];
    }
    if (now || x.plain) fill(p, now ?? all, (now ?? all).look);
  }

  look(role) { if (!this.looks.has(role)) this.looks.set(role, this.s.of(role)); return this.looks.get(role); }
  fontOf(look, p) { const { r, styles } = this.file; return r.get(look.r).look.font ?? styles.r(p.dataset.s).font; }

  /** The pieces of a paragraph with the letters that they are to have, or undefined when they have them. */
  ink(x, all, k, role, pasted) {
    const { file } = this, s = x.p.dataset.s, cell = role === 'table' && /font-(size|family)/.test(x.p.parentElement.getAttribute('style') ?? ''), style = cell ? this.open(s) : file.styles.r(s);
    let other = false;
    const one = (look) => {
      if (x.plain) look = { ...PLAIN, a: look.a, up: look.up, x: look.x };
      const key = [role, s, look.r, look.b, look.i, look.u, look.a !== '', cell].join();
      let to = this.inks.get(key);
      if (!to) {
        const own = file.r.get(look.r).look, color = own.color ?? style.color ?? 'auto', what = this.font(own.font ?? style.font ?? '', k, role);
        for (const w of ['bold', 'italic', 'under']) if (k[w] !== undefined && !(w === 'under' && look.a)) what[w] = k[w];
        if (look.a) ; else if (pasted || isHead(role) || isPart(role)) what.color = k.color ?? 'auto';                           // a link stays blue
        else if (this.old || k.color !== undefined && (color === 'auto' || color === '000000')) what.color = k.color ?? 'auto';                 // coloured words in the text stay
        if (pasted) what.bare = true;
        this.inks.set(key, to = altered(look, what, style, file));
      }
      if (to.r === look.r && to.b === look.b && to.i === look.i && to.u === look.u) return look;
      other = true;
      return { ...look, r: to.r, b: to.b, i: to.i, u: to.u };
    };
    const now = all.map((y) => ({ ...y, look: one(y.look) }));
    now.look = one(all.look);
    return other ? now : undefined;
  }

  /** The letters of a style, when a table says something else about them. */
  open(s) { this.opens ??= new Map(); if (!this.opens.has(s)) this.opens.set(s, { ...this.file.styles.r(s), font: undefined, hindi: undefined, size: undefined, sizeBi: undefined }); return this.opens.get(s); }

  /** What letters of a font get: the size of a look, and its font where that can be. */
  font(name, k, role) {
    const hindi = isOldHindi(k.font);
    if (isOldHindi(name)) return !hindi ? {} : { ...(family(name) === family(k.font) && { font: k.font }), size: k.size };
    const { font, hindi: other, size, sizeBi } = hindi ? plain(k, role) : k;
    return { ...(name !== font && this.replaceable(name) && { font }), ...(other && { hindi: other }), size, sizeBi };
  }

  /** Whether text in this font can get another one. */
  replaceable(font) {
    const texts = this.texts.get(font);
    if (typeof texts !== 'boolean') this.texts.set(font, isReplaceable(font, texts?.join('\n') ?? ''));
    return this.texts.get(font);
  }

  /** The alignment a paragraph is to have. undefined: its own stays. */
  side({ text, align }, role, k) {
    const lines = text.includes('\n');                                          // justify stretches lines that end in Shift+Enter
    if (role === 'toc') return align === 3 ? 0 : undefined;
    if (isPart(role)) return k.align;
    if (align !== 0 && align !== 3) return undefined;
    if (this.t || role === 'title') return lines && k.align === 3 ? 0 : k.align;
    return isHead(role) || k.align !== 3 || text.trim() === '' ? undefined : lines ? 0 : 3;
  }

  /** Sets a table: small lines, as wide as the text, and its heading is never left alone at the end of a page. */
  table(e, pasted) {
    this.done.add(e);
    const { file } = this, { parts, columns } = file.raw[e.dataset.t], less = columns.length > 6 ? 0.8 : 1, look = this.look('table'), half = (n) => Math.round(n * less * 2) / 2, k = { ...look, size: half(look.size), sizeBi: half(look.sizeBi) };
    const head = e.rows.length > 1 && e.rows[0].textContent.length < 500 ? e.rows[0] : undefined;                  // a long first row is text: it may begin there
    for (const p of inside(e)) {
      const own = file.p.get(+p.dataset.p || 0).look.align ?? file.styles.p(p.dataset.s).align, now = this.ink({ p }, read(p, file), k, 'table', pasted);
      shape(p, { before: 0, after: 0, lines: k.lines, rule: k.rule, ...(own === 3 && { align: 0 }), ...(head?.contains(p) && { keepNext: true }), ...(pasted && { bare: true }) }, file);
      if (now) fill(p, now, now.look);
    }
    if (attribute(parts.tblW, 'type') === 'pct' && attribute(parts.tblW, 'w') === '5000') return;
    const z = this.sectionOf(e), by = (z.wide - (z.left + z.right) * CM) * 20 / columns.reduce((a, c) => a + c, 0), size = (n) => Math.round(n * by);
    for (const td of e.querySelectorAll('td[data-x]')) if (td.closest('table') === e) { const raw = file.raw[td.dataset.x], now = raw.replace(/<w:tcW [^>]*\/>/, (t) => attribute(t, 'type') === 'dxa' ? `<w:tcW w:w="${size(attribute(t, 'w'))}" w:type="dxa"/>` : t); if (now !== raw) td.dataset.x = file.raw.push(now) - 1; }
    const { tblInd, ...rest } = parts;
    frame(e, file, { ...rest, tblW: '<w:tblW w:w="5000" w:type="pct"/>' }, columns.map(size));
  }

  /** The section that a block belongs to. */
  sectionOf(e) { while (e && e.dataset.sect === undefined) e = e.nextElementSibling; return this.section(e?.dataset.sect); }

  /** A photo is not wider than the text. */
  pictures(blocks) {
    for (const e of blocks) for (const img of e.querySelectorAll('img[data-m]')) {
      const wide = parseFloat(img.style.width), high = parseFloat(img.style.height), room = this.sectionOf(e).wide - (this.s.left + this.s.right) * CM;
      if (!(wide > room + 0.5) || !high || /float|absolute/.test(img.getAttribute('style'))) continue;
      img.style.width = Math.round(room * 100) / 100 + 'pt'; img.style.height = Math.round(high * room / wide * 100) / 100 + 'pt';
    }
  }

  /** Takes away the empty paragraphs. blanks: also the blanks and tabs in front of a line, for a template moves it to its place in another way. Returns the first block that is left. */
  drop(ps, roles, blanks) {
    const { here } = this, gone = new Set(ps.filter((_, i) => roles[i] === 'drop').map((x) => x.p));
    for (const y of here ?? []) if (gone.has(y.p)) { let e = y.p; while (gone.has(e)) e = e.nextElementSibling; Object.assign(y, { p: inside(e)[0], at: 0 }); }                     // the last paragraph always stays
    let first = ps[0].e;
    while (gone.has(first)) first = first.nextElementSibling;
    for (const p of gone) p.remove();
    if (blanks) ps.forEach((x, i) => {
      const lead = roles[i] === 'body' || isPart(roles[i]) ? /^[ \t\u00a0]*/.exec(x.text)[0].length : 0;
      if (!lead || x.text.trim() === '') return;
      const all = read(x.p, this.file), [, rest] = cut(all, lead);
      fill(x.p, rest, all.look);
      for (const y of here ?? []) if (y.p === x.p) y.at = Math.max(0, y.at - lead);
    });
    return first;
  }

  /** Takes away the empty paragraphs from one block to another, and leaves everything else as it is. Returns the first one that is left. */
  tidy(from, to) {
    const { ed, file } = this, blocks = [], { place } = ed;
    for (let e = from; e; e = e === to ? null : e.nextElementSibling) blocks.push(e);
    this.here = place && [{ ...place.a }, { ...place.z }];
    const ps = paras(blocks, file), first = this.drop(ps, this.roles(ps, false, false, false), false);
    if (this.here) ed.stay({ a: this.here[0], z: this.here[1] });
    return first;
  }

  /** For a table the user has just made, or pasted something into, or that got its data. */
  tableAt(e, pasted) {
    this.inks = new Map(); this.looks = new Map(); this.texts = new Map();
    this.page();
    this.table(e, pasted);
    this.ed.dressed();
  }
}

const only = (k, names) => Object.fromEntries(names.filter((n) => k[n] !== undefined && k[n] !== '').map((n) => [n, k[n]]));

/** The same look with a font for text that anyone can read, in place of an old Hindi one. */
const plain = (k, role) => ({ ...k, ...only(new Standard().of(role), INK) });
