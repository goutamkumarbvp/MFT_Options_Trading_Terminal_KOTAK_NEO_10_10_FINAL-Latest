// The app on a real Android, an emulator or a phone on the cable: node tests/device.mjs <new folder for what was seen>
// The finger is adb, other apps are the ones on that Android, and the AI is tests/ai. In the page itself nothing is done: it is only read.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zip, unzip } from '../web/zip.js';
import { letter, rich, sample } from './fixture.mjs';
import { Gpt } from './gpt.mjs';
import { workbook } from './workbook.mjs';

const OUT = process.argv[2], ONLY = process.argv[3] && new RegExp(process.argv[3]), APP = 'app.pagesetter', AI = 'app.testai', PORT = 9333;
const built = (path) => fileURLToPath(new URL('../' + path, import.meta.url));
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const quote = (s) => `'${s.replaceAll("'", "'\\''")}'`, sh = (s) => adb('shell', s).toString().trim(), rest = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, work, ms = 15000) => { for (const end = Date.now() + ms; ;) { const x = await work(); if (x) return x; if (Date.now() > end) throw new Error('waited in vain: ' + what); await rest(250); } };

// ---------- the page ----------
let line, last = 0, told = [];
const calls = new Map();
/** Joins the page of the app by the tools for developers, which a WebView has on the Android of an emulator. */
async function join_() {
  line?.close();
  const pid = await until('the app runs', () => { try { return sh(`pidof ${APP}`); } catch { return ''; } });
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
  const at = await until('its page', async () => { try { return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page' && t.url.includes('index.html')); } catch { return undefined; } });
  const now = line = new WebSocket(at.webSocketDebuggerUrl);
  await new Promise((ok, no) => { line.onopen = ok; line.onerror = () => no(new Error('no line to the page')); });
  line.onclose = () => { if (line !== now) return; line = undefined; for (const [, no] of calls.values()) no(new Error('the page is gone')); calls.clear(); };
  line.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) { const [ok, no] = calls.get(id); calls.delete(id); if (error) no(new Error(error.message)); else ok(result); }
    else if (method === 'Runtime.exceptionThrown') told.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    else if (method === 'Runtime.consoleAPICalled' && /error|warning/.test(params.type)) told.push(params.args.map((a) => a.value ?? a.description).join(' '));
  };
  await call('Runtime.enable');
  await page(() => {                                                            // what the keyboard tells the page, for the case that something goes wrong
    if (window.pressed) return;
    window.pressed = [];
    for (const name of ['keydown', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'paste']) document.addEventListener(name, (e) => { const s = getSelection(), n = s.focusNode, p = n && (n.nodeType === 1 ? n : n.parentNode).closest('#doc > *'); pressed.push([name, e.inputType, e.key, e.data, e.target.id, p ? `${[...p.parentNode.children].indexOf(p)}:${s.focusOffset}` : ''].filter(Boolean).join(' ')); }, true);
  });
}
const call = (method, params = {}) => new Promise((ok, no) => { if (!line) { no(new Error('the page is gone')); return; } calls.set(++last, [ok, no]); line.send(JSON.stringify({ id: last, method, params })); });
/** Reads something in the page. */
async function page(work, ...args) {
  const { result, exceptionDetails: wrong } = await call('Runtime.evaluate', { expression: `(${work})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
  if (wrong) throw new Error(wrong.exception?.description ?? wrong.text);
  return result.value;
}
const wait = (what, work, ...args) => until(what, () => page(work, ...args));

// ---------- the screen ----------
/** All that stands on the screen, of all windows: { text, says, pkg, kind, box }. */
function nodes() {
  for (let i = 0; ; i++) {
    try {
      sh('uiautomator dump --windows /sdcard/ui.xml || uiautomator dump /sdcard/ui.xml');
      return [...adb('exec-out', 'cat', '/sdcard/ui.xml').toString().matchAll(/<node [^>]*>/g)].map(([n]) => { const of = (name) => (new RegExp(` ${name}="([^"]*)"`).exec(n)?.[1] ?? '').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); return { text: of('text'), says: of('content-desc'), pkg: of('package'), kind: of('class'), id: of('resource-id'), on: of('enabled') !== 'false', box: (of('bounds').match(/-?\d+/g) ?? [0, 0, 0, 0]).map(Number) }; });
    } catch (e) { if (i > 5) throw e; }
  }
}
const middle = ([l, t, r, b]) => [Math.round((l + r) / 2), Math.round((t + b) / 2)], shown = ({ box: [l, t, r, b] }) => r > l && b > t;
/** What is on the screen with this text or description. */
const seen = (what, pkg = '') => nodes().find((n) => n.on && shown(n) && n.pkg.includes(pkg) && [n.text, n.says].some((t) => typeof what === 'string' ? t === what : t && what.test(t)));
const press = async (what, pkg, ms) => { const n = await until(`${what} on the screen`, () => seen(what, pkg), ms); sh(`input tap ${middle(n.box).join(' ')}`); await rest(400); return n; };

