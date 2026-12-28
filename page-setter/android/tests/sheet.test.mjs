// The whole app with Excel files. What is in them is read from the file that the app has saved.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Book } from '../web/xlsx.js';
import { answered, back, close, compose, device, file, item, key, line, news, p, put, rest, restart, says, start, type, waiting } from './user.mjs';
import { BOLD, DAY, OPEN, TEXT, cells, workbook } from './workbook.mjs';

const blank = async () => { await p.tap('.door.green'); await rest(500); }, job = (n) => p.tap(`#jobs button:nth-child(${n})`), tool = (t) => p.tap(`#dress [aria-label="${t}"]`);
/** Opens a file with these sheets. */
const book = async (name, sheets, more) => file(name, await workbook(sheets, more));
const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
/** Where a cell is on the screen, by the letter and the number at the edge; "C" is a column, "4" a row. */
const spot = async (name) => { await frame(); return p.evaluate((name) => {
  const [, c, r] = /^([A-Z]*)(\d*)$/.exec(name), table = document.getElementById('table').getBoundingClientRect(), box = (tag, text) => text ? [...document.querySelectorAll('.heads ' + tag)].filter((e) => e.textContent === text).map((e) => e.getBoundingClientRect()).find((b) => b.x < table.right - 4 && b.y < table.bottom - 4 && b.right > 4 && b.bottom > table.top + 4) : { x: 0, width: 20, y: table.top, height: 26 };
  const a = box('b', c), b = box('u', r);
  if (!a || !b) throw new Error(name + ' is not on the screen');
  return [a.x + a.width / 2, b.y + b.height / 2];
}, name); };
const tap = async (name) => { await p.touchscreen.tap(...await spot(name)); await rest(90); }, hold = async (name) => { const [x, y] = await spot(name); await p.mouse.click(x, y, { button: 'right' }); await rest(150); };
/** Chooses the cells from one to the other by the dot at the corner. */
const drag = async (from, to) => { if (await chosen() !== from || await sum()) await tap(from); const b = await p.locator('.grab.dot[data-end="1"]').last().boundingBox(), [x, y] = await spot(to); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(x - 9, y - 4, { steps: 4 }); await p.mouse.move(x, y); await p.mouse.up(); await rest(120); };
/** Writes into a cell, and Enter. */
const write = async (name, text, end = 'Enter') => { await tap(name); await p.tap('#typed'); await key('Control+A'); await type(text); await key(end); await rest(60); };
/** The file as it is saved in the app. */
const saved = async (i = 0) => { await says('pause'); await rest(250); const d = device.json('docs.json')[i]; return Book.open(new Uint8Array(device.my.get(`docs/${d.id}.${d.kind}`).bytes)); };
const rows = async (name) => { const b = await saved(); return cells(name ? b.sheet(name) : b.sheets[b.active]); };
const chosen = async () => { await frame(); return p.textContent('#spot'); }, entry = async () => { await frame(); return p.inputValue('#typed'); }, leaves = () => p.evaluate(() => [...document.querySelectorAll('.leaf')].map((e) => (e.getAttribute('aria-pressed') === 'true' ? '*' : '') + e.textContent)), sum = async () => { await frame(); return p.textContent('#leaves output'); };
/** The texts of the cells on the screen. */
const seen = () => p.evaluate(() => [...document.querySelectorAll('.pane .c:not(.pen)')].map((e) => e.textContent).filter(Boolean)), md = (all) => all.map((r, i) => `| ${r.join(' | ')} |` + (i ? '' : `\n|${r.map(() => '---').join('|')}|`)).join('\n');
const writing = () => p.evaluate(() => document.activeElement.id === 'typed' && document.body.classList.contains('writing')), sent = () => device.last('send')?.text ?? '';

test('cells are written with Enter and Tab, and are kept', async () => {
  await blank(); assert.equal(await p.textContent('#name'), 'Nayi sheetApp me save hai');
  await p.tap('#typed'); await type('HRMS ID'); await key('Tab'); await type('Name'); await key('Tab'); await line('Vetan');
  assert.equal(await chosen(), 'A2', 'Enter goes to where the row began'); assert.equal(await writing(), true);
  for (const [a, b, c] of [['20230011', 'Sita Devi', '56,100'], ['0012345', 'राम कुमार', '1,35,400.50'], ['01-04-1985', '12.5%', 'TRUE'], ["'007", '-', '₹ 2,500']]) { await type(a); await key('Tab'); await type(b); await key('Tab'); await line(c); }
  await back(); assert.equal(await writing(), false);
  const b = await saved(), s = b.sheets[0];
  assert.deepEqual(cells(s), [['HRMS ID', 'Name', 'Vetan'], ['20230011', 'Sita Devi', '56100'], ['0012345', 'राम कुमार', '135400.5'], ['31138', '0.125', 'TRUE'], ['007', '-', '2500']]);
  assert.deepEqual([[2, 1], [2, 3], [3, 1], [3, 3], [4, 1], [4, 2], [5, 1], [5, 3]].map(([r, c]) => [typeof s.value(r, c), s.seen(r, c).text]), [['number', '20230011'], ['number', '56,100'], ['string', '0012345'], ['number', '1,35,400.50'], ['number', '01-04-1985'], ['number', '12.50%'], ['string', '007'], ['number', '₹ 2,500']]);
  assert.equal(await p.textContent('#name'), 'HRMS IDApp me save hai');
  await restart(); await p.tap('#docs .row > button'); await rest(500); await tap('B3'); assert.equal(await entry(), 'राम कुमार');
});

