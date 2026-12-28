// The formulas of a sheet. A file has their last values in it; after a change those that depend on it are worked out here, as Excel would.
// Excel itself works all of them out again when it opens the file. One that is not known here keeps its last value till then.
import { Area, DATES, DO, MORE, ONE, Unknown, WHOLE, asArea, bool, caught, each, fail, failure, isError, lots, many, num, one, reached, spread, str } from './functions.js';

const HIGH = 1048576, WIDE = 16384;
const TOKEN = /\s+|("(?:[^"]|"")*")|(#(?:N\/A|DIV\/0!|REF!|VALUE!|NAME\?|NUM!|NULL!|SPILL!|CALC!))|((?:'(?:[^']|'')+'|[\p{L}\p{M}\p{N}_.]+)!)?(?:(\$?[A-Z]{1,3}\$?\d{1,7})(?::(\$?[A-Z]{1,3}\$?\d{1,7}))?|(\$?[A-Z]{1,3}:\$?[A-Z]{1,3})|(\$?\d{1,7}:\$?\d{1,7}))(?![\p{L}\p{N}_.(!\[])|(\d+\.?\d*(?:E[+-]?\d+)?|\.\d+(?:E[+-]?\d+)?)|([\p{L}_\\][\p{L}\p{M}\p{N}_.\\?]*)|(<>|<=|>=|[-+*\/^&=<>%(),{};:\[])|([\s\S])/giuy;

/** What is no formula at all. says: what the user is told, when there is more to tell than that. */
export class Wrong extends Error { constructor(text, says) { super(text); this.says = says; } }
export { Unknown };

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

/** The functions that came after Excel 2007: in a file they have _xlfn. in front, two of them _xlws. too. And those that are not worked out here. */
const LATER = new Set(`ACOT ACOTH AGGREGATE ANCHORARRAY ARABIC ARRAYTOTEXT BASE BETA.DIST BETA.INV BINOM.DIST BINOM.DIST.RANGE BINOM.INV BITAND BITLSHIFT BITOR BITRSHIFT BITXOR BYCOL BYROW CEILING.MATH CEILING.PRECISE CHISQ.DIST CHISQ.DIST.RT CHISQ.INV CHISQ.INV.RT CHISQ.TEST CHOOSECOLS CHOOSEROWS COMBINA CONCAT CONFIDENCE.NORM CONFIDENCE.T COT COTH COVARIANCE.P COVARIANCE.S CSC CSCH DAYS DECIMAL DROP ERF.PRECISE ERFC.PRECISE EXPAND
  EXPON.DIST F.DIST F.DIST.RT F.INV F.INV.RT F.TEST FILTER FILTERXML FLOOR.MATH FLOOR.PRECISE FORECAST.ETS FORECAST.ETS.CONFINT FORECAST.ETS.SEASONALITY FORECAST.ETS.STAT FORECAST.LINEAR FORMULATEXT GAMMA GAMMA.DIST GAMMA.INV GAMMALN.PRECISE GAUSS HSTACK HYPGEOM.DIST IFNA IFS IMAGE IMCOSH IMCOT IMCSC IMCSCH IMSEC IMSECH IMSINH IMTAN ISFORMULA ISOMITTED ISOWEEKNUM LAMBDA LET LOGNORM.DIST LOGNORM.INV MAKEARRAY MAP MAXIFS
  MINIFS MODE.MULT MODE.SNGL MUNIT NEGBINOM.DIST NORM.DIST NORM.INV NORM.S.DIST NORM.S.INV NUMBERVALUE PDURATION PERCENTILE.EXC PERCENTILE.INC PERCENTRANK.EXC PERCENTRANK.INC PERMUTATIONA PHI POISSON.DIST QUARTILE.EXC QUARTILE.INC QUERYSTRING RANDARRAY RANK.AVG RANK.EQ REDUCE RRI SCAN SEC SECH SEQUENCE SHEET SHEETS SINGLE SKEW.P SORT SORTBY STDEV.P STDEV.S SWITCH T.DIST T.DIST.2T T.DIST.RT T.INV T.INV.2T T.TEST TAKE
  TEXTAFTER TEXTBEFORE TEXTJOIN TEXTSPLIT TOCOL TOROW UNICHAR UNICODE UNIQUE VALUETOTEXT VAR.P VAR.S VSTACK WEBSERVICE WEIBULL.DIST WRAPCOLS WRAPROWS XLOOKUP XMATCH XOR Z.TEST`.split(/\s+/));
