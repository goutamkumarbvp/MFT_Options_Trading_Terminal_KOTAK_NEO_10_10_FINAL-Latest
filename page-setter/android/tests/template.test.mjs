// Templates of the user's own: made of a letter with its letterhead in the header or typed into the text, chosen, used, changed and taken away.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { open, uniform } from './browser.mjs';
import { letter, long, sample, school } from './fixture.mjs';

const coloured = [['Certificate', { align: 'center', size: 24, bold: true, color: 'C00000' }], ['Date: 5 March 2026', { align: 'right', color: '000080' }], [long, { align: 'both', color: '000080' }], [long, { align: 'both', color: '000080' }]];
const usual = [['Ref No: XY/7', 0, 0, 0], ['Date: 1 January 2027', 2, 0, 0], ['To,', 0, 0, 0], ['The District Officer,', 0, 0, 0], ['Patna', 0, 0, 0], ['Subject: Request for a new building', 1, 0, 0, true, true],
  ['Respected Sir,', 0, 0, 0], [long, 3, 0, 36], [long + ' Do.', 3, 0, 36], ['Yours faithfully,', 0, 297, 0], ['Sita Devi', 0, 297, 0, true], ['Principal', 0, 297, 0]].map(([text, align, left, first, bold = false, under = false]) => ({ text, align, left, first, bold, under }));
const gaps = [0, 13, 0, 0, 13, 13, 13, 13, 13, 25.5, 0];

let browser, p, wrong;
before(async () => {
  ({ browser, p, wrong } = await open({ more: { 'School.docx': await letter(), 'Office.docx': await letter({ head: 'text', photo: true }), 'Logo.docx': await letter({ head: 'first', photo: true }), 'Certificate.docx': await letter({ wide: true, lines: coloured }),
    'own.docx': await letter({ foot: '', head: '', lines: usual.map((u) => [u.text, { font: 'Arial', size: 10 }]) }) } }));
});
after(() => browser.close());
beforeEach(async () => { wrong.length = 0; await p.evaluate(() => { Object.assign(host.settings, { auto: true, proof: false }); host.templates.clear(); host.chosen = ''; return load(); }); });

const dump = () => p.evaluate(() => dump()), told = () => p.evaluate(() => host.told.at(-1)), edges = () => p.evaluate(() => edges()), key = (k) => p.keyboard.press(k), type = (t) => p.keyboard.type(t), line = async (t) => { await type(t); await key('Enter'); };
/** Makes a template of a file; with choose it is the one for new pages, and for the empty page that is open. */
const add = (name, choose = true) => p.evaluate(async ([name, choose]) => { const t = await template.Template.make(await bytesOf(name + '.docx'), name); host.templates.set(name, t); if (choose) { host.chosen = name; await paper.choose(name); } return t.found; }, [name, choose]);
const margins = () => p.evaluate(() => { const { top, bottom, left, right } = margins(); return [top, bottom, left, right]; }), own = [4, 2.5, 3, 2];
/** Each part of the letter looks as in the file, and has the spaces of the file above it, but no empty lines. */
function like(all, lines = usual) {
  const got = all.filter((q) => lines.some((l) => l.text === q.text));
  assert.deepEqual(got.map(({ text, align, left, first, bold, under }) => ({ text, align, left, first, bold, under })), lines); assert.ok(got.every((q) => q.font === 'Cambria' && q.size === 11), 'font');
  const space = got.map((q) => q.before + q.after); assert.ok(gaps.slice(0, lines.length - 1).every((g, i) => Math.abs(g - space[i]) < 0.6), JSON.stringify(space)); assert.ok(!all.slice(0, -1).some((q) => q.text === ''), 'no empty lines');
}

