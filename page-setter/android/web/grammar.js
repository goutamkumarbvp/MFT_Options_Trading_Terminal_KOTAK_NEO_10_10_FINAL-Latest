// The grammar checker for English, Hindi and Hinglish. It has the rules and the words of Grammar.cs of Page Setter for Windows, and finds the same mistakes.
import * as R from './rules/grammar.js';
import { Slip, isLetter } from './slip.js';
import { every, first } from './text.js';

const lists = {};                                                               // the dictionaries: english, hindi

// ---------- words ----------
// Every word with what it can be, and every verb, thing and helping verb with all its forms:
// b go, s goes, p went, q gone, g going; n book, m books; o is, l are
const words = new Map(), forms = new Map(), spelling = new Map();

/** Learns one verb or thing; kinds says what each of its words is. */
function learn(kinds, ...all) {
  const key = kinds + all[0];
  if (forms.has(key)) return;
  const form = {};
  forms.set(key, form);
  all.forEach((w, i) => { form[kinds[i]] = w; if (!words.has(w)) words.set(w, {}); words.get(w)[kinds[i]] ??= key; });
}

const ends = (w, last) => w.endsWith(last) && !'aeiou'.includes(w[w.length - 2]);

/** go, goes; city, cities; book, books */
const add = (w) => ends(w, 'y') ? w.slice(0, -1) + 'ies' : w + (/(s|sh|ch|x|z|[^aeiou]o)$/.test(w) ? 'es' : 's');

/** A form that is only made by mistake; not "seed" (see) and not "lied" (lie), which are words of their own. */
function never(wrong, right) { if (!lists.english.lists(wrong)) spelling.set(wrong, right); }

/** Takes the two dictionaries; the Hindi one as a function, for it is needed only for Hindi. */
export function open(english, hindi) {
  lists.english = english;
  Object.defineProperty(lists, 'hindi', { configurable: true, get() { const value = hindi(); Object.defineProperty(lists, 'hindi', { value }); return value; } });
  for (const v of (R.irregular + ',' + R.regular.replaceAll(' ', ',')).split(',')) {
    const f = v.split(' '), b = f[0].replace('+', ''), stem = b === f[0] ? b : b + b[b.length - 1], cut = b.slice(0, -1), e = b.endsWith('e'), made = e ? b + 'd' : ends(b, 'y') ? cut + 'ied' : stem + 'ed', past = f[1] ?? made;
    if (f.length > 1) never(made, past);                                        // goed: went
    learn('bspqg', b, b === 'have' ? 'has' : add(b), past, f[2] ?? past, (b.endsWith('ie') ? b.slice(0, -2) + 'y' : e && !b.endsWith('ee') ? cut : stem) + 'ing');
  }
  for (const t of R.things.split(' ')) {
    const [one, more] = t.split(':');
    learn('nm', one, more ?? add(one));
    if (more) never(add(one), '?' + more);                                      // childs: children, or child's
  }
  for (const h of 'is are,was were,has have,does do'.split(',')) learn('ol', ...h.split(' '));
  for (const pair of (R.misspelt + ',' + R.hindiSpelling).split(',')) { const i = pair.indexOf(' '); spelling.set(pair.slice(0, i), pair.slice(i + 1)); }
}

const is = (word, kind) => words.get(word)?.[kind] !== undefined;

// ---------- checking ----------
const english = new Set(R.inEnglish.split(' ')), hinglish = new Set(R.inHinglish.split(' ')), tables = {};

// The letters, signs and digits that are not in ASCII, as ranges: with \p{L}\p{M}\p{N} the browser needs ten times as long to make the rules ready
const more = '\\xAA\\xB5\\xBA\\xC0-\\xD6\\xD8-\\xF6\\xF8-\\u0963\\u0966-\\u096F\\u0971-\\u1FFF\\u200C\\u200D\\u2C00-\\u2DFF\\u3040-\\uD7FF\\uF900-\\uFDFF\\uFE70-\\uFEFF', other = new RegExp(`[${more}]`);

/** A pattern for whole words. The usual \w and \b know only the letters of English: wide is for a text that has others, too. */
function whole(find, flags, wide) {
  const l = 'A-Za-z0-9_' + (wide ? more : '');
  if (wide) find = find.replaceAll('\\w', l).replaceAll('\\d', '\\p{Nd}').replaceAll('\\b', `(?:(?<=[${l}])(?![${l}])|(?<![${l}])(?=[${l}]))`);
  return new RegExp(`(?<![${l}'’-])(?:${find})(?![${l}])`, flags);
}

