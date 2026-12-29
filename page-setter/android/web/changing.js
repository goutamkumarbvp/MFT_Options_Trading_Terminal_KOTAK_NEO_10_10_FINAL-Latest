// Changes the page as the AI wants it, see edits.js.
import { count as numbered, markdown, textOf as wordsOf } from './answer.js';
import { textOf } from './dom.js';
import { flat, parts, wanted } from './edits.js';
import { empty } from './paras.js';
import { elements } from './paste.js';
import { altered, edit, fill } from './runs.js';

const NUMBER = /^\s*(?:[-*+•]|\d{1,4}[.)])\s+/, SPECIAL = /[\x00-\x08\x0A-\x0C\x0E-\x1F\uFFFC]/;
const short = (s) => { s = flat(s); return s.length > 70 ? s.slice(0, 69) + '…' : s; };

/** All paragraphs of a document. */
export const all = (doc) => [...doc.querySelectorAll('p,h1,h2,h3')];

/** The paragraphs that can be changed: [where it stands among all, its text]. Pictures, links and the like stay as they are, so those with one in them have none. chosen: only these. */
export function pieces(doc, chosen) {
  const some = chosen && new Set(chosen);
  return all(doc).flatMap((p, i) => { const t = textOf(p).replaceAll('\u200B', ''); return t.trim() === '' || SPECIAL.test(t) || some && !some.has(p) ? [] : [[i, t]]; });
}

const HEAD = /^(title|h[1-3])$/, strong = (r) => r.bold || r.italic;
/** The new text of a paragraph, without the signs that some AIs put around it: { text, kind, runs }. */
function words(text, old, p) {
  const [b, more] = text === flat(old) ? [] : markdown(text);
  if (!b || more || b.rows) return { text, kind: 'p', runs: [{ text }] };
  if (b.kind !== 'li' || !NUMBER.test(old) && +p.dataset.num) return { text: wordsOf(b.runs), kind: b.kind, runs: b.runs };                              // that number is counted by itself
  const runs = [{ text: b.number > 0 ? numbered(b) : '• ' }, ...b.runs];
  return { text: wordsOf(runs), kind: 'p', runs };
}

/** Makes the words bold or slanted that are to be so. */
function stress(p, runs, file) {
  let at = 0;
  for (const r of runs) { const z = at + r.text.length; if (strong(r)) edit(p, at, z, (these) => these.map((x) => ({ ...x, look: altered(x.look, { ...r.bold ? { bold: true } : {}, ...r.italic ? { italic: true } : {} }, {}, file) })), file); at = z; }
}

/**
 * Makes the changes on the page, from the last to the first. these: as pieces() has given them; count: how many paragraphs there were then. room: how wide a table can be.
 * Returns { done: a line for each change, left: how many could not be made, touched: what is new or different, fresh: the first and last block of each part that is new }.
 */
export function change(ed, { these, count }, answer, room) {
  if (ed.blank) ed.clean();                                                                // what stands there for the cursor is no text
  const { doc, file } = ed, { wishes, left } = wanted(answer, these.length), done = [], touched = [], fresh = [], out = { done, left, touched, fresh }, now = all(doc), text = textOf;
  const by = now.length - count, used = new Set();
  /** The paragraph where it is by now: the user may have written above it. */
  const find = ([i, t]) => { let p; for (const at of [i, i + by]) if (!p && now[at] && !used.has(now[at]) && text(now[at]) === t) p = now[at]; p ??= now.filter((x) => !used.has(x) && text(x) === t).sort((a, b) => Math.abs(now.indexOf(a) - i) - Math.abs(now.indexOf(b) - i))[0]; if (p) used.add(p); return p; };
  const at = these.map((x, i) => wishes[i + 1] && find(x));
  for (let n = these.length; n >= 0; n--) {
    const w = wishes[n], says = [];
    if (!w) continue;
    let p = n ? at[n - 1] : undefined;
    if (n && !p) { out.left++; continue; }
    const table = p?.closest('td') && [...doc.children].find((e) => e.contains(p)), old = p && text(p), blocks = markdown(w.more.join('\n\n'));
    if (blocks.length) {
      const list = elements(blocks, file, room), under = table ?? p;
      if (under) { if (under.dataset.sect !== undefined) { let z = list.at(-1); if (z.localName === 'table') list.push(z = empty()); z.dataset.sect = under.dataset.sect; delete under.dataset.sect; } under.after(...list); } else doc.prepend(...list);
      fresh.unshift([list[0], list.at(-1)]); touched.push(...list);
      says.push('Joda: ' + short(blocks[0].rows ? 'table: ' + blocks[0].rows[0].map(wordsOf).join(', ') : wordsOf(blocks[0].runs)) + (blocks.length > 1 ? ` (+${blocks.length - 1})` : ''));
    } else if (w.more.length) out.left++;
    if (w.gone) {
      const tables = (e) => e?.localName === 'table';
      says.unshift('Hataya: ' + short(old));
      if (table || p.dataset.sect !== undefined || tables(p.previousElementSibling) && (tables(p.nextElementSibling) || !p.nextElementSibling)) fill(p, []); else p.remove();
    } else if (w.now !== undefined) {
      const b = words(w.now, old, p), head = HEAD.test(b.kind) && !table && !file.styles.role(p.dataset.s), bold = b.runs.some(strong);
      if (bold || head || flat(b.text) !== flat(old)) {
        says.unshift('Badla: ' + short(b.text));
        for (const [a, z, t] of parts(old, b.text) ?? [[0, old.length, b.text]]) ed.replace(p, a, z, t);
        if (head) p = ed.dress(p, b.kind);
        if (bold && textOf(p) === b.text) stress(p, b.runs, file);
        touched.push(table ? p.closest('td') : p);
      }
    }
    done.unshift(...says);
  }
  return out;
}
