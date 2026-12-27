// The grammar and spelling check works here, on a thread of its own, so that nothing has to wait for it. It gets paragraphs and gives back their mistakes.
import * as grammar from './grammar.js';
import { english, hindi } from './spelling.js';

const text = async (name) => { const r = await fetch(new URL('./rules/' + name, import.meta.url)); if (!r.ok) throw new Error(name + ': ' + r.status); return r.text(); };
const ready = Promise.all([text('words-en.txt'), text('words-hi.txt')]).then(([en, hi]) => grammar.open(english(en), () => hindi(hi)));
ready.catch((e) => setTimeout(() => { throw e; }));                             // so that the page hears of it

addEventListener('message', async ({ data }) => {
  await ready;
  postMessage(data.map((paragraph) => { try { return grammar.check(paragraph).map((s) => [s.start, s.wrong, s.right, s.why, s.sure]); } catch (e) { console.error(e); return []; } }));           // one strange paragraph must not end the check
});
