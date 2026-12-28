// Numbers and dates of a sheet: how a number format shows them, and what is meant by a typed text.
const DAY = 86400, MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The formats that a file names by their number only. Dates are shown as in India. */
export const BUILT = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '"₹" #,##0;-"₹" #,##0', 6: '"₹" #,##0;[Red]-"₹" #,##0', 7: '"₹" #,##0.00;-"₹" #,##0.00', 8: '"₹" #,##0.00;[Red]-"₹" #,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'dd-mm-yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd-mm-yyyy h:mm', 37: '#,##0;(#,##0)', 38: '#,##0;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)',
  41: '#,##0;-#,##0;"-";@', 42: '"₹" #,##0;-"₹" #,##0;"₹" "-";@', 43: '#,##0.00;-#,##0.00;"-"??;@', 44: '"₹" #,##0.00;-"₹" #,##0.00;"₹" "-"??;@', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@' };

// ---------- days ----------
/** The day with this number, counted from 1900 as Excel does, which has a 29th of February in that year; with old from 1904. */
export function day(n, old = false) {
  if (old) n += 1462;
  if (n === 60) return { y: 1900, m: 2, d: 29, w: 3 };
  if (n < 1) return { y: 1900, m: 1, d: 0, w: 6 };
  const t = new Date((n + (n < 60 ? 1 : 0) - 25569) * DAY * 1000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), w: n < 60 ? (n + 6) % 7 : t.getUTCDay() };
}

/** The number of a day. Months and days beyond the end of the year or month go on in the next one. */
export function serial(y, m, d, old = false) { const n = Date.UTC(y, m - 1, d) / (DAY * 1000) + 25569; return (n < 61 ? n - 1 : n) - (old ? 1462 : 0); }

// ---------- numbers ----------
/** A number with all its digits, as Excel keeps it: 15 of them, and never 1E+15. */
export function plain(v) {
  if (!Number.isFinite(v)) return '';
  const s = String(+v.toPrecision(15)), m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s;
  const digits = m[2] + (m[3] ?? ''), e = +m[4];
  return m[1] + (e < 0 ? '0.' + '0'.repeat(-e - 1) + digits : digits.length > e + 1 ? digits.slice(0, e + 1) + '.' + digits.slice(e + 1) : digits.padEnd(e + 1, '0'));
}

/** Rounded as on paper: 1.005 is 1.01. */
export function round(v, places) {
  if (!Number.isFinite(v) || Math.abs(v) >= 1e15 || places > 15) return v;
  const s = String(+Math.abs(v).toPrecision(15));
  return Math.sign(v) * (s.includes('e') ? +Math.abs(v).toFixed(Math.max(0, places)) : +(Math.round(+(s + 'e' + places)) + 'e' + -places)) || 0;
}

/** 1,35,400 as Excel shows it in India. */
const grouped = (digits) => digits.length < 4 ? digits : digits.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ',') + ',' + digits.slice(-3);

/** Without a format: as many digits as there is room for. */
export function general(v, room = 11) {
  const a = Math.abs(v), sign = v < 0 ? '-' : '';
  if (a === 0) return '0';
  if (a < 1e11 && a >= 1e-9) {
    const whole = String(Math.floor(a)).length, most = Math.max(0, Math.min(11, room - sign.length) - whole - 1);
    const s = round(a, most).toFixed(most), short = s.includes('.') ? s.replace(/\.?0+$/, '') : s;
    if (sign.length + short.length <= Math.max(room, 1) && (+short !== 0 && (a >= 1e-4 || Math.abs(+short - a) < a * 1e-9))) return sign + short;
    if (whole + sign.length > room && a >= 1) return '#'.repeat(Math.max(1, Math.floor(room)));
  }
  for (let n = 5; n >= 0; n--) {
    const [m, e] = a.toExponential(n).split('e'), s = `${sign}${m.includes('.') ? m.replace(/\.?0+$/, '') : m}E${e[0]}${e.slice(1).padStart(2, '0')}`;
    if (s.length <= room) return s;
  }
  return a < 1 ? '0' : '#'.repeat(Math.max(1, Math.floor(room)));
}

// ---------- formats ----------
const PARTS = /"([^"]*)"|\\([\s\S])|_[\s\S]|\*[\s\S]|\[(Black|Blue|Cyan|Green|Magenta|Red|White|Yellow|Color ?\d+)\]|\[(<=|>=|<>|<|>|=)(-?[\d.]+)\]|\[\$([^\]-]*)(?:-[^\]]*)?\]|\[(h+|m+|s+)\]|\[[^\]]*\]|(General)|(AM\/PM|A\/P)|(E[+-])|(y+|m+|d+|h+|s+|e+)|([0#?])|([.,%\/@])|([\s\S])/giy;
const COLORS = { black: '#000', blue: '#00f', cyan: '#0aa', green: '#080', magenta: '#f0f', red: '#f00', white: '#fff', yellow: '#aa0' };
const known = new Map();