let origin = [0, 0];                                                            // where the page begins on the screen
const place = async () => { origin = (await until('the page on the screen', async () => { const all = nodes(), slow = all.find((n) => n.text === 'Wait' && n.id === 'android:id/aerr_wait'); if (slow) { note(all.find((n) => /responding/.test(n.text))?.text); sh(`input tap ${middle(slow.box).join(' ')}`); return; } return all.find((n) => n.pkg === APP && n.kind === 'android.webkit.WebView' && shown(n)); }, 40000)).box; };          // an emulator that has just started is slow: Android says so, in front of everything
/** Where something of the page is on the screen. what: a selector, or [selector, text in it]. */
async function where(what) {
  const [selector, text = ''] = [what].flat();
  const at = await wait(`${selector} ${text}`, async (selector, text) => {
    const e = [...document.querySelectorAll(selector)].find((x) => x.getClientRects().length && `${x.textContent} ${x.getAttribute('aria-label') || ''}`.includes(text));
    if (!e) return;
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); await new Promise((r) => setTimeout(r, 60));
    const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + Math.min(b.height / 2, 200), on = document.elementFromPoint(x, y);
    return on && (e.contains(on) || on.contains(e)) && [x * devicePixelRatio, y * devicePixelRatio];
  }, selector, text);
  return [Math.round(at[0] + origin[0]), Math.round(at[1] + origin[1])];
}
const tap = async (what) => { sh(`input tap ${(await where(what)).join(' ')}`); await rest(350); }, hold = async (what) => { const at = await where(what); sh(`input swipe ${at.join(' ')} ${at.join(' ')} 800`); await rest(500); };
const type = (t) => sh(`input text ${quote(t.replaceAll(' ', '%s'))}`), key = (k) => sh(`input keyevent ${k}`), ENTER = 66, BACK = 4, HOME = 3;
/** Writes with the keys of the keyboard on the screen. While it takes in new settings of its own it misses keys: then the page hears of no key, only that the keyboard begins anew, and the user presses again. */
async function touch(t) {
  const heard = () => page(() => window.pressed.filter((x) => /^(keydown|beforeinput)/.test(x)).length);
  const named = (all, what) => all.find((n) => [n.says, n.text].some((t) => what.test(t))), all = await until('the keys', () => { const all = nodes().filter((n) => /inputmethod|latin/.test(n.pkg) && shown(n)); return named(all, /^m$/i) && all; });
  for (const c of t) { const n = named(all, { ' ': /^space/i, '\n': /^(enter|next|done|go|return)/i }[c] ?? RegExp(`^${c}$`, 'i')); assert.ok(n, `a key for ${JSON.stringify(c)}`);
    for (let i = 0, was = await heard(), now = was; now === was; i++) { assert.ok(i < 3, `the keyboard takes ${JSON.stringify(c)}`); if (i) note('missed by the keyboard:', JSON.stringify(c)); sh(`input tap ${middle(n.box).join(' ')}`); for (const end = Date.now() + 4000; now === was && Date.now() < end; now = await heard()) await rest(20); }
  }
  return all;
}
const text = () => page(() => [...document.querySelectorAll('#doc > *')].map((e) => e.innerText.replace(/\u200B/g, '').trim())), news = () => page(() => document.getElementById('news').hidden ? '' : document.getElementById('news').textContent);
const item = async (t) => { await tap(['dialog[open] .row > button', t]); };
const front = () => /pagesetter/.test(sh('dumpsys window | grep mCurrentFocus'));
/** Back from another app, which does not listen as long as it is still opening. It may be seen for a moment more, and take the next tap; so may what Android shows of a copied text for some seconds, above the bar at the bottom. */
const back = async () => { for (let i = 0; !front(); i++) { if (i === 3) throw new Error('the app did not come in front again'); key(BACK); for (let n = 0; n < 16 && !front(); n++) await rest(500); } await rest(900); }, clear = async () => { await until('nothing lies over the app', () => !/ClipboardOverlay/.test(sh('dumpsys window windows | grep "Window #"')), 20000); await rest(300); };
/** Takes the files away that are attached for the AI. */
const none = async () => { await clear(); await tap(['#tabs button', 'AI']); while (await page(() => document.querySelector('dialog[open] .files .chip .tool'))) await tap('dialog[open] .files .chip .tool'); key(BACK); await rest(400); };
/** The app of the AI has come. Android asks once whether the app may tell the user something. */
const arrived = async () => { await until('the AI is there', async () => { if (seen(/^Allow$/)) { shot('may-tell'); await press(/^Allow$/); } return seen('Test AI', AI); }, 25000); await rest(500); };

// ---------- what is noted ----------
let shots = 0, done = false;
const shot = (name) => { writeFileSync(join(OUT, `${String(++shots).padStart(2, '0')}-${name}.png`), adb('exec-out', 'screencap', '-p')); };
const note = (...all) => console.log('   ', ...all);
/** What Android and all apps have written since then. First into a file: who reads too slowly is cut off. */
const said = (since) => { sh(`logcat -d -b main,system,crash,events -v time -T ${quote(since)} > /data/local/tmp/said.txt 2>&1 || true`); return adb('exec-out', 'cat', '/data/local/tmp/said.txt').toString(); };
const steps = [], step = (name, work) => steps.push([name, work]);

