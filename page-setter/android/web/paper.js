// The Word document that is open, and what Page Setter does in it by itself: it sets the page while the user writes and pastes, sends his questions
// to the AI, puts the answers in and looks for mistakes. By the rules of Engine.cs of Page Setter for Windows.
import { Question, ai } from './ai.js';
import { blocks as read_, titled } from './answer.js';
import { Checker } from './checker.js';
import { write } from './docx-write.js';
import { blockOf, textOf } from './dom.js';
import { NOTABLE, filled, wanted } from './filling.js';
import { all as paragraphs, change, pieces as numbered } from './changing.js';
import { Grid, cell, tables } from './grid.js';
import { isEmpty } from './page.js';
import { empty, inside, say } from './paras.js';
import { elements } from './paste.js';
import { order } from './edits.js';
import { CM, isForeign, isOldHindi } from './plan.js';
import { PLAIN, fill, lookAt, pieces, read } from './runs.js';
import { MARK, Setter, USUAL } from './setter.js';
import { grid as places } from './table.js';

const REST = 700;                                                               // ms: a pause in writing
const isTable = (e) => e?.localName === 'table';

export class Paper {
  fresh = new Set();                                                            // the blocks that were written in since the last look
  asked = [];                                                                   // the rows of its tables that the AI has been asked for
  count = 0;                                                                    // of changes

  /**
   * ed: the editor. host, the app: { settings, templates, chosen, files, isNew: the document was never saved; design(name): the page to follow, opened;
   * tell(text), keep(copy), send(question), found(): there is another list of mistakes, changed() }
   */
  constructor(ed, host) {
    Object.assign(this, { ed, host });
    this.checker = new Checker(host.settings.skipped, (p, at) => isForeign(this.font(p, at)), () => host.found());
  }

  // ---------- opening ----------
  async open(file) {
    const { ed, host } = this, note = file.vars.get(MARK) ?? '', here = host.templates.has(note);
    clearTimeout(this.pause);
    Object.assign(this, { file, form: here ? note : note === '' ? host.chosen : '', gone: here || note === '' || note === USUAL ? undefined : note });          // a document keeps the template it was made with, whatever is chosen for new ones
    Object.assign(this, { ours: here, off: false, all: false, said: undefined, step: undefined, waiting: undefined, asked: [], count: 0 });
    this.fresh.clear();
    this.design = await host.design(this.form);
    if (!await ed.open(file)) return false;
    if (!here && host.settings.auto && !file.locked && this.bare && !Object.values(file.last.edges).some((id) => /[^\s<>](?=[^<>]*<)|<img/.test(file.edges[id]?.html ?? ''))) this.begin();
    this.check(true);
    return true;
  }

  /** Whether nothing is written yet. */
  get bare() { const { doc } = this.ed; return doc.childElementCount === 1 && !isTable(doc.firstElementChild) && isEmpty(doc.firstElementChild); }

  setter() { return new Setter(this.ed, this.design, this.host.templates); }
  get called() { return this.form === '' ? 'Default format' : `Template '${this.form}'`; }

  /** Sets the page of an empty document. */
  begin() {
    const { ed } = this, s = this.setter(), work = () => { s.prepare(); ed.dressed(); };
    if (ed.steps.length) ed.act(work, 'set'); else ed.begin(work);
    this.ours = true; this.off = false; this.gone = undefined;
    this.host.tell((this.form === '' ? 'Naya page set hai.' : this.called + ' lag gaya.') + ' Likhna shuru karein.' + this.missing(s));
  }

  missing(s) { return s.kept ? ' Is document me aapka apna header ya footer hai, isliye wahan template ka nahi lagaya.' : ''; }

  /** The user has chosen this template for the document, "" for the standard. A file that was written without Page Setter is not changed before he says so. */
  async choose(name) {
    this.form = name; this.gone = undefined; this.design = await this.host.design(name);
    if (this.file.locked) return;
    if (this.bare) this.begin();
    else if (this.ours || this.host.isNew) await this.whole(true);
    else this.host.tell(this.called + " chun liya. Is file par lagane ke liye 'Abhi set karo' dabayein.");
  }

