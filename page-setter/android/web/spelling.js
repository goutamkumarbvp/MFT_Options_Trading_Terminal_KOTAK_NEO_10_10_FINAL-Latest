// The spelling of one language, from a word list that is inside the app. The same as Spelling.cs of Page Setter for Windows.
import * as R from './rules/spelling.js';

const RARE = 3, GAP = 8;                                                        // what a rare word counts against a common one; how far the second best must be behind

const capital = (w) => w[0].toUpperCase() + w.slice(1);

/** One form for spellings that are all right: हिन्दी and हिंदी, गये and गए, ज़रूर and जरूर. */
function plain(w) {
  if (w.includes('’')) w = w.replaceAll('’', "'");
  if (w.charCodeAt(0) < 128) return w;
  w = w.replace(/[\u200C\u200D]/g, '').replace(new RegExp(R.nasal, 'gu'), 'ं').replaceAll('ँ', 'ं')
    .replace(/[\u0958-\u095B\u095E]/g, (c) => 'कखगज'['\u0958\u0959\u095A\u095B'.indexOf(c)] ?? 'फ').replaceAll('\u095C', 'ड\u093C').replaceAll('\u095D', 'ढ\u093C').replace(/([कखगजफ])\u093C/g, '$1');
  for (let i = w.length - 1; i > 1; i--) if (w[i - 1] === 'य' && w[i - 2] !== '्' && (w[i] === 'े' || w[i] === 'ी')) w = w.slice(0, i - 1) + (w[i] === 'े' ? 'ए' : 'ई') + w.slice(i + 1);
  return w;
}

function consonants(w) {
  let s = '';
  w = w.replaceAll('ज्ञ', 'g').replaceAll('x', 'ks').replaceAll('ch', '\x01').replaceAll('ck', 'k').replaceAll('c', 'k').replaceAll('\x01', 'c').replaceAll('f', 'p').replaceAll('w', 'v').replaceAll('q', 'k').replaceAll('z', 'j').replaceAll('m', 'n');
  for (let i = 0; i < w.length; i++) {
    const k = R.hindiConsonants.indexOf(w[i]), c = k >= 0 ? R.latinConsonants[k] : w[i];
    if (c > '\x7f' || "aeiouy'".includes(c) || c === 'h' && i > 0 && w[i] === 'h' && 'kgcjtdpbs'.includes(w[i - 1])) continue;        // kh, gh: one sound
    if (s[s.length - 1] !== c) s += c;
  }
  return s;
}

export class Spelling {
  words = new Map();                                                            // each word with how common it is: 9 very, 1 rare, 0 right but never a suggestion
  shown = new Map();                                                            // how a word is written that is kept in another form
  shelves = new Map();                                                          // the words that can be suggested, by first letter and length
  guesses = new Map();                                                          // the answers so far
  slips = new Uint8Array(128 * 128);                                            // by the last seven bits of the letters; 0 is no letter
  rows = [new Int32Array(80), new Int32Array(80), new Int32Array(80)];

  /** same: first letters that are mixed up; pairs: how easily one letter is written for another. */
  constructor(list, same, pairs) {
    this.same = same; this.latin = same.charCodeAt(0) < 128;
    for (let a = 0; a < 128; a++) for (let b = 0; b < 128; b++) this.slips[a << 7 | b] = a > 0 && b > 0 ? 9 : this.latin ? 8 : 9;
    for (const s of pairs.split(' ')) { const a = s.charCodeAt(0) & 127, b = s[1] === '-' ? 0 : s.charCodeAt(1) & 127; this.slips[a << 7 | b] = this.slips[b << 7 | a] = +s[2]; }
    for (const line of list.split('\n')) if (line && line[0] !== '#') { const common = +line[0]; for (const w of line.slice(2).trimEnd().split(' ')) this.add(w, common); }
  }

  add(w, common) {
    const p = plain(w);
    if (this.words.has(p)) return;                                              // the most common ones come first
    this.words.set(p, common);
    if (p !== w) this.shown.set(p, w);
    if (common < 2) return;
    const k = this.shelf(p[0], p.length), shelf = this.shelves.get(k);
    if (shelf) shelf.push(p); else this.shelves.set(k, [p]);
  }

  shelf(c, length) {
    c = c.toLowerCase();
    for (const s of this.same.split(' ')) if (s.includes(c)) { c = s[0]; break; }
    return c.charCodeAt(0) << 8 | length;
  }

  has(p, least) { return this.words.get(p) >= least; }

  /** How common a word is, as in the list; -1 when it is not there. */
  common(w) { return this.words.get(plain(w)) ?? -1; }

  /** Is just this word in the list? */
  lists(w) { return this.common(w) >= 0; }

  /** A word that is met often. */
  usual(w) { return this.has(w, 3) || this.has(w.toLowerCase(), 3); }

  /** Is this word right? In any case: capital letters do not count. */
  knows(w, anyCase) {
    let p = plain(w);
    if (!this.latin) {
      if (this.words.has(p)) return true;
      for (const e of R.verb) if (p.length > e.length + 1 && p.endsWith(e) && this.has(p.slice(0, -e.length) + 'ना', 3)) return true;
      for (const n of R.noun) { const [e, one = ''] = n.split('-'); if (p.length > e.length + 2 && p.endsWith(e) && this.has(p.slice(0, -e.length) + one, 4)) return true; }
      return false;
    }
    const cut = p.indexOf("'");
    if (cut > 1 && !this.words.has(p.toLowerCase())) p = p.slice(0, cut);       // Ravi's, there'd
    const low = p.toLowerCase();
    if (this.words.has(p) || this.words.has(low) || this.words.has(p.toUpperCase()) || anyCase && this.words.has(capital(low))) return true;
    for (const b of R.before) if (low.length > b.length + 3 && low.startsWith(b) && this.has(low.slice(b.length), 3)) return true;
    for (const a of R.after) if (low.length > a.length + 3 && low.endsWith(a) && this.has(low.slice(0, -a.length), 3) && !(a === 's' && 'syxzho'.includes(low[low.length - 2]))) return true;
    return false;
  }