test('writing: the second tap, the keys of a keyboard, giving up, more than one line', async () => {
  await blank(); await write('B2', 'pehla'); await key('Escape'); assert.equal(await chosen(), 'B3');
  await tap('B2'); assert.equal(await entry(), 'pehla'); assert.equal(await writing(), false); await tap('B2'); assert.equal(await writing(), true); await type(' aur doosra'); await key('Escape'); assert.equal(await entry(), 'pehla', 'given up');
  await tap('B3'); await tap('B2'); await type('naya'); assert.equal(await writing(), true); await key('ArrowDown'); assert.equal(await chosen(), 'B3', 'what is typed takes the place of what was there'); await key('Escape');
  await tap('C2'); await tap('C2'); await type('Line ek'); await key('Alt+Enter'); await type('Line do'); await tap('D4'); assert.equal(await writing(), false, 'a tap on another cell ends the writing');
  await tap('B5'); await compose('Naam'); await key('Tab'); await compose('Ram'); await key('Tab'); assert.equal(await chosen(), 'D5', 'the keys of a keyboard, in the middle of a word'); assert.deepEqual((await rows())[4].slice(1), ['Naam', 'Ram']); await p.tap('#undo'); await p.tap('#undo');
  await tap('B5'); await compose('Naam'); await put('Naam\n'); await put('Ram\n'); await put('Sita'); await put('\n'); assert.equal(await chosen(), 'B8', 'a word and Enter as one text'); assert.deepEqual((await rows()).slice(4).map((r) => r[1]), ['Naam', 'Ram', 'Sita']); for (let i = 0; i < 3; i++) await p.tap('#undo');
  await tap('B3'); await key('F2'); await type('teen'); await back(); assert.equal(await entry(), '', 'the back key gives it up');
  const b = await saved(), s = b.sheets[0]; assert.deepEqual(cells(s), [['', '', ''], ['', 'naya', 'Line ek\nLine do']]); assert.equal(s.look(2, 3).wrap, true);
  await tap('A1'); await key('Control+End'); assert.equal(await chosen(), 'C2'); await key('ArrowRight'); await key('Control+ArrowDown'); assert.equal(await chosen(), 'D1048576'); await key('Control+Home'); await key('ArrowRight'); await key('Control+ArrowDown'); assert.equal(await chosen(), 'B2'); await key('Delete'); assert.equal((await rows())[1][1], ''); await p.tap('#undo'); assert.equal((await rows())[1][1], 'naya');
  await p.tap('#spot'); await p.fill('.ask input', 'zz900'); await key('Enter'); await rest(250); assert.equal(await chosen(), 'ZZ900'); assert.equal(await p.evaluate(() => document.activeElement.id), 'table'); await write('ZZ900', 'door');
  await says('keys', true); await p.tap('#spot'); await p.fill('.ask input', 'zz899'); await rest(600); await key('Enter'); await says('keys', false); await p.tap('#typed'); await rest(800); assert.equal(await writing(), true, 'the keyboard went away with the question, and comes again'); await type('pas'); await says('keys', true); await rest(600); await says('keys', false); await rest(700); assert.equal(await writing(), false, 'he has put it away'); assert.deepEqual([899, 900].map(((s) => (r) => s.typed(r, 702))((await saved()).sheets[0])), ['pas', 'door']);
});

test('formulas: cells are named by a tap, a mistake is told, results follow', async () => {
  await blank(); await p.tap('#typed'); for (const t of ['Basic', '18000', '56,100.50', '25,000']) await line(t);
  await type('='); await tap('A2'); await type('+'); await tap('A3'); assert.equal(await entry(), '=A2+A3'); await tap('A4'); assert.equal(await entry(), '=A2+A4', 'another tap takes the place of the last one');
  await p.tap('#keys [aria-label="*"]'); await type('2'); await key('Enter'); await rest(100); await key('Escape'); await tap('A5'); assert.equal(await entry(), '=A2+A4*2');
  await write('B1', '=sum(a2:a4'); await key('Escape'); await tap('B1'); assert.equal(await entry(), '=SUM(A2:A4)'); assert.ok((await seen()).includes('99,100.50'), String(await seen()));
  await write('A2', '20000'); await key('Escape'); assert.ok((await seen()).includes('1,01,100.50') && (await seen()).includes('70000'), String(await seen()));
  await write('C1', '=A2+*3'); await rest(150); assert.match(await news(), /Is formula me galti hai/); assert.equal(await writing(), true); assert.equal(await entry(), '=A2+*3');
  await key('Control+A'); await type('=IF(A2>100,"haan","nahi")'); await key('Enter'); await key('Escape');
  await write('C2', '=TOTAL(A2)'); assert.match(await news(), /'TOTAL' naam ka koi formula nahi hai/); await key('Escape'); await write('C3', '=1/0'); await key('Escape'); await write('C4', '+A2-1'); await key('Escape'); await write('C5', '+91 98765 43210'); await key('Escape'); await write('C6', '-Ram'); await key('Escape');
  const s = await seen(); for (const t of ['haan', '#NAME?', '#DIV/0!', '19999', '+91 98765 43210', '-Ram']) assert.ok(s.includes(t), `${t}: ${s}`);
  assert.deepEqual((await rows()).map((r) => r[2]), ['=IF(A2>100,"haan","nahi")', '=TOTAL(A2)', '=1/0', '=+A2-1', '+91 98765 43210', '-Ram']);
});