const open = async () => { sh(`am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ${APP}/.MainActivity`); await join_(); await wait('the app is ready', () => document.body?.classList.contains('ready')); await place(); };
/** The first screen, whatever was open. */
async function home() {
  if (!front()) await open();
  for (let i = 0; i < 6 && !await page(() => !document.getElementById('home').hidden && !document.querySelector('dialog[open]')); i++) { if (await page(() => [...document.querySelectorAll('dialog[open] .button')].some((b) => b.textContent.includes('Abhi nahi')))) await tap(['dialog[open] .button', 'Abhi nahi']); else key(BACK); await rest(700); }
}
const fresh = async (kind = 'blue') => { await home(); await tap('.door.' + kind); await wait('a new one is open', (blue) => blue ? document.querySelector('#doc').children.length && !document.getElementById('word').hidden : !document.getElementById('grid').hidden && document.querySelector('.pane'), kind === 'blue'); await rest(500); };
/** Lays an answer ready in the other app. */
const answer = (text, html = '') => sh(`am broadcast -n ${AI}/.MainActivity\\$Answer --es text ${quote(Buffer.from(text).toString('base64'))} --es html ${quote(Buffer.from(html).toString('base64'))}`);
const asked = () => JSON.parse(sh(`su 0 cat /data/data/${AI}/files/asked.json`));
/** Shares a text from the other app: it becomes a page. */
const given = async (t) => { answer(t); await home(); sh(`am start -n ${AI}/.MainActivity`); await press('Share', AI); await join_(); await wait('a page with it', (t) => document.getElementById('doc').textContent.includes(t), t.split('\n')[0]); await place(); await rest(900); };
/** The files that the app keeps. */
const own = (name) => adb('exec-out', `su 0 cat ${quote(`/data/data/${APP}/files/my/${name}`)}`), kept = () => { const [d] = JSON.parse(own('docs.json').toString()); return { d, files: unzip(new Uint8Array(own(`docs/${d.id}.${d.kind}`))) }; };
const words = async (files) => (await files.get('word/document.xml').text()).replace(/<\/w:p>/g, '\n').replace(/<[^>]*>/g, '');
/** A file chosen in the Files app of Android. */
async function choose(name) {
  await until('the Files app', () => nodes().some((n) => /documentsui/.test(n.pkg)));
  if (!seen(name, 'documentsui')) { await press(/^Show roots$/, 'documentsui'); await press(/^Downloads$/, 'documentsui'); }
  await press(name, 'documentsui'); await rest(1200);
}

// ---------- what the user does ----------
step('start', async () => {
  const t = await until('Android starts it', () => { try { return sh(`am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ${APP}/.MainActivity`); } catch (e) { note(e.message.split('\n')[1]); return ''; } }, 90000); note(/TotalTime: \d+/.exec(t)?.[0]);           // an emulator may go down once when it has just come up
  await join_();
  if (await wait('the app is ready', () => document.body && (!document.getElementById('old').hidden ? 'old' : document.body.classList.contains('ready') && 'new')) === 'old') { await rest(500); shot('too-old'); note(await page(() => navigator.userAgent)); await tap('#old .button'); await rest(1500); shot('too-old-tapped'); done = true; return; }
  await rest(500); await place(); shot('start'); note('fonts:', fonts());
  note(await page(() => navigator.userAgent), 'letters', await page(() => `${innerWidth}x${innerHeight} @${devicePixelRatio}`), 'ready after', await page(() => Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd)), 'ms');
  assert.equal(await page(() => document.getElementById('old').hidden), true);
});

step('writing with the keys of the keyboard on the screen', async () => {
  await fresh(); await tap('#doc'); await rest(1500); shot('keyboard');
  const all = await touch('mera lekh\n'); note(sh('settings get secure default_input_method'), all.length, 'keys', [...new Set(all.map((n) => n.says || n.text))].join(' ').slice(0, 400)); await rest(600); note('for the keyboard', /mCursorSelStart=\S+ mCursorSelEnd=\S+ mCursorCandStart=\S+ mCursorCandEnd=\S+/.exec(sh('dumpsys input_method'))?.[0]); shot('keyboard-heading'); note(JSON.stringify(await text()), JSON.stringify(await page(() => window.pressed.slice(-16)))); assert.deepEqual((await text()).slice(0, 1).map((t) => t.toLowerCase()), ['mera lekh']);
  await touch('yeh pehla paragraph hai '); await rest(800); note(JSON.stringify(await text())); assert.match((await text())[1].toLowerCase(), /^yeh pehla paragraph hai/);
  key(67); key(67); key(67); await rest(300); assert.match((await text())[1].toLowerCase(), /^yeh pehla paragraph h/); shot('keyboard-text');
  const room = await page(() => { const s = getSelection().getRangeAt(0).getBoundingClientRect(); return [s.bottom, innerHeight]; }); note('cursor', room); key(BACK); await rest(900); assert.ok(await page(() => innerHeight) > room[1] + 100, 'the keyboard has gone, and gave its room back');
});

step('a question to the AI app, and its answer back in the page', async () => {
  await home(); await tap('#settings'); await tap(['dialog[open] .choice button', 'Apna']); shot('settings'); await tap(['dialog[open] .own .button', 'Phone ka app chuno']); await rest(800); shot('apps'); await item('Test AI'); await rest(500); key(BACK); await rest(500);
  answer('# Diwali\n\nDiwali **roshni ka** tyohar hai. Yeh Kartik maas me aata hai.\n\n- Ghar ki safai\n- Mithai aur diye\n\n| Din | Naam |\n|---|---|\n| 1 | Dhanteras |\n| 3 | Diwali |', '<h1>Diwali</h1><p>Diwali <strong>roshni ka</strong> tyohar hai. Yeh Kartik maas me aata hai.</p><ul><li>Ghar ki safai</li><li>Mithai aur diye</li></ul><table><thead><tr><th>Din</th><th>Naam</th></tr></thead><tbody><tr><td>1</td><td>Dhanteras</td></tr><tr><td>3</td><td>Diwali</td></tr></tbody></table>');
  await fresh(); await tap('#doc'); type('/testai Diwali par nibandh likho'); key(ENTER); await arrived(); shot('ai-asked'); note(JSON.stringify(asked())); assert.match(asked().text, /^Diwali par nibandh likho\n/);
  sh('cmd statusbar expand-notifications'); await rest(1500); shot('note'); assert.ok(seen(/Test AI se jawab/), 'the note is there'); sh('cmd statusbar collapse'); await rest(800);
  await press('Copy', AI); await back(); await wait('the answer', () => /Dhanteras/.test(document.getElementById('doc').textContent)); await rest(1200); shot('answer');
  note(JSON.stringify(await text()), await news()); assert.equal(await page(() => document.getElementById('waiting').hidden), true); assert.equal(await page(() => document.querySelectorAll('#doc table tr').length), 3); assert.doesNotMatch(sh('dumpsys notification --noredact | grep -A3 app.pagesetter | head -40'), /se jawab/);
});

