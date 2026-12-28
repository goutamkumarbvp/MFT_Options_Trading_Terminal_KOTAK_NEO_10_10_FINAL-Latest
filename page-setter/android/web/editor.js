// Writing on the page. Letters inside a paragraph are put in and taken out by the browser itself, so that every keyboard works as it does everywhere else on the phone.
// Whatever goes beyond one paragraph, and every command, is done here. Each change can be taken back.
import { blockOf, isParagraph, offset, paragraphOf, spot, textOf } from './dom.js';
import { ready } from './fonts.js';
import { wordAndEnter } from './keyboard.js';
import { bullets, numbers } from './lists.js';
import { dress, empty, inside, shape, twin } from './paras.js';
import { LINK, PLAIN, altered, cut, edit, fill, hex, lookAt, pieces, read, seen } from './runs.js';
import { addColumn, addRow, grid, newTable, removeColumn, removeRow } from './table.js';

const PAUSE = 400, SOON = 280, STEPS = 200, HEAVY = 2e7;                        // ms without a letter that end a step, and until the pages are worked out; steps that are kept, and their letters
const make = (tag) => document.createElement(tag), ALL = 'p,h1,h2,h3';
const STRAY = 'font,div,span:not([class]):not([data-r]),:is(b,i,u,s,sup,sub,a,span,ins)[style]';          // what a browser leaves behind, but no Word file has

/** Blocks from their HTML. */
export function elements(html) {
  const t = make('template');
  t.innerHTML = html.join('');
  if (t.content.childElementCount === html.length) return [...t.content.children];
  return html.map((h) => { t.innerHTML = h; return t.content.firstElementChild ?? empty(); });
}

export class Editor {
  touched = new Set(); near = new Set(); dirty = new Set(); was = new WeakMap(); list = []; steps = []; at = 0;

