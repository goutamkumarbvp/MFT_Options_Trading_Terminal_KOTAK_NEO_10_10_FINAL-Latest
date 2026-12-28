// The user with the whole app on his phone: he taps, writes, goes to another app and comes back. Each test has a phone of its own, phone.mjs.
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach } from 'node:test';
import { open } from './browser.mjs';
import { Phone } from './phone.mjs';

export let device, p;
let browser, wrong;
export const start = async () => { ({ browser, p, wrong } = await open({ device, deviceScaleFactor: 1 })); p.setDefaultTimeout(5000); };
export const close = () => browser.close();
/** What the page has told the console of errors; taken from there. */
export const told = () => wrong.splice(0);
/** The app is closed, and opened again. */
export const restart = async () => { await close(); await start(); };
beforeEach(async () => { device = new Phone(); await start(); });
afterEach(async (t) => { await browser?.close(); browser = undefined; assert.deepEqual(wrong, [], t.name); });
after(() => browser?.close());

export const says = (name, value) => p.evaluate(([n, v]) => window.phoneSays(n, v), [name, value]), rest = (ms = 300) => new Promise((r) => setTimeout(r, ms));
export const key = (k) => p.keyboard.press(k), type = (t) => p.keyboard.type(t), line = async (t) => { await type(t); await key('Enter'); };
/** The keyboard of a phone puts a word together; it is not yet done with it. */
export const compose = async (t) => { const c = await p.context().newCDPSession(p); for (let i = 1; i <= t.length; i++) await c.send('Input.imeSetComposition', { text: t.slice(0, i), selectionStart: i, selectionEnd: i }); await c.detach(); };
/** What it has put together is finished, or it puts in something else. */
export const put = (t) => p.keyboard.insertText(t);
export const news = () => p.textContent('#news'), item = (t) => p.tap(`dialog .row:has-text("${t}") > button`), back = async () => { await says('back'); await rest(250); };
/** He comes back with an answer that he has copied. */
export const answered = async (t, html) => { await rest(20); device.copied(t, html); await says('focus'); await rest(400); };
export const waiting = () => p.evaluate(() => !document.getElementById('waiting').hidden);
/** Opens one of his files with "File kholo". */
export const file = async (name, bytes, more) => { const f = device.put('content://phone/' + name, bytes, more); device.picks.push([f]); await p.tap('.door:has-text("File kholo")'); await rest(600); return f; };
