// The user has signed in with ChatGPT: its answers come by themselves, and the box of the AI. What OpenAI says is played by phone.mjs; Account.java has a test of its own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { letter } from './fixture.mjs';
import { answered, back, device, file, item, key, line, news, p, rest, restart, says, told, waiting } from './user.mjs';
import { cells, workbook } from './workbook.mjs';
import { Book } from '../web/xlsx.js';

const word = async () => { await p.tap('.door.blue'); await p.waitForFunction(() => document.querySelector('#doc').children.length); await p.tap('#doc'); await rest(300); };
const text = () => p.evaluate(() => [...document.querySelectorAll('#doc > *')].map((e) => e.innerText.trim())), press = (t, at = 'dialog') => p.tap(`${at} button:has-text("${t}")`), card = () => p.textContent('#waiting');
/** The app is opened again with the account. */
const signed = async (more) => { Object.assign(device.account, { on: true, mail: 'asha@example.com', models: [['gpt-5.5', 'GPT-5.5'], ['gpt-5.5-mini', 'GPT-5.5 mini']], ...more }); await restart(); };
const box = async () => { await p.evaluate(() => document.activeElement.blur()); await p.tap('#ask'); await p.waitForSelector('dialog textarea'); await rest(250); }, asked = () => device.last('hear');
const ask = async (mode, t) => { await box(); await press(mode, 'dialog .choice'); await p.fill('dialog textarea', t); await press('Poochho', 'dialog .buttons'); await rest(350); };
const saved = async () => { await says('pause'); await rest(250); const d = device.json('docs.json')[0]; return Book.open(new Uint8Array(device.my.get(`docs/${d.id}.${d.kind}`).bytes)); };
const gone = () => p.waitForFunction(() => !document.querySelector('#waiting .spin'));

test('signing in from the box, then an answer without Copy; it can be taken away, or asked for again', async () => {
  await word(); await line('Mera Lekh'); await box();
  assert.match(await p.textContent('dialog .offer'), /Plus ya Pro plan chahiye/); await press('Sign in with ChatGPT'); await rest(200);
  assert.equal(device.account.on, true); assert.match(await news(), /Sign in ho gaya/); assert.equal(await p.locator('dialog .offer').count(), 0);
  await back();
  await p.tap('#doc'); await key('Control+End');
  device.answers.push(['## Niyam\n\n', 250, '1. Pehla\n', '2. Doosra'], ['Naya jawab'], ['Chhota']);
  await line('/gpt chhutti ke niyam batao'); await rest(150);
  assert.match(await card(), /likh raha hai: \d+ shabd.*Niyam.*Roko/s); await gone(); await rest(200);
  assert.equal(device.last('send'), undefined, 'no other app has opened'); assert.match(asked().text, /^chhutti ke niyam batao\n/); assert.deepEqual([asked().free, asked().model], [true, '']);
  assert.deepEqual((await text()).filter(Boolean), ['Mera Lekh', 'Niyam', 'Pehla', 'Doosra']); assert.match(await card(), /Jawab aa gaya.*Rakho.*Hatao.*Dobara likho.*Aise badlo/s);
  await press('Dobara likho', '#waiting'); await rest(400); assert.deepEqual((await text()).filter(Boolean), ['Mera Lekh', 'Naya jawab']);
  await press('Aise badlo', '#waiting'); await p.fill('dialog input', 'chhota karo'); await press('Badlo'); await rest(400); assert.match(asked().text, /This was your answer:\nNaya jawab.*changed like this: chhota karo/s);
  assert.ok((await text()).includes('Chhota') && !(await text()).includes('Naya jawab'));
  await press('Hatao', '#waiting'); await rest(200); assert.ok(!(await text()).includes('Chhota')); assert.equal(await waiting(), false);
  assert.ok((await text()).includes('Mera Lekh'), 'what was there before stays');
});

