// What the AI does in a sheet: it fills the empty cells of a table, and answers a question in a cell beside or below it.
// The same as Excel.cs of Page Setter for Windows. All that changes something runs in Book.act().
import * as R from './rules/excel.js';
import { count } from './answer.js';
import { Grid, cell, plain } from './grid.js';
import { plain as digits } from './numbers.js';

const TALL = 30000, WIDE = 99, FAR = 30;                                        // the largest table, and how many steps it is looked for from a cell
export const SHUT = 'Yeh sheet protected hai, isliye isme kuch nahi likh sakte. Ise Excel me kholkar Review > Unprotect Sheet dabayein.';

/** Whether there is nothing in a cell, nor in the merged one that it belongs to. */
const bare = (sheet, r, c) => { const m = sheet.merge(r, c); return m ? sheet.empty(m[0], m[1]) : sheet.empty(r, c); };
/** Whether a cell belongs to a merged one that begins elsewhere, as in a heading over two columns. */
const inside = (sheet, r, c) => { const m = sheet.merge(r, c); return m !== undefined && (m[0] !== r || m[1] !== c); };
const size = ([top, left, bottom, right]) => (bottom - top + 1) * (right - left + 1), holds = ([top, left, bottom, right], r, c) => r >= top && r <= bottom && c >= left && c <= right;

/** The cells around this one up to the next empty row and column, like Ctrl+* in Excel. */
export function region(sheet, r, c) {
  const box = [r, c, r, c], some = (top, left, bottom, right) => { for (let y = Math.max(1, top); y <= Math.min(bottom, sheet.last); y++) for (let x = Math.max(1, left); x <= Math.min(right, sheet.wide); x++) if (!bare(sheet, y, x)) return true; return false; };
  for (let more = true; more;) {
    const [top, left, bottom, right] = box;
    more = false;
    if (some(top - 1, left - 1, top - 1, right + 1)) { box[0]--; more = true; }
    if (some(bottom + 1, left - 1, bottom + 1, right + 1)) { box[2]++; more = true; }
    if (some(top, left - 1, bottom, left - 1)) { box[1]--; more = true; }
    if (some(top, right + 1, bottom, right + 1)) { box[3]++; more = true; }
  }
  return box;
}

/** Where Ctrl and an arrow key lead to: the end of the filled cells, or the next filled one. undefined at the edge. */
export function jump(sheet, r, c, down, right) {
  const out = (y, x) => y < 1 || x < 1 || y > sheet.last || x > sheet.wide, on = !bare(sheet, r, c) && !out(r + down, c + right) && !bare(sheet, r + down, c + right);
  for (let y = r + down, x = c + right; !out(y, x); y += down, x += right) if (on ? out(y + down, x + right) || bare(sheet, y + down, x + right) : !bare(sheet, y, x)) return [y, x];
}

/** The table that a cell is in. Among empty cells only a part of it is near, so it is looked for from the full ones beside and above it too: from the ID, or a heading, all of it is. */
function around(sheet, r, c) {
  let best = region(sheet, r, c);
  for (const [down, right] of [[0, -1], [0, 1], [-1, 0]]) for (let i = 0, at = [r, c]; i < FAR && at; i++, at = jump(sheet, ...at, down, right)) {
    if (holds(best, ...at) && !bare(sheet, ...at)) continue;
    const all = region(sheet, ...at);
    if (holds(all, r, c) && size(all) > size(best)) best = all;
  }
  const [top, left, bottom, right] = best;
  return [top, left, Math.min(bottom, top + TALL - 1), Math.min(right, left + WIDE - 1)];
}

/** What stands in a cell, as text: a number with all its digits, and "=" for a formula that shows nothing or an error. */
function text(sheet, r, c) {
  const v = sheet.value(r, c), s = v === null ? '' : typeof v === 'number' ? digits(v) : typeof v === 'boolean' ? v ? 'TRUE' : 'FALSE' : v.error ? '' : v;
  return sheet.formula(r, c) !== undefined && s.trim() === '' ? '=' : v?.error ?? s;
}
/** A cell as the user sees it, a date above all; but a number with all its digits. */
function shown(sheet, r, c, text) {
  const s = sheet.seen(r, c).text.replace(/\s+/g, ' ').trim();
  return text !== '=' && (s === '' || s[0] === '#' || s.includes('E+') || s.replaceAll(',', '') === text) ? text : s;
}

/** The table around a cell, for grid.js; for an empty cell with nothing beside it that is the one to the left, or above. */
export function table(sheet, r, c) {
  let box = around(sheet, r, c);
  for (const way of [[0, -1], [-1, 0]]) { const at = size(box) === 1 && bare(sheet, r, c) && jump(sheet, r, c, ...way); if (at) box = around(sheet, ...at); }
  const [top, left, bottom, right] = box, all = [];
  for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) {
    const t = text(sheet, y, x), row = y - top + 1;
    if (t === '' && row < 6 && inside(sheet, y, x)) continue;
    const one = cell(row, x - left + 1, t, [y, x]);
    if (one.text !== '') one.shown = shown(sheet, y, x, one.text);
    all.push(one);
  }
  return { box, grid: new Grid(all) };
}