step('the answer comes by the Share button, and text without a question becomes a page', async () => {
  await given('Kal office band rahega.\nSabhi karmchari dhyan dein.'); shot('shared');
});

step('mistakes: the list, and putting them right', async () => {
  await given('Kal office me meeting hai.\nI will recieve teh letter. He go to school.'); await wait('they are counted', () => /^\d galtiyan$/.test(document.querySelector('#tabs button:nth-child(3)').textContent)); await tap('#tabs button:nth-child(3)'); await wait('the list', () => document.querySelector('.slip')); await rest(500); shot('mistakes');
  await tap('#side .button.main'); await wait('they are right', () => /I will receive the letter\. He goes to school/.test(document.getElementById('doc').textContent)); await rest(500); shot('put-right');
});

step('a template: a page like the letter of the school', async () => {
  await home(); await tap(['.pick', 'Letter ka format']); await item('Word file se template jodo'); await rest(1500); await choose('Purana Letter.docx'); await wait('it is there', () => /jud gaya/.test(document.getElementById('news').textContent)); await rest(300); shot('template'); note(await news());
  await given('Ref No: ABC/15\nDate: 28 December 2026\nTo,\nThe Collector,\nPatna\nSubject: Meeting ki soochna\nDear Sir,\nNivedan hai ki kal subah 11 baje school me meeting rakhi gayi hai. Kripya samay par padharein.\nYours faithfully,\nRam Kumar\nPrincipal'); await rest(1500); shot('template-page');
  assert.match(await page(() => document.querySelector('.head').textContent), /ABC PUBLIC SCHOOL/); assert.equal(await page(() => getComputedStyle([...document.querySelectorAll('#doc p')].find((e) => /^Date/.test(e.textContent))).textAlign), 'right');
  await tap(['#tabs button', 'Page']); await rest(500); shot('page'); await item('Default (standard page)'); await rest(500);
});

step('the way back over the long press: Paste of Android', async () => {
  answer('Ek notice\nKal chhutti hai.', '<h2>Ek notice</h2><p>Kal <b>chhutti</b> hai.</p>'); sh(`am start -n ${AI}/.MainActivity`); await press('Copy', AI); await fresh(); await tap('#doc'); await rest(800); await hold('#doc'); shot('long-press');
  // the menu is Android's own. It may leave out Paste when the copy was made while this app was behind: then the user presses again
  for (let i = 1; i < 3; i++) { if (await until('Paste', () => seen(/^Paste$/), 6000).catch(() => 0)) break; note(`no Paste in the menu of Android at long press ${i}`); await tap('#doc'); await rest(800); await hold('#doc'); shot('long-press-again'); }
  await press(/^Paste$/); await wait('it is there', () => /chhutti/.test(document.getElementById('doc').textContent)); await rest(800); shot('pasted');
  assert.equal(await page(() => [...document.querySelectorAll('#doc *')].some((e) => e.textContent === 'chhutti' && +getComputedStyle(e).fontWeight >= 700)), true);
});

step('a Word file of the phone: opened, set, and saved into itself', async () => {
  await home(); await tap(['.door', 'File kholo']); await rest(1500); shot('files'); await choose('Purana Letter.docx'); await wait('it is open', () => /The Manager/.test(document.getElementById('doc').textContent)); await rest(800); shot('letter'); assert.equal(await page(() => document.querySelector('#name small').textContent), 'Save hai');
  await tap(['#tabs button', 'Set karo']); await rest(2500); shot('letter-set'); note(await news()); const was = adb('exec-out', 'cat', '/sdcard/Download/Purana Letter.docx');
  await tap('#more'); await rest(300); shot('more'); await item('Asli file me save karo'); await wait('saved', () => /save ho gayi/.test(document.getElementById('news').textContent)); const now = adb('exec-out', "cat '/sdcard/Download/Purana Letter.docx'"); assert.notDeepEqual(now, was); assert.match(await words(unzip(new Uint8Array(now))), /The Manager/);
});

step('saved as a new file', async () => {
  await fresh(); await tap('#doc'); type('Naya letter emulator par'); key(ENTER); type('Doosri line.'); await rest(2200); await tap('#more'); await item('Phone ya Drive me save karo'); await until('the Files app', () => seen(/^save$/i, 'documentsui')); shot('save-as'); await press(/^save$/i, 'documentsui'); await wait('saved', () => /save ho gayi/.test(document.getElementById('news').textContent)); shot('saved');
  const list = sh('ls /sdcard/Download /sdcard/Documents 2>/dev/null'); note(list.replaceAll('\n', ' ')); const file = sh("find /sdcard/Download /sdcard/Documents -name 'Naya letter*'"); assert.match(await words(unzip(new Uint8Array(adb('exec-out', `cat ${quote(file.split('\n')[0])}`)))), /Naya letter emulator par\nDoosri line\./);
});

