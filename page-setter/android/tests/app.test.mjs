// The whole app with Word files.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { letter, rich, sample } from './fixture.mjs';
import { answered, back, close, compose, device, file, item, key, line, news, p, put, rest, restart, says, start, type, waiting, told } from './user.mjs';

const word = async () => { await p.tap('.door.blue'); await p.waitForFunction(() => document.querySelector('#doc').children.length); await p.tap('#doc'); await rest(400); };
const text = () => p.evaluate(() => [...document.querySelectorAll('#doc > *')].map((e) => e.innerText.trim())), tab = async (n) => { await p.evaluate(() => document.activeElement.blur()); await p.tap(`#tabs button:nth-child(${n})`); };
/** The first of the documents that the app keeps: its record, and its text as Word would read it. */
const kept = async () => { const [d] = device.json('docs.json'); return { ...d, text: await p.evaluate(async (path) => { const { WordFile } = await import('./docx.js'), { load } = await import('./phone.js'), f = await WordFile.open(await load(path)), box = document.createElement('div'); box.innerHTML = [...f.text()].flat().join(''); return [...box.children].map((e) => e.textContent); }, `docs/${d.id}.${d.kind}`) }; };

test('what is written is set and kept, and is there again when the app was closed', async () => {
  await word(); await line('Mera Lekh'); await line('Yeh pehla paragraph hai jo phone par likha gaya hai, aur apne aap set hota hai.'); await type('Doosri line.'); await rest(1900);
  const d = await kept();
  assert.deepEqual([d.title, d.kind, d.uri, d.text], ['Mera Lekh', 'docx', undefined, ['Mera Lekh', 'Yeh pehla paragraph hai jo phone par likha gaya hai, aur apne aap set hota hai.', 'Doosri line.']]);
  assert.equal(await p.textContent('#name'), 'Mera LekhApp me save hai');
  await type(' Aur kuch.'); await says('pause'); await rest(200);               // the app is left right after a letter: it is written at once
  await restart();
  assert.equal(await p.textContent('#docs .row span'), `Mera Lekh${await p.textContent('#docs small')}`);
  await p.tap('#docs .row > button'); await rest(500);
  assert.deepEqual((await text()).at(-1), 'Doosri line. Aur kuch.');
  assert.equal(await p.evaluate(() => document.querySelector('#undo').disabled), true);
});

test('undo and redo, and the buttons for letters and lists', async () => {
  await word(); await type('Pehla shabd'); await p.tap('#undo'); assert.deepEqual(await text(), ['']); await p.tap('#redo'); assert.deepEqual(await text(), ['Pehla shabd']);
  await p.tap('#strip [aria-label="Bold"]'); await type(' mota'); assert.equal(await p.evaluate(() => document.querySelector('#doc b')?.textContent.replace('\u200B', '')), ' mota');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'doc', 'the keyboard stays');
  await p.waitForSelector('#strip [aria-label="Bold"][aria-pressed=true]');
  await key('Enter'); await p.tap('#strip [aria-label="Bullet list"]'); await type('ek cheez'); await rest(50);
  assert.equal(await p.evaluate(() => document.querySelector('#doc').lastElementChild.dataset.n), '•');
  await p.tap('#strip [aria-label="Heading ya text"]'); await item('Heading 1'); await rest(100);
  assert.equal(await p.evaluate(() => document.querySelector('#doc').lastElementChild.localName), 'h1');
});

test('the keys of a keyboard, in the middle of a word', async () => {
  await word(); await compose('Naam'); await key('Tab'); await compose('Ram'); await key('Enter'); await compose('Pata'); await key('Control+e'); await rest(100);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#doc p')].map((e) => [e.textContent, getComputedStyle(e).textAlign])), [['Naam\tRam', 'justify'], ['Pata', 'center']]); assert.equal(await p.evaluate(() => document.activeElement.id), 'doc');
});