test('a letter becomes a template, with its letterhead, margins and footer', async () => {
  const found = await add('School'); assert.match(JSON.stringify(found), /letterhead.*Cambria 11|Cambria 11.*letterhead/);
  assert.deepEqual(await edges(), [{ head: true, text: 'ABC PUBLIC SCHOOL / Gandhi Nagar, Patna - 800001', photos: 0 }, { head: false, text: 'Phone: 0612-1234567', photos: 0 }]); assert.deepEqual(await margins(), own);
  assert.equal(await p.evaluate(() => ed.steps.length), 0); assert.match(await told(), /^Template 'School' lag gaya\. Likhna shuru karein\.$/);
});

test('a letter written by hand, pasted, and from an AI', async () => {
  await add('School'); for (const l of usual) await line(l.text);
  like(await dump());
  await p.evaluate(() => load()); await p.evaluate((l) => pasting({ text: 'x', html: l.map((t) => `<p style="font:9pt Verdana;color:red;margin-bottom:20pt">${t}</p><p></p>`).join('') }), usual.map((u) => u.text)); like(await dump()); assert.ok((await dump()).every((q) => q.color === 'auto'));
  await p.evaluate(() => load()); await line('/gpt avedan patra likho');
  await p.evaluate(() => paper.answer(host.sent[0], '**Date:** [Date]\n\nTo,\nThe Manager\nABC Company\n\n**Subject:** Leave for two days\n\nDear Sir,\n\nMain do din ki chhutti chahta hoon, kyunki mere ghar me shaadi hai aur mujhe wahan jaana zaroori hai.\n\nYours faithfully,\n\n[Your Name]'));
  const x = Object.fromEntries((await dump()).map((q) => [q.text, [q.align, q.left, q.first, q.bold, q.under]]));
  assert.deepEqual(['Date: [Date]', 'The Manager', 'Subject: Leave for two days', 'Dear Sir,', 'Yours faithfully,', '[Your Name]'].map((t) => x[t]), [[2, 0, 0, false, false], [0, 0, 0, false, false], [1, 0, 0, true, true], [0, 0, 0, false, false], [0, 297, 0, false, false], [0, 297, 0, true, false]]);
  assert.ok((await edges())[0].text.startsWith('ABC PUBLIC SCHOOL'));
  // back to the standard: nothing of the template stays, and one step brings it back
  await p.evaluate(() => paper.choose('')); assert.deepEqual(uniform(await dump()), []); assert.deepEqual(await edges(), [{ head: false, text: 'Page 1 of 1', photos: 0 }]); assert.deepEqual(await margins(), [2.54, 2.54, 2.54, 2.54]);
  assert.ok((await dump()).filter((q) => q.text).every((q) => !q.under && !q.first && (!q.bold || /^(title|h)/.test(q.role))));
  await key('Control+z'); assert.deepEqual(await margins(), own); assert.ok((await edges())[0].text.startsWith('ABC PUBLIC SCHOOL'));
});

test('a letter keeps its template when it is opened again, whatever is chosen for new ones', async () => {
  await add('School'); for (const l of usual) await line(l.text);
  const all = await p.evaluate(async () => { const bytes = await docxWrite.write(file, doc); host.chosen = ''; await load(bytes); return dump(); }); like(all); assert.equal(await p.evaluate(() => paper.form), 'School');
  await p.evaluate(() => ed.select(at(-1, -1))); await line('Copy to:'); await line('1. Head office'); const now = await dump(); assert.deepEqual(now.slice(0, 11).map(({ cursor, ...q }) => q), all.slice(0, 11).map(({ cursor, ...q }) => q)); assert.ok(now.slice(12, -1).every((q) => q.font === 'Cambria'));
  await p.evaluate(() => load()); assert.deepEqual(await margins(), [2.54, 2.54, 2.54, 2.54]);
  await p.evaluate(() => paper.choose('School')); assert.deepEqual(await margins(), own); assert.ok((await edges())[0].text.startsWith('ABC PUBLIC SCHOOL'));
});

