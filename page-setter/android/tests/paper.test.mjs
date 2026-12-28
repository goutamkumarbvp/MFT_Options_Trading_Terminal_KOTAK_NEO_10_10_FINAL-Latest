// The Word page sets itself while the user writes and pastes, asks the AI and puts its answers in. The same stories as in the tests of Page Setter for Windows.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { open, uniform } from './browser.mjs';
import { letter, long, rich } from './fixture.mjs';

let browser, p, wrong;
before(async () => { ({ browser, p, wrong } = await open({ more: { 'rich.docx': await rich(), 'old.docx': await letter({ head: '', foot: '', lines: old }), 'mine.docx': await letter({ head: 'header', foot: '', lines: [['Purani file ka paragraph jo alag font me hai aur kaafi lamba bhi hai, isliye ise bhi set hona chahiye.'], ['']] }) } })); });
after(() => browser.close());
beforeEach(async () => { wrong.length = 0; await p.evaluate(() => { Object.assign(host.settings, { auto: true, proof: false, ai: 'ChatGPT', aiName: '', aiLink: '', driveFile: '' }); host.templates.clear(); host.chosen = ''; return load(); }); });

const dump = () => p.evaluate(() => dump()), texts = async () => (await dump()).map((q) => q.text), told = () => p.evaluate(() => host.told), key = (k) => p.keyboard.press(k), type = (t) => p.keyboard.type(t);
const line = async (t) => { await type(t); await key('Enter'); }, rest = (ms = 900) => p.waitForTimeout(ms), steps = () => p.evaluate(() => ed.steps.slice(0, ed.at).map((s) => s.kind)), paste = (what) => p.evaluate((w) => pasting(w), what);
const place = (i, n, j) => p.evaluate(([i, n, j]) => ed.select(at(i, n, j)), [i, n, j]), good = async (options) => assert.deepEqual(uniform(await dump(), options), []);
const answer = (text, html) => p.evaluate(([t, h]) => paper.answer(host.sent.at(-1), t, h), [text, html]), sent = () => p.evaluate(() => host.sent.map((q) => ({ text: q.text, full: q.full, to: q.to.name, rows: q.rows, read: q.read })));
const old = [['Varshik Report'], ['']];
for (let i = 0; i < 12; i++) old.push([`${i + 1}. Vibhag`, { bold: true }], ['Yeh ek purani file ka paragraph hai jisme pehle se kuch likha hua hai aur jiski setting alag hai. '.repeat(3), { left: 20, size: 10, font: 'Arial' }], ['']);
old.push(['Aakhri line.']);

test('a new page is set at once, and is no step to take back', async () => {
  assert.deepEqual(await p.evaluate(() => [margins(), edges(), ed.steps.length, host.told]), [{ top: 2.54, bottom: 2.54, left: 2.54, right: 2.54, wide: 595.3, high: 841.9 }, [{ head: false, text: 'Page 1 of 1', photos: 0 }], 0, ['Naya page set hai. Likhna shuru karein.']]);
});

test('text is set while it is written', async () => {
  const text = 'Yeh ek lamba paragraph hai jo bina ruke likha ja raha hai, aur likhne wala kabhi nahi rukta.';
  await line('Mera Lekh'); await line(text); await line(text); await type('chalta hi raha');
  const d = await dump();
  assert.equal(d[0].role, 'title'); assert.equal(d.at(-1).text, 'chalta hi raha');
  assert.deepEqual((await steps()).filter((k) => k === 'set').length, 1);       // only the heading: in the other lines nothing had to change
  await key('Enter'); await good();
  // the heading alone is taken back, and does not come again by itself
  for (let i = 0; i < 9 && (await dump())[0].role === 'title'; i++) await key('Control+z');
  await rest(); assert.equal((await dump())[0].role, '');
});

