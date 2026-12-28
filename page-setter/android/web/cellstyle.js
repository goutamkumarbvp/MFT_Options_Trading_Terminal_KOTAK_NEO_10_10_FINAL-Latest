// How the cells of an Excel file look: styles.xml. A cell has the number of one of its formats. What is changed gets a new one; those of the file stay as they are.
import { BUILT, isDate } from './numbers.js';
import { encode } from './xml.js';

const PALETTE = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ');
const THEME = 'FFFFFF 000000 EEECE1 1F497D 4F81BD C0504D 9BBB59 8064A2 4BACC6 F79646 0000FF 800080'.split(' ');
const LINES = { thin: '1px solid', hair: '1px dotted', dotted: '1px dotted', dashed: '1px dashed', dashDot: '1px dashed', dashDotDot: '1px dashed', medium: '2px solid', mediumDashed: '2px dashed', mediumDashDot: '2px dashed', mediumDashDotDot: '2px dashed', slantDashDot: '2px dashed', thick: '3px solid', double: '3px double' };
const FONT = ['b', 'i', 'strike', 'condense', 'extend', 'outline', 'shadow', 'u', 'vertAlign', 'sz', 'color', 'name', 'family', 'charset', 'scheme'];           // in this order Excel writes them
const PX = 1.26;                                                                // of a pt: Excel on a screen draws letters a little narrower than a printer, and columns are as wide as that
const PARTS = ['fonts', 'fills', 'borders', 'cellXfs'];
const DIGIT = { calibri: 0.507, 'calibri light': 0.507, arial: 0.556, helvetica: 0.556, 'times new roman': 0.5, cambria: 0.554, verdana: 0.636, tahoma: 0.546, 'segoe ui': 0.539, 'courier new': 0.6 };          // how wide one is, in a font of size 1

/** The twelve colours of a theme, in the order in which cells count them. */
export function themeOf(root) {
  const all = root?.deep('a:clrScheme')[0]?.kids.map((e) => e.kids[0]?.get('lastClr') ?? e.kids[0]?.get('val') ?? '000000');
  return all?.length > 11 ? [all[1], all[0], all[3], all[2], ...all.slice(4)] : THEME;
}

/** A colour, lighter (tint above 0) or darker. */
function tinted(rgb, tint) {
  if (!tint) return rgb;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(rgb.slice(i, i + 2), 16) / 255), most = Math.max(r, g, b), least = Math.min(r, g, b), l = (most + least) / 2, to = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint, d = most - least, s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), c = (1 - Math.abs(2 * to - 1)) * s;
  return [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, d === 0 ? to : to + (v - l) / d * c)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const yes = (e) => e !== undefined && !/^(0|false|none)$/.test(e.get('val') ?? '1');
const partsOf = (e) => { const all = {}; for (const k of e?.kids ?? []) all[k.name] = k.xml; return all; };

export class CellStyles {
  numbers = new Map(Object.entries(BUILT).map(([n, code]) => [+n, code])); own = new Set(); looks = new Map(); known = new Map(); changed = false;

  /** root: of styles.xml; theme: its colours. */
  constructor(root, theme = THEME) {
    this.root = root; this.theme = theme;
    this.palette = root.one('colors', 'indexedColors')?.all('rgbColor').map((e) => e.get('rgb').slice(-6)) ?? [...PALETTE.slice(0, 8), ...PALETTE];
    for (const e of root.one('numFmts')?.all('numFmt') ?? []) { this.numbers.set(+e.get('numFmtId'), e.get('formatCode') ?? 'General'); this.own.add(+e.get('numFmtId')); }
    [this.fonts, this.fills, this.borders] = PARTS.map((name, i) => i < 3 ? (root.one(name)?.kids ?? []).map((e) => ({ xml: e.xml, e })) : []);
    if (!this.fonts.length) this.fonts.push({ xml: '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>' });
    this.all = (root.one('cellXfs')?.all('xf') ?? []).map((e) => {
      const n = (name) => +(e.get(name) ?? 0), a = e.one('alignment'), align = {};
      for (const k of ['horizontal', 'vertical', 'textRotation', 'wrapText', 'indent', 'relativeIndent', 'justifyLastLine', 'shrinkToFit', 'readingOrder']) if (a?.get(k) !== undefined) align[k] = a.get(k);
      return { number: n('numFmtId'), font: n('fontId'), fill: n('fillId'), border: n('borderId'), base: n('xfId'), align, guard: e.one('protection')?.xml ?? '', quote: e.get('quotePrefix') === '1', xml: e.xml };
    });
    if (!this.all.length) this.all.push({ number: 0, font: 0, fill: 0, border: 0, base: 0, align: {}, guard: '', quote: false });
  }