  /** This document has become a template: it stands as that one wants it. */
  async adopt(name) { this.form = name; this.gone = undefined; this.ours = true; this.off = false; this.design = await this.host.design(name); this.file.vars.set(MARK, name); this.file.varied = true; this.host.changed(); }

  /** Only the margins and page numbers, after the user has changed them. */
  pages() { if (!this.file.locked) this.ed.act(() => this.setter().pages(), 'set'); }

  // ---------- while the user writes ----------
  /** Something was written; the editor calls this. */
  wrote(kind) {
    const { ed, fresh } = this, { place } = ed, b = place && blockOf(ed.doc, place.z.p);
    this.count++; this.letter = kind === 'letter';
    if (kind === 'step') this.stepped();
    else if (kind === 'letter' && b && !isTable(b)) fresh.add(b);
    else if (kind === 'enter' && b && !isTable(b)) this.entered(b);
    this.wait();
    this.host.changed();
  }

  /** The user has drawn this table, or changed its rows and columns. */
  drawn(t) { if (this.host.settings.auto && this.ours && !this.barred) this.setter().tableAt(t, false); }

  wait() { clearTimeout(this.pause); this.pause = setTimeout(() => this.rest(), REST); }

  /** The user has stopped for a moment. */
  rest() {
    if (this.all && this.ed.composing) { this.wait(); return; }                 // the keyboard still holds on to a word
    if (this.all) this.whole(false); else this.check();
  }

  /** A line is finished: a question goes to the AI, and any other text is set. */
  entered(b) {
    const { fresh, host } = this, up = b.previousElementSibling;
    if (!up) return;
    if (isTable(up)) { fresh.clear(); return; }
    const q = Question.in(this.line(up), host.settings);
    if (q) { fresh.delete(up); this.ask(q, up); return; }
    if (!host.settings.auto) { fresh.clear(); return; }
    if (this.ours) { fresh.add(up); this.finish(up); } else if (this.free()) this.all = true;
  }

  /** The cursor has moved. What was written in another place is finished. */
  moved() {
    const { ed, fresh } = this, { place } = ed, b = place && blockOf(ed.doc, place.z.p);
    if (!place?.one || ed.composing) return;
    for (const e of fresh) if (!e.isConnected) fresh.delete(e);
    if (!fresh.size || fresh.size === 1 && fresh.has(b)) return;
    if (this.ours && this.host.settings.auto) for (const e of [...fresh]) { if (e !== b && fresh.has(e)) this.finish(e); } else fresh.clear();
  }

  /** Sets what was written up to this block, with the line above it: now it is known what follows that, so it may be a heading. */
  finish(to) {
    const { ed, fresh } = this;
    let from = to;
    for (let e = to; e; e = e.previousElementSibling) if (fresh.has(e)) { from = e; fresh.delete(e); } else if (isTable(e)) break;
    if (!this.free()) return;
    this.part(this.up(from, true), to, false);
  }

  /** Where the work begins: the empty lines right above go too. line: and the line above them. */
  up(e, line) {
    for (let empty = true, p; empty && (p = e.previousElementSibling) && !isTable(p);) { empty = isEmpty(p) && p.dataset.sect === undefined; if (empty || line) e = p; }
    return e;
  }

  /** Sets a part of the document. pasted: it was not written here. Returns the first block of it. */
  part(from, to, pasted) {
    const { ed } = this;
    return ed.act(() => {
      const s = this.setter(), { place } = ed;
      s.typing = !pasted && place !== undefined && textOf(place.a.p) === '';
      const first = s.part(from, to, pasted);
      if (pasted) s.above(first);
      this.headings = s.headings;
      return first;
    }, 'set');
  }

  /** Why the page is not set without being asked, or undefined. */
  get barred() { return this.off ? 'Aapne setting wapas li thi' : this.gone ? `Is letter ka template '${this.gone}' ab nahi hai` : this.file.tracked ? 'Track Changes chalu hai' : undefined; }