test('a question in a cell: a short answer stands beside it, a table below it', async () => {
  await book('Kaam.xlsx', [{ name: 'Kaam', rows: [['Kharcha', 'Rakam'], ['Bijli', 1200], ['Paani', 300]] }]);
  await write('A5', 'Naam: Ram'); await rest(200); assert.equal(sent(), '', 'a text is no question'); await key('Escape');
  await write('A6', 'gpt: bharat ki rajdhani?'); await rest(200);
  assert.match(sent(), /^bharat ki rajdhani\?/); assert.match(sent(), /It goes into an Excel sheet/); assert.equal(await waiting(), true); assert.equal(await writing(), false); assert.equal(await chosen(), 'A6');
  assert.match(await p.textContent('#waiting'), /Jawab apne aap sheet par aa jayega/);
  await answered('**Nayi Dilli**'); assert.equal(await waiting(), false); assert.match(await news(), /ChatGPT ka jawab sheet me aa gaya/); assert.equal(await chosen(), 'B6');
  assert.deepEqual((await rows())[5], ['bharat ki rajdhani?', 'Nayi Dilli']); await p.tap('#undo'); assert.deepEqual((await rows())[5], ['gpt: bharat ki rajdhani?', '']); await p.tap('#redo');
  await tap('A6'); await tap('A6'); await key('Enter'); await rest(150); await key('Escape'); assert.equal(await waiting(), false, 'the same question is not sent again');

  await write('A8', 'Gemini : teen rajya aur rajdhani ki table'); await rest(200); assert.match(device.last('copy'), /^teen rajya aur rajdhani ki table/); assert.equal(device.last('browse').url, 'https://gemini.google.com/app');
  await hold('A4'); await item('Row aur column'); await item('Row upar jodo'); await rest(100);                                                          // a row comes in above it meanwhile
  await answered('Yeh rahi table:\n\n' + md([['Rajya', 'Rajdhani', 'Aabadi'], ['Bihar', 'Patna', '10,40,99,452'], ['Goa', 'Panaji', '1458545'], ['Sikkim', 'Gangtok', '=6+1']]) + '\n\n## Dhyan dein\n\n- 2011 ki janganana\n- 01-04-2011 tak');
  const b = await saved(), s = b.sheets[0], g = cells(s);
  assert.deepEqual(g.slice(8, 19), [['teen rajya aur rajdhani ki table', '', ''], ['Yeh rahi table:', '', ''], ['', '', ''], ['Rajya', 'Rajdhani', 'Aabadi'], ['Bihar', 'Patna', '104099452'], ['Goa', 'Panaji', '1458545'], ['Sikkim', 'Gangtok', '=6+1'], ['', '', ''], ['Dhyan dein', '', ''], ['\u2022 2011 ki janganana', '', ''], ['\u2022 01-04-2011 tak', '', '']]);
  assert.deepEqual([typeof s.value(13, 3), s.seen(13, 3).text, s.formula(15, 3), s.look(12, 1).font.bold, s.look(17, 1).font.bold, s.look(13, 1).font.bold], ['number', '10,40,99,452', undefined, true, true, false]);
  assert.deepEqual(g.slice(0, 7), [['Kharcha', 'Rakam', ''], ['Bijli', '1200', ''], ['Paani', '300', ''], ['', '', ''], ['', '', ''], ['Naam: Ram', '', ''], ['bharat ki rajdhani?', 'Nayi Dilli', '']]);
  assert.equal(await chosen(), 'A10'); assert.match(await sum(), /Ginti 16$/, 'what is new is chosen');
});

