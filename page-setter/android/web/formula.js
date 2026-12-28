// The formulas of a sheet. A file has their last values in it; after a change those that depend on it are worked out here, as Excel would.
// Excel itself works all of them out again when it opens the file. One that is not known here keeps its last value till then.
import { day, isDate, plain, round, serial, show, typed } from './numbers.js';

const HIGH = 1048576, WIDE = 16384, LARGE = 500000, FEW = 30;                 // more cells than LARGE are not taken one by one; so few are looked through quicker than learnt
const TOKEN = /\s+|("(?:[^"]|"")*")|(#(?:N\/A|DIV\/0!|REF!|VALUE!|NAME\?|NUM!|NULL!|SPILL!|CALC!))|((?:'(?:[^']|'')+'|[\p{L}\p{M}\p{N}_.]+)!)?(?:(\$?[A-Z]{1,3}\$?\d{1,7})(?::(\$?[A-Z]{1,3}\$?\d{1,7}))?|(\$?[A-Z]{1,3}:\$?[A-Z]{1,3})|(\$?\d{1,7}:\$?\d{1,7}))(?![\p{L}\p{N}_.(!\[])|(\d+\.?\d*(?:E[+-]?\d+)?|\.\d+(?:E[+-]?\d+)?)|([\p{L}_\\][\p{L}\p{M}\p{N}_.\\?]*)|(<>|<=|>=|[-+*\/^&=<>%(),{};:\[])|([\s\S])/giuy;

/** What only Excel can work out, and what is no formula at all. */
export class Unknown extends Error {}
export class Wrong extends Error {}
export const failure = (error) => ({ error });
const fail = (error) => { throw failure(error); };
const isError = (v) => v !== null && typeof v === 'object' && v.error !== undefined;
/** What this gives, with an error as a value. */
const caught = (work) => { try { return work(); } catch (e) { if (isError(e)) return e; throw e; } };

// ---------- places ----------
/** 28 -> "AB" */
export const letters = (n) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
export const place = (r, c) => letters(c) + r;
const column = (s) => { let n = 0; for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) & 31); return n; };
/** "$B5" -> { row: 5, col: 2, fixedRow: false, fixedCol: true }; the row or the column can be missing. */
function corner(s) { const m = /^(\$?)([A-Z]*)(\$?)(\d*)$/i.exec(s); return { col: m[2] ? column(m[2]) : 0, row: +m[4], fixedCol: m[1] === '$' && m[2] !== '', fixedRow: m[3] === '$' || m[2] === '' && m[1] === '$' }; }
/** "A1:B5" -> [1, 1, 5, 2]; "A:B" has all rows. */
export function area(s) {
  const [a, b = a] = s.split(':').map(corner);
  return [Math.min(a.row || 1, b.row || 1), Math.min(a.col || 1, b.col || 1), Math.max(a.row, b.row) || HIGH, Math.max(a.col, b.col) || WIDE];
}
export const areaName = ([r, c, z, x]) => r === z && c === x ? place(r, c) : `${place(r, c)}:${place(z, x)}`;
const bare = (s) => s.startsWith("'") ? s.slice(1, -2).replaceAll("''", "'") : s.slice(0, -1);
export const quoted = (name) => /^[\p{L}_][\p{L}\p{M}\p{N}_]*$/u.test(name) && !/^[A-Z]{1,3}\d+$/i.test(name) ? name : `'${name.replaceAll("'", "''")}'`;

/** The same formula with other references: change([row, column, row, column], the name of the sheet or undefined, corners) gives the new area, with a fifth when the sheet has another name, too; or undefined when there is none any more. */
export function altered(text, change) {
  let out = '';
  TOKEN.lastIndex = 0;
  for (let m; TOKEN.lastIndex < text.length && (m = TOKEN.exec(text));) {
    const ref = m[4] ?? m[6] ?? m[7];
    if (ref === undefined) { out += m[0]; if (m[11] === '[') { const z = brackets(text, TOKEN.lastIndex - 1); out += text.slice(TOKEN.lastIndex, z); TOKEN.lastIndex = z; } continue; }
    const whole = m[5] ? m[4] + ':' + m[5] : ref, ends = whole.split(':').map(corner), was = [ends[0].row, ends[0].col, ends.at(-1).row, ends.at(-1).col], now = change(was, m[3] && bare(m[3]), ends);
    if (!now) { out += '#REF!'; continue; }
    const write = (e, r, c) => (e.col ? (e.fixedCol ? '$' : '') + letters(c) : '') + (e.row ? (e.fixedRow ? '$' : '') + r : '');
    out += (now[4] !== undefined ? quoted(now[4]) + '!' : m[3] ?? '') + write(ends[0], now[0], now[1]) + (ends[1] ? ':' + write(ends[1], now[2], now[3]) : '');
  }
  return out;
}

/** A formula as it is in a cell so many rows and columns further on. */
export const moved = (text, down, right) => altered(text, (a, _, ends) => {
  const [r, c, z, x] = [0, 1].flatMap((i) => { const e = ends[i] ?? ends[0]; return [e.row && !e.fixedRow ? e.row + down : e.row, e.col && !e.fixedCol ? e.col + right : e.col]; }), good = (n, was, most) => !was || n >= 1 && n <= most;
  return good(r, a[0], HIGH) && good(z, a[2], HIGH) && good(c, a[1], WIDE) && good(x, a[3], WIDE) ? [r, c, z, x] : undefined;
});

const PLACES = /"(?:[^"]|"")*"|'(?:[^']|'')*'|[\p{L}_\\][\p{L}\p{M}\p{N}_.\\]*(?=[(!\[])|(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![\p{L}\p{N}_.])|(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})(?![\p{L}\p{N}_.])|(\$?)(\d{1,7}):(\$?)(\d{1,7})(?![\p{L}\p{N}_.])|[\p{L}\p{N}_.\\]+/giu;
/** The same text for all formulas that do the same in their own row and column, like =A5*2 in B5 and =A6*2 in B6. */
export function relative(text, row, col) {
  const c = (fixed, s) => fixed ? column(s) : `<${column(s) - col}>`, r = (fixed, s) => fixed ? s : `<${s - row}>`;
  return text.replace(PLACES, (all, a, b, d, e, f, g, h, i, j, k, l, m) => b !== undefined ? `${c(a, b)}|${r(d, e)}` : g !== undefined ? `${c(f, g)}|:${c(h, i)}|` : k !== undefined ? `|${r(j, k)}:|${r(l, m)}` : all);
}
/** Where a reference is in a cell so many rows and columns further on. ends: its corners; go: 1 for what goes with the cell. */
export function spot({ ends, go }, down, right) {
  const r = ends[0] + go[0] * down, c = ends[1] + go[1] * right, z = ends[2] + go[2] * down, x = ends[3] + go[3] * right;
  return [Math.min(r, z), Math.min(c, x), Math.max(r, z), Math.max(c, x)];
}

/** The same formula with other columns of tables: change(the table's name or "", what follows in brackets) gives the new text for both, or undefined when there is no such column any more. */
export function columned(text, change) {
  if (!text.includes('[')) return text;
  let out = '';
  TOKEN.lastIndex = 0;
  for (let m; TOKEN.lastIndex < text.length && (m = TOKEN.exec(text));) {
    const i = TOKEN.lastIndex, named = m[9] !== undefined && text[i] === '[';
    if (!named && m[11] !== '[') { out += m[0]; continue; }
    const from = named ? i : i - 1, z = brackets(text, from);
    out += change(named ? m[9] : '', text.slice(from, z)) ?? '#REF!'; TOKEN.lastIndex = z;
  }
  return out;
}

