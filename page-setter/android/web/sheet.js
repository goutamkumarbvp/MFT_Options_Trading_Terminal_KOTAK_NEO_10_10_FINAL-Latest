// The screen with an Excel file: its cells, the line above them to write in, its bars and its sheets. What happens to the cells is the work of cells.js and excel.js.
import { act, order, rowed } from './acts.js';
import { Question, ai } from './ai.js';
import { blocks } from './answer.js';
import { HIGH, WIDE, barred, clear, copy, down, dress, entry, join, movable, part, paste, room, sums, tabled, taken, type, used, whole } from './cells.js';
import { SHUT, answer, data, jump, table } from './excel.js';
import { NOTABLE, filled, wanted } from './filling.js';
import { find, unfind } from './finder.js';
import { Wrong, altered, areaName, letters as column, place } from './formula.js';
import { tables } from './grid.js';
import { GridView } from './gridview.js';
import { wordAndEnter } from './keyboard.js';
import { colors, letters } from './letters.js';
import { rowsOf } from './matter.js';
import { show } from './numbers.js';
import { copied, phone } from './phone.js';
import { button, h, icon, line, menu, row, sheet as drawer, sure, tool } from './ui.js';
import { Book } from './xlsx.js';

const BIG = 1.5e6, MANY = 2000;                                                 // bytes of a file that takes its time, and rows or columns that are changed one by one
const SIGNS = ['=', '+', '-', '*', '/', '(', ')', ':', ',', '%', '"'], BACKS = ['auto', 'FFFF00', 'FFF2CC', 'FCE4D6', 'F8CBAD', 'E2EFDA', 'A9D08E', 'DDEBF7', '9BC2E6', 'E4DFEC', 'D9D9D9', '1F4E9C'];
const CODES = [['General', 'Saada'], ['0', 'Poora number'], ['0.00', 'Do ank dashamlav ke baad'], ['#,##0', 'Comma ke saath'], ['#,##0.00', 'Comma aur paise ke saath'], ['0%', 'Percent'], ['dd-mm-yyyy', 'Date'], ['@', 'Text', 'ID ya number jaisa likha hai waisa rahe']];
const SIDES = [['left', 'Baayein se'], ['center', 'Beech me'], ['right', 'Daayein se']], HIGHS = [['top', 'up', 'Upar'], ['center', 'both', 'Beech me'], [false, 'down', 'Neeche']];
const $ = (id) => document.getElementById(id);

/** Why something is not done, for the user: the step is taken back. */
class No extends Error {}

export class Excel {
  kind = 'xlsx'; asks = 'Chune hue khane ka sawal AI se poochho'; how = 'Jawab uske paas ya neeche ke khali khano me aayega';
  typed = $('typed'); asked = [];

  constructor(app) {
    this.app = app;
    this.view = new GridView($('table'), {
      tap: (hit) => this.tap(hit), menu: (hit) => this.held(hit), chosen: () => this.now(), sized: (rows, px) => this.sized(rows, px), whole: (box) => whole(this.sheet, box), busy: () => this.writing !== undefined,
    });
    this.bars();
    this.hands();
  }
  get sheet() { return this.view.sheet; }

  // ---------- the file ----------
  async open(bytes) {
    if (bytes?.length > BIG) { this.app.tell('Badi file hai, khul rahi hai...'); await new Promise((r) => setTimeout(r, 40)); }
    const book = bytes ? await Book.open(bytes) : await Book.blank(), first = book.sheets[book.active], says = [];
    this.stop();
    Object.assign(this, { book, places: new WeakMap(), asked: [], cutting: undefined, late: undefined, told: false });
    this.view.z = 1; this.view.sheet = undefined;
    this.go(first);
    const idle = () => { if (this.book === book && this.app.screen === this && !book.calc.index(8)) setTimeout(idle, 30); };                     // so that the first change does not have to wait for the list of formulas
    setTimeout(idle, 400);
    if (first.locked) says.push('Yeh sheet protected hai: ise padh sakte hain, par iske band khane nahi badal sakte.');
    if (first.pictures) says.push('Is sheet ki photo aur chart yahan nahi dikhte, par file me surakshit hain.');
    this.app.tell(says.join(' '));
    return true;
  }

  save() { return this.book.save(); }
  /** The first text in the file, as its name while it has none. */
  get title() { for (const s of this.book.sheets) for (const row of s.rows ?? []) for (const x of row?.cells ?? []) if (typeof x?.v === 'string' && x.v.trim()) return x.v.trim().slice(0, 60); return ''; }
  leave() { if (!this.done()) this.done(true); this.stop(); document.activeElement?.blur(); }
  measure() { this.view.fits = new WeakMap(); this.view.wiped = true; this.view.draw(); }
  there(work) { work(); }

  /** Shows another sheet, as it was left. */
  go(sheet) {
    const { view, book, places } = this, { main } = view, was = places.get(sheet) ?? { box: [...sheet.at, ...sheet.at], at: sheet.at };
    if (this.sheet) places.set(this.sheet, { box: view.box, at: view.at, left: main.scrollLeft, top: main.scrollTop });
    book.active = book.sheets.indexOf(sheet);
    view.box = whole(sheet, was.box); view.at = was.at;
    view.open(sheet);
    if (was.left === undefined) view.reveal(); else { main.scrollTo(was.left, was.top); view.draw(); }
    this.leaves(); this.now();
  }

