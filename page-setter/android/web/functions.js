// The values of a sheet and the functions of its formulas, which take and give what those of Excel do. How a formula is read stands in formula.js.
import { day, isDate, plain, round, serial, show, typed } from './numbers.js';

const HIGH = 1048576, WIDE = 16384, LARGE = 500000, FEW = 30;                 // more cells than LARGE are not taken one by one; so few are looked through quicker than learnt

/** What only Excel can work out. */
export class Unknown extends Error {}
export const failure = (error) => ({ error });
export const fail = (error) => { throw failure(error); };
export const isError = (v) => v !== null && typeof v === 'object' && v.error !== undefined;
/** What this gives, with an error as a value. */
export const caught = (work) => { try { return work(); } catch (e) { if (isError(e)) return e; throw e; } };

// ---------- values ----------
/** The cells between two corners of a sheet. */
export class Area {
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
export const bool = (v) => typeof v === 'boolean' ? v : typeof v === 'string' ? /^true$/i.test(v) || !/^false$/i.test(v) && fail('#VALUE!') : num(v) !== 0;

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
export const DO = {
  '+': (a, b) => near(num(a) + num(b), num(a)), '-': (a, b) => near(num(a) - num(b), num(a)), '*': (a, b) => num(a) * num(b), '/': (a, b) => num(b) === 0 ? fail('#DIV/0!') : num(a) / num(b), '^': (a, b) => finite(num(a) ** num(b)), '&': (a, b) => str(a) + str(b),
  '=': (a, b) => order(a, b) === 0, '<>': (a, b) => order(a, b) !== 0, '<': (a, b) => order(a, b) < 0, '>': (a, b) => order(a, b) > 0, '<=': (a, b) => order(a, b) <= 0, '>=': (a, b) => order(a, b) >= 0,
};
const finite = (v) => Number.isFinite(v) ? v : fail('#NUM!');

/** One value: of an area the cell in the row or column of the formula. */
export function one(v, x) {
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
export function lots(x, v) {
  if (Array.isArray(v)) return v.length > 1 || v[0].length > 1;
  if (!x.many || !(v instanceof Area) || v.top === v.bottom && v.left === v.right) return false;
  if (x.many !== 'inside') x.needed = true;
  return true;
}
const MISSING = failure('#N/A');
/** Does something with single values, and where there are lots with all of them, one beside the other. errors: work looks at errors itself. */
export function spread(x, values, work, errors = false) {
  const rows = values.map((v) => v !== undefined && lots(x, v) ? v.rows ?? v : undefined), many = rows.some(Boolean), own = values.map((v, i) => v === undefined || rows[i] ? undefined : errors || many ? caught(() => one(v, x)) : one(v, x));
  if (!many) return work(...own);
  const high = Math.max(...rows.map((v) => v?.length ?? 1)), wide = Math.max(...rows.map((v) => v?.[0].length ?? 1));
  const at = (v, r, c) => { const row = v[v.length === 1 ? 0 : r], y = (row === undefined ? undefined : row[row.length === 1 ? 0 : c]) ?? (row === undefined || row.length > 1 && c >= row.length ? MISSING : null); if (!errors && isError(y)) throw y; return y; };
  const cell = (r, c) => { const y = work(...own.map((v, i) => { if (rows[i]) return at(rows[i], r, c); if (!errors && isError(v)) throw v; return v; })); return y instanceof Area || Array.isArray(y) ? one(y, x) : y; };
  return Object.assign(Array.from({ length: high }, (_, r) => Array.from({ length: wide }, (_, c) => caught(() => cell(r, c)))), { more: Math.max(...rows.map((v) => v?.more ?? 0)) });
}
/** Works with single values of some arguments, in a formula for many with all of them. */
export const each = (x, args, work) => spread(x, args.map((a) => a?.(x)), work);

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

export const asArea = (v) => v instanceof Area ? v : fail('#VALUE!');
/** An area that is only known while a formula is worked out: its cells have to be ready. */
export const reached = (x, a) => { x.reach?.(a); return a; };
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
/** The values of an area at the places where all tests are true: SUMIFS and its kind. pairs: an area, and what it is to be. The sum for one department may stand in a thousand rows: it is looked for once. */
function where(x, of, pairs) {
  const name = '\n' + JSON.stringify([of, ...pairs.flat()].map((v) => v instanceof Area ? [v.sheet.name, v.top, v.left, v.bottom, v.right] : v)), known = x.lists.get(name) ?? filtered(x, of, pairs);
  x.lists.set(name, known);
  return known;
}
function filtered(x, of, pairs) {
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
/** The days of a week without work, from Sunday on. kind: 1 to 7 are two days, 11 to 17 one, or seven of 0 and 1 from Monday on. */
function weekend(kind) {
  if (typeof kind === 'string' && /^[01]{7}$/.test(kind)) return kind === '1111111' ? fail('#VALUE!') : [6, 0, 1, 2, 3, 4, 5].map((i) => kind[i] === '1');
  const k = Math.trunc(num(kind)), days = k > 0 && k < 8 ? [(k + 5) % 7, (k + 6) % 7] : k > 10 && k < 18 ? [k - 11] : fail('#NUM!');
  return [0, 1, 2, 3, 4, 5, 6].map((w) => days.includes(w));
}
/** Works with the days without work: work(whether a day is one, how many a week has, the days off besides). */
const working = (x, kind, off, work) => { const week = weekend(kind), days = new Set(off ? numbers(x, [off]).map(dated) : []); return work((n) => week[(n + (x.old ? 1468 : 6)) % 7], week.filter(Boolean).length, days); };
/** How many days of work there are from one day to another. */
const workdays = (x, a, z, kind, off) => working(x, kind, off, (free, few, days) => each(x, [a, z], (...v) => {
  const [p, q] = v.map(dated), from = Math.min(p, q), to = Math.max(p, q), more = (to - from + 1) % 7;
  let n = (to - from + 1 - more) / 7 * (7 - few);
  for (let d = to; d > to - more; d--) if (!free(d)) n++;
  for (const d of days) if (d >= from && d <= to && !free(d)) n--;
  return p > q ? -n : n;
}));
/** The day so many days of work after another one. */
const workday = (x, a, by, kind, off) => working(x, kind, off, (free, few, days) => each(x, [a, by], (a, by) => { let d = dated(a), n = Math.trunc(num(by)); const way = Math.sign(n); while (n !== 0) { d = dated(d + way); if (!free(d) && !days.has(d)) n -= way; } return d; }));
/** How many years lie between two days. kind: 0 months of 30 days, 1 the days as they are, 2 a year of 360 days, 3 one of 365, 4 months of 30 days as in Europe. */
function years(from, to, kind) {
  if (from > to) [from, to] = [to, from];
  const a = day(from), b = day(to), leap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0), over = (n) => day(n).m === 2 && day(n + 1).m === 3;
  if (kind === 2 || kind === 3) return (to - from) / (kind === 2 ? 360 : 365);
  if (kind === 1) {
    if (b.y > a.y + 1 || b.y === a.y + 1 && (b.m > a.m || b.m === a.m && b.d > a.d)) return (to - from) / ((serial(b.y + 1, 1, 1) - serial(a.y, 1, 1)) / (b.y - a.y + 1));
    return (to - from) / ([a.y, b.y].some((y) => leap(y) && from <= serial(y, 2, 29) && to >= serial(y, 2, 29)) ? 366 : 365);
  }
  if (kind !== 0 && kind !== 4) fail('#NUM!');
  let p = Math.min(30, a.d), q = b.d;
  if (kind === 4) q = Math.min(30, q); else if (over(from)) { p = 30; if (over(to)) q = 30; } else if (p === 30) q = Math.min(30, q);
  return ((b.y - a.y) * 360 + (b.m - a.m) * 30 + q - p) / 360;
}
/** The day a week begins with, 0 for Sunday, as WEEKDAY and WEEKNUM are told it. */
const begins = (v) => { const k = Math.trunc(num(v)); return k === 1 ? 0 : k === 2 ? 1 : k > 10 && k < 18 ? (k - 10) % 7 : fail('#NUM!'); };
/** The number of a week that begins on Monday; the first one of a year has its first Thursday. */
const week = (n) => { const { w } = day(n), thursday = n - (w + 6) % 7 + 3; return Math.floor((thursday - serial(day(thursday).y, 1, 1)) / 7) + 1; };

/** A number with fewer places, all rounded away from 0 or towards it. It has 15 digits, there is nothing to round beyond them. */
const cutTo = (v, places, way) => { const n = num(v), d = Math.trunc(num(places)), by = 10 ** d; return !n || d >= 15 - Math.floor(Math.log10(Math.abs(n))) ? n : Math.sign(n) * +(way(+(Math.abs(n) * by).toPrecision(15)) / by).toPrecision(15) || 0; };
const steps = (n, s, way) => s === 0 ? 0 : +(way(+(n / s).toPrecision(15)) * s).toPrecision(15);
const same = (n, s, way) => num(n) > 0 && num(s) < 0 ? fail('#NUM!') : steps(num(n), num(s), way);
const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
/** The letters of Windows that have a number of their own in CHAR and CODE. */
const ANSI = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 256 }, (_, i) => i));

