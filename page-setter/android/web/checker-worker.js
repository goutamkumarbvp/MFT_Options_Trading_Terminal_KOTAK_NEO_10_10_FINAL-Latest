// The grammar and spelling check works here, on a thread of its own, so that nothing has to wait for it. It gets paragraphs and gives back their mistakes.
import * as grammar from './grammar.js';
import { english, hindi } from './spelling.js';

const text = (name) => fetch(name).then((r) => r.text());
const ready = Promise.all([text('words-en.txt'), text('words-hi.txt')]).then(([en, hi]) => grammar.open(english(en), () => hindi(hi)));

addEventListener('message', async ({ data }) => {
  await ready;
  postMessage(data.map((paragraph) => { try { return grammar.check(paragraph).map((s) => [s.start, s.wrong, s.right, s.why, s.sure]); } catch (e) { console.error(e); return []; } }));           // one strange paragraph must not end the check
});