test('answers: a long text, no room below, a merged cell, a text without "ai:"', async () => {
  const long = 'GST ek tax hai jo saman aur seva dono par lagta hai. '.repeat(4).trim();
  await book('Sawal.xlsx', [{ name: 'GST', rows: [[]] }, { name: 'Bhara', rows: [['', 'x'], ['', 'y'], ['neeche', 'z']] }, { name: 'Beech', rows: [['', ''], ['', 'bhara']] }, { name: 'Joda', rows: [[]], merges: ['A1:C2'] }]);
  await write('B2', '/claude gst kya hota hai', 'Tab'); await rest(200); assert.match(device.last('browse').url, /^https:\/\/claude\.ai\/new\?q=gst%20kya/); await answered(long + '\n\n1. CGST\n2. SGST');
  let s = (await saved()).sheets[0]; assert.deepEqual(cells(s).map((r) => r[1]), ['', 'gst kya hota hai', long, '1. CGST', '2. SGST']); assert.deepEqual([Math.trunc(s.width(2)), s.look(3, 2).wrap, s.look(3, 2).high], [60, true, 'top']);

  await p.tap('.leaf >> nth=1'); assert.deepEqual(await leaves(), ['GST', '*Bhara', 'Beech', 'Joda']); await write('A1', 'ai: chhutti ka niyam'); await rest(150); await answered('Line ek\n\nLine do\n\nLine teen');
  assert.match(await p.textContent('dialog'), /ChatGPT ka jawab aa gaya hai, par sawal ke neeche jagah khali nahi hai\. Wahan 3 khali row jod dein\?/); assert.deepEqual(await rows('Bhara'), [['ai: chhutti ka niyam', 'x'], ['', 'y'], ['neeche', 'z']], 'nothing has gone');
  await p.tap('dialog .button.main'); await rest(300); assert.deepEqual(await rows('Bhara'), [['chhutti ka niyam', 'x'], ['Line ek', ''], ['Line do', ''], ['Line teen', ''], ['', 'y'], ['neeche', 'z']]); assert.equal(await waiting(), false);

  await p.tap('.leaf >> nth=2'); await write('A2', 'ai: kul kitna hua'); await rest(150); await answered('4,500.50'); s = (await saved()).sheet('Beech'); assert.deepEqual([s.value(3, 1), s.seen(3, 1).text, s.value(2, 2)], [4500.5, '4,500.50', 'bhara']);
  await p.tap('.leaf >> nth=3'); await write('A1', 'gpt: mera naam kya hai'); await rest(150); await answered('Ram'); assert.deepEqual((await rows('Joda'))[0], ['mera naam kya hai', '', '', 'Ram']);
  await tap('A5'); await key('F2'); await type('Holi kab hai'); await key('Control+Alt+g'); await rest(150); assert.match(sent(), /^Holi kab hai/); await answered('4 March'); assert.deepEqual((await rows('Joda'))[4].slice(0, 2), ['Holi kab hai', '4 March']);
  await write('A4', '2 aur 5 jama karo'); await key('Escape'); await tap('A4'); await job(2); await item('Chune hue khane ka sawal'); await rest(200); assert.match(sent(), /^2 aur 5 jama karo\n/); await answered('7'); s = (await saved()).sheet('Joda'); assert.deepEqual([s.value(4, 1), s.value(4, 2)], ['2 aur 5 jama karo', 7]);
  await tap('B6'); await job(2); await p.fill('dialog textarea', 'Holi kab hai'); await p.tap('dialog .button.main'); await rest(200); assert.match(sent(), /^Holi kab hai/); await p.tap('.leaf >> nth=0'); await answered('Phalgun me'); assert.deepEqual(await leaves(), ['GST', 'Bhara', 'Beech', '*Joda'], 'its sheet is there again'); assert.equal((await saved()).sheet('Joda').value(6, 2), 'Phalgun me', 'the empty cell takes it');
});

