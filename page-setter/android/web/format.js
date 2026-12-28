// How paragraphs and letters look: as a Word file keeps it, as numbers, and as a page shows it.
import { parse } from './xml.js';

/** Word wants the parts of a format in this order. */
const order = {
  p: 'pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange'.split(' '),
  r: 'rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath'.split(' '),
  s: 'footnotePr endnotePr type pgSz pgMar paperSrc pgBorders lnNumType pgNumType cols formProt vAlign noEndnote titlePg textDirection bidi rtlGutter docGrid printerSettings sectPrChange'.split(' '),
  c: 'cnfStyle tcW gridSpan hMerge vMerge tcBorders shd noWrap tcMar textDirection tcFitText vAlign hideMark'.split(' '),
  t: 'tblStyle tblpPr tblOverlap bidiVisual tblStyleRowBandSize tblStyleColBandSize tblW jc tblCellSpacing tblInd tblBorders shd tblLayout tblCellMar tblLook tblCaption tblDescription tblPrChange'.split(' '),
};

/** The parts of a w:pPr, w:rPr, w:sectPr, w:tcPr or w:tblPr: { spacing: '<w:spacing .../>', ... }. */
export const partsOf = (e) => Object.fromEntries((e?.kids ?? []).map((k) => [k.name.replace(/^w:/, ''), k.xml]));

/** The same as XML again, without the element around them. kind: p paragraph, r letters, s section, c cell, t table. */
export function join(kind, parts) {
  const all = order[kind];
  return all.map((n) => parts[n] ?? '').join('') + Object.keys(parts).filter((n) => !all.includes(n)).map((n) => parts[n]).join('');
}

/** An attribute of a part, or undefined. */
export function attribute(xml, name) {
  const i = xml === undefined ? -1 : xml.indexOf(` w:${name}="`);
  return i < 0 ? undefined : xml.slice(i + name.length + 5, xml.indexOf('"', i + name.length + 5));
}

const on = (xml) => xml === undefined ? undefined : !['0', 'false', 'off', 'none'].includes(attribute(xml, 'val'));
const twips = (xml, ...names) => { for (const n of names) { const v = parseFloat(attribute(xml, n)); if (v === v) return v / 20; } };
const color = (v) => /^[0-9a-fA-F]{6}$/.test(v ?? '') ? v.toUpperCase() : v === undefined ? undefined : 'auto';
const sides = ['left', 'center', 'right', 'justify'];
const set = (o) => { for (const k in o) if (o[k] === undefined) delete o[k]; return o; };

/** Line and colour of a border, for the page. */
export const border = (e) => { const v = e?.get('w:val'); return v === undefined ? undefined : v === 'nil' || v === 'none' ? '0' : `${Math.max(0.5, (+e.get('w:sz') || 4) / 8)}pt ${{ dashed: 'dashed', dotted: 'dotted', double: 'double', dashSmallGap: 'dashed', dotDash: 'dashed', triple: 'double' }[v] ?? 'solid'} ${color(e.get('w:color')) === 'auto' || !e.get('w:color') ? '#000' : '#' + e.get('w:color')}`; };

/**
 * A paragraph in numbers, in pt; what is not said there is undefined. align: 0 left, 1 centre, 2 right, 3 justified; rule and lines: 5 and 12 for each line,
 * 3 at least, 4 exactly; outline: the level of a heading, from 1; num: { id, level } of its list.
 */