test('a paste is set, and stays taken back', async () => {
  await line('Upar likhi hui ek line, jo khud likhi thi aur jisme sab theek hai.');
  await paste({ html: '<div style="font-family:Verdana;font-size:9pt;color:#c00"><p>Pehla paste kiya hua paragraph, web page ke font me.</p><p>&nbsp;</p><p><br></p><p>Doosra paste kiya hua paragraph.</p></div>', text: 'x' });
  assert.deepEqual((await texts()).slice(1), ['Pehla paste kiya hua paragraph, web page ke font me.', 'Doosra paste kiya hua paragraph.']); await good();
  assert.equal((await steps()).at(-1), 'paste');
  await key('Control+z'); await rest(); assert.equal((await dump()).length, 2);
  await line('Ctrl+Z ke baad naya likha.'); await good();
});

test('a paste of everything there is', async () => {
  await paste({ text: 'x', html: `<p style="font:18pt Verdana">MERA PROJECT</p><p></p><p style="font:10.5pt Arial;color:#fff;background:#202020;line-height:20pt">Yeh pehla paragraph hai jo web page se copy kiya gaya hai aur isme bahut kuch alag tarah ka likha hua hai.</p>
    <p>1. Parichay</p><p style="margin-left:50pt">Is hisse me project ka parichay diya gaya hai. Yeh kaafi lamba paragraph hai taaki upar wali line heading samjhi jaye.</p><ul><li>pehla bullet</li><li>doosra bullet</li></ul>
    <table><tr><td>cell 00</td><td>cell 01</td><td>cell 02</td></tr><tr><td>cell 10</td><td>cell 11</td><td>cell 12</td></tr></table><p>Table ke baad ka paragraph yahan hai.</p><p></p><p></p>` });
  const d = await dump(), x = Object.fromEntries(d.map((q) => [q.text, q]));
  assert.deepEqual(uniform(d), []);
  assert.match(x['MERA PROJECT'].role, /title|h1/); assert.match(x['1. Parichay'].role, /^h/);
  assert.ok(x['pehla bullet'].num && x['pehla bullet'].left === 36, JSON.stringify(x['pehla bullet']));
  assert.equal(x['cell 00'].keep, true); assert.equal(x['cell 10'].keep, false);
  // all of it replaced by a shorter text, then more written with empty lines between
  await key('Control+a');
  await paste({ text: 'x', html: '<p style="font:9pt Verdana;color:red">Naya chhota text jo purane ki jagah aaya hai, alag font me.</p><table><tr><td rowspan=2>00</td><td>01</td></tr><tr><td>11</td></tr></table><p>Do table ke beech ki line.</p><table><tr><td>pehla</td></tr><tr><td>doosri line</td></tr></table><p style="font-size:20pt">Doosri line bhi alag hai.</p>' });
  await good();
  await key('Enter'); await line('Ab aage likh raha hoon.'); await key('Enter'); await key('Enter');
  assert.ok((await texts()).filter((t) => t === '').length >= 3, 'the cursor does not jump when Enter is pressed');
  await line('Khali lines ke baad ka paragraph.'); await good();
});

test('names in capitals or bold are no headings in a letter', async () => {
  const text = 'Mujhe apne ghar jana hai, isliye do din ki chhutti dene ki kripa karein. Main 7 March ko wapas aa jaunga.';
  await paste({ html: `<p>To,</p><p><b>THE MANAGER</b></p><p>STATE BANK, PATNA</p><p>Subject: Leave</p><p>Dear Sir,</p><p>${text}</p><p>Yours faithfully,</p><p><b>RAM KUMAR</b></p><p>PF No. 12345</p>`, text: 'x' });
  assert.deepEqual((await dump()).filter((q) => q.role).map((q) => q.text), []); await good();
  await key('Control+a'); await key('Delete'); await paste({ html: `<p>MERA GAON</p><p>${text}</p><p>RAM KUMAR</p><p>${text}</p>`, text: 'x' }); assert.equal((await dump()).filter((q) => q.role).length, 2, 'outside a letter they are');
  await key('Control+a'); await key('Delete'); await line('To,'); await line('The Manager'); await line('Dear Sir,'); await line(text); await line('Yours faithfully,'); await line('RAM KUMAR'); await line('Clerk'); await rest(); assert.deepEqual((await dump()).filter((q) => q.role), []);
});