function brackets(text, i) { let deep = 0; for (; i < text.length; i++) if (text[i] === "'") i++; else if (text[i] === '[') deep++; else if (text[i] === ']' && --deep === 0) return i + 1; throw new Unknown('['); }

// ---------- values ----------
/** The cells between two corners of a sheet. */
class Area {
  constructor(sheet, [top, left, bottom, right]) { Object.assign(this, { sheet, top, left, bottom, right }); }
  get high() { return this.bottom - this.top + 1; }
  get wide() { return this.right - this.left + 1; }
  at(r, c) { return this.sheet.value(this.top + r, this.left + c); }
  /** All that are not empty. */
  each(work) { this.sheet.each(this.top, this.left, this.bottom, this.right, work); }
  /** As rows of values. Below the last row of the whole book only one more, which stands for all the empty ones: `more` says how many there are besides it. */
  get rows() {
    const high = Math.min(this.high, Math.max(0, ...this.sheet.book.sheets.map((s) => s.last)) + 1), { wide } = this;
    if (high * wide > LARGE) throw new Unknown('area');
    return Object.assign(Array.from({ length: high }, (_, r) => Array.from({ length: wide }, (_, c) => this.at(r, c))), { more: this.high - high });
  }
}

export function num(v) {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined) return 0;
  if (typeof v === 'boolean') return +v;
  if (typeof v === 'string') { const m = /^\s*([-+]?(?:\d+|\d{1,3}(?:,\d{2,3})*)(?:\.\d*)?(?:e[-+]?\d+)?|[-+]?\.\d+)\s*(%?)\s*$/i.exec(v); if (m) return +m[1].replace(/,/g, '') / (m[2] ? 100 : 1); const [t] = typed(v); if (typeof t === 'number') return t; fail('#VALUE!'); }
  throw v;
}
export const str = (v) => typeof v === 'string' ? v : v === null || v === undefined ? '' : typeof v === 'number' ? plain(v) || '0' : typeof v === 'boolean' ? v ? 'TRUE' : 'FALSE' : fail(v.error);
const bool = (v) => typeof v === 'boolean' ? v : typeof v === 'string' ? /^true$/i.test(v) || !/^false$/i.test(v) && fail('#VALUE!') : num(v) !== 0;

/** Below 0 when a comes before b: numbers, then texts, then TRUE and FALSE. */
function order(a, b) {
  if (isError(a)) throw a; if (isError(b)) throw b;
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  const rank = (v) => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2, d = rank(a) - rank(b);
  if (d) return d;
  if (typeof a === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); }
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A sum or difference that is only the error of the computer's arithmetic is 0. */
const near = (v, a) => v !== 0 && Math.abs(v) < Math.abs(a) * 1e-15 ? 0 : v;
const DO = {
  '+': (a, b) => near(num(a) + num(b), num(a)), '-': (a, b) => near(num(a) - num(b), num(a)), '*': (a, b) => num(a) * num(b), '/': (a, b) => num(b) === 0 ? fail('#DIV/0!') : num(a) / num(b), '^': (a, b) => finite(num(a) ** num(b)), '&': (a, b) => str(a) + str(b),
  '=': (a, b) => order(a, b) === 0, '<>': (a, b) => order(a, b) !== 0, '<': (a, b) => order(a, b) < 0, '>': (a, b) => order(a, b) > 0, '<=': (a, b) => order(a, b) <= 0, '>=': (a, b) => order(a, b) >= 0,
};
const finite = (v) => Number.isFinite(v) ? v : fail('#NUM!');

/** One value: of an area the cell in the row or column of the formula. */
function one(v, x) {
  if (v instanceof Area) {
    if (v.top === v.bottom && v.left === v.right) v = v.at(0, 0);
    else if (v.left === v.right && x.row >= v.top && x.row <= v.bottom) v = v.at(x.row - v.top, 0);
    else if (v.top === v.bottom && x.col >= v.left && x.col <= v.right) v = v.at(0, x.col - v.left);
    else fail('#VALUE!');
  } else if (Array.isArray(v)) v = v[0]?.[0] ?? null;
  if (isError(v)) throw v;
  return v;
}

/** Whether all of these values are taken, one after the other: always those of a list, those of an area only in a formula for many. */
function lots(x, v) {
  if (Array.isArray(v)) return v.length > 1 || v[0].length > 1;
  if (!x.many || !(v instanceof Area) || v.top === v.bottom && v.left === v.right) return false;
  if (x.many !== 'inside') x.needed = true;
  return true;
}
const MISSING = failure('#N/A');
/** Does something with single values, and where there are lots with all of them, one beside the other. errors: work looks at errors itself. */
function spread(x, values, work, errors = false) {
  const rows = values.map((v) => v !== undefined && lots(x, v) ? v.rows ?? v : undefined), many = rows.some(Boolean), own = values.map((v, i) => v === undefined || rows[i] ? undefined : errors || many ? caught(() => one(v, x)) : one(v, x));
  if (!many) return work(...own);
  const high = Math.max(...rows.map((v) => v?.length ?? 1)), wide = Math.max(...rows.map((v) => v?.[0].length ?? 1));
  const at = (v, r, c) => { const row = v[v.length === 1 ? 0 : r], y = (row === undefined ? undefined : row[row.length === 1 ? 0 : c]) ?? (row === undefined || row.length > 1 && c >= row.length ? MISSING : null); if (!errors && isError(y)) throw y; return y; };
  const cell = (r, c) => { const y = work(...own.map((v, i) => { if (rows[i]) return at(rows[i], r, c); if (!errors && isError(v)) throw v; return v; })); return y instanceof Area || Array.isArray(y) ? one(y, x) : y; };
  return Object.assign(Array.from({ length: high }, (_, r) => Array.from({ length: wide }, (_, c) => caught(() => cell(r, c)))), { more: Math.max(...rows.map((v) => v?.more ?? 0)) });
}
/** Works with single values of some arguments, in a formula for many with all of them. */
const each = (x, args, work) => spread(x, args.map((a) => a?.(x)), work);

/** Goes through all values of some arguments: work(value, whether it stands in a cell, how often it is there). */
function through(x, args, work) {
  for (const a of args) {
    const v = a(x);
    if (v instanceof Area) v.each((y) => work(y, true, 1)); else if (!Array.isArray(v)) work(v, false, 1); else { for (const row of v) for (const y of row) work(y, true, 1); if (v.more) for (const y of v.at(-1)) if (y !== null) work(y, true, v.more); }
  }
}
/** The numbers in some arguments: texts in cells do not count. spare: which of them need not be there again and again. */
function numbers(x, args, spare) { const all = []; through(x, args, (v, cell, times) => { if (isError(v)) throw v; if (typeof v !== 'number' && cell) return; if (times === 1) all.push(num(v)); else if (!spare?.(v)) throw new Unknown('area'); }); return all; }
const none = (v) => v === 0, any = () => true;
const sum = (all) => { let n = 0; for (const v of all) n += v; return n; };
const mean = (all) => all.length ? sum(all) / all.length : fail('#DIV/0!');
const spreadOf = (all, less) => { if (all.length <= less) fail('#DIV/0!'); const m = mean(all); return sum(all.map((v) => (v - m) ** 2)) / (all.length - less); };
const sorted = (all) => all.sort((a, b) => a - b), least = (all) => all.length ? all.reduce((m, v) => Math.min(m, v)) : 0, most = (all) => all.length ? all.reduce((m, v) => Math.max(m, v)) : 0;

