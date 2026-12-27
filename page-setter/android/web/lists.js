// Bullets and numbers of lists, as a Word file defines them.
import { attribute, letters, paragraph, partsOf } from './format.js';

const signs = { '\uF0B7': '•', '\uF0A7': '▪', '\uF0D8': '➢', '\uF0FC': '✓', '\uF0FE': '☑', '\uF076': '❖', '\uF0E8': '➔', '\uF0E0': '→', '\uF06E': '■', '\uF0A8': '◻', '\uF06F': '□', '\uF0D0': '✎', '\uF02D': '-', '\uF0BE': '–', '\uF071': '❑', '\uF0F0': '⇨', '\uF0AE': '→', '\uF0C5': '⊕', '\uF0A3': '☐', '\uF0D7': '⋅', '\uF0B0': '°', '\uF0B1': '±', '\uF0B4': '×', '\uF0A2': '○', '\uF09F': '•', '\uF04A': '☺', '\uF028': '☎', '\uF02A': '✉', '\uF0FB': '✗', '\uF0FD': '☒', '\uF052': '☑', '\uF050': '✓', '\uF04F': '✗' };

/** A letter of Symbol or Wingdings, which fonts on a phone do not have, as one that they have. */
export const sign = (c) => signs[c] ?? (c >= '\uF000' && c <= '\uF0FF' ? '•' : c);

function roman(n) {
  let s = '';
  for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) for (; n >= v; n -= v) s += r;
  return s;
}

const letter = (n, first, most) => String.fromCharCode(first.charCodeAt(0) + (n - 1) % most).repeat(Math.min(9, Math.floor((n - 1) / most) + 1));
const consonants = 'कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह', vowels = 'अआइईउऊऋएऐओऔ';

/** A number as a list shows it. */
export function shown(n, format) {
  if (n < 1 && !/^decimal/.test(format)) return String(n);
  switch (format) {
    case 'lowerLetter': return letter(n, 'a', 26);
    case 'upperLetter': return letter(n, 'A', 26);
    case 'lowerRoman': return n < 5000 ? roman(n) : String(n);
    case 'upperRoman': return n < 5000 ? roman(n).toUpperCase() : String(n);
    case 'decimalZero': return String(n).padStart(2, '0');
    case 'hindiNumbers': case 'hindiCounting': return String(n).replace(/\d/g, (d) => String.fromCharCode(0x966 + +d));
    case 'hindiConsonants': return consonants[(n - 1) % consonants.length];
    case 'hindiVowels': return vowels[(n - 1) % vowels.length];
    case 'ordinal': return n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
    case 'none': return '';
    default: return String(n);
  }
}

export class Lists {
  own = new Map(); nums = new Map(); made = [];                                 // the definitions, the lists that use them, and the XML of those we have made
  used = new Set();                                                             // "list level" for all that the page has shown

  /** root: of numbering.xml, or null. */
  constructor(root, theme) {
    this.root = root; this.theme = theme;
    for (const a of root?.all('w:abstractNum') ?? []) this.own.set(+a.get('w:abstractNumId'), { levels: Object.fromEntries(a.all('w:lvl').map((l) => [+l.get('w:ilvl'), this.level(l)])), link: a.one('w:numStyleLink')?.get('w:val'), style: a.one('w:styleLink')?.get('w:val') });
    for (const a of this.own.values()) if (a.link && !a.levels[0]) a.levels = [...this.own.values()].find((o) => o.style === a.link)?.levels ?? {};
    for (const n of root?.all('w:num') ?? []) {
      const change = {}, start = {};
      for (const o of n.all('w:lvlOverride')) { const l = +o.get('w:ilvl'), v = o.one('w:startOverride')?.get('w:val'); if (o.one('w:lvl')) change[l] = this.level(o.one('w:lvl')); if (v !== undefined) start[l] = +v; }
      this.nums.set(+n.get('w:numId'), { own: +n.one('w:abstractNumId')?.get('w:val'), change, start });
    }
  }

  level(l) {
    const p = paragraph(partsOf(l.one('w:pPr'))), r = letters(partsOf(l.one('w:rPr')), this.theme), format = l.one('w:numFmt')?.get('w:val') ?? 'decimal', restart = l.one('w:lvlRestart')?.get('w:val');
    let text = l.one('w:lvlText')?.get('w:val') ?? '';
    if (format === 'bullet') text = [...text].map(sign).join('').replace(/^o$/, '◦');
    return { start: +(l.one('w:start')?.get('w:val') ?? 0), format, text, legal: l.one('w:isLgl') !== undefined, restart: restart === undefined ? undefined : +restart, after: l.one('w:suff')?.get('w:val') ?? 'tab', left: p.left, first: p.first, letters: r };
  }