/** Writes one value: a plain number as a number, anything else exactly as it is. A longer number, or one with zeros in front, is an ID. */
export function put(sheet, r, c, value) {
  const { styles } = sheet.book, s = sheet.format(r, c), { code } = styles.look(s), lines = value.includes('\v') ? { wrap: true } : {};
  if (code !== '@' && R.number.test(value)) { sheet.put(r, c, { v: +value.replaceAll(',', ''), s: value.includes(',') && code === 'General' ? styles.like(s, { code: value.includes('.') ? '#,##0.00' : '#,##0' }) : s }); return; }
  sheet.put(r, c, { v: value.replaceAll('\v', '\n'), s: styles.like(s, code === '@' || R.words.test(value) ? lines : { ...lines, quote: true }) });            // with this mark Excel leaves it as it is: else 01-04-2015 would become the 4th of January there, and what begins with = a formula
}

/** Makes a column wide enough for these cells of it, up to so many letters, but never narrower. needs(sheet, column, top, bottom): how wide it would have to be. */
function fit(sheet, c, top, bottom, most, needs) {
  if (sheet.col(c)?.hidden) return;
  const want = Math.min(most + beside(sheet), needs(sheet, c, top, bottom));
  if (want > sheet.width(c)) sheet.spread(c, { width: want });
}
/** What of a column's width is not for letters. */
const beside = (sheet) => 5 / sheet.book.styles.digit;

/** Puts data from an answer into the table: the cells that have got some. */
export function data(sheet, { box, grid }, tables, asked, needs) {
  const all = grid.fill(tables, asked);
  for (const [{ at: [r, c] }, value] of all) put(sheet, r, c, value);
  for (const c of new Set(all.map(([x]) => x.at[1]))) fit(sheet, c, box[0], box[2], 50, needs);
  return all.map(([x]) => x.at);
}

/** An answer in rows of cells: { rows, heads: the numbers of those with headings, across }. */
export function laid(blocks) {
  const rows = [], heads = [];
  let across = 1, table = false;
  for (const b of blocks) {
    if (rows.length && (table || b.rows)) rows.push(['']);                      // before and after a table
    table = Boolean(b.rows);
    if (table || /^(h|title)/.test(b.kind)) heads.push(rows.length);
    if (table) { for (const r of b.rows) { rows.push(r.map(plain)); across = Math.max(across, r.length); } continue; }
    let mark = b.kind === 'li' ? ' '.repeat(4 * b.level) + (b.number > 0 ? count(b) : '• ') : '';
    for (const line of plain(b.runs).split(/[\n\v]/)) if (line.trim() !== '') { rows.push([mark + (b.kind === 'code' ? line.trimEnd() : line.trim())]); mark = ''; }
  }
  return { rows, heads, across };
}

/** Where the question is now: rows may have been put in above it since then. */
function found(sheet, { r, c }, typed) {
  let best;
  for (let y = Math.max(1, r - 99); y <= r + 99; y++) if (sheet.typed(y, c) === typed && (best === undefined || Math.abs(y - r) < Math.abs(best - r))) best = y;
  return best ?? r;
}

/** Puts an answer beside the question when it is one line, else below it, and never over anything; in the cell itself when that was empty. at: its cell; typed: what stood there; bare: that without "gpt:". Gives { box: where it is }, or { why, rows: how many it needs, below: the row before which they are missing }. */
export function answer(sheet, { at, typed, bare: question }, blocks, needs) {
  const { rows, heads, across } = laid(blocks), { styles } = sheet.book, r = found(sheet, at, typed), { c } = at, [, , bottom, right] = sheet.merge(r, c) ?? [r, c, r, c], one = rows.length === 1 && across === 1, n = rows.length;
  if (!n) return {};
  const aside = [r, right + 1], below = [bottom + 1, c], places = [...typed.trim() === '' ? [[r, c]] : [], ...one ? [aside, below] : [below, aside]];
  const to = places.find(([y, x]) => { for (let i = 0; i < n; i++) for (let k = 0; k < across; k++) if (!sheet.empty(y + i, x + k) || sheet.merge(y + i, x + k)) return false; return true; });
  if (!to) return { why: `Sawal ke neeche aur daayein jagah khali nahi hai. Sawal ke neeche ${n} khali row banayein, jawab apne aap aa jayega.`, rows: n, below: bottom + 1 };
  const [top, left] = to, box = [top, left, top + n - 1, left + across - 1], look = (y, x, change) => sheet.put(y, x, { s: styles.like(sheet.format(y, x), change) });
  rows.forEach((row, i) => row.forEach((t, k) => { if (t.trim() !== '') put(sheet, top + i, left + k, t); }));
  for (const i of heads) for (let k = 0; k < across; k++) look(top + i, left + k, { bold: true });
  if (question !== undefined && sheet.typed(r, c) === typed) put(sheet, r, c, question);                    // without "gpt:", so that it is not asked again
  if (top === r && left > c) fit(sheet, c, r, r, 40, needs);                    // else its text goes on over the empty cells beside it
  let tall = false;
  for (let k = 0; k < across; k++) {
    fit(sheet, left + k, box[0], box[2], 60, needs);
    const wide = sheet.width(left + k) - beside(sheet);
    rows.forEach((row, i) => { if (row[k]?.length > wide) { look(top + i, left + k, { wrap: true }); tall = true; } });
  }
  if (tall) for (let i = 0; i < n; i++) { for (let k = 0; k < across; k++) look(top + i, left + k, { high: 'top' }); sheet.rise(top + i); }
  return { box };
}
