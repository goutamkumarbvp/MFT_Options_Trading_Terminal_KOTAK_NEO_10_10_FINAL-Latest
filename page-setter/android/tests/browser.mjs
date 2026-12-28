// Opens the app's files in Chromium, as the WebView of the phone does it: put together by tools/assets.mjs, under an address of their own.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), web = process.env.WEB ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pagesetter-'));
const types = { js: 'text/javascript', mjs: 'text/javascript', html: 'text/html', css: 'text/css', txt: 'text/plain', json: 'application/json', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png' };
if (!process.env.WEB) execFileSync(process.execPath, [path.join(here, '../tools/assets.mjs'), web]);

/** more: other files, by their names, that the page can fetch. phone: the window of one. device: the whole app on this Phone. */
export async function open({ device, page = device ? 'index.html' : 'page.html', more = {}, phone = !!device, prepare, ...options } = {}) {
  const browser = await chromium.launch({ channel: process.env.CHANNEL, executablePath: process.env.CHROME }), context = await browser.newContext({ ...(phone ? devices['Pixel 7'] : { viewport: { width: 860, height: 1000 } }), ...options }), p = await context.newPage(), wrong = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') wrong.push(m.text()); if (process.env.LOG) console.log(`  [${m.type()}] ${m.text().slice(0, 400)}`); });
  p.on('pageerror', (e) => { wrong.push(String(e.stack ?? e)); if (process.env.LOG) console.log('  [error]', String(e.stack ?? e).slice(0, 900)); });
  await context.route('https://app.test/**', (r) => {
    const name = decodeURIComponent(new URL(r.request().url()).pathname.slice(1)), type = types[name.split('.').pop()] ?? 'application/octet-stream';
    if (device && /^(my|uri)\//.test(name)) { const f = device.file(name); return r.fulfill(f ? { body: f.bytes, contentType: 'application/octet-stream' } : { status: 404, body: '' }); }
    if (more[name]) return r.fulfill({ body: Buffer.from(more[name]), contentType: type });
    for (const d of [web, here]) { const f = path.join(d, name); if (fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ body: fs.readFileSync(f), contentType: type }); }
    return r.fulfill({ status: 404, body: '' });
  });
  if (device) await device.install(context);
  if (prepare) await prepare(context, p);
  await p.goto('https://app.test/' + page);
  await p.waitForFunction(() => window.ready || document.body.classList.contains('ready'));
  return { browser, context, p, wrong };
}

/** Whether every paragraph stands in the standard: the messages of what does not. */
export function uniform(all, { gap = 8 } = {}) {
  const out = [];
  all.forEach((q, i) => {
    const say = (what) => out.push(`${i} "${q.text.slice(0, 40)}": ${what}`), head = /^(title|h\d)$/.test(q.role), size = { title: 20, h1: 16, h2: 14, h3: 13 }[q.role] ?? 12;
    if (q.text.trim() === '') { if (!q.cell && i !== all.length - 1 && !q.cursor && !(all[i - 1]?.cell && all[i + 1].cell)) say('empty line'); return; }                    // one stays between two tables, and the one that is being written
    if (!/^(Times New Roman|Consolas)$/.test(q.font)) say('font ' + q.font);
    if (q.size !== size) say(`size ${q.size}, not ${size}`);
    if (q.color !== 'auto') say('color ' + q.color);
    if (q.lines !== 18) say('lines ' + q.lines);
    if (q.cell) { if (q.after !== 0 || q.before !== 0) say('space in a table'); return; }
    const above = all[i - 1];
    if (q.after !== gap) say('after ' + q.after);
    if (q.before !== (above?.cell ? gap : 0)) say('before ' + q.before);
    if (q.align !== (q.role === 'title' ? 1 : head || q.font === 'Consolas' ? 0 : 3)) say('align ' + q.align);
    if (!head && !q.num && (q.left || q.right || q.first)) say(`indent ${q.left} ${q.right} ${q.first}`);
  });
  return out;
}