/** Where something stands in a text, from a letter on. */
const found = (t, from, look) => { const s = str(t), a = Math.trunc(num(from)) - 1, i = a < 0 || a > s.length ? -1 : look(s.slice(a)); return i < 0 ? fail('#VALUE!') : a + i + 1; };

// ---------- money ----------
/** What is paid each time, and what a sum has grown to. first: paid at the beginning of each time. */
const paid = (r, n, now, end = 0, first = 0) => r === 0 ? -(now + end) / n : -(now * (1 + r) ** n + end) * r / (((1 + r) ** n - 1) * (first ? 1 + r : 1));
const grown = (r, n, pay, now = 0, first = 0) => r === 0 ? -(now + pay * n) : -(now * (1 + r) ** n + pay * (first ? 1 + r : 1) * ((1 + r) ** n - 1) / r);
/** The interest in one payment. */
const interest = (r, k, n, now, end = 0, first = 0) => { if (k < 1 || k >= n + 1) fail('#NUM!'); const pay = paid(r, n, now, end, first); return r * (!first ? grown(r, k - 1, pay, now) : k === 1 ? 0 : grown(r, k - 2, pay, now, 1) - pay); };
/** The interest, or what is paid back besides, of several payments. */
const together = (part) => (r, n, now, from, to, first) => { if (r <= 0 || n <= 0 || now <= 0 || from < 1 || to < from || to > n) fail('#NUM!'); let all = 0; for (let k = Math.ceil(from); k <= to; k++) all += part(r, k, n, now, 0, first); return all; };
/** The rate at which this is 0: from a guess on, or else where its sign changes. */
function rate(of, guess = 0.1) {
  let r = guess;
  for (let i = 0; i < 50; i++) { const v = of(r), next = r - v * 1e-6 / (of(r + 1e-6) - v); if (v === 0 || Math.abs(next - r) < 1e-12) return next || r; if (!Number.isFinite(next) || next <= -1) break; r = next; }
  for (let a = -0.99, z = -0.98; z < 100; a = z, z += Math.max(0.01, z / 10)) if (of(a) * of(z) <= 0) { for (let i = 0; i < 60; i++) { const m = (a + z) / 2; if (of(a) * of(m) <= 0) z = m; else a = m; } return (a + z) / 2; }
  return fail('#NUM!');
}
/** The sum of payments of today's worth. */
const worth = (all, when = (i) => i) => (r) => all.reduce((n, v, i) => n + v / (1 + r) ** when(i), 0);
/** A function of numbers only. */
const calc = (work) => (...v) => finite(work(...v.map(num)));

