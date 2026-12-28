// Files that are not simply a .docx or .xlsx: tables as text, web pages under the name of an Excel file, templates, files with macros.
import assert from 'node:assert/strict';
import test from 'node:test';
import { unzip, zip } from '../web/zip.js';
import { Book } from '../web/xlsx.js';
import { rich, letter } from './fixture.mjs';
import { device, file, item, key, news, p, rest, type } from './user.mjs';
import { DAY, workbook } from './workbook.mjs';

const kept = async (kind) => { await rest(2600); const [d] = device.json('docs.json'); return { d, bytes: new Uint8Array(device.my.get(`docs/${d.id}.${kind}`).bytes) }; };
const sheet = async () => (await Book.open((await kept('xlsx')).bytes)).sheets[0], page = () => p.evaluate(() => document.getElementById('doc').innerText.replace(/[\u200B\n]+/g, ' ').trim());
/** The package with another type for its main part, and with macros. */
const as = async (bytes, was, now, macros) => {
  const files = unzip(bytes), list = '[Content_Types].xml', types = await files.get(list).text(), changes = new Map([[list, types.replace(was, now)]]);
  assert.ok(types.includes(was));
  if (macros) { const rels = 'word/_rels/document.xml.rels'; changes.set('word/vbaProject.bin', new Uint8Array(60)).set(rels, (await files.get(rels).text()).replace('</Relationships>', '<Relationship Id="rIdVba" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>')); }
  return zip(files, changes);
};
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml', EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml';

test('a .csv becomes a sheet, whatever stands between its cells', async () => {
  await file('Staff.csv', Buffer.from('\ufeffHRMS ID,Naam,"Pata, zila",Basic\r\n0012345,"Ravi ""R"" Kumar","Gali 4,\nPatna","1,35,400"\r\n00777,Sita,Gaya,2000.5\r\n'));
  const s = await sheet(); assert.deepEqual([[1, 3], [2, 1], [2, 2], [2, 3], [2, 4], [3, 1], [3, 4], [4, 1]].map(([r, c]) => s.value(r, c)), ['Pata, zila', '0012345', 'Ravi "R" Kumar', 'Gali 4,\nPatna', 135400, '00777', 2000.5, null]); assert.ok(s.width(2) > 14, 'as wide as the names');
  await p.tap('#undo'); await key('Escape'); assert.equal((await sheet()).value(1, 1), null); await p.tap('#back'); await rest(300);
  await file('Do.csv', Buffer.from('ID;Rakam\n1;2,5\n')); const t = await sheet(); assert.deepEqual([t.value(1, 2), t.value(2, 1)], ['Rakam', 1]);
});

test('the .xls of a portal is a web page: it becomes a sheet', async () => {
  await file('EmployeeReport.xls', Buffer.from('<html><head><style>td{mso-number-format:"\\@"}</style></head><body><table><tr><th>HRMS ID</th><th>Name</th><th>PF No.</th></tr><tr><td>IWXYZA</td><td>RAVI KUMAR</td><td>05512345678</td></tr></table></body></html>'));
  const s = await sheet(); assert.deepEqual([1, 2, 3].map((c) => [s.value(1, c), s.value(2, c)]), [['HRMS ID', 'IWXYZA'], ['Name', 'RAVI KUMAR'], ['PF No.', '05512345678']]); assert.equal(s.look(1, 1).font.bold, true);
});

test('texts and web pages become a page', async () => {
  await file('Note.txt', Buffer.from([0xFF, 0xFE, ...Buffer.from('Office ka notice\r\nKal chhutti hai.', 'utf16le')])); assert.equal(await page(), 'Office ka notice Kal chhutti hai.'); assert.equal(await p.textContent('#name strong'), 'Note'); await p.tap('#back'); await rest(300);
  await file('Purana.txt', Buffer.from([0x93, 0x4E, 0x61, 0x6D, 0x61, 0x73, 0x74, 0x65, 0x94])); assert.equal(await page(), '\u201cNamaste\u201d'); await p.tap('#back'); await rest(300);
  await file('Page.html', Buffer.from('<!DOCTYPE html><html><body><h1>Notice</h1><p>Kal <b>chhutti</b> hai.</p></body></html>')); assert.equal(await page(), 'Notice Kal chhutti hai.'); assert.equal(await p.evaluate(() => getComputedStyle([...document.querySelectorAll('#doc *')].find((e) => e.textContent === 'chhutti')).fontWeight), '700');
});

test('what only Word can read is not opened as if it were text', async () => {
  await file('Letter.doc', Buffer.from('{\\rtf1\\ansi Namaste}')); assert.match(await news(), /'Letter\.doc' purani ya doosri tarah ki file hai.*\.docx/); assert.equal(await p.isHidden('#home'), false);
});

test('templates and files with macros go out under their own name', async () => {
  for (const [name, bytes, want] of [
    ['Form.dotx', await as(await letter(), WORD, WORD.replace('document.main', 'template.main')), 'application/vnd.openxmlformats-officedocument.wordprocessingml.template'], ['Form.docm', await as(await rich(), WORD, 'application/vnd.ms-word.document.macroEnabled.main+xml', true), 'application/vnd.ms-word.document.macroEnabled.12'],
    ['Hisaab.xlsm', await as(await workbook([{ name: 'Ek', rows: [['a', { v: 45292, s: DAY }]] }]), EXCEL, 'application/vnd.ms-excel.sheet.macroEnabled.main+xml'), 'application/vnd.ms-excel.sheet.macroEnabled.12'],
  ]) {
    await file(name, bytes); if (/xl/.test(name)) { await p.locator('.pane .c').first().tap(); await type('b'); await key('Enter'); await key('Escape'); } else { await p.tap('#doc > p >> nth=2'); await type('x'); }
    await p.tap('#more'); await item('Bhejo'); await rest(400); const { files: [f] } = device.last('share'); assert.deepEqual([f.name, f.type], [name, want]);
    const out = unzip(new Uint8Array(device.my.get(f.file).bytes)); assert.match(await out.get('[Content_Types].xml').text(), /template\.main|macroEnabled\.main/); if (/docm/.test(name)) assert.ok(out.has('word/vbaProject.bin')); await p.tap('#back'); await rest(300); if (await p.locator('dialog .button').count()) { await p.tap('dialog .button:not(.main)'); await rest(300); }
  }
});

test('a new letter of a .dotm template is a plain document', async () => {
  device.picks.push([device.put('content://phone/Office letter.dotm', await as(await letter(), WORD, 'application/vnd.ms-word.template.macroEnabledTemplate.main+xml', true))]);
  await p.tap('.pick >> nth=0'); await item('Word file se template jodo'); await rest(700); assert.match(await news(), /Template 'Office letter' jud gaya/); await p.tap('.pick >> nth=0'); await item("'Office letter' ka naya letter"); await rest(700);
  const { d, bytes } = await kept('docx'), files = unzip(bytes), types = await files.get('[Content_Types].xml').text(); assert.equal(d.name, 'Office letter - naya letter'); assert.ok(types.includes(WORD) && !/vba|macro/i.test(types)); assert.ok(!files.has('word/vbaProject.bin') && !(await files.get('word/_rels/document.xml.rels').text()).includes('vba'));
});
