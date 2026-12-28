// The check of grammar and spelling: by itself while the user writes, on a thread of its own; and what the AI would write differently.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { open, uniform } from './browser.mjs';

let browser, p, wrong;
before(async () => { ({ browser, p, wrong } = await open()); });
after(() => browser.close());
beforeEach(async () => { wrong.length = 0; await p.evaluate(() => { Object.assign(host.settings, { auto: true, proof: true }); paper.checker.unskip(); return load(); }); });

const key = (k) => p.keyboard.press(k), type = (t) => p.keyboard.type(t), line = async (t) => { await type(t); await key('Enter'); }, texts = () => p.evaluate(() => texts()), told = () => p.evaluate(() => host.told.at(-1));
const list = () => p.evaluate(() => paper.checker.found.map(({ slip: s }) => [s.short(s.wrong), s.short(s.right), s.sure])), names = async () => (await list()).map((x) => x[0]), state = () => p.evaluate(() => paper.checker.state);
const until = (n) => p.waitForFunction((n) => paper.checker.found.length === n && !paper.checker.busy && paper.checker.why === '', n, { timeout: 8000, polling: 50 });
const correct = (which) => p.evaluate((w) => paper.correct(paper.checker.found.filter((f, i) => w === undefined || w.includes(i))), which);

test('mistakes are found while the user writes, and nothing changes by itself', async () => {
  await line('He go to school every day.'); await line('Please recieve the parcel, my freind .'); await until(3);
  assert.equal(await state(), '3 galtiyan mili.'); assert.deepEqual(await list(), [['He go', 'He goes', true], ['recieve', 'receive', true], ['freind .', 'friend.', true]]);
  assert.deepEqual((await texts()).slice(0, 2), ['He go to school every day.', 'Please recieve the parcel, my freind .']); assert.deepEqual(uniform(await p.evaluate(() => dump())), []);
  // a tap shows it; "this is right" takes it off the list, until it is brought back
  await p.evaluate(() => paper.point(paper.checker.found[1])); assert.equal(await p.evaluate(() => getSelection().toString()), 'recieve');
  await p.evaluate(() => paper.checker.skip(paper.checker.found[1])); assert.deepEqual(await names(), ['He go', 'freind .']); assert.deepEqual(await p.evaluate(() => [...paper.checker.skipped]), ['recieve']); await p.evaluate(() => paper.checker.unskip()); assert.equal((await names()).length, 3);
  // only the ticked ones, in one step
  const n = await p.evaluate(() => ed.steps.length); await correct([0, 2]); assert.deepEqual((await texts()).slice(0, 2), ['He goes to school every day.', 'Please recieve the parcel, my friend.']); assert.match(await told(), /^2 galtiyan theek ho gayi\. Wapas chahiye to Undo dabayein\.$/);
  assert.equal(await p.evaluate(() => ed.steps.length), n + 1); await until(1); await key('Control+z'); assert.equal((await texts())[0], 'He go to school every day.'); await until(3);
  await correct(); assert.equal((await texts())[1], 'Please receive the parcel, my friend.'); await until(0); assert.equal(await state(), 'Koi galti nahi mili.');
});

test('Hindi and Hinglish; Kruti Dev and a word that is not finished are no mistakes', async () => {
  await p.evaluate(() => put('<p>राम स्कूल जाता हैं।</p>', '<p>Main kal bazar jaunga aur sabji launga.</p>', `<p><span data-r="${file.r.of({ rFonts: '<w:rFonts w:ascii="Kruti Dev 010" w:hAnsi="Kruti Dev 010"/>' })}">recieve esjk uke jkgqy gS vkSj the and of to is</span></p>`, '<p><br></p>'));
  await p.evaluate(() => paper.check(true)); await until(1); assert.equal((await list())[0][1].includes('है'), true, JSON.stringify(await list()));
  await p.evaluate(() => ed.select(at(-1, 0))); await type('Please send the accomodat'); await p.waitForTimeout(1500); assert.equal((await names()).length, 1); await until(2); assert.deepEqual((await names())[1], 'accomodat');
});

test('no check while changes are tracked, in a protected document, or when it is switched off', async () => {
  await line('He go home.'); await until(1);
  await p.evaluate(() => { file.tracked = true; paper.check(); }); assert.match(await state(), /^Track Changes chalu hai/); assert.deepEqual(await names(), []);
  await p.evaluate(() => { file.tracked = false; host.settings.proof = false; paper.check(); }); assert.equal(await state(), 'Jaanch band hai.'); await p.evaluate(() => { host.settings.proof = true; paper.check(); }); await until(1);
  await p.evaluate(() => { file.locked = true; paper.check(); }); assert.match(await state(), /^Protected document/); await p.evaluate(() => { file.locked = false; paper.check(); }); await until(1);
});

test('the AI looks for mistakes too', async () => {
  const hindi = 'उसके घर में दो कमरे है और एक आँगन हैं।', lines = ['He goes to school every day.', 'Yesterday I go to the market because my mother needs some vegetable.', 'Yeh teesri line bilkul theek hai.', hindi];
  await p.evaluate((t) => pasting({ text: t }), lines.join('\n')); await p.evaluate(() => paper.review()); const q = await p.evaluate(() => host.sent[0].full);
  assert.ok(q.startsWith('Correct the spelling and grammar') && q.endsWith('\n[1] ' + lines[0] + '\n[2] ' + lines[1] + '\n[3] ' + lines[2] + '\n[4] ' + hindi), q);
  assert.equal(await p.evaluate(() => paper.answer(host.sent[0], '[1] OK\n[2] Yesterday I went to the market because my mother needed some vegetables.\n[3] OK\n[4] उसके घर में दो कमरे हैं और एक आँगन है।')), true);
  assert.match(await told(), /^ChatGPT ke 5 sujhaav galtiyon ki list me aa gaye\.$/); assert.deepEqual(await p.evaluate(() => paper.checker.found.map(({ slip: s }) => [s.old, s.now, s.why, s.sure])), [['go', 'went'], ['needs', 'needed'], ['vegetable', 'vegetables'], ['है', 'हैं'], ['हैं', 'है']].map((x) => [...x, 'AI ka sujhaav', true]));
  assert.deepEqual(await texts(), lines); await correct(); assert.deepEqual(await texts(), [lines[0], 'Yesterday I went to the market because my mother needed some vegetables.', lines[2], 'उसके घर में दो कमरे हैं और एक आँगन है।']);
  await p.evaluate(() => paper.review()); assert.equal(await told(), 'AI yeh sab jaanch chuka hai.'); assert.equal(await p.evaluate(() => host.sent.length), 1);
});

test('a long document is checked without stopping the page', async () => {
  const n = 1500; await p.evaluate((n) => put(...Array.from({ length: n }, (_, i) => `<p>Line ${i}: she have a book and he write a letter to the manager of the office every week.</p>`)), n);
  const worst = await p.evaluate(async () => { let last = performance.now(), worst = 0; const t = setInterval(() => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; }, 5); paper.check(true); while (paper.checker.busy || paper.checker.why) await new Promise((r) => setTimeout(r, 20)); clearInterval(t); return worst; });
  assert.ok((await names()).length >= n * 2); assert.ok(worst < 250, `the page stood still for ${worst} ms`);
});

test('nothing went wrong in the page', () => assert.deepEqual(wrong, []));
