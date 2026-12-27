// The list of mistakes in the open document: what the check on its own thread has found, and what the AI would write differently.
// Nothing changes in the document before the user says so. The same rules as in Checker.cs of Page Setter for Windows.
import * as R from './rules/checker.js';
import { number } from './answer.js';
import { Slip } from './slip.js';
import { every } from './text.js';

const key = (s) => s.trim().toLowerCase();
const ONCE = 20000;                                                             // letters that go to the other thread at once: a newer text need not wait long

export class Checker {
  found = [];                                                                   // the mistakes for the user: { slip, block, text }, where text is the paragraph; never changed, only replaced
  known = new Map();                                                            // the slips of paragraphs that were checked before: only the changed ones are looked at again
  advice = new Map();                                                           // of the paragraphs that the AI has read: what it would change there
  paragraphs = null; typing = null; busy = null; why = '';

  /**
   * skipped: what the user does not want to see again; isForeign(block, at): whether the letters there are not words, as in Kruti Dev or a symbol font;
   * changed(): called when there may be another list.
   */
  constructor(skipped, isForeign, changed) {
    this.skipped = new Set(skipped.map(key)); this.isForeign = isForeign; this.changed = changed;
  }

  /** One line for the user. */
  get state() { const n = this.found.length; return this.why || (n === 0 ? 'Koi galti nahi mili.' : n + (n === 1 ? ' galti mili.' : ' galtiyan mili.')); }

  /**
   * The paragraphs of the document: [{ block, text }]. typing: { block, at }, where the user is writing now: that word is not finished.
   * same: it is the document that was given last.
   */
  give(paragraphs, typing, same) {
    this.paragraphs = paragraphs; this.typing = typing;
    if (!same) { this.found = []; this.why = 'Jaanch chal rahi hai...'; this.changed(); }
    if (this.known.size > 3 * paragraphs.length + 3000) this.known.clear();
    this.next();
  }

  /** There is nothing to check, or this document cannot be checked. */
  rest(why) {
    if (this.why === why && !this.paragraphs) return;
    this.paragraphs = null; this.found = []; this.why = why; this.changed();
  }

  /** Gives the other thread the next paragraphs that it does not know, or makes the list. */
  next() {
    if (this.busy || !this.paragraphs) return;
    const some = new Set();
    let size = 0;
    for (const { text } of this.paragraphs) {
      if (this.known.has(text) || some.has(text)) continue;
      if (text.trim() === '' || R.contents.test(text)) { this.known.set(text, []); continue; }
      some.add(text);
      if ((size += text.length) > ONCE) break;
    }
    if (!some.size) { this.why = ''; this.sift(); return; }
    this.busy = [...some];
    this.worker ??= this.start();
    this.worker.postMessage(this.busy);
  }