test('a keyboard that sends the last word and Enter as one text', async () => {
  const lines = () => p.evaluate(() => [...document.querySelectorAll('#doc > :is(p, h1), #doc td p')].map((e) => [e.localName + (e.dataset.n ?? ''), e.textContent.replaceAll('\u200B', '')]));
  await word(); await compose('Mera'); await put('Mera'); await put(' '); await compose('lekh'); await put('lekh\n'); await compose('Yeh'); await put('Yeh\n'); await put('aur\n'); await put('\n'); await put('ant');
  assert.deepEqual(await lines(), [['p', 'Mera lekh'], ['p', 'Yeh'], ['p', 'aur'], ['p', ''], ['p', 'ant']]);
  await p.tap('#undo'); await p.tap('#undo'); await p.tap('#undo'); assert.deepEqual(await lines(), [['p', 'Mera lekh'], ['p', 'Yeh'], ['p', 'aur']]);
  await key('Control+Home'); for (let i = 0; i < 5; i++) await key('ArrowRight'); await p.tap('#strip [aria-label="Heading ya text"]'); await item('Heading 1'); await compose('naya'); await put('naya\n'); await rest(60);
  assert.deepEqual(await lines(), [['h1', 'Mera naya'], ['h1', 'lekh'], ['p', 'Yeh'], ['p', 'aur']], 'in the middle of a heading');
  await key('Control+End'); await key('Enter'); await p.tap('#strip [aria-label="Bullet list"]'); await compose('ek'); await put('ek\n'); await compose('do'); await put('do'); await rest(60); assert.deepEqual((await lines()).slice(-2), [['p•', 'ek'], ['p•', 'do']]);
  await compose('teen'); await put('teen char\npaanch'); await rest(300); assert.deepEqual((await lines()).slice(-2).map((l) => l[1]), ['doteen char', 'paanch'], 'its clipboard, too');
  await key('Enter'); await put('/gpt Diwali kab '); await compose('hai'); await put('hai\n'); await rest(200); assert.match(device.last('send').text, /^Diwali kab hai\n/);
});

