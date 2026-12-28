// The formulas of a sheet. A file has their last values in it; after a change those that depend on it are worked out here, as Excel would.
// Excel itself works all of them out again when it opens the file. One that is not known here keeps its last value till then.
import { day, isDate, plain, round, serial, show, typed } from './numbers.js';

const HIGH = 1048576, WIDE = 16384;
const TOKEN = /\s+|("(?:[^"]|"")*")|(#(?:N\/A|DIV\/0!|REF!|VALUE!|NAME\?|NUM!|NULL!|SPILL!|CALC!))|((?:'(?:[^']|'')+'|[\p{L}\p{M}\p{N}_.]+)!)?(?:(\$?[A-Z]{1,3}\$?\d{1,7})(?::(\$?[A-Z]{1,3}\$?\d{1,7}))?|(\$?[A-Z]{1,3}:\$?[A-Z]{1,3})|(\$?\d{1,7}:\$?\d{1,7}))(?![\p{L}\p{N}_.(!\[])|(\d+\.?\d*(?:E[+-]?\d+)?|\.\d+(?:E[+-]?\d+)?)|([\p{L}_\\][\p{L}\p{M}\p{N}_.\\?]*)|(<>|<=|>=|[-+*\/^&=<>%(),{};:\[])|([\s\S])/giuy;

/** What only Excel can work out, and what is no formula at all. */
export class Unknown extends Error {}
export class Wrong extends Error {}
export const failure = (error) => ({ error });
const fail = (error) => { throw failure(error); };
const isError = (v) => v !== null && typeof v === 'object' && v.error !== undefined;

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
  /** As rows of values; only as far as there is anything. */
  get rows() { const z = Math.min(this.bottom, Math.max(this.top, this.sheet.last)), x = Math.min(this.right, Math.max(this.left, this.sheet.wide)), all = []; for (let r = this.top; r <= z; r++) { const row = []; for (let c = this.left; c <= x; c++) row.push(this.sheet.value(r, c)); all.push(row); } return all; }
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

/** Does something with single values; in a formula for many, like SUMPRODUCT, with all of them, one beside the other. */
function spread(x, values, work) {
  if (!x.many || !values.some((v) => v instanceof Area || Array.isArray(v))) return work(...values.map((v) => v === undefined ? v : one(v, x)));
  const all = values.map((v) => v instanceof Area ? v.rows : Array.isArray(v) ? v : [[v]]), high = Math.max(...all.map((v) => v.length)), wide = Math.max(...all.map((v) => v[0].length));
  return Array.from({ length: high }, (_, r) => Array.from({ length: wide }, (_, c) => { try { return work(...all.map((v) => { const row = v[v.length === 1 ? 0 : r], y = row?.[row.length === 1 ? 0 : c] ?? null; if (isError(y)) throw y; return y; })); } catch (e) { if (isError(e)) return e; throw e; } }));
}

/** Goes through all values of some arguments: work(value, whether it stands in a cell). */
function through(x, args, work) {
  for (const a of args) {
    const v = a(x);
    if (v instanceof Area) v.each((y) => work(y, true)); else if (Array.isArray(v)) for (const row of v) for (const y of row) work(y, true); else work(v, false);
  }
}
/** The numbers in some arguments: texts in cells do not count. */
function numbers(x, args) { const all = []; through(x, args, (v, cell) => { if (isError(v)) throw v; if (typeof v === 'number') all.push(v); else if (!cell) all.push(num(v)); }); return all; }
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
const pattern = (text) => text.replace(/~([*?~])|([*?])|([\\^$.|+()[\]{}])/g, (_, kept, wild, special) => kept ? '\\' + kept : wild ? wild === '*' ? '[\\s\\S]*' : '[\\s\\S]' : '\\' + special);

