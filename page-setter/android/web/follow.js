// When rows or columns are taken into a sheet or out of it, everything else in the file that names its cells goes with them:
// rules for colours and lists, links, filters, tables, notes, charts, photos, pivot tables.
import { area, areaName, moved } from './formula.js';
import { Table } from './tables.js';
import { decode, encode } from './xml.js';

const FORMULA = /<((?:x14:)?formula[12]?|xm:f|calculatedColumnFormula|totalsRowFormula|cx?:f|x:Fmla\w+)((?:\s[^>]*)?)>([^<]+)</g;
const RULE = /<((?:x14:)?(?:conditionalFormatting|dataValidation))(?=[\s>])[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/g;
const EMPTY = /<((?:x14:)?(?:dataValidations|conditionalFormattings|ignoredErrors)|hyperlinks|protectedRanges|rowBreaks|colBreaks|ext|extLst)(?:\s[^>]*)?>\s*<\/\1>/g;
const own = (sheet, ...kinds) => Object.values(sheet.links).filter((l) => kinds.some((k) => l.type.endsWith('/' + k))).map((l) => l.target);

/** The parts of the file that follow() may change; they have to be read before. */
export const needed = (book) => [...book.sheets.flatMap((s) => own(s, 'comments', 'threadedComment', 'drawing', 'vmlDrawing', 'pivotTable', 'ctrlProp')), ...[...book.files.keys()].filter((p) => /\/(?:charts\/chart|pivotCache\/pivotCacheDefinition)[^/]*\.xml$/.test(p))];

/** Changes the formulas that stand elsewhere than in cells: in rules, tables, charts and controls. here(text, sheet): the new one; but: a sheet whose rules are done already; from, to: a sheet has got another name. */
export function elsewhere(book, here, { but, from, to } = {}) {
  const parts = book.parts = new Map(book.parts), formulas = (xml, on) => xml.replace(FORMULA, (_, tag, more, text) => `<${tag}${more}>${encode(here(decode(text), on))}<`);
  for (const s of book.sheets) if (s !== but && s.tail.includes('!')) {
    let now = formulas(s.tail, s);
    if (to) now = now.replace(/(<hyperlink\s[^>]*? location=")([^"]*![^"]*)"/g, (_, tag, at) => `${tag}${encode(here(decode(at), s))}"`);
    if (now !== s.tail) s.tail = now;
  }
  book.tables = book.tables.map((t) => new Table(t.path, t.sheet, formulas(t.xml, t.sheet)));
  for (const s of book.sheets) for (const p of own(s, 'ctrlProp', 'vmlDrawing')) if (parts.get(p)) parts.set(p, formulas(parts.get(p), s).replace(/ (fmla\w+)="([^"]+)"/g, (_, name, f) => ` ${name}="${encode(here(decode(f), s))}"`));
  for (const [p, xml] of parts) if (xml && /\/charts\/chart/.test(p)) parts.set(p, formulas(xml)); else if (xml && to && /\/pivotCache\//.test(p)) parts.set(p, source(xml, from, (x) => x.replace(/ sheet="[^"]*"/, () => ` sheet="${encode(to)}"`)));
}
/** The cells of a sheet that a pivot table reads. */
const source = (xml, name, work) => xml.replace(/<worksheetSource\s[^>]*>/, (x) => decode(/ sheet="([^"]*)"/.exec(x)?.[1] ?? '') === name ? work(x) : x);

/** rows: rows, or else columns; from this one on, n more or fewer. map: where an area of the sheet is now; here(text, sheet): a formula of that sheet with its new places. */
export function follow(book, sheet, { rows, at, n, map, here }) {
  const i = rows ? 0 : 1, parts = book.parts = new Map(book.parts), point = (k) => rows ? [k, 1, k, 1] : [1, k, 1, k], after = (k) => map(point(k))?.[i] ?? at;
  const boxes = (text) => text.split(/\s+/).filter(Boolean).map((a) => map(area(a))).filter(Boolean).map(areaName).join(' ');
  const change = (path, work) => { const old = parts.get(path); if (old) parts.set(path, work(old)); };
  /** Elements with these names go where their cells are now, or away with them. */
  const placed = (xml, names) => xml.replace(new RegExp(`<(${names})\\s[^>]*?(?:/>|>[\\s\\S]*?</\\1>)`, 'g'), (x) => { const now = boxes(/ (?:sq)?ref="([^"]*)"/.exec(x)[1]); return now && x.replace(/ ((?:sq)?ref)="[^"]*"/, ` $1="${now}"`); });

  /** The columns of a filter are counted from its left. */
  const filtered = (xml) => placed(xml.replace(/<autoFilter\s[^>]*?(?:\/>|>[\s\S]*?<\/autoFilter>)/, (f) => {
    const was = area(/ ref="([^"]*)"/.exec(f)[1]), now = map(was);
    return !now ? '' : f.replace(/ ref="[^"]*"/, ` ref="${areaName(now)}"`).replace(/<filterColumn\s[^>]*?colId="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/filterColumn>)/g, (x, id) => { const c = map([was[0], was[1] + +id, was[2], was[1] + +id]); return c ? x.replace(/colId="\d+"/, `colId="${c[1] - now[1]}"`) : ''; });
  }), 'sortState').replace(/<sortCondition\s[^>]*?\/>/g, (x) => placed(x, 'sortCondition'));

  // A formula in a rule is meant for the first of its cells. When that one goes away, it is written for the first one that stays.
  const rule = (xml) => {
    const text = /<xm:sqref>([^<]*)</.exec(xml)?.[1] ?? / sqref="([^"]*)"/.exec(xml)?.[1] ?? '', was = text.split(/\s+/).filter(Boolean).map(area), now = boxes(text), left = was.find(map);
    if (!now) return '';
    const first = [left[0], left[1]];
    if (n < 0 && first[i] >= at && first[i] < at - n) first[i] = at - n;
    return xml.replace(FORMULA, (_, tag, more, f) => `<${tag}${more}>${encode(here(moved(decode(f), first[0] - was[0][0], first[1] - was[0][1]), sheet))}<`).replace(/ sqref="[^"]*"/, ` sqref="${now}"`).replace(/<xm:sqref>[^<]*</, `<xm:sqref>${now}<`);
  };
  const breaks = (xml) => xml.replace(rows ? /<rowBreaks[\s\S]*?<\/rowBreaks>/ : /<colBreaks[\s\S]*?<\/colBreaks>/, (all) => {
    const kept = (all.match(/<brk\s[^>]*?(?:\/>|>\s*<\/brk>)/g) ?? []).flatMap((b) => { const now = map(point(+/ id="(\d+)"/.exec(b)[1] + 1)); return now && now[i] > 1 ? [b.replace(/ id="\d+"/, ` id="${now[i] - 1}"`)] : []; }), tag = rows ? 'rowBreaks' : 'colBreaks';
    return kept.length ? `<${tag} count="${kept.length}" manualBreakCount="${kept.filter((b) => / man="(?:1|true)"/.test(b)).length}">${kept.join('')}</${tag}>` : '';
  });
  let tail = breaks(filtered(placed(sheet.tail.replace(RULE, rule), 'hyperlink|ignoredError|protectedRange')));
  for (let was; was !== tail;) { was = tail; tail = tail.replace(EMPTY, ''); }
  sheet.tail = tail.replace(/<((?:x14:)?dataValidations)([^>]*?) count="\d+"([^>]*>)([\s\S]*?)(?=<\/\1>)/g, (_, tag, a, b, inside) => `<${tag}${a} count="${inside.match(/<(?:x14:)?dataValidation[\s>]/g).length}"${b}${inside}`);
  book.names = book.names.map((x) => ({ ...x, text: here(x.text) })).filter((x) => !(x.name.startsWith('_xlnm.') && x.text.includes('#REF!')));
  book.tables = book.tables.map((t) => t.sheet === sheet ? new Table(t.path, t.sheet, filtered(t.xml)) : t);

  for (const p of own(sheet, 'comments', 'threadedComment')) change(p, (xml) => placed(xml, 'comment|threadedComment'));
  // photos and charts keep their size
  for (const p of own(sheet, 'drawing')) change(p, (xml) => xml.replace(/<((?:\w+:)?)from>[\s\S]*?<\/\1from>(?:\s*<\1to>[\s\S]*?<\/\1to>)?/g, (x) => { let by; return x.replace(rows ? /(<(?:\w+:)?row>)(\d+)</g : /(<(?:\w+:)?col>)(\d+)</g, (_, tag, k) => { by ??= after(+k + 1) - 1 - k; return `${tag}${+k + by}<`; }); }));
  for (const p of own(sheet, 'vmlDrawing')) change(p, (xml) => xml.replace(/<v:shape\s[\s\S]*?<\/v:shape>/g, (x) => {
    const note = (rows ? /<x:Row>\s*(\d+)\s*</ : /<x:Column>\s*(\d+)\s*</).exec(x), numbers = /<x:Anchor>([^<]*)</.exec(x)?.[1].split(',').map(Number), k = +(note?.[1] ?? numbers?.[rows ? 2 : 0] ?? 0), now = map(point(k + 1));
    if (note && !now) return '';
    const by = after(k + 1) - 1 - k, places = rows ? [2, 6] : [0, 4];
    return x.replace(note?.[0] ?? '', (all) => all.replace(/\d+/, k + by)).replace(/<x:Anchor>[^<]*</, () => `<x:Anchor>${numbers.map((v, j) => places.includes(j) ? Math.max(0, v + by) : v).join(', ')}<`);
  }));
  for (const p of own(sheet, 'pivotTable')) change(p, (xml) => xml.replace(/(<location\s[^>]*?ref=")([^"]*)"/, (all, a, ref) => `${a}${boxes(ref) || ref}"`));
  for (const [p, xml] of parts) if (xml && /\/pivotCache\//.test(p)) parts.set(p, source(xml, sheet.name, (x) => x.replace(/ ref="([^"]*)"/, (_, ref) => ` ref="${boxes(ref) || ref}"`)));
  elsewhere(book, here, { but: sheet });
}