test('a question goes to the app of the AI, and its answer to the page', async () => {
  await word(); await line('/gpt Holi par do line likho'); await rest(200);
  const sent = device.last('send');
  assert.equal(sent.app, 'com.openai.chatgpt'); assert.match(sent.text, /^Holi par do line likho\n\n\(Reply in the language/); assert.deepEqual(sent.files, []);
  assert.equal(device.last('wait').on, true); assert.equal(await waiting(), true);
  await answered('Holi par do line likho'); assert.equal(await waiting(), true, 'the question itself is no answer');
  await answered('## Holi\n\nHoli **rangon** ka tyohar hai.\n\n- Gulal\n- Mithai');
  assert.equal(await waiting(), false); assert.equal(device.last('wait').on, false);
  assert.deepEqual((await text()).filter(Boolean), ['Holi', 'Holi rangon ka tyohar hai.', 'Gulal', 'Mithai']); assert.match(await news(), /ChatGPT ka jawab page me aa gaya aur page set ho gaya/);
});

test('the phone closes the app while the user is in the AI', async () => {
  await word(); await line('Yeh line pehle se hai aur wahin rahegi, chahe app band ho jaye.'); await line('/gpt Bharat ki rajdhani'); await rest(200);
  await close(); await rest(20); device.copied('Bharat ki rajdhani Nai Dilli hai.'); await start(); await rest(900);
  assert.deepEqual((await text()).filter(Boolean), ['Yeh line pehle se hai aur wahin rahegi, chahe app band ho jaye.', 'Bharat ki rajdhani Nai Dilli hai.']); assert.equal(await waiting(), false);
});

test('AIs without an app open in the browser', async () => {
  device.apps = {}; await restart();
  await word(); await line('/gpt Ek chhota sawal'); await rest(200);
  assert.match(device.last('browse').url, /^https:\/\/chatgpt\.com\/\?q=Ek%20chhota%20sawal/); assert.equal(device.last('send'), undefined);
  await p.tap('#waiting [aria-label="Intezaar band karo"]'); assert.equal(await waiting(), false);
  await line('/gemini Doosra sawal'); await rest(200);
  assert.equal(device.last('browse').url, 'https://gemini.google.com/app'); assert.match(device.last('copy'), /^Doosra sawal/);
  assert.match(await p.textContent('#waiting'), /Gemini me likhne ki jagah dabakar rakhein, Paste karein aur bhejein/);
  await p.tap('#waiting [aria-label="Intezaar band karo"]'); await type('Holi kab hai'); await key('Control+Alt+g'); await rest(200); assert.match(device.last('browse').url, /q=Holi%20kab%20hai/, 'the keys of a keyboard, as on Windows'); assert.equal((await text()).at(-1), 'Holi kab hai');
});

test("the user's own AI: by a link, and an app of the phone", async () => {
  await tabless('Apna AI app'); await p.fill('.own input >> nth=0', 'Mera AI'); await p.fill('.own input >> nth=1', 'mera.example/?q={sawal}'); await back();
  assert.match(await p.textContent('#chosen'), /AIMera AI/);
  await word(); await line('/ai Kya haal hai'); await rest(200); assert.match(device.last('browse').url, /^https:\/\/mera\.example\/\?q=Kya%20haal%20hai/);
  await p.tap('#waiting [aria-label="Intezaar band karo"]'); await tab(2); await back();
  await p.tap('#more'); await item('Settings'); await p.tap('.own .button'); await item('Mera AI'); await rest(100); await back();
  await p.tap('#doc'); await key('Control+End'); await line('/meraai Aur batao'); await rest(200); assert.equal(device.last('launch').app, 'org.example.meraai');
});
const tabless = async (name) => { await p.tap('.pick:has-text("AI")'); await p.tap(`.choice button:has-text("${name}")`); };

test('own AI without an address: the app asks for it', async () => {
  await tabless('Apna AI app'); await back(); await word(); await line('/ai Kuch bhi'); await rest(300);
  assert.match(await news(), /Pehle apne AI app ka naam aur address/); assert.equal(await p.isVisible('.own'), true); assert.equal(await waiting(), false);
});

test('files go with the question', async () => {
  await word(); await tab(2); device.picks.push([device.put('content://phone/bill.pdf', '%PDF-1.4 bill', { type: 'application/pdf' })]);
  await p.tap('dialog .button:has-text("File jodo")'); await rest(200); assert.match(await p.textContent('.files'), /bill\.pdf/);
  await p.fill('dialog textarea', 'Is bill ka total kitna hai'); await p.tap('dialog .button:has-text("Poochho")'); await rest(200);
  const { text: t, files } = device.last('send');
  assert.match(t, /Use the attached file: "bill\.pdf"/); assert.deepEqual(files.map((f) => [f.name, f.type, device.my.get(f.file).bytes.toString()]), [['bill.pdf', 'application/pdf', '%PDF-1.4 bill']]);
  await answered('Total 1,250 rupaye hai.'); assert.deepEqual((await text()).filter(Boolean), ['Total 1,250 rupaye hai.']);
  // Claude has no app here: on its page the user adds the file himself
  await tab(2); await p.tap('dialog .choice button:has-text("Claude")'); await p.fill('dialog textarea', 'Aur date?'); await p.tap('dialog .button:has-text("Poochho")'); await rest(200);
  assert.equal(device.last('browse').url, 'https://claude.ai/new'); assert.match(await p.textContent('#waiting'), /Claude me \+ dabakar yeh file chunein: bill\.pdf/);
  await tab(2); await p.tap('dialog .chip .tool'); await rest(200); assert.equal([...device.my.keys()].some((n) => n.startsWith('files/')), false);
});

test('a file of the user is only changed when he says so', async () => {
  const f = await file('Purana Letter.docx', await letter({ lines: sample })), was = f.uri;
  assert.match((await text()).join('\n'), /The Manager/); assert.equal(await p.textContent('#name'), 'Purana LetterSave hai'); await rest(1700); assert.equal(device.json('docs.json')[0].late, undefined);
  await p.tap('#tabs button:nth-child(1)'); await rest(2200); assert.match(await news(), /Poora document set ho gaya/); assert.equal(await p.textContent('#name'), 'Purana LetterApp me save, asli file me nahi');
  const before = device.uris.get(was).bytes;
  await back(); assert.match(await p.textContent('dialog'), /Asli file me bhi save karein/); await p.tap('dialog .button:has-text("Abhi nahi")'); await rest(200);
  assert.equal(device.uris.get(was).bytes, before); assert.match(await p.textContent('#docs small'), /asli file me save nahi hua/);
  await p.tap('#docs .tool'); await item('Asli file me save karo'); await rest(400); assert.notEqual(device.uris.get(was).bytes, before);
  assert.match(await p.textContent('#docs small'), /^\d+:\d+ .m$/);
  // the copy from before
  await p.tap('#docs .row > button'); await rest(400); await tab(5); await item('Purani copy kholo'); await item('Purana Letter'); await rest(600); assert.equal(await p.textContent('#name strong'), 'Purana Letter (purani copy)');
});

test('files that are not for a page', async () => {
  await file('purana.doc', Buffer.from('D0CF11E0A1B11AE100', 'hex')); assert.match(await news(), /'purana\.doc' purani ya doosri tarah ki file hai.*\.docx/); assert.equal(await p.isVisible('#home'), true);
  await file('scan.pdf', '%PDF-1.7', { type: 'application/pdf' }); await item('AI ke liye jodo'); await rest(600); assert.match(await p.textContent('.files'), /scan\.pdf/); await back(); await back();
  await file('note.txt', 'Pehli line\n\nDoosri line jo text file se aayi hai.'); assert.deepEqual((await text()).filter(Boolean), ['Pehli line', 'Doosri line jo text file se aayi hai.']);
});

test('a template: new pages follow it, until it is taken away', async () => {
  device.picks.push([device.put('content://phone/School.docx', await letter({ head: 'header', lines: [...sample] }))]);
  await p.tap('.pick:has-text("Letter ka format")'); await item('Word file se template jodo'); await rest(600); assert.match(await news(), /Template 'School' jud gaya\. Isme mila: letterhead/);
  await word(); assert.match(await p.textContent('.head'), /ABC PUBLIC SCHOOL/); await line('To,'); await line('The Collector, Patna'); await rest(1900);
  await back(); await restart(); await p.tap('#docs .row > button'); await rest(500); assert.match(await p.textContent('.head'), /ABC PUBLIC SCHOOL/);
  await tab(5); assert.equal(await p.inputValue('.four input >> nth=0'), '4'); await p.fill('.four input >> nth=2', '4.5'); await key('Tab'); await rest(400); assert.match(await news(), /Nayi margin lag gayi/); assert.equal(device.json('templates.json').School.left, 4.5);
  await back(); await back(); await p.tap('.pick:has-text("Letter ka format")'); await item("'School' ka naya letter"); await rest(700); assert.match((await text()).join('\n'), /The Manager/); assert.equal(await p.textContent('#name strong'), 'School - naya letter');
  await tab(5); await item("'School' ka naya letter"); await rest(700); assert.match((await text()).join('\n'), /The Manager/); assert.equal(device.json('docs.json').length, 3);
  await tab(5); await p.tap('dialog [aria-label="School hatao"]'); await p.tap('.ask .button.main'); await rest(500); await back(); assert.equal(await p.isVisible('.head'), false); assert.equal(device.my.has('templates/School.docx'), false);
});

test('a template from the document that is open', async () => {
  await file('Office.docx', await letter({ lines: sample })); await tab(5); await item('Khule document se template banao'); await rest(700); assert.match(await news(), /Template 'Office' jud gaya/);
  await rest(1700); await back(); if (await p.isVisible('.ask')) await p.tap('.ask .button:has-text("Abhi nahi")'); await rest(200); await word(); assert.match(await p.textContent('.head'), /ABC PUBLIC SCHOOL/);
});

test('margins and page numbers', async () => {
  await word(); await line('Yeh ek paragraph hai jiski margin badlegi.'); await tab(5); await p.fill('.four input >> nth=2', '3.5'); await key('Tab'); await rest(300);
  const left = () => p.evaluate(() => Math.round((document.querySelector('#doc p').getBoundingClientRect().left - document.querySelector('.sheet').getBoundingClientRect().left) / document.querySelector('.sheet').getBoundingClientRect().width * 2100) / 100);
  assert.ok(Math.abs(await left() - 3.5) < 0.05, String(await left())); assert.equal(device.json('settings.json')?.left ?? 3.5, 3.5);
  await p.tap('dialog label:has-text("page number") input'); await rest(200); await back(); assert.equal(await p.isVisible('.foot'), false);
});

test('mistakes: the list, putting right, and what is no mistake', async () => {
  await word(); await line('She dont like teh book, but Ravikantt is hear.'); await rest(1500); assert.match(await p.textContent('#tabs button:nth-child(3)'), /^\d galtiyan$/); await tab(3); await rest(500);
  const rows = () => p.evaluate(() => [...document.querySelectorAll('.slip > button')].map((b) => b.textContent));
  assert.ok((await rows()).some((r) => /teh\s*the$/.test(r)), JSON.stringify(await rows()));
  await p.tap('.slip:has(del:text-is("teh")) > button'); await rest(100); assert.equal(await p.evaluate(() => String(getSelection())), 'teh');
  const n = (await rows()).length; await p.tap('.more:not([hidden]) .button'); await rest(500); assert.equal((await rows()).length, n - 1); assert.deepEqual(device.json('settings.json').skipped.length, 1);
  await p.tap('#side .button:has-text("Chhode hue wapas lao")'); await rest(500); assert.equal((await rows()).length, n);
  await p.tap('#side .button.main'); await rest(700); assert.match(await news(), /galti(yan)? theek ho gay/); assert.match((await text())[0], /the book/);
  await back(); assert.equal(await p.isVisible('#side'), false); assert.equal(await p.isVisible('#paper'), true);
});

test('a table is drawn, and filled from the Drive', async () => {
  await word(); await tab(4); await item('Table'); await p.fill('dialog input >> nth=0', '3'); await p.fill('dialog input >> nth=1', '3'); await p.tap('dialog .button.main'); await rest(300);
  await p.tap('#doc td'); for (const t of ['HRMS ID', 'Name', 'PF No.', 'KTPXYZ']) { await type(t); await key('Tab'); } await key('Tab'); await key('Tab'); await type('ABCDEF'); await rest(200);
  assert.equal(await p.isVisible('#cells'), true); await p.tap('#cells .button.main'); await rest(300);
  assert.match(device.last('send').text, /KTPXYZ[\s\S]*ABCDEF/); await answered('| HRMS ID | Name | PF No. |\n|---|---|---|\n| KTPXYZ | Ravi Kumar | 00123 |\n| ABCDEF | Sita Devi | 00456 |');
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#doc td')].map((e) => e.innerText.trim())), ['HRMS ID', 'Name', 'PF No.', 'KTPXYZ', 'Ravi Kumar', '00123', 'ABCDEF', 'Sita Devi', '00456']);
  await p.tap('#doc td'); await rest(100); await p.tap('#cells .button:has-text("Row neeche")'); await rest(100); assert.equal(await p.evaluate(() => document.querySelectorAll('#doc tr').length), 4);
});

test('text and files from other apps', async () => {
  await says('given', { text: 'Yeh text doosre app se aaya hai aur naye page me jana chahiye.' }); await rest(700); assert.deepEqual((await text()).filter(Boolean), ['Yeh text doosre app se aaya hai aur naye page me jana chahiye.']);
  await key('Control+End'); await key('Enter'); await line('/gpt Ek sawal'); await rest(200);
  await says('given', { text: 'Share kiya hua jawab.' }); await rest(400); assert.equal(await waiting(), false); assert.ok((await text()).includes('Share kiya hua jawab.'));
  await says('given', { text: 'Ek aur text jo khule page me jayega.' }); await item('Khule document me'); await rest(300); assert.ok((await text()).includes('Ek aur text jo khule page me jayega.'));
  await says('given', { open: device.put('content://mail/Rich.docx', await rich(), { write: false }) }); await rest(800); assert.equal(await p.textContent('#name strong'), 'Rich');
  await close(); device.given = { make: 'docx' }; await start(); await rest(500); assert.equal(await p.textContent('#name strong'), 'Naya page');
});

test('the back key closes one thing after the other', async () => {
  await word(); await type('Kuch'); await p.tap('#more'); await item('Dhoondho aur badlo'); assert.equal(await p.isVisible('#finder'), true); await tab(3); await tab4();
  await back(); assert.equal(await p.isVisible('dialog'), false); await back(); assert.equal(await p.isVisible('#finder'), false); await back(); assert.equal(await p.isVisible('#side'), false);
  await back(); assert.equal(await p.isVisible('#home'), true); await back(); assert.equal(device.log.at(-1)[0], 'finish');
});
const tab4 = async () => { await p.tap('#more'); };

test('looking for text and changing it', async () => {
  await word(); await line('Ram ghar gaya. Ram khush hai.'); await line('Sita aur Ram.'); await p.tap('#more'); await item('Dhoondho aur badlo');
  await p.fill('#finder input >> nth=0', 'ram'); await rest(100); assert.equal(await p.textContent('.count'), '1/3'); await p.tap('#finder [aria-label="Agla"]'); assert.equal(await p.textContent('.count'), '2/3');
  await p.fill('#finder input >> nth=1', 'Shyam'); await p.tap('#finder .button:has-text("Sab badlo")'); await rest(100); assert.match(await news(), /3 jagah badla/);
  assert.deepEqual((await text()).filter(Boolean), ['Shyam ghar gaya. Shyam khush hai.', 'Sita aur Shyam.']); await back(); await p.tap('#undo'); assert.deepEqual((await text()).filter(Boolean), ['Ram ghar gaya. Ram khush hai.', 'Sita aur Ram.']);
});

test('photos', async () => {
  const png = Buffer.from(await p.evaluate(async () => { const c = new OffscreenCanvas(1600, 800); c.getContext('2d').fillRect(0, 0, 1600, 800); return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())]; }));
  await word(); await line('Photo neeche hai.'); device.picks.push([device.put('content://phone/photo.png', png, { type: 'image/png' })]); await tab(4); await item('Photo'); await rest(500);
  const width = () => p.evaluate(() => parseFloat(document.querySelector('#doc img').style.width)); assert.ok(Math.abs(await width() - 451) < 1, String(await width()));
  await p.tap('#doc img'); await item('Aadhi'); await rest(100); assert.ok(Math.abs(await width() - 226) < 1, String(await width())); await rest(1800);
  await back(); await p.tap('#docs .row > button'); await rest(600); assert.ok(await p.evaluate(() => document.querySelector('#doc img').naturalWidth) > 0);
});