test('"Hatao" goes when the user writes on, and a stopped question changes nothing', async () => {
  await signed(); await word(); device.answers.push(['Ek jawab']); await line('/gpt ek'); await rest(400); assert.match(await card(), /Hatao/);
  await p.tap('#doc'); await key('Control+End'); await line('Aage ka text.'); await rest(300); assert.equal(await waiting(), false);
  device.answers.push(['Aadha ', 700, 'poora']); await line('/gpt do'); await rest(200); await press('Roko', '#waiting'); await rest(900);
  assert.ok(device.last('hush') !== undefined); assert.equal(await waiting(), false); assert.ok(!(await text()).some((t) => t.includes('Aadha')));
});

test('why there is no answer, and the way by Copy instead', async () => {
  await signed(); await word(); device.answers.push([{ problem: 'Aapke ChatGPT plan ki limit abhi poori ho gayi hai.', code: 'usage_limit_reached', status: 429 }]);
  await line('/gpt ek'); await rest(300); assert.match(await card(), /limit abhi poori ho gayi hai.*Dobara poochho.*ChatGPT kholo/s);
  await press('ChatGPT kholo', '#waiting'); await rest(300); assert.match(device.last('send').text, /^ek\n/); await answered('Wahan se jawab'); assert.ok((await text()).includes('Wahan se jawab'));
  device.answers.push([{ problem: 'Sign in khatam ho gaya.', code: 'signed_out', status: 401 }]); await p.tap('#doc'); await key('Control+End'); await line('/gpt do'); await rest(300); assert.match(await card(), /Sign in with ChatGPT/);
  assert.ok(told().every((t) => /Sign in|limit/.test(t)));
});

test('the app was behind another one when the answer broke off: it is asked once more', async () => {
  await signed(); await word(); device.answers.push(['Aadha', 200, { problem: 'Internet nahi hai.', code: 'cut', status: 0 }], ['Poora jawab']);
  await line('/gpt ek'); await rest(60); await says('pause'); await rest(400); assert.equal(device.log.filter(([n]) => n === 'hear').length, 1);
  await says('focus'); await rest(500); assert.ok((await text()).includes('Poora jawab')); told();
});

test('closed in the middle of an answer: it can be asked again', async () => {
  await signed(); await word(); device.answers.push(['Aadha', 3000, 'poora']); await line('/gpt ek'); await rest(400); await says('pause'); await rest(100); await restart();
  device.answers = [['Naya jawab']]; await rest(500); if (!await p.isVisible('#paper')) await p.tap('#docs .row > button'); await rest(400); assert.match(await card(), /beech me band ho gayi thi/); await press('Dobara poochho', '#waiting'); await rest(500); assert.ok((await text()).includes('Naya jawab'));
});

test('a talk about the page: nothing in it changes until the user says so', async () => {
  await signed(); await word(); await line('Mela 5 March ko hai.'); await rest(300); device.answers.push(['Mela **5 March** ko hai.'], ['Do din.']);
  await ask('Baat karo', 'mela kab hai?'); assert.match(asked().text, /^mela kab hai\?\n.*The document that is open:\n.*Mela 5 March ko hai\./s); assert.match(await p.textContent('dialog .turns'), /mela kab hai\?.*Mela 5 March ko hai/s);
  await p.fill('dialog textarea', 'kitne din ka?'); await press('Poochho', 'dialog .buttons'); await rest(350); assert.match(asked().text, /What we have said before:\nI: mela kab hai\?\nYou: Mela/);
  assert.deepEqual((await text()).filter(Boolean), ['Mela 5 March ko hai.']); await p.tap('dialog article:nth-child(2) button:has-text("Page me daalo")'); await rest(400); assert.ok((await text()).includes('Do din.'));
  await box(); await press('Baat karo', 'dialog .choice'); await press('Nayi baat'); assert.equal(await p.locator('dialog article').count(), 0);
  await p.tap('dialog .row:has-text("Khuli hui file"), dialog label:has-text("Khuli hui file")'); device.answers.push(['Haan.']); await p.fill('dialog textarea', 'aur?'); await press('Poochho', 'dialog .buttons'); await rest(350); assert.ok(!/document that is open|said before/.test(asked().text));
});