step('to other apps, and to the printer', async () => {
  await tap('#more'); await item('Bhejo'); await rest(2500); shot('share'); key(BACK); await rest(800); if (!front()) await back();
  await tap('#more'); await item('Word me kholo'); await rest(1500); shot('in-word'); note(await news()); if (!front()) await back();
  await home(); await tap(['#docs .row > button', 'Purana Letter']); await rest(800); await tap('#more'); await item('Print ya PDF'); await rest(6000); shot('print');
  if (seen(/^Select a printer$/)) { await press(/^Select a printer$/); await press(/^Save as PDF$/); await rest(3000); shot('print-pdf'); }
  const b = await until('the button for the PDF', () => nodes().find((n) => /printspooler/.test(n.pkg) && /pdf/i.test(n.says) && /Button/.test(n.kind)), 20000); sh(`input tap ${middle(b.box).join(' ')}`); await until('where to', () => seen(/^save$/i, 'documentsui'), 20000); await press(/^save$/i, 'documentsui'); await rest(4000);
  const file = sh("find /sdcard/Download /sdcard/Documents -name '*.pdf' -newer /sdcard/Download/scan.pdf").split('\n')[0]; note(file); writeFileSync(join(OUT, 'print.pdf'), adb('exec-out', `cat ${quote(file)}`)); assert.equal(readFileSync(join(OUT, 'print.pdf')).subarray(0, 4).toString(), '%PDF'); note('pages on the screen', await page(() => document.querySelectorAll('#sheets > *').length));
});

step('on its side, and dark', async () => {
  sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1'); await rest(2500); await place(); shot('lying'); note(await page(() => `${innerWidth}x${innerHeight}`)); sh('settings put system user_rotation 0'); await rest(2000); await place();
  sh('cmd uimode night yes'); await wait('dark', () => document.documentElement.classList.contains('dark')); await rest(800); shot('dark'); await home(); shot('dark-home'); sh('cmd uimode night no'); await wait('light', () => !document.documentElement.classList.contains('dark')); shot('home');
});

