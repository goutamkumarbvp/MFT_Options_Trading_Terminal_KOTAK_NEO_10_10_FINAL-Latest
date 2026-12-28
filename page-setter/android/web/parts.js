// A Word or Excel file is a package of files that point to each other.
import { parse } from './xml.js';

export const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', TOP = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** The name of a file that a relationship of another file points to. */
function resolve(from, target) {
  if (target.startsWith('/')) return target.slice(1);
  const path = from.split('/').slice(0, -1);
  for (const part of target.split('/')) if (part === '..') path.pop(); else if (part !== '.') path.push(part);
  return path.join('/');
}

/** What a file in the package points to: { id: { type, target, outside } }. "" stands for the package itself. */
export async function relations(files, name) {
  const path = name.split('/'), file = [...path.slice(0, -1), '_rels', path.at(-1) + '.rels'].join('/'), all = {};
  if (files.has(file)) for (const r of parse(await files.get(file).text()).kids) { const outside = r.get('TargetMode') === 'External'; all[r.get('Id')] = { type: r.get('Type'), target: outside ? r.get('Target') : resolve(name, r.get('Target')), outside }; }
  return all;
}