test('a table gets its data by HRMS ID, and nothing that is there is changed', async () => {
  const T = (v = null) => ({ v, s: TEXT }), D = (v) => ({ v, s: DAY });
  await book('Staff.xlsx', [{ name: 'Doosri' }, { name: 'Suchi', active: true, merges: ['A1:J1'], widths: { 4: 30, 6: 0 }, rows: [['Vidyalay ke karmchariyon ki soochi'], ['S.No.', 'HRMS ID', 'Name', 'Designation', 'PF No.', 'UAN', 'Basic Pay', 'Date of Birth', 'Remarks', 'Total'],
    ['', 20230011, '', '', '', '', '', '', '', { f: 'G3*2', v: 0 }], ['', 20230012, '', 'Clerk', '', '', '', D(33100), '', { f: 'G4*2', v: 0 }], ['', 20230013, '', '', T(), '', '', T(), T(), { f: 'IF(G5="","",G5*2)', v: '' }], ['', 20230099, '', '', '', '', '', '', '', '#N/A']] }]);
  assert.deepEqual(await leaves(), ['Doosri', '*Suchi']); await tap('C5'); await job(1); await rest(250); const q = sent();
  for (const x of ['| HRMS ID | Name | Designation | PF No. | UAN | Basic Pay | Date of Birth | Remarks | Total |', '| 20230011 |  |  |  |  |  |  |  | 0 |', '| 20230012 |  | Clerk |  |  |  | 15-08-1990 |  | 0 |', '| 20230013 |  |  |  |  |  |  |  |  |', '#N/A', 'Google Drive']) assert.ok(q.includes(x), x + '\n' + q);
  assert.ok(!q.includes('S.No.') && !q.includes('karmchariyon'), q); assert.match(await p.textContent('#waiting'), /Data table ke khali khano me apne aap bhar jayega/);
  await write('A8', 'Beech me likha'); await key('Escape');
  await answered('Staff Data.xlsx se:\n\n' + md([['HRMS ID', 'Name', 'Designation', 'PF No.', 'UAN', 'Basic Pay', 'Date of Birth', 'Remarks'], ['20230011', 'Ram Kumar Singh', 'Head Teacher', '0012345', '101234567890', '56,100', '01-04-1985', '=1+1'], ['20230012', 'Sita Devi', 'Head Clerk', 'BR/PAT/00123', '100987654321', '1,35,400.50', '15/08/1990', 'TRUE'], ['20230013', '\u092e\u094b\u0939\u0928 \u0932\u093e\u0932', '-', '12347', '', '18000', '7-5-1978', '10-12']]));
  let s = (await saved()).sheet('Suchi'), g = cells(s);
  assert.deepEqual(g.slice(2, 6), [['1', '20230011', 'Ram Kumar Singh', 'Head Teacher', '0012345', '101234567890', '56100', '01-04-1985', '=1+1', '=G3*2'], ['2', '20230012', 'Sita Devi', 'Clerk', 'BR/PAT/00123', '100987654321', '135400.5', '33100', 'TRUE', '=G4*2'], ['3', '20230013', '\u092e\u094b\u0939\u0928 \u0932\u093e\u0932', '', '12347', '', '18000', '7-5-1978', '10-12', '=IF(G5="","",G5*2)'], ['', '20230099', '', '', '', '', '', '', '', '#N/A']]);
  assert.deepEqual([s.value(3, 7), s.seen(3, 7).text, s.value(4, 7), s.seen(4, 7).text, s.value(3, 10), s.value(5, 10), s.seen(3, 5).text, typeof s.value(3, 6), s.value(4, 9)], [56100, '56,100', 135400.5, '1,35,400.50', 112200, 36000, '0012345', 'string', 'TRUE']);
  assert.deepEqual([s.look(3, 9).quote, s.look(3, 3).quote, s.look(5, 8).quote], [true, false, false], 'only what could be taken for something else has the mark');
  assert.ok(s.width(3) > 15 && s.width(4) === 30 && s.col(6).hidden, 'columns: wider, not narrower, and hidden ones stay hidden'); assert.match(await news(), /table me 20 khane bhar gaye\. Yeh nahi mile: 20230099\./); assert.ok(await p.locator('.c.new').count() > 9, 'what is new can be seen');

  await job(1); await rest(200); assert.ok(sent().includes('20230099') && !sent().includes('20230011'), 'only the row that is missing'); await answered('Yeh ID kisi file me nahi mili.'); assert.match(await news(), /is jawab me table nahi hai/); assert.equal(await waiting(), true);
  await close(); await rest(30); device.copied(md([['HRMS ID', 'Name'], ['20230099', 'Gita Kumari']])); await start(); await rest(900); s = (await saved()).sheet('Suchi'); assert.deepEqual([s.value(6, 3), s.value(6, 1)], ['Gita Kumari', 4], 'also when the app was closed meanwhile');
});

test('tables: headings in two rows, more rows than one question takes, and what cannot be filled', async () => {
  await book('Aur.xlsx', [{ name: 'Do line', rows: [['PF No.', 'Name', 'Pay', ''], ['', '', 'Basic', 'DA'], ['4001'], ['4002']], merges: ['A1:A2', 'B1:B2', 'C1:D1'] }, { name: 'Lambi', rows: [['Sl. No.', 'PF No.', 'Name'], ...Array.from({ length: 45 }, (_, i) => [i + 1, String(31001 + i)])] }, { name: 'Khali' }, { name: 'Band', rows: [['PF No.', 'Name'], ['1']], locked: true }]);
  await tap('A3'); await job(1); await rest(200); assert.ok(sent().includes('| PF No. | Name | Pay Basic | DA |'), sent());
  await answered('x', '<table><tr><th>PF No.</th><th>Name</th><th>Pay Basic</th><th>DA</th></tr><tr><td>4001</td><td>Asha</td><td>30,000</td><td>15000</td></tr><tr><td>4002</td><td>Usha</td><td>31,000</td><td>15500</td></tr></table>');
  assert.deepEqual((await rows('Do line')).slice(2), [['4001', 'Asha', '30000', '15000'], ['4002', 'Usha', '31000', '15500']]); await job(1); await rest(150); assert.match(await news(), /koi khana khali nahi hai/); assert.equal(await waiting(), false);
  await p.tap('.leaf >> nth=1'); await tap('C20'); await job(1); await rest(200); assert.ok(sent().includes('31040') && !sent().includes('31041')); const some = (a, z) => md([['PF No.', 'Name'], ...Array.from({ length: z - a + 1 }, (_, i) => [String(31000 + a + i), `Karmchari ${a + i}`])]);
  await answered(some(1, 40)); assert.match(await news(), /40 khane bhar gaye.*Baaki 5 row ke liye phir 'Table me data bharo' dabayein/); await job(1); await rest(200); assert.ok(sent().includes('31041') && !sent().includes('31040')); await answered(some(41, 45)); assert.equal((await saved()).sheet('Lambi').value(46, 3), 'Karmchari 45');
  await p.tap('.leaf >> nth=2'); await job(1); await rest(150); assert.match(await news(), /upar wali row me heading likhein/);
  await p.tap('.leaf >> nth=3'); await rest(100); await job(1); await rest(150); assert.match(await news(), /protected hai/); await tap('A3'); await p.tap('#typed'); assert.match(await news(), /protected hai/); assert.equal(await writing(), false);
});