/** The parts of a format: for numbers above 0, below 0, for 0 and for text. */
function parts(code) {
  let all = known.get(code);
  if (all) return all;
  all = [];
  const fresh = () => ({ tokens: [], color: undefined, test: undefined, kind: '' });
  let part = fresh();
  PARTS.lastIndex = 0;
  for (let m; PARTS.lastIndex < code.length && (m = PARTS.exec(code));) {
    const { tokens } = part, [whole, quoted, letter, color, sign, than, money, long, usual, noon, power, time, digit, mark, other] = m;
    if (other === ';') { all.push(part); part = fresh(); }
    else if (quoted !== undefined || letter !== undefined || money !== undefined) tokens.push(['text', quoted ?? letter ?? money]);
    else if (color) part.color = COLORS[color.toLowerCase()];
    else if (sign) part.test = [sign, +than];
    else if (long) { tokens.push([long[0].toLowerCase(), long.length, true]); part.kind = 'date'; }
    else if (usual) { tokens.push(['usual']); part.kind ||= 'usual'; }
    else if (noon) { tokens.push(['noon', noon]); part.kind = 'date'; }
    else if (power) tokens.push(['power', power[1]]);
    else if (time) { tokens.push([time[0].toLowerCase(), time.length]); part.kind = 'date'; }
    else if (digit) { tokens.push(['digit', digit]); part.kind ||= 'number'; }
    else if (mark) { tokens.push([mark]); if (mark === '@') part.kind ||= 'text'; }
    else if (whole[0] === '_') tokens.push(['text', ' ']);
    else if (other) tokens.push(['text', other]);
  }
  all.push(part);
  for (const { tokens, kind } of all) if (kind === 'date') tokens.forEach((t, i) => {                                                                    // m: minutes beside hours or seconds, else a month
    if (t[0] !== 'm' || t[2]) return;
    const near = (by) => { for (let k = i + by; tokens[k]; k += by) if (/^[ymdhs]$/.test(tokens[k][0])) return tokens[k][0]; };
    if (near(-1) === 'h' || near(1) === 's') t[0] = 'min';
  });
  if (known.size > 500) known.clear();
  known.set(code, all);
  return all;
}

/** Whether a format shows a date or a time. */
export const isDate = (code) => parts(code)[0].kind === 'date';

/** A value as this format shows it: { text, color }. room: the letters that fit into the cell, for a number without a format. */
export function show(v, code = 'General', { room, old } = {}) {
  if (v === null || v === undefined) return { text: '' };
  if (typeof v === 'boolean') return { text: v ? 'TRUE' : 'FALSE' };
  if (typeof v === 'object') return { text: v.error };
  const all = parts(code);
  if (typeof v === 'string') { const p = all[3] ?? (all.length === 1 && all[0].kind === 'text' ? all[0] : undefined); return { text: p ? p.tokens.map(([k, t]) => k === '@' ? v : k === 'text' ? t : '').join('') : v, color: p?.color }; }
  if (code === 'General') return { text: general(v, room) };
  let p, low = v < 0;
  const tested = all.some((x) => x.test);
  if (tested) p = all.find((x) => !x.test || { '<': v < x.test[1], '>': v > x.test[1], '=': v === x.test[1], '<=': v <= x.test[1], '>=': v >= x.test[1], '<>': v !== x.test[1] }[x.test[0]]) ?? all.at(-1);
  else if (v < 0 && all.length > 1) { p = all[1]; low = false; } else p = v === 0 && all.length > 2 ? all[2] : all[0];
  const { color, kind, tokens } = p, a = Math.abs(v);
  if (kind === 'date') return v < 0 && !old ? { text: '########' } : { text: moment(v, tokens, old), color };
  if (kind === 'usual') return { text: (low ? '-' : '') + tokens.map(([k, t]) => k === 'usual' ? general(a, room) : k === 'text' ? t : k === 'digit' ? '' : k).join(''), color };
  if (kind === 'text' || kind === '') return { text: (low && kind === 'text' ? '-' : '') + tokens.map(([k, t]) => k === '@' ? plain(a) : k === 'text' ? t : '').join(''), color };
  const text = tokens.some(([k]) => k === '/') ? fraction(a, tokens) : number(a, tokens);
  return { text: (low && /[1-9]/.test(text) ? '-' : '') + text, color };
}