/** A test like ">5", "<>Ram" or "Ra*". */
function test(v) {
  if (v === null) v = 0;
  if (typeof v !== 'string') return (y) => typeof y === typeof v ? order(y, v) === 0 : typeof v === 'number' && typeof y === 'string' && y.trim() !== '' && Number(y.replace(/,/g, '')) === v;
  const [, sign, text] = /^(<>|<=|>=|=|<|>)?([\s\S]*)$/.exec(v), [value] = typed(text), n = typeof value === 'number' ? value : typeof value === 'boolean' ? value : text.trim() !== '' && Number.isFinite(+text) ? +text : undefined;
  if (sign && !/^(=|<>)$/.test(sign)) return (y) => y !== null && !isError(y) && typeof y === typeof (n ?? text) && DO[sign](y, n ?? text);
  const like = /[*?]/.test(text) ? new RegExp('^' + pattern(text) + '$', 'isu') : undefined, low = text.replace(/~([*?~])/g, '$1').toLowerCase();
  const same = (y) => y === null ? sign === '=' && text === '' || sign === undefined && text === '' : isError(y) ? y.error === text : like ? typeof y === 'string' && like.test(y) : n !== undefined ? typeof y === typeof n ? y === n : typeof y === 'string' && y.trim() !== '' && +y.replace(/,/g, '') === n : typeof y === 'string' && y.toLowerCase() === low;
  return sign === '<>' ? text === '' ? (y) => y !== null && y !== '' : (y) => !same(y) : same;
}
const pattern = (text) => text.replace(/~([*?~])|([*?])|([\\^$.|+()[\]{}])/g, (_, kept, wild, special) => kept ? kept === '~' ? kept : '\\' + kept : wild ? wild === '*' ? '[\\s\\S]*' : '[\\s\\S]' : '\\' + special);

const asArea = (v) => v instanceof Area ? v : fail('#VALUE!');
/** Where the values of a column stand, from a cell down: `all` by the value, with small letters, `texts` by the number that a text is. Many formulas look into the same column: it is read once, and only as far as somebody has asked, for what is below can still change. Undefined when somebody asks for the first time: that is quicker done by looking. */
function standing(x, { sheet, top, left, bottom }) {
  const name = `${sheet.name}\n${top} ${left}`, known = x.lists.get(name) ?? { asked: 0, from: top, all: new Map(), texts: new Map() }, put = (map, k, r) => { const own = map.get(k); if (own) own.push(r); else map.set(k, [r]); };
  x.lists.set(name, known);
  if (known.asked++ === 0) return;
  if (known.from <= bottom) { sheet.each(known.from, left, bottom, left, (v, r) => { const text = typeof v === 'string'; put(known.all, text ? v.toLowerCase() : v, r); if (text && v.trim() !== '' && Number.isFinite(numeral(v))) put(known.texts, numeral(v), r); }); known.from = bottom + 1; }
  return known;
}
const numeral = (t) => +t.replace(/,/g, '');
/** The rows of a column that are what a plain test asks for, or undefined when all of them have to be looked at. */
function rowsOf(x, a, v) {
  if (a.left !== a.right || a.high < FEW) return;
  const text = typeof v === 'string' ? v.replace(/^=/, '') : undefined;
  if (text !== undefined && (text.trim() === '' || /^[<>=#]|[*?~]/.test(text)) || v !== null && typeof v === 'object') return;
  const [k] = text === undefined ? [v ?? 0] : typed(text), n = typeof k === 'string' && Number.isFinite(+k) ? +k : k, known = standing(x, a);
  if (!known) return;
  const some = [known.all.get(typeof n === 'string' ? text.toLowerCase() : n), typeof n === 'number' ? known.texts.get(n) : undefined].filter(Boolean), all = some.length > 1 ? some.flat().sort((p, q) => p - q) : some[0] ?? [];
  return all.length && all.at(-1) > a.bottom ? all.filter((r) => r <= a.bottom) : all;
}
/** The values of an area at the places where all tests are true: SUMIFS and its kind. pairs: an area, and what it is to be. */
function where(x, of, pairs) {
  const all = [], tests = pairs.map(([a, v]) => [a, test(v)]), [first] = pairs[0], areas = pairs.map(([a]) => a);
  if ([...areas, of ?? first].some((a) => a.high !== first.high || a.wide !== first.wide)) fail('#VALUE!');
  const z = Math.min(first.high, Math.max(...[...areas, of ?? first].map((a) => a.sheet.last - a.top + 1))), wide = Math.min(first.wide, Math.max(...areas.map((a) => a.sheet.wide - a.left + 1), 1));
  const look = (r, c) => { if (tests.every(([a, good]) => good(a.at(r, c)))) all.push(of ? of.at(r, c) : null); };
  const some = pairs.map(([a, v]) => rowsOf(x, a, v)?.map((r) => r - a.top)).filter(Boolean).sort((a, b) => a.length - b.length)[0];
  if (some) for (const r of some) look(r, 0); else for (let r = 0; r < z; r++) for (let c = 0; c < wide; c++) look(r, c);
  all.more = tests.every(([, good]) => good(null)) ? first.high * first.wide - z * wide : 0;                 // the empty ones below and beside
  return all;
}
/** SUMIFS and its kind: areas and tests by turns, and what is done with the values that are found. */
function tested(x, of, args, work) {
  const areas = args.filter((_, i) => i % 2 === 0).map((a) => asArea(a(x)));
  return each(x, args.filter((_, i) => i % 2), (...v) => work(where(x, of, areas.map((a, i) => [a, v[i]]))));
}
/** The area for the sum of SUMIF: as large as the one with the tests. */
const beside = (x, [a, , of]) => { const v = asArea(a(x)), to = of ? asArea(of(x)) : v; return new Area(to.sheet, [to.top, to.left, to.top + v.high - 1, to.left + v.wide - 1]); };
const only = (all) => all.filter((v) => { if (isError(v)) throw v; return typeof v === 'number'; });

/** Where a value stands in a row or column of values, from 0; -1 when it does not. kind: 0 the same, 1 the last one that is not larger, in a sorted list; -1 the last one that is not smaller. */
function find(x, key, v, kind) {
  if (isError(key)) throw key;
  const upright = v instanceof Area ? v.wide === 1 : v.length > 1 || v[0].length === 1, length = v instanceof Area ? upright ? Math.min(v.high, v.sheet.last - v.top + 1) : Math.min(v.wide, v.sheet.wide - v.left + 1) : upright ? v.length : v[0].length;
  const at = v instanceof Area ? upright ? (i) => v.at(i, 0) : (i) => v.at(0, i) : upright ? (i) => v[i][0] : (i) => v[0][i];
  if (key === null) key = 0;
  if (kind === 0) {
    if (typeof key === 'string' && /[*?~]/.test(key)) { const good = new RegExp('^' + pattern(key) + '$', 'isu'); for (let i = 0; i < length; i++) { const y = at(i); if (typeof y === 'string' && good.test(y)) return i; } return -1; }
    const low = typeof key === 'string' ? key.toLowerCase() : key;
    const known = v instanceof Area && upright && length >= FEW ? standing(x, { sheet: v.sheet, top: v.top, left: v.left, bottom: v.top + length - 1 }) : undefined;
    if (known) { const i = (known.all.get(low)?.[0] ?? Infinity) - v.top; return i < length ? i : -1; }
    for (let i = 0; i < length; i++) { const y = at(i); if ((typeof y === 'string' ? y.toLowerCase() : y) === low) return i; }
    return -1;
  }
  let best = -1;
  for (let i = 0; i < length; i++) { const y = at(i); if (y === null || isError(y) || typeof y !== typeof key) continue; const d = order(y, key) * kind; if (d > 0) break; best = i; }
  return best;
}

const looked = (i) => i < 0 ? fail('#N/A') : i;
/** A cell of an area or list; row or column 0 stands for all of them. */
function pick(v, r, c) {
  const a = v instanceof Area, high = a ? v.high : v.length + (v.more ?? 0), wide = a ? v.wide : v[0].length;
  if (r < 0 || c < 0 || r > high || c > wide) fail('#REF!');
  if (a) return r && c ? new Area(v.sheet, [v.top + r - 1, v.left + c - 1, v.top + r - 1, v.left + c - 1]) : new Area(v.sheet, [r ? v.top + r - 1 : v.top, c ? v.left + c - 1 : v.left, r ? v.top + r - 1 : v.bottom, c ? v.left + c - 1 : v.right]);
  r = Math.min(r, v.length);
  return r && c ? v[r - 1][c - 1] : r ? [v[r - 1]] : c ? v.map((row) => [row[c - 1]]) : v;
}

// ---------- days ----------
const now = (x) => { const t = new Date(); return serial(t.getFullYear(), t.getMonth() + 1, t.getDate(), x.old) + (t.getHours() * 3600 + t.getMinutes() * 60 + t.getSeconds()) / 86400; };
/** A day that Excel knows: from 1900 to 9999. */
const dated = (v) => { const n = Math.floor(num(v)); return n < 0 || n > 2958465 ? fail('#NUM!') : n; };
const month = (n, by, old) => { const { y, m, d } = day(dated(n), old), last = new Date(Date.UTC(y, m - 1 + by + 1, 0)).getUTCDate(); return [y, m + by, Math.min(d, last), last]; };
const clock = (v) => { const s = Math.round((v - Math.floor(v)) * 86400); return [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60]; };
function between(from, to, unit) {
  if (from > to) fail('#NUM!');
  const a = day(dated(from)), b = day(dated(to)), months = (b.y - a.y) * 12 + b.m - a.m - (b.d < a.d ? 1 : 0);
  switch (unit.toUpperCase()) {
    case 'Y': return Math.floor(months / 12);
    case 'M': return months;
    case 'D': return Math.floor(to) - Math.floor(from);
    case 'YM': return months % 12;
    case 'MD': return b.d >= a.d ? b.d - a.d : b.d + new Date(Date.UTC(b.y, b.m - 1, 0)).getUTCDate() - a.d;
    case 'YD': { const n = serial(b.m < a.m || b.m === a.m && b.d < a.d ? b.y - 1 : b.y, a.m, a.d); return Math.floor(to) - n; }
    default: return fail('#NUM!');
  }
}
/** Saturdays and Sundays. */
const free = (n, old) => (n + (old ? 1462 : 0)) % 7 < 2;
/** How many days of work there are from one day to another. off: the days that are free besides. */
const workdays = (from, to, off, old) => { const more = (to - from + 1) % 7; let n = (to - from + 1 - more) / 7 * 5; for (let d = to; d > to - more; d--) if (!free(d, old)) n++; for (const d of off) if (d >= from && d <= to && !free(d, old)) n--; return n; };
/** The day a week begins with, 0 for Sunday, as WEEKDAY and WEEKNUM are told it. */
const begins = (v) => { const k = Math.trunc(num(v)); return k === 1 ? 0 : k === 2 ? 1 : k > 10 && k < 18 ? (k - 10) % 7 : fail('#NUM!'); };
/** The number of a week that begins on Monday; the first one of a year has its first Thursday. */
const week = (n) => { const { w } = day(n), thursday = n - (w + 6) % 7 + 3; return Math.floor((thursday - serial(day(thursday).y, 1, 1)) / 7) + 1; };

/** A number with fewer places, all rounded away from 0 or towards it. It has 15 digits, there is nothing to round beyond them. */
const cutTo = (v, places, way) => { const n = num(v), d = Math.trunc(num(places)), by = 10 ** d; return !n || d >= 15 - Math.floor(Math.log10(Math.abs(n))) ? n : Math.sign(n) * +(way(+(Math.abs(n) * by).toPrecision(15)) / by).toPrecision(15) || 0; };
const steps = (n, s, way) => s === 0 ? 0 : +(way(+(n / s).toPrecision(15)) * s).toPrecision(15);
const same = (n, s, way) => num(n) > 0 && num(s) < 0 ? fail('#NUM!') : steps(num(n), num(s), way);
/** The letters of Windows that have a number of their own in CHAR and CODE. */
const ANSI = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 256 }, (_, i) => i));