  color(e) {
    if (!e || e.get('auto') === '1') return;
    const tint = +(e.get('tint') ?? 0), index = +(e.get('indexed') ?? -1), rgb = e.get('rgb')?.slice(-6) ?? (e.get('theme') !== undefined ? this.theme[+e.get('theme')] : index >= 0 && index < 64 ? this.palette[index] : undefined);
    return rgb && tinted(rgb, tint);
  }

  /** What is in a font: { name, size, bold, italic, under, strike, up, color }. */
  font(n) {
    const f = this.fonts[n] ?? this.fonts[0], e = f.e;
    return f.look ??= e ? { name: e.one('name')?.get('val') ?? 'Calibri', size: +(e.one('sz')?.get('val') ?? 11), bold: yes(e.one('b')), italic: yes(e.one('i')), strike: yes(e.one('strike')), under: e.one('u') ? e.one('u').get('val') ?? 'single' : '', up: e.one('vertAlign')?.get('val'), color: this.color(e.one('color')) } : { name: 'Calibri', size: 11, under: '', ...f.made };
  }

  /** How wide a digit of the usual font is, in px: by that Excel counts how wide columns are. */
  get digit() { const { name, size } = this.font(this.all[0].font); return Math.max(1, Math.round((DIGIT[name.toLowerCase()] ?? 0.507) * size * PX)); }

  /** How a cell with this format looks: { code, date, font, css, back, lines: of its four sides, side, high, wrap, indent, quote: a text stays one, open: it may be written in though the sheet is protected }. */
  look(n) {
    let k = this.looks.get(n);
    if (k) return k;
    const x = this.all[n] ?? this.all[0], font = this.font(x.font), fill = this.fills[x.fill], border = this.borders[x.border], { align } = x, code = this.numbers.get(x.number) ?? 'General', turn = +(align.textRotation ?? 0);
    const pattern = fill?.e?.one('patternFill'), kind = pattern?.get('patternType') ?? 'none', back = fill?.back ?? (kind === 'none' ? undefined : kind === 'solid' ? this.color(pattern.one('fgColor')) : kind === 'gray125' || kind === 'gray0625' ? 'F2F2F2' : this.color(pattern?.one('bgColor')) ?? this.color(pattern?.one('fgColor')) ?? 'D9D9D9') ?? this.color(fill?.e?.one('gradientFill')?.all('stop')[0]?.one('color'));
    const line = (side) => { const e = border?.e?.one(side), kind = LINES[e?.get('style')]; return border?.made ? '1px solid #000' : kind && `${kind} #${this.color(e.one('color')) ?? '000'}`; };
    k = {
      code, date: isDate(code), font, back, lines: [line('left') ?? line('start'), line('top'), line('right') ?? line('end'), line('bottom')], side: align.horizontal ?? 'general', high: align.vertical ?? 'bottom', wrap: align.wrapText === '1' || align.wrapText === 'true' || align.horizontal === 'justify' || align.vertical === 'justify', indent: +(align.indent ?? 0), quote: x.quote,
      turn: turn === 255 ? 255 : turn > 90 ? turn - 90 : -turn, open: /locked="(0|false)"/.test(x.guard),
      css: `font:${font.italic ? 'italic ' : ''}${font.bold ? '700 ' : ''}calc(${Math.round((font.up ? font.size * 0.7 : font.size) * PX * 100) / 100}px * var(--z))/1.2 "${font.name.replace(/["\\]/g, '')}",Calibri,sans-serif${font.under || font.strike ? `;text-decoration:${font.under ? 'underline ' : ''}${font.strike ? 'line-through' : ''}${/^double/.test(font.under) ? ' double' : ''}` : ''}${font.color ? ';color:#' + font.color : ''}`,
    };
    this.looks.set(n, k);
    return k;
  }