test('a talk goes by Copy too, with another AI', async () => {
  await word(); await line('Mela 5 March ko hai.'); await box(); await p.tap('dialog .choice button:has-text("Claude")'); await press('Baat karo', 'dialog .choice'); await p.fill('dialog textarea', 'kab hai?'); await press('Poochho', 'dialog .buttons'); await rest(300);
  await answered('5 March ko.'); assert.match(await p.textContent('dialog .turns'), /5 March ko\./); assert.deepEqual((await text()).filter(Boolean), ['Mela 5 March ko hai.']);
});

test('the AI changes the page: some words, a new paragraph, one that goes; one step back', async () => {
  await signed(); await file('Notice.docx', await letter({ head: '', foot: '', lines: [['Soochna'], ['Sabha 5 March ko hogi.', { bold: true }], ['Yeh line bekar hai.'], ['Sab log aayein.']] }));
  const before = await text(); device.answers.push(['[2] Sabha 7 March ko hogi.\n[3x]\n[4+]\n- Paani laayein\n- Samay par aayein\n[end]\n[9] kuch nahi']);
  await ask('Page badlo', 'tareekh 7 March karo'); const q = asked(); assert.equal(q.free, false); assert.match(q.text, /What I want: tareekh 7 March karo\n\n\[1\] Soochna\n\[2\] Sabha 5 March ko hogi\.\n\[3\] Yeh line bekar hai\.\n\[4\] Sab log aayein\./);
  assert.deepEqual(await text(), ['Soochna', 'Sabha 7 March ko hogi.', 'Sab log aayein.', 'Paani laayein', 'Samay par aayein']); assert.match(await card(), /AI ne yeh kiya.*Badla: Sabha 7 March.*Hataya: Yeh line.*Joda: Paani/s); assert.match(await news(), /3 badlav ho gaye\. 1 nahi/);
  assert.equal(await p.evaluate(() => { const e = document.querySelectorAll('#doc > *')[1]; return getComputedStyle(e.querySelector('b') ?? e).fontWeight; }), '700', 'the letters keep their look');
  await p.tap('#undo'); await rest(150); assert.deepEqual(await text(), before); assert.equal(await waiting(), false);
  device.answers.push(['OK']); await ask('Page badlo', 'sab theek?'); assert.match(await news(), /badalne layak kuch nahi mila/);
  device.answers.push(['Maine page sudhaar diya.']); await ask('Page badlo', 'sudhaaro'); assert.match(await card(), /is kaam ka nahi nikla/); assert.deepEqual(await text(), before);
});

test('only what is selected changes, with one tap', async () => {
  await signed(); await word(); await line('Pehli line yahan hai.'); await line('Dusri line yaha hai.'); await rest(300);
  await p.evaluate(() => { const e = document.querySelectorAll('#doc > *')[1], r = document.createRange(); r.selectNodeContents(e); getSelection().removeAllRanges(); getSelection().addRange(r); }); await rest(150);
  device.answers.push(['[1] Doosri line yahan hai.']); await p.tap('#strip [aria-label="AI se poochho"]'); await rest(300); await press('Galtiyan theek karo', 'dialog .chips'); await rest(400);
  assert.match(asked().text, /\n\[1\] Dusri line yaha hai\.$/); assert.deepEqual((await text()).filter(Boolean), ['Pehli line yahan hai.', 'Doosri line yahan hai.']);
});

test('files go along as text and pictures', async () => {
  await signed(); await word(); await box();
  device.picks.push([device.put('content://phone/Staff.xlsx', await workbook([{ name: 'Suchi', rows: [['HRMS ID', 'Name'], [101, 'Asha']] }])), device.put('content://phone/a.pdf', new TextEncoder().encode('%PDF-1.4 ...'), { type: 'application/pdf' }), device.put('content://phone/n.docx', await letter({ head: '', foot: '', lines: [['Niyam ek']] }))]);
  device.pdf = 25; await press('File jodo'); await rest(400); assert.equal(await p.locator('dialog .chip').count(), 3); device.answers.push(['Asha']); await p.fill('dialog textarea', '101 kaun hai'); await press('Poochho', 'dialog .buttons'); await rest(700);
  const q = asked(); for (const x of ['File "Staff.xlsx":', '1 | HRMS ID | Name', '2 | 101 | Asha', 'File "a.pdf": (Its pages are pictures 1 to 20.)', 'File "n.docx":\nNiyam ek']) assert.ok(q.text.includes(x), x + '\n' + q.text);
  assert.equal(q.photos.length, 20); assert.deepEqual(q.photos[19].page, 19); assert.ok((await text()).includes('Asha'));
});