  start() {
    const w = new Worker(new URL('./checker-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      this.busy.forEach((text, i) => this.known.set(text, data[i].map((s) => new Slip(...s))));
      this.busy = null;
      this.next();
    };
    w.onerror = (e) => { console.error(e.message); this.busy = null; this.worker = null; this.rest('Jaanch nahi ho saki.'); };
    return w;
  }

  /** Makes the list, without the word that is just being written and what the user has skipped. */
  sift() {
    if (!this.paragraphs) return;
    const list = [];
    for (const { block, text } of this.paragraphs) {
      const own = this.known.get(text) ?? [], ai = this.advice.get(text) ?? [];
      if (!own.length && !ai.length) continue;
      const slips = ai.length ? [...own.filter((s) => !ai.some((a) => a.at < s.end && s.at < a.end)), ...ai].sort((a, b) => a.at - b.at) : own;                            // the AI knows the whole sentence
      for (const slip of slips) {
        if (this.skipped.has(key(slip.wrong)) || this.typing?.block === block && this.typing.at === slip.end) continue;
        if (slip.old < '\x80' && this.isForeign(block, slip.at)) continue;
        list.push({ slip, block, text });
      }
    }
    this.found = list;
    this.changed();
  }

  /** The user has stopped writing, so the last word is finished as well. */
  rested() { if (this.typing) { this.typing = null; if (!this.busy) this.sift(); } }

  /** This is right, here and everywhere. */
  skip({ slip }) { this.skipped.add(key(slip.wrong)); this.sift(); }
  unskip() { this.skipped.clear(); this.sift(); }

  // ---------- the AI's opinion ----------
  /** The next paragraphs that the AI has not read yet, about as many as it takes at once. */
  unread(texts) {
    const next = new Set();
    let size = 0;
    for (const t of texts) {
      if (size >= 8000) break;
      if (t.length <= 10 || t.length >= 5000 || this.advice.has(t) || next.has(t) || R.contents.test(t) || (t.match(every(R.old)) ?? []).length > 1 || !/\p{L}{2}|[\u0900-\u097F]{2}/u.test(t)) continue;
      next.add(t); size += t.length;
    }
    return [...next];
  }

  /** Takes the AI's opinion on these paragraphs. Returns the number of changes it would make. */
  advise(read, answer) {
    if (this.advice.size > 5000) this.advice.clear();
    for (const t of read) this.advice.set(t, []);
    let n = 0;
    for (const m of answer.replace(/\r\n?/g, '\n').matchAll(every(R.line))) {
      const text = read[number(m[1]) - 1];
      if (text === undefined) continue;
      const slips = compare(text, m[2]);
      this.advice.set(text, slips); n += slips.length;
    }
    this.sift();
    return n;
  }

  /** This paragraph has been put right with these slips, the last one first. What the AI has said about the rest of it still holds for the new text. */
  corrected(before, slips, after) {
    let rest = this.advice.get(before);
    if (!rest) return;
    for (const s of slips) rest = rest.filter((o) => o.end <= s.at || o.at >= s.end).map((o) => o.at < s.at ? o : o.moved(s.now.length - s.old.length));
    this.advice.set(after, rest);
  }
}

/** Is this what the AI was asked for: "[2] the better paragraph", or OK? */
export const isOpinion = (answer) => R.line.test(answer.replace(/\r\n?/g, '\n')) || /^[^\p{L}\p{Mn}\p{Nd}\p{Pc}]*OK(?![\p{L}\p{Mn}\p{Nd}\p{Pc}])/iu.test(answer);

/** A sign, space or word that says the same. AIs like to write other quotation marks and dashes. */
const same = (s) => s.trim() === '' ? ' ' : s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');

/** What is different in the better text, word by word. */
export function compare(text, better) {
  const a = text.match(every(R.pieces)) ?? [], b = better.match(every(R.pieces)) ?? [], p = a.map(same), q = b.map(same), wide = b.length + 1, found = [];
  const alike = new Uint16Array((a.length + 1) * wide);                         // how much is alike from here to the end
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1, k = i * wide + j; j >= 0; j--, k--) alike[k] = p[i] === q[j] ? alike[k + wide + 1] + 1 : Math.max(alike[k + wide], alike[k + 1]);
  if (alike[0] * 2 < a.length) return found;                                    // another text altogether
  let at = 0;
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && p[i] === q[j]) { at += a[i].length; i++; j++; continue; }
    let from = i, there = j, z = i, y = j;                                      // [from, z) in the text is [there, y) in the better one
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && p[i] === q[j]) { if (p[i] !== ' ') break; i++; j++; continue; }        // changes with only a space between them are one
      if (j === b.length || i < a.length && alike[(i + 1) * wide + j] >= alike[i * wide + j + 1]) i++; else j++;
      z = i; y = j;
    }
    i = z; j = y;
    if (a.slice(from, z).join('').trim() === '' || b.slice(there, y).join('').trim() === '') {                 // put in or taken out: shown with the word beside it
      let n = Math.min(2, from, there);
      if (n === 0) { n = Math.min(2, a.length - z, b.length - y); z += n; y += n; i = z; j = y; }
      else { from -= n; there -= n; at -= a.slice(from, from + n).join('').length; }
    }
    const wrong = a.slice(from, z).join(''), right = b.slice(there, y).join('');
    if (wrong.trim() !== '' && wrong !== right) found.push(new Slip(at, wrong, right, 'AI ka sujhaav', true));
    at += wrong.length;
  }
  return found;
}
