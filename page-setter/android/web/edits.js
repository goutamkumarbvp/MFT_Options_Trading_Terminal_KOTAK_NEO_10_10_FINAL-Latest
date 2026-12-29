// The AI changes the page itself: it gets the paragraphs with numbers, and gives back only those that are to be different, new, or gone.
// Here is what it is told, and what its answer says; changing.js does it. By the rules of Edits.cs of Page Setter for Windows.
import { number } from './answer.js';

const WHO = 'You change a Word document for me.';
const LINE = /^[ \t>`•-]*(?:\*[ \t]+)?(\*\*)?\\?\[(\p{Nd}{1,4})[ \t]*([+x×-]?)\\?\](?::?\*\*)?[ \t:]*(.*?)[ \t]*$/iu, END = /^[ \t>*`]*\\?\[\s*\/?end\s*\\?\][ \t*`]*$/i;
const TOKEN = /\s+|[\p{L}\p{M}\p{N}\u200C\u200D]+|./gsu;
/** What some AIs say to the user at the end, though they are told not to. */
const REMARK = /^\W*(?:I(?:['’]ve|['’]m| have)|(?:these|this|the above|the changes)|let me|note:|if you|would you|do you|hope|feel free|main ?ne|agar aap|kya aap|yeh? badla|मैंने|अगर आप|यदि आप|क्या आप)(?![\p{L}\p{M}])/iu;
export const flat = (s) => s.replace(/\s+/g, ' ').trim();

/** What the AI is told. */
export const order = (these, wish) => WHO + ' Its paragraphs stand below, each with a number. Reply only with what changes, in this form:\n[2] the whole new text of paragraph 2, in one line\n[5x] when paragraph 5 is to go\n' +
  '[5+] what is new below paragraph 5, or [0+] at the very top: Markdown with # for headings, lists and tables where they fit, in as many lines as it needs, and after it a line with only [end]\n' +
  `Leave out every paragraph that stays as it is. Keep the language and script, and all names, numbers and dates, unless I ask for something else. Use **bold** only when I ask for it. No explanations. If nothing is to change, reply only: OK\n\nWhat I want: ${wish}\n` + these.map(([, t], i) => `\n[${i + 1}] ${flat(t)}`).join('');

/** Whether this is what the AI was asked for, and not what it was told. */
export const isEdits = (answer) => !answer.includes(WHO) && (answer.replaceAll('\r', '').split('\n').some((l) => LINE.test(l)) || /^\W*OK\W*$/i.test(answer));

/** What the answer says about each of n paragraphs, by its number; 0 is the top of the document. Gives { wishes, left: how many it has numbers for that there are not }. */
export function wanted(answer, n) {
  const wishes = [], lines = (answer.replaceAll('\r', '') + '\n[end]').split('\n'), fenced = answer.trimStart().startsWith('```');
  let now, more, left = 0;                                                      // more: the lines that belong to something new
  lines.forEach((l, i) => {
    const m = LINE.exec(l), stop = END.test(l) || fenced && l.trim() === '```';
    if (more && (m || stop)) {
      let t = more.join('\n').replace(/^\n+|\n+$/g, '');
      const last = i === lines.length - 1 ? t.lastIndexOf('\n\n') : -1;         // the AI has not said where it ends
      if (last > 0 && REMARK.test(t.slice(last))) t = t.slice(0, last);
      if (t.trim()) now.more.push(t);
      more = undefined;
    }
    if (stop) now = undefined;
    else if (m) {
      const at = number(m[2]), how = m[3], t = m[4];
      now = undefined;
      if (at > n || at === 0 && how !== '+') { left++; return; }
      now = wishes[at] ??= { more: [] };
      if (how === '+') more = [t]; else if (how) { now.gone = true; now = undefined; } else if (t) now.now = t;
    } else if (more) more.push(l);
    else if (now) { if (l.trim() === '') now = undefined; else now.more.push(l.trim()); }                    // a paragraph that has become two
  });
  return { wishes, left };
}

const same = (a, b) => a === b || a.trim() === '' && b.trim() === '';          // a tab stays a tab, though the AI has seen a blank
/** Where two texts differ, from the last place to the first: [from, to, what comes there]. Undefined when most of it is another one. */
export function parts(old, now) {
  const a = old.match(TOKEN) ?? [], b = now.match(TOKEN) ?? [];
  let top = 0, end = 0;
  while (top < a.length && top < b.length && same(a[top], b[top])) top++;
  while (end < a.length - top && end < b.length - top && same(a.at(-1 - end), b.at(-1 - end))) end++;
  const n = a.length - top - end, m = b.length - top - end;
  if (n * m > 4e6) return;
  const most = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)), starts = [0], out = [];                 // most: how much of the rest is the same
  for (let i = n - 1; i >= 0; i--) for (let k = m - 1; k >= 0; k--) most[i][k] = same(a[top + i], b[top + k]) ? most[i + 1][k + 1] + 1 : Math.max(most[i + 1][k], most[i][k + 1]);
  for (const t of a) starts.push(starts.at(-1) + t.length);
  let changed = 0;
  for (let i = 0, k = 0; i < n || k < m;) {
    if (i < n && k < m && same(a[top + i], b[top + k])) { i++; k++; continue; }
    let from = top + i, text = '';
    const first = top + k;
    while (i < n || k < m) {
      if (i < n && k < m && same(a[top + i], b[top + k])) {
        if (a[top + i].trim() || i + 1 >= n || k + 1 >= m || same(a[top + i + 1], b[top + k + 1])) break;            // else it is a blank between two words that both change
        i++; k++;
      } else if (k >= m || i < n && most[i + 1][k] >= most[i][k + 1]) i++; else k++;
    }
    let to = top + i;
    text = b.slice(first, top + k).join('');
    if (from === to) { if (from > 0) text = a[--from] + text; else text += a[to++] ?? ''; }                         // with the word beside it, whose look it takes
    if (out.length && out[0][1] > starts[from]) return;                         // both want the same word beside them
    out.unshift([starts[from], starts[to], text]); changed += starts[to] - starts[from];
  }
  return out.length > 60 || old.length > 40 && changed * 10 > old.length * 6 ? undefined : out;
}