  /** Whether the page may be set by itself. Why not is told once. */
  free() {
    const why = this.barred;
    if (why && this.said !== why) this.host.tell(why + ", isliye apne aap kuch nahi badla. 'Abhi set karo' dabayein.");
    this.said = why;
    return !why;
  }

  // ---------- the whole document ----------
  save() { return write(this.file, this.ed.doc).catch((e) => { console.error(e); }); }

  /** Sets the whole document, after keeping a copy of it as it was. asked: the user has pressed the button for it. */
  async whole(asked) {
    const { ed, file, host, count } = this, copy = await this.save();
    if (this.file !== file || file.locked) return;
    if (!asked && (ed.composing || this.count !== count)) { this.wait(); return; }                  // he goes on writing: at the next pause
    if (copy) host.keep(copy);
    this.setWhole(asked);
  }

  setWhole(asked) {
    const { ed, host } = this, s = this.setter(), { place } = ed;
    s.typing = !asked && place !== undefined && textOf(place.a.p) === '';
    ed.act(() => s.whole(asked || host.isNew), 'whole');
    const last = ed.steps[ed.at - 1];
    this.step = last?.kind === 'whole' ? last : undefined;
    Object.assign(this, { ours: true, off: false, gone: undefined, all: false, said: undefined }); this.fresh.clear();
    const told = [!ed.pages.fluid && `${ed.pages.pages.length} page`, s.headings > 0 && `${s.headings} heading`, s.dropped > 0 && `${s.dropped} khali line hati`].filter(Boolean).join(', ');
    host.tell(`Poora document ${this.form === '' ? '' : `template '${this.form}' se `}set ho gaya${told && ': ' + told}.` + this.missing(s));
  }

  /** A step back or forth. When the setting of the whole document is taken back, it is not done again without being asked. */
  stepped() {
    const { ed, step } = this, i = step ? ed.steps.indexOf(step) : -1;
    this.fresh.clear(); this.all = false;
    if (i < 0) return;
    const on = i < ed.at;
    if (on === this.ours) return;
    this.ours = on; this.off = !on;
    if (!on) this.host.tell("Setting wapas li gayi. Ab is document me apne aap kuch nahi badlega. Set karna ho to 'Abhi set karo' dabayein.");
  }

  // ---------- pasting ----------
  /** Puts elements in where the cursor is, and sets them. make(file, room): gives them. */
  paste(make) {
    const { ed, file, host } = this, { auto } = host.settings;
    if (file.locked) return;
    const free = auto && this.free();
    let line, headings = 0;
    ed.act(() => {
      const { first, last, inline } = ed.insert(make(file, this.room()));
      line = inline;
      if (inline) { this.fresh.add(first); return; }
      if (free && this.ours) { const s = this.setter(), top = s.part(this.up(first, false), last, true); s.above(top); ({ headings } = s); }
    }, 'paste');
    if (free && !this.ours) { this.all = true; this.rest(); } else if (free && !line) host.tell(`Naya text set ho gaya${headings ? `, ${headings} heading ke saath` : ''}.`);
  }

  /** How wide the text is where the cursor stands, in pt. */
  room() { const { ed, file } = this, b = ed.place && blockOf(ed.doc, ed.place.a.p), z = b ? this.setter().sectionOf(b) : file.last; return z.wide - (z.left + z.right) * CM; }

  // ---------- questions ----------
  line(p) { return say(read(p, this.file)).replace(/^[\s\x07\f]+|[\s\x07\f]+$/g, ''); }
  font(p, at) { const { r, styles } = this.file; return r.get(lookAt(read(p, this.file), at).r).look.font ?? styles.r(p.dataset.s).font ?? ''; }

  /** Sends a question to its AI. The answer comes to this paragraph, or into this table. */
  ask(q, e) {
    const { host, ed } = this, p = inside(e)[0];
    if (isOldHindi(this.font(p, 0))) { host.tell(`Yahan Kruti Dev jaisa purana font hai, ${q.to.name} ise nahi padh sakta. Mangal (Unicode) Hindi ya English letters me likhein.`); return; }
    Object.assign(q, { line: textOf(p), at: [...ed.doc.children].indexOf(blockOf(ed.doc, e)) });
    if (host.send(q)) this.waiting = { since: q.since, e };
  }