test('the text as wide as the screen, and back on its pages', async () => {
  await word(); for (let i = 0; i < 3; i++) await line('Yeh ek lamba paragraph hai jo phone ki poori chaudai me dikhna chahiye, chhote akshar me nahi, taaki padhna aasan ho.'); await p.evaluate(() => document.activeElement.blur());
  await p.tap('#more'); await item('Phone jitna chauda dikhao'); await rest(300);
  const seen = () => p.evaluate(() => { const r = document.querySelector('#doc p').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(innerWidth - r.right), sheets: getComputedStyle(document.querySelector('#sheets')).display, wide: document.querySelector('#main').scrollWidth <= innerWidth }; });
  assert.deepEqual(await seen(), { left: 16, right: 16, sheets: 'none', wide: true }); await p.tap('#doc p'); await key('Control+End'); await line('Aur likha.'); await rest(900); assert.equal((await text()).filter(Boolean).at(-1), 'Aur likha.');
  await p.evaluate(() => document.activeElement.blur()); await p.tap('#more'); await item('Page dikhao'); await rest(300); assert.equal(await p.evaluate(() => document.querySelectorAll('.sheet').length), 1);
});

test('pages go to the printer as they stand on the screen', async () => {
  await word(); await p.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', Array.from({ length: 40 }, (_, i) => `${i + 1} number ka paragraph. ` + 'Yeh line do teen baar aati hai taaki page bhar jaye. '.repeat(4)).join('\n')); document.querySelector('#doc p').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await rest(500);
  const ends = await p.evaluate(() => [...document.querySelectorAll('.sheet')].length); assert.ok(ends >= 2);
  let pages; device.printing = async () => { pages = await p.evaluate(() => [...document.querySelectorAll('#print section')].map((s) => { const w = s.querySelector('[style*="overflow"]').getBoundingClientRect(), on = s.getBoundingClientRect(), one = s.querySelector('.w > p').getBoundingClientRect(), cm = (px) => (px / 96 * 2.54).toFixed(2); return { foot: s.querySelector('.foot').textContent, sides: [cm(one.left - on.left), cm(on.right - one.right)], seen: [...s.querySelectorAll('.w > p')].filter((q) => { const r = q.getBoundingClientRect(); return r.bottom > w.top + 8 && r.top < w.bottom - 8; }).map((q) => parseInt(q.textContent)).filter(Boolean) }; })); };
  await p.tap('#more'); await item('Print ya PDF'); await rest(600);
  assert.equal(pages[0].foot, `Page 1 of ${pages.length}`); assert.deepEqual(pages[0].sides, ['2.54', '2.54']); assert.deepEqual([...new Set(pages.flatMap((x) => x.seen))], Array.from({ length: 40 }, (_, i) => i + 1)); assert.equal(await p.evaluate(() => document.querySelector('#print')), null); assert.equal(device.last('print').lying, false);
});