test('a title written by hand, with its text pasted below; two tables stay two', async () => {
  const lamba = 'Yeh lamba paragraph doosri jagah se copy kiya gaya hai, aur upar wali line maine khud likhi thi, isliye woh is lekh ka naam hai.';
  await line('Mera Lekh'); await key('Enter'); await paste({ text: lamba + '\nDoosra paragraph.' });
  assert.deepEqual((await dump()).slice(0, 2).map((q) => [q.role, q.text]), [['title', 'Mera Lekh'], ['', lamba]]); await good();
  const table = (a) => `<table><tr><td>${a}00</td><td>${a}01</td></tr><tr><td>${a}10</td><td>${a}11</td></tr></table>`;
  await key('Enter'); await line('SALARY SHEET'); await paste({ text: 'x', html: table('pehli ') });
  assert.equal((await dump()).find((q) => q.text === 'SALARY SHEET').role, 'h1');
  await paste({ text: 'x', html: table('doosri ') }); await good();
  assert.equal(await p.evaluate(() => doc.querySelectorAll('table').length), 2);
});

test('a table drawn by the user is set, and what is written in it', async () => {
  await line('Ek table niche hai.'); await p.evaluate(() => ed.table(3, 3)); await type('Naam'); await key('Tab'); await type('Pata');
  assert.deepEqual((await dump()).slice(1, 3).map((q) => [q.text, q.after, q.lines, q.cell]), [['Naam', 0, 18, true], ['Pata', 0, 18, true]]);
  await place(-1, 0); await line('Table ke theek neeche likha.'); await good();
});

test('an old file is not changed until something new is written in it', async () => {
  await p.evaluate(() => load('old.docx')); const was = await dump();
  await place(3, 5); await type("ab"); await rest(); assert.deepEqual(await p.evaluate(() => margins().left), 3); assert.equal((await dump())[0].font, was[0].font);
  assert.deepEqual(await p.evaluate(() => host.kept.length), 0);
  await place(-1, -1); await key('Enter'); await type('Ab ek nayi line likhi'); await rest();
  await p.waitForFunction(() => host.kept.length); const d = await dump();
  assert.equal(await p.evaluate(() => margins().left), 2.54); assert.deepEqual(uniform(d), []);
  assert.equal(d.filter((q) => /^h/.test(q.role) && /Vibhag/.test(q.text)).length, 12); assert.equal(d[0].role, 'title');
  assert.ok((await p.evaluate(() => cur())).endsWith(',21'), 'the cursor stays');
  assert.match((await told()).at(-1), /^Poora document set ho gaya: \d+ page, 13 heading, 13 khali line hati\.$/);
  const copy = await p.evaluate(async () => { const f = await docx.WordFile.open(host.kept[0]); return [...f.text()].flat().join('').replace(/<[^>]*>/g, ''); });
  assert.ok(copy.includes('Aakhri line.') && copy.includes('Ab ek nayi line'), 'the copy has the old text');
  // taken back: nothing more is done by itself, until the user asks for it
  for (let i = 0; i < 9 && await p.evaluate(() => margins().left) !== 3; i++) await key('Control+z');
  assert.equal(await p.evaluate(() => margins().left), 3); assert.match((await told()).at(-1), /^Setting wapas li gayi\./);
  await place(-1, -1); await line(' phir likha'); await rest(); assert.equal(await p.evaluate(() => margins().left), 3); assert.match((await told()).at(-1), /^Aapne setting wapas li thi/);
  await p.evaluate(() => paper.whole(true)); assert.equal(await p.evaluate(() => margins().left), 2.54); await good();
});

