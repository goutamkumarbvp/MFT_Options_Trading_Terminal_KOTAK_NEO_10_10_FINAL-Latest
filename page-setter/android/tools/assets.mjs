// Puts together what goes into the app: node tools/assets.mjs <folder>
// web/ as it is, and from the sources of Page Setter for Windows the word lists and the patterns, so that neither is kept twice.
import { cpSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { constants } from './csharp.mjs';
import { pattern } from './pattern.mjs';

const here = dirname(fileURLToPath(import.meta.url)), windows = join(here, '../../word/src');

/** A pattern for whole words, without what Words() in Grammar.cs puts around it: grammar.js does that. */
const words = (find) => pattern(find.replaceAll("'", "['’]").replaceAll('ड़', '(?:\u095C|ड़)').replaceAll('ढ़', '(?:\u095D|ढ़)'), 'IgnoreCase', true);

/** One line of a table of rules: [pattern, flags, not after, right, why, sure, capital letters count]. */
function rule(line) {
  const [find, right, why, not] = line.split(' | '), [source, flags, numbers] = words(find);
  return [source, flags, not && words(not)[0], right.replace(/\$(\d)/g, (_, n) => '$' + numbers[n]), why.replace(/^[? ]+/, ''), why[0] !== '?', find.includes('(?-i:')];
}

/** The constants of one C# file as a module. */
function rules(file) {
  const all = constants(join(windows, file));
  let out = `// Made by tools/assets.mjs from ${file} of Page Setter for Windows.\n`;
  for (const name in all) {
    const v = all[name];
    if (Array.isArray(v) && v[0].includes(' | ')) out += `export const ${name} = ${JSON.stringify(v.map(rule))};\n`;
    else if (v.regex === undefined) out += `export const ${name} = ${JSON.stringify(v)};\n`;
    else if (v.words) out += `export const ${name} = ${JSON.stringify(words(v.regex)[0])};\n`;
    else {
      const [source, flags, numbers] = pattern(v.regex, v.options);
      if (numbers.some((n, i) => n !== i)) throw new Error(name + ' in ' + file + ': the groups are not counted as in .NET');
      out += `export const ${name} = new RegExp(${JSON.stringify(source)}, "${flags}");\n`;
    }
  }
  return out;
}

export function assets(to) {
  cpSync(join(here, '../web'), to, { recursive: true });
  mkdirSync(join(to, 'rules'), { recursive: true });
  for (const f of ['Grammar', 'Spelling', 'Letter', 'Answer', 'Standard', 'Template', 'Checker', 'Grid', 'Excel', 'Ai', 'Acts']) writeFileSync(join(to, 'rules', f.toLowerCase() + '.js'), rules(f + '.cs'));
  for (const f of readdirSync(windows)) if (f.startsWith('words-')) cpSync(join(windows, f), join(to, 'rules', f));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) assets(process.argv[2]);
