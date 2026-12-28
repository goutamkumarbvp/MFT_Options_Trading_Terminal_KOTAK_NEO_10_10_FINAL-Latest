// Changes how something looks: gives the parts of a Word format for what is wanted. What the style says anyway is not said once more, so that a later change of the style is seen.
import { attribute, letters, paragraph } from './format.js';
import { encode } from './xml.js';

const sides = ['left', 'center', 'right', 'both'], rules = { 3: 'atLeast', 4: 'exact', 5: 'auto' };
const twips = (pt) => Math.round(pt * 20), near = (a, b) => Math.abs(a - b) < 0.03;

/** Puts parts into a copy of others, or takes them away. */
function putter(parts) { const all = { ...parts }; return [all, (name, xml) => { if (xml) all[name] = xml; else delete all[name]; }]; }

/** Something that is on or off. */
const flag = (name, want, usual) => want === (usual ?? false) ? '' : want ? `<w:${name}/>` : `<w:${name} w:val="0"/>`;

/**
 * A w:pPr with something changed. what: { align, before, after, lines, rule, left, right, first, keepNext, keepLines, breakBefore, same, tabs } as paragraph() has them;
 * bare: no background and no border. style: what the style of the paragraph says.
 */
export function lines(parts, what, style = {}) {
  const [all, put] = putter(parts), own = paragraph(parts), of = (n) => what[n] ?? own[n], says = (...names) => names.some((n) => what[n] !== undefined);
  const part = (n, name) => of(n) === undefined || near(of(n), style[n]) ? '' : ` w:${name}="${twips(of(n))}"`;
  if (says('align')) put('jc', what.align !== style.align && `<w:jc w:val="${sides[what.align]}"/>`);
  if (says('before', 'after', 'lines', 'rule')) {
    const high = of('lines'), rule = of('rule') ?? 5, line = high === undefined || near(high, style.lines) && rule === style.rule ? '' : ` w:line="${twips(high)}" w:lineRule="${rules[rule]}"`, xml = part('before', 'before') + part('after', 'after') + line;
    put('spacing', xml && `<w:spacing${xml}/>`);
  }
  if (says('left', 'right', 'first')) {
    const first = of('first'), xml = part('left', 'left') + part('right', 'right') + (first === undefined || near(first, style.first) ? '' : ` w:${first < 0 ? 'hanging' : 'firstLine'}="${twips(Math.abs(first))}"`);
    put('ind', xml && `<w:ind${xml}/>`);
  }
  for (const [n, name] of [['keepNext', 'keepNext'], ['keepLines', 'keepLines'], ['breakBefore', 'pageBreakBefore'], ['same', 'contextualSpacing']]) if (says(n)) put(name, flag(name, what[n], style[n]));
  if (says('tabs')) {
    const old = (style.tabs ?? []).filter((t) => t.side !== 'clear' && !what.tabs.some((n) => near(n.at, t.at))).map((t) => ({ at: t.at, side: 'clear' }));
    const xml = [...old, ...what.tabs].sort((a, b) => a.at - b.at).map((t) => `<w:tab w:val="${t.side}"${t.leader && t.leader !== 'none' ? ` w:leader="${t.leader}"` : ''} w:pos="${twips(t.at)}"/>`).join('');
    put('tabs', xml && `<w:tabs>${xml}</w:tabs>`);
  }
  if (what.bare) {
    put('shd', style.shade && style.shade !== 'auto' && '<w:shd w:val="clear" w:color="auto" w:fill="auto"/>');
    put('pBdr', style.border?.some((b) => b !== '0') && `<w:pBdr>${['top', 'left', 'bottom', 'right'].map((s) => `<w:${s} w:val="nil"/>`).join('')}</w:pBdr>`);
  }
  return all;
}

/**
 * A w:rPr with something changed. what: { font, hindi, size, sizeBi, color, mark, bold, italic, under, strike, apart } as letters() has them; bare: no background;
 * clear: nothing of its own at all. style: what the style of the paragraph says.
 */
export function ink(parts, what, style = {}) {
  const [all, put] = putter(what.clear ? {} : parts), own = letters(parts), says = (n) => what[n] !== undefined;
  if (says('font') || says('hindi')) {
    const old = parts.rFonts, keep = (...names) => names.map((n) => { const v = attribute(old, n); return v === undefined ? '' : ` w:${n}="${v}"`; }).join(''), to = (n, ...names) => what[n] === style[n] ? '' : names.map((x) => ` w:${x}="${encode(what[n])}"`).join('');
    const xml = (says('font') ? to('font', 'ascii', 'hAnsi') : keep('ascii', 'hAnsi', 'asciiTheme', 'hAnsiTheme')) + (says('hindi') ? to('hindi', 'cs') : keep('cs', 'cstheme'));
    put('rFonts', xml && `<w:rFonts${xml}/>`);
  }
  const size = (n, name) => { if (says(n)) put(name, !near(what[n], style[n]) && `<w:${name} w:val="${Math.round(what[n] * 2)}"/>`); };
  size('size', 'sz'); size('sizeBi', 'szCs');
  for (const [n, name] of [['bold', 'b'], ['italic', 'i']]) if (says(n)) { put(name, flag(name, what[n], style[n])); put(name + 'Cs', flag(name + 'Cs', what[n], style[n])); }
  if (says('strike')) { put('strike', flag('strike', what.strike, style.strike)); put('dstrike'); }
  if (says('under')) put('u', what.under === (style.under ?? false) ? '' : `<w:u w:val="${what.under ? own.under ? own.line : 'single' : 'none'}"/>`);
  if (says('color')) put('color', what.color !== (style.color ?? 'auto') && `<w:color w:val="${what.color}"/>`);
  if (says('mark')) put('highlight', what.mark !== 'none' && `<w:highlight w:val="${what.mark}"/>`);
  if (says('apart')) put('spacing', !near(what.apart, style.apart ?? 0) && `<w:spacing w:val="${twips(what.apart)}"/>`);
  if (what.bare) { put('highlight'); put('shd', style.shade && style.shade !== 'auto' && '<w:shd w:val="clear" w:color="auto" w:fill="auto"/>'); }
  return all;
}

/** A section with another page. what: { wide, high } in pt, { top, bottom, left, right, head, foot } in cm, first: the first page has a header of its own. The same one when nothing is different. */
export function paper(section, what) {
  if (Object.entries(what).every(([k, v]) => typeof v === 'boolean' ? section[k] === v : Math.abs(section[k] - v) < 0.002)) return section;
  const { xml, ...s } = { ...section, ...what }, cm = (n) => Math.round(n / 2.54 * 1440), parts = { ...s.parts };
  parts.pgSz = `<w:pgSz w:w="${twips(s.wide)}" w:h="${twips(s.high)}"${s.wide > s.high ? ' w:orient="landscape"' : ''}/>`;
  parts.pgMar = `<w:pgMar w:top="${cm(s.top)}" w:right="${cm(s.right)}" w:bottom="${cm(s.bottom)}" w:left="${cm(s.left)}" w:header="${cm(s.head)}" w:footer="${cm(s.foot)}" w:gutter="0"/>`;
  delete parts.docGrid; delete parts.titlePg;                                   // no line grid
  if (s.first) parts.titlePg = '<w:titlePg/>';
  return { ...s, parts, edges: { ...s.edges } };
}