export function paragraph(parts) {
  const { spacing: s, ind, jc, numPr, tabs, pBdr } = parts, line = twips(s, 'line'), rule = attribute(s, 'lineRule'), hanging = twips(ind, 'hanging'), side = attribute(jc, 'val');
  const edge = pBdr && parse(pBdr), num = numPr && { id: +(attribute(numPr.slice(numPr.indexOf('<w:numId')), 'val') ?? NaN), level: +(attribute(numPr.slice(numPr.indexOf('<w:ilvl')), 'val') ?? 0) }, level = +attribute(parts.outlineLvl, 'val');
  return set({
    before: on(s) && attribute(s, 'beforeAutospacing') === '1' ? 14 : twips(s, 'before'), after: on(s) && attribute(s, 'afterAutospacing') === '1' ? 14 : twips(s, 'after'),
    lines: line && Math.abs(line), rule: line && (rule === 'exact' ? 4 : rule === 'atLeast' ? 3 : 5),
    left: twips(ind, 'left', 'start'), right: twips(ind, 'right', 'end'), first: hanging === undefined ? twips(ind, 'firstLine') : -hanging,
    align: side && ({ center: 1, right: 2, end: 2, both: 3, distribute: 3 }[side] ?? 0),
    keepNext: on(parts.keepNext), keepLines: on(parts.keepLines), breakBefore: on(parts.pageBreakBefore), widow: on(parts.widowControl), same: on(parts.contextualSpacing), rtl: on(parts.bidi),
    outline: level === level ? level > 8 ? 0 : level + 1 : undefined, num: num && num.id === num.id ? num : undefined,
    shade: parts.shd && color(attribute(parts.shd, 'fill')), border: edge && ['top', 'right', 'bottom', 'left'].map((n) => border(edge.one('w:' + n)) ?? '0'),
    tabs: tabs && parse(tabs).kids.map((t) => ({ at: twips(t.xml, 'pos'), side: t.get('w:val'), leader: t.get('w:leader') })),
  });
}

/** Letters in numbers, in pt. font: for English letters, hindi: for Hindi ones; color: 'auto' or RRGGBB; up: 1 raised, -1 lowered. theme: the fonts that the theme names stand for. */
export function letters(parts, theme = {}) {
  const { rFonts: f, u, vertAlign } = parts, half = (xml) => { const v = parseFloat(attribute(xml, 'val')); return v === v ? v / 2 : undefined; }, line = attribute(u, 'val'), up = attribute(vertAlign, 'val');
  return set({
    font: theme[attribute(f, 'asciiTheme')] ?? attribute(f, 'ascii') ?? attribute(f, 'hAnsi'), hindi: theme[attribute(f, 'cstheme')] ?? attribute(f, 'cs'),
    size: half(parts.sz), sizeBi: half(parts.szCs), bold: on(parts.b), italic: on(parts.i), strike: on(parts.strike) ?? on(parts.dstrike), caps: on(parts.caps), small: on(parts.smallCaps), hidden: on(parts.vanish),
    under: line === undefined ? undefined : line !== 'none', line, color: color(attribute(parts.color, 'val')), mark: attribute(parts.highlight, 'val'), shade: parts.shd && color(attribute(parts.shd, 'fill')),
    up: up && { superscript: 1, subscript: -1 }[up] || undefined, apart: twips(parts.spacing, 'val'), raise: half(parts.position),
  });
}

