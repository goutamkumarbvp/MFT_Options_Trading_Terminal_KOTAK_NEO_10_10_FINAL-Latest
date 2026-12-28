// A table that gets its data through the AI: its top row says what is wanted, and one value in each row, like an HRMS ID or PF No., says of whom.
// The same as Grid.cs of Page Setter for Windows.
import * as R from './rules/grid.js';
import { digit, html as fromHtml, markdown } from './answer.js';

const MOST = 40;                                                                // rows in one question

/** One cell. shown: what stands there for the user, when that is written in another way; at: whatever the caller finds it by. */
export const cell = (row, column, text, at) => ({ row, column, text: text.replace(/[\s\x07]+/g, ' ').trim(), at });

/** The names of files, for the AI: 'file: "Bill.pdf".' */
export const named = (files) => (files.length === 1 ? 'file: "' : 'files: "') + files.join('", "') + '".';

const at = (row, column) => row * 65536 + column;

export class Grid {
  problem = null;                                                               // why there is nothing to ask for
  missing = []; doubt = [];                                                     // after fill: the keys the answer does not have, and those it has two different answers for

  constructor(all) {
    const form = isForm(all);
    this.cells = new Map(); this.high = 0; this.wide = 0;
    for (const c of all) {
      const [row, column] = form ? [c.column, c.row] : [c.row, c.column];
      this.cells.set(at(row, column), c);
      this.high = Math.max(this.high, row); this.wide = Math.max(this.wide, column);
    }
    const { high, wide } = this;
    let first = 1;                                                              // the first row below the headings
    while (first <= high && this.full(first) < 2) first++;                      // a title above the headings
    this.heads = Array.from({ length: wide + 1 }, (_, c) => this.text(first, c));

    const ids = [], heads = this.heads;                                         // the columns with an ID, the best one first
    this.count = 0;                                                             // the column of serial numbers, or 0
    for (let c = 1; c <= wide; c++) {
      if (R.serial.test(heads[c])) { if (this.count === 0 && heads[c] !== '') this.count = c; }
      else if (R.code.test(heads[c]) && !R.many.test(heads[c])) ids.splice(R.best.test(heads[c]) ? ids.filter((x) => R.best.test(heads[x])).length : ids.length, 0, c);
    }
    const key = ids[0] ?? 1;
    for (first++; first <= high && this.full(first) > 1 && !this.cells.has(at(first, key)); first++)             // headings in two rows: "Pay", and below it "Basic" and "DA"
      for (let c = 1; c <= wide; c++) heads[c] = (heads[c] + ' ' + this.text(first, c)).trim();
    this.first = first;

    this.lines = []; this.keys = new Map();                                     // the rows that have a key, and the column of it
    for (let r = first; r <= high; r++) { const c = ids.find((x) => R.digit.test(this.text(r, x))); if (c) { this.lines.push(r); this.keys.set(r, c); } }
    this.ids = this.lines.length > 0;                                           // the rows are known by an ID or number, not just by a name
    if (!this.ids) for (let r = first; r <= high; r++) for (let c = 1; c <= wide && !this.keys.has(r); c++) if (this.asked(c) && this.text(r, c) !== '') { this.lines.push(r); this.keys.set(r, c); }

    if (!this.lines.length) this.problem = 'Table ki upar wali row me heading likhein, jaise HRMS ID, Name, PF No. Neeche har row me ID likhein aur baaki khane khali chhodein.';
    else if (!this.open([]).length) this.problem = 'Is table me koi khana khali nahi hai.';
  }

  text(row, column) { return this.cells.get(at(row, column))?.text ?? ''; }
  full(row) { let n = 0; for (let c = 1; c <= this.wide; c++) if (this.text(row, c) !== '') n++; return n; }
  asked(column) { return this.heads[column] !== '' && column !== this.count; }
  empty(row, column) { return this.asked(column) && this.cells.get(at(row, column))?.text === ''; }
  key(row) { return this.text(row, this.keys.get(row)); }
  name(row) { return this.heads.join('|') + '\n' + this.key(row); }             // the same ID may stand in another table, with other headings

  /** The rows in which something is missing, but for those that have been asked for. */
  open(asked) {
    return this.lines.filter((r) => { for (let c = 1; c <= this.wide; c++) if (this.empty(r, c)) return !asked.includes(this.name(r)); return false; });
  }

  /** The question about the first of these rows, and the names of the rows that are in it. files: those that go with the question, or null when the data is in Google Drive; file: the name of the one there, or "". */
  ask(rows, files, file) {
    rows = rows.slice(0, MOST);
    const columns = [], by = new Set();
    for (let c = 1; c <= this.wide; c++) if (this.asked(c)) columns.push(c);
    const line = (texts) => '\n|' + texts.map((t) => ' ' + t.replaceAll('|', '/') + ' |').join('');
    let t = '\n' + line(columns.map((c) => this.heads[c])) + '\n|' + '---|'.repeat(columns.length);
    for (const r of rows) {
      by.add('"' + this.heads[this.keys.get(r)] + '"');
      t += line(columns.map((c) => { const x = this.cells.get(at(r, c)); return !x || x.text === '' ? '' : x.shown ?? x.text; }));
    }
    return {
      rows: rows.map((r) => this.name(r)),
      text: R.Begin + (files ? 'attached ' + named(files) : 'Excel and Word files in my Google Drive.' + (file === '' ? '' : ' The data is in the file "' + file + '".')) + ' Find each row by its ' + [...by].join(' or ') + ': the whole value must be the same. ' +
        'Copy every value exactly as it stands in the file. Never guess: where the file does not have the value or the row, leave the cell empty. ' +
        'Reply only with the whole table, here in the chat, with the same headings and the same rows in the same order, without sources or links.' + t,
    };
  }