/** Where something stands in a text, from a letter on. */
const found = (t, from, look) => { const s = str(t), a = Math.trunc(num(from)) - 1, i = a < 0 || a > s.length ? -1 : look(s.slice(a)); return i < 0 ? fail('#VALUE!') : a + i + 1; };

// ---------- functions of single values ----------
const ONE = {
  ABS: (n) => Math.abs(num(n)), SIGN: (n) => Math.sign(num(n)), INT: (n) => Math.floor(num(n)), SQRT: (n) => num(n) < 0 ? fail('#NUM!') : Math.sqrt(num(n)), EXP: (n) => finite(Math.exp(num(n))), LN: (n) => num(n) <= 0 ? fail('#NUM!') : Math.log(num(n)), LOG10: (n) => num(n) <= 0 ? fail('#NUM!') : Math.log10(num(n)),
  LOG: (n, b = 10) => num(n) <= 0 || num(b) <= 0 ? fail('#NUM!') : +(Math.log(num(n)) / Math.log(num(b))).toPrecision(15), POWER: (a, b) => DO['^'](a, b), PI: () => Math.PI, SIN: (n) => Math.sin(num(n)), COS: (n) => Math.cos(num(n)), TAN: (n) => Math.tan(num(n)), RADIANS: (n) => num(n) * Math.PI / 180, DEGREES: (n) => num(n) * 180 / Math.PI,
  MOD: (n, d) => { const a = num(n), b = num(d); return b === 0 ? fail('#DIV/0!') : +(a - b * Math.floor(a / b)).toPrecision(15); }, QUOTIENT: (a, b) => num(b) === 0 ? fail('#DIV/0!') : Math.trunc(num(a) / num(b)),
  ROUND: (n, d) => round(num(n), Math.trunc(num(d))), ROUNDUP: (n, d) => cutTo(n, d, Math.ceil), ROUNDDOWN: (n, d) => cutTo(n, d, Math.floor), TRUNC: (n, d = 0) => cutTo(n, d, Math.floor), MROUND: (n, s) => num(n) * num(s) < 0 ? fail('#NUM!') : steps(num(n), num(s), Math.round),
  CEILING: (n, s = 1) => same(n, s, Math.ceil), FLOOR: (n, s = 1) => num(n) && !num(s) ? fail('#DIV/0!') : same(n, s, Math.floor),
  'CEILING.MATH': (n, s = 1, away = 0) => steps(num(n), Math.abs(num(s)), num(n) < 0 && num(away) ? Math.floor : Math.ceil), 'FLOOR.MATH': (n, s = 1, near = 0) => steps(num(n), Math.abs(num(s)), num(n) < 0 && num(near) ? Math.ceil : Math.floor), EVEN: (n) => Math.sign(num(n)) * Math.ceil(Math.abs(num(n)) / 2) * 2, ODD: (n) => num(n) === 0 ? 1 : Math.sign(num(n)) * (Math.ceil((Math.abs(num(n)) + 1) / 2) * 2 - 1),
  ISEVEN: (n) => Math.trunc(num(n)) % 2 === 0, ISODD: (n) => Math.trunc(num(n)) % 2 !== 0, NOT: (v) => !bool(v), N: (v) => typeof v === 'string' ? 0 : num(v), T: (v) => typeof v === 'string' ? v : '',
  LEN: (t) => str(t).length, UPPER: (t) => str(t).toUpperCase(), LOWER: (t) => str(t).toLowerCase(), PROPER: (t) => str(t).toLowerCase().replace(/(?<![\p{L}\p{M}])\p{L}/gu, (c) => c.toUpperCase()), TRIM: (t) => str(t).replace(/ +/g, ' ').replace(/^ | $/g, ''), CLEAN: (t) => str(t).replace(/[\x00-\x1F]/g, ''),
  LEFT: (t, n = 1) => num(n) < 0 ? fail('#VALUE!') : str(t).slice(0, Math.trunc(num(n))), RIGHT: (t, n = 1) => { const k = Math.trunc(num(n)); return k < 0 ? fail('#VALUE!') : k === 0 ? '' : str(t).slice(-k); }, MID: (t, a, n) => num(a) < 1 || num(n) < 0 ? fail('#VALUE!') : str(t).slice(Math.trunc(num(a)) - 1, Math.trunc(num(a)) - 1 + Math.trunc(num(n))),
  REPT: (t, n) => { const k = Math.trunc(num(n)); return k < 0 || str(t).length * k > 32767 ? fail('#VALUE!') : str(t).repeat(k); }, EXACT: (a, b) => str(a) === str(b), CHAR: (n) => { const k = Math.trunc(num(n)); return k < 1 || k > 255 ? fail('#VALUE!') : ANSI[k]; }, CODE: (t) => { const k = str(t) === '' ? fail('#VALUE!') : ANSI.indexOf(str(t)[0]); return k < 0 ? 63 : k; }, UNICHAR: (n) => { const k = Math.trunc(num(n)); return k < 1 || k > 0x10FFFF ? fail('#VALUE!') : k >= 0xD800 && k < 0xE000 ? fail('#N/A') : String.fromCodePoint(k); }, UNICODE: (t) => str(t) === '' ? fail('#VALUE!') : str(t).codePointAt(0),
  SUBSTITUTE: (t, a, b, n) => { const s = str(t), old = str(a); if (old === '') return s; if (n === undefined) return s.replaceAll(old, () => str(b)); let i = -1, k = Math.trunc(num(n)); if (k < 1) fail('#VALUE!'); for (; k > 0; k--) if ((i = s.indexOf(old, i + 1)) < 0) return s; return s.slice(0, i) + str(b) + s.slice(i + old.length); },
  REPLACE: (t, a, n, b) => { const s = str(t), i = Math.trunc(num(a)) - 1, k = Math.trunc(num(n)); return i < 0 || k < 0 ? fail('#VALUE!') : s.slice(0, i) + str(b) + s.slice(i + k); },
  FIND: (a, t, from = 1) => found(t, from, (s) => s.indexOf(str(a))), SEARCH: (a, t, from = 1) => found(t, from, (s) => s.search(new RegExp(pattern(str(a)), 'iu'))),
  VALUE: (t) => typeof t === 'boolean' || typeof t === 'string' && t.trim() === '' ? fail('#VALUE!') : num(t), TEXT: (v, f) => { const code = str(f); return typeof v === 'string' && (code.includes('@') || Number.isNaN(+v)) ? show(v, code).text : show(num(v), code).text; }, FIXED: (n, d = 2, plainly = false) => { const k = Math.trunc(num(d)); return k > 127 ? fail('#VALUE!') : show(round(num(n), k), (bool(plainly) ? '0' : '#,##0') + (k > 0 ? '.' + '0'.repeat(k) : '')).text; },
  DATEVALUE: (t) => { const [v, f] = typed(str(t)); return f && isDate(f) ? Math.floor(v) : fail('#VALUE!'); }, TIMEVALUE: (t) => { const [v, f] = typed(str(t)); return f && isDate(f) ? v % 1 : fail('#VALUE!'); },
  TIME: (...v) => { const [h, m, s] = v.map((n) => Math.trunc(num(n))), n = (h * 3600 + m * 60 + s) / 86400; return n < 0 || Math.max(h, m, s) > 32767 ? fail('#NUM!') : n % 1; }, HOUR: (n) => clock(num(n))[0], MINUTE: (n) => clock(num(n))[1], SECOND: (n) => clock(num(n))[2],
  WEEKDAY: (n, kind = 1) => { const { w } = day(dated(n)); return Math.trunc(num(kind)) === 3 ? (w + 6) % 7 : (w + 7 - begins(kind)) % 7 + 1; },
  WEEKNUM: (n, kind = 1) => { const t = dated(n), first = serial(day(t).y, 1, 1); return Math.trunc(num(kind)) === 21 ? week(t) : Math.floor((t - first + (day(first).w + 7 - begins(kind)) % 7) / 7) + 1; }, ISOWEEKNUM: (n) => week(dated(n)),
  DAYS: (z, a) => Math.floor(num(z)) - Math.floor(num(a)), DATEDIF: (a, z, unit) => between(num(a), num(z), str(unit)), 
  DAYS360: (a, z, euro = false) => { const from = dated(a), p = day(from), q = day(dated(z)), d = p.d === 31 || !bool(euro) && p.m === 2 && day(from + 1).m === 3 ? 30 : p.d; return (q.y - p.y) * 360 + (q.m - p.m) * 30 + (q.d === 31 && (bool(euro) || d === 30) ? 30 : q.d) - d; },
  YEAR: (n) => day(dated(n)).y, MONTH: (n) => day(dated(n)).m, DAY: (n) => day(dated(n)).d,
  PMT: (rate, n, now, end = 0, first = 0) => { const r = num(rate), k = num(n), v = num(now), e = num(end); return r === 0 ? -(v + e) / k : -(v * (1 + r) ** k + e) * r / (((1 + r) ** k - 1) * (1 + r * num(first))); },
  FV: (rate, n, pay, now = 0, first = 0) => { const r = num(rate), k = num(n), p = num(pay), v = num(now); return r === 0 ? -(v + p * k) : -(v * (1 + r) ** k + p * (1 + r * num(first)) * ((1 + r) ** k - 1) / r); }, PV: (rate, n, pay, end = 0, first = 0) => { const r = num(rate), k = num(n), p = num(pay), e = num(end); return r === 0 ? -(e + p * k) : -(e + p * (1 + r * num(first)) * ((1 + r) ** k - 1) / r) / (1 + r) ** k; },
};

