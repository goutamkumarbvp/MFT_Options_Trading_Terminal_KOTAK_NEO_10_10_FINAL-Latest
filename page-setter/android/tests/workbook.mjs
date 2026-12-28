// Excel files for the tests, made by hand: every part is written as Excel does it.
import { letters } from '../web/formula.js';
import { zip } from '../web/zip.js';

const TOP = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The formats of these files: for a cell { v, s: one of these numbers }. */
export const TEXT = 1, DAY = 2, BOLD = 3, MONEY = 4, OPEN = 5;                  // OPEN: can be written in a protected sheet
const styles = `${TOP}<styleSheet ${MAIN}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mm\\-yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font><font><b/><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">${[[0, 0, 0], [49, 0, 0], [164, 0, 0], [0, 1, 2], [4, 0, 0], [0, 0, 0, '<protection locked="0"/>']].map(([n, f, b, more]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${b}" borderId="0" xfId="0"${n ? ' applyNumberFormat="1"' : ''}${more ? ` applyProtection="1">${more}</xf>` : '/>'}`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** A file with these sheets: { name, rows: [[value]], merges: ['A1:C1'], widths: { 4: 30, 6: 0 }: letters, 0 for hidden, locked, state, active, tail: more xml }.
    A value: a text, a number, '=formula', or { v, s, f: formula with the value that it had }. names: { name: formula }. more: other parts. */
export function workbook(sheets, { names = {}, more = [], main = 'sheet.main+xml', styled = styles } = {}) {
  const strings = [], shared = (t) => { const i = strings.indexOf(t); return i < 0 ? strings.push(t) - 1 : i; };
  const cell = (x, r, c) => {
    if (x === '' || x === null || x === undefined) return '';
    const { v = null, s, f } = typeof x === 'object' ? x : typeof x === 'string' && x[0] === '=' ? { f: x.slice(1), v: 0 } : { v: x }, at = `r="${letters(c)}${r}"${s ? ` s="${s}"` : ''}`, code = f === undefined ? '' : `<f>${safe(f)}</f>`;
    if (v === null) return `<c ${at}${code ? `>${code}</c>` : '/>'}`;
    if (typeof v === 'number') return `<c ${at}>${code}<v>${v}</v></c>`;
    if (v[0] === '#') return `<c ${at} t="e">${code}<v>${v}</v></c>`;
    return code ? `<c ${at} t="str">${code}<v>${safe(v)}</v></c>` : `<c ${at} t="s"><v>${shared(v)}</v></c>`;
  };
  const pages = sheets.map(({ rows = [], merges = [], widths = {}, locked, tail = '' }, i) => `${TOP}<worksheet ${MAIN} xmlns:r="${REL}"><sheetViews><sheetView ${i === 0 ? 'tabSelected="1" ' : ''}workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>${Object.keys(widths).length ? `<cols>${Object.entries(widths).map(([c, w]) => `<col min="${c}" max="${c}" width="${w || 9.140625}" ${w ? '' : 'hidden="1" '}customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((x, c) => cell(x, r + 1, c + 1)).join('')}</row>`).join('')}</sheetData>${locked ? '<sheetProtection sheet="1" objects="1" scenarios="1"/>' : ''}${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${tail}</worksheet>`);
  return zip([], [
    ['[Content_Types].xml', `${TOP}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${main.includes('/') ? main : TYPE + main}"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYPE}worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${TYPE}styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${TYPE}sharedStrings+xml"/></Types>`],
    ['_rels/.rels', `${TOP}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${TOP}<workbook ${MAIN} xmlns:r="${REL}"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="20000" windowHeight="9000"${sheets.some((s) => s.active) ? ` activeTab="${sheets.findIndex((s) => s.active)}"` : ''}/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${safe(s.name)}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${Object.keys(names).length ? `<definedNames>${Object.entries(names).map(([n, f]) => `<definedName name="${n}">${safe(f)}</definedName>`).join('')}</definedNames>` : ''}<calcPr calcId="191029"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${TOP}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${sheets.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
    ['xl/styles.xml', styled], ...pages.map((xml, i) => [`xl/worksheets/sheet${i + 1}.xml`, xml]),
    ['xl/sharedStrings.xml', `${TOP}<sst ${MAIN} count="${strings.length}" uniqueCount="${strings.length}">${strings.map((t) => `<si><t xml:space="preserve">${safe(t)}</t></si>`).join('')}</sst>`], ...more]);
}

/** The cells of a sheet as they would be typed, row by row. */
export const cells = (sheet) => Array.from({ length: sheet.last }, (_, i) => Array.from({ length: sheet.wide }, (_, k) => sheet.typed(i + 1, k + 1)));