test('the phone is turned, and turned back', async () => {
  const size = p.viewportSize(), wide = () => p.evaluate(() => Math.round(document.querySelector('.sheet').getBoundingClientRect().width)), turn = async (yes) => { await p.setViewportSize(yes ? { width: size.height, height: size.width } : size); await rest(200); };
  await word(); await line('Mera Lekh'); await type('Yeh pehla paragraph hai.'); await rest(400); const near = await wide(); assert.ok(near > size.width);
  await turn(true); await turn(false); assert.equal(await wide(), near);
  await p.evaluate(() => document.activeElement.blur()); await back(); await p.tap('#docs .row > button'); await rest(500); assert.equal(await wide(), size.width); await turn(true); assert.equal(await wide(), size.height); await turn(false); assert.equal(await wide(), size.width);
});

test('the bar at the bottom makes room for the keyboard', async () => {
  const bars = () => p.evaluate(() => ['strip', 'tabs'].map((id) => document.getElementById(id).offsetHeight > 0));
  assert.deepEqual((await word(), await bars()), [true, true]);
  assert.ok(await p.evaluate(() => document.getElementById('news').getBoundingClientRect().bottom <= document.getElementById('strip').getBoundingClientRect().top), 'a message covers no button'); await says('keys', true); assert.deepEqual(await bars(), [true, false]); await says('keys', false); await rest(800); assert.deepEqual(await bars(), [false, true]);
});