test('rows and columns come in, go away, are hidden, and formulas follow', async () => {
  await book('Hisaab.xlsx', [{ name: 'Hisaab', rows: [['Kya', 'Kitna', 'Kab'], ['a', 10, ''], ['b', 20, ''], ['c', 30, ''], ['Kul', { f: 'SUM(B2:B4)', v: 60 }]] }]);
  await hold('3'); assert.match(await p.textContent('dialog h2'), /^Row 3$/); await item('Row neeche jodo'); await rest(150); assert.deepEqual((await rows()).map((r) => r[1]), ['Kitna', '10', '20', '', '30', '=SUM(B2:B5)']);
  await write('B4', '5'); await key('Escape'); assert.ok((await seen()).includes('65')); await hold('B2'); await item('Row aur column'); await item('Yeh row hatao'); await rest(150); assert.deepEqual((await rows()).map((r) => r[1]), ['Kitna', '20', '5', '30', '=SUM(B2:B4)']); assert.ok((await seen()).includes('55'));
  await hold('C'); await item('Column baayein jodo'); await rest(150); assert.deepEqual((await rows())[0], ['Kya', 'Kitna', '', 'Kab']); await hold('A'); await item('Yeh column hatao'); await rest(150); assert.deepEqual((await rows())[4], ['=SUM(A2:A4)', '', '']);
  for (let i = 0; i < 5; i++) await p.tap('#undo'); assert.deepEqual((await rows()).map((r) => r[1]), ['Kitna', '10', '20', '30', '=SUM(B2:B4)']); assert.equal(await p.isDisabled('#undo'), true); for (let i = 0; i < 5; i++) await p.tap('#redo'); assert.deepEqual((await rows())[4], ['=SUM(A2:A4)', '', '']); assert.equal(await p.isDisabled('#redo'), true);
  await hold('2'); await item('Chhupao'); await rest(150); assert.equal((await saved()).sheets[0].hidden(2), true); assert.ok(!(await seen()).includes('20')); await drag('1', '3').catch(() => {}); await tap('A1'); await drag('A1', 'B4'); await hold('A3'); await rest(100); await back();
  await p.tap('.heads s'); await rest(100); assert.equal(await chosen(), 'A1'); await hold('A3'); await rest(100); assert.match(await p.textContent('dialog h2'), /^(Poori sheet|A3)$/); await back();
});

test('several sheets: a new one, another name, away, and back again', async () => {
  await book('Do.xlsx', [{ name: 'Ek', rows: [['x', { f: "'Do & Teen'!A1*2", v: 14 }]] }, { name: 'Do & Teen', rows: [[7]] }]);
  assert.deepEqual(await leaves(), ['*Ek', 'Do & Teen']); await p.tap('#leaves [aria-label="Nayi sheet"]'); assert.equal(await p.inputValue('.ask input'), 'Sheet3'); await p.fill('.ask input', 'ek'); await key('Enter'); await rest(150); assert.match(await news(), /'ek' naam ki sheet pehle se hai/);
  await p.tap('#leaves [aria-label="Nayi sheet"]'); await p.fill('.ask input', 'Chaar'); await key('Enter'); await rest(200); assert.deepEqual(await leaves(), ['Ek', '*Chaar', 'Do & Teen']); await write('A1', '=Ek!B1+1'); await key('Escape'); assert.ok((await seen()).includes('15'));
  await p.tap('.leaf >> nth=2'); await rest(100); await write('A1', '10'); await key('Escape'); await p.tap('.leaf >> nth=2'); await item('Naam badlo'); await p.fill('.ask input', 'Naya naam'); await key('Enter'); await rest(200); assert.deepEqual(await leaves(), ['Ek', 'Chaar', '*Naya naam']);
  let b = await saved(); assert.deepEqual([b.sheets.map((s) => s.name), b.sheet('Ek').typed(1, 2), b.sheet('Ek').value(1, 2), b.sheet('Chaar').value(1, 1), b.active], [['Ek', 'Chaar', 'Naya naam'], "='Naya naam'!A1*2", 20, 21, 2]);
  await p.tap('.leaf >> nth=2'); await item('Sheet hatao'); assert.match(await p.textContent('dialog >> nth=-1'), /'Naya naam' ka sara data hat jayega/); await p.tap('dialog .button.main'); await rest(250); assert.deepEqual(await leaves(), ['Ek', '*Chaar']); b = await saved(); assert.deepEqual([b.sheet('Ek').typed(1, 2), b.sheet('Ek').value(1, 2)?.error], ['=#REF!*2', '#REF!']);
  await p.tap('#undo'); await rest(100); assert.deepEqual(await leaves(), ['Ek', 'Chaar', '*Naya naam']); assert.equal((await saved()).sheet('Ek').value(1, 2), 20); for (let i = 0; i < 4; i++) await p.tap('#undo'); await rest(100); assert.deepEqual(await leaves(), ['*Ek', 'Do & Teen']); b = await saved(); assert.deepEqual([b.sheets.length, b.sheet('Ek').typed(1, 2), b.sheet('Ek').value(1, 2)], [2, "='Do & Teen'!A1*2", 14]);
  await p.tap('.leaf >> nth=0'); await item('Sheet hatao'); await p.tap('dialog .button.main'); await rest(250); await p.tap('.leaf >> nth=0'); await item('Sheet hatao'); await rest(150); assert.match(await news(), /kam se kam ek sheet/);
});