const foreign = whole(R.others, 'u', true);                                     // Marathi, Nepali and Sanskrit use the letters of Hindi

/** The rules of a language, made ready when they are needed. */
function rules(language, wide) {
  return tables[language + wide] ??= (language === 'e' ? R.english : language === 'd' ? R.hindi : R.hinglish).map(([find, flags, not, fix, why, sure, exact]) =>
    ({ find: whole(find, flags + 'g', wide), not: not && whole(not, 'ui', wide), fix, why, sure, exact }));
}

/** Is there a short form before this place, such as Dr or etc? Then a full stop there does not end the sentence. */
const short = (text, end) => R.abbreviation.test(text.slice(Math.max(0, end - 12), end));

/** The mistakes in one paragraph, in their order. */
export function check(paragraph) {
  const found = [];
  if (paragraph.trimStart().startsWith('/')) return found;                      // a question for the AI
  const text = paragraph.replaceAll('\v', '\n').replaceAll('\u00A0', ' ').replace(every(R.masks), (m) => '\x01'.repeat(m.length)), usual = language(text, '-');
  for (let from = 0; from < text.length;) {
    let to = text.length;
    for (let m = first(R.ends, text, from); m; m = first(R.ends, text, m.index + m[0].length)) if (m[0][0] !== '.' || !short(text, m.index)) { to = m.index + m[0].length; break; }
    sentence(paragraph, text.slice(from, to), from, usual, found);
    for (from = to; from < text.length && /\s/.test(text[from]);) from++;
  }
  marks(paragraph, text, usual, found);
  found.sort((a, b) => a.at - b.at || b.old.length - a.old.length);
  for (let i = 1; i < found.length;) if (found[i].at < found[i - 1].end) { found[i - 1] = found[i - 1].and(found[i]); found.splice(i, 1); } else i++;
  return found;
}

/** e English, d Hindi in its own letters, h Hinglish; the given one when the words do not tell. */
function language(s, otherwise) {
  let own = 0, latin = 0, e = 0, h = 0, both = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c >= 65 && c <= 122) latin++; else if (c >= 0x904 && c <= 0x939) own++; }
  if (own > 0 && own * 2 >= latin) return foreign.test(s) ? '-' : 'd';
  const each = (s.match(every(R.word)) ?? []), known = (w) => lists.english.knows(w, true);
  for (const m of each) {
    const w = m.toLowerCase().replaceAll('’', "'");
    if (english.has(w)) e++;
    else if (hinglish.has(w)) { if (lists.english.usual(m)) both++; else h++; } else if (R.verbal.test(m) && !known(w)) h++;
  }
  if (h === 0 && both > 0 && each.some((m) => !known(m) && !spelling.has(m.toLowerCase()))) { h = both; both = 0; }                          // log, Jane, beta: English as well, as long as every other word is
  if (h > 0 && (h + both) * 2 >= e) return 'h';
  if (e > (otherwise === 'h' ? 2 : 0)) return 'e';
  if (latin === 0 || otherwise !== '-') return otherwise;
  const long = each.filter((m) => m.length > 2), usual = long.filter((m) => lists.english.usual(m)).length;                                  // a heading, a name: only the dictionary can tell
  return usual > 0 && usual * 3 >= long.length * 2 ? 'e' : '-';
}

function sentence(paragraph, s, from, usual, found) {
  const capitals = s.length > 3 && s === s.toUpperCase() && s !== s.toLowerCase();
  if (capitals) s = s.toLowerCase();
  const l = language(s, usual);
  if (l === '-') return;
  for (const r of rules(l, other.test(s))) {
    r.find.lastIndex = 0;
    for (let m; m = r.find.exec(s);) {
      if (m[0] === '') r.find.lastIndex++;
      if (r.exact && capitals || m[0].includes('\x01') || r.not && r.not.test(s.slice(0, m.index))) continue;
      note(paragraph, from + m.index, m[0].length, right(r, m), r.why, r.sure, capitals, found);
    }
  }
  for (const m of s.matchAll(every(R.word))) spell(paragraph, s, from, m, l, capitals, found);
}