test('a photo of a bill from the camera', async () => {
  await word(); await tab(2); await p.tap('dialog .button:has-text("Photo kheencho")'); await rest(200); assert.equal(await p.isVisible('.files .chip'), false, 'the user has gone back without a photo');
  device.shot = Buffer.from('a photo'); await p.tap('dialog .button:has-text("Photo kheencho")'); await rest(200); assert.match(await p.textContent('.files .chip'), /^Photo \d\d-\d\d \d\d\.\d\d\.\d\d\.jpg$/);
  await p.fill('dialog textarea', 'Kul kitna hai'); await p.tap('dialog .button:has-text("Poochho")'); await rest(200);
  const [f] = device.last('send').files; assert.equal(f.type, 'image/jpeg'); assert.equal(device.my.get(f.file).bytes.toString(), 'a photo');
});

test('the app is as it was when the phone has closed it, but for a page that broke it down', async () => {
  await word(); await line('Yeh page khula tha.'); await says('pause'); await rest(200);
  await close(); device.again = true; await start(); await rest(400); assert.deepEqual((await text()).filter(Boolean), ['Yeh page khula tha.']);
  await close(); device.again = false; device.gone = true; await start(); await rest(300); assert.equal(await p.isVisible('#home'), true); assert.match(await news(), /Aapki files save hain/);
  await close(); device.gone = false; device.again = true; await start(); await rest(300); assert.equal(await p.isVisible('#home'), true, 'from the first screen he comes back to it');
});