test('looks: letters, colours, lines, one cell of several, numbers, widths', async () => {
  await book('Rang.xlsx', [{ name: 'Rang', rows: [['Soochi', '', ''], ['Naam', 'Rakam', 'Kab'], ['Ravi', 1234567.891, { v: 45292, s: DAY }], ['Ek bahut lamba naam jo khane me nahi aata', 2500, '']] }]);
  await job(4); await drag('A1', 'C1'); await tool('Khane jodo ya alag karo'); await rest(100); await tool('Bold'); await tool('Text kahan se'); await item('Beech me'); await rest(80); assert.equal(await chosen(), 'A1'); assert.equal(await p.getAttribute('#dress [aria-label="Khane jodo ya alag karo"]', 'aria-pressed'), 'true');
  await drag('A2', 'C2'); await tool('Khane ka rang'); await p.tap('dialog .colors button:nth-child(3)'); await rest(80); await tool('Chaaron taraf line'); await tool('Akshar: font, size, rang'); await rest(100); await p.selectOption('dialog select >> nth=0', { index: 1 }); await back();
  await tap('B3'); await tool('Number ka format'); await item('Comma aur paise ke saath'); await rest(100); assert.ok((await seen()).includes('12,34,567.89'), String(await seen())); await tap('A4'); await tool('Lamba text kai line me'); await rest(80);
  await tap('A'); await tool('Chaudai text jitni'); await rest(100); let b = await saved(), s = b.sheets[0]; const { look } = b.styles, of = (r, c) => s.look(r, c);
  assert.deepEqual([s.merges, of(1, 1).font.bold, of(1, 1).side, of(2, 2).back, of(2, 1).lines.filter(Boolean).length, of(3, 2).code, of(4, 1).wrap], [[[1, 1, 1, 3]], true, 'center', 'FFF2CC', 4, '#,##0.00', true]); assert.ok(s.width(1) > 30 && s.width(2) > 11, `${s.width(1)} ${s.width(2)}`);
  await tap('A1'); await tool('Khane jodo ya alag karo'); assert.deepEqual((await saved()).sheets[0].merges, []); await drag('A2', 'B3'); await tool('Khane jodo ya alag karo'); assert.match(await p.textContent('dialog >> nth=-1'), /Sirf pehle khane ka text rahega/); await p.tap('dialog .button:not(.main)'); await rest(100); assert.deepEqual((await saved()).sheets[0].merges, []);
  await tap('A3'); await tool('Khali karo'); assert.equal((await rows())[2][0], ''); await p.tap('#undo'); assert.equal((await rows())[2][0], 'Ravi');
});

test('sums, filling down, and what is chosen', async () => {
  await book('Jod.xlsx', [{ name: 'Jod', rows: [['Naam', 'Basic', 'DA'], ['a', 1000, { f: 'B2*2', v: 2000 }], ['b', 2000.5, ''], ['c', 3000, '']] }]);
  await drag('B2', 'B4'); assert.equal(await sum(), 'Jod 6,000.50 \u00b7 Ginti 3'); await job(3); await rest(100); assert.equal(await chosen(), 'B5'); assert.equal(await entry(), '=SUM(B2:B4)'); await job(4); await drag('C2', 'C4'); await tool('Upar wala neeche tak bharo'); await rest(100);
  await tap('C5'); await job(3); await rest(100); let s = (await saved()).sheets[0]; assert.deepEqual([3, 4, 5].map((r) => [s.typed(r, 3), s.value(r, 3)]), [['=B3*2', 4001], ['=B4*2', 6000], ['=SUM(C2:C4)', 12001]]); assert.equal(s.look(5, 3).font.bold, true);
  await tap('E9'); await job(3); await rest(100); assert.match(await news(), /Jin numbers ka total chahiye/); await tap('A2'); await tool('Upar wala neeche tak bharo'); assert.match(await news(), /wahan se neeche tak chunein/);
  await write('E1', 'Som'); await key('Escape'); await drag('E1', 'E4'); await tool('Upar wala neeche tak bharo'); await rest(80); assert.deepEqual((await rows()).slice(0, 4).map((r) => r[4]), ['Som', 'Som', 'Som', 'Som']);
});

