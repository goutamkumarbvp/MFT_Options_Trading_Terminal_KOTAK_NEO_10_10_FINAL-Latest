// What a file is, and what is in it. The name alone can be wrong: many a portal gives a web page the name of an Excel file.
import { decoded } from './text.js';
import { unzip, zip } from './zip.js';

const PACKAGE = 'application/vnd.openxmlformats-officedocument.', MACROS = 'application/vnd.ms-', LIST = '[Content_Types].xml';
/** The files of Word and Excel that can be written. */
export const TYPES = {
  docx: PACKAGE + 'wordprocessingml.document', dotx: PACKAGE + 'wordprocessingml.template', docm: MACROS + 'word.document.macroEnabled.12', dotm: MACROS + 'word.template.macroEnabled.12',
  xlsx: PACKAGE + 'spreadsheetml.sheet', xltx: PACKAGE + 'spreadsheetml.template', xlsm: MACROS + 'excel.sheet.macroEnabled.12', xltm: MACROS + 'excel.template.macroEnabled.12',
};

/** docx, xlsx, old: only Word or Excel itself can read it, text, cells: a text that is a table, web: a web page, or undefined. */
export function kindOf(bytes, name = '') {
  const begin = String.fromCharCode(...bytes.subarray(0, 400));
  if (begin.startsWith('PK')) {
    const list = new TextDecoder('latin1').decode(bytes.subarray(-Math.min(bytes.length, 70000)));                  // the names of the files stand at the end
    return /word\/document\d*\.xml/.test(list) ? 'docx' : /xl\/workbook\.xml/.test(list) ? 'xlsx' : /xl\/workbook\.bin|META-INF\/manifest\.xml.*content\.xml|content\.xml.*META-INF\/manifest\.xml/s.test(list) ? 'old' : undefined;
  }
  if (begin.startsWith('\xD0\xCF') || begin.startsWith('{\\rtf')) return 'old';
  const wide = /^(\xFF\xFE|\xFE\xFF)/.test(begin);
  if (!bytes.length || begin.startsWith('%PDF') || !wide && bytes.subarray(0, 4000).includes(0)) return;
  if (/^(\xEF\xBB\xBF)?\s*<(!doctype html|html|head|meta|style|table|body|div|\?xml[^>]*>\s*<(!doctype )?html)[\s>]/i.test(begin)) return 'web';
  return /\.(csv|tsv)$/i.test(name) ? 'cells' : 'text';
}
/** Whether it has the name of an Excel file. */
export const tabular = (name) => /\.(xls[xmb]?|csv|tsv)$/i.test(name);

/** docm, dotx, xltm ...: what a docx or xlsx is in truth, when it is a template or has macros. It opens nowhere under another name. */
export async function endingOf(bytes, kind) {
  const types = await unzip(bytes).get(LIST)?.text() ?? '', form = /\.template\.(macro|main)/.test(types), macros = /macroEnabled(Template)?\.main\+xml/.test(types);
  return form || macros ? (form ? { docx: 'dot', xlsx: 'xlt' } : { docx: 'doc', xlsx: 'xls' })[kind] + (macros ? 'm' : 'x') : undefined;
}

/** A plain Word document of a template, or of one with macros. */
export async function plain(bytes) {
  const files = unzip(bytes), types = await files.get(LIST).text(), changes = new Map();
  if (!/\.template\.|macroEnabled/.test(types)) return bytes;
  for (const name of files.keys()) if (/(^|\/)vba(Project|Data)\./.test(name)) changes.set(name, null); else if (/\.rels$/.test(name)) { const old = await files.get(name).text(), now = old.replace(/<Relationship\s[^>]*\/vbaProject"[^>]*>/g, ''); if (now !== old) changes.set(name, now); }
  changes.set(LIST, types.replace(/<Override [^>]*\/vba(Project|Data)\.[^>]*>/g, '').replace(/application\/vnd\.(openxmlformats-officedocument\.wordprocessingml|ms-word)\.(template|document)\.(macroEnabled(Template)?\.)?main\+xml/, PACKAGE + 'wordprocessingml.document.main+xml'));
  return zip(files, changes);
}

/** The text of a file, whatever it is written in. */
export const textOf = (bytes) => decoded(bytes, 'windows-1252').replace(/^\uFEFF/, '');
/** What stands between the cells of a table in a text. */
export function between(text) { const line = text.replace(/"[^"]*"/g, '').split(/[\r\n]/, 1)[0]; return ['\t', ',', ';', '|'].reduce((a, b) => line.split(b).length > line.split(a).length ? b : a); }
