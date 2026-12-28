// An Excel file: its sheets, how cells are changed, and how it is written again. Whatever is not changed goes back as it was: charts, photos, macros, colours.
// Rows and cells are never changed, only replaced by new ones. So a step back is to take the old ones again.
import { Calc } from './calc.js';
import { BLANK, CellStyles, themeOf } from './cellstyle.js';
import { altered, area, areaName, moved, place, shown } from './formula.js';
import { elsewhere, follow, needed } from './follow.js';
import { plain, serial, show } from './numbers.js';
import { REL, TOP, relations } from './parts.js';
import { Table, free, recalled, unnamed } from './tables.js';
import { decode, encode, parse } from './xml.js';
import { unzip, zip } from './zip.js';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const STEPS = 100;                                                              // that can be taken back
const AFTER = /<(?:mergeCells|phoneticPr|conditionalFormatting|dataValidations|hyperlinks|printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)[\s>\/]|<\/worksheet>/;
const attribute = (tag, name) => { const i = tag.indexOf(` ${name}="`); return i < 0 ? undefined : decode(tag.slice(i + name.length + 3, tag.indexOf('"', i + name.length + 3))); };
const placed = (tag, name, value) => { const bare = tag.replace(new RegExp(` ${name}="[^"]*"`), ''); return value === undefined ? bare : bare.replace(/(\/?>)$/, ` ${name}="${encode(String(value))}"$1`); };
const column = (s, i, z) => { let n = 0; for (; i < z; i++) { const c = s.charCodeAt(i); if (c < 65) break; n = n * 26 + c - 64; } return n; };
const key = (r, c) => r * 16384 + c;
/** A new list with n places more, or fewer, from this one on. */
const spaced = (all, at, n) => all.slice(0, at).concat(n > 0 && at < all.length ? Array(n) : [], all.slice(n < 0 ? at - n : at));
const EMPTY = `${TOP}<worksheet xmlns="${MAIN}" xmlns:r="${REL}"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData/><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;

/** v: null, a number, a text, true, false or { error }; s: its format; f: its formula; from, to: where it is in the source, while it is as it was; odd: of a formula for several cells, which only Excel works out, what is in its tag; more: what else is in the cell's tag. */
class Cell { constructor(v, s, f, from = -1, to = -1, odd, more) { this.v = v; this.s = s; this.f = f; this.from = from; this.to = to; this.odd = odd; this.more = more; } }

/** A row. tag: its first tag; from, to: as those of a cell; its cells are read when they are needed. */
class Row {
  constructor(sheet, tag, open, from, to, all) { this.sheet = sheet; this.tag = tag; this.open = open; this.from = from; this.to = to; this.all = all; this.turn = -1; }
  get cells() { return this.all ??= this.sheet.read(this); }
  get high() { return this.tag.includes(' ht="') ? +attribute(this.tag, 'ht') : undefined; }
  get hidden() { return this.tag.includes(' hidden="') && /^(1|true)$/.test(attribute(this.tag, 'hidden')); }
}

export class Sheet {
  constructor(book, name, path, state) { Object.assign(this, { book, name, path, state, turn: -1, rows: [], merges: [], cols: [], head: '', tail: '', xml: '' }); }

  /** Finds the rows in the source. */
  open(xml) {
    const root = /<(?:(\w+):)?(\w+)[\s>]/.exec(xml.slice(xml.indexOf('?>') + 1));
    if (root?.[1]) xml = xml.replaceAll('<' + root[1] + ':', '<').replaceAll('</' + root[1] + ':', '</').replace('xmlns:' + root[1] + '=', 'xmlns=');
    this.chart = root?.[2] !== 'worksheet';
    if (this.chart) return this;
    this.xml = xml;
    const from = xml.search(/<sheetData[\s>\/]/), open = xml.indexOf('>', from) + 1, bare = xml[open - 2] === '/', end = bare ? open : xml.indexOf('</sheetData>', open);
    if (from < 0 || end < 0) throw new Error('sheetData');
    for (let i = bare ? -1 : xml.indexOf('<row', open), n = 0; i >= 0 && i < end;) {
      const z = xml.indexOf('>', i) + 1, tag = xml.slice(i, z), to = xml[z - 2] === '/' ? z : xml.indexOf('</row>', z) + 6;
      n = +(attribute(tag, 'r') ?? n + 1);
      this.rows[n] = new Row(this, tag, z, i, to, undefined);
      i = xml.indexOf('<row', to);
    }
    this.head = xml.slice(0, from); this.tail = xml.slice(bare ? open : end + 12);
    const top = parse(this.head + '</worksheet>'), low = parse(`<worksheet>${this.tail}`), format = top.one('sheetFormatPr'), view = top.one('sheetViews', 'sheetView'), pane = view?.one('pane');
    this.cols = (top.one('cols')?.all('col') ?? []).map((e) => ({ min: +e.get('min'), max: +e.get('max'), width: +(e.get('width') ?? 0) || undefined, hidden: /^(1|true)$/.test(e.get('hidden') ?? ''), style: +(e.get('style') ?? 0), tag: e.xml }));
    this.merges = (low.one('mergeCells')?.all('mergeCell') ?? []).map((e) => area(e.get('ref')));
    this.usual = { high: +(format?.get('defaultRowHeight') ?? 15), wide: +(format?.get('defaultColWidth') ?? 0) || undefined, base: +(format?.get('baseColWidth') ?? 8), hidden: format?.get('zeroHeight') === '1' };
    this.frozen = pane && /^frozen/.test(pane.get('state') ?? '') ? [Math.floor(+(pane.get('ySplit') ?? 0)), Math.floor(+(pane.get('xSplit') ?? 0)), pane.get('topLeftCell')] : [0, 0];
    this.top = view?.get('topLeftCell'); this.lines = view?.get('showGridLines') !== '0'; this.leftward = view?.get('rightToLeft') === '1';
    const at = view?.all('selection').at(-1);
    this.at = at?.get('activeCell') ? area(at.get('activeCell')).slice(0, 2) : [1, 1];
    this.locked = low.one('sheetProtection') !== undefined && /^(1|true)$/.test(low.one('sheetProtection').get('sheet') ?? '0');
    this.filtered = low.one('autoFilter')?.one('filterColumn') !== undefined;
    this.pictures = low.one('drawing') !== undefined;
    this.first = { rows: this.rows, merges: this.merges, cols: this.cols, head: this.head, tail: this.tail, chosen: / tabSelected="(1|true)"/.test(this.head) };
    return this;
  }

  /** The rows of the file in which this stands. */
  having(what) {
    const known = this.finds ??= new Map();
    if (!known.has(what)) {
      const { xml, first } = this, found = new Set();
      known.set(what, found);
      let i = xml.indexOf(what);
      for (const row of first?.rows ?? []) { if (i < 0) break; if (!row || row.to <= i) continue; if (i < row.from) i = xml.indexOf(what, row.from); if (i >= 0 && i < row.to) { found.add(row); i = xml.indexOf(what, row.to); } }
    }
    return known.get(what);
  }
  /** The rows that have formulas, with their numbers. */
  *sums() { const some = this.having('<f'); for (let r = 1; r < this.rows.length; r++) { const row = this.rows[r]; if (row && (row.from < 0 || some.has(row))) yield [r, row]; } }
  get changed() { const { first } = this; return !first || ['rows', 'merges', 'cols', 'head', 'tail'].some((k) => this[k] !== first[k]); }

  // ---------- reading ----------
  read(row) {
    const { xml, book } = this, all = [];
    if (row.from < 0) return all;
    for (let i = xml.indexOf('<c', row.open), c = 0; i >= 0 && i < row.to;) {
      const z = xml.indexOf('>', i) + 1, tag = xml.slice(i, z), empty = xml[z - 2] === '/', to = empty ? z : xml.indexOf('</c>', z) + 4, ref = tag.indexOf(' r="');
      c = ref < 0 ? c + 1 : column(tag, ref + 4, tag.length);
      const s = +(attribute(tag, 's') ?? 0);
      if (empty) all[c] = new Cell(null, s, undefined, i, to);
      else {
        const inside = xml.slice(z, to - 4), kind = attribute(tag, 't'), a = inside.indexOf('<v>'), v = a < 0 ? /<v\s[^>]*>([^<]*)</.exec(inside)?.[1] ?? '' : inside.slice(a + 3, inside.indexOf('</v>', a)), m = inside.includes('<f') ? /<f([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(inside) : undefined;
        const value = kind === 's' ? v === '' ? null : book.string(+v) : kind === 'inlineStr' ? textOf(inside) : kind === 'str' ? decode(v) : v === '' ? null : kind === 'b' ? v === '1' : kind === 'e' ? { error: decode(v) } : kind === 'd' ? dayOf(v, book.old) : +v;
        const cell = all[c] = new Cell(value, s, undefined, i, to, undefined, / (?:cm|vm|ph)="/.test(tag) ? tag.match(/ (?:cm|vm|ph)="[^"]*"/g).join('') : undefined);
        if (m) {
          const type = attribute(m[1], 't');
          if (type === 'shared') { const first = this.master(attribute(m[1], 'si')); cell.f = m[2] ? decode(m[2]) : first && moved(first.f, +(attribute(row.tag, 'r') ?? this.rows.indexOf(row)) - first.r, c - first.c); cell.shared = true; }
          else { cell.f = m[2] ? decode(m[2]) : ''; if (type === 'array' || type === 'dataTable') cell.odd = m[1]; }
        }
      }
      i = xml.indexOf('<c', to);
    }
    return all;
  }

  /** The formula that several cells share, and where it stands. */
  master(n) {
    if (!this.masters) {
      this.masters = new Map();
      for (const m of this.xml.matchAll(/<c([^>]*)><f([^>]* t="shared"[^>]*)>([^<]+)<\/f>/g)) { const [r, c] = area(attribute(m[1], 'r') ?? 'A1'), si = attribute(m[2], 'si'); if (!this.masters.has(si)) this.masters.set(si, { f: decode(m[3]), r, c }); }
    }
    return this.masters.get(n);
  }

  cell(r, c) { return this.rows[r]?.cells[c]; }
  value(r, c) { return this.rows[r]?.cells[c]?.v ?? null; }
  formula(r, c) { return this.rows[r]?.cells[c]?.f; }
  /** As it is written: "=A1+1", or the value with all its digits. */
  typed(r, c) { const x = this.cell(r, c); return x === undefined ? '' : x.f !== undefined ? '=' + shown(x.f) : x.v === null ? '' : typeof x.v === 'number' ? plain(x.v) : typeof x.v === 'boolean' ? x.v ? 'TRUE' : 'FALSE' : x.v.error ?? x.v; }
  empty(r, c) { const x = this.cell(r, c); return x === undefined || x.f === undefined && (x.v === null || x.v === ''); }
  /** The format of a cell: its own, or that of its row or column. */
  format(r, c) { const x = this.cell(r, c); if (x) return x.s; const { tag } = this.rows[r] ?? { tag: '' }; return tag.includes(' customFormat="1"') ? +(attribute(tag, 's') ?? 0) : this.col(c)?.style ?? 0; }
  look(r, c) { return this.book.styles.look(this.format(r, c)); }
  /** As the user sees it: { text, color }. */
  seen(r, c, room) { const x = this.cell(r, c); return x ? show(x.v, this.book.styles.look(x.s).code, { room, old: this.book.old }) : { text: '' }; }

  each(top, left, bottom, right, work) {
    const z = Math.min(bottom, this.rows.length - 1);
    for (let r = Math.max(1, top); r <= z; r++) { const all = this.rows[r]?.cells; if (all) for (let c = left, x = Math.min(right, all.length - 1); c <= x; c++) { const cell = all[c]; if (cell !== undefined && cell.v !== null) work(cell.v, r, c); } }
  }

  get last() { return this.rows.length - 1; }
  /** The last column that anything is in. */
  get wide() { if (this.widest === undefined) { this.widest = 1; for (const row of this.rows) if (row) this.widest = Math.max(this.widest, row.all ? row.all.length - 1 : this.end(row)); } return this.widest; }
  end({ from, to }) { const i = this.xml.lastIndexOf('<c ', to), r = i < from ? -1 : this.xml.indexOf(' r="', i); return r < 0 || r > to ? Math.max(1, this.xml.slice(from, to).match(/<c[ >]/g)?.length ?? 0) : column(this.xml, r + 4, r + 8); }              // some programs leave out where a cell stands
  col(c) { return this.cols.find((x) => c >= x.min && c <= x.max); }
  hidden(r) { return this.rows[r]?.hidden ?? false; }
  /** How wide a column is, in letters: a little more than what fits in, for the room beside it. */
  width(c) { return this.col(c)?.width ?? this.usual.wide ?? (Math.trunc((this.usual.base * this.book.styles.digit + 5) / 8) * 8 + 8) / this.book.styles.digit; }

  /** The merged area that a cell is in. */
  merge(r, c) {
    if (this.known !== this.merges) { this.known = this.merges; this.inside = new Map(); this.large = []; for (const m of this.merges) if ((m[2] - m[0] + 1) * (m[3] - m[1] + 1) > 4000) this.large.push(m); else for (let y = m[0]; y <= m[2]; y++) for (let x = m[1]; x <= m[3]; x++) this.inside.set(key(y, x), m); }
    return this.inside.get(key(r, c)) ?? this.large.find((m) => r >= m[0] && r <= m[2] && c >= m[1] && c <= m[3]);
  }

  // ---------- changing; only in Book.act() ----------
  /** A row that may be changed in this step. */
  own(r) {
    const { book } = this;
    if (this.turn !== book.turn) { this.turn = book.turn; this.rows = this.rows.slice(); }
    const row = this.rows[r];
    if (row?.turn === book.turn) return row;
    const now = new Row(this, row ? placed(row.tag.replace(/\s*\/>$/, '>'), 'spans') : `<row r="${r}">`, 0, -1, -1, row?.cells.slice() ?? []);
    now.turn = book.turn;
    return this.rows[r] = now;
  }

  /** Changes a cell: { v, f, s, odd }; what is not given stays. A value takes the formula away. */
  put(r, c, { v, f, s, odd }) {
    const table = v !== undefined || f !== undefined ? this.book.tables.find((t) => t.sheet === this && t.heads && r === t.box[0] && t.has(r, c)) : undefined;
    if (table) { v = this.book.head(table, c - table.box[1], f === undefined ? v : '=' + f); f = undefined; }
    const old = this.cell(r, c), row = this.own(r), value = v !== undefined;
    const now = new Cell(value ? v : old?.v ?? null, s ?? old?.s ?? this.format(r, c), f ?? (value ? undefined : old?.f), -1, -1, f !== undefined ? odd?.replace(/ ref="[A-Z]+\d+"/, ` ref="${place(r, c)}"`) : value ? undefined : old?.odd, value || f !== undefined ? undefined : old?.more);
    row.cells[c] = now;
    if (row.tag.includes(' ht="') && !/ customHeight="(?:1|true)"/.test(row.tag)) row.tag = placed(row.tag, 'ht');                    // the user has not said how high it is: as high as its text
    if (this.widest !== undefined && c > this.widest) this.widest = c;
    if (value || f !== undefined) this.book.touch(this, r, c, old?.f !== undefined || now.f !== undefined ? now : undefined);
  }

  /** What a formula has given. */
  answer(r, c, v) { const x = this.cell(r, c); if (x.v !== v && !(typeof v === 'object' && x.v?.error === v.error)) this.own(r).cells[c] = new Cell(v, x.s, x.f, -1, -1, x.odd, x.more?.replace(/ vm="[^"]*"/, '')); }

  /** Changes a column: { width: in letters, best: not the user but its text has given it, hidden, style: the format of its empty cells }. */
  spread(c, change) {
    const old = this.col(c) ?? { min: c, max: c, style: 0, hidden: false, tag: '<col/>' }, now = { ...old, min: c, max: c, ...change }, mark = (tag, all) => Object.entries(all).reduce((t, [k, v]) => placed(t, k, v || undefined), tag);
    now.tag = mark(now.tag, { width: Math.round((now.width ?? this.width(c)) * 1e4) / 1e4, customWidth: +(now.width !== undefined), hidden: +now.hidden, style: now.style, ...change.width === undefined ? {} : { bestFit: +(change.best ?? false) } });
    this.cols = [...this.cols.filter((x) => x !== old), now, ...old.min < c ? [{ ...old, max: c - 1 }] : [], ...old.max > c ? [{ ...old, min: c + 1 }] : []].sort((a, b) => a.min - b.min);
  }

  /** How high a row is, in pt; undefined: as high as it needs. by: the user has said it. */
  rise(r, high, by) { const row = this.own(r); row.tag = placed(placed(row.tag, 'ht', high === undefined ? undefined : Math.round(high * 100) / 100), 'customHeight', by && high !== undefined ? 1 : undefined); }
  /** Shows or hides a row, or gives its empty cells a format: { hidden, style }. */
  lay(r, { hidden, style }) {
    const row = this.own(r);
    if (hidden !== undefined) row.tag = placed(row.tag, 'hidden', hidden ? 1 : undefined);
    if (style !== undefined) row.tag = placed(placed(row.tag, 's', style || undefined), 'customFormat', style ? 1 : undefined);
  }

  /** Takes rows or columns in (n above 0) before this one, or away. */
  shift(rows, at, n) {
    const { book } = this, z = at - n, i = rows ? 0 : 1, most = rows ? 1048576 : 16384, map = (box) => {
      const now = [...box];
      if (box[i] < 2 && (box[i] === 0 || box[i + 2] === most)) return now;                            // whole columns, when rows are taken in
      if (n > 0) { if (box[i] >= at) now[i] += n; if (box[i + 2] >= at) now[i + 2] = Math.min(most, now[i + 2] + n); return now[i] > most ? undefined : now; }
      if (box[i] >= at && box[i + 2] < z) return;
      now[i] = box[i] >= z ? box[i] + n : Math.min(box[i], at); now[i + 2] = box[i + 2] === most ? most : box[i + 2] >= z ? box[i + 2] + n : box[i + 2] >= at ? at - 1 : box[i + 2];
      return now;
    }, me = this.name.toLowerCase(), here = (text, sheet) => altered(text, (box, on) => (on ?? sheet?.name)?.toLowerCase() === me ? map(box) : box), named = [], heads = [];
    book.tables = book.tables.flatMap((t) => {                                  // first those that lose columns, or are no table any more: formulas cannot name them
      if (t.sheet !== this) return [t];
      const now = t.shifted(map, rows, at, n), gone = (c) => !rows && n < 0 && c + t.box[1] >= at && c + t.box[1] < z;
      if (!now) { named.push((f, on, r) => unnamed(f, t, on, r)); book.drop(t); return []; }
      if (t.columns.some((_, c) => gone(c))) named.push((f) => recalled(f, t, (c, name) => gone(c) ? undefined : name));
      if (now.heads) for (let c = now.columns.length; n > 0 && !rows && at > t.box[1] && at <= t.box[3] && c-- > 0;) if (c + t.box[1] >= at && c + t.box[1] < at + n) heads.push([t.box[0], c + t.box[1], now.columns[c]]);
      return [now];
    });
    book.formulas((x, s, r, c) => {
      const f = here(named.reduce((text, change) => change(text, s, r), x.f), s), odd = s === this ? x.odd?.replace(/ (ref|r1|r2)="([^"]*)"/g, (all, name, ref) => { const now = map(area(ref)); return now ? ` ${name}="${areaName(now)}"` : all; }) : x.odd;
      if (f !== x.f || odd !== x.odd || x.shared) s.own(r).cells[c] = new Cell(x.v, x.s, f, -1, -1, odd, x.more);
    });
    if (named.length) { const change = (text, on, r) => named.reduce((t, work) => work(t, on, r), text); book.names = book.names.map((x) => ({ ...x, text: change(x.text) })); book.tables = book.tables.map((t) => t.changed((f) => change(f, t.sheet, t.box[0] + t.heads))); }
    if (rows) {
      const like = this.rows[at - 1];
      this.rows = spaced(this.rows, at, n); this.turn = book.turn;
      if (like) for (let r = at; r < at + n; r++) this.own(r).all = like.cells.map((x) => new Cell(null, x.s));                                 // as those above it
    } else {
      for (let r = 1; r < this.rows.length; r++) if (this.rows[r]?.cells.length >= at) {
        const row = this.own(r), s = row.all[at - 1]?.s;
        row.all = spaced(row.all, at, n);
        if (s !== undefined) for (let c = at; c < at + n; c++) row.all[c] = new Cell(null, s);
      }
      this.cols = this.cols.flatMap((x) => { const now = map([1, x.min, 1, x.max]); return now ? [{ ...x, min: now[1], max: Math.min(16384, now[3]) }] : []; });
      const left = this.cols.find((x) => x.max === at - 1);
      if (n > 0 && left) this.cols = [...this.cols, { ...left, min: at, max: at + n - 1, hidden: false, tag: placed(left.tag, 'hidden') }].sort((a, b) => a.min - b.min);
      this.widest = undefined;
    }
    this.merges = this.merges.map(map).filter((m) => m && (m[0] !== m[2] || m[1] !== m[3]));
    if (this.frozen[i] >= at) this.freeze(i, Math.max(0, this.frozen[i] + (n > 0 ? n : -Math.min(-n, this.frozen[i] - at + 1))));
    follow(book, this, { rows, at, n, map, here });
    for (const [r, c, name] of heads) this.own(r).cells[c] = new Cell(name, this.format(r, c));
    book.calc.renew(); book.everything = true;
  }

  /** So many rows (i = 0) or columns (i = 1) stay on the screen. */
  freeze(i, n) {
    this.frozen = [...this.frozen]; this.frozen[i] = n;
    const [r, c] = this.frozen, side = r && c ? 'bottomRight' : r ? 'bottomLeft' : 'topRight', pane = r || c ? `<pane${c ? ` xSplit="${c}"` : ''}${r ? ` ySplit="${r}"` : ''} topLeftCell="${place(r + 1, c + 1)}" activePane="${side}" state="frozen"/>` : '';
    let head = this.head.replace(/<pane [^>]*\/>/, '').replace(/<selection [^>]*pane="[^"]*"[^>]*\/>/g, '');
    if (!/<sheetView[\s>]/.test(head)) head = head.replace(/(?=<(?:sheetFormatPr|cols)[\s>\/])|$/, '<sheetViews><sheetView workbookViewId="0"/></sheetViews>');
    this.head = head.replace(/<sheetView(\s[^>]*?)?(\/?)>/, (_, more = '', end) => `<sheetView${more}>${pane}${end ? '</sheetView>' : ''}`);
  }

  /** The cells that one formula has filled together, as [top, left, bottom, right]: none of them can be changed alone. */
  get filled() {
    if (this.arrays?.rows !== this.rows) {
      const all = [];
      if (/ t="(?:array|dataTable)"/.test(this.xml)) for (const [, row] of this.sums()) row.cells.forEach((x) => { const ref = x.odd && / ref="([^"]*)"/.exec(x.odd)?.[1]; if (ref?.includes(':')) all.push(area(ref)); });
      this.arrays = { rows: this.rows, all };
    }
    return this.arrays.all;
  }

  // ---------- writing ----------
  write() {
    const { xml, rows, book } = this, out = [], shared = this.having('t="shared"');
    let wide = 1, first = 0;
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;
      first ||= r;
      if (row.from >= 0 && +(attribute(row.tag, 'r') ?? -1) === r && !shared.has(row)) { out.push(xml.slice(row.from, row.to)); continue; }
      const cells = [];
      row.cells.forEach((x, c) => { cells.push(this.source(x, place(r, c), xml)); wide = Math.max(wide, c); });
      if (cells.length || / (ht|s|hidden|outlineLevel|collapsed)="/.test(row.tag)) out.push(placed(row.tag.replace(/\s*\/>$/, '>').replace(/<row[^>]*? r="\d+"|<row/, (all) => all.includes(' r="') ? all.replace(/ r="\d+"/, ` r="${r}"`) : `<row r="${r}"`), 'spans'), ...cells, '</row>');
    }
    const cols = this.cols.map((x) => placed(placed(x.tag.replace(/\s*(\/?>).*$/s, '/>'), 'max', x.max), 'min', x.min)).join(''), merges = this.merges.length ? `<mergeCells count="${this.merges.length}">${this.merges.map((m) => `<mergeCell ref="${areaName(m)}"/>`).join('')}</mergeCells>` : '';
    let { head, tail } = this;
    head = head.replace(/<cols>[\s\S]*?<\/cols>|<cols\/>/, '') + (cols && `<cols>${cols}</cols>`);
    head = head.replace(/<dimension [^>]*\/>/, `<dimension ref="${areaName([first || 1, 1, Math.max(1, rows.length - 1), Math.max(wide, this.wide)])}"/>`).replace(/ tabSelected="1"/, '');
    if (this === book.sheets[book.active]) head = /<sheetView[\s>]/.test(head) ? head.replace('<sheetView ', '<sheetView tabSelected="1" ') : head;
    tail = tail.replace(/<mergeCells[\s\S]*?<\/mergeCells>/, '');
    if (merges) { const i = tail.search(AFTER); tail = tail.slice(0, i) + merges + tail.slice(i); }
    return `${head}<sheetData>${out.join('')}</sheetData>${tail}`;
  }

  source(x, ref, xml) {
    if (x.from >= 0 && !x.shared) { const all = xml.slice(x.from, x.to); return all.startsWith(`<c r="${ref}"`) ? all : `<c r="${ref}"` + all.slice(2).replace(/^([^>]*?) r="[^"]*"/, '$1'); }
    const { v } = x, s = (x.s ? ` s="${x.s}"` : '') + (x.more ?? ''), f = x.f === undefined ? '' : x.f === '' ? `<f${x.odd ?? ''}/>` : `<f${x.odd ?? ''}>${encode(x.f)}</f>`;
    if (v === null) return f ? `<c r="${ref}"${s}>${f}</c>` : `<c r="${ref}"${s}/>`;
    if (typeof v === 'number') return `<c r="${ref}"${s}>${f}<v>${v}</v></c>`;
    if (typeof v === 'boolean') return `<c r="${ref}"${s} t="b">${f}<v>${+v}</v></c>`;
    if (typeof v === 'object') return `<c r="${ref}"${s} t="e">${f}<v>${encode(v.error)}</v></c>`;
    return f ? `<c r="${ref}"${s} t="str">${f}<v>${encode(v)}</v></c>` : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${encode(v)}</t></is></c>`;
  }
}