test('a letterhead typed into the text goes into the header of the first page, with its logo', async () => {
  assert.match(JSON.stringify(await add('Office')), /letterhead/); assert.deepEqual((await edges())[0], { head: true, text: ' / ABC PUBLIC SCHOOL / Gandhi Nagar, Patna - 800001 / ', photos: 1 }); assert.deepEqual(await p.evaluate(() => texts()), ['']);
  for (const l of usual) await line(l.text); like(await dump()); await p.waitForFunction(() => [...document.querySelectorAll('.head img')].every((i) => i.naturalWidth > 0));
});

test('the first page and the next ones have headers of their own', async () => {
  await add('Logo'); assert.deepEqual((await edges())[0], { head: true, text: 'ABC PUBLIC SCHOOL / Gandhi Nagar, Patna - 800001', photos: 1 });
  await p.evaluate((t) => pasting({ text: Array(60).fill(t).join('\n') }), long); const e = (await edges()).filter((x) => x.head); assert.ok(e.length > 1); assert.ok(e.slice(1).every((x) => x.text === 'ABC PUBLIC SCHOOL (contd.)' && x.photos === 0), JSON.stringify(e));
});

test('a file with a header of its own keeps it, and the user is told', async () => {
  await add('School', false); await p.evaluate(async (bytes) => { const f = await docx.WordFile.open(new Uint8Array(bytes)); }, [...await letter({ head: '', foot: '' })]);
  const mine = await letter({ head: 'header', foot: '', lines: usual.map((u) => [u.text, { font: 'Arial', size: 10 }]) }); await p.evaluate((b) => load(new Uint8Array(b)), [...mine]);
  assert.equal(await p.evaluate(() => ed.steps.length), 0); await p.evaluate(() => paper.choose('School')); assert.match(await told(), /'Abhi set karo' dabayein/); assert.equal((await dump())[0].font, 'Arial');
  await p.evaluate(() => paper.whole(true)); like(await dump()); assert.match(await told(), /template 'School' se set ho gaya/); assert.equal((await edges()).filter((e) => e.head).length, 1);
});

test('a page on its side, in colour; then the standard, and the template is taken away while its page is empty', async () => {
  await add('Certificate'); assert.deepEqual(await p.evaluate(() => [margins().wide, margins().high]), [841.9, 595.3]); for (const t of ['Certificate', 'Date: 1 January 2027', long]) await line(t);
  assert.deepEqual((await dump()).slice(0, 3).map((q) => [q.font, q.size, q.bold, q.align, q.color]), [['Cambria', 24, true, 1, 'C00000'], ['Cambria', 11, false, 2, '000080'], ['Cambria', 11, false, 3, '000080']]);
  await p.evaluate(() => paper.choose('')); assert.deepEqual(await p.evaluate(() => [margins().wide, margins().high, margins().left]), [595.3, 841.9, 2.54]); assert.deepEqual(uniform(await dump()), []); assert.ok((await dump()).every((q) => q.color === 'auto'));
  await p.evaluate(() => load()); assert.equal(await p.evaluate(() => margins().wide), 841.9); await p.evaluate(() => { host.templates.delete('Certificate'); host.chosen = ''; return paper.choose(''); });
  assert.deepEqual(await p.evaluate(() => [margins().wide, ed.steps.length]), [595.3, 0]); assert.deepEqual(await edges(), [{ head: false, text: 'Page 1 of 1', photos: 0 }]);
});

test('a letter whose template is gone is not changed by itself', async () => {
  await add('School'); for (const l of usual) await line(l.text);
  const was = await p.evaluate(async () => { const bytes = await docxWrite.write(file, doc); host.templates.clear(); host.chosen = ''; await load(bytes); return dump(); });
  await p.evaluate(() => ed.select(at(-1, -1))); await line('Aage ki line, jo hatane ke baad likhi.'); assert.match(await told(), /Is letter ka template 'School' ab nahi hai/);
  const now = await dump(); assert.deepEqual(now.slice(0, 3).map(({ cursor, ...q }) => q), was.slice(0, 3).map(({ cursor, ...q }) => q)); assert.deepEqual(await margins(), own);
});

test('nothing went wrong in the page', () => assert.deepEqual(wrong, []));