const OTHERS = new Set(`ACCRINT ACCRINTM ACOSH AMORDEGRC AMORLINC AREAS ASC ASINH ATANH BAHTTEXT BESSELI BESSELJ BESSELK BESSELY BETADIST BETAINV BIN2DEC BIN2HEX BIN2OCT BINOMDIST CELL CHIDIST CHIINV CHITEST COMPLEX CONFIDENCE CONVERT COUPDAYBS COUPDAYS COUPDAYSNC COUPNCD COUPNUM COUPPCD CRITBINOM CUBEKPIMEMBER CUBEMEMBER CUBEMEMBERPROPERTY CUBERANKEDMEMBER CUBESET CUBESETCOUNT CUBEVALUE DAVERAGE DCOUNT DCOUNTA DEC2BIN DEC2HEX DEC2OCT DELTA
  DGET DISC DMAX DMIN DOLLAR DOLLARDE DOLLARFR DPRODUCT DSTDEV DSTDEVP DSUM DURATION DVAR DVARP ECMA.CEILING ERF ERFC EXPONDIST FACTDOUBLE FDIST FINDB FINV FISHER FISHERINV FTEST FVSCHEDULE GAMMADIST GAMMAINV GAMMALN GESTEP GETPIVOTDATA GROWTH HEX2BIN HEX2DEC HEX2OCT HYPGEOMDIST IMABS IMAGINARY IMARGUMENT IMCONJUGATE IMCOS IMDIV IMEXP IMLN IMLOG10 IMLOG2 IMPOWER IMPRODUCT IMREAL IMSIN IMSQRT IMSUB IMSUM INFO INTRATE
  ISO.CEILING ISPMT JIS KURT LEFTB LENB LINEST LOGEST LOGINV LOGNORMDIST MDETERM MDURATION MIDB MINVERSE MIRR MMULT MULTINOMIAL N NEGBINOMDIST NORMDIST NORMINV NORMSDIST NORMSINV OCT2BIN OCT2DEC OCT2HEX ODDFPRICE ODDFYIELD ODDLPRICE ODDLYIELD PHONETIC POISSON PRICE PRICEDISC PRICEMAT PROB RECEIVED REPLACEB RIGHTB RTD SEARCHB SERIESSUM SKEW SQRTPI STANDARDIZE STDEVA STDEVPA STEYX SUMX2MY2 SUMX2PY2 SUMXMY2 T TBILLEQ
  TBILLPRICE TBILLYIELD TDIST TINV TREND TRIMMEAN TTEST VARA VARPA VDB WEIBULL YIELD YIELDDISC YIELDMAT ZTEST`.split(/\s+/));
/** Those that work with names of their own, or with functions: a phone is not the place to write them. */
const SPECIAL = /^(LET|LAMBDA|MAP|REDUCE|SCAN|BYROW|BYCOL|MAKEARRAY)$/;
/** What is wrong with the functions that somebody has written: { name, special }, or undefined. */
export function strange(text) { let found; words(text, (w) => { const name = shown(w).toUpperCase(); if (!found && (SPECIAL.test(name) || ![LATER, OTHERS].some((all) => all.has(name)) && !(name in ONE || name in MORE || name in PLACED))) found = { name, special: SPECIAL.test(name) }; return w; }); return found; }
/** A formula as the user has written it, for the file, and the other way round. */
export const stored = (text) => words(text, (w) => { const name = w.toUpperCase(); return (LATER.has(name) ? /^(FILTER|SORT)$/.test(name) ? '_xlfn._xlws.' : '_xlfn.' : '') + name; });
export const shown = (text) => text.replace(/_xlfn\.(?:_xlws\.)?/g, '');
function words(text, change) {
  let out = '';
  TOKEN.lastIndex = 0;
  for (let m; TOKEN.lastIndex < text.length && (m = TOKEN.exec(text));) out += m[9] && text[TOKEN.lastIndex] === '(' ? change(m[9]) : m[4] || m[6] ? (m[3] ?? '') + m[0].slice((m[3] ?? '').length).toUpperCase() : /^(true|false)$/i.test(m[0]) ? m[0].toUpperCase() : m[0];
  return out;
}