function number(v, tokens) {
  const digits = tokens.map(([k], i) => k === 'digit' ? i : -1).filter((i) => i >= 0), power = tokens.findIndex(([k]) => k === 'power'), dot = tokens.findIndex(([k]) => k === '.');
  const before = digits.filter((i) => (dot < 0 || i < dot) && (power < 0 || i < power)), after = digits.filter((i) => dot >= 0 && i > dot && (power < 0 || i < power)), last = Math.max(before.at(-1) ?? -1, after.at(-1) ?? -1);
  let group = false, thousands = 0, e = 0;
  tokens.forEach(([k], i) => { if (k === '%') v *= 100; else if (k === ',') { if (i > last) { if (tokens.slice(last + 1, i).every(([x]) => x === ',')) thousands++; } else if (before.length && i > before[0] && (dot < 0 || i < dot)) group = true; } });
  v /= 1000 ** thousands;
  if (power >= 0 && v !== 0) {
    const step = Math.max(1, before.length);
    e = Math.floor(Math.log10(v)); e = step > 1 ? Math.floor(e / step) * step : e;
    if (round(v / 10 ** e, after.length) >= 10 ** step) e += step;
    v /= 10 ** e;
  }
  const s = round(v, after.length).toFixed(Math.min(100, after.length)), [whole, rest = ''] = s.includes('e') ? [plain(v)] : s.split('.');
  // the digits before the dot, from the right; the first place takes all that are left
  const at = new Map();
  let left = whole === '0' ? '' : whole;
  for (let n = before.length - 1; n >= 0; n--) {
    const i = before[n], kind = tokens[i][1], d = n === 0 ? left : left.slice(-1);
    left = n === 0 ? '' : left.slice(0, -1);
    at.set(i, d || (kind === '0' ? '0' : kind === '?' ? ' ' : ''));
  }
  if (group) {
    const all = before.map((i) => at.get(i)).join(''), done = grouped(all.replace(/ /g, ''));
    let z = done.length;
    for (let n = before.length - 1; n >= 0; n--) { const i = before[n]; if (n === 0) { at.set(i, done.slice(0, z)); break; } if (!at.get(i)) continue; const a = z - (done[z - 2] === ',' ? 2 : 1); at.set(i, done.slice(Math.max(0, a), z)); z = Math.max(0, a); }
  }
  let end = after.length;
  while (end > 0 && tokens[after[end - 1]][1] !== '0' && rest[end - 1] === '0') end--;
  after.forEach((i, n) => at.set(i, n < end ? rest[n] : tokens[i][1] === '?' ? ' ' : ''));
  const powers = digits.filter((i) => power >= 0 && i > power), up = String(Math.abs(e)).padStart(powers.length, '0');
  powers.forEach((i, n) => at.set(i, n === 0 ? up : ''));
  return tokens.map(([k, t], i) => k === 'digit' ? at.get(i) : k === 'text' ? t : k === '.' ? '.' : k === '%' ? '%' : k === 'power' ? 'E' + (e < 0 ? '-' : t === '+' ? '+' : '') : '').join('');
}

/** 1.5 as "1 1/2". */
function fraction(v, tokens) {
  const slash = tokens.findIndex(([k]) => k === '/'), under = tokens.slice(slash + 1).filter(([k]) => k === 'digit').length, fixed = +tokens.slice(slash + 1).filter(([k]) => k === 'text').map(([, t]) => t).join('') || 0;
  const over = tokens.slice(0, slash).map(([k]) => k === 'digit' ? 'd' : ' ').join('').trim(), mixed = /d\s+d/.test(over), whole = mixed ? Math.floor(v) : 0, rest = v - whole;
  let best = [0, 1], error = rest;
  for (let q = fixed || 1; q <= (fixed || 10 ** Math.max(1, under) - 1); q++) { const n = Math.round(rest * q), e = Math.abs(rest - n / q); if (e < error - 1e-12) { best = [n, q]; error = e; } }
  if (fixed) best = [Math.round(rest * fixed), fixed];
  if (best[0] === best[1] && mixed) return String(whole + 1);
  return mixed ? best[0] === 0 ? String(whole) : `${whole || ''} ${best[0]}/${best[1]}`.trim() : `${best[0]}/${best[1]}`;
}