  /** on: { write(kind), state(), copy(taken, data, gone), paste(data) }: what the app does when something was written, when the cursor has moved, and with the clipboard. */
  constructor(pages, look, on) {
    Object.assign(this, { pages, look, on, doc: pages.doc });
    const { doc } = this, listen = (name, work, on = doc) => on.addEventListener(name, work.bind(this));
    document.execCommand('styleWithCSS', false, 'true');                        // a browser then writes a look as CSS, which runs.js reads
    this.watch = new MutationObserver((all) => { this.note(all); this.soon(); });
    this.watch.observe(doc, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-s', 'data-p', 'data-r', 'data-num', 'data-lv', 'data-sect', 'data-x', 'data-m', 'data-t', 'data-h', 'style', 'href', 'colspan', 'rowspan'] });
    wordAndEnter(doc, () => this.broken());
    listen('beforeinput', this.before);
    listen('input', () => { this.soon(); clearTimeout(this.pause); this.pause = setTimeout(() => this.commit(), PAUSE); this.on.write('letter'); });
    listen('compositionstart', () => { this.composing = true; const { place } = this; if (place && !place.one) this.quiet(() => this.select(this.remove(place.a, place.z))); });
    listen('compositionend', () => { this.composing = false; this.soon(); });
    listen('keydown', this.key);
    listen('copy', (e) => { e.preventDefault(); if (!this.place?.one) this.on.copy(this.taken(), e.clipboardData, false); });
    listen('cut', (e) => { e.preventDefault(); if (this.place?.one || this.locked) return; this.on.copy(this.taken(), e.clipboardData, true); this.erase(); });
    listen('paste', (e) => { e.preventDefault(); if (!this.locked) this.on.paste(e.clipboardData); });
    listen('dragstart', (e) => e.preventDefault());
    document.fonts.addEventListener('loadingdone', () => { if (this.file) this.measure(); });                  // letters have another width now
    listen('selectionchange', () => { this.asked ??= requestAnimationFrame(() => { this.asked = undefined; this.seen(); }); }, document);
  }

  // ---------- opening ----------
  /** Shows a document: its first page at once, the rest right after that. */
  async open(file) {
    const { doc, pages } = this;
    clearTimeout(this.pause); clearTimeout(this.later);
    this.file = file; this.kept = undefined; this.start = null; this.steps = []; this.at = 0;
    doc.contentEditable = 'false';
    const text = file.text(), first = text.next().value;
    this.look.open(file);
    doc.textContent = ''; pages.open(file);
    const add = (html) => { const all = elements(html); all.forEach((e, i) => this.was.set(e, html[i])); doc.append(...all); this.whole(); this.labels(); for (const e of all) pages.finish(e); pages.update(); this.watch.takeRecords(); };
    add(first ?? []);
    if (first) {
      await ready(doc);
      await new Promise((go) => requestAnimationFrame(() => setTimeout(go)));
      if (this.file !== file) return false;                                     // another one was opened meanwhile
      const rest = [...text].flat();
      if (rest.length) add(rest);
    }
    this.locked = file.locked;
    doc.contentEditable = String(!this.locked);
    for (const e of doc.children) if (!this.was.has(e)) this.was.set(e, e.outerHTML);                      // whole() has made it
    this.touched.clear(); this.near.clear(); this.dirty.clear(); this.moved = this.shifted = false;
    this.list = [...doc.children]; this.more = file.state;
    return true;
  }

  // ---------- where the user is ----------
  /** The place of a node in the text: { p, at }. end: rather the end of a paragraph than the beginning of the next. */
  where(node, off, end) {
    const p = paragraphOf(node);
    if (p && this.doc.contains(p)) return { p, at: offset(p, node, off) };
    const r = document.createRange(), all = [...this.doc.querySelectorAll(ALL)];
    r.setStart(node, off);
    const next = all.findIndex((q) => r.comparePoint(q, 0) >= 0), last = all[next < 0 ? all.length - 1 : next - 1];
    return last && (next < 0 || end) ? { p: last, at: textOf(last).length } : { p: all[next], at: 0 };
  }

  /** What is selected: { a, z, one }, a before z; one: it is only the cursor. While the user is somewhere else, where he was. Undefined when that is gone. */
  get place() {
    const s = getSelection();
    if (s.rangeCount && this.doc.contains(s.anchorNode) && this.doc.contains(s.focusNode)) {
      const r = s.getRangeAt(0), a = this.where(r.startContainer, r.startOffset), z = r.collapsed ? a : this.where(r.endContainer, r.endOffset, true);
      return this.kept = { a, z, one: a.p === z.p && a.at === z.at };
    }
    return this.kept?.a.p.isConnected && this.kept.z.p.isConnected ? this.kept : undefined;
  }

  select(a, z = a) {
    if (!a?.p.isConnected || !z.p.isConnected) return;
    const one = a.p === z.p && a.at === z.at;
    getSelection().setBaseAndExtent(...spot(a.p, a.at, one && a.at > 0), ...spot(z.p, z.at, z.at > 0));
    this.kept = { a, z, one };
  }

  /** The cursor after a change of the text around it. The keyboard of the phone does not come for that. */
  stay({ a, z }) {
    const s = getSelection();
    if (s.rangeCount && this.doc.contains(s.anchorNode)) this.select(a, z); else this.kept = { a, z, one: a.p === z.p && a.at === z.at };
  }

  /** A place as numbers, which stay right when the elements are made anew. */
  mark(place = this.place) {
    if (!place) return null;
    const of = ({ p, at }) => { const b = blockOf(this.doc, p); return { i: [...this.doc.children].indexOf(b), j: inside(b).indexOf(p), at }; };
    return { a: of(place.a), z: of(place.z) };
  }

  find(m) { const b = this.doc.children[Math.min(m.i, this.doc.childElementCount - 1)], all = inside(b), p = all[Math.min(m.j, all.length - 1)]; return { p, at: Math.min(m.at, textOf(p).length) }; }
  restore(m) { if (m) this.select(this.find(m.a), this.find(m.z)); }

  /** All paragraphs from one to another. */
  between(p, q) {
    if (p === q) return [p];
    const a = blockOf(this.doc, p), all = [];
    for (let b = a; b; b = b.nextElementSibling) { all.push(...inside(b)); if (b.contains(q)) break; }
    return all.slice(all.indexOf(p), all.indexOf(q) + 1);
  }

  /** What is selected, paragraph by paragraph: [p, from, to]. */
  parts({ a, z } = this.place) { return this.between(a.p, z.p).map((p) => [p, p === a.p ? a.at : 0, p === z.p ? z.at : textOf(p).length]); }

  // ---------- what has changed ----------
  note(records) {
    for (const r of records) {
      if (r.target === this.doc) { this.moved = true; for (const n of r.addedNodes) if (n.nodeType === 1) { this.touched.add(n); for (const p of inside(n)) this.near.add(p); } continue; }
      const e = r.target.nodeType === 1 ? r.target : r.target.parentElement, b = e && blockOf(this.doc, e);
      if (!b || r.type === 'attributes' && e.classList.contains('t')) continue;
      this.touched.add(b);
      const p = paragraphOf(e);
      if (p) this.near.add(p); else for (const q of inside(b)) this.near.add(q);
    }
  }

  soon() { this.frame ??= requestAnimationFrame(() => { this.frame = undefined; this.settle(true); }); }

  /** Brings the page in order after a change. lazy: when that takes long, the pages may wait until the user stops writing. */
  settle(lazy) {
    this.note(this.watch.takeRecords());
    if (!this.touched.size && !this.near.size && !this.moved) return;
    if (this.moved) { this.whole(); this.note(this.watch.takeRecords()); }
    const { touched, near } = this, later = [];
    let lists = this.moved;
    for (const p of near) {
      if (!p.isConnected) continue;
      if (p.querySelector(STRAY)) if (this.composing) later.push(p); else { const { place } = this, at = this.mark(place); fill(p, read(p, this.file)); if (place?.a.p === p || place?.z.p === p) this.restore(at); }
      const hindi = /[\u0900-\u097F]/.test(p.textContent);
      if (hindi !== (p.lang === 'hi')) if (hindi) p.lang = 'hi'; else p.removeAttribute('lang');
      lists ||= p.dataset.num !== undefined || p.dataset.n !== undefined;
    }
    for (const b of touched) if (b.parentNode === this.doc) { delete b.dataset.k; this.pages.finish(b); this.dirty.add(b); }
    if (lists) this.labels();
    this.pages.forget(touched);
    this.shifted ||= this.moved; this.moved = false;
    touched.clear(); near.clear(); this.watch.takeRecords();
    for (const p of later) near.add(p);                                         // the keyboard is still at work in it
    this.lay(lazy);
  }

  /** The text always has a paragraph, also below a table that comes last, and nothing but paragraphs and tables. */
  whole() {
    const { doc } = this;
    for (const n of [...doc.childNodes]) {
      if (isParagraph(n) || n.localName === 'table') continue;
      if (n.nodeType !== 1 && !/\S/.test(n.data ?? '')) { n.remove(); continue; }
      const p = make('p');
      n.replaceWith(p); p.append(...(n.nodeType === 1 ? n.childNodes : [n]));
      if (!p.firstChild) p.append(make('br'));
    }
    if (!isParagraph(doc.lastElementChild)) doc.append(empty());
    if (!this.file.sections.length) return;
    const ends = new Map();
    for (const e of doc.children) if (e.dataset.sect !== undefined) { ends.get(e.dataset.sect)?.removeAttribute('data-sect'); ends.set(e.dataset.sect, e); }                // the browser has made two of one
  }

  /** Counts the items of all lists. */
  labels() {
    const count = this.file.lists.counter();
    for (const e of this.doc.querySelectorAll('[data-num],[data-n]')) {
      const n = +e.dataset.num ? count(+e.dataset.num, +(e.dataset.lv ?? 0)) : undefined;
      if (n === undefined) delete e.dataset.n; else if (e.dataset.n !== n) e.dataset.n = n;
    }
  }

  lay(lazy) {
    clearTimeout(this.later);
    if (!this.pages.update(lazy)) this.later = setTimeout(() => { this.pages.update(); this.reveal(); }, SOON);
  }

  // ---------- steps back and forth ----------
  /** Ends a step: what has changed since the last one can be taken back at once. kind: what the step is. */
  commit(kind = 'letter') {
    clearTimeout(this.pause);
    if (!this.file) return;
    if (this.blank) { const { place } = this; if (place?.one && this.blank.p === place.a.p && this.blank.at === place.a.at) return; this.clean(); }        // a look is waiting for its first letter
    this.settle();
    const { was, dirty } = this, more = this.file.state, other = !same(more, this.more);
    if (dirty.size || this.shifted || other) {
      const now = [...this.doc.children], old = this.list, is = (a, b) => a === b && !dirty.has(a);
      let a = 0, z = 0;
      while (a < now.length && a < old.length && is(old[a], now[a])) a++;
      while (z < now.length - a && z < old.length - a && is(old[old.length - 1 - z], now[now.length - 1 - z])) z++;
      const before = old.slice(a, old.length - z).map((e) => was.get(e)), after = now.slice(a, now.length - z).map((e) => { if (dirty.has(e) || !was.has(e)) was.set(e, e.outerHTML); return was.get(e); });
      if (other || before.length !== after.length || before.some((h, i) => h !== after[i])) {
        this.steps.length = this.at;
        this.steps.push({ kind, at: a, before, after, from: this.start, to: this.mark(), more: other && [this.more, more], size: [...before, ...after].reduce((n, h) => n + h.length, 0) });
        for (let size = this.steps.reduce((n, s) => n + s.size, 0); this.steps.length > 1 && (this.steps.length > STEPS || size > HEAVY);) size -= this.steps.shift().size;
        this.at = this.steps.length;
        this.saved = false;
      }
      this.list = now; this.more = more; dirty.clear(); this.shifted = false;
    }
    this.start = null;
  }

  undo() { this.commit(); if (this.at === 0) return false; const s = this.steps[--this.at]; this.go(s, s.after, s.before, s.more?.[0], s.from); return true; }
  redo() { this.commit(); if (this.at === this.steps.length) return false; const s = this.steps[this.at++]; this.go(s, s.before, s.after, s.more?.[1], s.to); return true; }

  go({ at }, from, to, more, caret) {
    const { doc, was } = this, old = [...doc.children].slice(at, at + from.length), next = doc.children[at + from.length] ?? null, keep = from.length === to.length;
    const change = to.map((_, i) => i).filter((i) => !keep || from[i] !== to[i]), made = elements(change.map((i) => to[i]));
    made.forEach((e, k) => was.set(e, to[change[k]]));
    if (keep) change.forEach((i, k) => old[i].replaceWith(made[k])); else { for (const e of old) e.remove(); for (const e of made) doc.insertBefore(e, next); }
    if (more) { this.file.state = more; this.dressed(); }
    this.note(this.watch.takeRecords());
    const keys = made.map((e) => [e, e.dataset.k]);
    this.settle();
    for (const [e, k] of keys) if (k !== undefined) e.dataset.k = k;            // it is again as it was in the file
    this.list = [...doc.children]; this.more = this.file.state; this.dirty.clear(); this.shifted = false; this.start = null;
    this.saved = false;
    this.restore(caret); this.reveal(); this.on.write('step'); this.seen();
  }

  /** Works out all pages anew, for everything may have another size. */
  measure() {
    const { doc, pages } = this;
    this.note(this.watch.takeRecords());
    pages.paper([...doc.children].filter((e) => e.dataset.sect !== undefined));
    for (const e of doc.children) if (e.querySelector('.t')) pages.finish(e);
    pages.update(); this.watch.takeRecords();
  }

  /** After styles, margins, headers or footers have changed: the pages are worked out anew at the end of the step. */
  dressed() {
    const { doc, pages } = this;
    this.look.restyle();
    pages.paper([...doc.children].filter((e) => e.dataset.sect !== undefined));
    for (const e of doc.children) if (e.querySelector('.t')) pages.finish(e);
    this.moved = true;
  }

  /** Does something as one step. */
  act(work, kind = 'command') {
    if (this.acting || this.locked) return this.acting ? work() : undefined;
    this.commit();
    this.start = this.mark(); this.acting = true;
    try { return work(); } finally {
      this.acting = false;
      this.commit(kind); this.reveal();
      this.on.write(kind); this.seen();
    }
  }

  /** Does something before the user has: the document begins with it, so it is no step that he could take back. */
  begin(work) {
    const { doc, was, dirty } = this, at = this.mark();
    this.acting = true;
    try { work(); } finally { this.acting = false; }
    this.settle();
    for (const e of dirty) was.set(e, e.outerHTML);
    this.list = [...doc.children]; this.more = this.file.state; dirty.clear(); this.shifted = false; this.start = null;
    if (at) this.stay({ a: this.find(at.a), z: this.find(at.z) });
  }

  /** Does something that belongs to what is being written. */
  quiet(work) { this.start ??= this.mark(); return work(); }

  // ---------- what the keyboard does ----------
  before(e) {
    const { place } = this, type = e.inputType;
    if (this.locked || !place) { e.preventDefault(); return; }
    this.start ??= this.mark(place);
    const own = (work) => { if (e.cancelable) { e.preventDefault(); work(); } };
    if (type === 'insertParagraph') own(() => this.enter());
    else if (type === 'insertLineBreak') own(() => this.act(() => this.type('\n'), 'letter'));
    else if (type.startsWith('insert') && /Text$|Composition$|Transpose$/.test(type)) {
      const text = e.data ?? '';
      if (/[\n\t]/.test(text)) own(() => this.lines(text));
      else if (!place.one && type === 'insertText') own(() => { this.quiet(() => this.type(text)); this.pause = setTimeout(() => this.commit(), PAUSE); this.on.write('letter'); });
    } else if (type.startsWith('delete')) this.erasing(e, place, own);
    else if (type === 'historyUndo') own(() => this.undo());
    else if (type === 'historyRedo') own(() => this.redo());
    else if (type === 'formatBold') own(() => this.toggle('bold'));
    else if (type === 'formatItalic') own(() => this.toggle('italic'));
    else if (type === 'formatUnderline') own(() => this.toggle('under'));
    else own(() => {});                                                         // pasting and cutting have events of their own
  }

  /** A text of the keyboard with a line end or a tab in it: a word and Enter, or something from the clipboard that it has of its own. */
  lines(text, look) {
    const [, word] = /^([^\n\t]*)\n$/.exec(text) ?? [];
    if (word === undefined) { this.on.paste({ getData: (kind) => kind === 'text/plain' ? text : '', files: [] }); return; }
    if (word) this.quiet(() => this.type(word, look));
    this.enter();
  }

  /** Ahead of a text with a line end that the browser puts in by itself. Returns the work that takes it back and puts it in as it should be. */
  broken() {
    const { file, place: { a: { p, at } } } = this, { parentNode: box, previousElementSibling: last, nextElementSibling: next } = p, was = read(p, file), plain = (s) => s.replaceAll('\u00A0', ' '), old = plain(textOf(p));
    return (text) => {
      const all = [];
      for (let e = last ? last.nextElementSibling : box.firstElementChild; e && e !== next; e = e.nextElementSibling) all.push(e);
      const now = all.map((e) => plain(textOf(e))).join('\n'), more = now.length - old.length, fits = (i) => more <= text.length && now.startsWith(old.slice(0, i) + plain(text)) && old.endsWith(now.slice(i + text.length));
      let from = at;
      while (from > 0 && !fits(from)) from--;                                   // where the word began that the text took the place of
      if (!fits(from)) { this.select({ p: inside(all.at(-1))[0], at: 0 }); this.on.write('enter'); return; }
      const [left, rest] = cut(was, from), [word, right] = cut(rest, text.length - more);
      for (const e of all) if (e !== p) e.remove();
      if (!p.isConnected) box.insertBefore(p, next);
      fill(p, [...left, ...right], word[0]?.look);
      this.select({ p, at: from });
      this.lines(text, word[0]?.look);
    };
  }

  erasing(e, place, own) {
    if (!place.one || e.inputType === 'deleteByCut' || e.inputType === 'deleteByDrag') { if (!place.one && !/^deleteBy/.test(e.inputType)) own(() => this.erase()); else own(() => {}); return; }
    const { p, at } = place.a, back = /Backward$/.test(e.inputType), text = textOf(p);
    if (back ? at === 0 : at === text.length) { own(() => this.act(() => back ? this.back(p) : this.forward(p), 'letter')); return; }
    const c = text[back ? at - 1 : at];
    if ('\uFFFC\n\t\u200B'.includes(c)) own(() => this.act(() => { const a = back ? at - 1 : at; edit(p, a, a + 1, () => [], this.file); this.select({ p, at: a }); }, 'letter'));               // a picture, a mark, a line end
  }

  key(e) {
    const k = e.key.toLowerCase();
    if (k === 'tab') { e.preventDefault(); this.tab(e.shiftKey); return; }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const work = { z: () => e.shiftKey ? this.redo() : this.undo(), y: () => this.redo(), b: () => this.toggle('bold'), i: () => this.toggle('italic'), u: () => this.toggle('under'), l: () => this.align(0), e: () => this.align(1), r: () => this.align(2), j: () => this.align(3), enter: () => this.pageBreak() }[k];
    if (work) { e.preventDefault(); work(); }
  }

  /** The Tab key: from cell to cell in a table, a level deeper in a list, else a tab. */
  tab(back) {
    const { a } = this.place ?? {}, td = a?.p.closest('td');
    if (!a) return;
    if (!td) { if (a.p.dataset.n !== undefined && a.at === 0) this.indent(back ? -1 : 1); else if (!back) this.act(() => this.type('\t'), 'letter'); return; }
    const all = [...td.closest('table').querySelectorAll('td')], next = all[all.indexOf(td) + (back ? -1 : 1)];
    if (next) { const p = next.querySelector(ALL); this.select({ p, at: 0 }, { p, at: textOf(p).length }); this.reveal(); } else if (!back) this.act(() => { const p = addRow(td.closest('table'), td.closest('table').rows.length).querySelector('p'); this.select({ p, at: 0 }); });
  }

  // ---------- taking out and putting in ----------
  /** Takes out what is selected. */
  erase() { const { place } = this; if (place && !place.one) this.act(() => this.select(this.remove(place.a, place.z)), 'letter'); }

  /** Takes out the text between two places. Returns where the cursor is then. */
  remove(a, z) {
    const { file, doc } = this;
    if (a.p === z.p) { edit(a.p, a.at, z.at, () => [], file); return a; }
    const from = blockOf(doc, a.p), to = blockOf(doc, z.p), all = this.between(a.p, z.p);
    if (from === doc.firstElementChild && to === doc.lastElementChild && a.at === 0 && a.p === inside(from)[0] && z.at === textOf(z.p).length && z.p === inside(to).at(-1)) {       // all of it, with its tables
      const p = empty();
      if (from !== to || isParagraph(from)) { doc.replaceChildren(p); return { p, at: 0 }; }
    }
    if (a.p.parentNode === z.p.parentNode) {
      const [left] = cut(read(a.p, file), a.at), [, right] = cut(read(z.p, file), z.at), end = z.p.dataset.sect;
      while (a.p.nextElementSibling !== z.p) a.p.nextElementSibling.remove();
      if (left.length || !right.length) { fill(a.p, [...left, ...right], left.at(-1)?.look ?? z.p.look); z.p.remove(); if (end !== undefined) a.p.dataset.sect = end; else delete a.p.dataset.sect; return a; }
      fill(z.p, right); a.p.remove();                                           // nothing is left of the first one: the second keeps its look
      return { p: z.p, at: 0 };
    }
    for (const p of all) {                                                      // it begins or ends in a table: the cells stay
      if (!p.isConnected) continue;
      const [x, y] = [p === a.p ? a.at : 0, p === z.p ? z.at : textOf(p).length], block = blockOf(doc, p);
      if (block !== from && block !== to) { block.remove(); continue; }
      if (p !== a.p && p !== z.p && p.previousElementSibling && isParagraph(p.previousElementSibling)) p.remove(); else edit(p, x, y, () => [], file);
    }
    return a;
  }

  /** Writes text at the cursor, in place of what is selected. */
  type(text, look) {
    const { place, file } = this;
    if (!place) return;
    const at = place.one ? place.a : this.remove(place.a, place.z), all = read(at.p, file), like = look ?? lookAt(all, at.at), [a, z] = cut(all, at.at);
    fill(at.p, [...a, ...pieces(text, like), ...z], like);
    this.select({ p: at.p, at: at.at + text.length });
  }

  /** Gives a paragraph a style: title, h1, h2, h3, list or body. */
  dress(p, role) { return dress(p, role, this.file); }

  enter() {
    this.act(() => {
      const { place, file } = this;
      if (!place.one) this.select(this.remove(place.a, place.z));
      let { p, at } = this.place.a;
      const [left, right] = cut(read(p, file), at), role = file.styles.role(p.dataset.s);
      if (!left.length && !right.length && +p.dataset.num) { this.select({ p: this.plain(p), at: 0 }); return; }              // Enter in an empty item ends the list
      const next = twin(p), like = { ...(left.at(-1)?.look ?? right[0]?.look ?? read(p, file).look), a: '' };
      if (p.dataset.sect !== undefined) { next.dataset.sect = p.dataset.sect; delete p.dataset.sect; }                        // a section ends with its last paragraph
      p.after(next);
      fill(p, left, like); fill(next, right, like);
      if (role !== '' && !right.length) { const q = this.plain(next); fill(q, [], PLAIN); this.select({ p: q, at: 0 }); return; }                    // below a heading comes text
      if (role !== '' && !left.length) { fill(this.plain(p), [], PLAIN); }
      if (file.p.get(+next.dataset.p || 0).look.breakBefore) this.shape(next, { breakBefore: false });
      this.select({ p: next, at: 0 });
    }, 'enter');
  }

  /** Makes plain text of a heading or an item of a list. */
  plain(p) {
    const q = this.dress(p, 'body');
    delete q.dataset.num; delete q.dataset.lv; delete q.dataset.p;
    return q;
  }

  /** Backspace at the beginning of a paragraph. */
  back(p) {
    if (+p.dataset.num) { this.select({ p: this.plain(p), at: 0 }); return; }
    const last = p.previousElementSibling;
    if (last && isParagraph(last)) { this.select(this.remove({ p: last, at: textOf(last).length }, { p, at: 0 })); return; }
    if (!last) { if (p.dataset.s) this.select({ p: this.plain(p), at: 0 }); return; }
    const q = inside(last).at(-1);                                              // a table: into its last cell
    if (textOf(p) === '' && p.nextElementSibling) p.remove();
    this.select({ p: q, at: textOf(q).length });
  }

  /** Delete at the end of a paragraph. */
  forward(p) {
    const next = p.nextElementSibling;
    if (next && isParagraph(next)) this.select(this.remove({ p, at: textOf(p).length }, { p: next, at: 0 }));
    else if (next && textOf(p) === '') { p.remove(); this.select({ p: inside(next)[0], at: 0 }); }
  }

  /**
   * Puts blocks in at the cursor, in place of what is selected. A plain first paragraph goes on where the text ends, a plain last one takes the text behind the cursor.
   * Returns the first and the last block that has something new.
   */
  insert(list) {
    const { file, doc } = this, place = this.place ?? this.end(), at = place.one ? place.a : this.remove(place.a, place.z), { p } = at;
    const isPlain = (e) => e.localName === 'p' && !e.dataset.s && !e.dataset.num && !e.dataset.p, [left, right] = cut(read(p, file), at.at);
    if (p.closest('td')) list = list.flatMap((e) => e.localName === 'table' ? [...e.rows].map((r) => { const q = empty(); fill(q, [{ text: [...r.cells].map((c) => c.textContent).join('  '), look: PLAIN }]); return q; }) : [e]);
    let first = list[0], last = list.at(-1), tail;                              // tail: the paragraph with what stood behind the cursor
    if (first === last && isPlain(first) && (left.length || right.length)) {
      const n = textOf(first).length;
      fill(p, [...left, ...read(first, file), ...right]);
      this.select({ p, at: at.at + n });
      return { first: blockOf(doc, p), last: blockOf(doc, p), inline: true };
    }
    const end = p.dataset.sect;
    delete p.dataset.sect;
    p.after(...list);
    let caret = isParagraph(last) && { p: last, at: textOf(last).length };
    if (left.length) {
      const join = isPlain(first);
      fill(p, join ? [...left, ...read(first, file)] : left);
      if (join) { first.remove(); first = p; }
    }
    if (right.length)
      if (isPlain(last)) { fill(last, [...read(last, file), ...right]); tail = last; } else { tail = twin(p); fill(tail, right); last.after(tail); }
    let next = tail ?? last.nextElementSibling;
    if (!caret && !(next && isParagraph(next))) { next = left.length ? empty() : p; last.after(next); if (next === p) fill(p, []); }                  // below a table stands a paragraph
    if (!left.length && next !== p) p.remove();
    caret ||= { p: next, at: 0 };
    if (end !== undefined) (tail ?? caret.p).dataset.sect = end;
    this.select(caret);
    return { first: blockOf(doc, first), last: blockOf(doc, last) };
  }

  /** The end of the text, as a place. */
  end() { const p = this.doc.lastElementChild, at = textOf(p).length; return { a: { p, at }, z: { p, at }, one: true }; }

  // ---------- letters ----------
  /** What the style of a paragraph says of its letters; in a table also what the cell says. */
  base(p) {
    const r = this.file.styles.r(p.dataset.s);
    if (!p.closest('td')) return r;
    const css = getComputedStyle(p), key = [css.fontWeight, css.fontStyle, css.color, p.dataset.s].join();
    this.bases ??= new Map();
    if (this.basesOf !== r) { this.bases.clear(); this.basesOf = r; }
    if (!this.bases.has(key)) this.bases.set(key, { ...r, bold: +css.fontWeight > 500, italic: css.fontStyle === 'italic', color: hex(css.color) });
    return this.bases.get(key);
  }

  /** The word around the cursor, or undefined between two words. */
  word({ p, at }) {
    const t = textOf(p), is = (c) => c !== undefined && /[\p{L}\p{M}\p{N}'’\u200C\u200D-]/u.test(c);
    if (!is(t[at - 1]) || !is(t[at])) return;
    let a = at, z = at;
    while (is(t[a - 1])) a--;
    while (is(t[z])) z++;
    return { a: { p, at: a }, z: { p, at: z } };
  }

  /** Changes the selected letters, or the word at the cursor, or what is written next. what: as altered() takes it. */
  letters(what) {
    const { place, file } = this, there = place && (place.one ? this.word(place.a) : place);
    if (!place || this.locked) return;
    if (!there) { this.start ??= this.mark(place); this.next(what); this.seen(); return; }
    this.act(() => {
      for (const [p, a, z] of this.parts(there)) {
        const style = this.base(p), change = (x) => ({ ...x, look: altered(x.look, what, style, file) });
        if (textOf(p) === '') fill(p, [], altered(read(p, file).look, what, style, file)); else edit(p, a, z, (all) => all.map(change), file);
      }
      this.select(place.a, place.z);
    });
  }

  /** The letters that are written next look like this. */
  next(what) {
    const { file } = this, { p, at } = this.place.a, all = read(p, file), look = altered(lookAt(all, at), what, this.base(p), file);
    if (textOf(p) === '') { fill(p, [], look); this.select(this.blank = { p, at: 0 }); return; }
    const [a, z] = cut(all, at);
    fill(p, [...a, { text: '\u200B', look }, ...z]);                            // something has to be there for the cursor to stand in; it is taken out again
    this.select(this.blank = { p, at: at + 1 });
  }

  /** How the letters at the cursor look, or the first ones that are selected. */
  now({ a, one } = this.place) { const all = read(a.p, this.file), [, z] = one ? [] : cut(all, a.at), first = z?.find((x) => x.text); return seen(first?.look ?? lookAt(all, a.at), this.base(a.p), this.file); }

  /** Bold, italic, under or strike: on, when not all of it is so already. */
  toggle(name) {
    const { place, file } = this;
    if (!place) return;
    const there = place.one ? this.word(place.a) : place;
    const all = there ? this.parts(there).flatMap(([p, a, z]) => cut(cut(read(p, file), z)[0], a)[1].filter((x) => x.text?.trim()).map((x) => seen(x.look, this.base(p), file)[name])) : [this.now(place)[name]];
    this.letters({ [name]: !(all.length && all.every(Boolean)) });
  }

  link(url) {
    this.act(() => {
      const { place, file } = this;
      if (!place) return;
      if (place.one) { this.type(url, { ...altered(this.lookHere(), LINK, this.base(place.a.p), file), a: url }); return; }
      for (const [p, a, z] of this.parts(place)) edit(p, a, z, (all) => all.map((x) => ({ ...x, look: { ...altered(x.look, url ? LINK : { under: false, color: 'auto' }, this.base(p), file), a: url } })), file);
      this.select(place.a, place.z);
    });
  }

  lookHere() { const { p, at } = this.place.a; return lookAt(read(p, this.file), at); }

  /** Puts other text in the place of these letters, with their look. */
  replace(p, a, z, text) { edit(p, a, z, (these) => text === '' ? [] : [{ text, look: these.find((x) => x.text)?.look ?? PLAIN }], this.file); }

  // ---------- paragraphs ----------
  /** Changes how a paragraph stands. what: as lines() in change.js takes it. */
  shape(p, what) { shape(p, what, this.file); }

  /** Does something with each selected paragraph. */
  each(work) { this.act(() => { const { place } = this; if (!place) return; const at = this.mark(place); for (const p of this.between(place.a.p, place.z.p)) work(p); this.restore(at); }); }

  align(side) { this.each((p) => this.shape(p, { align: side })); }

  /** Makes a title, a heading or plain text of the selected paragraphs. */
  role(role) {
    this.each((p) => {
      let q = this.plain(p);
      if (role !== 'body') q = this.dress(q, role);
      if (textOf(q) !== '') edit(q, 0, Infinity, (all) => all.map((x) => ({ ...x, look: { ...altered(x.look, { clear: true }, PLAIN, this.file), i: x.look.i, up: x.look.up } })), this.file);
    });
  }

  indent(by) {
    this.each((p) => {
      if (+p.dataset.num) { const l = Math.min(8, Math.max(0, +(p.dataset.lv ?? 0) + by)); if (this.file.lists.of(+p.dataset.num, l)) { p.dataset.lv = l; this.file.lists.use(+p.dataset.num, l); } return; }
      const left = this.file.p.get(+p.dataset.p || 0).look.left ?? this.file.styles.p(p.dataset.s).left;
      this.shape(p, { left: Math.max(0, left + 36 * by) });
    });
  }

  /** "bullet", "number" or "" for the list that a paragraph is in. */
  kind(p) { const l = +p.dataset.num && this.file.lists.of(+p.dataset.num, +(p.dataset.lv ?? 0)); return !l ? '' : l.format === 'bullet' ? 'bullet' : 'number'; }

  /** Makes items of the selected paragraphs, or plain text again. */
  bullets(kind) {
    const { place, file } = this;
    if (!place) return;
    const all = this.between(place.a.p, place.z.p), off = all.every((p) => this.kind(p) === kind), last = all[0].previousElementSibling, hindi = /^[^A-Za-z]*[\u0900-\u097F]/.test(all[0].textContent);
    let id = last && this.kind(last) === kind ? +last.dataset.num : 0;          // it goes on with the list above
    this.each((p) => {
      if (off) { this.plain(p); return; }
      id ||= file.lists.add(kind === 'bullet' ? bullets() : numbers(1, hindi));
      const q = this.dress(p, 'list'), l = +(q.dataset.lv ?? 0);
      delete q.dataset.p; q.dataset.num = id; q.dataset.lv = l; file.lists.use(id, l);
    });
  }

  /** The text behind the cursor goes on a new page. */
  pageBreak() {
    this.act(() => {
      const { place, file } = this;
      if (!place || place.a.p.closest('td')) return;
      const { p, at } = place.one ? place.a : this.remove(place.a, place.z), [left, right] = cut(read(p, file), at), next = twin(p), br = make('br');
      br.className = 'page';
      if (p.dataset.sect !== undefined) { next.dataset.sect = p.dataset.sect; delete p.dataset.sect; }
      p.after(next);
      fill(p, [...left, { node: br, look: PLAIN }]); fill(next, right);
      this.select({ p: next, at: 0 });
    });
  }

  // ---------- tables and pictures ----------
  /** The table at the cursor with the place of its cell: { table, td, row, column }. */
  get cell() {
    const td = this.place?.a.p.closest('td'), table = td?.closest('table');
    if (!table) return;
    const all = grid(table), row = all.findIndex((r) => r.includes(td));
    return { table, td, row, column: all[row].indexOf(td), rows: all.length, columns: Math.max(...all.map((r) => r.length)), wide: td.colSpan, high: td.rowSpan };
  }

  table(rows, columns) {
    this.act(() => {
      const t = newTable(Array(rows).fill([]), Array(columns).fill(Math.round(9000 / columns)), this.file);
      if (this.cell) this.cell.table.after(t); else this.insert([t]);
      this.on.drawn(t);
      this.select({ p: t.querySelector('p'), at: 0 });
    });
  }

  /** what: above, below, left, right, row, column or table: puts a row or column in beside the cursor, or takes out what is at the cursor. */
  cells(what) {
    this.act(() => {
      const c = this.cell, { file } = this;
      if (!c) return;
      const { table: t } = c, away = what === 'table' || what === 'row' && c.rows === 1 || what === 'column' && c.columns === 1;
      if (away) { const p = t.nextElementSibling ?? empty(); if (!p.isConnected) t.after(p); t.remove(); this.select({ p: inside(p)[0], at: 0 }); return; }
      const at = { above: c.row, below: c.row + c.high, left: c.column, right: c.column + c.wide }[what];
      if (what === 'above' || what === 'below') addRow(t, at); else if (what === 'left' || what === 'right') addColumn(t, at, file); else if (what === 'row') removeRow(t, c.row); else removeColumn(t, c.column, file);
      const all = grid(t), td = c.td.isConnected && what !== 'row' && what !== 'column' ? all[what === 'below' ? at : what === 'above' ? at : c.row][what === 'left' || what === 'right' ? at : c.column] : all[Math.min(c.row, all.length - 1)][Math.min(c.column, all[0].length - 1)];
      this.on.drawn(t);
      this.select({ p: td.querySelector(ALL), at: 0 });
    });
  }

  /** Puts a picture in. wide, high: its size in pt. */
  picture(bytes, kind, wide, high) {
    this.act(() => {
      const img = make('img'), { place, file } = this;
      img.dataset.m = file.add(bytes, kind); img.alt = ''; img.style.width = wide + 'pt'; img.style.height = high + 'pt';
      const at = !place ? this.end().a : place.one ? place.a : this.remove(place.a, place.z), [a, z] = cut(read(at.p, file), at.at);
      fill(at.p, [...a, { node: img, look: PLAIN }, ...z]);
      this.select({ p: at.p, at: at.at + 1 });
    });
  }

  /** Gives a picture another size, in pt; without one it is taken out. */
  resize(img, wide, high) { this.act(() => { if (wide) { img.style.width = wide + 'pt'; img.style.height = high + 'pt'; } else { const p = paragraphOf(img), at = offset(p, img.parentNode, [...img.parentNode.childNodes].indexOf(img)); img.remove(); fill(p, read(p, this.file)); this.select({ p, at }); } }); }

  // ---------- the clipboard ----------
  /** What is selected, as blocks: { blocks, text }. */
  taken(place = this.place) {
    const { file } = this, blocks = [], tables = new Map(), lines = [];
    for (const [p, a, z] of this.parts(place)) {
      const b = blockOf(this.doc, p), text = textOf(p).slice(a, z);
      if (isParagraph(b) || b.contains(place.a.p) && b.contains(place.z.p) && p.closest('td') === place.a.p.closest('td') && place.a.p.closest('td') === place.z.p.closest('td')) {
        const q = twin(p);
        fill(q, cut(cut(read(p.cloneNode(true), file), z)[0], a)[1]);
        blocks.push(q); lines.push(text); continue;
      }
      if (!tables.has(b)) { const t = b.cloneNode(true); delete t.dataset.k; tables.set(b, { t, all: inside(b), copy: inside(t), rows: new Map() }); blocks.push(t); }
      const { all, copy, rows } = tables.get(b), tr = p.closest('tr'), i = all.indexOf(p);
      copy[i].dataset.in = '';
      if (!rows.has(tr)) { rows.set(tr, lines.length); lines.push(text); } else lines[rows.get(tr)] += (p.previousElementSibling ? ' ' : '\t') + text;
    }
    for (const { t, copy } of tables.values()) {                                // of a table the rows that are selected
      for (const tr of [...t.rows]) if (!tr.querySelector('[data-in]') && !t.querySelector('[rowspan]')) (tr.parentNode.rows.length > 1 ? tr : tr.parentNode).remove();
      for (const p of copy) if ('in' in p.dataset) delete p.dataset.in; else fill(p, []);
    }
    return { blocks, text: lines.join('\n').replaceAll('\uFFFC', '').replaceAll('\u200B', '') };
  }

  // ---------- what is seen ----------
  /** The cursor has moved, or something has changed. */
  seen() {
    const { place, blank } = this, s = getSelection();
    if (blank && !this.composing && !(place?.one && blank.p === place.a.p && blank.at === place.a.at)) this.clean();
    if (s.rangeCount && this.doc.contains(s.anchorNode)) this.on.state();
  }

  /** Takes out what next() has put in for the cursor. */
  clean() {
    const { p } = this.blank, walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    this.blank = undefined;
    if (!p.isConnected) return;
    let bare = false;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) { for (let i; (i = n.data.indexOf('\u200B')) >= 0;) n.deleteData(i, 1); bare ||= n.data === ''; }
    if (!bare) return;
    const { place } = this, at = this.mark(place);
    fill(p, read(p, this.file));
    if (place && (place.a.p === p || place.z.p === p)) this.restore(at);
  }

  /** Where the cursor is on the screen. */
  caret() {
    const s = getSelection();
    if (!s.rangeCount || !this.doc.contains(s.focusNode)) return;
    const r = document.createRange();
    r.setStart(s.focusNode, s.focusOffset);
    const box = r.getClientRects()[0];
    if (box) return box;
    const n = s.focusNode, e = n.nodeType === 1 ? n.childNodes[s.focusOffset] ?? n : n.parentElement, q = (e.nodeType === 1 ? e : e.parentElement).getBoundingClientRect();
    return new DOMRect(q.left, q.top, 0, Math.min(q.height, 40) || 16);
  }

  /** Scrolls to a block or cell. */
  show(e) {
    const { main } = this.pages, m = main.getBoundingClientRect(), b = e?.getBoundingClientRect();
    if (b && (b.top < m.top + 8 || b.bottom > m.bottom - 8)) main.scrollTop += b.top - m.top - Math.max(16, Math.min(m.height / 4, m.height - b.height - 16));
  }

  /** Shows for a moment what is new. */
  flash(all) {
    const h = new Highlight(...all.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r; }));
    CSS.highlights.set('new', h);
    setTimeout(() => { if (CSS.highlights.get('new') === h) CSS.highlights.delete('new'); }, 6000);
  }

  /** Scrolls so that the cursor can be seen. */
  reveal() {
    const c = this.caret(), { main } = this.pages;
    if (!c || document.activeElement !== this.doc) return;
    const m = main.getBoundingClientRect(), gap = Math.min(40, m.height / 6);
    if (c.bottom > m.bottom - gap) main.scrollTop += c.bottom - m.bottom + gap; else if (c.top < m.top + gap) main.scrollTop -= m.top + gap - c.top;
    if (c.right > m.right - 16) main.scrollLeft += c.right - m.right + 60; else if (c.left < m.left + 8) main.scrollLeft -= m.left - c.left + 60;
  }
}

/** Whether nothing but the text differs between two states of a file. */
function same(a, b) {
  const equal = (x, y) => x === y || x instanceof Map && x.size === y.size && [...x].every(([k, v]) => y.get(k) === v) || x instanceof Set && x.size === y.size || Array.isArray(x) && x.length === y.length && x.every((v, i) => v === y[i]);
  return Object.keys(a).every((k) => equal(a[k], b[k]));
}