  /** Asks what is selected, or the line the cursor is in. */
  askHere() {
    const { ed, host } = this, { settings } = host, { place } = ed;
    const text = !place ? '' : ed.parts(place).map(([p, a, z]) => place.one ? textOf(p) : textOf(p).slice(a, z)).join('\n').replaceAll('\uFFFC', '').trim(), q = text === '' ? undefined : Question.in(text, settings);
    if (!q && place?.one && ed.cell && this.askData(ed.cell.table, true) === undefined) return;
    if (text === '') { host.tell('Pehle page par sawal likhein, phir usi line par rehkar poochhein.'); return; }
    this.ask(q ?? new Question(text, ai(settings.ai, settings)), place.z.p);
  }

  /** Asks for the data that is missing in the table the cursor is in, or in the only one there is. */
  fillTable() {
    const { ed, host } = this, all = [...ed.doc.children].filter(isTable), t = ed.cell?.table ?? (all.length === 1 ? all[0] : undefined);
    const why = t ? this.askData(t, false) : all.length ? 'Us table ke andar tap karein jisme data bharna hai, phir dabayein.' : 'Pehle ek table banayein: upar wali row me heading, jaise HRMS ID, Name, PF No., aur neeche har row me ID.';
    if (why) host.tell(why);
  }

  /** Returns why there is nothing to ask for in this table, or undefined when the question is on its way. id: only when its rows have an ID or number; a table of names, or of questions, may be meant in another way. */
  askData(t, id) {
    const g = new Grid(this.cells(t));
    if (g.problem || id && !g.ids) return g.problem ?? '';
    this.ask(wanted(g, this.asked, this.host), t);
  }

  /** The cells of a table, for grid.js. */
  cells(t) {
    const seen = new Set(), all = [];
    places(t).forEach((row, y) => row.forEach((td, x) => { if (seen.has(td)) return; seen.add(td); all.push(cell(y + 1, x + 1, inside(td).map(textOf).join('\n'), td)); }));
    return all;
  }

  /** Asks the AI to change the page: what is selected, else all of it. */
  askChange(wish, to) {
    const { ed, host, file } = this, { place } = ed, chosen = place && !place.one ? ed.between(place.a.p, place.z.p) : undefined;
    if (file.locked) { host.tell('Yeh document protected hai, isliye isme kuch nahi badal sakte.'); return; }
    if (file.tracked || ed.doc.querySelector('ins,del')) { host.tell('Track Changes chalu hai, isliye AI page nahi badal sakti. Pehle use Word me band karein.'); return; }
    const these = numbered(ed.doc, chosen);
    if (!these.length) { host.tell('Yahan badalne ke liye kuch likha nahi hai.'); return; }
    if (these.some(([i]) => isOldHindi(this.font(paragraphs(ed.doc)[i], 0)))) { host.tell(`Yahan Kruti Dev jaisa purana font hai, ${to.name} ise nahi padh sakta.`); return; }
    const prompt = order(these, wish);
    if (prompt.length > 250000) { host.tell('Page bahut lamba hai. Ek hissa chunkar poochhein.'); return; }
    host.send(new Question(wish, to, { prompt, edits: { these, count: paragraphs(ed.doc).length } }));
  }