/** One word: first the list of well-known mistakes, then the dictionary. */
function spell(paragraph, s, from, m, language, capitals, found) {
  let w = m[0];
  const at = m.index, end = at + w.length, code = w.charCodeAt(0), upper = !capitals && w[0] !== w[0].toLowerCase();
  if (/\p{Nd}/u.test(s[end] ?? '')) return;                                     // A4, 5th
  const name = upper && s.slice(0, at).replace(/^[ "“‘'([*•]+/, '') !== '';     // a capital letter inside a sentence
  const right = spelling.get(w.toLowerCase().replaceAll('’', "'").replace(/[\u200C\u200D]/g, '').replaceAll('\u095C', 'ड\u093C').replaceAll('\u095D', 'ढ\u093C'));
  if (right !== undefined) {
    if (language !== 'h' || w.length > 4) note(paragraph, from + at, w.length, right.replace(/^\?/, ''), 'spelling', !name && right[0] !== '?', capitals, found);
    return;
  }
  if (/['’]s$/.test(w)) w = w.slice(0, -2);                                     // Ravi's
  if (language === 'h' && (w.length < 6 || code > 127 || lists.hindi.sounds(w))) return;                                                     // an English word among Hindi ones in English letters
  if (w.length < (language === 'd' ? 3 : 4) || code < 128 === (language === 'd') || !capitals && w.slice(1) !== w.slice(1).toLowerCase()) return;               // NASA, iPhone
  if (w.endsWith('in') && (s[end] === "'" || s[end] === '’')) return;           // goin'
  const list = language === 'd' ? lists.hindi : lists.english;
  if (language === 'd' && w.endsWith('ो') && list.common(w + 'ं') > list.common(w)) {                                                        // लोगो को
    const next = first(R.oblique, s, end);
    if (next) return note(paragraph, from + at, w.length, w + 'ं', "'" + next[0].trim() + "' se pehle 'ों'", true, false, found);
  }
  if (list.knows(w, capitals)) return;
  const g = list.meant(w);
  if (!g || language === 'h' && !g.sure || g.word.includes(' ') && upper || name && g.far > (w.length < 7 ? 14 : 27)) return;                // most unknown words with a capital letter are names
  note(paragraph, from + at, w.length, g.word, w.toLowerCase() === g.word.toLowerCase() ? 'naam bade akshar se' : 'spelling', g.sure && !name && language !== 'h' && !(upper && g.far > 26), capitals, found);
}

/** What the found words should be; null when one of them is not the kind of word that the rule is about. */
function right(r, m) {
  const g = m.groups ?? {};
  for (const k in g) {
    if (g[k] === undefined) continue;
    const w = g[k].toLowerCase();
    if (!is(w, k) || k === 'b' && is(w, 'p') || k === 'p' && is(w, 'b')) return null;                                                      // he put, he read: the past, and right
  }
  return r.fix.replace(/\$(\d+)|\$\{(\w)\}|\{(\w)>(\w)\}/g, (_, n, name, k, to) => n ? m[n] ?? '' : name ? g[name] ?? '' : forms.get(words.get(g[k].toLowerCase())[k])[to]);
}

function note(paragraph, at, length, right, why, sure, capitals, found) {
  const wrong = paragraph.substr(at, length);
  if (right === null || right === wrong || right.toLowerCase() === wrong.toLowerCase() && wrong !== wrong.toLowerCase()) return;
  if (capitals) right = right.toUpperCase();
  else if (/^\p{Lu}/u.test(wrong)) right = right[0].toUpperCase() + right.slice(1);
  if (!paragraph.includes("'")) right = right.replaceAll("'", '’');            // the apostrophe that Word types
  found.push(new Slip(at, wrong, right, why, sure));
}

/** Spaces, full stops and capital letters. */
function marks(paragraph, text, usual, found) {
  const each = (re, right, why) => { for (const m of text.matchAll(every(re))) near(paragraph, m.index, m[0].length, right(m[0]), why, found); };
  each(R.gap, () => '', 'nishan se pehle space nahi');
  each(R.close, (m) => m + ' ', 'nishan ke baad space');
  each(R.wide, () => ' ', 'ek hi space');
  each(R.twice, (m) => m.slice(1), 'nishan do baar hai');
  if (usual !== 'e' && usual !== 'h' || !/[.!?]["'”’)]*\s*$/.test(text)) return;                                                          // a heading or a line of a list may start small
  for (const m of text.matchAll(every(R.small))) if (m.index === 0 || !short(text, m.index - 2)) found.push(new Slip(m.index, m[0], m[0][0].toUpperCase() + m[0].slice(1), 'vaakya bade akshar se', true));
}

/** A mistake between two words, shown with these words. */
function near(paragraph, at, length, right, why, found) {
  let a = at, z = at + length;
  while (a > 0 && isLetter(paragraph[a - 1])) a--;
  while (z < paragraph.length && (isLetter(paragraph[z]) || z === at + length && '.,;:!?।'.includes(paragraph[z]))) z++;
  found.push(new Slip(a, paragraph.slice(a, z), paragraph.slice(a, at) + right + paragraph.slice(at + length, z), why, true));
}