const kindOf = (good, broken = false) => (x, [a]) => spread(x, [caught(() => a(x))], (v) => isError(v) ? broken && good(v) : good(v), true);
const guarded = (good) => (x, [a, other]) => {
  const v = caught(() => a(x)), way = (v, o) => isError(v) && good(v) ? o ?? '' : v ?? 0;
  if (lots(x, v)) return spread(x, [v, other && caught(() => other(x))], way, true);
  const y = caught(() => one(v, x));
  if (!isError(y)) return y ?? 0;
  if (!good(y)) throw y;
  return other ? other(x) : null;
};
/** Goes on with one of some arguments; when there are many values that decide, each of them takes its own. which: finds it among the values of all arguments. */
const chosen = (x, args, which) => spread(x, args.map((a) => a && caught(() => a(x))), (...v) => which(v) ?? 0, true);
const truth = (v) => { if (isError(v)) throw v; return bool(v); };
const every = (start, work) => (x, args) => { let v = start, any = false; through(x, args, (y, cell) => { if (isError(y)) throw y; if (y === null || cell && typeof y === 'string') return; any = true; v = work(v, bool(y)); }); return any ? v : fail('#VALUE!'); };

const TOTAL = { 1: 'AVERAGE', 2: 'COUNT', 3: 'COUNTA', 4: 'MAX', 5: 'MIN', 6: 'PRODUCT', 7: 'STDEV', 8: 'STDEVP', 9: 'SUM', 10: 'VAR', 11: 'VARP' };