  /**
   * The number of the format that is like this one but for what is changed: { code, bold, italic, under, strike, size, name, color, back, lines: true for all four sides or false for none, side, high, wrap, quote: a text stays one }.
   * A color or back that is null is taken away.
   */
  like(n, change) {
    const x = this.all[n] ?? this.all[0], to = { ...x, align: { ...x.align } };
    delete to.xml;
    if (change.code !== undefined && (this.numbers.get(x.number) ?? 'General') !== change.code) {
      to.number = [...this.numbers].find(([k, c]) => c === change.code && (k < 5 || k > 8) && (k < 14 || k > 36 || k === 49))?.[0] ?? (() => { const k = Math.max(163, ...this.numbers.keys()) + 1; this.numbers.set(k, change.code); this.own.add(k); return k; })();
    }
    if (['bold', 'italic', 'under', 'strike', 'size', 'name', 'color'].some((k) => k in change)) {
      const old = this.fonts[x.font] ?? this.fonts[0], parts = { ...old.parts ?? partsOf(old.e) }, flag = (name, tag) => { if (change[name] !== undefined) if (change[name]) parts[tag] = `<${tag}/>`; else delete parts[tag]; };
      flag('bold', 'b'); flag('italic', 'i'); flag('strike', 'strike'); flag('under', 'u');
      if (change.size) parts.sz = `<sz val="${change.size}"/>`;
      if (change.name) { parts.name = `<name val="${encode(change.name)}"/>`; delete parts.scheme; delete parts.family; delete parts.charset; }
      if (change.color !== undefined) if (change.color === null) delete parts.color; else parts.color = `<color rgb="FF${change.color}"/>`;
      parts.sz ??= '<sz val="11"/>'; parts.name ??= '<name val="Calibri"/>';
      const now = { ...this.font(x.font) };
      for (const k of ['bold', 'italic', 'strike', 'size', 'name']) if (change[k] !== undefined) now[k] = change[k];
      if (change.under !== undefined) now.under = change.under ? 'single' : '';
      if (change.color !== undefined) now.color = change.color ?? undefined;
      to.font = this.put(this.fonts, `<font>${FONT.map((k) => parts[k] ?? '').join('')}</font>`, { parts, look: now });
    }
    if (change.back !== undefined) to.fill = change.back === null ? 0 : this.put(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${change.back}"/><bgColor indexed="64"/></patternFill></fill>`, { back: change.back });
    if (change.lines !== undefined) to.border = change.lines ? this.put(this.borders, `<border>${['left', 'right', 'top', 'bottom'].map((s) => `<${s} style="thin"><color auto="1"/></${s}>`).join('')}<diagonal/></border>`, { made: true }) : 0;
    if (change.quote !== undefined) to.quote = change.quote;
    const set = (key, name) => { if (change[key] !== undefined) if (change[key]) to.align[name] = change[key] === true ? '1' : change[key]; else delete to.align[name]; };
    set('side', 'horizontal'); set('high', 'vertical'); set('wrap', 'wrapText');
    const key = JSON.stringify([to.number, to.font, to.fill, to.border, to.base, to.align, to.guard, to.quote]);
    if (!this.known.size) this.all.forEach((f, i) => { const k = JSON.stringify([f.number, f.font, f.fill, f.border, f.base, f.align, f.guard, f.quote]); if (!this.known.has(k)) this.known.set(k, i); });
    if (!this.known.has(key)) { this.known.set(key, this.all.length); this.all.push(to); this.changed = true; }
    return this.known.get(key);
  }

  put(list, xml, more) { const i = list.findIndex((f) => f.xml === xml); return i >= 0 ? i : list.push({ xml, ...more }) - 1; }

  /** The text of styles.xml with the new formats. */
  write() {
    const xf = (x) => x.xml ?? `<xf numFmtId="${x.number}" fontId="${x.font}" fillId="${x.fill}" borderId="${x.border}" xfId="${x.base}"${x.quote ? ' quotePrefix="1"' : ''}${x.number ? ' applyNumberFormat="1"' : ''}${x.font ? ' applyFont="1"' : ''}${x.fill ? ' applyFill="1"' : ''}${x.border ? ' applyBorder="1"' : ''}${Object.keys(x.align).length ? ' applyAlignment="1"' : ''}${x.guard ? ' applyProtection="1"' : ''}${Object.keys(x.align).length || x.guard ? `>${Object.keys(x.align).length ? `<alignment${Object.entries(x.align).map(([k, v]) => ` ${k}="${encode(v)}"`).join('')}/>` : ''}${x.guard}</xf>` : '/>'}`;
    const lists = { fonts: this.fonts.map((f) => f.xml), fills: this.fills.map((f) => f.xml), borders: this.borders.map((f) => f.xml), cellXfs: this.all.map(xf) }, codes = this.own.size ? `<numFmts count="${this.own.size}">${[...this.own].map((n) => `<numFmt numFmtId="${n}" formatCode="${encode(this.numbers.get(n))}"/>`).join('')}</numFmts>` : '';
    const { root } = this, list = (name) => `<${name} count="${lists[name].length}">${lists[name].join('')}</${name}>`;
    let out = root.source.slice(0, root.open), numbered = false;
    for (const e of root.kids) {
      if (!numbered) { numbered = true; out += codes; }
      if (e.name !== 'numFmts') out += e.name in lists ? list(e.name) : e.xml;
    }
    return out + root.source.slice(root.shut);
  }
}

export const BLANK = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