// ---------- functions of single values ----------
export const ONE = {
  ABS: (n) => Math.abs(num(n)), SIGN: (n) => Math.sign(num(n)), INT: (n) => Math.floor(num(n)), SQRT: (n) => num(n) < 0 ? fail('#NUM!') : Math.sqrt(num(n)), EXP: (n) => finite(Math.exp(num(n))), LN: (n) => num(n) <= 0 ? fail('#NUM!') : Math.log(num(n)), LOG10: (n) => num(n) <= 0 ? fail('#NUM!') : Math.log10(num(n)),
  LOG: (n, b = 10) => num(n) <= 0 || num(b) <= 0 ? fail('#NUM!') : +(Math.log(num(n)) / Math.log(num(b))).toPrecision(15), POWER: (a, b) => DO['^'](a, b), PI: () => Math.PI, SIN: calc(Math.sin), COS: calc(Math.cos), TAN: calc(Math.tan), ASIN: calc(Math.asin), ACOS: calc(Math.acos), ATAN: calc(Math.atan), ATAN2: calc((x, y) => x === 0 && y === 0 ? fail('#DIV/0!') : Math.atan2(y, x)), SINH: calc(Math.sinh), COSH: calc(Math.cosh), TANH: calc(Math.tanh), RADIANS: (n) => num(n) * Math.PI / 180, DEGREES: (n) => num(n) * 180 / Math.PI,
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
  VALUE: (t) => typeof t === 'boolean' || typeof t === 'string' && t.trim() === '' ? fail('#VALUE!') : num(t), TEXT: (v, f) => { const code = str(f); return show(typeof v === 'string' && (code.includes('@') || v.trim() === '' || Number.isNaN(+v)) ? v : num(v), code).text; }, FIXED: (n, d = 2, plainly = false) => { const k = Math.trunc(num(d)); return k > 127 ? fail('#VALUE!') : show(round(num(n), k), (bool(plainly) ? '0' : '#,##0') + (k > 0 ? '.' + '0'.repeat(k) : '')).text; },
  DATEVALUE: (t) => { const [v, f] = typed(str(t)); return f && isDate(f) ? Math.floor(v) : fail('#VALUE!'); }, TIMEVALUE: (t) => { const [v, f] = typed(str(t)); return f && isDate(f) ? v % 1 : fail('#VALUE!'); },
  TIME: (...v) => { const [h, m, s] = v.map((n) => Math.trunc(num(n))), n = (h * 3600 + m * 60 + s) / 86400; return n < 0 || Math.max(h, m, s) > 32767 ? fail('#NUM!') : n % 1; }, HOUR: (n) => clock(num(n))[0], MINUTE: (n) => clock(num(n))[1], SECOND: (n) => clock(num(n))[2],
  YEARFRAC: (a, z, kind = 0) => years(dated(a), dated(z), Math.trunc(num(kind))), WEEKDAY: (n, kind = 1) => { const { w } = day(dated(n)); return Math.trunc(num(kind)) === 3 ? (w + 6) % 7 : (w + 7 - begins(kind)) % 7 + 1; },
  WEEKNUM: (n, kind = 1) => { const t = dated(n), first = serial(day(t).y, 1, 1); return Math.trunc(num(kind)) === 21 ? week(t) : Math.floor((t - first + (day(first).w + 7 - begins(kind)) % 7) / 7) + 1; }, ISOWEEKNUM: (n) => week(dated(n)),
  DAYS: (z, a) => Math.floor(num(z)) - Math.floor(num(a)), DATEDIF: (a, z, unit) => between(num(a), num(z), str(unit)), 
  DAYS360: (a, z, euro = false) => { const from = dated(a), p = day(from), q = day(dated(z)), d = p.d === 31 || !bool(euro) && p.m === 2 && day(from + 1).m === 3 ? 30 : p.d; return (q.y - p.y) * 360 + (q.m - p.m) * 30 + (q.d === 31 && (bool(euro) || d === 30) ? 30 : q.d) - d; },
  FACT: (n) => { const k = Math.trunc(num(n)); return k < 0 || k > 170 ? fail('#NUM!') : Array.from({ length: k }, (_, i) => i + 1).reduce((p, v) => p * v, 1); }, COMBIN: calc((n, k) => { n = Math.trunc(n); k = Math.trunc(k); if (k < 0 || k > n) return NaN; let c = 1; for (let i = 1; i <= Math.min(k, n - k); i++) c = c * (n - i + 1) / i; return Math.round(c); }), PERMUT: calc((n, k) => { n = Math.trunc(n); k = Math.trunc(k); if (k < 0 || k > n) return NaN; let c = 1; for (let i = 0; i < k; i++) c *= n - i; return c; }),
  ROMAN: (n, kind = 0) => { let k = Math.trunc(num(n)), s = ''; if (num(kind) !== 0) throw new Unknown('ROMAN'); if (k < 0 || k > 3999) fail('#VALUE!'); for (const [v, t] of ROMAN) for (; k >= v; k -= v) s += t; return s; },
  PMT: calc(paid), FV: calc(grown), PV: calc((r, n, pay, end = 0, first = 0) => r === 0 ? -(end + pay * n) : -(end + pay * (first ? 1 + r : 1) * ((1 + r) ** n - 1) / r) / (1 + r) ** n), IPMT: calc(interest), PPMT: calc((r, k, n, now, end = 0, first = 0) => paid(r, n, now, end, first) - interest(r, k, n, now, end, first)),
  NPER: calc((r, pay, now, end = 0, first = 0) => { if (r === 0) return -(now + end) / pay; const p = pay * (first ? 1 + r : 1); return Math.log((p - end * r) / (p + now * r)) / Math.log(1 + r); }), RATE: calc((n, pay, now, end = 0, first = 0, guess = 0.1) => rate((r) => end - grown(r, n, pay, now, first), guess)),
  CUMIPMT: calc(together(interest)), CUMPRINC: calc(together((r, k, n, now, end, first) => paid(r, n, now, 0, first) - interest(r, k, n, now, 0, first))), SLN: calc((cost, rest, n) => n === 0 ? fail('#DIV/0!') : (cost - rest) / n), SYD: calc((cost, rest, n, k) => k < 1 || k > n ? NaN : (cost - rest) * (n - k + 1) * 2 / (n * (n + 1))),
  DB: calc((cost, rest, n, k, months = 12) => { if (cost < 0 || rest < 0 || n <= 0 || k < 1 || k > n + 1) return NaN; const r = round(1 - (rest / cost) ** (1 / n), 3); let gone = cost * r * months / 12; if (k === 1) return gone; let v = gone; for (let i = 2; i <= Math.min(k, n); i++) { v = (cost - gone) * r; gone += v; } return k > n ? (cost - gone) * r * (12 - months) / 12 : v; }),
  DDB: calc((cost, rest, n, k, by = 2) => { if (cost < 0 || rest < 0 || n <= 0 || k < 1 || k > n || by <= 0) return NaN; let left = cost, v = 0; for (let i = 1; i <= k; i++) { v = Math.max(0, Math.min(left * Math.min(1, by / n), left - rest)); left -= v; } return v; }),
  EFFECT: calc((r, n) => r <= 0 || n < 1 ? NaN : (1 + r / Math.trunc(n)) ** Math.trunc(n) - 1), NOMINAL: calc((r, n) => r <= 0 || n < 1 ? NaN : Math.trunc(n) * ((1 + r) ** (1 / Math.trunc(n)) - 1)),
  YEAR: (n) => day(dated(n)).y, MONTH: (n) => day(dated(n)).m, DAY: (n) => day(dated(n)).d,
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

/** The functions that SUBTOTAL and AGGREGATE know by a number; those from the 12th on only AGGREGATE. */
const TOTAL = ['', 'AVERAGE', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'PRODUCT', 'STDEV', 'STDEVP', 'SUM', 'VAR', 'VARP', 'MEDIAN', 'MODE', 'LARGE', 'SMALL', 'PERCENTILE', 'QUARTILE', 'PERCENTILE.EXC', 'QUARTILE.EXC'];
/** The same argument without some of its values: out(value, sheet, row, column) tells which. */
const without = (x, a, out) => () => {
  const v = a(x);
  if (!(v instanceof Area)) return Array.isArray(v) ? v.map((row) => row.map((y) => out(y) ? null : y)) : v;
  return Object.assign(new Area(v.sheet, [v.top, v.left, v.bottom, v.right]), { each: (work) => v.each((y, r, c) => { if (!out(y, v.sheet, r, c)) work(y, r, c); }) });
};
/** Whether a cell holds a sum of parts itself, which is not counted twice. */
const partly = (sheet, r, c) => /^(SUBTOTAL|(_xlfn\.)?AGGREGATE)\(/i.test(sheet?.formula(r, c) ?? '');

/** What AVERAGEA and its kind count: TRUE is 1, a text in a cell 0. */
const counted = (x, args) => { const all = []; through(x, args, (v, cell, times) => { if (isError(v)) throw v; if (v === null) return; if (times > 1) throw new Unknown('area'); all.push(cell && typeof v === 'string' ? 0 : num(v)); }); return all; };
/** The value below which a part of all numbers lies. out: without the least and the largest one. */
const below = (all, k, out) => { const p = out ? k * (all.length + 1) - 1 : k * (all.length - 1), i = Math.floor(p); return p < 0 || p > all.length - 1 || !all.length ? fail('#NUM!') : all[i] + (p - i) * ((all[i + 1] ?? all[i]) - all[i]); };
const share = (out, parts) => (x, [a, k]) => { const all = sorted(numbers(x, [a])); return each(x, [k], (k) => below(all, parts ? Math.trunc(num(k)) / parts : num(k), out)); };
/** The numbers of two areas that stand at the same places: how many, their means, and the sums of the squares and products of what they differ from them. */
function beside2(x, a, b) {
  const [p, q] = [a, b].map((n) => list(n(x)));
  if (size(p)[0] * size(p)[1] !== size(q)[0] * size(q)[1]) fail('#N/A');
  const [u, v] = [p, q].map((n) => (n instanceof Area ? n.rows : n).flat()), all = [];
  u.forEach((y, i) => { const z = v[i] ?? null; for (const e of [y, z]) if (isError(e)) throw e; if (typeof y === 'number' && typeof z === 'number') all.push([y, z]); });
  if (!all.length) fail('#DIV/0!');
  const n = all.length, m = sum(all.map(([y]) => y)) / n, k = sum(all.map(([, z]) => z)) / n;
  return { n, m, k, aa: sum(all.map(([y]) => (y - m) ** 2)), bb: sum(all.map(([, z]) => (z - k) ** 2)), ab: sum(all.map(([y, z]) => (y - m) * (z - k))) };
}
const slope = ({ ab, bb }) => bb === 0 ? fail('#DIV/0!') : ab / bb;                                          // the first area depends on the second one
const alike = (x, [a, b]) => { const { aa, bb, ab } = beside2(x, a, b); return aa * bb === 0 ? fail('#DIV/0!') : ab / Math.sqrt(aa * bb); };
/** All values of an argument, as rows. */
const table = (x, a) => { const v = list(a(x)); return v instanceof Area ? v.rows : v; };
/** Sorts numbers before texts before TRUE and FALSE, then errors; empty ones stay at the end. */
const place = (a, b, way) => { const last = (v) => v === null ? 2 : isError(v) ? 1 : 0, d = last(a) - last(b); return d || last(a) ? d : order(a, b) * way; };
const ways = (v) => { const k = num(v); return k === 1 || k === -1 ? k : fail('#VALUE!'); };
/** Where XLOOKUP and XMATCH find something. kind: 0 the same, -1 or else the next smaller one, 1 the next larger one, 2 with * and ?; back: from the end on. */
function seek(x, key, v, kind, back) {
  if (isError(key)) throw key;
  if (!back && (kind === 2 || kind === 0 && !(typeof key === 'string' && /[*?~]/.test(key)))) return find(x, key, v, 0);
  if (![-1, 0, 1, 2].includes(kind)) fail('#VALUE!');
  const [high, wide] = size(v), many = Math.max(high, wide), at = (i) => v instanceof Area ? high > 1 ? v.at(i, 0) : v.at(0, i) : high > 1 ? v[i][0] : v[0][i], like = kind === 2 && typeof key === 'string' ? new RegExp('^' + pattern(key) + '$', 'isu') : undefined;
  let best = -1;
  for (let n = 0, all = Math.min(many, v instanceof Area && high > 1 ? v.sheet.last - v.top + 1 : many); n < all; n++) {
    const i = back ? all - 1 - n : n, y = at(i);
    if (y === null || isError(y) || typeof y !== typeof (key ?? 0)) continue;
    const d = order(y, key ?? 0);
    if (d === 0 || like?.test(y)) return i;
    if (Math.abs(kind) === 1 && Math.sign(d) === kind && (best < 0 || order(y, at(best)) * kind < 0)) best = i;
  }
  return best;
}

// ---------- functions that look at their arguments themselves ----------
/** An area or a list, how many rows and columns it has. */
const list = (v) => v instanceof Area || Array.isArray(v) ? v : [[v]], size = (v) => v instanceof Area ? [v.high, v.wide] : [v.length + (v.more ?? 0), v[0].length];
export const MORE = {
  SUM: (x, a) => sum(numbers(x, a, none)), AVERAGE: (x, a) => mean(numbers(x, a)), PRODUCT: (x, a) => { const n = numbers(x, a); return n.length ? n.reduce((p, v) => p * v, 1) : 0; }, COUNT: (x, a) => { let n = 0; through(x, a, (v, cell, times) => { if (typeof v === 'number' || !cell && v !== null && !isError(v) && Number.isFinite(+v)) n += times; }); return n; },
  COUNTA: (x, a) => { let n = 0; through(x, a, (v, cell, times) => { if (v !== null) n += times; }); return n; }, COUNTBLANK: (x, [a]) => { const v = asArea(a(x)); let n = v.high * v.wide; v.each((y) => { if (y !== null && y !== '') n--; }); return n; },
  MIN: (x, a) => least(numbers(x, a, any)), MAX: (x, a) => most(numbers(x, a, any)), SUMSQ: (x, a) => sum(numbers(x, a, none).map((v) => v * v)),
  MEDIAN: (x, a) => { const n = sorted(numbers(x, a)), i = n.length >> 1; return !n.length ? fail('#NUM!') : n.length % 2 ? n[i] : (n[i - 1] + n[i]) / 2; }, MODE: (x, a) => { const n = new Map(); for (const v of numbers(x, a)) n.set(v, (n.get(v) ?? 0) + 1); const [v, k] = [...n].reduce((m, e) => e[1] > m[1] ? e : m, [0, 1]); return k > 1 ? v : fail('#N/A'); },
  STDEV: (x, a) => Math.sqrt(spreadOf(numbers(x, a), 1)), STDEVP: (x, a) => Math.sqrt(spreadOf(numbers(x, a), 0)), VAR: (x, a) => spreadOf(numbers(x, a), 1), VARP: (x, a) => spreadOf(numbers(x, a), 0),
  LARGE: (x, [a, k]) => { const all = sorted(numbers(x, [a])); return each(x, [k], (k) => all[all.length - Math.ceil(num(k))] ?? fail('#NUM!')); }, SMALL: (x, [a, k]) => { const all = sorted(numbers(x, [a])); return each(x, [k], (k) => all[Math.ceil(num(k)) - 1] ?? fail('#NUM!')); },
  RANK: (x, [n, a, up]) => { const all = numbers(x, [a]); return each(x, [n, up], (n, up = 0) => { const v = num(n), low = num(up) !== 0; return all.includes(v) ? 1 + all.filter((y) => low ? y < v : y > v).length : fail('#N/A'); }); },
  'RANK.AVG': (x, [n, a, up]) => { const all = numbers(x, [a]); return each(x, [n, up], (n, up = 0) => { const v = num(n), low = num(up) !== 0, same = all.filter((y) => y === v).length; return same ? all.filter((y) => low ? y < v : y > v).length + (same + 1) / 2 : fail('#N/A'); }); },
  AVERAGEA: (x, a) => mean(counted(x, a)), MAXA: (x, a) => most(counted(x, a)), MINA: (x, a) => least(counted(x, a)), DEVSQ: (x, a) => { const n = numbers(x, a), m = mean(n); return sum(n.map((v) => (v - m) ** 2)); }, AVEDEV: (x, a) => { const n = numbers(x, a), m = mean(n); return mean(n.map((v) => Math.abs(v - m))); },
  GEOMEAN: (x, a) => { const n = numbers(x, a); return !n.length || n.some((v) => v <= 0) ? fail('#NUM!') : Math.exp(mean(n.map(Math.log))); }, HARMEAN: (x, a) => { const n = numbers(x, a); return !n.length || n.some((v) => v <= 0) ? fail('#NUM!') : n.length / sum(n.map((v) => 1 / v)); },
  PERCENTILE: share(false), QUARTILE: share(false, 4), 'PERCENTILE.EXC': share(true), 'QUARTILE.EXC': share(true, 4),
  PERCENTRANK: (x, [a, k, places]) => { const all = sorted(numbers(x, [a])); return each(x, [k, places], (k, places = 3) => { const v = num(k), i = all.findIndex((y) => y >= v), by = 10 ** Math.trunc(num(places)); if (i < 0 || v < all[0]) fail('#N/A'); const p = all.length === 1 ? 1 : (all[i] === v ? i : i - 1 + (v - all[i - 1]) / (all[i] - all[i - 1])) / (all.length - 1); return Math.floor(+(p * by).toPrecision(14)) / by; }); },
  CORREL: alike, PEARSON: alike, RSQ: (x, a) => alike(x, a) ** 2, COVAR: (x, [a, b]) => { const { n, ab } = beside2(x, a, b); return ab / n; }, 'COVARIANCE.S': (x, [a, b]) => { const { n, ab } = beside2(x, a, b); return n < 2 ? fail('#DIV/0!') : ab / (n - 1); }, SLOPE: (x, [a, b]) => slope(beside2(x, a, b)), INTERCEPT: (x, [a, b]) => { const s = beside2(x, a, b); return s.m - slope(s) * s.k; },
  FORECAST: (x, [v, a, b]) => { const s = beside2(x, a, b), by = slope(s); return each(x, [v], (v) => s.m + by * (num(v) - s.k)); }, FREQUENCY: (x, [a, b]) => { const all = numbers(x, [a]), ends = numbers(x, [b]), order = ends.map((_, i) => i).sort((p, q) => ends[p] - ends[q]), n = Array(ends.length + 1).fill(0); for (const v of all) { const i = order.find((i) => v <= ends[i]); n[i ?? ends.length]++; } return n.map((v) => [v]); },
  GCD: (x, a) => numbers(x, a).reduce((p, v) => { let q = Math.trunc(v); if (q < 0) fail('#NUM!'); while (q) [p, q] = [q, p % q]; return p; }, 0), LCM: (x, a) => numbers(x, a).reduce((p, v) => { const n = Math.trunc(v); if (n < 0) fail('#NUM!'); let [a, b] = [p, n]; while (b) [a, b] = [b, a % b]; return n === 0 ? 0 : p / a * n; }, 1),
  NPV: (x, [r, ...a]) => { const all = numbers(x, a); return each(x, [r], (r) => num(r) === -1 ? fail('#DIV/0!') : worth(all, (i) => i + 1)(num(r))); }, IRR: (x, [a, guess]) => { const all = numbers(x, [a]); if (!all.some((v) => v > 0) || !all.some((v) => v < 0)) fail('#NUM!'); return rate(worth(all), guess ? num(one(guess(x), x)) : 0.1); },
  XNPV: (x, [r, a, days]) => { const all = numbers(x, [a]), when = numbers(x, [days]).map(dated); return all.length !== when.length ? fail('#NUM!') : worth(all, (i) => (when[i] - when[0]) / 365)(num(one(r(x), x))); }, XIRR: (x, [a, days, guess]) => { const all = numbers(x, [a]), when = numbers(x, [days]).map(dated); if (all.length !== when.length || !all.some((v) => v > 0) || !all.some((v) => v < 0)) fail('#NUM!'); return rate(worth(all, (i) => (when[i] - when[0]) / 365), guess ? num(one(guess(x), x)) : 0.1); },
  SUMIF: (x, a) => tested(x, beside(x, a), a.slice(0, 2), (all) => sum(only(all))), SUMIFS: (x, [of, ...a]) => tested(x, asArea(of(x)), a, (all) => sum(only(all))), AVERAGEIF: (x, a) => tested(x, beside(x, a), a.slice(0, 2), (all) => mean(only(all))), AVERAGEIFS: (x, [of, ...a]) => tested(x, asArea(of(x)), a, (all) => mean(only(all))),
  MAXIFS: (x, [of, ...a]) => tested(x, asArea(of(x)), a, (all) => most(only(all))), MINIFS: (x, [of, ...a]) => tested(x, asArea(of(x)), a, (all) => least(only(all))), COUNTIFS: (x, a) => tested(x, undefined, a, (all) => all.length + all.more),
  COUNTIF: (x, [a, t]) => { const v = asArea(a(x)); return each(x, [t], (t) => { const some = rowsOf(x, v, t), good = test(t), blank = good(null); if (some) return some.length; let n = blank ? v.high * v.wide : 0; v.each((y) => { if (blank) n--; if (good(y)) n++; }); return n; }); },
  SUMPRODUCT: (x, a) => { const all = a.map((n) => { const v = n(x); return v instanceof Area ? v.rows : Array.isArray(v) ? v : [[v]]; }), [first] = all, { more = 0 } = first; if (all.some((v) => v.length !== first.length || v[0].length !== first[0].length || (v.more ?? 0) !== more)) fail('#VALUE!'); let n = 0; first.forEach((row, r) => row.forEach((_, c) => { let p = 1; for (const v of all) { const y = v[r][c]; if (isError(y)) throw y; p *= typeof y === 'number' ? y : 0; } n += r === first.length - 1 ? p * (1 + more) : p; })); return n; },
  SUBTOTAL: (x, [k, ...a]) => { const kind = Math.trunc(num(one(k(x), x))), work = MORE[TOTAL[kind % 100 < 12 ? kind % 100 : 0]] ?? fail('#VALUE!'); return work(x, a.map((n) => without(x, () => asArea(n(x)), (_, sheet, r, c) => sheet.hidden(r) && (kind > 100 || sheet.filtered) || partly(sheet, r, c)))); },
  AGGREGATE: (x, [k, how, ...a]) => {
    const kind = Math.trunc(num(one(k(x), x))), skip = Math.trunc(num(one(how(x), x))), work = MORE[TOTAL[kind]] ?? fail('#VALUE!'), out = (v, sheet, r, c) => [2, 3, 6, 7].includes(skip) && isError(v) || sheet !== undefined && (skip % 2 === 1 && sheet.hidden(r) || skip < 4 && partly(sheet, r, c));
    return kind > 13 ? work(x, [without(x, a[0], out), a[1] ?? (() => fail('#VALUE!'))]) : work(x, a.map((n) => without(x, n, out)));
  },
  VLOOKUP: (x, [k, a, n, near]) => { const t = list(a(x)); return each(x, [k, n, near], (k, n, near = true) => { const c = Math.trunc(num(n)); if (c < 1) fail('#VALUE!'); if (c > size(t)[1]) fail('#REF!'); return one(pick(t, looked(find(x, k, pick(t, 0, 1), bool(near) ? 1 : 0)) + 1, c), x) ?? 0; }); },
  HLOOKUP: (x, [k, a, n, near]) => { const t = list(a(x)); return each(x, [k, n, near], (k, n, near = true) => { const r = Math.trunc(num(n)); if (r < 1) fail('#VALUE!'); if (r > size(t)[0]) fail('#REF!'); return one(pick(t, r, looked(find(x, k, pick(t, 1, 0), bool(near) ? 1 : 0)) + 1), x) ?? 0; }); },
  XLOOKUP: (x, [k, a, of, other, kind, way]) => { const from = list(a(x)), to = list(of(x)), upright = size(from)[1] === 1, m = kind ? num(one(kind(x), x)) : 0, back = way ? num(one(way(x), x)) < 0 : false; return each(x, [k], (k) => { const i = seek(x, k, from, m, back); if (i < 0) return other?.(x) ?? fail('#N/A'); const v = pick(to, upright ? i + 1 : 0, upright ? 0 : i + 1); return size(list(v)).some((n) => n > 1) ? v : one(v, x) ?? 0; }); },
  LOOKUP: (x, [k, a, of]) => { const from = list(a(x)), [high, wide] = size(from), to = of ? list(of(x)) : high >= wide ? pick(from, 0, wide) : pick(from, high, 0), line = of ? from : high >= wide ? pick(from, 0, 1) : pick(from, 1, 0), upright = size(to)[1] === 1; return each(x, [k], (k) => { const i = looked(find(x, k, line, 1)) + 1; return one(upright ? pick(to, i, 1) : pick(to, 1, i), x) ?? 0; }); },
  MATCH: (x, [k, a, kind]) => { const v = list(a(x)); return each(x, [k, kind], (k, kind = 1) => looked(find(x, k, v, Math.sign(num(kind)))) + 1); },
  XMATCH: (x, [k, a, kind, way]) => { const v = list(a(x)), m = kind ? num(one(kind(x), x)) : 0, back = way ? num(one(way(x), x)) < 0 : false; return each(x, [k], (k) => looked(seek(x, k, v, m, back)) + 1); },
  INDEX: (x, [a, r, c]) => { const t = list(a(x)), [high, wide] = size(t); return each(x, [r, c], (r = 0, c) => { const p = Math.trunc(num(r)); return c === undefined ? high === 1 && p ? pick(t, 1, p) : pick(t, p, wide === 1 ? 1 : 0) : pick(t, p || (high === 1 ? 1 : 0), Math.trunc(num(c))); }); },
  CHOOSE: (x, [n, ...a]) => { const v = n(x), at = (n) => Math.trunc(num(n)) - 1; return lots(x, v) ? many(x, () => chosen(x, [() => v, ...a], ([n, ...a]) => { if (isError(n)) throw n; return a[at(n)] === undefined ? fail('#VALUE!') : a[at(n)]; })) : (a[at(one(v, x))] ?? (() => fail('#VALUE!')))(x); },
  ROW: (x, [a]) => { if (!a) return x.row; const v = asArea(a(x)); return v.high > 1 && lots(x, v) ? Object.assign(v.rows.map((_, i, all) => [i > 0 && i === all.length - 1 ? v.bottom : v.top + i]), { more: v.rows.more }) : v.top; }, COLUMN: (x, [a]) => { if (!a) return x.col; const v = asArea(a(x)); return v.wide > 1 && lots(x, v) ? [Array.from({ length: v.wide }, (_, i) => v.left + i)] : v.left; }, ROWS: (x, [a]) => size(list(a(x)))[0], COLUMNS: (x, [a]) => size(list(a(x)))[1],
  IF: (x, [t, yes = () => true, no = () => false]) => { const v = t(x); return lots(x, v) ? chosen(x, [() => v, yes, no], ([c, a, b]) => truth(c) ? a : b) : (bool(one(v, x)) ? yes : no)(x); },
  IFS: (x, a) => { for (let i = 0; i + 1 < a.length; i += 2) { const v = a[i](x); if (lots(x, v)) return chosen(x, a, (v) => { for (let i = 0; i + 1 < v.length; i += 2) if (truth(v[i])) return v[i + 1]; return fail('#N/A'); }); if (bool(one(v, x))) return a[i + 1](x); } return fail('#N/A'); },
  SWITCH: (x, a) => { const v = a[0](x), same = (v, y) => { if (isError(y)) throw y; return order(v, y) === 0; }; if (lots(x, v)) return chosen(x, a, ([v, ...a]) => { if (isError(v)) throw v; let i = 0; for (; i + 1 < a.length; i += 2) if (same(v, a[i])) return a[i + 1]; return i < a.length ? a[i] : fail('#N/A'); }); const k = one(v, x); let i = 1; for (; i + 1 < a.length; i += 2) if (same(k, one(a[i](x), x))) return a[i + 1](x); return i < a.length ? a[i](x) : fail('#N/A'); },
  OFFSET: (x, [a, down, right, high, wide]) => {
    const v = asArea(a(x)), of = (n, usual) => { const y = n ? one(n(x), x) : null; return y === null ? usual : Math.trunc(num(y)); }, h = of(high, v.high), w = of(wide, v.wide), r = v.top + of(down, 0), c = v.left + of(right, 0), box = [h < 0 ? r + h + 1 : r, w < 0 ? c + w + 1 : c, h < 0 ? r : r + h - 1, w < 0 ? c : c + w - 1];
    return h === 0 || w === 0 || box[0] < 1 || box[1] < 1 || box[2] > HIGH || box[3] > WIDE ? fail('#REF!') : reached(x, new Area(v.sheet, box));
  },
  TRANSPOSE: (x, [a]) => { const rows = table(x, a); if (rows.more) throw new Unknown('area'); return rows[0].map((_, c) => rows.map((row) => row[c])); }, HYPERLINK: (x, [link, name]) => each(x, [name ?? link], (v) => v ?? 0),
  FILTER: (x, [a, which, other]) => { const rows = table(x, a), good = table(x, which), yes = (v) => { if (isError(v)) throw v; return v !== null && bool(v); }, all = good.length === rows.length && good[0].length === 1 ? rows.filter((_, i) => yes(good[i][0])) : good.length === 1 && good[0].length === rows[0].length ? rows.map((row) => row.filter((_, i) => yes(good[0][i]))) : fail('#VALUE!'); return all.length && all[0].length ? all.map((row) => row.map((v) => v ?? 0)) : other ? other(x) : fail('#CALC!'); },
  UNIQUE: (x, [a, across, once]) => { if (across && bool(one(across(x), x))) throw new Unknown('UNIQUE'); const known = new Map(); for (const row of table(x, a)) { const k = JSON.stringify(row.map((v) => typeof v === 'string' ? v.toLowerCase() : v)); known.set(k, [...known.get(k) ?? [], row]); } const all = [...known.values()].filter((same) => !(once && bool(one(once(x), x))) || same.length === 1).map(([row]) => row.map((v) => v ?? 0)); return all.length ? all : fail('#CALC!'); },
  SORT: (x, [a, by, way, across]) => { if (across && bool(one(across(x), x))) throw new Unknown('SORT'); const rows = [...table(x, a)], c = by ? Math.trunc(num(one(by(x), x) ?? 1)) : 1, w = way ? ways(one(way(x), x) ?? 1) : 1; return c < 1 || c > rows[0].length ? fail('#VALUE!') : rows.sort((p, q) => place(p[c - 1], q[c - 1], w)).map((row) => row.map((v) => v ?? 0)); },
  SORTBY: (x, [a, ...by]) => { const rows = table(x, a), keys = []; for (let i = 0; i < by.length; i += 2) keys.push([table(x, by[i]), by[i + 1] ? ways(one(by[i + 1](x), x) ?? 1) : 1]); if (keys.some(([k]) => k.length !== rows.length || k[0].length !== 1)) fail('#VALUE!'); return rows.map((_, i) => i).sort((p, q) => { for (const [k, w] of keys) { const d = place(k[p][0], k[q][0], w); if (d) return d; } return 0; }).map((i) => rows[i].map((v) => v ?? 0)); },
  SEQUENCE: (x, a) => { const [high = 1, wide = 1, first = 1, by = 1] = a.map((n) => one(n(x), x) ?? undefined).map((v) => v === undefined ? v : num(v)); if (high < 1 || wide < 1) fail('#CALC!'); if (high * wide > LARGE) throw new Unknown('SEQUENCE'); return Array.from({ length: Math.trunc(high) }, (_, r) => Array.from({ length: Math.trunc(wide) }, (_, c) => first + (r * Math.trunc(wide) + c) * by)); },
  RAND: () => Math.random(), RANDBETWEEN: (x, a) => each(x, a, (a, z) => { const from = Math.ceil(num(a)), to = Math.floor(num(z)); return from > to ? fail('#NUM!') : from + Math.floor(Math.random() * (to - from + 1)); }),
  TYPE: (x, [a]) => { const v = caught(() => a(x)); if (Array.isArray(v) && lots(x, v)) return 64; const y = caught(() => one(v, x)); return isError(y) ? 16 : { string: 2, boolean: 4 }[typeof y] ?? 1; }, 'ERROR.TYPE': kindOf((v) => ['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A'].indexOf(v?.error) + 1 || fail('#N/A'), true), ISREF: (x, [a]) => caught(() => a(x)) instanceof Area,
  AND: every(true, (a, b) => a && b), OR: every(false, (a, b) => a || b), XOR: every(false, (a, b) => a !== b), TRUE: () => true, FALSE: () => false, NA: () => fail('#N/A'), IFERROR: guarded(() => true), IFNA: guarded((e) => e.error === '#N/A'),
  ISERROR: kindOf(isError, true), ISERR: kindOf((v) => isError(v) && v.error !== '#N/A', true), ISNA: kindOf((v) => isError(v) && v.error === '#N/A', true), ISBLANK: kindOf((v) => v === null), ISNUMBER: kindOf((v) => typeof v === 'number'), ISTEXT: kindOf((v) => typeof v === 'string'), ISNONTEXT: kindOf((v) => typeof v !== 'string', true), ISLOGICAL: kindOf((v) => typeof v === 'boolean'),
  CONCATENATE: (x, a) => each(x, a, (...v) => v.map(str).join('')), CONCAT: (x, a) => { let s = ''; through(x, a, (v, cell, times) => { if (times > 1 && str(v)) throw new Unknown('area'); s += str(v); }); return s; },
  TEXTJOIN: (x, [by, skip, ...a]) => { const all = [], bare = bool(one(skip(x), x)); for (const n of a) { const v = n(x), from = bare || !(v instanceof Area) ? v : v.rows; if (!bare && from?.more) throw new Unknown('area'); through(x, [() => from], (y, cell, times) => { if (bare && str(y) === '') return; if (times > 1) throw new Unknown('area'); all.push(str(y)); }); } return all.join(str(one(by(x), x))); },
  TODAY: (x) => Math.floor(now(x)), NOW: (x) => now(x), DATE: (x, a) => each(x, a, (...v) => { const [y, m, d] = v.map((n) => Math.trunc(num(n))); return y < 0 || y > 9999 ? fail('#NUM!') : dated(serial(y < 1900 ? y + 1900 : y, m, d, x.old)); }),
  EDATE: (x, a) => each(x, a, (n, by) => { const [y, m, d] = month(n, Math.trunc(num(by)), x.old); return dated(serial(y, m, d, x.old)); }), EOMONTH: (x, a) => each(x, a, (n, by) => { const [y, m, , last] = month(n, Math.trunc(num(by)), x.old); return dated(serial(y, m, last, x.old)); }),
  NETWORKDAYS: (x, [a, z, off]) => workdays(x, a, z, 1, off), 'NETWORKDAYS.INTL': (x, [a, z, kind, off]) => workdays(x, a, z, kind ? one(kind(x), x) ?? 1 : 1, off), WORKDAY: (x, [a, by, off]) => workday(x, a, by, 1, off), 'WORKDAY.INTL': (x, [a, by, kind, off]) => workday(x, a, by, kind ? one(kind(x), x) ?? 1 : 1, off),
};
for (const [name, of] of Object.entries({ 'STDEV.S': 'STDEV', 'STDEV.P': 'STDEVP', 'VAR.S': 'VAR', 'VAR.P': 'VARP', 'RANK.EQ': 'RANK', 'MODE.SNGL': 'MODE', 'PERCENTILE.INC': 'PERCENTILE', 'QUARTILE.INC': 'QUARTILE', 'PERCENTRANK.INC': 'PERCENTRANK', 'COVARIANCE.P': 'COVAR', 'FORECAST.LINEAR': 'FORECAST' })) MORE[name] = MORE[of];
/** How many arguments, from the first one, are days: some files count them from 1904. */
export const DATES = { YEAR: 1, MONTH: 1, DAY: 1, WEEKDAY: 1, WEEKNUM: 1, ISOWEEKNUM: 1, DAYS360: 2, DATEDIF: 2, YEARFRAC: 2 };
/** Which arguments are taken with all of their values in every formula. */
export const WHOLE = { SUMPRODUCT: () => true, LOOKUP: (i) => i > 0, INDEX: (i) => i === 0, AGGREGATE: (i) => i === 2, FILTER: () => true, SORTBY: () => true, UNIQUE: () => true, SORT: () => true };
export function many(x, work) { const was = x.many; x.many = 'inside'; try { return work(); } finally { x.many = was; } }