test('copy, cut and paste, in the sheet and from and to other apps', async () => {
  await book('Copy.xlsx', [{ name: 'Copy', rows: [['Naam', 'Basic', 'Dugna'], [{ v: 'Ravi', s: BOLD }, 1000, { f: 'B2*2', v: 2000 }], ['Sita', 2000, { f: 'B3*2', v: 4000 }]] }]);
  await drag('A2', 'C2'); await hold('B2'); await item('Copy karo'); await rest(100); assert.equal(device.clip.text, 'Ravi\t1000\t2000'); assert.match(device.clip.html, /<table/); await hold('A5'); await item('Paste karo'); await rest(150); let s = (await saved()).sheets[0]; assert.deepEqual([s.typed(5, 1), s.typed(5, 2), s.typed(5, 3), s.value(5, 3), s.look(5, 1).font.bold], ['Ravi', '1000', '=B5*2', 2000, true]);
  await drag('B2', 'B3'); await hold('B2'); await item('Cut karo'); await hold('E2'); await item('Paste karo'); await rest(150); assert.deepEqual((await rows()).slice(1, 3), [['Ravi', '', '=E2*2', '', '1000'], ['Sita', '', '=E3*2', '', '2000']]); await p.tap('#undo'); assert.equal((await rows())[1][2], '=B2*2');
  device.copied('PF No.\tNaam\n0012345\tMohan\n00777\t=1+1'); await hold('A8'); await item('Paste karo'); await rest(150); s = (await saved()).sheets[0]; assert.deepEqual([s.value(9, 1), s.value(9, 2), s.value(10, 1), s.value(8, 2)], ['0012345', 'Mohan', '00777', 'Naam']);
  device.copied('x', '<table><tr><td><b>Kul</b></td><td>1,20,000</td></tr></table>'); await hold('A12'); await item('Paste karo'); await rest(150); s = (await saved()).sheets[0]; assert.deepEqual([s.value(12, 1), s.value(12, 2)], ['Kul', 120000]);
  device.clip = null; await hold('A14'); await item('Paste karo'); await rest(100); assert.match(await news(), /Copy kiya hua kuch nahi mila/);
  await tap('A2'); await key('Control+c'); await rest(60); await key('ArrowDown'); await key('Shift+ArrowRight'); await rest(60); assert.match(await sum(), /Ginti 2/);
});

test('looking for text and changing it, rows that stay, the size', async () => {
  await book('Bada.xlsx', [{ name: 'Bada', rows: [['PF No.', 'Naam', 'Zila'], ...Array.from({ length: 300 }, (_, i) => [31000 + i, `Karmchari ${i}`, i % 50 ? 'Patna' : 'Gaya'])] }]);
  await p.tap('#more'); await item('Dhoondho'); await rest(200); await p.fill('#finder input >> nth=0', 'gaya'); await key('Enter'); await rest(150); assert.match(await p.textContent('#finder'), /1 \/ 6|2 \/ 6|6/); await back();
  await p.tap('#more'); await item('Upar ki row rok kar rakho'); await item('Sabse upar ki row'); await rest(150); assert.deepEqual((await saved()).sheets[0].frozen.slice(0, 2), [1, 0]); await p.evaluate(() => { document.getElementById('table').scrollTop = 4000; }); await rest(150);
  assert.ok((await seen()).includes('PF No.') && (await seen()).includes('Karmchari 200') && !(await seen()).includes('Karmchari 1'), 'the heading is there, and what can be seen'); assert.ok(await p.locator('.pane .c').count() < 700, 'and not the rest');
  await p.tap('#more'); await item('Rukee hui row'); await rest(100); assert.deepEqual((await saved()).sheets[0].frozen.slice(0, 2), [0, 0]);
});

test('protected sheets, open cells, sharing and saving, print', async () => {
  await book('Band.xlsx', [{ name: 'Band', locked: true, rows: [['Naam', { v: 'khula', s: OPEN }], ['Ravi', 5]] }]); assert.match(await news(), /Yeh sheet protected hai/);
  await write('B1', 'badla'); await key('Escape'); assert.equal((await rows())[0][1], 'badla'); await tap('A2'); await tap('A2'); await rest(80); assert.equal(await writing(), false); assert.match(await news(), /protected hai/); await hold('2'); await item('Yeh row hatao'); await rest(100); assert.match(await news(), /protected hai/); assert.equal((await rows()).length, 2);
  device.printing = () => p.evaluate(() => { const t = document.querySelector('#print table'); return t && window.PRINTED.push(t.innerText); }); await p.evaluate(() => { window.PRINTED = []; }); await p.tap('#more'); await item('Print ya PDF'); await rest(200); assert.equal(device.last('print').name, 'Band'); assert.deepEqual(await p.evaluate(() => window.PRINTED), ['Naam\tbadla\nRavi\t5']); assert.equal(await p.locator('#print').count(), 0);
  await p.tap('#more'); await item('Bhejo'); await rest(300); const { files: [f] } = device.last('share'); assert.deepEqual([f.name, f.type], ['Band.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']); assert.equal((await Book.open(new Uint8Array(device.my.get(f.file).bytes))).sheets[0].value(1, 2), 'badla');
  device.places.push({ uri: 'content://drive/Nayi.xlsx', name: 'Nayi.xlsx' }); await p.tap('#more'); await item('Phone ya Drive me save karo'); await rest(400); assert.equal((await Book.open(new Uint8Array(device.uris.get('content://drive/Nayi.xlsx').bytes))).sheets[0].value(1, 2), 'badla');
});
