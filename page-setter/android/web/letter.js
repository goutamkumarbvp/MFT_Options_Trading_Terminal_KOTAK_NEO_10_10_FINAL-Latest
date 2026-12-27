// The parts of a letter: date, address, subject, greeting, closing... The same as Letter.cs of Page Setter for Windows, with its patterns.
import * as R from './rules/letter.js';

const kinds = new Set(['date', 'ref', 'from', 'to', 'subject', 'greeting', 'closing', 'sign', 'copy', 'place']);
const sentence = /[.।][^\p{L}\p{Mn}\p{Nd}\p{Pc}]*$/u;

export const TABLE = '\x07';                                                    // a line of a table ends in this

/** The part without the number of its line. */
export const kind = (part) => part.replace(/[12]+$/, '');

/** Whether this names a part of a letter. */
export const isPart = (part) => kinds.has(kind(part));

/** Whether a part has more than one line as a rule. */
export const isLong = (part) => /^(from|to|sign|copy|place)[12]*$/.test(part);

/** How long "Subject:" is in front of the subject, or 0. */
export const label = (line) => R.label.exec(line)?.[0].length ?? 0;

const clean = (line) => line.replace(/^[ \t\u00a0[(<{*_"'«\f\v]+/, '').trimEnd();
export const words = (t) => t.trim() === '' ? 0 : t.trim().split(/\s+/).length;
const short = (t) => t.length <= 80 && words(t) <= 14;

/** The part that begins with this line, or "". stage 0: above the greeting, 1: in the text, 2: below the closing. */
function begins(t, stage, text) {
  if (!short(t) && !R.subject.test(t)) return '';
  if (R.date.test(t)) return stage === 0 ? 'date' : 'place';
  if (R.place.test(t)) return 'place';
  if (stage !== 1) for (const p of ['reference', 'from', 'to']) if (R[p].test(t)) return p === 'reference' ? 'ref' : p;
  if (!text && R.subject.test(t)) return 'subject';
  if (stage !== 1 && R.greeting.test(t)) return 'greeting';
  if (R.copy.test(t)) return 'copy';
  if (R.firm.test(t)) return 'closing';
  return R.closing.test(t) && t.length <= 60 && (words(t) < 3 || !sentence.test(t)) ? 'closing' : '';            // "Thank you for your time." is still text
}

/** Where the first part begins, or -1. */
export function first(lines) {
  return lines.findIndex((line) => { const p = line.endsWith(TABLE) ? '' : begins(clean(line), 0, false); return p !== '' && p !== 'closing' && p !== 'copy'; });
}

/**
 * For each line the part of a letter it belongs to, or "". In a part of several lines the second one is "to1", every later one "to2".
 * Empty lines make no difference. An address may have no "To" or "From" above it, and a line alone above all parts can be the title.
 */
export function parts(lines) {
  const parts = Array(lines.length).fill('');
  let now = '', n = 0, stage = 0, text = false, letter = false;                 // now: the part that may go on, n: its lines
  lines.forEach((line, i) => {
    if (line.endsWith(TABLE)) { now = ''; return; }
    if (stage === 2 && line.includes('\f')) { stage = 0; now = ''; text = letter = false; }        // the next letter, on a new page
    const t = clean(line);
    if (t === '') return;
    let p = begins(t, stage, text);
    if ((p === 'closing' || p === 'copy') && !letter) p = '';
    if (p === 'place' && stage === 2 && next(lines, i)) { p = 'date'; stage = 0; }
    if (p === 'to' || p === 'from' || p === 'ref') { if (stage === 2) stage = 0; text = false; }
    if (p !== '') {
      letter ||= p !== 'date' && p !== 'ref' && p !== 'place';
      n = p === 'place' && now === 'place' ? n + 1 : 0;
      now = p;
      if (p === 'greeting') { stage = 1; text = false; }
      if (p === 'closing') stage = 2;
    } else if (now === 'closing' && short(t)) { p = now = 'sign'; n = 0; }
    else if (isLong(now) && now !== 'place' && ++n < 8 && short(t)) p = now;
    else { now = ''; if (!short(t)) { text = true; stage = Math.max(stage, 1); } }
    parts[i] = p === '' || n === 0 ? p : p + Math.min(n, 2);
  });
  if (letter) addresses(lines, parts);
  title(lines, parts);
  return parts;
}

/** Whether another letter begins here, below the end of one: its date comes before its address. */
function next(lines, i) {
  while (++i < lines.length) {
    const p = begins(clean(lines[i]), 0, false);
    if (p !== '') return ['to', 'from', 'subject', 'greeting', 'ref'].includes(p);
  }
  return false;
}

function title(lines, parts) {
  let one = -1, i = 0;
  for (; i < lines.length && parts[i] === ''; i++) {
    if (clean(lines[i]) === '') continue;
    if (one >= 0 || lines[i].endsWith(TABLE)) return;
    one = i;
  }
  if (one < 0 || i === lines.length) return;
  const t = clean(lines[one]);
  if (short(t) && (R.titled.test(t) || R.capital.test(t) && t === t.toUpperCase())) parts[one] = 'title';
}

/** An address without a word above it: the lines at the top are the sender's, those between the date and the subject or greeting the receiver's. */
function addresses(lines, parts) {
  let free = [], before = '';
  for (let i = 0; i < lines.length; i++) {
    const t = clean(lines[i]);
    if (t === '') continue;
    if (parts[i] === '' && short(t) && !lines[i].endsWith(TABLE)) { if (free.length || !R.titled.test(t)) free.push(i); continue; }
    if (parts[i] === '') return;                                                // the text has begun
    const p = kind(parts[i]);
    const who = before === '' && p !== 'greeting' ? 'from' : (before === 'date' || before === 'ref' || before === 'from') && (p === 'subject' || p === 'greeting') ? 'to' : '';
    if (who !== '' && free.length > 1 && free.length < 9) free.forEach((f, k) => { parts[f] = who + (k === 0 ? '' : k === 1 ? '1' : '2'); });
    free = [];
    if (p === 'greeting' || p === 'closing') return;
    before = p;
  }
}