/** The text of a shared or inline string, without the reading aids of Asian texts. */
const textOf = (xml) => { let t = ''; for (const m of xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) t += decode(m[1]); return t.replace(/_x([0-9A-F]{4})_/g, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/\r\n?/g, '\n'); };
const dayOf = (v, old) => { const m = /^(\d+)-(\d+)-(\d+)(?:T(\d+):(\d+):([\d.]+))?/.exec(v); return m ? serial(+m[1], +m[2], +m[3], old) + (+(m[4] ?? 0) * 3600 + +(m[5] ?? 0) * 60 + +(m[6] ?? 0)) / 86400 : v; };

export class Book {
  sheets = []; names = []; tables = []; touched = []; turn = 0; steps = []; at = 0; parts = new Map(); calc = new Calc(this);

  static async open(bytes) {
    const book = new Book(), files = book.files = unzip(bytes), text = (path) => files.get(path)?.text();
    const start = Object.values(await relations(files, '')).find((r) => /\/officeDocument$/.test(r.type))?.target ?? 'xl/workbook.xml';
    const [workbook, types, rels, links] = await Promise.all([text(start), text('[Content_Types].xml'), text(relsOf(start)), relations(files, start)]);
    if (!workbook) throw new Error('workbook.xml');
    const source = unprefixed(workbook), root = parse(source), one = (kind) => Object.values(links).find((r) => r.type.endsWith('/' + kind))?.target;
    Object.assign(book, { path: start, workbook: source, types, rels, links, old: /^(1|true)$/.test(root.one('workbookPr')?.get('date1904') ?? '') });
    book.paths = { strings: one('sharedStrings'), styles: one('styles') };
    const [strings, styles, theme] = await Promise.all([book.paths.strings, book.paths.styles, one('theme')].map((p) => p && text(p)));
    book.styles = new CellStyles(parse(styles ? unprefixed(styles) : BLANK), themeOf(theme && parse(theme)));
    book.texts = strings ? unprefixed(strings) : '';
    book.sheets = await Promise.all(root.one('sheets').all('sheet').map(async (e) => {
      const { target } = links[e.get('r:id') ?? /:id="([^"]*)"/.exec(e.xml)?.[1]] ?? {}, s = new Sheet(book, e.get('name'), target, e.get('state') ?? 'visible');
      s.tag = e.xml;
      return s.open(await text(target) ?? '<worksheet><sheetData/></worksheet>');
    }));
    book.origin = book.sheets;
    if (!book.sheets.some((s) => !s.chart)) throw new Error('koi sheet nahi');
    book.names = (root.one('definedNames')?.all('definedName') ?? []).map((e) => ({ name: e.get('name'), sheet: e.get('localSheetId') === undefined ? undefined : book.sheets[+e.get('localSheetId')], text: e.text, tag: e.source.slice(e.from, e.open) }));
    book.active = Math.min(book.sheets.length - 1, +(root.one('bookViews', 'workbookView')?.get('activeTab') ?? 0));
    if (book.sheets[book.active].chart || book.sheets[book.active].state !== 'visible') book.active = Math.max(0, book.sheets.findIndex((s) => !s.chart && s.state === 'visible'));
    await Promise.all(book.sheets.map(async (s) => {                             // tables with a name, for the formulas
      s.links = await relations(files, s.path); s.rels = await text(relsOf(s.path));
      for (const { type, target } of Object.values(s.links)) if (type.endsWith('/table')) { const t = await text(target); if (t) book.tables.push(new Table(target, s, unprefixed(t))); }
    }));
    book.fresh();
    return book;
  }

  static async blank() {
    const part = (name, type) => `<Override PartName="/xl/${name}.xml" ContentType="${TYPE}${type}+xml"/>`, rels = (...all) => `${TOP}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
    return Book.open(await zip([], [
      ['[Content_Types].xml', `${TOP}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('workbook', 'sheet.main')}${part('worksheets/sheet1', 'worksheet')}${part('styles', 'styles')}</Types>`],
      ['_rels/.rels', rels(['officeDocument', 'xl/workbook.xml'])], ['xl/_rels/workbook.xml.rels', rels(['worksheet', 'worksheets/sheet1.xml'], ['styles', 'styles.xml'])],
      ['xl/workbook.xml', `${TOP}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/worksheets/sheet1.xml', EMPTY], ['xl/styles.xml', BLANK],
    ]));
  }

  /** A text that cells share. They are found once and read when they are needed. */
  string(n) {
    if (!this.places) { this.places = []; this.strings = []; const { texts } = this; for (let i = texts.indexOf('<si'); i >= 0;) { const z = texts.indexOf('>', i), end = texts[z - 1] === '/' ? z + 1 : texts.indexOf('</si>', z) + 5; if (/[\s>\/]/.test(texts[i + 3])) this.places.push(i, end); i = texts.indexOf('<si', end); } }
    return this.strings[n] ??= textOf(this.texts.slice(this.places[2 * n], this.places[2 * n + 1]));
  }

  sheet(name) { const low = name.toLowerCase(); return this.sheets.find((s) => !s.chart && s.name.toLowerCase() === low); }
  name(name, sheet) { const low = name.toLowerCase(), all = this.names.filter((x) => x.name?.toLowerCase() === low); return (all.find((x) => x.sheet === sheet) ?? all.find((x) => !x.sheet))?.text; }

  /** The cells that a name like Staff[[#This Row],[Basic]] stands for, for a formula in this row. */
  table(name, spec, sheet, row) { const low = name.toLowerCase(); return this.tables.find((t) => t.name.toLowerCase() === low)?.cells(spec, sheet, row); }

  /** Another heading for a column of a table: gives the name that it has now. */
  head(table, i, text) {
    const name = free(text === null ? '' : typeof text === 'string' ? text : typeof text === 'number' ? plain(text) : String(text.error ?? text).toUpperCase(), table.columns.filter((_, k) => k !== i));
    if (name === table.columns[i]) return name;
    const change = (f) => recalled(f, table, (k, old) => k === i ? name : old);
    this.formulas((x, s, r, c) => { const f = change(x.f); if (f !== x.f) s.own(r).cells[c] = new Cell(x.v, x.s, f, -1, -1, x.odd, x.more); });
    this.names = this.names.map((x) => ({ ...x, text: change(x.text) }));
    this.tables = this.tables.map((t) => (t === table ? t.renamed(i, name) : t).changed(change));
    this.calc.renew();
    return name;
  }

  /** A table has other rows now: the formulas that name it read other cells. */
  resized(table, now) {
    this.tables = this.tables.map((t) => t === table ? now : t);
    this.calc.forget((name) => name.includes('['));
    this.formulas((x, s, r, c) => { if (x.f.includes('[')) this.touch(s, r, c, x); });
  }

  /** Moves cells to another place, also on another sheet: what was there is gone, and formulas that name them go with them. */
  move(from, box, to, r, c) {
    const [top, left, bottom, right] = box, down = r - top, across = c - left, cells = [], here = (s, y, x) => s === from && y >= top && y <= bottom && x >= left && x <= right;
    const follows = (text, was, now) => altered(text, (b, name) => {            // was, now: the sheet that the formula is in, before and after
      const on = name === undefined ? was : this.sheet(name), goes = on !== undefined && here(on, b[0], b[1]) && here(on, b[2], b[3]), at = goes ? to : on;
      return [...goes ? [b[0] + down, b[1] + across, b[2] + down, b[3] + across] : b, name === undefined ? at === now ? undefined : at?.name : at === on ? undefined : at.name];
    });
    this.formulas((x, s, y, z) => {
      const f = follows(x.f, s, here(s, y, z) ? to : s);
      if (f !== x.f) { const now = s.own(y).cells[z] = new Cell(x.v, x.s, f, -1, -1, x.odd, x.more); if (!here(s, y, z)) this.touch(s, y, z, now); }
    });
    this.names = this.names.map((x) => ({ ...x, text: follows(x.text) }));
    for (let y = top; y <= Math.min(bottom, from.last); y++) for (let x = left; x <= Math.min(right, from.wide); x++) { const cell = from.cell(y, x); if (cell) { cells.push([y + down, x + across, cell]); delete from.own(y).cells[x]; this.touch(from, y, x, cell.f === undefined ? undefined : new Cell(null, 0)); } }
    const kept = from.merges.filter((m) => here(from, m[0], m[1])), end = [r + bottom - top, c + right - left];
    from.merges = from.merges.filter((m) => !kept.includes(m));
    to.merges = [...to.merges.filter((m) => m[2] < r || m[0] > end[0] || m[3] < c || m[1] > end[1]), ...kept.map((m) => m.map((n, i) => n + (i % 2 ? across : down)))];
    for (let y = r; y <= Math.min(end[0], to.last); y++) for (let x = c; x <= Math.min(end[1], to.wide); x++) if (to.cell(y, x)) { const { f } = to.cell(y, x); delete to.own(y).cells[x]; this.touch(to, y, x, f === undefined ? undefined : new Cell(null, 0)); }
    for (const [y, x, cell] of cells) to.put(y, x, cell);
  }

  /** Takes a table away; its cells stay. */
  drop({ path, sheet }) {
    const parts = this.parts = new Map(this.parts), rels = relsOf(sheet.path), id = Object.keys(sheet.links).find((k) => sheet.links[k].target === path);
    parts.set(path, null).set(rels, (parts.get(rels) ?? sheet.rels).replace(new RegExp(`<Relationship\\s[^>]*?Id="${id}"[^>]*?(?:/>|></Relationship>)`), ''));
    sheet.tail = sheet.tail.replace(new RegExp(`<tablePart\\s[^>]*?:id="${id}"[^>]*?/>`), '').replace(/<tableParts([^>]*)>([\s\S]*?)<\/tableParts>/, (_, more, inside) => { const n = inside.match(/<tablePart\s/g)?.length; return n ? `<tableParts${more.replace(/ count="\d+"/, ` count="${n}"`)}>${inside}</tableParts>` : ''; });
  }

  // ---------- steps ----------
  snap() { const { names, tables, parts, sheets, active } = this; return { names, tables, parts, sheets, active, each: sheets.map((s) => ({ s, rows: s.rows, merges: s.merges, cols: s.cols, head: s.head, tail: s.tail, frozen: s.frozen, name: s.name })) }; }
  restore(was) {
    const { list } = this.calc, same = list?.ready && ['names', 'tables', 'sheets'].every((k) => this[k] === was[k]);
    if (!same) this.calc.renew();
    Object.assign(this, { names: was.names, tables: was.tables, parts: was.parts, sheets: was.sheets, active: was.active }); this.turn++;
    for (const { s, ...own } of was.each) {
      const { rows } = s;
      Object.assign(s, own, { widest: undefined, turn: -1 });
      if (same && rows !== s.rows) for (let r = 1; r < Math.max(rows.length, s.rows.length); r++) {                            // the formulas that came back or went away
        const a = rows[r], b = s.rows[r];
        if (a !== b) for (let c = 1; c < Math.max(a?.cells.length ?? 0, b?.cells.length ?? 0); c++) if (a?.cells[c]?.f !== b?.cells[c]?.f) this.calc.enter(s, r, c, b?.cells[c]);
      }
    }
  }

  /** Changes the file in one step. on: what the screen wants to know again after a step back, as { before, after }; last: what is to be done when the formulas have their new values. */
  act(work, on = {}, last = () => {}) {
    const before = this.snap();
    this.turn++; this.touched = []; this.everything = false;
    try { work(); if (this.touched.length || this.everything) this.calc.settle(this.touched, this.everything); last(); } catch (e) { this.restore(before); throw e; }
    this.steps.length = this.at;
    this.steps.push({ before, after: this.snap(), on }); if (this.steps.length > STEPS) this.steps.shift();
    this.at = this.steps.length;
  }
  undo() { if (!this.at) return; const step = this.steps[--this.at]; this.restore(step.before); return step.on; }
  redo() { if (this.at === this.steps.length) return; const step = this.steps[this.at++]; this.restore(step.after); return step.on; }

  // ---------- formulas ----------
  /** All cells with a formula: work(cell, sheet, row, column). */
  formulas(work) { for (const s of this.sheets) for (const [r, row] of s.sums()) row.cells.forEach((x, c) => { if (x.f !== undefined) work(x, s, r, c); }); }
  /** A cell has another value. x: the cell, when it has or had a formula. */
  touch(sheet, r, c, x) { this.touched.push([sheet, r, c]); if (x && this.calc.list) { if (this.calc.list.ready) this.calc.enter(sheet, r, c, x); else this.calc.list = undefined; } }

  /** After opening: files of other programs can have formulas without a value, and those with today's date are not what they were. */
  fresh() {
    const sums = this.sheets.filter((s) => s.having('<f').size), some = (pattern) => sums.some((s) => pattern.test(s.xml));
    if (!sums.length) return;
    const everything = some(/<f[^>]*>[^<]*<\/f>\s*(?:<v\/>|<v><\/v>)?\s*<\/c>/) || / fullCalcOnLoad="(?:1|true)"/.test(this.workbook) && !this.calc.sound();
    if (everything || some(/\b(?:TODAY|NOW)\(/)) { this.turn++; this.calc.settle([], everything); }
  }

  // ---------- sheets ----------
  /** A new, empty sheet after the one that is open. */
  add(name) {
    let n = 1;
    while (this.files.has(`xl/worksheets/sheet${n}.xml`) || this.parts.has(`xl/worksheets/sheet${n}.xml`)) n++;
    const path = `xl/worksheets/sheet${n}.xml`, s = new Sheet(this, name, path, 'visible').open(EMPTY);
    s.links = {}; s.first = undefined;
    this.parts = new Map(this.parts).set(path, '');
    this.sheets = [...this.sheets.slice(0, this.active + 1), s, ...this.sheets.slice(this.active + 1)]; this.active++; this.calc.renew();
    return s;
  }

  /** Another name for a sheet, also in all formulas. */
  rename(sheet, name) {
    const me = sheet.name.toLowerCase(), here = (text) => altered(text, (box, on) => on?.toLowerCase() === me ? [...box, name] : box);
    this.formulas((x, s, r, c) => { const f = here(x.f); if (f !== x.f) s.own(r).cells[c] = new Cell(x.v, x.s, f, -1, -1, x.odd, x.more); });
    this.names = this.names.map((x) => ({ ...x, text: here(x.text) }));
    elsewhere(this, here, { from: sheet.name, to: name });
    sheet.name = name; this.calc.renew();
  }

  /** Takes a sheet away. What named its cells has an error from now on, as in Excel. */
  remove(sheet) {
    const me = sheet.name.toLowerCase(), gone = this.tables.filter((t) => t.sheet === sheet), here = (text, on, r) => altered(gone.reduce((f, t) => unnamed(f, t, on, r), text), (box, k) => k?.toLowerCase() === me ? undefined : box);
    this.sheets = this.sheets.filter((s) => s !== sheet); this.active = Math.max(0, this.sheets.findIndex((s) => !s.chart && s.state === 'visible'));
    this.tables = this.tables.filter((t) => t.sheet !== sheet);
    this.formulas((x, s, r, c) => { const f = here(x.f, s, r); if (f !== x.f) s.own(r).cells[c] = new Cell(x.v, x.s, f, -1, -1, x.odd, x.more); });
    this.names = this.names.filter((x) => x.sheet !== sheet).map((x) => ({ ...x, text: here(x.text) }));
    elsewhere(this, (text, on) => here(text, on, 0));
    for (const t of gone) this.parts.set(t.path, null);
    this.parts.set(sheet.path, null);
    if (sheet.rels) this.parts.set(relsOf(sheet.path), null);
    this.calc.renew(); this.everything = true;
  }
  /** Whether formulas mean this sheet as one of a row of sheets: "Jan:Dec!A1". */
  spanned({ name }) { const me = name.toLowerCase(); let yes = false; this.formulas(({ f }) => { if (!yes && f.includes(':')) for (const m of f.matchAll(/'([^'!]*):([^'!]*)'!|([\p{L}\p{N}_.]+):([\p{L}\p{N}_.]+)!/gu)) if ([m[1] ?? m[3], m[2] ?? m[4]].some((n) => n.toLowerCase() === me)) yes = true; }); return yes; }

  /** Reads the other parts of the file that name cells: before rows or columns are taken in or away, and before a sheet gets another name. */
  async ready() {
    const want = needed(this).filter((p) => !this.parts.has(p) && this.files.has(p)), all = await Promise.all(want.map((p) => this.files.get(p).text()));
    want.forEach((p, i) => this.parts.set(p, all[i]));
  }

  // ---------- writing ----------
  async save() {
    const { files, path } = this, out = new Map();
    let formulas = false;
    this.formulas(() => { formulas = true; });
    this.sheets.forEach((s, i) => { if (!s.chart && (s.changed || s.first.chosen !== (i === this.active))) out.set(s.path, s.write()); });
    let { workbook, types, rels } = this;
    const gone = (p) => { out.set(p, null); types = types.replace(new RegExp(`<Override[^>]*PartName="/${p.replaceAll('.', '\\.')}"[^>]*/>`), ''); };
    for (const [p, text] of this.parts) if (text === null) gone(p); else if (text !== '') out.set(p, text);
    for (const t of this.tables) out.set(t.path, t.xml);
    const from = workbook.indexOf('<sheets>');
    let next = Math.max(0, ...this.sheets.map((s) => +(s.tag && attribute(s.tag, 'sheetId') || 0)));
    for (const s of this.origin) if (!this.sheets.includes(s)) rels = rels.replace(new RegExp(`<Relationship\\s[^>]*?Id="${attribute(s.tag, 'r:id') ?? / \w+:id="([^"]*)"/.exec(s.tag)[1]}"[^>]*?(?:/>|></Relationship>)`), '');
    const sheets = this.sheets.map((s) => {
      if (s.tag) return placed(s.tag, 'name', s.name);
      const own = `rIdS${++next}`;
      rels = rels.replace('</Relationships>', `<Relationship Id="${own}" Type="${REL}/worksheet" Target="/${s.path}"/></Relationships>`);
      types = types.replace('</Types>', `<Override PartName="/${s.path}" ContentType="${TYPE}worksheet+xml"/></Types>`);
      return `<sheet name="${encode(s.name)}" sheetId="${next}" r:id="${own}"/>`;
    });
    workbook = workbook.slice(0, from) + `<sheets>${sheets.join('')}</sheets>` + workbook.slice(workbook.indexOf('</sheets>') + 9);
    const names = this.names.map((x) => `${x.sheet ? placed(x.tag, 'localSheetId', this.sheets.indexOf(x.sheet)) : x.tag}${encode(x.text)}</definedName>`).join('');
    workbook = workbook.replace(/<definedNames>[\s\S]*?<\/definedNames>/, () => `<definedNames>${names}</definedNames>`);
    workbook = workbook.replace(/<workbookView([^>]*?)(\/?)>/, (_, a, z) => `<workbookView${a.replace(/ (activeTab|firstSheet)="\d+"/g, '')} activeTab="${this.active}"${z}>`);
    if (formulas) {                                                             // Excel works them all out again
      const at = Math.max(...['</sheets>', '</functionGroups>', '</externalReferences>', '</definedNames>'].map((t) => { const i = workbook.indexOf(t); return i < 0 ? -1 : i + t.length; }));
      workbook = /<calcPr/.test(workbook) ? workbook.replace(/<calcPr([^>]*?)(\/?)>/, (_, a, z) => `<calcPr${a.replace(/ fullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${z}>`) : workbook.slice(0, at) + '<calcPr fullCalcOnLoad="1"/>' + workbook.slice(at);
    }
    const chain = Object.values(this.links).find((l) => l.type.endsWith('/calcChain'))?.target;            // Excel makes it again
    if (chain) { gone(chain); rels = rels.replace(/<Relationship [^>]*\/calcChain"[^>]*\/>/, ''); }
    if (this.styles.changed) { if (!this.paths.styles) { this.paths.styles = 'xl/styles.xml'; rels = rels.replace('</Relationships>', `<Relationship Id="rIdStyles" Type="${REL}/styles" Target="/xl/styles.xml"/></Relationships>`); types = types.replace('</Types>', `<Override PartName="/xl/styles.xml" ContentType="${TYPE}styles+xml"/></Types>`); } out.set(this.paths.styles, this.styles.write()); }
    out.set(path, workbook).set('[Content_Types].xml', types).set(relsOf(path), rels);
    return zip(files, out);
  }
}

const relsOf = (path) => path === undefined ? '' : path.replace(/([^/]*)$/, '_rels/$1.rels');
const unprefixed = (xml) => { const m = /<(\w+):(?:workbook|styleSheet|sst|table)[\s>]/.exec(xml); return m ? xml.replaceAll('<' + m[1] + ':', '<').replaceAll('</' + m[1] + ':', '</').replace('xmlns:' + m[1] + '=', 'xmlns=') : xml; };