// ---------- functions that look at their arguments themselves ----------
/** An area or a list, how many rows and columns it has. */
const list = (v) => v instanceof Area || Array.isArray(v) ? v : [[v]], size = (v) => v instanceof Area ? [v.high, v.wide] : [v.length + (v.more ?? 0), v[0].length];
const MORE = {
  SUM: (x, a) => sum(numbers(x, a, none)), AVERAGE: (x, a) => mean(numbers(x, a)), PRODUCT: (x, a) => { const n = numbers(x, a); return n.length ? n.reduce((p, v) => p * v, 1) : 0; }, COUNT: (x, a) => { let n = 0; through(x, a, (v, cell, times) => { if (typeof v === 'number' || !cell && v !== null && !isError(v) && Number.isFinite(+v)) n += times; }); return n; },
  COUNTA: (x, a) => { let n = 0; through(x, a, (v, cell, times) => { if (v !== null) n += times; }); return n; }, COUNTBLANK: (x, [a]) => { const v = asArea(a(x)); let n = v.high * v.wide; v.each((y) => { if (y !== null && y !== '') n--; }); return n; },
  MIN: (x, a) => least(numbers(x, a, any)), MAX: (x, a) => most(numbers(x, a, any)), SUMSQ: (x, a) => sum(numbers(x, a, none).map((v) => v * v)),
  MEDIAN: (x, a) => { const n = sorted(numbers(x, a)), i = n.length >> 1; return !n.length ? fail('#NUM!') : n.length % 2 ? n[i] : (n[i - 1] + n[i]) / 2; }, MODE: (x, a) => { const n = new Map(); for (const v of numbers(x, a)) n.set(v, (n.get(v) ?? 0) + 1); const [v, k] = [...n].reduce((m, e) => e[1] > m[1] ? e : m, [0, 1]); return k > 1 ? v : fail('#N/A'); },
  STDEV: (x, a) => Math.sqrt(spreadOf(numbers(x, a), 1)), STDEVP: (x, a) => Math.sqrt(spreadOf(numbers(x, a), 0)), VAR: (x, a) => spreadOf(numbers(x, a), 1), VARP: (x, a) => spreadOf(numbers(x, a), 0),
  LARGE: (x, [a, k]) => { const all = sorted(numbers(x, [a])); return each(x, [k], (k) => all[all.length - Math.ceil(num(k))] ?? fail('#NUM!')); }, SMALL: (x, [a, k]) => { const all = sorted(numbers(x, [a])); return each(x, [k], (k) => all[Math.ceil(num(k)) - 1] ?? fail('#NUM!')); },
  RANK: (x, [n, a, up]) => { const all = numbers(x, [a]); return each(x, [n, up], (n, up = 0) => { const v = num(n), low = num(up) !== 0; return all.includes(v) ? 1 + all.filter((y) => low ? y < v : y > v).length : fail('#N/A'); }); },
  SUMIF: (x, a) => tested(x, beside(x, a), a.slice(0, 2), (all) => sum(only(all))), SUMIFS: (x, [of, ...a]) => tested(x, asArea(of(x)), a, (all) => sum(only(all))), AVERAGEIF: (x, a) => tested(x, beside(x, a), a.slice(0, 2), (all) => mean(only(all))), AVERAGEIFS: (x, [of, ...a]) => tested(x, asArea(of(x)), a, (all) => mean(only(all))),
  MAXIFS: (x, [of, ...a]) => tested(x, asArea(of(x)), a, (all) => most(only(all))), MINIFS: (x, [of, ...a]) => tested(x, asArea(of(x)), a, (all) => least(only(all))), COUNTIFS: (x, a) => tested(x, undefined, a, (all) => all.length + all.more),
  COUNTIF: (x, [a, t]) => { const v = asArea(a(x)); return each(x, [t], (t) => { const some = rowsOf(x, v, t), good = test(t), blank = good(null); if (some) return some.length; let n = blank ? v.high * v.wide : 0; v.each((y) => { if (blank) n--; if (good(y)) n++; }); return n; }); },
  SUMPRODUCT: (x, a) => { const all = a.map((n) => { const v = n(x); return v instanceof Area ? v.rows : Array.isArray(v) ? v : [[v]]; }), [first] = all, { more = 0 } = first; if (all.some((v) => v.length !== first.length || v[0].length !== first[0].length || (v.more ?? 0) !== more)) fail('#VALUE!'); let n = 0; first.forEach((row, r) => row.forEach((_, c) => { let p = 1; for (const v of all) { const y = v[r][c]; if (isError(y)) throw y; p *= typeof y === 'number' ? y : 0; } n += r === first.length - 1 ? p * (1 + more) : p; })); return n; },
  SUBTOTAL: (x, [k, ...a]) => {
    const kind = num(one(k(x), x)), work = MORE[TOTAL[kind % 100]] ?? fail('#VALUE!'), kept = (area) => ({ each(on) { area.each((v, r, c) => { if (!(area.sheet.hidden(r) && (kind > 100 || area.sheet.filtered)) && !/^SUBTOTAL\(/i.test(area.sheet.formula(r, c) ?? '')) on(v, r, c); }); } });
    return work(x, a.map((n) => () => { const area = asArea(n(x)); return Object.assign(new Area(area.sheet, [area.top, area.left, area.bottom, area.right]), kept(area)); }));
  },
  VLOOKUP: (x, [k, a, n, near]) => { const t = list(a(x)); return each(x, [k, n, near], (k, n, near = true) => { const c = Math.trunc(num(n)); if (c < 1) fail('#VALUE!'); if (c > size(t)[1]) fail('#REF!'); return one(pick(t, looked(find(x, k, pick(t, 0, 1), bool(near) ? 1 : 0)) + 1, c), x) ?? 0; }); },
  HLOOKUP: (x, [k, a, n, near]) => { const t = list(a(x)); return each(x, [k, n, near], (k, n, near = true) => { const r = Math.trunc(num(n)); if (r < 1) fail('#VALUE!'); if (r > size(t)[0]) fail('#REF!'); return one(pick(t, r, looked(find(x, k, pick(t, 1, 0), bool(near) ? 1 : 0)) + 1), x) ?? 0; }); },
  XLOOKUP: (x, [k, a, of, other, kind]) => { const from = list(a(x)), to = list(of(x)), upright = size(from)[1] === 1, m = kind ? num(one(kind(x), x)) : 0; if (m !== 0 && m !== 2) throw new Unknown('XLOOKUP'); return each(x, [k], (k) => { const i = find(x, k, from, 0); if (i < 0) return other?.(x) ?? fail('#N/A'); const v = pick(to, upright ? i + 1 : 0, upright ? 0 : i + 1); return size(list(v)).some((n) => n > 1) ? v : one(v, x) ?? 0; }); },
  LOOKUP: (x, [k, a, of]) => { const from = list(a(x)), [high, wide] = size(from), to = of ? list(of(x)) : high >= wide ? pick(from, 0, wide) : pick(from, high, 0), line = of ? from : high >= wide ? pick(from, 0, 1) : pick(from, 1, 0), upright = size(to)[1] === 1; return each(x, [k], (k) => { const i = looked(find(x, k, line, 1)) + 1; return one(upright ? pick(to, i, 1) : pick(to, 1, i), x) ?? 0; }); },
  MATCH: (x, [k, a, kind]) => { const v = list(a(x)); return each(x, [k, kind], (k, kind = 1) => looked(find(x, k, v, Math.sign(num(kind)))) + 1); },
  INDEX: (x, [a, r, c]) => { const t = list(a(x)), [high, wide] = size(t); return each(x, [r, c], (r = 0, c) => { const p = Math.trunc(num(r)); return c === undefined ? high === 1 && p ? pick(t, 1, p) : pick(t, p, wide === 1 ? 1 : 0) : pick(t, p || (high === 1 ? 1 : 0), Math.trunc(num(c))); }); },
  CHOOSE: (x, [n, ...a]) => { const v = n(x), at = (n) => Math.trunc(num(n)) - 1; return lots(x, v) ? many(x, () => chosen(x, [() => v, ...a], ([n, ...a]) => { if (isError(n)) throw n; return a[at(n)] === undefined ? fail('#VALUE!') : a[at(n)]; })) : (a[at(one(v, x))] ?? (() => fail('#VALUE!')))(x); },
  ROW: (x, [a]) => { if (!a) return x.row; const v = asArea(a(x)); return v.high > 1 && lots(x, v) ? Object.assign(v.rows.map((_, i, all) => [i > 0 && i === all.length - 1 ? v.bottom : v.top + i]), { more: v.rows.more }) : v.top; }, COLUMN: (x, [a]) => { if (!a) return x.col; const v = asArea(a(x)); return v.wide > 1 && lots(x, v) ? [Array.from({ length: v.wide }, (_, i) => v.left + i)] : v.left; }, ROWS: (x, [a]) => size(list(a(x)))[0], COLUMNS: (x, [a]) => size(list(a(x)))[1],
  IF: (x, [t, yes = () => true, no = () => false]) => { const v = t(x); return lots(x, v) ? chosen(x, [() => v, yes, no], ([c, a, b]) => truth(c) ? a : b) : (bool(one(v, x)) ? yes : no)(x); },
  IFS: (x, a) => { for (let i = 0; i + 1 < a.length; i += 2) { const v = a[i](x); if (lots(x, v)) return chosen(x, a, (v) => { for (let i = 0; i + 1 < v.length; i += 2) if (truth(v[i])) return v[i + 1]; return fail('#N/A'); }); if (bool(one(v, x))) return a[i + 1](x); } return fail('#N/A'); },
  SWITCH: (x, a) => { const v = a[0](x), same = (v, y) => { if (isError(y)) throw y; return order(v, y) === 0; }; if (lots(x, v)) return chosen(x, a, ([v, ...a]) => { if (isError(v)) throw v; let i = 0; for (; i + 1 < a.length; i += 2) if (same(v, a[i])) return a[i + 1]; return i < a.length ? a[i] : fail('#N/A'); }); const k = one(v, x); let i = 1; for (; i + 1 < a.length; i += 2) if (same(k, one(a[i](x), x))) return a[i + 1](x); return i < a.length ? a[i](x) : fail('#N/A'); },
  AND: every(true, (a, b) => a && b), OR: every(false, (a, b) => a || b), XOR: every(false, (a, b) => a !== b), TRUE: () => true, FALSE: () => false, NA: () => fail('#N/A'), IFERROR: guarded(() => true), IFNA: guarded((e) => e.error === '#N/A'),
  ISERROR: kindOf(isError, true), ISERR: kindOf((v) => isError(v) && v.error !== '#N/A', true), ISNA: kindOf((v) => isError(v) && v.error === '#N/A', true), ISBLANK: kindOf((v) => v === null), ISNUMBER: kindOf((v) => typeof v === 'number'), ISTEXT: kindOf((v) => typeof v === 'string'), ISNONTEXT: kindOf((v) => typeof v !== 'string', true), ISLOGICAL: kindOf((v) => typeof v === 'boolean'),
  CONCATENATE: (x, a) => each(x, a, (...v) => v.map(str).join('')), CONCAT: (x, a) => { let s = ''; through(x, a, (v, cell, times) => { if (times > 1 && str(v)) throw new Unknown('area'); s += str(v); }); return s; },
  TEXTJOIN: (x, [by, skip, ...a]) => { const all = [], bare = bool(one(skip(x), x)); for (const n of a) { const v = n(x), from = bare || !(v instanceof Area) ? v : v.rows; if (!bare && from?.more) throw new Unknown('area'); through(x, [() => from], (y, cell, times) => { if (bare && str(y) === '') return; if (times > 1) throw new Unknown('area'); all.push(str(y)); }); } return all.join(str(one(by(x), x))); },
  TODAY: (x) => Math.floor(now(x)), NOW: (x) => now(x), DATE: (x, a) => each(x, a, (...v) => { const [y, m, d] = v.map((n) => Math.trunc(num(n))); return y < 0 || y > 9999 ? fail('#NUM!') : dated(serial(y < 1900 ? y + 1900 : y, m, d, x.old)); }),
  EDATE: (x, a) => each(x, a, (n, by) => { const [y, m, d] = month(n, Math.trunc(num(by)), x.old); return dated(serial(y, m, d, x.old)); }), EOMONTH: (x, a) => each(x, a, (n, by) => { const [y, m, , last] = month(n, Math.trunc(num(by)), x.old); return dated(serial(y, m, last, x.old)); }),
  NETWORKDAYS: (x, [a, z, off]) => { const no = new Set(off ? numbers(x, [off]).map(dated) : []); return each(x, [a, z], (...v) => { const [from, to] = v.map(dated); return from > to ? -workdays(to, from, no, x.old) : workdays(from, to, no, x.old); }); },
  WORKDAY: (x, [a, by, off]) => { const no = new Set(off ? numbers(x, [off]).map(dated) : []); return each(x, [a, by], (a, by) => { let d = dated(a), n = Math.trunc(num(by)); const way = Math.sign(n); while (n !== 0) { d = dated(d + way); if (!free(d, x.old) && !no.has(d)) n -= way; } return d; }); },
};
for (const [name, of] of Object.entries({ 'STDEV.S': 'STDEV', 'STDEV.P': 'STDEVP', 'VAR.S': 'VAR', 'VAR.P': 'VARP', 'RANK.EQ': 'RANK', 'MODE.SNGL': 'MODE' })) MORE[name] = MORE[of];
/** How many arguments, from the first one, are days: some files count them from 1904. */
const DATES = { YEAR: 1, MONTH: 1, DAY: 1, WEEKDAY: 1, WEEKNUM: 1, ISOWEEKNUM: 1, DAYS360: 2, DATEDIF: 2 };
/** Which arguments are taken with all of their values in every formula. */
const WHOLE = { SUMPRODUCT: () => true, LOOKUP: (i) => i > 0, INDEX: (i) => i === 0 };
function many(x, work) { const was = x.many; x.many = 'inside'; try { return work(); } finally { x.many = was; } }

/** Those that came after Excel 2007 have this in front in a file. */
export const NEWER = /^(CONCAT|IFS|SWITCH|TEXTJOIN|MAXIFS|MINIFS|IFNA|XOR|DAYS|ISOWEEKNUM|XLOOKUP|UNICHAR|UNICODE|CEILING\.MATH|FLOOR\.MATH|STDEV\.[SP]|VAR\.[SP]|RANK\.EQ|MODE\.SNGL)$/i;
/** A formula as the user has written it, for the file, and the other way round. */
export const stored = (text) => words(text, (w) => NEWER.test(w) ? '_xlfn.' + w.toUpperCase() : w.toUpperCase());
export const shown = (text) => text.replace(/_xlfn\.(?:_xlws\.)?/g, '');
function words(text, change) {
  let out = '';
  TOKEN.lastIndex = 0;
  for (let m; TOKEN.lastIndex < text.length && (m = TOKEN.exec(text));) out += m[9] && text[TOKEN.lastIndex] === '(' ? change(m[9]) : m[4] || m[6] ? (m[3] ?? '') + m[0].slice((m[3] ?? '').length).toUpperCase() : /^(true|false)$/i.test(m[0]) ? m[0].toUpperCase() : m[0];
  return out;
}

// ---------- from text to something that can be worked out ----------
const LEVEL = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };

/** A part of a formula. While a formula is looked through no error stops that. */
const tried = (x, a) => x.all ? caught(() => a(x)) : a(x);

/** Makes a function of the text of a formula in this cell: { run(x), refs: what it reads, volatile, row, col }. It is good for all cells where the formula is relative()ly the same. book: { sheet(name), name(name, sheet), table(name, columns, sheet, row) }. Throws Unknown, or Wrong when it is no formula at all. */
export function compile(text, book, sheet, row, col, deep = 0) {
  const all = [], refs = [];
  let i = 0, volatile = false, unknown;
  TOKEN.lastIndex = 0;
  for (let m; TOKEN.lastIndex < text.length && (m = TOKEN.exec(text));) {
    if (deep > 20) throw new Unknown(text);
    if (m[12] !== undefined) throw new Wrong(text);
    if (m[9] !== undefined && text[TOKEN.lastIndex] === '[') { const from = TOKEN.lastIndex, z = brackets(text, from); all.push({ table: m[9], spec: text.slice(from, z) }); TOKEN.lastIndex = z; } else if (m[11] === '[') throw new Unknown(text);
    else if (m[9] !== undefined) all.push({ name: m[9], call: text[TOKEN.lastIndex] === '(' });
    else if (m[4] !== undefined || m[6] !== undefined || m[7] !== undefined) all.push({ ref: m[5] ? m[4] + ':' + m[5] : m[4] ?? m[6] ?? m[7], on: m[3] && bare(m[3]) });
    else if (m[1] !== undefined) all.push({ value: m[1].slice(1, -1).replaceAll('""', '"') });
    else if (m[2] !== undefined) all.push({ error: m[2].toUpperCase() });
    else if (m[8] !== undefined) all.push({ value: +m[8] });
    else if (m[10] !== undefined) all.push({ sign: m[10] });
    else if (m[11] !== undefined) all.push({ sign: m[11] });
  }
  const is = (s) => all[i]?.sign === s, must = (s) => { if (!is(s)) throw new Wrong(text); i++; };
  const read = (on, ends, go) => {
    const ref = { on, ends, go: deep ? [0, 0, 0, 0] : go };
    refs.push(ref);
    if (ref.go.some(Boolean)) return (x) => new Area(on, spot(ref, x.row - row, x.col - col));
    const a = new Area(on, spot(ref, 0, 0));
    return () => a;
  };
  const later = (what) => { unknown ??= what; return () => { throw new Unknown(what); }; };           // the rest of the formula is still looked at

  function expression(level = 0) {
    let left = unary();
    for (let op; (op = all[i]?.sign) && LEVEL[op] > level;) { i++; const work = DO[op], a = left, b = expression(LEVEL[op]); left = (x) => { const p = tried(x, a), q = tried(x, b); return x.many || p instanceof Area || q instanceof Area || Array.isArray(p) || Array.isArray(q) ? spread(x, [p, q], work) : work(p, q); }; }
    return left;
  }
  function unary() {
    if (is('-')) { i++; const a = unary(); return (x) => spread(x, [a(x)], (v) => -num(v) || 0); }
    if (is('+')) { i++; return unary(); }
    let a = value();
    while (is('%')) { i++; const b = a; a = (x) => spread(x, [b(x)], (v) => num(v) / 100); }
    return a;
  }
  function value() {
    const t = all[i++];
    if (!t) throw new Wrong(text);
    if (t.value !== undefined) return () => t.value;
    if (t.error) return () => fail(t.error);
    if (t.ref) {
      const on = t.on === undefined ? sheet : book.sheet(t.on), [a, b = a] = t.ref.split(':').map(corner);
      if (is(':')) throw new Unknown(text);
      return on ? read(on, [a.row || 1, a.col || 1, b.row || HIGH, b.col || WIDE], [a.row && !a.fixedRow, a.col && !a.fixedCol, b.row && !b.fixedRow, b.col && !b.fixedCol].map(Number)) : later(t.on);
    }
    if (t.table) { const at = book.table(t.table, t.spec, sheet, row); return at ? read(...at) : later(t.table); }
    if (t.call) return call(t.name);
    if (t.name) {
      if (/^(true|false)$/i.test(t.name)) { const v = t.name.toLowerCase() === 'true'; return () => v; }
      const text = book.name(t.name, sheet);
      if (text === undefined) return () => fail('#NAME?');
      const n = compile(text, book, sheet, row, col, deep + 1);
      refs.push(...n.refs); volatile ||= n.volatile;
      return n.run;
    }
    if (t.sign === '(') { const a = expression(); must(')'); return a; }
    if (t.sign === '{') {
      const rows = [[]];
      for (;;) { const minus = is('-') && ++i, v = all[i++]; if (v?.value === undefined && !v?.error && !/^(true|false)$/i.test(v?.name)) throw new Wrong(text); rows.at(-1).push(v.error ? failure(v.error) : v.name ? v.name.toLowerCase() === 'true' : minus ? -v.value : v.value); if (is('}')) { i++; break; } if (is(';')) rows.push([]); else if (!is(',')) throw new Wrong(text); i++; }
      return () => rows;
    }
    throw new Wrong(text);
  }
  function call(name) {
    name = shown(name).toUpperCase();
    const args = [], work = MORE[name], single = ONE[name], whole = WHOLE[name];
    must('(');
    if (is(')')) i++; else for (;;) { const a = is(',') || is(')') ? () => null : expression(); args.push(whole?.(args.length) ? (x) => many(x, () => a(x)) : a); if (is(')')) { i++; break; } must(','); }
    if (/^(TODAY|NOW)$/.test(name)) volatile = true;
    if (work) return (x) => work(x, x.all ? args.map((a) => { const v = tried(x, a); return () => { if (isError(v)) throw v; return v; }; }) : args);
    if (!single) return later(name);
    const days = DATES[name] ?? 0;
    return (x) => spread(x, args.map((a) => tried(x, a)), days && x.old ? (...v) => single(...v.map((d, i) => i < days ? num(d) + 1462 : d)) : single);
  }
  const run = expression();
  if (i < all.length) throw new (is(':') || is(',') || is('(') ? Unknown : Wrong)(text);
  if (unknown !== undefined) throw new Unknown(unknown);
  return { run, refs, volatile, row, col };
}

/** What a formula gives in a cell. x: { row, col, old: days are counted from 1904, lists: a Map for one round of work }; whole: it is one of those that Excel shows as {=…}, which take all values of an area. */
export function result(made, x, whole = false) {
  try {
    let v = made.run(Object.assign(x, { many: whole }));
    if (v instanceof Area || Array.isArray(v)) v = whole && v instanceof Area ? v.at(0, 0) : one(v, x);
    if (isError(v)) return v;
    return v === null || v === undefined ? 0 : typeof v === 'number' ? Number.isFinite(v) ? v : failure('#NUM!') : v;
  } catch (e) { if (isError(e)) return e; if (e instanceof RangeError) return failure('#VALUE!'); throw e; }
}
/** Looks a formula through: { whole: an older Excel wants Ctrl+Shift+Enter for it, several: it gives more than one value }. */
export function forMany(made, x) { const v = caught(() => made.run(Object.assign(x, { many: true, all: true }))); return { whole: x.needed === true, several: v instanceof Area && (v.high > 1 || v.wide > 1) || Array.isArray(v) && lots(x, v) }; }