test('nothing is lost when the phone closes the app behind another screen: the camera, the files, the place to save', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const behind = async (work) => { device.closes = true; await work(); await rest(200); await close(); await start(); await rest(700); };
  await word(); await line('Bill ka page.'); await says('pause'); await rest(200);
  device.shot = Buffer.from('a photo'); await behind(async () => { await tab(2); await p.tap('dialog .button:has-text("Photo kheencho")'); }); assert.match(await p.textContent('dialog .files .chip'), /^Photo .*\.jpg$/); assert.match(await news(), /jud gayi/); assert.deepEqual((await text()).filter(Boolean), ['Bill ka page.']);
  device.shot = null; await behind(() => p.tap('dialog .button:has-text("Photo kheencho")')); assert.equal(await p.locator('dialog .files .chip').count(), 1, 'he has gone back without a second one');
  device.picks.push([device.put('content://phone/bill.pdf', '%PDF-1.4 bill', { type: 'application/pdf' })]); await behind(() => p.tap('dialog .button:has-text("File jodo")')); assert.deepEqual(device.json('files.json').map((f) => device.my.get(f.file).bytes.toString()), ['a photo', '%PDF-1.4 bill']); await back();
  device.picks.push([device.put('content://phone/photo.png', png, { type: 'image/png' })]); await behind(async () => { await tab(4); await item('Photo'); }); assert.equal(await p.locator('#doc img').count(), 1); await rest(1800);
  device.places.push({ uri: 'content://drive/Bill.docx', name: 'Bill.docx' }); await behind(async () => { await p.tap('#more'); await item('Phone ya Drive me save karo'); }); assert.match(await news(), /'Bill\.docx' save ho gayi/); assert.equal(await p.textContent('#name'), 'BillSave hai'); assert.deepEqual(device.uris.get('content://drive/Bill.docx').bytes, device.my.get(`docs/${device.json('docs.json')[0].id}.docx`).bytes);
  device.places.push(undefined); await behind(async () => { await p.tap('#more'); await item('Phone ya Drive me save karo'); }); assert.equal(await p.textContent('#name'), 'BillSave hai');
  await back(); device.picks.push([device.put('content://phone/School.docx', await letter({ head: 'header', lines: [...sample] }))]); await behind(async () => { await p.tap('.pick:has-text("Letter ka format")'); await item('Word file se template jodo'); }); assert.match(await news(), /Template 'School' jud gaya/);
  device.picks.push([device.put('content://phone/note.txt', 'Ek line file se.')]); await behind(() => p.tap('.door:has-text("File kholo")')); assert.deepEqual((await text()).filter(Boolean), ['Ek line file se.']);
  await close(); device.given = { late: { what: 'saved', call: 'create', name: 'Bill.docx', doc: 'x' }, value: null, problem: 'jagah kam hai' }; await start(); await rest(400); assert.equal(await news(), 'Save nahi hua: jagah kam hai'); assert.match(told().join(), /jagah kam hai/);
});

test('dark, and with the large letters of the phone', async () => {
  await word(); await line('Mera Lekh'); await line('Yeh paragraph page par utna hi bada rehna chahiye jitna woh kagaz par hoga, phone ke akshar kitne bhi bade hon.'); await rest(300);
  const size = () => p.evaluate(() => [...document.querySelectorAll('#doc > *')].map((e) => [Math.round(e.offsetHeight), getComputedStyle(e).fontSize])), bar = () => p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#tabs button')).fontSize)), was = await size(), small = await bar();
  await says('dark', true); assert.equal(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(18, 21, 27)'); assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#sheets > *')).backgroundColor), 'rgb(255, 255, 255)', 'paper is white');
  await says('dark', false); assert.equal(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(242, 244, 248)');
  await says('pause'); await rest(200); await close(); device.letters = 1.3; device.again = true; await start(); await rest(500);
  assert.deepEqual(await size(), was); assert.ok(Math.abs(await bar() / small - 1.3) < 0.01);
});