/** Android closes the app, which is behind another one. */
const closed = () => until('it is closed', () => { sh(`am kill ${APP}`); try { return !sh(`pidof ${APP}`); } catch { return true; } }, 40000);
/** The app comes up again by itself. */
const again = async () => { await until('the app is in front again', front); await join_(); await wait('ready', () => document.body?.classList.contains('ready')); await rest(1500); await place(); };
step('the phone closes the app in the background', async () => {
  await fresh(); await tap('#doc'); type('Yeh line bachni chahiye'); await rest(300); key(HOME); await rest(1500); await closed(); sh(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1`); await again(); shot('again'); note(JSON.stringify(await text())); assert.deepEqual((await text()).filter(Boolean), ['Yeh line bachni chahiye']);
});

step('files for the AI: a PDF and a photo go with the question', async () => {
  await fresh(); await tap(['#tabs button', 'AI']); await tap(['dialog[open] .button', 'File jodo']); await rest(1500); await choose('scan.pdf'); await wait('it is there', () => /scan\.pdf/.test(document.querySelector('dialog[open] .files')?.textContent)); await tap(['dialog[open] .button', 'File jodo']); await rest(1500); await choose('bill.png'); await wait('both', () => /bill\.png/.test(document.querySelector('dialog[open] .files')?.textContent)); shot('files-for-ai');
  await tap('dialog[open] textarea'); type('is bill ka total kitna hai'); answer('Total 1,250 rupaye hai.'); key(BACK); await rest(600); await tap(['dialog[open] .button.main', 'Poochho']); await arrived(); shot('ai-files'); const a = asked(); note(JSON.stringify(a)); assert.deepEqual(a.files.map((f) => f.name), ['scan.pdf', 'bill.png']); assert.ok(a.files.every((f) => f.size > 60)); await press('Copy', AI); await back(); await wait('the answer', () => /1,250/.test(document.getElementById('doc').textContent));
  await none(); await tap(['#tabs button', 'AI']); assert.equal(await page(() => document.querySelectorAll('dialog[open] .files .chip').length), 0); key(BACK); await rest(400);
});

step('the camera', async () => {
  await fresh(); await tap(['#tabs button', 'AI']); await tap(['dialog[open] .button', 'Photo kheencho']); await rest(4000); shot('camera'); note(nodes().map((n) => n.says || n.text).filter(Boolean).join(' | ').slice(0, 500));
  for (let i = 0; i < 4 && seen(/^(NEXT|While using the app|Only this time|Allow|OK|Got it|DONE)$/i); i++) { await press(/^(NEXT|While using the app|Only this time|Allow|OK|Got it|DONE)$/i); await rest(1200); }
  await press(/^(Shutter|Take photo|Shutter button)$/i); await rest(4000); shot('camera-done'); await press(/^(Done|OK|Accept)$/i); await wait('the photo is there', () => /Photo .*jpg/.test(document.querySelector('dialog[open] .files')?.textContent)); shot('camera-photo'); await tap('dialog[open] .files .chip .tool'); key(BACK);
});

step('the phone closes the app behind the files, the camera and the place to save, and nothing is lost', async () => {
  const files = () => page(() => [...document.querySelectorAll('dialog[open] .files .chip')].map((e) => e.textContent));
  await fresh(); await tap('#doc'); type('Bill ka page'); await rest(600); if (await page(() => document.body.classList.contains('keys'))) { key(BACK); await rest(900); } await tap(['#tabs button', 'AI']); await tap(['dialog[open] .button', 'File jodo']); await rest(2000); await closed(); await choose('bill.png'); await again(); shot('closed-files'); assert.deepEqual([await files(), (await text()).filter(Boolean)], [['bill.png'], ['Bill ka page']]);
  await tap(['dialog[open] .button', 'Photo kheencho']); await rest(4000); const view = sh("ps -A -o PID,NAME | grep 'webview.*sandboxed'"); note(view); sh(`su 0 kill -9 ${parseInt(view)}`);           // only the pages of the app, which Android takes first when memory is short
  await press(/^(Shutter|Take photo|Shutter button)$/i); await rest(4000); await press(/^(Done|OK|Accept)$/i); await again(); shot('closed-camera'); note(await files()); assert.match((await files())[1], /^Photo .*jpg/); assert.deepEqual((await text()).filter(Boolean), ['Bill ka page']);
  key(BACK); await rest(400); await tap('#more'); await item('Phone ya Drive me save karo'); await until('the Files app', () => seen(/^save$/i, 'documentsui')); await closed(); await press(/^save$/i, 'documentsui'); await again(); shot('closed-save'); note(await news()); assert.equal(await page(() => document.querySelector('#name small').textContent), 'Save hai');
  assert.match(await words(unzip(new Uint8Array(adb('exec-out', `cat ${quote(sh("find /sdcard/Download /sdcard/Documents -name 'Bill ka page*'").split('\n')[0])}`)))), /Bill ka page/); await none();
});

step('an AI in the browser', async () => {
  const got = [], server = createServer((q, r) => { got.push(q.url); r.setHeader('content-type', 'text/html'); r.end('<h1>Test page</h1>'); }).listen(8123);
  try {
    await home(); await tap('#settings'); await tap(['dialog[open] .choice button', 'Test AI']); const link = 'http://10.0.2.2:8123/?q={sawal}'; await tap('dialog[open] .own label:nth-of-type(2) input'); key(123); for (let i = 0; i < 24; i++) key(67); type(link); note(await page(() => document.querySelectorAll('dialog[open] .own input')[1].value)); key(BACK); await rest(300); key(BACK); await rest(500);
    await fresh(); await none(); await tap('#doc'); type('/testai Bihar ki rajdhani'); key(ENTER); await until('the browser came', () => got.some((u) => u.startsWith('/?q=')), 30000); await rest(1500); shot('browser'); note(got.join(' ')); assert.match(decodeURIComponent(got.find((u) => u.startsWith('/?q='))), /^\/\?q=Bihar ki rajdhani\n/); await back(); shot('waiting'); assert.equal(await page(() => document.getElementById('waiting').hidden), false); await tap(['#waiting .tool', 'Intezaar band karo']);
  } finally { server.close(); }
});

step('an Excel sheet: writing, a formula, a question, and a table from the Drive', async () => {
  await fresh('green'); shot('sheet'); const cell = async (r, c) => { const at = await wait(`row ${r}`, (r, c) => { const g = document.querySelector('#table').getBoundingClientRect(); return [g.x, g.y]; }, r, c); return at; }; await cell(1, 1);
  await tap('#typed'); await rest(900); for (const row of [['HRMS ID', 'Name', 'Basic'], ['IW1001', '', ''], ['IW1002', '', '']]) { for (const x of row) { if (x) type(x); key(61); } key(ENTER); } await rest(500); shot('sheet-writing'); note(await page(() => [...document.querySelectorAll('.pane .c')].map((e) => e.textContent).join('|')));
  key(BACK); await rest(600); await home(); await tap('#settings'); await tap(['dialog[open] .choice button', 'Test AI']); await tap(['dialog[open] .own .button', 'Phone ka app chuno']); await rest(500); await item('Test AI'); key(BACK); await rest(400); await tap(['#docs .row > button', '']); await rest(800);
  answer('| HRMS ID | Name | Basic |\n|---|---|---|\n| IW1001 | Ravi Kumar | 35,400 |\n| IW1002 | Sita Devi | 44,900 |'); await tap(['#jobs button', 'Table']); await arrived(); shot('ai-table'); note(asked().text.slice(0, 700)); await press('Copy', AI); await back(); await wait('it is filled', () => /Sita Devi/.test(document.getElementById('table').textContent));
  note('frames after', await page(() => new Promise((r) => { const t = performance.now(), all = [], f = () => { all.push(Math.round(performance.now() - t)); if (all.length < 6) requestAnimationFrame(f); else r(all.join(' ')); }; requestAnimationFrame(f); setTimeout(() => r('only ' + all.join(' ')), 5000); })), 'ms'); shot('sheet-filled-1'); await rest(900); shot('sheet-filled'); await clear(); shot('sheet-filled-3'); note(await news());
  await rest(2500); const { d, files } = kept(); assert.equal(d.kind, 'xlsx'); const sheet = await files.get('xl/worksheets/sheet1.xml').text(); assert.match(sheet, /<v>35400<\/v>/); assert.match(sheet, /<v>44900<\/v>/);
  answer('**Nayi Dilli**'); await tap('#spot'); await rest(700); type('a6'); key(ENTER); await rest(500); await tap('#typed'); await rest(700); type('ai: bharat ki rajdhani kya hai'); key(ENTER); await arrived(); await press('Copy', AI); await back(); await wait('the answer is in the sheet', () => /Nayi Dilli/.test(document.getElementById('table').textContent)); await clear(); shot('sheet-answer'); await tap(['#jobs button', 'Format']); await rest(300); shot('sheet-format');
  await home(); await tap('#help'); await rest(400); shot('help'); key(BACK); await rest(400);
});

step('the sheet, with the keys of the keyboard on the screen', async () => {
  await fresh('green'); await tap('#typed'); await rest(900); await touch('ram\n'); await touch('sita\n'); await touch('gita'); await rest(400); shot('sheet-keyboard'); const cells = await page(() => [...document.querySelectorAll('.pane .c')].map((e) => e.textContent.trim().toLowerCase())); note(cells.join('|'), await page(() => document.getElementById('spot').textContent)); assert.deepEqual(cells.filter(Boolean), ['ram', 'sita', 'gita']); assert.equal(await page(() => document.getElementById('spot').textContent), 'A3');
});

step('a large file, and how fast it is', async () => {
  await home(); await tap(['.door', 'File kholo']); await rest(1500); const begin = Date.now(); await choose('Bada.docx'); await wait('it is open', () => /Paragraph 1500/.test(document.getElementById('doc').textContent)); note('open after', Date.now() - begin, 'ms with the choice'); await rest(1500); shot('large'); await tap('#doc > p:nth-child(3)'); await rest(1500);
  const times = await page(async () => { const all = []; for (let i = 0; i < 20; i++) { const t = performance.now(); document.execCommand('insertText', false, 'x'); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); all.push(Math.round(performance.now() - t)); } return all; }); note('a letter takes', times.join(' '), 'ms', await page(() => document.querySelectorAll('#sheets > *').length), 'pages'); note(/TOTAL PSS:\s+\d+/.exec(sh(`dumpsys meminfo ${APP}`))?.[0]);
});

/** What holds the app to the fonts of Google Play services. */
const fonts = () => sh("dumpsys activity providers | grep -A 14 'FontsProvider}' | grep pagesetter || true").replace(/\s+/g, ' ');
step('Google Play services begin again, and the app stays', async () => {
  await home(); const own = () => sh(`pidof ${APP} || true`), was = own(), play = sh('pidof com.google.android.gms.persistent || true'); note('the app is', was, 'and Play services', play, 'fonts:', fonts());
  if (play) sh(`su 0 kill -9 ${play}`); await rest(5000); assert.equal(own(), was); assert.equal(await page(() => document.getElementById('home').hidden), false);
});

step('signed in with ChatGPT: answers without Copy', async () => {
  const gpt = await new Gpt().open(8124, 'http://10.0.2.2:8124'); gpt.page = true;
  try {
    // the same app, but for the address of OpenAI: the test page above stands there
    await home(); adb('install', '-r', '-g', built('app/build/outputs/apk/trial/app-trial.apk')); await open(); await home(); await tap('#settings'); await tap(['dialog[open] .choice button', 'ChatGPT']); await rest(300); shot('sign-in-offer'); await tap(['dialog[open] .button', 'Sign in with ChatGPT']);
    await press(/^Allow Page Setter$/, '', 40000); await until('back in the app', front, 20000); await rest(900); if (!line) await join_(); await wait('signed in', () => /Sign in hai: asha@example\.com/.test(document.querySelector('dialog[open]')?.textContent)); shot('signed-in'); key(BACK); await rest(500);
    gpt.says = { 'do line likho': ['Holi rangon ka ', 1500, 'tyohar hai.\n\nYeh Phalgun me aata hai.'], 'What I want: rangon ko': ['[1] Holi **khushi** ka tyohar hai.'], 'kya likha': ['Isme ek page hai.'], 'naam jodo': ['COLUMN | Double | =C2*2 | do guna'] };
    await fresh(); await none(); await tap('#doc'); type('/gpt Holi par do line likho'); key(ENTER); await wait('it is being written', () => /likh raha hai|soch raha hai/.test(document.getElementById('waiting').textContent)); shot('direct-writing'); await wait('the answer', () => /Phalgun me aata hai/.test(document.getElementById('doc').textContent)); await rest(500); shot('direct-answer'); note(JSON.stringify(await text())); assert.ok(front());
    if (await page(() => document.body.classList.contains('keys'))) { key(BACK); await rest(900); } await tap(['#tabs button', 'AI']); await rest(500); shot('ai-box'); await tap(['dialog[open] .choice button', 'Page badlo']); await tap('dialog[open] textarea'); type('rangon ko khushi karo'); key(BACK); await rest(600); await tap(['dialog[open] .button.main', 'Poochho']); await wait('the page has changed', () => /Holi khushi ka tyohar/.test(document.getElementById('doc').textContent)); await rest(400); shot('page-changed'); note(await news());
    await tap(['#tabs button', 'AI']); await tap(['dialog[open] .button', 'File jodo']); await rest(1500); await choose('scan.pdf'); await wait('it is there', () => /scan\.pdf/.test(document.querySelector('dialog[open] .files')?.textContent)); await tap(['dialog[open] .choice button', 'Baat karo']); await tap('dialog[open] textarea'); type('isme kya likha hai'); key(BACK); await rest(600); await tap(['dialog[open] .button.main', 'Poochho']); await wait('the answer in the box', () => /Isme ek page hai/.test(document.querySelector('dialog[open] .turns')?.textContent)); await rest(400); shot('talk');
    const q = gpt.got.at(-1); assert.equal(q.photos.length, 1, 'the page of the PDF'); assert.match(q.text, /Its page is picture 1/); key(BACK); await rest(500); await none();
    await home(); await tap(['.door', 'File kholo']); await rest(1500); await choose('Staff.xlsx'); await wait('the sheet', () => /IW1001/.test(document.getElementById('table').textContent)); await tap('#ask'); await tap(['dialog[open] .choice button', 'Sheet par kaam']); await tap('dialog[open] textarea'); type('naam jodo'); key(BACK); await rest(600); await tap(['dialog[open] .button.main', 'Poochho']); await wait('the new column', () => /70,?800/.test(document.getElementById('table').textContent)); await rest(400); shot('sheet-column');
    await home(); await tap('#settings'); await tap(['dialog[open] .button', 'Sign out']); await tap(['dialog[open] .button', 'Haan, sign out']); await wait('signed out', () => /Sign in with ChatGPT/.test(document.querySelector('dialog[open]')?.textContent)); key(BACK); assert.ok(gpt.calls.some((c) => /revoke/.test(c))); assert.deepEqual(gpt.wrong, []);
  } finally { note(gpt.calls.join(' '), JSON.stringify(gpt.wrong)); gpt.close(); }
});

// ---------- one after the other ----------
mkdirSync(OUT, { recursive: true });
sh('settings put global hide_error_dialogs 1; echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line; am set-debug-app --persistent com.android.chrome; settings put secure show_ime_with_hard_keyboard 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put system screen_off_timeout 1800000; input keyevent 82');
for (const apk of ['app/build/outputs/apk/release/app-release.apk', 'tests/ai/build/outputs/apk/debug/ai-debug.apk']) adb('install', '-r', '-g', built(apk));
sh(`pm revoke ${APP} android.permission.POST_NOTIFICATIONS || true; pm clear ${APP}`);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAAUAQMAAADFiO34AAAABlBMVEVEcsT/wAA+8djoAAAAFklEQVR42mNgYOD//5+JgYGBgYGeJAD2VAI0NuT39AAAAABJRU5ErkJggg==', 'base64'), long = Array.from({ length: 1500 }, (_, i) => { const [t, look] = sample[i % sample.length]; return [`Paragraph ${i + 1}: ${t || 'Yeh ek line hai.'}`, look]; });
for (const [name, bytes] of [['Purana Letter.docx', await letter({ lines: sample })], ['Sab kuchh.docx', await rich()], ['Bada.docx', await letter({ lines: long })], ['Staff.xlsx', await workbook([{ name: 'Staff', rows: [['HRMS ID', 'Name', 'Basic'], ['IW1001', 'Ravi', 35400]] }])], ['bill.png', png], ['scan.pdf', Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')]]) { const f = join(OUT, name); writeFileSync(f, bytes); adb('push', f, `/sdcard/Download/${name}`); }
sh('content call --method scan_volume --uri content://media --arg external_primary || true'); sh(`am start -W -n ${AI}/.MainActivity`);

/** The time on the phone. An emulator may go down once when it has just come up. */
const clock = () => until('Android answers', () => { try { return sh("logcat -G 16M; date '+%m-%d %H:%M:%S.000'"); } catch { return ''; } }, 90000);

let bad = 0, twice = '';
for (let i = 0; i < steps.length; i++) {
  const [name, work] = steps[i];
  if (done || ONLY && name !== 'start' && !ONLY.test(name)) continue;
  const since = await clock(), begin = Date.now(); told = [];
  try { await work(); if (told.length) throw new Error('the page told: ' + told.join('\n')); console.log(`ok   ${name} (${Date.now() - begin} ms)`); } catch (e) {
    const broken = twice !== name && /Cmdline: com\.google\.android\.inputmethod/.test(said(since));        // the keyboard app of the emulator itself: the step is done once more
    if (broken) { twice = name; i--; } else bad++; console.log(`${broken ? 'the keyboard app broke down in' : 'FAIL'} ${name} (${Date.now() - begin} ms)\n${e.stack}`); if (told.length) console.log(told.join('\n'));
    try { note(JSON.stringify(await page(() => ({ text: [...document.querySelectorAll('#doc > *')].slice(0, 12).map((e) => e.textContent.slice(0, 80)), cells: [...document.querySelectorAll('.pane .c')].slice(0, 40).map((e) => e.textContent), news: document.getElementById('news').textContent, keys: window.pressed.slice(-90) })))); } catch (x) { note(x.message); }
    try { shot('FAIL'); note(nodes().filter((n) => n.text || n.says).slice(0, 40).map((n) => `${n.pkg.split('.').pop()}:${n.says || n.text}`).join(' | ').slice(0, 1500)); } catch (x) { note(x.message); }
    try { const all = said(since); writeFileSync(join(OUT, `${String(shots).padStart(2, '0')}-FAIL.txt`), all); note('what Android said:\n' + all.split('\n').filter((l) => /FATAL|Fatal signal|DEBUG  |AndroidRuntime|chromium|lowmemorykiller|am_(kill|proc_died|crash|anr|low_memory|wtf)|wm_\w*(finish|destroy|relaunch|restart|task)|has died|Force (stopp|remov)ing|Killing \d+:|WebViewUpdate|sandboxed_process/.test(l) && !/uiautomator/.test(l)).map((l) => l.slice(0, 300)).slice(-90).join('\n')); } catch (x) { note(x.message); }
    try { sh('cmd statusbar collapse; settings put system user_rotation 0; cmd uimode night no'); sh(`am force-stop ${APP}`); await open(); } catch (x) { note(x.message); }
  }
}
writeFileSync(join(OUT, 'log.txt'), adb('logcat', '-d', '-v', 'time'));
line?.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
