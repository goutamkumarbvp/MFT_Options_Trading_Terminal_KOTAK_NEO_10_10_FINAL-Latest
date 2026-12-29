// Signing in with ChatGPT and asking with it, by the app's own Account.java, on this computer: against a stand-in for OpenAI, gpt.mjs. Needs a JDK.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Gpt } from './gpt.mjs';

const dir = mkdtempSync(join(tmpdir(), 'account-')), jar = join(dir, 'json.jar'), here = (path) => fileURLToPath(new URL(path, import.meta.url));
const JSON_ = 'https://maven-central.storage-download.googleapis.com/maven2/org/json/json/20240303/json-20240303.jar', SUM = '3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed';                  // Android has this itself
const quiet = { stdio: ['ignore', 'pipe', 'inherit'] };
before(() => {
  execFileSync('curl', ['-sSf', '--retry', '4', '--retry-all-errors', '-o', jar, JSON_], quiet);
  assert.equal(createHash('sha256').update(readFileSync(jar)).digest('hex'), SUM);
  execFileSync('javac', ['-J-Xshare:auto', '--release', '11', '-Xlint:-options', '-cp', jar, '-d', dir, here('../app/src/main/java/app/pagesetter/Account.java'), here('java/app/pagesetter/Try.java')], quiet);
});

const all = [];
after(() => { for (const x of all) x.end(); });

/** The app and OpenAI. browser: what happens with the address that is opened; the user signs in and allows it, unless it says otherwise. */
async function begin({ browser = (url) => fetch(url).then((a) => a.text()), kept, gpt } = {}) {
  gpt ??= await new Gpt().open();
  const file = kept ?? join(dir, all.length + '.json'), app = spawn('java', ['-cp', [dir, jar].join(process.platform === 'win32' ? ';' : ':'), 'app.pagesetter.Try', gpt.at, file], { stdio: ['pipe', 'pipe', 'ignore'] }), waits = new Map();
  const x = { gpt, file, state: undefined, so: [], pages: [], log: [], end() { app.kill(); gpt.close(); }, stop() { app.kill(); } };
  let n = 0;
  createInterface(app.stdout).on('line', (line) => {
    const [what, a, ...more] = JSON.parse(line);
    if (what === 'open') x.pages.push(browser(a)); else if (what === 'state') x.state = a; else if (what === 'log') x.log.push(a); else if (what === 'so') x.so.push(more[0]);
    else { const [ok, no] = waits.get(a); waits.delete(a); if (what === 'done') ok(more[0]); else no(Object.assign(new Error(more[0]), { code: more[1], status: more[2] })); }
  });
  x.call = (name, args = {}) => { const id = ++n, p = new Promise((ok, no) => { waits.set(id, [ok, no]); }); p.id = id; app.stdin.write(JSON.stringify([id, name, args]) + '\n'); return p; };
  x.ask = (text, more) => x.call('ask', { text, ...more });
  x.known = () => JSON.parse(readFileSync(file, 'utf8'));
  x.spoil = async (change) => { await Promise.all(x.pages); x.stop(); writeFileSync(file, JSON.stringify({ ...x.known(), ...change })); return begin({ gpt, kept: file }); };
  x.fine = () => assert.deepEqual(gpt.wrong, []);
  all.push(x);
  return x;
}
const says = (words, more = {}) => (e) => { assert.match(e.message, words); for (const [k, v] of Object.entries(more)) assert.equal(e[k], v); return true; };

test('signing in, asking, signing out', async () => {
  const x = await begin(), { gpt } = x;
  gpt.says = { Diwali: ['Dekhta hoon', 'web', '# Diwali\n', 'Deepon ka ', 'tyohaar.'] };
  await x.call('in');
  assert.match(await x.pages[0], /jud gaya.*href="pagesetter:\/\/back"/s);
  assert.deepEqual(await x.call('state'), { on: true, busy: false, barred: false, mail: 'asha@example.com', models: [['gpt-5.5', 'GPT-5.5'], ['gpt-5.5-mini', 'GPT-5.5 mini']] });
  assert.equal(await x.ask('Diwali par likho', { free: true }), '# Diwali\nDeepon ka tyohaar.');
  assert.ok(x.so.includes(''), 'what was said before the look on the web is gone');
  assert.deepEqual([gpt.got[0].model, gpt.got[0].web, gpt.got[0].free, gpt.got[0].whole], ['gpt-5.5', true, true, true]);
  gpt.says = { chhota: ['Haan'] };
  await x.ask('chhota', { model: 'gpt-5.5-mini' });
  assert.deepEqual([gpt.got[1].model, gpt.got[1].web, gpt.got[1].free], ['gpt-5.5-mini', false, false]);
  await x.ask('chhota photo', { model: 'gpt-5.5-mini', photos: ['data:image/png;base64,iVBORw0KGgo='] });
  assert.deepEqual([gpt.got[2].model, gpt.got[2].photos.length], ['gpt-5.5', 1], 'a model that sees');
  assert.equal(await x.call('out'), true);
  assert.equal(x.state.on, false); assert.equal(x.known().refresh, undefined); assert.equal(gpt.keys.size, 0);
  await assert.rejects(x.ask('chhota'), says(/sign in khatam/, { code: 'signed_out' }));
  await x.call('in');                                                           // as the app that OpenAI knows
  assert.equal(gpt.apps.size, 1); assert.equal(x.state.on, true);
  x.fine();
});

