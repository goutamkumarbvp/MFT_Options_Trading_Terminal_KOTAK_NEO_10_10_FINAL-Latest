// The tables with a name in an Excel file ("Format as Table"), and formulas that name their columns: Staff[[#This Row],[Basic]].
// Excel takes a file for damaged when a column of such a table has another name than the cell above it. So they always go together.
import { area, areaName, columned, quoted } from './formula.js';
import { decode, encode, parse } from './xml.js';

const PARTS = { '#all': '#All', '#data': '#Data', '#headers': '#Headers', '#totals': '#Totals', '#this row': '#This Row' };
const plain = (name) => name.replace(/\s+/g, ' ').toLowerCase();

/** "[[#This Row],[Basic]]" or "[@Basic]" -> { of: ['#this row'], columns: ['Basic'] }; two columns are the first and the last one. */
function read(spec) {
  const inside = spec.slice(1, -1).trim(), of = [], columns = [], add = (s) => { if (PARTS[s.toLowerCase()]) of.push(s.toLowerCase()); else if (s !== '') columns.push(s.replace(/'(.)/gs, '$1')); };
  if (inside[0] === '@') of.push('#this row');
  const bare = inside.replace(/^@\s*/, '');
  if (bare[0] === '[') for (const m of bare.matchAll(/\[((?:'[\s\S]|[^'\]])*)\]/g)) add(m[1]); else add(bare);
  return { of, columns };
}
function write({ of, columns }) {
  const all = [...of.map((s) => `[${PARTS[s]}]`), ...columns.length ? [columns.map((c) => `[${c.replace(/['#[\]@]/g, "'$&")}]`).join(':')] : []];
  return all.length === 1 && columns.length < 2 ? all[0] : `[${all.join(',')}]`;
}

/** A formula as the user writes it, with its columns as a file has them: "[@Basic]" in this table -> "Staff[[#This Row],[Basic]]". */
export const filed = (text, table) => columned(text, (name, spec) => name === '' && (/^\[\d+\]$/.test(spec) || !table) ? spec : (name || table.name) + write(read(spec)));
/** And the other way round. */
export const friendly = (text) => columned(text, (name, spec) => { const s = read(spec); return s.of.length === 1 && s.of[0] === '#this row' && s.columns.length === 1 ? `${name}[@${/^[\p{L}\p{M}\p{N}_]+$/u.test(s.columns[0]) ? s.columns[0] : write({ of: [], columns: s.columns })}]` : name + spec; });

/** This name for a column, or one with a number when others have it. */
export function free(name, others) {
  const known = new Set(others.map(plain)), [, bare, n] = /^([\s\S]*?)(\d*)$/.exec(name.trim() === '' ? 'Column1' : name);
  if (name.trim() !== '' && !known.has(plain(name))) return name;
  for (let k = +n || 1; ; k++) if (!known.has(plain(bare + k))) return bare + k;
}

export class Table {
  constructor(path, sheet, xml) {
    const t = parse(xml);
    Object.assign(this, { path, sheet, xml, name: t.get('displayName') ?? t.get('name'), box: area(t.get('ref')), heads: +(t.get('headerRowCount') ?? 1), totals: +(t.get('totalsRowCount') ?? 0), columns: t.one('tableColumns').all('tableColumn').map((e) => e.get('name').replace(/_x000[ad]_/gi, '\n')) });
  }
  /** Whether this row of the sheet is one with data of the table. */
  body(sheet, r) { return sheet === this.sheet && r >= this.box[0] + this.heads && r <= this.box[2] - this.totals; }
  has(r, c) { const [top, left, bottom, right] = this.box; return r >= top && r <= bottom && c >= left && c <= right; }

  /** The cells that a formula in this row of a sheet means: [sheet, [row, column, row, column], what of it goes with the formula's cell]. */
  cells(spec, sheet, row) {
    const { of, columns } = read(spec), [top, left, bottom, right] = this.box, places = columns.map((c) => this.columns.findIndex((x) => plain(x) === plain(c)));
    if (places.includes(-1)) return;
    let from = of.includes('#all') || of.includes('#headers') ? top : top + this.heads, to = of.includes('#all') || of.includes('#totals') ? bottom : of.includes('#headers') && !of.includes('#data') ? top : bottom - this.totals;
    if (of.includes('#totals') && of.length === 1) from = bottom;
    if (of.includes('#this row')) { if (sheet !== this.sheet || row < from || row > to) return; from = to = row; }
    const go = +of.includes('#this row');
    return from > to ? undefined : [this.sheet, [from, left + Math.min(...places, right - left), to, places.length ? left + Math.max(...places) : right], [go, 0, go, 0]];
  }

  /** The names of its columns, one after the other, as XML. */
  get list() { return this.xml.match(/<tableColumn[\s>][^>]*?(?:\/>|>[\s\S]*?<\/tableColumn>)/g); }
  /** The same table with other columns: their XML. */
  having(list, box = this.box) {
    const xml = this.xml.replace(/<tableColumns[\s\S]*<\/tableColumns>/, () => `<tableColumns count="${list.length}">${list.join('')}</tableColumns>`).replace(/(<table\s[^>]*? ref=")[^"]*"/, `$1${areaName(box)}"`);
    return new Table(this.path, this.sheet, xml);
  }

  /** With other formulas in it. */
  changed(work) { return this.xml.includes('Formula') ? new Table(this.path, this.sheet, this.xml.replace(/<(calculatedColumnFormula|totalsRowFormula)([^>]*)>([^<]+)</g, (_, tag, more, f) => `<${tag}${more}>${encode(work(decode(f)))}<`)) : this; }
  renamed(i, name) { const { list } = this; list[i] = list[i].replace(/ name="[^"]*"/, () => ` name="${encode(name).replace(/\r?\n|&#10;/g, '_x000a_')}"`); return this.having(list); }

  /** The same table with the row below it. */
  get longer() { const box = [...this.box]; box[2]++; const table = this.having(this.list, box); return new Table(this.path, this.sheet, table.xml.replace(/(<autoFilter\s[^>]*?ref=")[^"]*"/, `$1${areaName(box)}"`)); }
  /** The formula that all cells of a column have. */
  formula(i) { const m = /<calculatedColumnFormula>([^<]*)</.exec(this.list[i]); return m ? decode(m[1]) : undefined; }

  /** After rows or columns were taken in or away: the new table, or undefined when it is none any more. map: where an area is now. */
  shifted(map, rows, at, n) {
    const box = map(this.box), [top, left, bottom, right] = this.box, z = at - n, lost = (r) => n < 0 && r >= at && r < z;
    if (!box || rows && this.heads && lost(top) || box[2] - box[0] + 1 <= this.heads + (this.totals && !(rows && lost(bottom)) ? 1 : 0)) return;
    let { list } = this, table = this;
    if (rows && this.totals && lost(bottom)) { table = new Table(this.path, this.sheet, this.xml.replace(/ totalsRowCount="\d+"/, '')); list = table.list; }
    if (!rows && n > 0 && at > left && at <= right) {
      const known = [...this.columns];
      let id = Math.max(...list.map((x) => +/ id="(\d+)"/.exec(x)[1]));
      for (let k = 0; k < n; k++) { known.push(free('Column1', known)); list.splice(at - left + k, 0, `<tableColumn id="${++id}" name="${known.at(-1)}"/>`); }
    } else if (!rows && n < 0) list = list.filter((_, i) => !lost(left + i));
    return table.having(list, box);
  }
}

/** The formula with a column's new name; undefined: the column is gone. */
export const recalled = (text, table, change) => columned(text, (name, spec) => {
  if (name.toLowerCase() !== table.name.toLowerCase()) return name + spec;
  const s = read(spec), columns = s.columns.map((c) => change(table.columns.findIndex((x) => plain(x) === plain(c)), c));
  return columns.includes(undefined) ? undefined : name + write({ of: s.of, columns });
});
/** The formula without this table's name, for a formula in this row of a sheet: the cells are named instead. */
export const unnamed = (text, table, sheet, row) => columned(text, (name, spec) => {
  if (name.toLowerCase() !== table.name.toLowerCase()) return name + spec;
  const at = table.cells(spec, sheet, row);
  return at && (sheet === table.sheet ? '' : quoted(table.sheet.name) + '!') + areaName(at[1]).replace(/([A-Z]+)(\d+)/g, '$$$1$$$2');
});
