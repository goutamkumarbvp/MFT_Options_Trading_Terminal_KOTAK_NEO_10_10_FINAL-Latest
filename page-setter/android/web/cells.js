// What the user does to the cells of a sheet: he types, clears, copies, pastes, and changes how they look. All that changes something runs in Book.act().
import { blocks, isMarkdown } from './answer.js';
import { SHUT, laid } from './excel.js';
import { Unknown, Wrong, areaName, compile, forMany, moved, place, stored, strange } from './formula.js';
import { plain, round, show, typed } from './numbers.js';
import { mine } from './phone.js';
import { filed, friendly } from './tables.js';
import { safe } from './text.js';

export const HIGH = 1048576, WIDE = 16384;
const MOST = 300000;                                                            // letters: more does not get through the clipboard of a phone
const SAME = /^=?[-+(]*(?:\$?[A-Z]{1,3}\$?\d+\b(?!\()|(?:SUM|SUMIFS?|SUBTOTAL|SUMPRODUCT|MAX|MIN|MAXIFS|MINIFS|AVERAGE|AVERAGEIFS?|IF|IFS|IFERROR|IFNA|ROUND|ROUNDUP|ROUNDDOWN|LARGE|SMALL|MEDIAN|INDEX|ABS|EDATE|EOMONTH)\()/i;             // these give what looks like the cells that they read
export const meets = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1], holds = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

/** The part of an area that anything is in. */
export const used = (sheet, [top, left, bottom, right]) => [top, left, Math.max(top, Math.min(bottom, sheet.last)), Math.max(left, Math.min(right, sheet.wide))];
/** An area with the whole of all merged cells that it touches. */
export function whole(sheet, box) {
  let [top, left, bottom, right] = box;
  for (let more = true; more;) { more = false; for (const m of sheet.merges) if (meets(m, [top, left, bottom, right]) && !holds([top, left, bottom, right], m)) { top = Math.min(top, m[0]); left = Math.min(left, m[1]); bottom = Math.max(bottom, m[2]); right = Math.max(right, m[3]); more = true; } }
  return [top, left, bottom, right];
}

/** Why the cells of this area cannot be changed, or undefined. */
export function barred(sheet, box) {
  if (sheet.filled.some((a) => meets(a, box) && !holds(box, a))) return 'Yeh khane ek hi formula se bhare hain, inhe alag-alag nahi badal sakte. Excel me badlein.';
  if (!sheet.locked) return;
  const [top, left, bottom, right] = box;
  if ((bottom - top + 1) * (right - left + 1) > 1e4) return SHUT;
  for (let r = top; r <= bottom; r++) for (let c = left; c <= right; c++) if (!sheet.look(r, c).open) return SHUT;
}

// ---------- typing ----------
/** What stands in a cell, as it would be typed. */
export function entry(sheet, r, c) {
  const x = sheet.cell(r, c);
  if (!x || x.v === null && x.f === undefined) return '';
  const { code, date, quote } = sheet.look(r, c), { v } = x;
  if (x.f !== undefined) return friendly(sheet.typed(r, c));
  if (typeof v !== 'number') return (quote ? "'" : '') + sheet.typed(r, c);
  if (date && v >= 0) return show(v, [...v >= 1 ? ['dd-mm-yyyy'] : [], ...v % 1 ? [Math.round(v % 1 * 86400) % 60 ? 'h:mm:ss' : 'h:mm'] : []].join(' '), { old: sheet.book.old }).text;
  return /%/.test(code) ? plain(round(v * 100, 12)) + '%' : plain(v);
}

/** "=sum(a1:a5" as it is kept in the file: "SUM(A1:A5)". */
function written(sheet, r, c, text) {
  let open = 0, f = text.trim();
  for (const m of f.matchAll(/"(?:[^"]|"")*"|'(?:[^']|'')*'|[()]/g)) open += m[0] === '(' ? 1 : m[0] === ')' ? -1 : 0;
  f += ')'.repeat(Math.max(0, open));
  return stored(filed(f, sheet.book.tables.find((t) => t.sheet === sheet && t.has(r, c))));
}

const rank = (code) => /^(#,##)?0(\.0+)?$/.test(code) ? 1 + code.includes(',') + 2 * code.includes('.') : 0;

/** How the value of a new formula is shown: as the cells that it reads, or as a date. */
function like(f, refs, sheet) {
  if (/^(TODAY|DATE|WORKDAY(\.INTL)?)\(/.test(f)) return 'dd-mm-yyyy';
  if (/^NOW\(/.test(f)) return 'dd-mm-yyyy h:mm';
  if (/^(RATE|X?IRR|EFFECT|NOMINAL)\(/.test(f)) return '0.00%';
  if (/^(I?PMT|PPMT|[FP]V|CUMIPMT|CUMPRINC|X?NPV|SLN|SYD|DD?B)\(/.test(f)) return '#,##0.00';
  const [first, ...more] = SAME.test(f) ? refs : [], look = (a) => a.on.look(a.ends[0], a.ends[1]);
  if (!first) return;
  const { code, date } = look(first);
  if (code === '@' || date && f.includes('-') && more.some((a) => look(a).date)) return;                      // the days between two dates are no date
  let best = code;
  if (code === 'General' || rank(code)) first.on.each(...first.ends, (v, r, c) => { const now = typeof v === 'number' ? first.on.look(r, c).code : ''; if (rank(now) > rank(best)) best = now; });                // of several the one that says most: no paise get lost in a sum
  return best;
}

/** Puts what the user has typed into a cell. Gives what there is to tell him about it, or undefined. Throws Wrong when it begins like a formula but is none. */
export function type(sheet, r, c, text) {
  const { book } = sheet, { styles } = book, s = sheet.format(r, c), look = styles.look(s), bare = look.quote ? styles.like(s, { quote: false }) : s, first = text.trimStart()[0], shown = (code) => code && look.code === 'General' ? styles.like(bare, { code }) : bare;
  let says;
  const formula = () => {
    const f = written(sheet, r, c, first === '=' ? text.trim().slice(1) : text);
    try {
      const made = compile(f, book, sheet, r, c), { refs } = made;
      if (first !== '=' && !refs.length) return false;
      const { whole, several } = forMany(made, { row: r, col: c, old: book.old, lists: new Map() });
      sheet.put(r, c, { v: null, f, s: shown(like(f, refs, sheet)), odd: whole || several ? ` t="array" ref="${place(r, c)}"` : undefined });                // the newest Excel takes all values of an area by itself, an older one only so
      if (several) says = 'Is formula ke kai jawab hain. Is khane me ek hi aayega.';
    } catch (e) {
      if (first !== '=' && (e instanceof Wrong || e instanceof Unknown)) return false;
      if (!(e instanceof Unknown)) throw e;
      const no = strange(f);
      if (no?.special) throw new Wrong(f, `${no.name} wala formula yahan nahi likh sakte. Ise Excel me likhein.`);
      sheet.put(r, c, { v: no ? { error: '#NAME?' } : null, f, s: bare }); says = no ? `Excel me '${no.name}' naam ka koi formula nahi hai. Naam dekh lein.` : 'Is formula ka jawab yahan nahi nikalta. Excel me kholte hi nikal aayega.';
    }
    return true;
  };
  if (text.trim() === '') sheet.put(r, c, { v: null, s: bare });
  else if (look.code === '@') sheet.put(r, c, { v: text });
  else if (text[0] === "'") sheet.put(r, c, { v: text.slice(1), s: styles.like(s, { quote: true }) });
  else {
    const [v, code] = typed(text, book.old);
    if (typeof v !== 'string') sheet.put(r, c, { v, s: shown(code) });
    else if (!(first === '=' && text.trim().length > 1 || first === '+' || first === '-') || !formula()) sheet.put(r, c, { v, s: styles.like(bare, { ...text.includes('\n') ? { wrap: true } : {}, ...typeof v === 'string' && /^[-+=@\d]/.test(first) && !/\p{L}/u.test(v) ? { quote: true } : {} }) });       // an ID stays one in Excel too
  }
  longer(sheet, r, c);
  return says;
}

/** A row that is written right below a table with a name belongs to it from now on, as in Excel: with its formulas and its looks. */
function longer(sheet, r, c) {
  const { book } = sheet, t = book.tables.find((x) => x.sheet === sheet && !x.totals && r === x.box[2] + 1 && c >= x.box[1] && c <= x.box[3]);
  if (!t || sheet.empty(r, c)) return;
  const [, left, , right] = t.box;
  for (let x = left; x <= right; x++) if (x !== c && !sheet.empty(r, x) || sheet.merge(r, x)) return;
  book.resized(t, t.longer);
  for (let x = left; x <= right; x++) {
    const above = sheet.cell(r - 1, x), sum = x !== c && above?.f !== undefined && !above.odd && t.formula(x - left) !== undefined;
    if (above) sheet.put(r, x, { ...sheet.format(r, x) === 0 ? { s: above.s } : {}, ...sum ? { v: null, f: moved(above.f, 1, 0) } : {} });
  }
}

/** Empties cells; how they look stays. */
export function clear(sheet, box) {
  const [top, left, bottom, right] = used(sheet, box), { styles } = sheet.book;
  for (let r = top; r <= bottom; r++) for (let c = left; c <= right; c++) if (!sheet.empty(r, c)) { const s = sheet.format(r, c); sheet.put(r, c, { v: null, s: styles.look(s).quote ? styles.like(s, { quote: false }) : s }); }
}

// ---------- copying ----------
/** Takes cells for the clipboard: { sheet, box, cells, merges, text and html: for other apps }. */
export function copy(sheet, box) {
  const [top, left, bottom, right] = used(sheet, box), cells = [], lines = [];
  let html = '', size = 0;
  for (let r = top; r <= bottom; r++) {
    const row = [], line = [];
    let out = '';
    for (let c = left; c <= right; c++) {
      const m = sheet.merge(r, c), { text } = m && (m[0] !== r || m[1] !== c) ? { text: '' } : sheet.seen(r, c);
      row.push(sheet.cell(r, c)); line.push(/[\t\n"]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
      if (size < MOST && !(m && (m[0] !== r || m[1] !== c))) {
        const { font, back, side } = sheet.look(r, c), v = sheet.value(r, c), css = `${typeof v === 'string' ? "mso-number-format:'\\@';" : ''}border:1px solid #999;padding:2px 5px;${font.bold ? 'font-weight:bold;' : ''}${font.italic ? 'font-style:italic;' : ''}${font.color ? `color:#${font.color};` : ''}${back ? `background:#${back};` : ''}text-align:${/^(left|center|right)$/.test(side) ? side : typeof v === 'number' ? 'right' : 'left'}`;
        out += `<td${m && m[3] > m[1] ? ` colspan="${m[3] - m[1] + 1}"` : ''}${m && m[2] > m[0] ? ` rowspan="${m[2] - m[0] + 1}"` : ''} style="${css}">${safe(text).replaceAll('\n', '<br>')}</td>`;
      }
    }
    cells.push(row); lines.push(line.join('\t')); html += `<tr>${out}</tr>`; size += out.length;
  }
  const text = lines.join('\n');
  return { sheet, box: [top, left, bottom, right], cells, merges: sheet.merges.filter((m) => holds([top, left, bottom, right], m)).map((m) => [m[0] - top, m[1] - left, m[2] - top, m[3] - left]), text: text.slice(0, MOST), html: size < MOST ? `<table style="border-collapse:collapse">${html}</table>` : '', short: text.length > MOST };
}

/** Rows of cells in a text: those from Excel and Sheets have tabs between them. */
function rowsOf(text, by) {
  const rows = [[]], CELL = new RegExp(`"([^"]*(?:""[^"]*)*)"(?=[${by}\\n]|$)|[^${by}\\n]*`, 'y');
  text = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; ;) {
    CELL.lastIndex = i;
    const [all, quoted] = CELL.exec(text), z = i + all.length;
    rows.at(-1).push(quoted?.replaceAll('""', '"') ?? all);
    if (z >= text.length) return rows;
    if (text[z] === '\n') rows.push([]);
    i = z + 1;
  }
}

/** What is on the clipboard, for a sheet: { rows, cols, own: what was copied here, work(sheet, r, c) that puts it there }; undefined when there is nothing. by: what stands between the cells of a text from a file. */
export function taken(text, html, by) {
  const own = mine(text);
  if (own?.cells) return { rows: own.cells.length, cols: own.cells[0].length, own, work: (sheet, r, c) => lay(sheet, r, c, own) };
  if (text.trim() === '' && !/<t[dh][\s>]/i.test(html)) return;
  const table = !by && !text.includes('\t') && (isMarkdown(text) || /<table[\s>]/i.test(html)) ? laid(blocks(text, html)) : undefined, rows = table?.rows.length ? table.rows : rowsOf(text, by ?? '\t'), cols = Math.max(...rows.map((x) => x.length));
  return {
    rows: rows.length, cols, work: (sheet, r, c) => {
      const { styles } = sheet.book;
      rows.forEach((row, i) => { for (let k = 0; k < cols; k++) enter(sheet, r + i, c + k, row[k] ?? ''); });
      for (const i of table?.heads ?? []) for (let k = 0; k < cols; k++) sheet.put(r + i, c + k, { s: styles.like(sheet.format(r + i, c + k), { bold: true }) });
    },
  };
}
/** As typing, but what is no formula stays the text that it is. */
function enter(sheet, r, c, text) { try { type(sheet, r, c, text); } catch (e) { if (!(e instanceof Wrong)) throw e; sheet.put(r, c, { v: text, s: sheet.book.styles.like(sheet.format(r, c), { quote: true }) }); } }

/** Puts copied cells to another place: with their looks, and with formulas that mean the cells around the new one. */
function lay(sheet, r, c, { sheet: from, box: [top, left], cells, merges }) {
  const { styles } = sheet.book, foreign = from.book !== sheet.book, looks = new Map();
  const format = (s) => { if (!foreign) return s; if (!looks.has(s)) { const { code, font, back, lines, side, high, wrap, quote } = from.book.styles.look(s); looks.set(s, styles.like(0, { code, bold: font.bold, italic: font.italic, strike: font.strike, under: Boolean(font.under), size: font.size, name: font.name, color: font.color ?? null, back: back ?? null, lines: lines.every(Boolean), side: side === 'general' ? false : side, high: high === 'bottom' ? false : high, wrap, quote })); } return looks.get(s); };
  cells.forEach((row, i) => row.forEach((x, k) => {
    const s = x ? format(x.s) : foreign ? 0 : from.format(top + i, left + k);
    if (x?.f && !(foreign && /[![]/.test(x.f))) sheet.put(r + i, c + k, { v: null, f: moved(x.f, r - top, c - left), s, odd: x.odd });
    else if (x || sheet.cell(r + i, c + k) || s) sheet.put(r + i, c + k, { v: x?.v ?? null, s });                 // of another file only the value comes along when the formula reads other sheets there
  }));
  if (merges.length && !tabled(sheet, [r, c, r + cells.length - 1, c + cells[0].length - 1])) sheet.merges = [...sheet.merges, ...merges.map((m) => [m[0] + r, m[1] + c, m[2] + r, m[3] + c])];
}

/** Where pasted cells go: once, or as often as they fit into the area that is chosen. Gives { box, why it cannot be }. */
export function room(sheet, chosen, { rows, cols }) {
  const [top, left, bottom, right] = used(sheet, chosen), high = bottom - top + 1, wide = right - left + 1, many = high % rows === 0 && wide % cols === 0 && high * wide < 1e5, box = many ? [top, left, bottom, right] : [top, left, top + rows - 1, left + cols - 1];
  if (box[2] > HIGH || box[3] > WIDE) return { why: 'Yahan utni jagah nahi hai. Upar ya baayein ke khane se paste karein.' };
  if (sheet.merges.some((m) => meets(m, box) && !holds(box, m) && !(rows === 1 && cols === 1))) return { why: 'Yahan jude hue khane hain. Pehle unhe alag karein, ya doosri jagah paste karein.' };
  return { box };
}

/** Pastes. what: as taken() has given it. */
export function paste(sheet, box, what) {
  if (what.rows > 1 || what.cols > 1 || what.own) sheet.merges = sheet.merges.filter((m) => !holds(box, m));
  for (let r = box[0]; r <= box[2]; r += what.rows) for (let c = box[1]; c <= box[3]; c += what.cols) what.work(sheet, r, c);
}

/** Whether cells that were cut can be moved here, or why not. */
export function movable({ sheet: from, box }, to, r, c) {
  const there = [r, c, r + box[2] - box[0], c + box[3] - box[1]];
  for (const t of to.book.tables) if (t.sheet === from && meets(t.box, box) && !(holds(t.box, box) && box[0] >= t.box[0] + t.heads) || t.sheet === to && meets(t.box, there) && !(holds(t.box, there) && there[0] >= t.box[0] + t.heads)) return `'${t.name}' table ke hisse khiskaye nahi ja sakte. Copy karke paste karein.`;
  return room(to, there, { rows: box[2] - box[0] + 1, cols: box[3] - box[1] + 1 }).why;
}

/** Whether a table with a name is there: Excel has no merged cells in it. */
export const tabled = (sheet, box) => sheet.book.tables.some((t) => t.sheet === sheet && meets(t.box, box));

// ---------- looks ----------
/** Changes how cells look. change: as CellStyles.like() takes it. */
export function dress(sheet, box, change) {
  const { styles } = sheet.book, [top, left, bottom, right] = box, high = bottom === HIGH, wide = right === WIDE, [, , z, x] = used(sheet, box);
  if (high) for (let c = left; c <= Math.min(right, wide ? sheet.wide : right); c++) sheet.spread(c, { style: styles.like(sheet.col(c)?.style ?? 0, change) });
  for (let r = top; r <= (high ? z : bottom); r++) {
    if (high && !sheet.rows[r]) continue;
    if (wide && !high) sheet.lay(r, { style: styles.like(sheet.format(r, WIDE), change) });
    for (let c = left; c <= (wide ? x : right); c++) if (!(high || wide) || sheet.cell(r, c)) sheet.put(r, c, { s: styles.like(sheet.format(r, c), change) });
  }
}

/** Makes one cell of an area, with what stands in its first one. */
export function join(sheet, box) {
  const [top, left, bottom, right] = box, { styles } = sheet.book;
  sheet.merges = [...sheet.merges.filter((m) => !meets(m, box)), box];
  for (let r = top; r <= bottom; r++) for (let c = left; c <= right; c++) sheet.put(r, c, { ...r > top || c > left ? sheet.empty(r, c) ? {} : { v: null } : {}, s: styles.like(sheet.format(top, left), { side: 'center' }) });
}
export function part(sheet, box) { sheet.merges = sheet.merges.filter((m) => !meets(m, box)); }

// ---------- sums and series ----------
/** Where the sums of these cells go, and their formulas: [row, column, formula]. For an empty cell those of the numbers above it, or left of it; for a number that of its column. */
export function sums(sheet, box) {
  const [top, left, bottom, right] = used(sheet, box), number = (r, c) => typeof sheet.value(r, c) === 'number';
  if (box[0] === box[2] && box[1] === box[3]) {
    let a = top, b = left;
    if (!sheet.empty(top, left)) { if (!number(top, left)) return []; while (number(a, left)) a++; return sheet.empty(a, left) ? sums(sheet, [a, left, a, left]) : []; }
    while (a > 1 && number(a - 1, left)) a--;
    while (b > 1 && number(top, b - 1)) b--;
    return a < top ? [[top, left, `SUM(${areaName([a, left, top - 1, left])})`]] : b < left ? [[top, left, `SUM(${areaName([top, b, top, left - 1])})`]] : [];
  }
  const all = [], own = bottom > top && Array.from({ length: right - left + 1 }, (_, i) => sheet.empty(bottom, left + i)).every(Boolean) ? 1 : 0, z = bottom - own;                   // an empty last row was chosen for the sums
  if (top === z) return right > left && number(top, left) ? [[top, right + 1, `SUM(${areaName([top, left, top, right])})`]].filter(([r, c]) => sheet.empty(r, c)) : [];
  for (let c = left; c <= right; c++) { let n = 0; for (let r = top; r <= z; r++) n += number(r, c); if (n && sheet.empty(z + 1, c)) all.push([z + 1, c, `SUM(${areaName([top, c, z, c])})`]); }
  return all;
}

/** Fills an area from its first row: formulas and texts are the same in all rows, two numbers go on in their steps. */
export function down(sheet, box) {
  const [top, left, , right] = box, bottom = Math.min(box[2], Math.max(sheet.last, top + 1));
  for (let c = left; c <= right; c++) {
    const [a, b] = [0, 1].map((i) => sheet.cell(top + i, c)), steps = typeof a?.v === 'number' && a.f === undefined && typeof b?.v === 'number' && b.f === undefined && bottom > top + 1;
    for (let r = top + (steps ? 2 : 1); r <= bottom; r++) {
      if (sheet.merge(r, c)) continue;
      if (steps) sheet.put(r, c, { v: a.v + (b.v - a.v) * (r - top), s: a.s });
      else if (a?.f !== undefined) sheet.put(r, c, { v: null, f: moved(a.f, r - top, 0), s: a.s, odd: a.odd });
      else sheet.put(r, c, { v: a?.v ?? null, s: sheet.format(top, c) });
    }
  }
}