test('it is still signed in the next day, with a new key', async () => {
  const x = await begin(); await x.call('in'); x.gpt.says = { ek: ['Do'] };
  const y = await x.spoil({ until: Date.now() + 1000, asked: 1 }), old = y.known().refresh;
  assert.deepEqual(await Promise.all([y.ask('ek'), y.ask('ek'), y.ask('ek')]), ['Do', 'Do', 'Do']);
  assert.notEqual(y.known().refresh, old); assert.equal(x.gpt.used.size, 1, 'one new key for all three');
  y.gpt.keys.clear();                                                           // OpenAI does not take the key any more, though its time is not over
  assert.equal(await y.ask('ek'), 'Do');
  y.gpt.renew.clear(); y.gpt.keys.clear();                                      // the user has taken the right away at OpenAI
  await assert.rejects(y.ask('ek'), says(/Dobara 'Sign in/));
  assert.equal(y.state.on, false);
  y.fine();
});

test('signing in that does not work', async () => {
  const x = await begin(), { gpt } = x, no = (words) => assert.rejects(x.call('in'), says(words));
  gpt.now.down = 503; await no(/OpenAI abhi/); gpt.now.down = 0; assert.equal(x.pages.length, 0);
  gpt.now.deny = true; await no(/ijazat nahi di/); assert.match(await x.pages.at(-1), /nahi juda/); gpt.now.deny = false;
  gpt.now.plan = 'Free'; await no(/Plus ya Pro/); assert.equal(x.state.barred, true); gpt.now.plan = 'Plus';
  gpt.now.scope = false; await no(/Plan use karne/); gpt.now.scope = true;
  await x.call('in'); assert.equal(x.state.on, true); assert.equal(x.state.barred, false);
  x.fine();
});

test('the user stops it, and nobody else comes in by that door', async () => {
  let door;
  const x = await begin({ browser: async (url) => { door = new URL(url).searchParams; } }), p = x.call('in');
  while (!door) await new Promise((r) => setTimeout(r, 20));
  const to = door.get('redirect_uri');
  for (const bad of ['?code=x&state=wrong', '?code=x', '/more?state=' + door.get('state'), `?code=a&state=${door.get('state')}&state=b`]) assert.equal((await fetch(to + bad)).status, 404);
  await x.call('cancel');
  await assert.rejects(p, says(/Aapne rok diya/));
  await assert.rejects(fetch(to)); assert.equal(x.state.busy, false);
  const q = x.call('in').catch((e) => e.message);                               // and once more, and a browser that brings nonsense
  door = undefined; while (!door) await new Promise((r) => setTimeout(r, 20));
  await fetch(door.get('redirect_uri') + '?code=made-up&client_id=oaiapp_x&state=' + door.get('state'));
  assert.match(await q, /Plus ya Pro/);
});

test('answers that do not come', async () => {
  const x = await begin(), { gpt } = x; await x.call('in');
  gpt.says = { adha: ['Yeh adha', 'cut'], turant: ['cut'], gir: ['fail'], limit: { status: 429, code: 'usage_limit_reached' }, lamba: { status: 400, code: 'context_length_exceeded' }, theek: ['Theek'], dheere: ['Ek', 1500, 'Do', 1500, 'Teen'] };
  await assert.rejects(x.ask('adha'), says(/raasta band/, { code: 'cut' })); assert.equal(gpt.got.length, 1, 'not once more');
  await assert.rejects(x.ask('turant'), says(/raasta band/, { status: 0 })); assert.equal(gpt.got.length, 3, 'once more');
  await assert.rejects(x.ask('gir'), says(/OpenAI abhi/));
  await assert.rejects(x.ask('limit'), says(/limit abhi poori/)); await assert.rejects(x.ask('lamba', { free: true }), says(/Itna lamba/));
  gpt.now.web = false; gpt.got = [];
  assert.equal(await x.ask('theek', { free: true }), 'Theek'); assert.deepEqual(gpt.got.map((q) => q.web), [true, false]);
  await x.ask('theek', { free: true }); assert.equal(gpt.got.length, 3, 'it remembers that');
  gpt.now.models = [{ slug: 'gpt-6', display_name: 'GPT-6', visibility: 'list' }];                                       // the old one is gone
  assert.equal(await x.ask('theek', { model: 'gpt-5.5' }), 'Theek'); assert.equal(gpt.got.at(-1).model, 'gpt-6');
  x.so.length = 0;
  const p = x.ask('dheere');
  while (!x.so.includes('Ek')) await new Promise((r) => setTimeout(r, 20));
  const end = assert.rejects(p); await x.call('hush', { n: p.id }); await end; assert.deepEqual(x.so, ['Ek']); assert.equal(gpt.got.at(-1).whole, false);
  x.fine();
});