// ---------- for the page ----------
const markers = { black: '#000', blue: '#00f', cyan: '#0ff', green: '#0f0', magenta: '#f0f', red: '#f00', yellow: '#ff0', white: '#fff', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', none: 'transparent' };
const high = [[/calibri|carlito/i, 1.22], [/cambria|caladea/i, 1.17], [/courier|cousine/i, 1.133], [/verdana|tahoma|segoe/i, 1.21], [/georgia/i, 1.136], [/mangal/i, 1.68], [/nirmala|kokila|aparajita|utsaah/i, 1.33]];

/** How high one line of a font is, for each pt of its size. */
export const lineOf = (font = '') => high.find(([re]) => re.test(font))?.[1] ?? 1.15;

/** What the end of a page does not cut in two. */
const SOLID = 'display:flow-root;width:calc(100% - var(--l) - var(--r) - var(--a) - var(--z))';

const quoted = (font) => `"${font.replace(/["\\;{}<>]/g, '')}"`;

/** The CSS for letters. */
export function lettersCss(r) {
  const s = [];
  if (r.font) s.push(`font-family:${quoted(r.font)},${/arial|calibri|sans|verdana|tahoma|segoe|helvet|roboto|nirmala/i.test(r.font) ? 'sans-serif' : /courier|consol|mono/i.test(r.font) ? 'monospace' : 'serif'}`);
  if (r.size) s.push(`font-size:${r.size}pt`);
  if (r.bold !== undefined) s.push(`font-weight:${r.bold ? 'bold' : 'normal'}`);
  if (r.italic !== undefined) s.push(`font-style:${r.italic ? 'italic' : 'normal'}`);
  if (r.under || r.strike) s.push(`text-decoration:${r.under ? 'underline' : ''} ${r.strike ? 'line-through' : ''}${{ double: ' double', dotted: ' dotted', dash: ' dashed', wave: ' wavy' }[r.line] ?? ''}`);
  if (r.color) s.push(`color:${r.color === 'auto' ? '#000' : '#' + r.color}`);
  const back = r.mark ? markers[r.mark] : r.shade && (r.shade === 'auto' ? 'transparent' : '#' + r.shade);
  if (back) s.push(`background-color:${back}`);
  if (r.caps !== undefined) s.push(`text-transform:${r.caps ? 'uppercase' : 'none'}`);
  if (r.small !== undefined) s.push(`font-variant-caps:${r.small ? 'small-caps' : 'normal'}`);
  if (r.apart !== undefined) s.push(`letter-spacing:${r.apart}pt`);
  if (r.raise) s.push(`position:relative;top:${-r.raise}pt`);
  if (r.hidden) s.push('display:none');
  return s.join(';');
}

/** The CSS for a paragraph. --a and --z are its indents left and right (the margins of the page come to them, in style.css), --h is how high one line of its font is. */
export function paragraphCss(p) {
  const s = [];
  if (p.align !== undefined) s.push(`text-align:${sides[p.align]}`);
  if (p.before !== undefined) s.push(`padding-top:${p.before}pt`);              // not a margin: Word adds the space below one paragraph and the space above the next
  if (p.after !== undefined) s.push(`margin-bottom:${p.after}pt`);
  if (p.left !== undefined) s.push(`--a:${p.left}pt`);
  if (p.right !== undefined) s.push(`--z:${p.right}pt`);
  if (p.first !== undefined) s.push(`text-indent:${p.first}pt`);
  if (p.lines) s.push(`line-height:${p.rule === 4 ? p.lines + 'pt' : p.rule === 3 ? `max(${p.lines}pt,calc(var(--h)*1em))` : `calc(var(--h)*${Math.round(p.lines / 12 * 1000) / 1000})`}`);
  if (p.shade) s.push(`background-color:${p.shade === 'auto' ? 'transparent' : '#' + p.shade}`);
  if (p.border) s.push(...['top', 'right', 'bottom', 'left'].map((n, i) => `border-${n}:${p.border[i]}`));
  if (p.border?.some((b) => b !== '0') || p.shade && p.shade !== 'auto') s.push(SOLID);
  if (p.rtl) s.push('direction:rtl');
  return s.join(';');
}

/** The different formats in a document, by number: a paragraph or a piece of text only carries that number. 0: none of its own. */
export class Formats {
  /** kind: p or r; look(parts): the same in numbers; change(parts, what, style): the parts with something changed. */
  constructor(kind, look, change, css) {
    Object.assign(this, { kind, look, alter: change, css, list: [{ parts: {}, xml: '', look: {} }], numbers: new Map([['', 0]]), changes: new WeakMap() });
  }

  /** The number of these parts. */
  of(parts) {
    const xml = join(this.kind, parts);
    let n = this.numbers.get(xml);
    if (n === undefined) {
      n = this.list.length;
      this.numbers.set(xml, n); this.list.push({ parts, xml, look: this.look(parts) });
      this.added?.(n);
    }
    return n;
  }

  get(n) { return this.list[n] ?? this.list[0]; }

  /** The number of a format with something changed. style: an object with what the style says, always the same one for a style. */
  change(n, what, style) {
    let known = this.changes.get(style);
    if (!known) this.changes.set(style, known = new Map());
    const key = n + JSON.stringify(what);
    let m = known.get(key);
    if (m === undefined) known.set(key, m = this.of(this.alter(this.get(n).parts, what, style)));
    return m;
  }
}