function moment(v, tokens, old) {
  const point = tokens.findIndex(([k], i) => k === '.' && tokens[i - 1]?.[0] === 's' && tokens[i + 1]?.[0] === 'digit'), fine = point < 0 ? 0 : tokens.slice(point + 1).findIndex(([k]) => k !== 'digit') >>> 0, places = point < 0 ? 0 : Math.min(3, Math.min(fine, tokens.length - point - 1));
  const unit = 10 ** places, all = Math.round(v * DAY * unit) / unit, days = Math.floor(all / DAY), sec = all - days * DAY, t = day(days, old), noon = tokens.some(([k]) => k === 'noon');
  const h = Math.floor(sec / 3600), min = Math.floor(sec / 60) % 60, s = sec % 60, two = (n, wide) => String(n).padStart(wide > 1 ? 2 : 1, '0');
  return tokens.map(([k, n, long], i) => {
    if (long) return String(Math.floor(all / { h: 3600, m: 60, s: 1 }[k])).padStart(n, '0');
    switch (k) {
      case 'text': return n;
      case 'y': return n > 2 ? String(t.y).padStart(4, '0') : String(t.y % 100).padStart(2, '0');
      case 'e': return String(t.y);
      case 'm': return n > 4 ? MONTHS[t.m - 1][0] : n === 4 ? MONTHS[t.m - 1] : n === 3 ? MONTHS[t.m - 1].slice(0, 3) : two(t.m, n);
      case 'd': return n > 3 ? DAYS[t.w] : n === 3 ? DAYS[t.w].slice(0, 3) : two(t.d, n);
      case 'h': return two(noon ? h % 12 || 12 : h, n);
      case 'min': return two(min, n);
      case 's': return two(Math.floor(s + 1e-9), n);
      case 'noon': return n.length > 3 ? h < 12 ? 'AM' : 'PM' : h < 12 ? 'A' : 'P';
      case 'digit': return point >= 0 && i === point + 1 ? (s % 1).toFixed(places).slice(2) : '';
      case '.': return '.';
      default: return k === '/' || k === ',' ? k : '';
    }
  }).join('');
}

// ---------- what the user types ----------
const YEAR = (y) => +y + (y.length > 2 ? 0 : +y < 30 ? 2000 : 1900);
const real = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() && y >= 1900 && y <= 9999;

/** What Excel would take a text for: [value, format], format only when the text brings one. A number with zeros in front, or with more digits than Excel keeps, stays a text: it is an ID. */
export function typed(text, old = false) {
  const t = text.trim();
  let m;
  if (t === '') return [text === '' ? null : text];
  if (/^(true|false)$/i.test(t)) return [t.toLowerCase() === 'true'];
  if ((m = /^([-+]?)(?:(₹|Rs\.?|INR|\$|€|£) ?)?([-+]?)(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})?(\.\d*)?(e[-+]?\d{1,3})?( ?%)?(?: ?\/-)?$/i.exec(t)) && (m[4] || m[5]?.length > 1) && !(m[1] && m[3])) {
    const whole = (m[4] ?? '').replace(/,/g, ''), rest = m[5] ?? '';
    if (/^0\d/.test(whole) || (whole + rest).replace(/^0*\.?|\./g, '').length > 15 && !m[6]) return [text];
    const n = +`${whole || 0}${rest}${m[6] ?? ''}` * ((m[1] + m[3]).includes('-') ? -1 : 1) / (m[7] ? 100 : 1), cents = rest.length > 1;
    if (!Number.isFinite(n)) return [text];
    const money = m[2] && (/^[₹RI]/i.test(m[2]) ? '₹' : m[2]);
    return [n, money ? `"${money}" #,##0${cents ? '.00' : ''}` : m[7] ? `0${cents ? '.00' : ''}%` : m[4]?.includes(',') ? `#,##0${cents ? '.00' : ''}` : m[6] ? '0.00E+00' : undefined];
  }
  if ((m = /^(\d{1,2})([-\/.])(\d{1,2})\2(\d{4}|\d{2})$/.exec(t)) && real(YEAR(m[4]), +m[3], +m[1])) return [serial(YEAR(m[4]), +m[3], +m[1], old), 'dd-mm-yyyy'];
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t)) && real(+m[1], +m[2], +m[3])) return [serial(+m[1], +m[2], +m[3], old), 'dd-mm-yyyy'];
  if ((m = /^(\d{1,2})[- ]?([a-z]{3,9})[-, ]*(\d{4}|\d{2})$/i.exec(t))) {
    const k = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase() || x.slice(0, 3).toLowerCase() === m[2].toLowerCase()) + 1;
    if (k && real(YEAR(m[3]), k, +m[1])) return [serial(YEAR(m[3]), k, +m[1], old), 'd-mmm-yy'];
  }
  if ((m = /^(\d{1,2}):(\d\d)(?::(\d\d))?(?: ?([ap])\.?m\.?)?$/i.exec(t)) && +m[1] < (m[4] ? 13 : 24) && +m[2] < 60 && +(m[3] ?? 0) < 60) {
    const h = m[4] ? +m[1] % 12 + (m[4].toLowerCase() === 'p' ? 12 : 0) : +m[1];
    return [(h * 3600 + +m[2] * 60 + +(m[3] ?? 0)) / DAY, `h:mm${m[3] ? ':ss' : ''}${m[4] ? ' AM/PM' : ''}`];
  }
  if ((m = /^(\S+) (\d{1,2}:\d\d(?::\d\d)?(?: ?[ap]\.?m\.?)?)$/i.exec(t))) { const [a, one] = typed(m[1], old), [b, two] = typed(m[2], old); if (one && two && isDate(one)) return [a + b, `${one} ${two}`]; }
  return [text];
}