  // ---------- changing ----------
  /** Changes the file in one step. box: the cells that it is about; work can give the area that is chosen then. Returns whether it is done; if not, the user knows why. */
  change(box, work, last) {
    const { book, view, app } = this, why = box && barred(this.sheet, box), state = () => ({ sheet: this.sheet, box: view.box, at: view.at }), on = { before: state() };
    if (why) { app.tell(why); return false; }
    let then;
    try { book.act(() => { then = work(); }, on, () => { last?.(); this.roomy(view.results); }); } catch (e) {
      if (e instanceof Wrong) throw e;
      if (e instanceof No) app.tell(e.message); else app.failed('Nahi hua')(e);
      view.wiped = true; view.draw();
      return false;
    }
    this.drawn();
    if (Array.isArray(then)) { view.select(then); view.reveal(); }
    on.after = state();
    if (!this.told && book.calc.list?.unknown.size) { this.told = true; app.tell('Is file me kuch formule aise hain jinka jawab yahan nahi nikalta. Excel me kholte hi woh apne aap theek ho jayenge.'); }
    return true;
  }
  /** Makes columns wider for a number that does not fit, like Excel, but not those that have got their width from the user. */
  roomy(cells) {
    const { sheet, view } = this;
    for (const [r, c] of cells) {
      const own = sheet.col(c), need = typeof sheet.value(r, c) === 'number' && !sheet.merge(r, c) && (own?.width === undefined || own.tag.includes(' bestFit="1"')) ? view.needs(sheet, c, r, r) : 0;
      if (need > sheet.width(c)) sheet.spread(c, { width: Math.min(40, need), best: true });
    }
  }
  /** The file is not what it was. */
  drawn() {
    const { view } = this;
    view.mark([]); view.draw(); view.choose(); view.heads();
    this.leaves(); this.now(); this.app.changed();
    if (this.late) { const { text, html } = this.late; setTimeout(() => { if (this.late?.text === text) this.app.asking.take(text, html); }); }                    // there may be room for the answer now
  }

  undo() {
    const { writing: w } = this;
    if (w) this.stop();
    if (!w || this.typed.value === w.was) this.step(this.book.undo()?.before);                                         // else it was what is being written that he took back
  }
  redo() { if (this.done()) this.step(this.book.redo()?.after); }
  step(to) {
    if (!to) return;
    if (to.sheet !== this.sheet) this.go(to.sheet);
    this.drawn();
    this.view.select(to.box, to.at); this.view.reveal();
  }

  // ---------- writing ----------
  /** The cell to write in: of a merged one the first. */
  get here() { const [r, c] = this.view.at, m = this.sheet.merge(r, c); return m ? [m[0], m[1]] : [r, c]; }

  /** Begins to write in the chosen cell. fresh: what is typed takes the place of what stands there. */
  write(fresh = false) {
    const { typed, sheet } = this, [r, c] = this.here, why = barred(sheet, [r, c, r, c]);
    if (why) { typed.blur(); this.app.tell(why); return; }
    this.writing = { r, c, was: entry(sheet, r, c), fresh };
    document.body.classList.add('writing');
    typed.value = this.writing.was;
    if (document.activeElement !== typed) typed.focus({ preventScroll: true });
    typed.setSelectionRange(fresh ? 0 : typed.value.length, typed.value.length);
    this.typing(); this.view.reveal();
  }

  /** The user types: the cell shows it, and the cells that a formula names. */
  typing() {
    const { typed, sheet, view } = this, { value } = typed, refs = [], me = sheet.name.toLowerCase();
    typed.style.height = ''; typed.style.height = Math.min(typed.scrollHeight + 2, 112) + 'px';
    if (value[0] === '=') try { altered(value.toUpperCase(), (box, on) => { if (on === undefined || on.toLowerCase() === me) refs.push(box); return box; }); } catch { /* not finished yet */ }
    view.write(value, refs);
  }

  /** Puts in what was written. Returns false when it is no formula: then the user goes on writing. text: it stays as text, whatever it is. */
  done(text = false) {
    const { writing: w, typed, app } = this;
    if (!w) return true;
    const { value } = typed;
    let says;
    this.writing = undefined;
    if (value !== w.was) try { this.change([w.r, w.c, w.r, w.c], () => { says = type(this.sheet, w.r, w.c, text ? "'" + value : value); }, () => this.roomy([[w.r, w.c]])); } catch (e) {
      this.writing = w;
      app.tell(e.says ?? "Is formula me galti hai. Ise theek karein. Formula nahi hai to sabse aage ' lagayein.");
      setTimeout(() => typed.focus({ preventScroll: true }));
      return false;
    }
    this.stop();
    if (says) app.tell(says);
    w.changed = value !== w.was;
    return true;
  }
  /** Ends the writing; what is not put in is gone. */
  stop() { this.writing = undefined; this.view.writing = undefined; this.view.refs = []; document.body.classList.remove('writing'); if (this.sheet) { this.view.choose(); this.now(); } }

  /** The user has finished a cell: a question in it goes to its AI. Returns whether it does. */
  finished(w) {
    const { app, sheet } = this, text = w?.changed ? sheet.typed(w.r, w.c) : '', q = text && Question.inCell(text, app.store.settings);
    if (!q) return false;
    this.typed.blur();
    this.view.select(whole(sheet, [w.r, w.c, w.r, w.c]));
    this.send(q, q.text);
    return true;
  }

  /** Enter, Tab, or an arrow key: the next cell is the one to write in. */
  next(rows, columns) {
    const { writing: w, view, sheet } = this, m = sheet.merge(w.r, w.c) ?? [w.r, w.c, w.r, w.c], from = this.chain?.r === w.r && this.chain.next === w.c ? this.chain.c : w.c;
    if (!this.done() || this.finished(w)) return;
    if (!rows && !columns) { this.typed.blur(); return; }
    let r = rows > 0 ? m[2] + 1 : rows < 0 ? m[0] - 1 : w.r, c = columns > 0 ? m[3] + 1 : columns < 0 ? m[1] - 1 : w.c;
    if (rows > 0 && from !== w.c) c = from;                                     // Enter after some Tabs: to where the row began
    while (sheet.hidden(r)) r += rows; while (sheet.col(c)?.hidden) c += columns;
    this.chain = columns > 0 ? { r, c: from, next: c } : undefined;
    if (r > 0 && c > 0 && r <= HIGH && c <= WIDE) { view.select(whole(sheet, [r, c, r, c]), [r, c]); this.write(true); } else this.typed.blur();
  }

  /** Puts signs in at the cursor. at: the place of what they take away. */
  sign(text, a = this.typed.selectionStart, z = this.typed.selectionEnd) { this.typed.setRangeText(text, a, z, 'end'); this.typing(); }

