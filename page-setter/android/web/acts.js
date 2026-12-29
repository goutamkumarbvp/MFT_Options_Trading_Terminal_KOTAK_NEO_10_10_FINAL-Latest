// What the AI can do in a sheet when the user asks for it: a column with a formula, another order of the rows, only some of them, colours, a summary on a sheet of its own.
// The AI only says what is wanted, in lines of a fixed form. By the rules of Acts.cs of Page Setter for Windows; but a chart cannot be made here.
import * as R from './rules/acts.js';
import { barred, dress, type } from './cells.js';
import { around, jump } from './excel.js';
import { Unknown, Wrong, areaName, letters, moved, place, quoted } from './formula.js';
import { plain as digits } from './numbers.js';
import { every } from './text.js';

const MOST = 20, LETTERS = 8000, LONG = 2000;                                   // rows and letters that the AI sees of a table; different names in a summary
const ORDER = R.Order.replace(/^CHART .*\n/m, '') + ' There is no command for a chart: if I want one, say with TEXT that charts have to be made in Excel.';
const flat = (s) => s.replace(/\s+/g, ' ').trim(), alike = (a, b) => flat(a).toLowerCase() === flat(b).toLowerCase();

/** The table around a cell as something to work on: from its headings on, without the title above them and the totals below. { top, left, bottom, right, heads, totals }, or { why }. */
export function rowed(sheet, r, c) {
  let box = around(sheet, r, c);
  for (const way of [[0, -1], [-1, 0]]) { const at = box[0] === box[2] && box[1] === box[3] && jump(sheet, r, c, ...way); if (at) box = around(sheet, ...at); }
  let [top, left, bottom, right] = box, totals = 0;
  const free = (y, x, z, w) => { for (let i = y; i <= z; i++) for (let k = x; k <= w; k++) if (!sheet.empty(i, k)) return false; return true; };
  while (left < right && free(top, left, bottom, left)) left++;
  while (right > left && free(top, right, bottom, right)) right--;
  while (bottom > top && free(bottom, left, bottom, right)) bottom--;
  const full = (y) => { let n = 0; for (let x = left; x <= right; x++) n += !sheet.empty(y, x); return n; }, rows = Math.min(7, bottom - top + 1), some = Array.from({ length: rows }, (_, i) => full(top + i)), most = Math.max(...some);
  const skip = some.findIndex((n) => 2 * n >= most);
  if (skip > 0 && skip < rows - 1) top += skip;
  for (; bottom > top + 1; bottom--) {
    let x = left;
    while (x < right && sheet.empty(bottom, x)) x++;
    if (!R.sum.test(sheet.seen(bottom, x).text)) break;
    totals++;
  }
  const heads = [];
  for (let x = left; x <= right; x++) heads.push(flat(sheet.seen(top, x).text));
  if (bottom === top || !heads.some(Boolean)) return { why: 'Pehle us table ke kisi khane me tap karein jis par kaam karna hai. Uski pehli row me heading honi chahiye.' };
  return { top, left, bottom, right, heads, totals };
}