  /** To be called for every item: a level of a list that is shown for the first time needs a rule of its own on the page. */
  use(id, level) { const key = id + ' ' + level; if (!this.used.has(key)) { this.used.add(key); this.shown?.(id, level); } }

  /** How a list looks on one level, or undefined. */
  of(id, level) { const n = this.nums.get(id); return n && (n.change[level] ?? this.own.get(n.own)?.levels[level]); }

  /** Counts through a document: gives the label of the next item each time. */
  counter() {
    const counts = new Map(), begun = new Set();
    return (id, level) => {
      const num = this.nums.get(id), at = this.of(id, level);
      if (!at) return '';
      let c = counts.get(num.own);
      if (!c) counts.set(num.own, c = []);
      if (num.start[level] !== undefined && !begun.has(id + ' ' + level)) { begun.add(id + ' ' + level); c[level] = num.start[level] - 1; }
      for (let l = 0; l < level; l++) c[l] ??= num.start[l] ?? this.of(id, l)?.start ?? 1;
      c[level] = c[level] === undefined ? at.start : c[level] + 1;
      for (let l = level + 1; l < 9; l++) { const r = this.of(id, l)?.restart; if (r === undefined || r !== 0 && level < r) c[l] = undefined; }
      return at.format === 'bullet' ? at.text : at.text.replace(/%([1-9])/g, (_, d) => { const l = this.of(id, d - 1); return l ? shown(c[d - 1] ?? l.start, at.legal ? 'decimal' : l.format) : ''; });
    };
  }

  /** Makes a new list. levels: for each of its levels { format, text, font, start }. Returns its number. */
  add(levels) {
    const own = Math.max(0, ...this.own.keys()) + 1, id = Math.max(0, ...this.nums.keys()) + 1;
    const xml = levels.map((l, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="${l.start ?? 1}"/><w:numFmt w:val="${l.format}"/><w:lvlText w:val="${l.text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr>${l.font ? `<w:rPr><w:rFonts w:ascii="${l.font}" w:hAnsi="${l.font}" w:hint="default"/></w:rPr>` : ''}</w:lvl>`).join('');
    const code = (Math.random() * 0x7FFFFFFF >>> 0).toString(16).toUpperCase().padStart(8, '0');
    this.made.push({ id, own: `<w:abstractNum w:abstractNumId="${own}"><w:nsid w:val="${code}"/><w:multiLevelType w:val="hybridMultilevel"/>${xml}</w:abstractNum>`, num: `<w:num w:numId="${id}"><w:abstractNumId w:val="${own}"/></w:num>` });
    this.own.set(own, { levels: Object.fromEntries(levels.map((l, i) => [i, { start: l.start ?? 1, format: l.format, text: l.format === 'bullet' ? [...l.text].map(sign).join('').replace(/^o$/, '◦') : l.text, after: 'tab', left: 36 * (i + 1), first: -18, letters: {} }])) });
    this.nums.set(id, { own, change: {}, start: {} });
    return id;
  }

  /** The new content of numbering.xml with the lists we have made that are used, or undefined when there are none. All definitions come before all lists. */
  xml(used) {
    const made = this.made.filter((m) => used.has(m.id));
    if (!made.length) return;
    const own = made.map((m) => m.own).join(''), num = made.map((m) => m.num).join('');
    if (!this.root) return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${own}${num}</w:numbering>`;
    const { source, kids } = this.root, first = this.root.one('w:num')?.from ?? kids.at(-1)?.to ?? this.root.open, last = this.root.all('w:num').at(-1)?.to ?? first;
    if (this.root.shut === this.root.open && source[this.root.open - 2] === '/') return source.slice(0, this.root.open - 2) + '>' + own + num + '</w:numbering>';
    return source.slice(0, first) + own + source.slice(first, last) + num + source.slice(last);
  }
}

/** The levels of a list with bullets, or with numbers in English or Hindi digits. */
export const bullets = () => Array.from({ length: 9 }, (_, i) => ({ format: 'bullet', text: ['\uF0B7', 'o', '\uF0A7'][i % 3], font: ['Symbol', 'Courier New', 'Wingdings'][i % 3] }));
export const numbers = (start = 1, hindi = false, level = 0) => Array.from({ length: 9 }, (_, i) => ({ format: [hindi ? 'hindiNumbers' : 'decimal', 'lowerLetter', 'lowerRoman'][i % 3], text: `%${i + 1}.`, start: i === level ? start : 1 }));