  /** For the Hindi list: is this word in English letters perhaps one of its words? Only the consonants are compared: chahiye and चाहिए are both ch. */
  sounds(w) {
    if (!this.heard) { this.heard = new Set(); for (const p of this.words.keys()) this.heard.add(consonants(p.replaceAll('ं', ''))).add(consonants(p)); }
    const c = consonants(w.toLowerCase());
    return c.length < 3 || this.heard.has(c) || c.endsWith('n') && this.heard.has(c.slice(0, -1));
  }

  /** What was meant by a word that is not known: { word, far, sure }; null when nothing is close, as with most names. */
  meant(w) {
    let g = this.guesses.get(w);
    if (g !== undefined) return g;
    if (this.guesses.size > 20000) this.guesses.clear();
    this.guesses.set(w, g = this.find(plain(w).toLowerCase()));
    return g;
  }

  find(w) {
    const { latin, words, slips } = this, size = w.length;
    if (latin && this.has(capital(w), 0)) return this.has(capital(w), 4) ? { word: capital(w), far: 0, sure: true } : null;                          // india
    const limit = latin ? size < 5 ? 9 : size < 7 ? 11 : size < 9 ? 15 : 18 : size < 4 ? 3 : size < 6 ? 6 : 7;
    let least = latin ? size < 5 ? 27 : size < 7 ? 38 : 52 : 1000, next = least, best = null;
    const better = (word, score) => {
      if (word === best) return;
      if (score < least) { next = least; least = score; best = word; } else if (score < next) next = score;
    };
    for (let k = 0; k < (latin ? 2 : 1) && k < size; k++)                       // k = 1: the first two letters are exchanged
      for (let n = size - 2; n <= size + 2; n++) {
        const shelf = this.shelves.get(this.shelf(w[k], n));
        if (!shelf || k === 1 && this.shelf(w[0], 0) === this.shelf(w[1], 0)) continue;
        for (const c of shelf) { const d = this.distance(w, latin ? c.toLowerCase() : c, limit); if (d <= limit && (latin || d < 6 || words.get(c) > 4)) better(c, d * 2 + (9 - words.get(c)) * RARE + (c[0] === w[0] ? 0 : 4)); }
      }
    if (latin && size > 3) for (let i = 97; i < 123; i++) {                     // the first letter is wrong or missing
      const c = String.fromCharCode(i), other = c + w.slice(1), more = c + w;
      if (this.has(other, 4)) better(other, 4 + 2 * slips[i << 7 | w.charCodeAt(0) & 127] + (9 - words.get(other)) * RARE);
      if (this.has(more, 4)) better(more, 20 + (9 - words.get(more)) * RARE);
    }
    for (let i = 3; latin && i < size - 2; i++) {                               // two words without the space
      const a = w.slice(0, i), b = w.slice(i);
      if (this.has(a, 7) && this.has(b, 7) && b !== 'able') better(a + ' ' + b, 20 + (9 - Math.min(words.get(a), words.get(b))) * RARE);
    }
    if (best === null) return null;
    return { word: this.shown.get(best) ?? best, far: least, sure: next - least > GAP && size > 3 && (best.includes(' ') || words.get(best) > 3) && (latin || this.distance(w, best, 9) <= (size < 6 ? 3 : size < 8 ? 5 : 7)) };
  }

  /** How many slips lie between two words, weighed; more than the limit when there are too many. */
  distance(a, b, limit) {
    if (b.length > 78) return limit + 1;
    let [old, last, row] = this.rows;
    const n = b.length;
    last[0] = 0;
    for (let j = 1; j <= n; j++) last[j] = last[j - 1] + this.out(b, j - 1);
    for (let i = 1; i <= a.length; i++) {
      const c = a.charCodeAt(i - 1), before = i > 1 ? a.charCodeAt(i - 2) : -1, gone = this.out(a, i - 1);
      let low = row[0] = last[0] + gone;
      for (let j = 1; j <= n; j++) {
        const e = b.charCodeAt(j - 1);
        let d = last[j - 1] + (c === e ? 0 : this.slips[(c & 127) << 7 | e & 127]);
        if (last[j] + gone < d) d = last[j] + gone;
        const more = row[j - 1] + this.out(b, j - 1);
        if (more < d) d = more;
        if (j > 1 && before === e && c === b.charCodeAt(j - 2) && old[j - 2] + 5 < d) d = old[j - 2] + 5;        // two letters exchanged
        row[j] = d;
        if (d < low) low = d;
      }
      if (low > limit) return limit + 1;
      const t = old; old = last; last = row; row = t;
    }
    return last[n];
  }

  /** One letter too many or too few: easy when it stands beside the same letter. A vowel sign at the end of a Hindi word makes another form of it: no slip. */
  out(s, i) {
    const c = s.charCodeAt(i);
    if (i > 0 && s.charCodeAt(i - 1) === c || !this.latin && i > 1 && s[i - 1] === '्' && s.charCodeAt(i - 2) === c) return 3;
    const n = this.slips[(c & 127) << 7];
    return !this.latin && n === 6 && i === s.length - 1 ? 9 : n;
  }
}

export const english = (list) => new Spelling(list, 'aeiou ckq gj', R.englishSlips);
export const hindi = (list) => new Spelling(list, 'इई उऊ एऐ ओऔ शसष बव', R.hindiSlips);