const text = (sheet, r, c) => { const s = sheet.seen(r, c).text, v = sheet.value(r, c); return flat(typeof v === 'number' && (s === '' || /^#|E\+|^[\d,.]*$/.test(s)) ? digits(v) : s); };

/** The table for the AI: where it stands, and its first rows. */
export function sample(sheet, { top, left, bottom, right, totals }, most = MOST, letters_ = LETTERS) {
  let s = `The table stands in ${areaName([top, left, bottom, right])}. Row ${top} has the headings, the data is in rows ${top + 1} to ${bottom}${totals ? ', with totals below them that stay as they are' : ''}.\nrow`, n = 0;
  for (let c = left; c <= right; c++) s += ' | ' + letters(c);
  for (let r = top; r <= Math.min(bottom, top + most) && s.length < letters_; r++, n++) { s += '\n' + r; for (let c = left; c <= right; c++) { const t = sheet.formula(r, c) !== undefined && r > top ? sheet.typed(r, c) : text(sheet, r, c); s += ' | ' + (t.length > 80 ? t.slice(0, 79) + '…' : t); } }
  return s + (n <= bottom - top ? `\n(and so on: these are only the first ${n - 1} of ${bottom - top} rows)` : '');
}

/** What the AI is told. */
export const order = (sheet, t, wish) => `You work on a table in Excel for me. ${sample(sheet, t)}\n\nWhat I want: ${wish}\n\n${ORDER}`;

const read = (answer) => [...answer.replaceAll('\r', '').matchAll(every(R.line))].map(([, kind, more]) => {
  kind = kind.toUpperCase() === 'COLOR' ? 'COLOUR' : kind.toUpperCase();
  const parts = (kind === 'TEXT' ? [more] : more.replaceAll('\\', '').replace(/[| \t]+$/, '').split('|')).map((p) => p.trim().replace(/^`+|`+$/g, '').trim());
  return { kind, a: parts[0] ?? '', b: parts[1] ?? '', c: parts[2] ?? '' };
});

/** The parts of a condition: ">=100" is [">=", "100"]. */
const condition = (s) => { const m = /^\s*(>=|<=|<>|!=|=|>|<)?\s*(.*?)\s*$/s.exec(s); return [{ '!=': '<>', undefined: '=' }[m[1]] ?? m[1], m[2].replace(/^"|"$/g, '')]; };
/** Whether a cell is as a condition wants it. */
function fits(sheet, r, c, [sign, value]) {
  const v = sheet.value(r, c), n = value === '' ? NaN : +value.replaceAll(',', ''), equal = typeof v === 'number' && !Number.isNaN(n) ? v === n : alike(text(sheet, r, c), value) || /[*?]/.test(value) && new RegExp('^' + value.replace(/[\\^$.+()[\]{}|]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.') + '$', 'iu').test(text(sheet, r, c));
  if (sign === '=') return equal;
  if (sign === '<>') return !equal;
  const [x, y] = typeof v === 'number' && !Number.isNaN(n) ? [v, n] : typeof v === 'string' && Number.isNaN(n) && v !== '' ? [v.toLowerCase(), value.toLowerCase()] : [];
  return x !== undefined && (sign === '>' ? x > y : sign === '<' ? x < y : sign === '>=' ? x >= y : x <= y);
}

const work = {
  COLUMN(sheet, t, { a, b, c }) {
    let f = b.startsWith('=') ? b : '=' + b;
    const { top, bottom, right } = t, x = right + 1;
    if (!a || f.length < 2) return 'formula adhoora hai';
    if (R.outside.test(f)) return 'formula is file se bahar jata hai, isliye nahi likha jayega';
    if (at(t, a)) return `'${a}' naam ka column pehle se hai`;
    for (let r = top; r <= bottom; r++) if (!sheet.empty(r, x) || sheet.merge(r, x)) return 'table ke daayein wala column khali nahi hai';
    let no;
    const names = f.replace(every(R.quoted), '""').replace(every(R.other), (_, one, two, cells) => { const name = (one ?? '').replaceAll("''", "'") + (two ?? ''), s = sheet.book.sheet(name); if (!s) no ??= name; return s === sheet ? cells : ''; });
    if (no !== undefined) return `'${no}' naam ki sheet nahi mili`;
    if (new RegExp(`(?<![A-Za-z$])\\$?${letters(x)}\\$?\\d`, 'i').test(names)) return 'formula apne hi column ko dekhta hai';
    const { styles } = sheet.book, body = sheet.format(top + 1, right), head = sheet.format(top, right), lines = (s) => styles.look(s).lines.every(Boolean);
    sheet.put(top, x, { v: a, s: head });
    if (!styles.look(head).font.bold) sheet.put(top, x, { s: styles.like(head, { bold: true }) });
    for (let r = top + 1; r <= bottom; r++) sheet.put(r, x, { v: null, s: lines(body) ? styles.like(0, { lines: true }) : 0 });
    let says;
    try { says = type(sheet, top + 1, x, f); } catch (e) { if (!(e instanceof Wrong || e instanceof Unknown)) throw e; return `yeh formula nahi mana gaya: ${f}`; }
    const first = sheet.cell(top + 1, x);
    if (first.f === undefined || says) return `yeh formula yahan nahi chalta: ${f}`;
    for (let r = top + 2; r <= bottom; r++) sheet.put(r, x, { v: null, f: moved(first.f, r - top - 1, 0), s: first.s, odd: first.odd?.replace(/ ref="[^"]*"/, ` ref="${place(r, x)}"`) });
    t.right = x; t.heads.push(a);
    return { says: `Naya column '${a}': ${f}${c && ` (${c})`}`, box: [top, x, bottom, x] };
  },

  SORT(sheet, t, { a, b }) {
    const { top, left, bottom, right } = t, x = at(t, a), down = /^(down|desc|z)/i.test(b), all = [top + 1, left, bottom, right];
    if (!x) return no(a);
    for (let r = top + 1; r <= bottom; r++) for (let c = left; c <= right; c++) if (sheet.merge(r, c)) return 'table me jude hue (merged) khane hain, isliye kram nahi badla'; else if (sheet.cell(r, c)?.odd) return 'table me khaas formula hain, isliye kram yahan nahi badla';
    for (let r = top + 1; r <= bottom; r++) if (sheet.hidden(r)) return 'kuch row chhupi hui hain. Pehle unhe dikhayein';
    const c = left + x - 1, rank = (v) => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3, order_ = new Intl.Collator('en-IN', { sensitivity: 'base' });
    const rows = [];
    for (let r = top + 1; r <= bottom; r++) { const v = sheet.value(r, c); rows.push({ r, v: v === '' ? null : v, cells: Array.from({ length: right - left + 1 }, (_, i) => { const z = sheet.cell(r, left + i); return { v: z?.v ?? null, f: z?.f, s: sheet.format(r, left + i) }; }) }); }
    rows.sort((p, q) => { if (p.v === null || q.v === null) return (p.v === null) - (q.v === null); const way = down ? -1 : 1; return way * (rank(p.v) - rank(q.v) || (typeof p.v === 'number' ? p.v - q.v : typeof p.v === 'string' ? order_.compare(p.v, q.v) : 0)) || p.r - q.r; });
    rows.forEach((row, i) => row.cells.forEach(({ v, f, s }, k) => sheet.put(top + 1 + i, left + k, f === undefined ? { v, s } : { v: null, f: moved(f, top + 1 + i - row.r, 0), s })));
    return { says: `Kram: '${a}' ${down ? 'bade se chhota' : 'chhote se bada'}`, box: all };
  },

  FILTER(sheet, t, { a, b }) {
    const x = at(t, a);
    if (!x) return no(a);
    if (!b) return 'shart nahi likhi hai';
    const want = condition(b), out = [];
    for (let r = t.top + 1; r <= t.bottom; r++) if (!sheet.hidden(r) && !fits(sheet, r, t.left + x - 1, want)) out.push(r);
    const left = t.bottom - t.top - out.length;
    if (!left) return `'${a}' ${b} wali koi row nahi mili`;
    for (const r of out) sheet.lay(r, { hidden: true });
    return { says: `Filter: '${a}' ${b}. ${out.length} row chhup gayi`, box: [t.top, t.left, t.bottom, t.right] };
  },

  COLOUR(sheet, t, { a, b }) {
    const x = at(t, a);
    if (!x) return no(a);
    if (!b) return 'shart nahi likhi hai';
    const c = t.left + x - 1, want = condition(b);
    let n = 0;
    for (let r = t.top + 1; r <= t.bottom; r++) if (!sheet.empty(r, c) && fits(sheet, r, c, want)) { dress(sheet, [r, c, r, c], { back: 'FFE69C' }); n++; }
    return n ? { says: `Rang: '${a}' ${b}, ${n} khane`, box: [t.top + 1, c, t.bottom, c] } : `'${a}' ${b} wala koi khana nahi mila`;
  },

  /** A new sheet with one row for each different value of a column. All in it are formulas, so it goes on being right when the table changes. */
  SUMMARY(sheet, t, { a, b, c }) {
    const counts = /^count/i.test(b), average = /^(av|mean)/i.test(b), by = at(t, a), of = counts ? 0 : at(t, c), { book } = sheet, { styles } = book;
    if (!by) return no(a);
    if (!counts && !of) return no(c);
    const col = (x) => letters(t.left + x - 1), own = quoted(sheet.name) + '!', cells = (x) => `${own}$${col(x)}$${t.top + 1}:$${col(x)}$${t.bottom}`, seen = new Set(), rows = [];
    let empty = false;
    for (let r = t.top + 1; r <= t.bottom; r++) { const v = sheet.value(r, t.left + by - 1), k = v === null ? '' : String(v?.error ?? v).toLowerCase(); if (k === '') empty = true; else if (!seen.has(k)) { seen.add(k); rows.push([r, v]); } }
    if (!rows.length || rows.length > LONG) return `'${a}' me ${rows.length} alag naam hain, inka hisaab nahi ban sakta`;
    let name = 'Hisaab', n = 1;
    while (book.sheets.some((s) => s.name.toLowerCase() === name.toLowerCase())) name = 'Hisaab ' + ++n;
    const to = book.add(name), bold = styles.like(0, { bold: true }), look = (x) => { const { code } = styles.look(sheet.format(t.top + 1, t.left + x - 1)); return code === '@' ? 0 : styles.like(0, { code }); }, named = look(by), figure = of ? look(of) : 0;
    to.put(1, 1, { v: a, s: bold }); to.put(1, 2, { v: counts ? 'Ginti' : (average ? 'Ausat ' : 'Jod ') + c, s: bold });
    const what = counts ? '' : ',' + cells(of), many = (one, key) => `SUMPRODUCT(--(${cells(by)}=${key})${what})` + (average ? `/SUMPRODUCT((${cells(by)}=${key})*ISNUMBER(${cells(of)}))` : '');
    rows.forEach(([r, v], i) => {
      to.put(i + 2, 1, { v: null, f: `${own}$${col(by)}$${r}`, s: named });
      to.put(i + 2, 2, { v: null, f: typeof v === 'string' && R.odd.test(v) ? many(v, 'A' + (i + 2)) : `${counts ? 'COUNTIF' : average ? 'AVERAGEIF' : 'SUMIF'}(${cells(by)},A${i + 2}${what})`, s: figure });
    });
    let last = rows.length + 1;
    if (empty) { last++; to.put(last, 1, { v: '(khali)' }); to.put(last, 2, { v: null, f: many('', '""'), s: figure }); }
    if (!average) { last++; to.put(last, 1, { v: 'Kul', s: bold }); to.put(last, 2, { v: null, f: `SUM(B2:B${last - 1})`, s: styles.like(figure, { bold: true }) }); }
    return { says: `Nayi sheet '${name}': har '${a}' ${counts ? 'ki ginti' : (average ? 'ka ausat ' : 'ka jod ') + c}`, sheet: to, box: [1, 1, last, 2] };
  },
};
/** The column with this heading, from 1 on; 0 when there is none. */
const at = ({ heads }, name) => 1 + heads.findIndex((x) => alike(x, name) && x !== ''), no = (name) => `'${name}' naam ka column nahi mila`;

/** Does what the AI has said, inside of one step. Returns { done: lines for the user, not: why others were not done, box, sheet: what is to be seen then, text: what the AI has to say }. */
export function act(sheet, r, c, answer) {
  const out = { done: [], not: [], text: [] };
  for (const a of read(answer)) {
    if (a.kind === 'TEXT') { if (a.a) out.text.push(a.a); continue; }
    if (a.kind === 'CHART') { out.not.push('Chart yahan nahi banta. File Excel me kholkar banayein'); continue; }
    const t = rowed(sheet, r, c), why = t.why ?? (a.kind === 'SUMMARY' ? undefined : barred(sheet, [t.top, t.left, t.bottom, t.right + (a.kind === 'COLUMN')]));
    const got = why ?? work[a.kind](sheet, t, a);
    if (typeof got === 'string') { out.not.push(got); if (a.kind === 'COLUMN' && !why && sheet.typed(t.top, t.right + 1) === a.a && !at(t, a.a)) for (let y = t.top; y <= t.bottom; y++) sheet.put(y, t.right + 1, { v: null, s: 0 }); continue; }
    out.done.push(got.says); out.box = got.box; out.sheet = got.sheet;
  }
  return out;
}