const asArea = (v) => v instanceof Area ? v : fail('#VALUE!');
/** The values of the first area at the places where all tests are true: SUMIFS and its kind. */
function where(x, of, tests) {
  const all = [], pairs = [];
  for (let i = 0; i + 1 < tests.length; i += 2) pairs.push([asArea(tests[i](x)), test(one(tests[i + 1](x), x))]);
  const [first] = pairs[0], z = Math.min(first.high, Math.max(...[...pairs.map(([a]) => a), of].filter(Boolean).map((a) => a.sheet.last - a.top + 1))), wide = Math.min(first.wide, Math.max(...pairs.map(([a]) => a.sheet.wide - a.left + 1), 1));
  for (let r = 0; r < z; r++) for (let c = 0; c < wide; c++) if (pairs.every(([a, good]) => good(a.at(r, c)))) all.push(of ? of.at(r, c) : null);
  return all;
}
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
    if (!(v instanceof Area) || length < 30) { for (let i = 0; i < length; i++) { const y = at(i); if ((typeof y === 'string' ? y.toLowerCase() : y) === low) return i; } return -1; }
    const name = `${v.sheet.name}\n${v.top} ${v.left} ${upright}`;             // the same list is searched by many formulas
    let known = x.lists.get(name);
    if (!known) { known = new Map(); for (let i = 0; i < length; i++) { const y = at(i), k = typeof y === 'string' ? y.toLowerCase() : y; if (k !== null && !known.has(k)) known.set(k, i); } x.lists.set(name, known); }
    const i = known.get(low) ?? -1;
    return i < length ? i : -1;
  }
  let best = -1;
  for (let i = 0; i < length; i++) { const y = at(i); if (y === null || isError(y) || typeof y !== typeof key) continue; const d = order(y, key) * kind; if (d > 0) break; best = i; }
  return best;
}

const looked = (i) => i < 0 ? fail('#N/A') : i;
/** A cell of an area or list; row or column 0 stands for all of them. */
function pick(v, r, c) {
  const a = v instanceof Area, high = a ? v.high : v.length, wide = a ? v.wide : v[0].length;
  if (r < 0 || c < 0 || r > high || c > wide) fail('#REF!');
  if (a) return r && c ? new Area(v.sheet, [v.top + r - 1, v.left + c - 1, v.top + r - 1, v.left + c - 1]) : new Area(v.sheet, [r ? v.top + r - 1 : v.top, c ? v.left + c - 1 : v.left, r ? v.top + r - 1 : v.bottom, c ? v.left + c - 1 : v.right]);
  return r && c ? v[r - 1][c - 1] : r ? [v[r - 1]] : c ? v.map((row) => [row[c - 1]]) : v;
}