test('a question about Google Drive opens ChatGPT itself, and the user is told why', async () => {
  await signed(); await word(); await line('/gpt meri drive me Staff Data file dekho'); await rest(400); assert.equal(asked(), undefined); assert.match(device.last('send').text, /^meri drive/); assert.match(await news(), /Google Drive apne app ya website par hi/);
});

test('the sheet: a column, colours, the order, a filter and a summary; one step back', async () => {
  await signed(); await file('Vetan.xlsx', await workbook([{ name: 'Vetan', rows: [['Name', 'Vibhag', 'Basic'], ['Ram', 'A', 300], ['Asha', 'B', 100], ['Mohan', 'A', 200], ['Kul', '', 600]] }])); await rest(300);
  const rows = async (n) => { const b = await saved(); return cells(n ? b.sheet(n) : b.sheets[0]); }, first = await rows();
  device.answers.push(['COLUMN | HRA | =C2*0.1 | 10%\nSORT | Basic | up\nCOLOUR | Basic | >150\nCHART | bar | Name | Basic | x']); await ask('Sheet par kaam', 'HRA jodo');
  assert.match(asked().text, /The table stands in A1:C4\. Row 1 has the headings, the data is in rows 2 to 4, with totals below/); assert.ok(!asked().text.includes('CHART'));
  let g = await rows(); assert.deepEqual(g.slice(0, 4).map((r) => r.slice(0, 4)), [['Name', 'Vibhag', 'Basic', 'HRA'], ['Asha', 'B', '100', '=C2*0.1'], ['Mohan', 'A', '200', '=C3*0.1'], ['Ram', 'A', '300', '=C4*0.1']]); assert.deepEqual(g[4].slice(0, 3), ['Kul', '', '600']);
  assert.equal((await saved()).sheets[0].value(2, 4), 10); assert.match(await news(), /3 kaam ho gaye.*Nahi hua: Chart yahan nahi banta/); assert.match(await card(), /Naya column 'HRA'/);
  await press('Hatao', '#waiting'); await rest(200); assert.deepEqual(await rows(), first);
  device.answers.push(['FILTER | Vibhag | =A']); await ask('Sheet par kaam', 'sirf A'); assert.equal((await saved()).sheets[0].hidden(3), true); await p.tap('#undo');
  device.answers.push(['SUMMARY | Vibhag | sum | Basic']); await ask('Sheet par kaam', 'har vibhag ka jod'); const s = (await saved()).sheet('Hisaab'); assert.deepEqual([1, 2, 3, 4].map((r) => [s.value(r, 1), s.value(r, 2)]), [['Vibhag', 'Jod Basic'], ['A', 500], ['B', 100], ['Kul', 600]]);
  await p.tap('#undo'); await rest(200); device.answers.push(['COLUMN | X | =WEBSERVICE("http://a") | y'], ['TEXT | 600 hai']); await ask('Sheet par kaam', 'x'); assert.match(await news(), /file se bahar jata hai/); assert.deepEqual(await rows(), first);
  await ask('Sheet par kaam', 'kul kitna'); assert.match(await p.textContent('dialog'), /600 hai/);
});

test('settings: the model, and signing out', async () => {
  await signed(); await p.tap('[aria-label="Settings"]').catch(() => p.tap('#home .bar .tool')); await rest(300); if (!await p.locator('dialog #set-ai, dialog:has-text("Sign in hai")').count()) await item('AI');
  assert.match(await p.textContent('dialog'), /Sign in hai: asha@example\.com/); await press('GPT-5.5 mini'); await rest(100); await press('Sign out'); await press('Haan, sign out'); await rest(200);
  assert.match(await news(), /Sign out ho gaya/); assert.match(await p.textContent('dialog'), /Sign in with ChatGPT/);
});