  /** What the answer has for the empty cells in the rows that were asked for: [cell, value]. A line end in a value is \v. */
  fill(tables, asked) {
    const got = [];                                                             // the rows of the answer, in our columns
    for (const t of tables) {
      const turned = turn(t), rows = this.same(turned[0]) > this.same(t[0]) ? turned : t;        // one person, with the headings below each other
      const from = this.match(rows[0]);
      for (const row of rows.slice(1)) got.push(from.map((c) => c < 0 || c >= row.length || R.none.test(row[c]) ? '' : row[c].trim()));
    }
    const all = [], counted = this.counted();
    for (const r of this.open([])) {
      const key = this.key(r), k = this.keys.get(r), n = all.length;
      if (!asked.some((x) => x.endsWith('\n' + key))) continue;
      let found = got.filter((x) => x[k].toUpperCase() === key.toUpperCase()), two = false;
      if (!found.length && bare(key) !== '' && !this.lines.some((o) => this.key(o) !== key && bare(this.key(o)) === bare(key))) found = got.filter((x) => bare(x[k]) === bare(key));                                      // Excel leaves the zeros in front out
      for (let c = 1; c <= this.wide; c++) {
        if (!this.empty(r, c)) continue;
        let value = '';
        for (const x of found) if (x[c] !== '' && x[c] !== value) { two ||= value !== ''; value = value === '' ? x[c] : '\n'; }
        if (value !== '' && value !== '\n') all.push([this.cells.get(at(r, c)), value.replaceAll('\n', '\v')]);
      }
      if (two) this.doubt.push(key); else if (all.length === n) this.missing.push(key);
      const no = counted && all.length > n ? this.cells.get(at(r, this.count)) : null;
      if (no?.text === '') all.push([no, String(r - this.first + 1)]);
    }
    return all;
  }

  /** Whether there is a column of serial numbers in which those that are written go 1, 2, 3. */
  counted() {
    for (let r = this.first; r <= this.high && this.count > 0; r++) { const t = this.text(r, this.count); if (t !== '' && t.replace(/\.+$/, '') !== String(r - this.first + 1)) return false; }
    return this.count > 0;
  }

  /** For each of our columns the place of the one with the same heading there, or -1. */
  match(there) {
    const from = Array(this.wide + 1).fill(-1);
    let n = 0, i = 0;
    for (let c = 1; c <= this.wide; c++) {
      if (!this.asked(c)) continue;
      n++;
      from[c] = there.findIndex((x, i) => bare(x) === bare(this.heads[c]) && !from.includes(i));
    }
    for (let c = 1; c <= this.wide && n === there.length; c++) {                // as many as were asked for: one in other words is known by its place
      if (!this.asked(c)) continue;
      if (from[c] < 0 && !from.includes(i)) from[c] = i;
      i++;
    }
    return from;
  }

  /** How many of our headings are there. */
  same(there) { const all = there.map(bare); return this.heads.filter((h, c) => c > 0 && this.asked(c) && all.includes(bare(h))).length; }
}

/** Whether the headings stand in the first column, with the data right of them. */
function isForm(all) {
  const labels = all.filter((c) => c.column === 1 && c.text !== ''), numbers = labels.filter((c) => R.digit.test(c.text)).length;
  const right = new Set(all.filter((c) => c.column === 2 && R.digit.test(c.text)).map((c) => c.row));
  return labels.length > 1 && numbers * 2 < labels.length && labels.some((c) => R.code.test(c.text) && right.has(c.row));
}

const turn = (rows) => rows[0].map((_, c) => rows.map((r) => r[c] ?? ''));

/** Only letters and digits, without zeros in front: "BR/PAT/00123" and "br pat 00123" are the same, and so are "00123" and "123.0". */
const bare = (s) => s.trim().replace(/^(\p{Nd}+)\.0+$/u, '$1').replace(/[^\p{L}\p{M}\p{Nd}]/gu, '').replace(/\p{Nd}/gu, (d) => d < '\x80' ? d : digit(d)).toUpperCase().replace(/^0+/, '');

/** The text of a cell in an answer. A link behind it is a source that the AI has added. */
export function plain(runs) {
  const seen = runs.filter((r) => !r.hidden), text = seen.filter((r) => !r.link).map((r) => r.text).join('');
  return text.trim() === '' ? seen.map((r) => r.text).join('') : text;
}

/** The tables in an answer, as text; the first row has the headings. */
export function tables(text, page) {
  const of = (blocks) => blocks.filter((b) => b.rows?.length > 1).map((b) => b.rows.map((row) => row.map(plain)));
  let all = page ? of(fromHtml(page)) : [];
  if (!all.length) all = of(markdown(text.replace(/^\s*(?:```|~~~).*$/gm, '')));             // also when it is shown as computer code
  if (all.length) return all;
  const rows = text.split('\n').filter((l) => l.includes('\t')).map((l) => l.split('\t'));                       // copied from a page with the mouse
  return rows.length > 1 ? [rows] : [];
}
