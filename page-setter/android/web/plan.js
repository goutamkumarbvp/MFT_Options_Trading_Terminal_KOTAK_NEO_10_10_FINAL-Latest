// What a page looks like, and what each paragraph is: the standard of Page Setter for Windows (Standard.cs), with the same values.
import * as R from './rules/standard.js';
import { every } from './text.js';
import { isPart, words } from './letter.js';

/**
 * How a paragraph looks, in points: { font, hindi, size, sizeBi, left, right, first, lines, rule, align, bold, italic, under, color, labelBold, labelUnder, above, inner, tabs }.
 * What is undefined is left as it is. align: 0 left, 1 centre, 2 right, 3 justified. rule: 5 lines / 12 times the line height, 3 at least, 4 exactly.
 * color: 'auto' or 'RRGGBB'. label: the word "Subject:" in front. above: the space above the first line of a part of a letter, inner: between its lines.
 */
const look = () => ({ font: '', hindi: 'Mangal', size: 12, sizeBi: 12, left: 0, right: 0, first: 0, lines: 12, rule: 5, align: undefined, tabs: '' });

export const CM = 72 / 2.54;
export const isHead = (role) => role === 'title' || role[0] === 'h';

/** A title or heading is larger than the text. Word keeps half points. */
export const points = (size, role) => even(size * ({ title: 1.667, h1: 1.333, h2: 1.167 }[role] ?? 1) * 2) / 2;

/** Rounds as .NET does: a half goes to the even number. */
function even(n) { const r = Math.round(n); return Math.abs(n % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r; }

/** The standard page. Its values can be changed in the settings. */
export class Standard {
  constructor(s = {}) {
    Object.assign(this, { top: 2.54, bottom: 2.54, left: 2.54, right: 2.54, gap: 8, lines: 1.5, size: 12, font: 'Times New Roman', justify: true, numbers: true, headings: true });
    for (const k in this) if (typeof s[k] === typeof this[k] && s[k] === s[k]) this[k] = s[k];
    for (const k of ['top', 'bottom', 'left', 'right']) if (!(this[k] >= 0.5 && this[k] <= 10)) this[k] = 2.54;
  }

  name = '';
  wide = 595.3; high = 841.9;                                                   // the paper upright, in pt
  get head() { return this.top / 2; }                                           // how far header and footer are from its edge, in cm
  get foot() { return this.bottom / 2; }

  /** The look of a title, h1, h2, h3, body, list, table, or of a part of a letter. */
  of(role) {
    const k = look(), head = isHead(role);
    k.font = this.font; k.size = k.sizeBi = points(this.size, role); k.lines = 12 * this.lines;
    k.align = role === 'title' ? 1 : this.justify && !head ? 3 : 0;
    if (head) { k.bold = true; k.color = 'auto'; }
    if (isPart(role)) { k.bold = k.italic = k.under = k.labelBold = k.labelUnder = false; k.color = 'auto'; }
    return k;
  }

  /** The space between a paragraph and the next one. */
  between() { return this.gap; }
}

// ---------- fonts ----------
/** Kruti Dev and its like draw Hindi letters in place of English ones, so in another font the same text would be nonsense. */
export const isOldHindi = (font) => /kruti|devlys|chanakya|shusha|shivaji|krishna|aps-|agra|amar ujala|bhaskar/i.test(font);

/** A font in which the letters are not words: old Hindi, symbols, computer code. */
export const isForeign = (font) => isOldHindi(font) || R.special.test(font);

/** "kruti" for Kruti Dev 010 and its like: fonts of one family draw the same letters. */
export const family = (font) => /^[A-Za-z]*/.exec(font)[0].toLowerCase();

const common = new Set(R.common.split('|').filter(Boolean));

/** Whether text in this font reads the same in the standard font: it is an ordinary text font, or its letters are words. In an old Hindi font only a few are, by chance. */
export function isReplaceable(font, text) {
  if (common.has(font.toLowerCase())) return true;
  if (font === '' || isForeign(font)) return false;
  const n = (text.match(every(R.words)) ?? []).length;
  return n > 0 && n * 25 >= words(text);
}

// ---------- what each paragraph is ----------
/** The same roles, with the parts of a letter in the place of plain text. */
export const withParts = (roles, parts) => roles.map((r, i) => parts[i] !== '' && r !== 'table' && r !== 'toc' && r !== 'drop' ? parts[i] : r);

/** Whether a plain line is a heading, judged by itself and the text after it. p: { text, bold() } */
function guess(p, next, intoTable, first) {
  const t = p.text.trim();
  next = next.trim();
  if (t === '' || t.length > 80 || words(t) > 12 || t.includes('\n') || R.end.test(t) || R.letter.test(t) || next === '' && !intoTable) return 'body';
  const d = R.dec.exec(t);
  if (d) return d[1].split('.').length > 2 ? 'h3' : 'h2';
  if (R.num.test(t)) return next.length > 80 && !R.num.test(next) || R.dec.test(next) ? 'h1' : 'body';
  if (R.chapter.test(t)) return 'h1';
  if (first && (next.length > 80 || R.num.test(next) || R.chapter.test(next))) return 'title';
  if (R.capital.test(t) && t === t.toUpperCase()) return 'h1';
  return p.bold() ? 'h2' : 'body';
}

/**
 * What each of these paragraphs is: title, h1-h3, body, list, table, toc, or drop for an empty one used as spacing.
 * p: { text, font, role, list, table, toc, keep, bold() }; role: title, h1, h2, h3 when Word already says so; keep: empty, but holds a picture, break or field.
 * top: the first one is the first of the document, so it can be the title. level: they stand on their own, so their highest heading is level 1.
 */
export function roles(ps, find, top, level) {
  if (ps.some((p) => p.role[0] === 'h')) find = false;                          // the document has headings of its own
  const after = Array(ps.length);
  let next = '', first = -1;
  for (let i = ps.length - 1; i >= 0; i--) { after[i] = next; if (!ps[i].table && ps[i].text.trim() !== '') { next = ps[i].text; first = i; } }
  const roles = ps.map((p, i) => p.table ? 'table' : p.toc ? 'toc' : p.text.trim() === '' ? p.keep || ps.length === 1 ? 'body' : 'drop'         // alone: made above the first line, to write there
    : p.role !== '' ? p.role : p.list ? 'list' : find && !isOldHindi(p.font) ? guess(p, after[i], ps[i + 1]?.table ?? false, top && i === first) : 'body');
  return find && level && !roles.includes('h1') ? roles.map((r) => r === 'h2' ? 'h1' : r === 'h3' ? 'h2' : r) : roles;
}