// ---------- days ----------
const now = (x) => { const t = new Date(); return serial(t.getFullYear(), t.getMonth() + 1, t.getDate(), x.old) + (t.getHours() * 3600 + t.getMinutes() * 60 + t.getSeconds()) / 86400; };
const month = (n, by, old) => { const { y, m, d } = day(Math.floor(num(n)), old), last = new Date(Date.UTC(y, m - 1 + by + 1, 0)).getUTCDate(); return [y, m + by, Math.min(d, last), last]; };
const clock = (v) => { const s = Math.round((v - Math.floor(v)) * 86400); return [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60]; };
function between(from, to, unit) {
  if (from > to) fail('#NUM!');
  const a = day(Math.floor(from)), b = day(Math.floor(to)), months = (b.y - a.y) * 12 + b.m - a.m - (b.d < a.d ? 1 : 0);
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
const free = (n) => { const { w } = day(n); return w === 0 || w === 6; };

const up = (n, d) => { const by = 10 ** d, v = Math.abs(n) * by, near = +v.toPrecision(15); return Math.sign(n) * Math.ceil(near) / by || 0; };
const down = (n, d) => { const by = 10 ** d, v = Math.abs(n) * by, near = +v.toPrecision(15); return Math.sign(n) * Math.floor(near) / by || 0; };
const steps = (n, s, way) => s === 0 ? 0 : +(way(+(n / s).toPrecision(15)) * s).toPrecision(15);

// ---------- functions of single values ----------
const ONE = {
  ABS: (n) => Math.abs(num(n)), SIGN: (n) => Math.sign(num(n)), INT: (n) => Math.floor(num(n)), SQRT: (n) => num(n) < 0 ? fail('#NUM!') : Math.sqrt(num(n)), EXP: (n) => finite(Math.exp(num(n))), LN: (n) => num(n) <= 0 ? fail('#NUM!') : Math.log(num(n)), LOG10: (n) => num(n) <= 0 ? fail('#NUM!') : Math.log10(num(n)),
  LOG: (n, b = 10) => num(n) <= 0 || num(b) <= 0 ? fail('#NUM!') : +(Math.log(num(n)) / Math.log(num(b))).toPrecision(15), POWER: (a, b) => DO['^'](a, b), PI: () => Math.PI, SIN: (n) => Math.sin(num(n)), COS: (n) => Math.cos(num(n)), TAN: (n) => Math.tan(num(n)), RADIANS: (n) => num(n) * Math.PI / 180, DEGREES: (n) => num(n) * 180 / Math.PI,
  MOD: (n, d) => { const a = num(n), b = num(d); return b === 0 ? fail('#DIV/0!') : +(a - b * Math.floor(a / b)).toPrecision(15); }, QUOTIENT: (a, b) => num(b) === 0 ? fail('#DIV/0!') : Math.trunc(num(a) / num(b)),
  ROUND: (n, d) => round(num(n), Math.trunc(num(d))), ROUNDUP: (n, d) => up(num(n), Math.trunc(num(d))), ROUNDDOWN: (n, d) => down(num(n), Math.trunc(num(d))), TRUNC: (n, d = 0) => down(num(n), Math.trunc(num(d))), MROUND: (n, s) => steps(num(n), num(s), Math.round),
  CEILING: (n, s = 1) => steps(num(n), num(s), Math.ceil), FLOOR: (n, s = 1) => steps(num(n), num(s), Math.floor), 'CEILING.MATH': (n, s = 1) => steps(num(n), Math.abs(num(s)), Math.ceil), 'FLOOR.MATH': (n, s = 1) => steps(num(n), Math.abs(num(s)), Math.floor), EVEN: (n) => Math.sign(num(n)) * Math.ceil(Math.abs(num(n)) / 2) * 2, ODD: (n) => num(n) === 0 ? 1 : Math.sign(num(n)) * (Math.ceil((Math.abs(num(n)) + 1) / 2) * 2 - 1),
  ISEVEN: (n) => Math.trunc(num(n)) % 2 === 0, ISODD: (n) => Math.trunc(num(n)) % 2 !== 0, NOT: (v) => !bool(v), N: (v) => typeof v === 'string' ? 0 : num(v), T: (v) => typeof v === 'string' ? v : '',
  LEN: (t) => str(t).length, UPPER: (t) => str(t).toUpperCase(), LOWER: (t) => str(t).toLowerCase(), PROPER: (t) => str(t).toLowerCase().replace(/(?<![\p{L}\p{M}])\p{L}/gu, (c) => c.toUpperCase()), TRIM: (t) => str(t).replace(/ +/g, ' ').replace(/^ | $/g, ''), CLEAN: (t) => str(t).replace(/[\x00-\x1F]/g, ''),
  LEFT: (t, n = 1) => num(n) < 0 ? fail('#VALUE!') : str(t).slice(0, Math.trunc(num(n))), RIGHT: (t, n = 1) => { const k = Math.trunc(num(n)); return k < 0 ? fail('#VALUE!') : k === 0 ? '' : str(t).slice(-k); }, MID: (t, a, n) => num(a) < 1 || num(n) < 0 ? fail('#VALUE!') : str(t).slice(Math.trunc(num(a)) - 1, Math.trunc(num(a)) - 1 + Math.trunc(num(n))),
  REPT: (t, n) => str(t).length * num(n) > 32767 ? fail('#VALUE!') : str(t).repeat(Math.max(0, Math.trunc(num(n)))), EXACT: (a, b) => str(a) === str(b), CHAR: (n) => String.fromCharCode(num(n)), CODE: (t) => str(t) === '' ? fail('#VALUE!') : str(t).charCodeAt(0), UNICHAR: (n) => String.fromCodePoint(num(n)), UNICODE: (t) => str(t) === '' ? fail('#VALUE!') : str(t).codePointAt(0),
  SUBSTITUTE: (t, a, b, n) => { const s = str(t), old = str(a); if (old === '') return s; if (n === undefined) return s.replaceAll(old, () => str(b)); let i = -1; for (let k = num(n); k > 0; k--) if ((i = s.indexOf(old, i + 1)) < 0) return s; return s.slice(0, i) + str(b) + s.slice(i + old.length); },
  REPLACE: (t, a, n, b) => { const s = str(t), i = Math.trunc(num(a)) - 1; return i < 0 ? fail('#VALUE!') : s.slice(0, i) + str(b) + s.slice(i + Math.trunc(num(n))); },
  FIND: (a, t, from = 1) => { const i = num(from) < 1 ? -1 : str(t).indexOf(str(a), num(from) - 1); return i < 0 ? fail('#VALUE!') : i + 1; }, SEARCH: (a, t, from = 1) => { const i = num(from) < 1 ? -1 : str(t).slice(num(from) - 1).search(new RegExp(pattern(str(a)), 'iu')); return i < 0 ? fail('#VALUE!') : i + num(from); },
  VALUE: (t) => str(t).trim() === '' ? fail('#VALUE!') : num(t), TEXT: (v, f) => { const code = str(f); return typeof v === 'string' && (code.includes('@') || Number.isNaN(+v)) ? show(v, code).text : show(num(v), code).text; }, FIXED: (n, d = 2, plainly = false) => show(round(num(n), num(d)), (bool(plainly) ? '0' : '#,##0') + (num(d) > 0 ? '.' + '0'.repeat(num(d)) : '')).text,
  DATEVALUE: (t) => { const [v, f] = typed(str(t)); return f && isDate(f) ? Math.floor(v) : fail('#VALUE!'); }, TIMEVALUE: (t) => { const [v, f] = typed(str(t)); return f && isDate(f) ? v % 1 : fail('#VALUE!'); },
  TIME: (h, m, s) => { const n = (num(h) * 3600 + num(m) * 60 + num(s)) / 86400; return n < 0 ? fail('#NUM!') : n % 1; }, HOUR: (n) => clock(num(n))[0], MINUTE: (n) => clock(num(n))[1], SECOND: (n) => clock(num(n))[2],
  WEEKDAY: (n, kind = 1) => { const { w } = day(Math.floor(num(n))), k = num(kind); return k === 1 || k === 17 ? w + 1 : k === 2 || k === 11 ? (w + 6) % 7 + 1 : k === 3 ? (w + 6) % 7 : k > 11 && k < 17 ? (w + 18 - k) % 7 + 1 : fail('#NUM!'); },
  WEEKNUM: (n, kind = 1) => { const t = Math.floor(num(n)), { y } = day(t), first = serial(y, 1, 1), shift = num(kind) === 2 ? (day(first).w + 6) % 7 : day(first).w; return Math.floor((t - first + shift) / 7) + 1; },
  DAYS: (z, a) => Math.floor(num(z)) - Math.floor(num(a)), DATEDIF: (a, z, unit) => between(num(a), num(z), str(unit)), DAYS360: (a, z) => { const p = day(Math.floor(num(a))), q = day(Math.floor(num(z))); return (q.y - p.y) * 360 + (q.m - p.m) * 30 + (q.d === 31 && p.d > 29 ? 30 : q.d) - Math.min(30, p.d); },
  PMT: (rate, n, now, end = 0, first = 0) => { const r = num(rate), k = num(n), v = num(now), e = num(end); return r === 0 ? -(v + e) / k : -(v * (1 + r) ** k + e) * r / (((1 + r) ** k - 1) * (1 + r * num(first))); },
  FV: (rate, n, pay, now = 0, first = 0) => { const r = num(rate), k = num(n), p = num(pay), v = num(now); return r === 0 ? -(v + p * k) : -(v * (1 + r) ** k + p * (1 + r * num(first)) * ((1 + r) ** k - 1) / r); }, PV: (rate, n, pay, end = 0, first = 0) => { const r = num(rate), k = num(n), p = num(pay), e = num(end); return r === 0 ? -(e + p * k) : -(e + p * (1 + r * num(first)) * ((1 + r) ** k - 1) / r) / (1 + r) ** k; },
};

const kindOf = (good, broken = false) => (x, [a]) => { let v; try { v = a(x); if (v instanceof Area || Array.isArray(v)) v = v instanceof Area && v.top === v.bottom && v.left === v.right ? v.at(0, 0) : one(v, x); } catch (e) { if (!isError(e)) throw e; v = e; } return isError(v) ? broken && good(v) : good(v); };
const guarded = (good) => (x, [a, other]) => { try { const v = a(x); return v instanceof Area || !Array.isArray(v) ? one(v, x) ?? 0 : v; } catch (e) { if (isError(e) && good(e)) return other ? other(x) : null; throw e; } };
const every = (start, work) => (x, args) => { let v = start, any = false; through(x, args, (y, cell) => { if (isError(y)) throw y; if (y === null || cell && typeof y === 'string') return; any = true; v = work(v, bool(y)); }); return any ? v : fail('#VALUE!'); };

const TOTAL = { 1: 'AVERAGE', 2: 'COUNT', 3: 'COUNTA', 4: 'MAX', 5: 'MIN', 6: 'PRODUCT', 7: 'STDEV', 8: 'STDEVP', 9: 'SUM', 10: 'VAR', 11: 'VARP' };

// ---------- functions that look at their arguments themselves ----------
const MORE = {
  SUM: (x, a) => sum(numbers(x, a)), AVERAGE: (x, a) => mean(numbers(x, a)), PRODUCT: (x, a) => { const n = numbers(x, a); return n.length ? n.reduce((p, v) => p * v, 1) : 0; }, COUNT: (x, a) => { let n = 0; through(x, a, (v, cell) => { if (typeof v === 'number' || !cell && v !== null && !isError(v) && Number.isFinite(+v)) n++; }); return n; },
  COUNTA: (x, a) => { let n = 0; through(x, a, (v) => { if (v !== null) n++; }); return n; }, COUNTBLANK: (x, [a]) => { const v = asArea(a(x)); let n = v.high * v.wide; v.each((y) => { if (y !== null && y !== '') n--; }); return n; },
  MIN: (x, a) => least(numbers(x, a)), MAX: (x, a) => most(numbers(x, a)), SUMSQ: (x, a) => sum(numbers(x, a).map((v) => v * v)),
  MEDIAN: (x, a) => { const n = sorted(numbers(x, a)), i = n.length >> 1; return !n.length ? fail('#NUM!') : n.length % 2 ? n[i] : (n[i - 1] + n[i]) / 2; }, MODE: (x, a) => { const n = new Map(); for (const v of numbers(x, a)) n.set(v, (n.get(v) ?? 0) + 1); const [v, k] = [...n].reduce((m, e) => e[1] > m[1] ? e : m, [0, 1]); return k > 1 ? v : fail('#N/A'); },
  STDEV: (x, a) => Math.sqrt(spreadOf(numbers(x, a), 1)), STDEVP: (x, a) => Math.sqrt(spreadOf(numbers(x, a), 0)), VAR: (x, a) => spreadOf(numbers(x, a), 1), VARP: (x, a) => spreadOf(numbers(x, a), 0),
  LARGE: (x, [a, k]) => sorted(numbers(x, [a])).at(-Math.ceil(num(one(k(x), x))) || NaN) ?? fail('#NUM!'), SMALL: (x, [a, k]) => sorted(numbers(x, [a]))[Math.ceil(num(one(k(x), x))) - 1] ?? fail('#NUM!'),
  RANK: (x, [n, a, up]) => { const v = num(one(n(x), x)), all = numbers(x, [a]), low = up && num(one(up(x), x)) !== 0; return all.includes(v) ? 1 + all.filter((y) => low ? y < v : y > v).length : fail('#N/A'); },
  SUMIF: (x, [a, t, of]) => { const v = asArea(a(x)), to = of ? asArea(of(x)) : v; return sum(only(where(x, new Area(to.sheet, [to.top, to.left, to.top + v.high - 1, to.left + v.wide - 1]), [() => v, t]))); }, SUMIFS: (x, [of, ...t]) => sum(only(where(x, asArea(of(x)), t))), COUNTIF: (x, t) => counted(x, t), COUNTIFS: (x, t) => counted(x, t),
  AVERAGEIF: (x, [a, t, of]) => { const v = asArea(a(x)), to = of ? asArea(of(x)) : v; return mean(only(where(x, new Area(to.sheet, [to.top, to.left, to.top + v.high - 1, to.left + v.wide - 1]), [() => v, t]))); }, AVERAGEIFS: (x, [of, ...t]) => mean(only(where(x, asArea(of(x)), t))),
  MAXIFS: (x, [of, ...t]) => most(only(where(x, asArea(of(x)), t))), MINIFS: (x, [of, ...t]) => least(only(where(x, asArea(of(x)), t))),
  SUMPRODUCT: (x, a) => many(x, () => { const all = a.map((n) => { const v = n(x); return v instanceof Area ? v.rows : Array.isArray(v) ? v : [[v]]; }), [first] = all; if (all.some((v) => v.length !== first.length || v[0].length !== first[0].length)) fail('#VALUE!'); let n = 0; first.forEach((row, r) => row.forEach((_, c) => { let p = 1; for (const v of all) { const y = v[r][c]; if (isError(y)) throw y; p *= typeof y === 'number' ? y : 0; } n += p; })); return n; }),
  SUBTOTAL: (x, [k, ...a]) => {
    const kind = num(one(k(x), x)), work = MORE[TOTAL[kind % 100]] ?? fail('#VALUE!'), kept = (area) => ({ each(on) { area.each((v, r, c) => { if (!(area.sheet.hidden(r) && (kind > 100 || area.sheet.filtered)) && !/^SUBTOTAL\(/i.test(area.sheet.formula(r, c) ?? '')) on(v, r, c); }); } });
    return work(x, a.map((n) => () => { const area = asArea(n(x)); return Object.assign(new Area(area.sheet, [area.top, area.left, area.bottom, area.right]), kept(area)); }));
  },
  VLOOKUP: (x, [k, a, n, near]) => { const t = a(x), c = num(one(n(x), x)), wide = t instanceof Area ? t.wide : t[0].length; if (c < 1) fail('#VALUE!'); if (c > wide) fail('#REF!'); const i = looked(find(x, one(k(x), x), pick(t, 0, 1), near && !bool(one(near(x), x) ?? false) ? 0 : 1)); return one(pick(t, i + 1, Math.trunc(c)), x) ?? 0; },
  HLOOKUP: (x, [k, a, n, near]) => { const t = a(x), r = num(one(n(x), x)); if (r < 1) fail('#VALUE!'); if (r > (t instanceof Area ? t.high : t.length)) fail('#REF!'); const i = looked(find(x, one(k(x), x), pick(t, 1, 0), near && !bool(one(near(x), x) ?? false) ? 0 : 1)); return one(pick(t, Math.trunc(r), i + 1), x) ?? 0; },
  XLOOKUP: (x, [k, a, of, other, kind]) => { const from = a(x), to = of(x), m = kind ? num(one(kind(x), x)) : 0; if (m !== 0 && m !== 2) throw new Unknown('XLOOKUP'); const i = find(x, one(k(x), x), from, 0), upright = from instanceof Area ? from.wide === 1 : from.length > 1; if (i < 0) return other ? other(x) : fail('#N/A'); const v = pick(to, upright ? i + 1 : 0, upright ? 0 : i + 1); return (v instanceof Area ? v.high * v.wide > 1 : Array.isArray(v)) ? v : one(v, x) ?? 0; },
  LOOKUP: (x, [k, a, of]) => many(x, () => { const from = a(x), high = from instanceof Area ? from.high : from.length, wide = from instanceof Area ? from.wide : from[0].length, to = of ? of(x) : high >= wide ? pick(from, 0, wide) : pick(from, high, 0), line = of ? from : high >= wide ? pick(from, 0, 1) : pick(from, 1, 0), i = looked(find(x, one(k(x), x), line, 1)), upright = to instanceof Area ? to.wide === 1 : to.length > 1; return one(pick(to, upright ? i + 1 : 1, upright ? 1 : i + 1), x) ?? 0; }),
  MATCH: (x, [k, a, kind]) => looked(find(x, one(k(x), x), a(x), kind ? Math.sign(num(one(kind(x), x))) : 1)) + 1,
  INDEX: (x, [a, r, c]) => { const v = a(x), t = v instanceof Area || Array.isArray(v) ? v : [[v]], p = r ? Math.trunc(num(one(r(x), x))) : 0, q = c ? Math.trunc(num(one(c(x), x))) : undefined, flat = (t instanceof Area ? t.high : t.length) === 1; return q === undefined ? flat && p ? pick(t, 1, p) : pick(t, p, (t instanceof Area ? t.wide : t[0].length) === 1 ? 1 : 0) : pick(t, p || (flat ? 1 : 0), q); },
  CHOOSE: (x, [n, ...a]) => (a[Math.trunc(num(one(n(x), x))) - 1] ?? (() => fail('#VALUE!')))(x), ROW: (x, [a]) => a ? asArea(a(x)).top : x.row, COLUMN: (x, [a]) => a ? asArea(a(x)).left : x.col, ROWS: (x, [a]) => { const v = a(x); return v instanceof Area ? v.high : v.length; }, COLUMNS: (x, [a]) => { const v = a(x); return v instanceof Area ? v.wide : v[0].length; },
  IF: (x, [t, yes, no]) => { const v = t(x); if (x.many && (v instanceof Area || Array.isArray(v))) return spread(x, [v, yes?.(x) ?? true, no?.(x) ?? false], (c, a, b) => bool(c) ? a : b); return bool(one(v, x)) ? yes ? yes(x) : true : no ? no(x) : false; },
  IFS: (x, a) => { for (let i = 0; i + 1 < a.length; i += 2) if (bool(one(a[i](x), x))) return a[i + 1](x); return fail('#N/A'); }, SWITCH: (x, [k, ...a]) => { const v = one(k(x), x); let i = 0; for (; i + 1 < a.length; i += 2) if (order(v, one(a[i](x), x)) === 0) return a[i + 1](x); return i < a.length ? a[i](x) : fail('#N/A'); },
  AND: every(true, (a, b) => a && b), OR: every(false, (a, b) => a || b), XOR: every(false, (a, b) => a !== b), TRUE: () => true, FALSE: () => false, NA: () => fail('#N/A'), IFERROR: guarded(() => true), IFNA: guarded((e) => e.error === '#N/A'),
  ISERROR: kindOf(() => true, true), ISERR: kindOf((v) => isError(v) && v.error !== '#N/A', true), ISNA: kindOf((v) => isError(v) && v.error === '#N/A', true), ISBLANK: kindOf((v) => v === null), ISNUMBER: kindOf((v) => typeof v === 'number'), ISTEXT: kindOf((v) => typeof v === 'string'), ISNONTEXT: kindOf((v) => typeof v !== 'string', true), ISLOGICAL: kindOf((v) => typeof v === 'boolean'),
  CONCATENATE: (x, a) => a.map((n) => str(one(n(x), x))).join(''), CONCAT: (x, a) => { let s = ''; through(x, a, (v) => { s += str(v); }); return s; }, TEXTJOIN: (x, [by, skip, ...a]) => { const all = [], bare = bool(one(skip(x), x)); for (const n of a) { const v = n(x); if (bare || !(v instanceof Area)) through(x, [() => v], (y) => { if (!bare || str(y) !== '') all.push(str(y)); }); else for (const row of v.rows) for (const y of row) all.push(str(y)); } return all.join(str(one(by(x), x))); },
  TODAY: (x) => Math.floor(now(x)), NOW: (x) => now(x), DATE: (x, a) => { const [y, m, d] = a.map((n) => Math.trunc(num(one(n(x), x)))), n = serial(y < 1900 ? y + 1900 : y, m, d, x.old); return n < 0 ? fail('#NUM!') : n; }, YEAR: (x, [n]) => day(Math.floor(num(one(n(x), x))), x.old).y, MONTH: (x, [n]) => day(Math.floor(num(one(n(x), x))), x.old).m, DAY: (x, [n]) => day(Math.floor(num(one(n(x), x))), x.old).d,
  EDATE: (x, [n, by]) => { const [y, m, d] = month(one(n(x), x), Math.trunc(num(one(by(x), x))), x.old); return serial(y, m, d, x.old); }, EOMONTH: (x, [n, by]) => { const [y, m, , last] = month(one(n(x), x), Math.trunc(num(one(by(x), x))), x.old); return serial(y, m, last, x.old); },
  NETWORKDAYS: (x, [a, z, off]) => { let [from, to] = [a, z].map((n) => Math.floor(num(one(n(x), x)))), n = 0; const sign = from > to ? -1 : 1, no = new Set(off ? numbers(x, [off]) : []); if (sign < 0) [from, to] = [to, from]; if (to - from > 1e5) fail('#NUM!'); for (let d = from; d <= to; d++) if (!free(d) && !no.has(d)) n++; return n * sign; },
  WORKDAY: (x, [a, by, off]) => { let d = Math.floor(num(one(a(x), x))), n = Math.trunc(num(one(by(x), x))); const way = Math.sign(n), no = new Set(off ? numbers(x, [off]) : []); if (Math.abs(n) > 1e5) fail('#NUM!'); while (n !== 0) { d += way; if (!free(d) && !no.has(d)) n -= way; } return d; },
};
for (const [name, of] of Object.entries({ 'STDEV.S': 'STDEV', 'STDEV.P': 'STDEVP', 'VAR.S': 'VAR', 'VAR.P': 'VARP', 'RANK.EQ': 'RANK', 'MODE.SNGL': 'MODE' })) MORE[name] = MORE[of];
const counted = (x, t) => { const v = asArea(t[0](x)); if (t.length === 2) { const good = test(one(t[1](x), x)); let n = good(null) ? v.high * v.wide : 0; const blank = n > 0; v.each((y) => { if (y === null) return; if (blank) n--; if (good(y)) n++; }); return n; } return where(x, undefined, t).length; };
function many(x, work) { const was = x.many; x.many = true; try { return work(); } finally { x.many = was; } }

/** Those that came after Excel 2007 have this in front in a file. */
export const NEWER = /^(CONCAT|IFS|SWITCH|TEXTJOIN|MAXIFS|MINIFS|IFNA|XOR|DAYS|XLOOKUP|UNICHAR|UNICODE|CEILING\.MATH|FLOOR\.MATH|STDEV\.[SP]|VAR\.[SP]|RANK\.EQ|MODE\.SNGL)$/i;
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
    for (let op; (op = all[i]?.sign) && LEVEL[op] > level;) { i++; const work = DO[op], a = left, b = expression(LEVEL[op]); left = (x) => { const p = a(x), q = b(x); return x.many || p instanceof Area || q instanceof Area || Array.isArray(p) || Array.isArray(q) ? spread(x, [p, q], work) : work(p, q); }; }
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
    const args = [], work = MORE[name], single = ONE[name];
    must('(');
    if (is(')')) i++; else for (;;) { args.push(is(',') || is(')') ? () => null : expression()); if (is(')')) { i++; break; } must(','); }
    if (/^(TODAY|NOW)$/.test(name)) volatile = true;
    if (work) return (x) => work(x, args);
    if (!single) return later(name);
    return (x) => spread(x, args.map((a) => a(x)), single);
  }
  const run = expression();
  if (i < all.length) throw new (is(':') || is(',') || is('(') ? Unknown : Wrong)(text);
  if (unknown !== undefined) throw new Unknown(unknown);
  return { run, refs, volatile, row, col };
}

/** What a formula gives in a cell. x: { row, col, old: days are counted from 1904, lists: a Map for one round of work }. */
export function result(made, x) {
  try {
    let v = made.run(Object.assign(x, { many: false }));
    if (v instanceof Area || Array.isArray(v)) v = one(v, x);
    if (isError(v)) return v;
    return v === null || v === undefined ? 0 : typeof v === 'number' ? Number.isFinite(v) ? v : failure('#NUM!') : v;
  } catch (e) { if (isError(e)) return e; if (e instanceof RangeError) return failure('#VALUE!'); throw e; }
}
