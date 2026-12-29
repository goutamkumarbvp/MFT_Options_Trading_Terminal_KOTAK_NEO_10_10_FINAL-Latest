// What is in the user's files, for a question that is asked from here: the text of Word, Excel and text files, and the pages of a PDF and photos as pictures.
import { WordFile } from './docx.js';
import { kindOf, tabular, textOf } from './kinds.js';
import { load, phone } from './phone.js';
import { plain as digits } from './numbers.js';
import { Book } from './xlsx.js';

export const LETTERS = 250000, PAGES = 20;                                      // that go with one question

/** A sheet as rows of text, with | between the cells. most: letters. */
export function rowsOf(sheet, most = LETTERS) {
  let s = '', n = 0;
  for (let r = 1; r <= sheet.last && s.length < most; r++) {
    if (!sheet.rows[r]) continue;
    const row = [];
    for (let c = 1; c <= sheet.wide; c++) { const v = sheet.value(r, c), seen = sheet.seen(r, c).text; row.push((typeof v === 'number' && /^(#+|.*E\+.*)$/.test(seen) ? digits(v) : seen).replace(/\s+/g, ' ').trim()); }
    while (row.length && row.at(-1) === '') row.pop();
    if (row.length) { s += (s && '\n') + r + ' | ' + row.join(' | '); n++; }
  }
  return { text: s, rows: n };
}

/** A Word document as text; the cells of a row have | between them. */
export function textIn(box) {
  const say = (e) => e.textContent.replace(/[\u200B\uFFFC]/g, '').trim();
  return [...box.children].flatMap((e) => e.localName === 'table' ? [...e.rows].map((r) => '| ' + [...r.cells].map((c) => say(c).replace(/\s+/g, ' ')).join(' | ') + ' |') : [say(e)]).filter(Boolean).join('\n');
}

/** What these files say: { text, photos: for the phone, pages: of a PDF that were left out }, or { why } when one of them has to be read by the AI itself. */
export async function matter(files) {
  const photos = [];
  let text = '', left = 0;
  for (const { file, name, type } of files) {
    const bytes = await load(file), kind = kindOf(bytes, name), head = `\n\nFile "${name}":`;
    if (kind === 'docx') {
      const f = await WordFile.open(bytes), box = document.createElement('div');
      box.innerHTML = [...f.text()].flat().join('').replace(/<img\b[^>]*>/g, '');
      text += head + '\n' + textIn(box);
    } else if (kind === 'xlsx') {
      const book = await Book.open(bytes);
      text += head;
      for (const s of book.sheets) if (!s.chart) text += `\nSheet "${s.name}":\n${rowsOf(s).text}`;
    } else if (kind === 'web') { const page = new DOMParser().parseFromString(textOf(bytes), 'text/html'); for (const e of page.querySelectorAll('script,style')) e.remove(); for (const r of page.querySelectorAll('tr')) r.replaceWith([...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ') + '\n'); text += head + '\n' + page.body.textContent.trim(); }
    else if (kind === 'text' || kind === 'cells') text += head + '\n' + textOf(bytes);
    else if (/^%PDF/.test(String.fromCharCode(...bytes.subarray(0, 4)))) {
      const all = await phone('pages', { file }).catch((e) => { console.warn(e.message); return 0; }), n = Math.min(all, PAGES - photos.length);
      if (n < 1) return { why: `'${name}' yahan nahi padhi ja saki` };
      left += all - n;
      text += head + (n === 1 ? ` (Its page is picture ${photos.length + 1}.)` : ` (Its pages are pictures ${photos.length + 1} to ${photos.length + n}.)`);
      for (let page = 0; page < n; page++) photos.push({ file, page });
    } else if (/^image\//.test(type) || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(name)) { if (photos.length === PAGES) return { why: 'Photo zyada hain' }; photos.push({ file }); text += head + ` (It is picture ${photos.length}.)`; } else return { why: tabular(name) || kind === 'old' ? `'${name}' purani tarah ki file hai` : `'${name}' yahan nahi padhi ja sakti` };
    if (text.length > LETTERS) return { why: 'File bahut lambi hai' };
  }
  return { text, photos, left };
}