  /** Makes the changes that the AI wants. */
  async changed(q, text) {
    const { ed, host } = this, set = host.settings.auto && this.ours && !this.barred, copy = this.ours ? undefined : await this.save();
    if (copy) host.keep(copy);
    const place = ed.place && ed.mark();
    let out;
    ed.act(() => {
      out = change(ed, q.edits, text, this.room());
      for (const [from, to] of out.fresh) if (set) this.setter().part(from, to, false); else this.setter().tidy(from, to);
      if (place) ed.restore(place);
    }, 'answer');
    const seen = out.touched.filter((e) => e.isConnected), { done, left } = out;
    if (seen.length) { ed.show(seen.at(-1)); ed.flash(seen); }
    q.did = done;
    host.tell(!done.length ? left ? `${q.to.name} jo badalna chahta tha, woh text ab page me nahi hai.` : `${q.to.name} ko badalne layak kuch nahi mila.` : `${done.length} badlav ho gaye.` + (left ? ` ${left} nahi ho sake, kyunki woh text badal chuka hai.` : '') + ' Wapas chahiye to Undo dabayein.');
    this.check();
    return true;
  }

  // ---------- answers ----------
  /** Where the answer to a question goes: its line, also when the document was opened anew meanwhile; else where the user is. */
  place(q) {
    const { ed, waiting } = this;
    if (waiting?.since === q.since && waiting.e.isConnected) return waiting.e;
    const at = (e) => Math.abs([...ed.doc.children].indexOf(blockOf(ed.doc, e)) - q.at);
    if (q.rows) return [...ed.doc.children].filter((t) => isTable(t) && !new Grid(this.cells(t)).problem && q.rows.some((n) => textOf_(t).includes(n.split('\n')[1]))).sort((a, b) => at(a) - at(b))[0];
    return [...ed.doc.querySelectorAll('p,h1,h2,h3')].filter((p) => textOf(p) === q.line).sort((a, b) => at(a) - at(b))[0] ?? ed.place?.z.p ?? inside(ed.doc.lastElementChild)[0];
  }

  /** Takes an answer. False when it is none for this question, which then goes on waiting. */
  async answer(q, text, page) {
    const { host, ed, file } = this, { name } = q.to;
    if (q.read) { const n = this.checker.advise(q.read, text); this.check(); host.tell(n === 0 ? name + ' ko koi galti nahi mili.' : `${name} ke ${n} sujhaav galtiyon ki list me aa gaye.`); return true; }
    if (q.edits) return this.changed(q, text);
    if (q.rows) {
      const all = tables(text, page);
      if (!all.length) { host.tell(NOTABLE(q)); return false; }
      const t = this.place(q);
      if (t) { this.data(t, q, all); return true; }
    }
    const blocks = read_(text, page), why = host.settings.auto ? this.barred : undefined, set = host.settings.auto && !why;
    if (!blocks.length) return false;
    const copy = set && !this.ours ? await this.save() : undefined;
    if (copy) host.keep(copy);
    const e = this.place(q) ?? inside(ed.doc.lastElementChild)[0], p = inside(e)[0], line = textOf(p), asked = Question.in(line, host.settings) !== undefined, instead = !q.rows && (asked || line.trim() === '');       // the line with the question makes room for the answer; any other text stays, with the answer below it
    const whole = [...ed.doc.children].map((b) => b.textContent).join('').trim(), bare = whole === '' || asked && whole === line.trim(), { place } = ed;
    let first;
    ed.act(() => {
      let at = p;
      if (!instead) { at = empty(); (q.rows ? e : p).after(at); }
      ed.select({ p: at, at: 0 }, { p: at, at: textOf(at).length });
      const made = ed.insert(elements(bare ? titled(blocks) : blocks, file, this.room()));
      first = made.first;
      if (place && place.a.p !== p && place.a.p.isConnected && place.z.p.isConnected) ed.stay(place);
      if (!set) this.setter().tidy(this.up(first, false), made.last);
      else if (this.ours) { const s = this.setter(); first = s.part(this.up(first, false), made.last, false); if (instead) s.above(first); }
    }, 'answer');
    if (set && !this.ours) { this.setWhole(false); first = undefined; }
    ed.show(first?.isConnected ? first : ed.place?.a.p);
    host.tell(`${name} ka jawab page me aa gaya${set ? ' aur page set ho gaya.' : why ? `. ${why}, isliye page apne aap set nahi hua.` : '.'}`);
    this.waiting = undefined;
    return true;
  }