// ---------- functions that look at the file, not only at its values ----------
const text = (x, a) => str(one(a(x), x));
const PLACED = {
  /** The cells that a text names. */
  INDIRECT(x, [name, kind], book, sheet) {
    if (kind && !bool(one(kind(x), x))) throw new Unknown('INDIRECT');
    const t = text(x, name).trim(), k = `${sheet.name}\n=${t}`;
    if (!x.lists.has(k)) try { x.lists.set(k, compile(t, book, sheet, x.row, x.col)); } catch (e) { if (!(e instanceof Unknown || e instanceof Wrong)) throw e; x.lists.set(k, undefined); }
    const made = x.lists.get(k), v = made && caught(() => made.run(Object.assign(Object.create(x), { row: made.row, col: made.col })));
    return v instanceof Area ? reached(x, v) : fail('#REF!');
  },
  ADDRESS: (x, a) => each(x, a, (r, c, kind = 1, usual = true, on) => { const [y, z, k] = [r, c, kind].map((v) => Math.trunc(num(v))); if (!bool(usual)) throw new Unknown('ADDRESS'); if (y < 1 || z < 1 || y > HIGH || z > WIDE || k < 1 || k > 4) fail('#VALUE!'); return (on === undefined ? '' : quoted(str(on)) + '!') + (k === 1 || k === 3 ? '$' : '') + letters(z) + (k < 3 ? '$' : '') + y; }),
  FORMULATEXT: (x, [a]) => { const v = asArea(a(x)), f = v.sheet.formula(v.top, v.left); return f === undefined ? fail('#N/A') : '=' + shown(f); }, ISFORMULA: (x, [a]) => { const v = asArea(a(x)); return v.sheet.formula(v.top, v.left) !== undefined; },
  SHEET: (x, [a], book, sheet) => { const v = a ? caught(() => a(x)) : undefined, at = book.sheets.indexOf(v === undefined ? sheet : v instanceof Area ? v.sheet : book.sheet(str(one(v, x)))); return at < 0 ? fail('#N/A') : at + 1; }, SHEETS: (x, [a], book) => a ? 1 : book.sheets.length,
};
const CHANGING = /^(TODAY|NOW|RAND|RANDBETWEEN|INDIRECT|OFFSET)$/, WIDER = /^(FILTER|SORT|SORTBY|UNIQUE|SEQUENCE)$/;     // the first can give something else although nothing that they read has changed; the others give areas

// ---------- from text to something that can be worked out ----------
const LEVEL = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };

/** A part of a formula. While a formula is looked through no error stops that. */
const tried = (x, a) => x.all ? caught(() => a(x)) : a(x);

/** Makes a function of the text of a formula in this cell: { run(x), refs: what it reads, volatile, wider, row, col }. It is good for all cells where the formula is relative()ly the same. book: { sheet(name), name(name, sheet), table(name, columns, sheet, row) }. Throws Unknown, or Wrong when it is no formula at all. */
export function compile(text, book, sheet, row, col, deep = 0) {
  const all = [], refs = [];
  let i = 0, volatile = false, wider = false, unknown;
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
      refs.push(...n.refs); volatile ||= n.volatile; wider ||= n.wider;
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
    const args = [], work = MORE[name] ?? (PLACED[name] && ((x, args) => PLACED[name](x, args, book, sheet))), single = ONE[name], whole = WHOLE[name];
    must('(');
    if (is(')')) i++; else for (;;) { const a = is(',') || is(')') ? () => null : expression(); args.push(whole?.(args.length) ? (x) => many(x, () => a(x)) : a); if (is(')')) { i++; break; } must(','); }
    if (CHANGING.test(name)) volatile = true;
    if (WIDER.test(name)) wider = true;
    if (work) return (x) => work(x, x.all ? args.map((a) => { const v = tried(x, a); return () => { if (isError(v)) throw v; return v; }; }) : args);
    if (!single) return later(name);
    const days = DATES[name] ?? 0;
    return (x) => spread(x, args.map((a) => tried(x, a)), days && x.old ? (...v) => single(...v.map((d, i) => i < days ? num(d) + 1462 : d)) : single);
  }
  const run = expression();
  if (i < all.length) throw new (is(':') || is(',') || is('(') ? Unknown : Wrong)(text);
  if (unknown !== undefined) throw new Unknown(unknown);
  return { run, refs, volatile, wider, row, col };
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
export function forMany(made, x) { const v = caught(() => made.run(Object.assign(x, { many: true, all: true }))); return { whole: x.needed === true || made.wider, several: v instanceof Area && (v.high > 1 || v.wide > 1) || Array.isArray(v) && lots(x, v) }; }