test('a paste into an old file sets all of it', async () => {
  await p.evaluate(() => load('old.docx')); await place(-1, -1); await key('Enter');
  await paste({ text: 'x', html: '<p style="font:9pt Verdana">Yahan kuch paste kiya gaya hai, jo doosre font me tha.</p>' }); await p.waitForFunction(() => host.kept.length); await rest(50);
  assert.equal(await p.evaluate(() => margins().left), 2.54); await good();
});

test('with automatic setting off nothing changes by itself', async () => {
  await p.evaluate(() => { host.settings.auto = false; return load('old.docx'); }); await place(-1, -1); await key('Enter'); await line('Nayi line'); await rest();
  assert.equal(await p.evaluate(() => margins().left), 3); assert.equal(await p.evaluate(() => host.kept.length), 0);
});

test('a question goes to the AI, and its answer takes the place of the question', async () => {
  await line('/gpt Diwali par nibandh likho & table do');
  const [q] = await sent();
  assert.equal(q.to, 'ChatGPT'); assert.equal(q.text, 'Diwali par nibandh likho & table do'); assert.match(q.full, /^Diwali par nibandh likho & table do\n\n\(Reply in the language of the question\./);
  assert.equal((await texts())[0], '/gpt Diwali par nibandh likho & table do');
  assert.equal(await answer('# दिवाली पर निबंध\n\nदिवाली भारत का सबसे बड़ा त्योहार है।\n\n## मुख्य दिन\n\n1. धनतेरस\n2. छोटी दिवाली\n3. भाई दूज\n\n| चीज़ | दाम |\n|---|---|\n| मिठाई | 200 |\n\nआखिरी पंक्ति।'), true);
  const d = await dump(), x = Object.fromEntries(d.map((q) => [q.text, q]));
  assert.equal(d[0].text, 'दिवाली पर निबंध'); assert.equal(d[0].role, 'title'); assert.equal(x['मुख्य दिन'].role, 'h1'); assert.ok(x['छोटी दिवाली'].num); assert.ok(x['मिठाई'].cell);
  assert.ok(!d.some((q) => q.text.includes('/gpt'))); assert.deepEqual(uniform(d), []);
  assert.match((await told()).at(-1), /^ChatGPT ka jawab page me aa gaya aur page set ho gaya\.$/);
  await line('Iske baad main khud likh raha hoon.'); await good();
  // one step back brings the question again, which is not asked once more
  const n = (await steps()).length; await key('Control+z'); while ((await texts())[0] !== '/gpt Diwali par nibandh likho & table do') { assert.ok((await steps()).length < n); await key('Control+z'); }
  await rest(); assert.equal((await sent()).length, 1);
});

test('the line stays when the button is used, with the answer below it; other AIs by their names', async () => {
  await type('yoga ke fayde batao'); await p.evaluate(() => { host.settings.ai = 'Claude'; paper.askHere(); });
  assert.equal((await sent())[0].to, 'Claude');
  await answer('x', '<h3>Yoga ke fayde</h3><ul><li>Tanav kam hota hai</li></ul><table><tr><th>Aasan</th><th>Samay</th></tr><tr><td>Tadasana</td><td>5 min</td></tr></table><pre><code>x = 1\ny = 2</code></pre>');
  const t = await texts(), x = Object.fromEntries((await dump()).map((q) => [q.text, q]));
  assert.equal(t.indexOf('Yoga ke fayde'), t.indexOf('yoga ke fayde batao') + 1); assert.ok(x['Tanav kam hota hai'].num && x.Tadasana.cell && t.includes('x = 1\ny = 2'), t.join('|'));
  await place(0, 0); await key('Enter'); await place(0, 0); await line('/gemini chhota sawal: rajdhani?'); assert.equal((await sent())[1].to, 'Google Gemini');
  await answer('Bharat ki rajdhani Nayi Dilli hai.');
  assert.equal((await texts())[0], 'Bharat ki rajdhani Nayi Dilli hai.'); await good();
  await p.evaluate(() => { Object.assign(host.settings, { aiName: 'Mera AI', aiLink: 'example.com/?q={sawal}' }); }); await place(-1, -1); await key('Enter'); await line('/meraai kuch batao');
  assert.deepEqual(await p.evaluate(() => { const { to } = host.sent.at(-1); return [to.name, ai.page(to, 'क ख?')]; }), ['Mera AI', 'https://example.com/?q=क%20ख%3F']);
});

test('the user goes on writing while the answer comes in', async () => {
  await line('/gpt yoga par likho'); await line('Main likhta raha jab tak jawab aaya, ek poora paragraph likh diya bina ruke hue yahan par.'); await type('aur aage bhi likha');
  await answer('Yoga ke fayde\n\n- Tanav kam hota hai\n- Neend achhi aati hai'); const t = await texts();
  assert.deepEqual(t.slice(-2), ['Main likhta raha jab tak jawab aaya, ek poora paragraph likh diya bina ruke hue yahan par.', 'aur aage bhi likha']); assert.ok(!t.some((x) => x.includes('/gpt')));
  await type('!'); assert.equal((await texts()).at(-1), 'aur aage bhi likha!'); await key('Enter'); await good();
});

test('an answer in an old file sets all of it, and finds its line when the file was opened anew', async () => {
  await p.evaluate(() => load('mine.docx')); await place(-1, -1); await line('/gpt chhota sawal'); assert.equal((await sent()).length, 1);
  await p.evaluate(async () => { const q = host.sent[0], bytes = await docxWrite.write(file, doc); await load(bytes, { sent: [Object.assign(new ai.Question('', {}), JSON.parse(JSON.stringify(q)))] }); });
  await answer('Bharat ki rajdhani Nayi Dilli hai.'); const d = await dump();
  assert.deepEqual(d.map((q) => q.text).filter(Boolean), ['Purani file ka paragraph jo alag font me hai aur kaafi lamba bhi hai, isliye ise bhi set hona chahiye.', 'Bharat ki rajdhani Nayi Dilli hai.']);
  assert.deepEqual(uniform(d), []); assert.equal(await p.evaluate(() => host.kept.length), 1);
  assert.ok((await p.evaluate(() => edges())).some((e) => e.head && e.text.startsWith('ABC PUBLIC SCHOOL')), 'its own header stays');
});

test('a line above an answer becomes a title; two tables in an answer stay two', async () => {
  await line('Mera Shehar'); await key('Enter'); await line('/gpt shehar ke baare me ek paragraph'); await answer('Mera shehar bahut sundar hai. Yahan har tarah ke log rehte hain aur sab mil-jul kar tyohar manate hain, jo mujhe bahut pasand hai.');
  assert.deepEqual((await dump()).map((q) => q.role), ['title', '', '']); await good();
  const two = '| Shehar | Rajya |\n|---|---|\n| Jaipur | Rajasthan |\n\n| Nadi | Lambai |\n|---|---|\n| Ganga | 2525 km |';
  for (const n of [1, 2]) { await place(-1, -1); await line('/gpt taalika ' + n); await answer(two); assert.equal(await p.evaluate(() => doc.querySelectorAll('table').length), 2 * n); await good(); }
});

test('Kruti Dev text cannot be asked', async () => {
  await p.evaluate(() => put(`<p><span data-r="${file.r.of({ rFonts: '<w:rFonts w:ascii="Kruti Dev 010" w:hAnsi="Kruti Dev 010"/>' })}">esjk uke jkgqy gS</span></p>`)); await place(0, 3); await p.evaluate(() => paper.askHere());
  assert.equal((await sent()).length, 0); assert.match((await told()).at(-1), /Kruti Dev jaisa purana font/);
});

const cells = (rows) => `<table>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`, md = (rows) => rows.map((r, i) => '| ' + r.join(' | ') + ' |' + (i ? '' : '\n|' + '---|'.repeat(r.length))).join('\n');
const grid = (n = 0) => p.evaluate((n) => [...doc.querySelectorAll('table')[n].rows].map((r) => [...r.cells].map((c) => c.innerText.trim())), n);

test('a table gets its data from Google Drive', async () => {
  const head = ['S.No.', 'HRMS ID', 'Name', 'Designation', 'PF No.', 'Basic Pay'];
  await p.evaluate((t) => pasting({ text: 'x', html: `<p>Staff ki soochi</p>${t}<p>Upar di gayi soochi office ke record se li gayi hai aur sahi hai.</p>` }), cells([head, ['', '20230011', '', '', '', ''], ['', '20230012', '', 'Clerk', '', ''], ['', '20230013', '', '', '', ''], ['', '20230099', '', '', '', '']]));
  await p.evaluate(() => { ed.select({ p: doc.querySelectorAll('td p')[7], at: 0 }); paper.askHere(); });
  const [q] = await sent();
  assert.ok(q.text.includes('Fill in the table below') && q.text.includes('| HRMS ID | Name | Designation | PF No. | Basic Pay |') && ['| 20230011 |  |  |  |  |', '| 20230012 |  | Clerk |  |  |', '"HRMS ID"'].every((x) => q.text.includes(x)), q.text); assert.ok(!/S\.No\.|soochi/.test(q.full));
  await p.evaluate(() => { const c = doc.querySelectorAll('tr')[3].cells[5].querySelector('p'); ed.select({ p: c, at: 0 }); }); await type('19,100');
  await answer('Google Drive ki file "Staff Data.xlsx" se:\n\n' + md([['HRMS ID', 'Name', 'PF No.', 'Designation', 'Basic Pay (Rs.)'], ['20230011', 'Ram Kumar', '0012345', 'Head Teacher', '56,100'], ['20230012', 'Sita Devi', 'BR/PAT/00123', 'Head Clerk', '35,400'], ['20230013', 'मोहन लाल', '0012347', '-', '18,000']]) + '\n\nHRMS ID 20230099 file me nahi mila.');
  assert.deepEqual(await grid(), [head, ['1', '20230011', 'Ram Kumar', 'Head Teacher', '0012345', '56,100'], ['2', '20230012', 'Sita Devi', 'Clerk', 'BR/PAT/00123', '35,400'], ['3', '20230013', 'मोहन लाल', '', '0012347', '19,100'], ['', '20230099', '', '', '', '']]);
  assert.match((await told()).at(-1), /12 khane bhar gaye\. Yeh nahi mile: 20230099\..*milaan/); await good();
  await key('Control+z'); assert.deepEqual((await grid())[1], ['', '20230011', '', '', '', '']); await key('Control+y');
  // what was not found, once more; the first answer has no table
  await p.evaluate(() => paper.fillTable()); const again = (await sent())[1].text; assert.ok(again.includes('20230013') && again.includes('20230099') && !again.includes('20230011'));
  assert.equal(await answer('HRMS ID 20230099 kisi bhi file me nahi mila. Kya aap file ka naam bata sakte hain?'), false); assert.match((await told()).at(-1), /table nahi hai/);
  await answer('x', cells([head.slice(1), ['20230099', 'Gita Kumari <a href="https://drive.google.com/x">Staff</a>', 'Teacher', '0012399', '44,900']])); assert.deepEqual((await grid())[4], ['4', '20230099', 'Gita Kumari', 'Teacher', '0012399', '44,900']);
});

test('one person with the headings below each other, with the name of the file', async () => {
  await paste({ text: 'x', html: cells([['Name', ''], ['HRMS ID', '20240021'], ['PF No.', ''], ['Date of Joining', '']]) }); await p.evaluate(() => { host.settings.driveFile = 'Staff Data 2024'; paper.fillTable(); });
  const [q] = await sent(); assert.ok(q.text.includes('The data is in the file "Staff Data 2024".') && q.text.includes('| Name | HRMS ID | PF No. | Date of Joining |'), q.text);
  await answer(md([['HRMS ID', '20240021'], ['Name', 'Anil Singh'], ['PF No.', '0098765'], ['Date of Joining', '01-04-2015']])); assert.deepEqual(await grid(), [['Name', 'Anil Singh'], ['HRMS ID', '20240021'], ['PF No.', '0098765'], ['Date of Joining', '01-04-2015']]);
});

test('more rows than one question takes; two answers for one person; the table to be filled', async () => {
  const many = Array.from({ length: 45 }, (_, i) => [String(31001 + i), `Karmchari ${i + 1}`]);
  await paste({ text: 'x', html: cells([['Sl. No.', 'PF No.', 'Name'], ...many.map(([n], i) => [i + 1, n, ''])]) }); await p.evaluate(() => paper.fillTable()); assert.ok((await sent())[0].text.includes('| 31040 |') && !(await sent())[0].text.includes('31041'));
  await answer(md([['PF No.', 'Name'], ...many.slice(0, 40)])); assert.match((await told()).at(-1), /Baaki 5 row ke liye/); await p.evaluate(() => paper.fillTable()); await answer('PF No.\tName\n' + many.slice(40).map((r) => r.join('\t')).join('\n'));
  assert.deepEqual((await grid()).slice(1).map((r) => r[2]), many.map((r) => r[1])); await p.evaluate(() => paper.fillTable()); assert.match((await told()).at(-1), /koi khana khali nahi/); assert.equal((await sent()).length, 2);
  await p.evaluate(() => load()); await paste({ text: 'x', html: cells([['PF No.', 'Name', 'Office'], ['50001', '', ''], ['0050002', '', '']]) + '<p>Beech ka text jo do table ko alag karta hai.</p>' + cells([['Nadi', 'Lambai'], ['Ganga', '']]) });
  await place(-1, 0); await p.evaluate(() => paper.fillTable()); assert.match((await told()).at(-1), /Us table ke andar tap karein/);
  await place(0, 0, 3); await p.evaluate(() => paper.fillTable()); await answer(md([['PF No.', 'Name', 'Office'], ['50001', 'Ravi Ranjan', 'Patna'], ['50001', 'Ravi Kumar', 'Patna'], ['50002.0', 'Neha Rani', 'Gaya'], ['7', 'Koi Aur', 'Siwan']]));
  assert.deepEqual(await grid(), [['PF No.', 'Name', 'Office'], ['50001', '', 'Patna'], ['0050002', 'Neha Rani', 'Gaya']]); assert.match((await told()).at(-1), /do alag data mile, isliye khali chhode: 50001\./); assert.deepEqual(await grid(1), [['Nadi', 'Lambai'], ['Ganga', '']]);
  await place(2, 0, 2); await p.evaluate(() => paper.askHere()); assert.equal((await sent()).at(-1).text, 'Ganga');
});

test('a wide table turns its page', async () => {
  await paste({ text: 'x', html: '<p>Mahine ka kharch</p>' + cells(Array.from({ length: 3 }, (_, r) => Array.from({ length: 8 }, (_, c) => `c${r}${c}`))) });
  assert.deepEqual(await p.evaluate(() => margins()), { top: 2.54, bottom: 2.54, left: 2.54, right: 2.54, wide: 841.9, high: 595.3 }); assert.ok((await dump()).filter((q) => q.cell).every((q) => q.size === 9.5));
  await place(-1, 0); await line('Table ke neeche likha.'); assert.equal((await dump()).at(-2).after, 8);
});

test('nothing went wrong in the page', () => assert.deepEqual(wrong, []));