  /** Puts data from an answer into the empty cells of the table it was asked for. */
  data(t, q, all) {
    const { ed, file, host } = this, g = new Grid(this.cells(t)), got = g.fill(all, q.rows);
    ed.act(() => {
      for (const [{ at: td }, value] of got) {
        const [p, ...more] = inside(td);
        for (const x of more) x.remove();
        fill(p, pieces(value.replaceAll('\v', '\n'), { ...PLAIN, ...read(p, file).look }));
      }
      if (got.length) this.drawn(t);
    }, 'data');
    this.asked.push(...q.rows); this.waiting = undefined;
    ed.show(got[0]?.[0].at ?? t); ed.flash(got.map(([c]) => c.at));
    host.tell(filled(q.to.name, g, got.length, g.open(this.asked).length, ' Ek baar asli file se milaan kar lein.'));
  }

  // ---------- mistakes ----------
  /** Gives the text to the checker. other: it is another document than before. */
  check(other) {
    const { ed, file, checker, host } = this;
    if (!host.settings.proof) return checker.rest('Jaanch band hai.');
    if (file.locked) return checker.rest('Protected document ki jaanch nahi hoti.');
    if (file.tracked || ed.doc.querySelector('ins,del')) return checker.rest('Track Changes chalu hai, isliye jaanch ruki hai.');       // what is deleted is still in the text
    const { place } = ed, typing = this.letter && place?.one ? { block: place.a.p, at: place.a.at } : undefined;
    checker.give(this.texts(), typing, !other);
    clearTimeout(this.last);
    if (typing) this.last = setTimeout(() => checker.rested(), 2000);           // then the last word is finished as well
  }

  /** All paragraphs with their text. */
  texts() { return [...this.ed.doc.querySelectorAll('p,h1,h2,h3')].map((block) => ({ block, text: textOf(block) })); }

  /** Where mistakes of the list are now: [paragraph, its mistakes from the last to the first]. */
  now(list) {
    const all = new Map();
    let texts;
    for (const m of list) {
      let p = m.block;
      if (!p.isConnected || textOf(p) !== m.text) p = (texts ??= new Map(this.texts().map((x) => [x.text, x.block]))).get(m.text);
      if (p) { if (!all.has(p)) all.set(p, []); all.get(p).push(m); }
    }
    for (const x of all.values()) x.sort((a, b) => b.slip.at - a.slip.at);
    return all;
  }

  /** Shows a mistake on the page. */
  point(m) { for (const [p, [{ slip }]] of this.now([m])) { this.ed.select({ p, at: slip.at }, { p, at: slip.end }); this.ed.show(p); } }

  /** Puts right what the user has ticked in the list. */
  correct(list) {
    const { ed, checker, host } = this;
    let n = 0;
    ed.act(() => {
      for (const [p, all] of this.now(list)) {
        for (const { slip } of all) { ed.replace(p, slip.at, slip.end, slip.now); n++; }
        checker.corrected(all[0].text, all.map((m) => m.slip), textOf(p));
      }
    }, 'correct');
    const left = list.length - n;
    host.tell(n + (n === 1 ? ' galti theek ho gayi.' : ' galtiyan theek ho gayi.') + (left ? ` ${left} nahi badli ja saki, shayad unka vaakya badal gaya hai.` : '') + (n ? ' Wapas chahiye to Undo dabayein.' : ''));
    clearTimeout(this.pause); this.check();
  }

  /** Gives the text to the AI too: the paragraphs that are selected, else the next part of the document. */
  review() {
    const { ed, checker, host } = this, { place } = ed, chosen = place && !place.one && ed.parts(place).reduce((n, [, a, z]) => n + z - a, 0) > 60;
    const next = checker.unread(chosen ? ed.between(place.a.p, place.z.p).map(textOf) : this.texts().map((x) => x.text));
    if (!next.length) host.tell('AI yeh sab jaanch chuka hai.'); else host.send(Question.read(next, ai(host.settings.ai, host.settings)));
  }
}

const textOf_ = (t) => inside(t).map(textOf).join('\n');