  /** Where the name of a cell can be put into the formula that is being written, or undefined. */
  gap() {
    const { writing: w, typed: { value, selectionStart: a, selectionEnd: z } } = this;
    if (!w || value[0] !== '=') return;
    if (w.put && a === z && z === w.put[1] && value.slice(...w.put) === w.put[2]) return w.put;
    return /[=+\-*/^&<>(,:;]\s*$/.test(value.slice(0, a)) && (value.slice(0, a).match(/"/g) ?? []).length % 2 === 0 ? [a, z] : undefined;
  }

  // ---------- fingers and keys ----------
  tap({ r, c }) {
    const { view, sheet } = this, gap = r > 0 && c > 0 && this.gap(), box = view.area({ r, c });
    if (gap) { const name = areaName(box).split(':')[0]; this.sign(name, gap[0], gap[1]); this.writing.put = [gap[0], gap[0] + name.length, name]; return; }
    const w = this.writing;
    if (w && r === w.r && c === w.c) return;
    if (!this.done()) return;
    if (this.finished(w ?? this.left)) return;
    this.left = undefined;
    if (r && c && !w && String(view.box) === String(box)) { this.write(); return; }                                // a second tap
    view.select(r && c ? box : whole(sheet, box), [r || view.window.fr + 1, c || view.window.fc + 1]);
  }

  /** A long tap: what can be done here. */
  held({ r, c }) {
    const { view, sheet } = this, [top, left, bottom, right] = view.box;
    if (!this.done()) return;
    if (r && c ? r < top || r > bottom || c < left || c > right : r ? right !== WIDE || r < top || r > bottom : bottom !== HIGH || c < left || c > right) view.select(whole(sheet, view.area({ r, c })), [r || 1, c || 1]);
    this.deeds();
  }

  hands() {
    const { typed, view } = this, main = $('table');
    typed.addEventListener('focus', () => { if (!this.writing) this.write(); });
    typed.addEventListener('blur', (e) => { const w = this.writing; if (!w || document.activeElement === typed) return; if (this.done() && e.relatedTarget === main) this.left = w; });            // the window has another one in front: he goes on later
    typed.addEventListener('input', () => { if (this.writing) this.typing(); });
    const enter = (text) => { const { selectionStart: at, value } = typed; if (this.writing && /^[^\n]*\n$/.test(text) && value[at - 1] === '\n') { this.sign('', at - 1, at); this.next(1, 0); } };           // the word is in, and a line end that nobody wants
    wordAndEnter(typed, () => enter);
    typed.addEventListener('beforeinput', (e) => {
      if (/^insert(LineBreak|Paragraph)$/.test(e.inputType)) { e.preventDefault(); this.next(1, 0); }
      else if (e.cancelable && e.inputType === 'insertText' && /\n$/.test(e.data)) { e.preventDefault(); this.sign(e.data); enter(e.data); }
    });
    typed.addEventListener('keydown', (e) => {
      const { writing: w } = this;
      if (!w) return;
      const way = { Enter: [e.shiftKey ? -1 : 1, 0], Tab: [0, e.shiftKey ? -1 : 1], ...w.fresh ? { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } : {} }[e.key];
      if (e.key === 'Enter' && e.altKey) { e.preventDefault(); this.sign('\n'); } else if (e.key === 'Escape') { this.stop(); main.focus(); } else if (way) { e.preventDefault(); this.next(...way); }
    });
    main.addEventListener('mousedown', (e) => { const w = this.writing, { r, c } = w ? view.hit(e.clientX, e.clientY) : {}; if (w && (r === w.r && c === w.c || r && c && this.gap())) e.preventDefault(); });              // the keyboard stays
    main.addEventListener('keydown', (e) => this.key(e));
    const clip = (e, work) => { if (this.app.screen === this && document.activeElement === main) { e.preventDefault(); work(); } }, give = (e, cut) => { const what = this.take(cut); e.clipboardData.setData('text/plain', what.text); if (what.html) e.clipboardData.setData('text/html', what.html); };
    document.addEventListener('copy', (e) => clip(e, () => give(e, false))); document.addEventListener('cut', (e) => clip(e, () => give(e, true)));
    document.addEventListener('paste', (e) => clip(e, () => this.put(e.clipboardData.getData('text/plain'), e.clipboardData.getData('text/html'))));
    new ResizeObserver(() => { if (this.app.screen !== this || !this.sheet) return; view.draw(); if (this.writing) view.reveal(); }).observe(main);
  }

  /** A key while nothing is written. */
  key(e) {
    const { view, sheet } = this, { key, shiftKey: shift } = e, ctrl = e.ctrlKey || e.metaKey, [r, c] = view.at, way = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [shift ? -1 : 1, 0], Tab: [0, shift ? -1 : 1], PageUp: [-20, 0], PageDown: [20, 0] }[key];
    if (e.altKey || e.isComposing) return;
    const look = () => sheet.look(r, c).font, work = ctrl && { z: () => shift ? this.redo() : this.undo(), y: () => this.redo(), b: () => this.dress({ bold: !look().bold }), i: () => this.dress({ italic: !look().italic }), u: () => this.dress({ under: !look().under }), a: () => view.select([1, 1, HIGH, WIDE]), f: () => this.finder() }[key.toLowerCase()];
    if (work) { e.preventDefault(); work(); return; }
    if (way) {
      e.preventDefault();
      const [top, left, bottom, right] = view.box, more = shift && /^Arrow|^Page/.test(key), from = more ? [r === top ? bottom : top, c === left ? right : left] : [r, c], m = sheet.merge(...from), far = ctrl && jump(sheet, ...from, ...way);
      let [y, x] = ctrl ? far ?? [[1, from[0], HIGH][way[0] + 1], [1, from[1], WIDE][way[1] + 1]] : [m && way[0] > 0 ? m[2] + 1 : from[0] + way[0], m && way[1] > 0 ? m[3] + 1 : from[1] + way[1]];
      while (sheet.hidden(y) && y > 1) y += Math.sign(way[0]); while (sheet.col(x)?.hidden && x > 1) x += Math.sign(way[1]);
      y = Math.min(HIGH, Math.max(1, y)); x = Math.min(WIDE, Math.max(1, x));
      if (more) view.select(whole(sheet, [Math.min(r, y), Math.min(c, x), Math.max(r, y), Math.max(c, x)]), [r, c]); else view.select(whole(sheet, [y, x, y, x]), [y, x]);
      view.reveal(y, x);
    } else if (key === 'Home' || key === 'End') {
      e.preventDefault();
      let [y, x] = ctrl ? key === 'Home' ? [1, 1] : [Math.max(1, sheet.last), sheet.wide] : [r, key === 'Home' ? 1 : sheet.wide];
      while (!ctrl && x > 1 && key === 'End' && sheet.empty(y, x)) x--;
      view.select(whole(sheet, [y, x, y, x]), [y, x]); view.reveal();
    }
    else if (key === 'Delete' || key === 'Backspace') { e.preventDefault(); this.clear(); }
    else if (key === 'F2') { e.preventDefault(); this.write(); } else if (key.length === 1 && !ctrl) this.write(true);                          // what is typed goes into the line to write in
  }

  // ---------- the bars ----------
  bars() {
    const { app } = this, b = this.buttons = {}, add = (name, picture, says, work, kid) => b[name] = tool(picture, says, work, kid), fill = (id, ...kids) => { const e = $(id); e.append(...kids); e.addEventListener('mousedown', (x) => { if (!x.target.closest('textarea')) x.preventDefault(); }); };
    fill('entry', this.spot = h('button', { type: 'button', id: 'spot', onclick: () => this.jump() }), this.typed, add('no', 'close', 'Rehne do', () => { this.stop(); this.typed.blur(); }), add('yes', 'check', 'Khane me daalo', () => this.next(0, 0)));
    fill('keys', ...SIGNS.map((s) => tool('', s, () => this.sign(s), h('span', { class: 'sign' }, s))), ...['SUM(', 'ai: '].map((s) => tool('', s, () => { if (s[0] === 'S' && !this.typed.value) this.sign('='); this.sign(s); }, h('span', { class: 'word' }, s.trim()))));
    fill('dress',
      add('bold', '', 'Bold', () => this.dress({ bold: !this.look.font.bold }), h('b', {}, 'B')), add('italic', '', 'Italic', () => this.dress({ italic: !this.look.font.italic }), h('em', {}, 'I')), add('under', '', 'Underline', () => this.dress({ under: !this.look.font.under }), h('u', {}, 'U')), add('letters', 'font', 'Akshar: font, size, rang', () => this.letters()), add('back', 'bucket', 'Khane ka rang', () => this.tint()), h('i'),
      add('side', 'left', 'Text kahan se', () => this.sides()), add('wrap', 'wrap', 'Lamba text kai line me', () => this.dress({ wrap: !this.look.wrap })), add('join', 'join', 'Khane jodo ya alag karo', () => this.join()), add('lines', 'lines', 'Chaaron taraf line', () => this.dress({ lines: !this.look.lines.every(Boolean) })), h('i'),
      add('code', '', 'Number ka format', () => this.codes(), h('span', { class: 'word' }, '1,234')), add('down', 'filldown', 'Upar wala neeche tak bharo', () => this.down()), add('width', 'width', 'Chaudai text jitni', () => this.fit()), add('erase', 'erase', 'Khali karo', () => this.clear()));
    fill('leaves'); this.sum = h('output', {});
    const tab = (name, text, work) => h('button', { type: 'button', onclick: work }, icon(name), h('span', {}, text));
    fill('jobs', tab('fill', 'Table bharo', () => this.fillTable()), tab('ai', 'AI', () => app.asking.sheet()), tab('sum', 'Total', () => this.total()), this.more_ = tab('font', 'Format', () => { $('dress').classList.toggle('open'); this.now(); }), tab('add', 'Jodo', () => this.add()));
    this.buttons.undo = $('undo'); this.buttons.redo = $('redo');
  }

  /** How the chosen cell looks. */
  get look() { return this.sheet.look(...this.here); }

  /** Shows what is chosen: its name, what stands in it, how it looks, and the sum of several. */
  now() {
    if (this.soon) return;
    this.soon = requestAnimationFrame(() => {
      this.soon = undefined;
      const { app, book, sheet, view, buttons: b, typed, writing } = this;
      if (app.screen !== this || !sheet) return;
      const { box } = view, [r, c] = this.here, name = place(r, c);
      b.undo.disabled = !writing && book.at === 0; b.redo.disabled = book.at === book.steps.length;
      if (this.spot.textContent !== name) { this.spot.textContent = name; this.spot.setAttribute('aria-label', `Khana ${name}. Doosre khane par jao`); }
      if (!writing) { typed.value = entry(sheet, r, c); typed.style.height = ''; }
      const { font, wrap, lines, side, code } = this.look, some = [['bold', font.bold], ['italic', font.italic], ['under', Boolean(font.under)], ['wrap', wrap], ['lines', lines.every(Boolean)], ['join', sheet.merge(r, c) !== undefined], ['code', code !== 'General']];
      for (const [n, on] of some) b[n].setAttribute('aria-pressed', String(on === true));
      this.more_.setAttribute('aria-pressed', String($('dress').classList.contains('open')));
      const picture = /^(center|right)$/.test(side) ? side : 'left';
      if (this.side !== picture) { this.side = picture; b.side.replaceChildren(icon(picture)); }
      this.sum.textContent = this.about(box);
    });
  }

  /** "Jod 1,200 · Ginti 5", for several cells. */
  about(box) {
    const { sheet } = this;
    let n = 0, numbers = 0, sum = 0;
    if (box[0] === box[2] && box[1] === box[3]) return '';
    sheet.each(...box, (v) => { n++; if (typeof v === 'number') { numbers++; sum += v; } });
    return (numbers > 1 ? `Jod ${show(sum, sum % 1 ? '#,##0.00' : '#,##0').text} · ` : '') + (n ? `Ginti ${n}` : '');
  }

  /** The names of the sheets. */
  leaves() {
    const { book, sheet } = this, all = book.sheets.filter((s) => !s.chart && s.state === 'visible'), list = all.map((s) => s.name).join('\n') + '\n\n' + sheet.name;
    if (this.list === list) return;
    this.list = list;
    const e = $('leaves');
    e.replaceChildren(...all.map((s) => h('button', { type: 'button', class: 'leaf', 'aria-pressed': String(s === sheet), onclick: () => { if (!this.done()) return; if (s === this.sheet) this.leaf(); else this.go(s); } }, s.name)), tool('plus', 'Nayi sheet', () => this.addSheet()), this.sum);
    const on = e.querySelector('[aria-pressed="true"]'); if (on) e.scrollLeft = Math.max(0, on.offsetLeft - 60);
  }

  // ---------- looks ----------
  dress(change) {
    const { sheet, view: { box } } = this, wider = ['code', 'name', 'size', 'bold'].some((k) => change[k]);
    this.change(box, () => dress(sheet, box, change), () => { const all = []; if (wider) sheet.each(...box, (v, r, c) => { if (typeof v === 'number' && all.length < MANY) all.push([r, c]); }); this.roomy(all); });
  }
  letters() { const { font } = this.look; letters({ font: font.name, size: font.size, color: font.color }, (what) => this.dress({ ...what.font ? { name: what.font } : {}, ...what.size ? { size: what.size } : {}, ...what.color ? { color: what.color === 'auto' ? null : what.color } : {} }), (shut) => [row('font', 'Kaata hua (strike)', () => { this.dress({ strike: !font.strike }); shut(); })]); }
  tint() { const d = drawer('Khane ka rang', colors(BACKS, this.look.back, { name: 'Koi rang nahi', color: 'fff' }, (c) => { this.dress({ back: c === 'auto' ? null : c }); d.close(); })); }
  sides() { menu('Text kahan se', [...SIDES.map(([side, text]) => [side, text, () => this.dress({ side })]), ...HIGHS.map(([high, name, text]) => [name, text, () => this.dress({ high }), 'Khane ki oonchai me'])]); }
  codes() {
    const { sheet } = this, v = sheet.value(...this.here), n = typeof v === 'number' ? v : 1234567.5;
    menu('Number ka format', CODES.map(([code, text, more]) => ['numbers', text, () => this.dress({ code }), more ?? show(code === '0%' && typeof v !== 'number' ? 0.12 : code === 'dd-mm-yyyy' && !(v > 3653 && v < 73051) ? 45292 : n, code, { old: this.book.old }).text]));
  }

  async join() {
    const { sheet, view: { box } } = this, one = sheet.merge(...this.here);
    if (one && String(one) === String(box)) { this.change(box, () => part(sheet, box)); return; }
    if (box[0] === box[2] && box[1] === box[3]) { this.app.tell('Pehle do ya zyada khane chunein: khane ke kone ka gola khinchein.'); return; }
    if (box[2] === HIGH || box[3] === WIDE) { this.app.tell('Itna bada hissa ek khana nahi ban sakta. Kuch khane chunein.'); return; }
    if (tabled(sheet, box)) { this.app.tell('Is table ke khane jode nahi ja sakte.'); return; }
    let more = false;
    sheet.each(...box, (_, r, c) => { more ||= r !== box[0] || c !== box[1]; });
    if (more && !await sure('Sirf pehle khane ka text rahega, baaki khano ka hat jayega. Jodein?', 'Haan, jodo')) return;
    this.change(box, () => join(sheet, box));
  }

  clear() { const { sheet, view: { box } } = this; this.change(box, () => clear(sheet, box)); }
  down() {
    const { sheet, view: { box } } = this;
    if (box[0] === box[2]) { this.app.tell('Jo khana neeche tak bharna hai, wahan se neeche tak chunein, phir yeh dabayein.'); return; }
    this.change(box, () => down(sheet, box));
  }

  /** The sum of the chosen numbers, below them. */
  total() {
    const { sheet, view: { box } } = this, all = sums(sheet, box);
    if (!all.length) { this.app.tell('Jin numbers ka total chahiye unhe chunein, ya unke neeche ke khali khane par tap karein.'); return; }
    this.change(all.reduce((a, [r, c]) => [Math.min(a[0], r), Math.min(a[1], c), Math.max(a[2], r), Math.max(a[3], c)], [HIGH, WIDE, 1, 1]), () => { for (const [r, c, f] of all) { type(sheet, r, c, '=' + f); sheet.put(r, c, { s: sheet.book.styles.like(sheet.format(r, c), { bold: true }) }); } return [all[0][0], all[0][1], all.at(-1)[0], all.at(-1)[1]]; }, () => this.roomy(all));
  }

  // ---------- copying ----------
  /** Takes the chosen cells. cut: they are gone when they are pasted. */
  take(cut) { const what = copied(copy(this.sheet, this.view.box)); this.cutting = cut ? { what, step: this.book.steps[this.book.at - 1] } : undefined; return what; }
  async copy(cut = false) {
    const { text, html, short } = this.take(cut);
    await phone('copy', { text, html });
    this.app.tell(cut ? 'Ab jahan le jana hai us khane par tap karein, phir Paste karein.' : short ? 'Bahut bada hissa hai: doosre app me uska pehla hissa hi jayega.' : 'Copy ho gaya.');
  }
  async paste() { const c = await phone('clip', {}); this.put(c?.text ?? '', c?.html ?? ''); }

  /** Puts text or cells in, from the clipboard or from another app. */
  /** Puts in what was copied. by: what stands between the cells when it comes from a file, "" for a web page. */
  put(text, html = '', by) {
    const { sheet, view, book, cutting, app } = this, what = taken(text, html, by);
    if (!what) { app.tell('Copy kiya hua kuch nahi mila.'); return; }
    if (cutting && what.own === cutting.what && cutting.step === book.steps[book.at - 1]) {
      const { own } = what, [r, c] = view.box, there = [r, c, r + what.rows - 1, c + what.cols - 1], why = movable(own, sheet, r, c) ?? barred(own.sheet, own.box);
      if (why) app.tell(why); else if (this.change(there, () => { book.move(own.sheet, own.box, sheet, r, c); return there; })) this.cutting = undefined;
      return;
    }
    const { box, why } = room(sheet, view.box, what);
    if (why) app.tell(why); else this.change(box, () => { paste(sheet, box, what); if (by !== undefined) this.fitted(box); return whole(sheet, box); });
  }

  // ---------- rows, columns and sheets ----------
  /** What can be done with the chosen cells. */
  deeds() {
    const { sheet, view: { box } } = this, [top, left, bottom, right] = box, high = bottom === HIGH, wide = right === WIDE;
    menu(high && wide ? 'Poori sheet' : high ? left === right ? `Column ${column(left)}` : `Column ${column(left)} se ${column(right)}` : wide ? top === bottom ? `Row ${top}` : `Row ${top} se ${bottom}` : areaName(box), [
      ['copy', 'Copy karo', () => this.copy()], !(high && wide) && ['cut', 'Cut karo', () => this.copy(true), 'Paste karne par yahan se hat jayega'], ['paste', 'Paste karo', () => this.paste()], ['erase', 'Khali karo', () => this.clear()],
      ...high && wide ? [] : high ? this.lines(false) : wide ? this.lines(true) : [['rowdown', 'Row aur column', () => menu('Row aur column', [...this.lines(true), ...this.lines(false)]), 'Jodo ya hatao']],
      (high || wide) && this.covered(box) && ['find', 'Chhupe hue dikhao', () => this.hide(false)]]);
  }

  /** Taking in and away rows, or columns. */
  lines(rows) {
    const { box } = this.view, i = rows ? 0 : 1, n = box[i + 2] - box[i] + 1, what = rows ? 'row' : 'column', many = n > 1 ? `${n} ${what}` : rows ? 'Row' : 'Column', whole = box[3 - i] === (rows ? WIDE : HIGH);
    return [[rows ? 'rowup' : 'colleft', `${many} ${rows ? 'upar' : 'baayein'} jodo`, () => this.shift(rows, box[i], n)], [rows ? 'rowdown' : 'colright', `${many} ${rows ? 'neeche' : 'daayein'} jodo`, () => this.shift(rows, box[i + 2] + 1, n)], ['trash', n > 1 ? `Yeh ${n} ${what} hatao` : `Yeh ${what} hatao`, () => this.shift(rows, box[i], -n)],
      whole && ['width', rows ? 'Oonchai text jitni' : 'Chaudai text jitni', () => this.sized(rows)], whole && ['hide', 'Chhupao', () => this.hide(true)]];
  }

  async shift(rows, at, n) {
    const { sheet, book, app, view } = this, i = rows ? 0 : 1, most = rows ? HIGH : WIDE, box = n < 0 ? rows ? [at, 1, at - n - 1, WIDE] : [1, at, HIGH, at - n - 1] : undefined;
    if (sheet.locked) { app.tell(SHUT); return false; }
    if (Math.abs(n) > MANY && n > 0 || at + n > most) { app.tell('Itna ek saath nahi ho sakta. Thode chunein.'); return false; }
    if (n > 0 && sheet.filled.some((a) => a[i] < at && a[i + 2] >= at)) { app.tell('Yahan ke khane ek hi formula se bhare hain, unke beech me kuch nahi jud sakta.'); return false; }
    await book.ready();
    return this.change(box, () => {
      sheet.shift(rows, at, n);
      if (n > 0) return rows ? [at, view.box[1], at + n - 1, view.box[3]] : [view.box[0], at, view.box[2], at + n - 1];
      const now = [...view.box]; now[i + 2] = now[i]; return whole(sheet, now);
    });
  }

  covered([top, left, bottom, right]) { const { sheet } = this; for (let r = top; r <= Math.min(bottom, sheet.last); r++) if (sheet.hidden(r)) return true; for (let c = left; c <= Math.min(right, sheet.wide + 1); c++) if (sheet.col(c)?.hidden) return true; return false; }
  /** Hides the chosen rows or columns, or shows those among them that are hidden. */
  hide(hidden) {
    const { sheet, view: { box } } = this, [top, left, bottom, right] = box, high = bottom === HIGH, wide = right === WIDE;
    if (sheet.locked) { this.app.tell(SHUT); return; }
    if (hidden && (high ? right - left : bottom - top) >= MANY) { this.app.tell('Itna ek saath nahi chhup sakta. Thode chunein.'); return; }
    this.change(undefined, () => {
      if (wide) for (let r = top; r <= (hidden ? bottom : Math.min(bottom, sheet.last)); r++) if (sheet.hidden(r) !== hidden) sheet.lay(r, { hidden });
      if (high) for (let c = left; c <= (hidden ? right : Math.min(right, sheet.wide + 1)); c++) if ((sheet.col(c)?.hidden ?? false) !== hidden) sheet.spread(c, { hidden });
    });
  }

  /** The chosen rows or columns get this size; without one that of their text. */
  sized(rows, px) {
    const { sheet, book, view, app } = this, [top, left, bottom, right] = view.box, most = rows ? Math.min(bottom, top + MANY) : Math.min(right, Math.max(left, sheet.wide));
    if (sheet.locked) { app.tell(SHUT); view.choose(); return; }
    this.change(undefined, () => {
      if (rows) for (let r = top; r <= most; r++) sheet.rise(r, px && px * 0.75, true);
      else for (let c = left; c <= most; c++) sheet.spread(c, { width: px ? px / book.styles.digit : Math.min(80, view.needs(sheet, c, 1, sheet.last)) || undefined, hidden: false });
    });
  }
  /** Columns as wide as the text in the chosen cells; for a cell of one row, in all of the column. */
  fit() { const { sheet, view } = this, [top, left, bottom, right] = used(sheet, view.box); if (sheet.locked) this.app.tell(SHUT); else this.change(undefined, () => this.fitted(top === bottom ? [1, left, sheet.last, right] : [top, left, bottom, right])); }
  fitted([top, left, bottom, right]) { const { sheet, view } = this; for (let c = left; c <= right; c++) { const width = Math.min(80, view.needs(sheet, c, top, Math.min(bottom, top + MANY))); if (width) sheet.spread(c, { width }); } }

  /** What stays while the others move: rows above, columns to the left. */
  freeze(r, c) { const { sheet } = this; this.change(undefined, () => { sheet.freeze(0, r); sheet.freeze(1, c); }); this.view.main.scrollTo(0, 0); this.view.draw(); }

  add() {
    menu('Kya jodna hai', [['rowdown', 'Row', () => menu('Row', this.lines(true))], ['colright', 'Column', () => menu('Column', this.lines(false))], ['sheet', 'Nayi sheet', () => this.addSheet()], ['clip', 'PDF, photo ya file AI ke liye', () => this.app.asking.attach(), 'AI ise padh kar jawab degi'], ['copy', 'Copy, cut, khali karo', () => this.deeds()], ['paste', 'Paste karo', () => this.paste()]]);
  }

  /** Whether a sheet can have this name; else the user is told why not. */
  named(name, me) {
    const why = /[\\/?*[\]:]|^'|'$/.test(name) ? 'Naam me yeh nahi aa sakte: \\ / ? * [ ] :' : name.length > 31 ? 'Naam 31 akshar tak ka ho sakta hai.' : /^history$/i.test(name) || this.book.sheets.some((s) => s !== me && s.name.toLowerCase() === name.toLowerCase()) ? `'${name}' naam ki sheet pehle se hai.` : undefined;
    if (why) this.app.tell(why);
    return !why;
  }
  async addSheet() {
    const { book } = this;
    let n = book.sheets.length + 1;
    while (book.sheets.some((s) => s.name.toLowerCase() === `sheet${n}`)) n++;
    const name = await line('Nayi sheet ka naam', `Sheet${n}`, 'Jodo');
    if (!name || !this.named(name) || !this.done()) return;
    let made;
    if (this.change(undefined, () => { made = book.add(name); })) this.go(made);
  }
  /** What can be done with this sheet. */
  leaf() {
    const { book, sheet, app } = this;
    menu(sheet.name, [['edit', 'Naam badlo', async () => { const name = await line('Sheet ka naam', sheet.name, 'Badlo'); if (!name || name === sheet.name || !this.named(name, sheet)) return; await book.ready(); this.change(undefined, () => { book.rename(sheet, name); }); }], ['trash', 'Sheet hatao', async () => {
      const others = book.sheets.filter((s) => s !== sheet && !s.chart && s.state === 'visible');
      if (!others.length) { app.tell('File me kam se kam ek sheet rehni chahiye.'); return; }
      if (book.spanned(sheet)) { app.tell('Kuch formule is sheet se doosri sheet tak ka jod lete hain, isliye ise Excel me hatayein.'); return; }
      if (sheet.last > 0 && !await sure(`Sheet '${sheet.name}' ka sara data hat jayega. Hatayein?`, 'Haan, hatao')) return;
      await book.ready();
      const at = book.sheets.indexOf(sheet), next = others.find((s) => book.sheets.indexOf(s) > at) ?? others.at(-1);
      if (this.change(undefined, () => { book.remove(sheet); })) this.go(next);
    }]]);
  }

  /** Goes to a cell by its name. */
  async jump() {
    if (!this.done()) return;
    const s = await line('Kis khane par jana hai', '', 'Jao', { placeholder: 'Jaise: B25', autocapitalize: 'characters' }), m = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/i.exec(s?.replaceAll(' ', '') ?? '');
    if (!s) return;
    const c = m ? [...m[1].toUpperCase()].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) : 0, r = m ? +m[2] : 0;
    if (!r || !c || r > HIGH || c > WIDE) { this.app.tell(`'${s}' naam ka khana nahi hai.`); return; }
    this.view.select(whole(this.sheet, [r, c, r, c]), [r, c]); this.view.reveal(); $('table').focus();
  }

  // ---------- questions and answers ----------
  /** Sends a question to its AI. The answer comes to the chosen cell. bare: the question without "ai:", for that cell. */
  send(q, bare) {
    const { sheet, app } = this, [r, c] = this.here;
    if (sheet.locked) { app.tell(SHUT); return; }
    this.late = undefined;
    app.asking.send(Object.assign(q, { at: { r, c }, typed: sheet.typed(r, c), on: sheet.name, bare }));
  }
  ask(q) { this.send(q); }

  /** Asks what stands in the chosen cell, or for the data that is missing in the table around it. */
  askHere() {
    if (!this.done()) return;
    const { sheet, app } = this, { settings } = app.store, [r, c] = this.here, text = sheet.typed(r, c), q = Question.inCell(text, settings), t = q ? undefined : table(sheet, r, c);
    if (q) this.send(q, q.text); else if (text.trim() !== '' && (t.grid.problem || !t.grid.ids)) this.send(new Question(text.trim(), ai(settings.ai, settings))); else this.fillTable(t);
  }

  /** Asks for the data that is missing in the table around the chosen cell. */
  fillTable(t = this.done() && table(this.sheet, ...this.here)) {
    const { app, sheet } = this, { store } = app;
    if (!t) return;
    if (t.grid.problem) { app.tell(t.grid.problem); return; }
    if (this.of !== sheet) { this.of = sheet; this.asked = []; }
    this.send(wanted(t.grid, this.asked, { settings: store.settings, files: store.files.map((f) => f.name) }));
  }

  /** Asks the AI to do something with the table around the chosen cell. */
  wish(text, to) {
    if (!this.done()) return;
    const { sheet, app } = this, [r, c] = this.here, t = rowed(sheet, r, c);
    if (t.why || sheet.locked) { app.tell(t.why ?? SHUT); return; }
    app.asking.send(new Question(text, to, { prompt: order(sheet, t, text), acts: true, at: { r, c }, on: sheet.name }));
  }

  /** Does what the AI has said, in one step. */
  acted(q, text, sheet) {
    const { app, view } = this;
    let out;
    if (sheet !== this.sheet) this.go(sheet);
    const did = this.change(undefined, () => { out = act(sheet, q.at.r, q.at.c, text); if (!out.done.length) throw new No(''); return out.sheet ? undefined : out.box; }, () => {
      const on = out.sheet ?? sheet, [top, left, bottom, right] = out.box;
      if (left === right || out.sheet) for (let c = left; c <= right; c++) { const need = Math.min(50, view.needs(on, c, top, Math.min(bottom, top + MANY))); if (need > on.width(c)) on.spread(c, { width: need, best: true }); }
    });
    if (!out || !did && out.done.length) return false;
    if (out.sheet) this.go(out.sheet);
    q.did = out.done; q.says = out.text.join('\n');
    const not = [...new Set(out.not)].join('. ');
    app.tell([out.done.length ? out.done.length + (out.done.length === 1 ? ' kaam ho gaya.' : ' kaam ho gaye.') + ' Wapas chahiye to Undo dabayein.' : '', not && `Nahi hua: ${not}.`].filter(Boolean).join(' '));
    return true;
  }

  /** Where the user is, for the box of the AI. */
  get where() { return { kind: 'xlsx', bare: this.sheet.last < 2 && this.sheet.wide < 2 && this.sheet.empty(1, 1), chosen: '' }; }
  /** What the sheet says. */
  get text() { return rowsOf(this.sheet).text; }
  /** What was done, for taking it back. */
  get past() { return this.book; }

  /** The table that a question was about; rows may have been put in above it since then. */
  tableOf(q, sheet) {
    const { at: { r, c }, rows } = q, fits = (t) => t.grid.lines.some((l) => rows.includes(t.grid.name(l))), t = table(sheet, r, c), key = rows[0].split('\n')[1];
    if (fits(t)) return t;
    for (let y = 1; y <= sheet.last; y++) for (let x = 1; x < (sheet.rows[y]?.cells.length ?? 0); x++) if (sheet.typed(y, x).trim() === key) { const one = table(sheet, y, x); if (fits(one)) return one; }
    return t;
  }

  /** Takes an answer. False when it has to wait: the user knows why. */
  async answer(q, text, html) {
    const { app, book, view } = this, { name } = q.to, sheet = book.sheet(q.on) ?? this.sheet, needs = view.needs.bind(view), again = this.late?.text === text;
    this.stop();
    if (q.acts) return this.acted(q, text, sheet);
    if (q.rows) {
      const all = tables(text, html);
      if (!all.length) { app.tell(NOTABLE(q)); return false; }
      if (sheet !== this.sheet) this.go(sheet);
      const t = this.tableOf(q, sheet);
      let got = [];
      if (!this.change(undefined, () => { got = data(sheet, t, all, q.rows, needs); return got.length ? whole(sheet, [...got[0], ...got[0]]) : undefined; })) return false;
      if (this.of !== sheet) { this.of = sheet; this.asked = []; }
      this.asked.push(...q.rows); view.mark(got);
      app.tell(filled(name, t.grid, got.length, t.grid.open(this.asked).length, ' Naye khane peele hain: asli file se milaan kar lein.'));
      return true;
    }
    const read = blocks(text, html);
    if (!read.length) return false;
    if (sheet !== this.sheet) this.go(sheet);
    let out;
    const put = () => this.change(undefined, () => { out = answer(sheet, q, read, needs); if (!out.box) throw new No(again ? '' : 'Jawab aa gaya hai. ' + (out.why ?? 'Usme kuch likha nahi hai.')); return whole(sheet, out.box); });
    this.late = undefined;
    if (!put()) {
      this.late = { text, html };
      if (again || !out?.rows || !await sure(`${name} ka jawab aa gaya hai, par sawal ke neeche jagah khali nahi hai. Wahan ${out.rows} khali row jod dein?`, 'Haan, jodo') || !await this.shift(true, out.below, out.rows)) return false;
      this.late = undefined;
      if (!put()) return false;
    }
    app.tell(`${name} ka jawab sheet me aa gaya. Na chahiye to Undo dabayein.`);
    return true;
  }

  // ---------- looking for text, the menu ----------
  finder() {
    const { sheet, view, app } = this;
    if (!this.done()) return;
    find({
      look: (w) => { const all = []; for (let r = 1; r <= sheet.last; r++) if (!sheet.hidden(r)) sheet.rows[r]?.cells.forEach((x, c) => { if (x.v !== null && (sheet.seen(r, c).text.toLowerCase().includes(w) || typeof x.v === 'number' && sheet.typed(r, c).includes(w))) all.push([r, c]); }); return all; },
      show: ([r, c]) => { view.select(whole(sheet, [r, c, r, c]), [r, c]); view.reveal(); },
      change: (all, by) => {
        const w = $('finder').querySelector('input').value, some = all.filter(([r, c]) => sheet.formula(r, c) === undefined && !barred(sheet, [r, c, r, c])), re = new RegExp(w.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'), 'gi');
        let n = 0;
        if (some.length) this.change(undefined, () => { for (const [r, c] of some) { const old = entry(sheet, r, c), now = old.replace(re, () => by); if (now !== old) { type(sheet, r, c, now); n++; } } });
        return n;
      },
      done: () => {}, tell: (text) => app.tell(text),
    });
  }

  more() {
    const { sheet, view, app } = this, [r, c] = this.here, [a, b] = sheet.frozen;
    return [['find', 'Dhoondho aur badlo', () => this.finder()], ['pin', a || b ? 'Rukee hui row aur column chhodo' : 'Upar ki row rok kar rakho', () => a || b ? this.freeze(0, 0) : menu('Kya ruka rahe', [['pin', 'Sabse upar ki row', () => this.freeze(1, 0)], ['pin', 'Pehla column', () => this.freeze(0, 1)], r + c > 2 && ['pin', `${place(r, c)} se upar aur baayein sab`, () => this.freeze(r - 1, c - 1)]]), 'Neeche jane par heading dikhti rahegi'],
      ['print', 'Print ya PDF', () => this.print().catch(app.failed('Print nahi hua'))], view.z !== 1 && ['sheet', 'Asli size me dikhao', () => view.zoom(1)]];
  }

  /** The sheet as a table on paper, as wide as that. */
  async print() {
    const { sheet, app, view } = this;
    if (!this.done()) return;
    const [, , bottom, right] = used(sheet, [1, 1, HIGH, WIDE]), all = h('div', { id: 'print', class: 'grid' });
    let px = 0;
    for (let c = 1; c <= right; c++) px += view.width(c);
    const lying = px > 800, room = lying ? 1032 : 703;                          // px between margins of 12 mm on A4
    all.innerHTML = view.paper([1, 1, bottom, right]);
    all.firstChild.style.zoom = Math.min(1, room / px);
    document.body.append(all);
    try { await phone('print', { name: app.called(app.doc), lying }); } finally { all.remove(); }
  }

  back() { if (this.writing) { this.stop(); this.typed.blur(); return true; } return unfind(); }
}
