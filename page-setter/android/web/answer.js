// The AI's answer, as Markdown or as copied web page text, in blocks. The same as Answer.cs of Page Setter for Windows.
// A block: { kind: title, h1-h6, p, li, code or table, runs, level and number of a list item (0: a bullet), hindi: its number is in Hindi digits, rows: [[runs]] }
// A run: { text, link, bold, italic, strike, code, hidden, up: 1 raised, -1 lowered }
import * as R from './rules/answer.js';
import { every, first } from './text.js';

const block = (kind) => ({ kind, runs: [], level: 0, number: 0, hindi: false, rows: null });
export const textOf = (runs) => runs.map((r) => r.text).join('');
const same = (a, b) => a.link === b.link && !a.bold === !b.bold && !a.italic === !b.italic && !a.strike === !b.strike && !a.code === !b.code && (a.up ?? 0) === (b.up ?? 0);

function add(to, like, text) {
  if (text === '') return;
  const last = to[to.length - 1];
  if (last && same(last, like)) last.text += text; else to.push({ ...like, text });
}

/** The value of digits, also of Hindi ones. */
export const number = (digits) => [...digits].reduce((n, c) => 10 * n + digit(c), 0);
export function digit(c) { let n = c.charCodeAt(0); while (/\p{Nd}/u.test(String.fromCharCode(n - 1)) && n > c.charCodeAt(0) - 9) n--; return c.charCodeAt(0) - n; }

/** What stands before a list item with a number. */
export const count = (b) => (b.number + '. ').replace(/\d/g, (d) => b.hindi ? String.fromCharCode(0x966 + +d) : d);

// ---------- Markdown ----------
export const isMarkdown = (text) => R.marks.test(text);

export function markdown(text) {
  // marks for sources that ChatGPT and Gemini leave for their own pages
  text = text.replace(/【[^】]*†[^】]*】|:contentReference\[[^\]]*\](\{[^}]*\})?|\uE200[^\uE201]*\uE201|\[cite_(start|end)\]| ?\[cite:[^\]\n]*\]|\[span_\d+\]\((start|end)_span\)/g, '');
  const lines = [], links = new Map(), all = [];
  let code = false;
  for (const l of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (R.fence.test(l)) code = !code;
    const m = code ? null : R.target.exec(l);
    if (m) links.set(m[1].toLowerCase(), m[2]); else lines.push(l);
  }
  let indents = [];                                                             // of the open list items
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    let m;
    if (line.trim() === '') { i++; continue; }
    if (R.fence.test(line)) {
      const b = block('code'), t = [];
      for (i++; i < lines.length && !R.fence.test(lines[i]); i++) if (t.length || lines[i] !== '') t.push(lines[i]);
      i++;
      b.runs.push({ text: t.join('\n'), code: true }); all.push(b); continue;
    }
    if ((m = R.math.exec(line))) {                                              // a formula on lines of its own
      const close = m[1] === '$$' ? '$$' : '\\]';
      let t = line.slice(m[0].length), z = i;
      while (!t.includes(close) && ++z < lines.length) t += '\n' + lines[z];
      if (z < lines.length) {
        const b = block('p'), end = t.indexOf(close);
        formula(t.slice(0, end).trim(), {}, b.runs);
        b.runs.push(...inline(t.slice(end + 2), links));
        if (textOf(b.runs).trim() !== '') all.push(b);
        i = z + 1; continue;
      }
    }
    if (R.rule.test(line)) { i++; indents = []; continue; }
    if ((m = R.head.exec(line))) {
      const b = block('h' + Math.min(6, m[1].length));
      b.runs = inline(m[2], links).map((r) => ({ ...r, bold: false }));
      all.push(b); indents = []; i++; continue;
    }
    if (isTable(lines, i, true)) {
      const b = block('table');
      b.rows = [cells(line, links)];
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) b.rows.push(cells(lines[i], links));
      all.push(b); indents = []; continue;
    }
    if ((m = R.item.exec(line))) {
      const indent = m[1].replaceAll('\t', '    ').length;
      while (indents.length && indent < indents.at(-1)) indents.pop();
      if (!indents.length || indent > indents.at(-1) + 1) indents.push(indent);
      const b = block('li');
      b.level = Math.min(8, indents.length - 1);
      if (m[3]) { b.number = Math.max(1, number(m[3])); b.hindi = m[3][0] >= '०' && m[3][0] <= '९'; }
      let t = m[4].replaceAll('[ ] ', '☐ ').replaceAll('[x] ', '☑ ');
      for (i++; i < lines.length && isPlain(lines, i); i++) t = join(t, lines[i]);
      b.runs = inline(t, links); all.push(b);
    } else {
      const b = block('p');
      let t = quote(line);
      for (i++; i < lines.length && isPlain(lines, i); i++) t = join(t, quote(lines[i]));
      if (!/^\s/.test(line)) indents = [];
      b.runs = inline(t, links);
      if (textOf(b.runs).trim() !== '') all.push(b);
    }
  }
  return levels(all);
}

const isTable = (lines, i, dash) => lines[i].includes('|') && i + 1 < lines.length && (!dash || lines[i + 1].includes('-')) && lines[i + 1].includes('|') && R.under.test(lines[i + 1]);

const isPlain = (lines, i) => lines[i].trim() !== '' && !['item', 'head', 'rule', 'fence', 'math'].some((k) => R[k].test(lines[i])) && !isTable(lines, i, false);

const quote = (line) => line.replace(/^\s*(>\s?)+/, '');

/** ChatGPT shows every line end inside a paragraph as a line end. */
const join = (t, line) => t.replace(/[ \\]+$/, '') + '\n' + line.trim();

function cells(line, links) {
  line = line.trim();
  if (line.startsWith('|')) line = line.slice(1);
  if (line.endsWith('|') && !line.endsWith('\\|')) line = line.slice(0, -1);
  return line.split(/(?<!\\)\|/).map((c) => inline(c.trim().replaceAll('\\|', '|'), links));
}

function inline(text, links, like = {}, to = []) {
  let at = 0;
  for (const m of text.matchAll(every(R.inline))) {
    add(to, like, decode(text.slice(at, m.index)));
    at = m.index + m[0].length;
    const g = {};
    for (const k in m.groups) if (m.groups[k] !== undefined) g[k.replace(/\d$/, '')] = m.groups[k];          // text2 is text in another place
    if (g.esc !== undefined) add(to, like, m[0].slice(1));
    else if (g.br !== undefined) add(to, like, '\n');
    else if (g.code !== undefined) add(to, { ...like, code: true }, g.code);
    else if (g.math !== undefined) formula(g.math.trim(), like, to);
    else if (g.img !== undefined) add(to, like, g.img);
    else if ((g.auto ?? g.bare) !== undefined) { const link = g.auto ?? g.bare; add(to, { ...like, link }, link); }
    else if (g.text !== undefined) {
      const url = g.ref === undefined ? g.url : links.get((g.ref || g.text).toLowerCase());
      if (url === undefined) { add(to, like, decode(m[0])); continue; }
      inline(g.text, links, /^(http|mailto:)/i.test(url) ? { ...like, link: url } : like, to);
    } else if (g.both !== undefined) inline(g.both, links, { ...like, bold: true, italic: true }, to);
    else if (g.bold !== undefined) inline(g.bold, links, { ...like, bold: true }, to);
    else if (g.strike !== undefined) inline(g.strike, links, { ...like, strike: true }, to);
    else inline(g.it, links, { ...like, italic: true }, to);
  }
  add(to, like, decode(text.slice(at)));
  return to;
}

// ---------- formulas: the AI writes them in LaTeX, here they become ordinary text ----------
const signs = new Map();
{ const a = R.signs.split(' '); for (let i = 0; i < a.length; i += 2) signs.set(a[i], a[i + 1]); }
const alone = /^\s*([\w({\p{L}\p{Mn}\p{Nd}\p{Pc}]|\\(?!times|cdot|div|pm|mp|[lg]e|ne|approx|equiv|sim|R|r|to|in|q|text|end|[^\w\p{L}\p{Mn}\p{Nd}\p{Pc}]))/u;       // (4/3)πr³, not 4/3πr³
const letterOrDigit = /[\p{L}\p{Nd}]/u, letter = /\p{L}/u;

function formula(s, like, to) {
  let i = 0;
  const next = () => { const [a, z] = argument(s, i); i = z; return a; };
  const blank = () => { const t = to.length ? to.at(-1).text : ''; if (t !== '' && !/\s$/.test(t)) add(to, like, ' '); };
  const bracket = (t, on) => { if (on) add(to, like, '('); formula(t.trim(), like, to); if (on) add(to, like, ')'); };
  while (i < s.length) {
    const c = s[i];
    if (c === '^' || c === '_') {
      i++;
      const a = next().trim();
      if (a === '\\circ') add(to, like, '°'); else if (a === '\\prime') add(to, like, '′'); else formula(a, { ...like, up: c === '^' ? 1 : -1 }, to);
    } else if (c === '\\' && i + 1 < s.length) {
      const name = next().slice(1), sign = signs.get(name);
      if (name === '\\') {
        if (to.length) to.at(-1).text = to.at(-1).text.replace(/ +$/, '');
        add(to, like, '\n');
        if (s[i] === '[' && s.indexOf(']', i) > 0) i = s.indexOf(']', i) + 1;
        while (i < s.length && /\s/.test(s[i])) i++;
      } else if (name.endsWith('frac')) {
        const a = next().trim(), b = next().trim(), all = !like.up && alone.test(s.slice(i));
        if (all) add(to, like, '(');
        bracket(a, !R.single.test(a) && !/^[\p{L}\p{Mn}\p{Nd}\p{Pc}.^{}]+$/u.test(a)); add(to, like, '/'); bracket(b, !R.single.test(b));
        if (all) add(to, like, ')');
      } else if (name.endsWith('binom')) { formula(next(), { ...like, up: 1 }, to); add(to, like, 'C'); formula(next(), { ...like, up: -1 }, to); }
      else if (name === 'sqrt') {
        const z = s[i] === '[' ? s.indexOf(']', i) : -1;
        if (z > 0) { formula(s.slice(i + 1, z), { ...like, up: 1 }, to); i = z + 1; }
        const a = next();
        add(to, like, '√'); bracket(a, !R.single.test(a));
      } else if (name === 'begin' || name === 'end') next();
      else if (R.silent.test(name)) { if ((name === 'left' || name === 'right') && s[i] === '.') i++; }
      else if (sign !== undefined) {
        if (/^\p{Mn}/u.test(sign)) formula(next(), like, to);                   // x̄: the mark comes after its letter
        add(to, like, sign);
        if ((letter.test(sign[0]) || sign === '∂' || sign === '∇') && s[i] === ' ' && i + 1 < s.length && (letterOrDigit.test(s[i + 1]) || s[i + 1] === '\\' && !signs.has(argument(s, i + 1)[0].slice(1)))) i++;            // \pi r is πr
      } else if (letter.test(name[0])) add(to, like, name);                     // \sin, \log
      else if (',;:> '.includes(name)) blank();
      else if (name !== '!') add(to, like, name);
    } else {
      if (/\s/.test(c) || c === '~' || c === '&') blank(); else if (c !== '{' && c !== '}') add(to, like, c);
      i++;
    }
  }
}

/** What a command or a ^ applies to, and where that ends: a group in braces, a command, or one letter. */
function argument(s, i) {
  while (s[i] === ' ') i++;
  const a = i;
  if (i >= s.length) return ['', i];
  if (s[i] === '\\') { i = a + (/^\\[A-Za-z]+/.exec(s.slice(a, a + 40))?.[0].length ?? 2); return [s.slice(a, i), Math.min(i, s.length)]; }
  if (s[i] !== '{') return [s[i], i + 1];
  for (let deep = 0; i < s.length; i++)
    if (s[i] === '\\') i++;
    else if (s[i] === '{') deep++;
    else if (s[i] === '}' && --deep === 0) return [s.slice(a + 1, i), i + 1];
  return [s.slice(a + 1), s.length];
}

const names = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', bull: '•', times: '×', deg: '°', rarr: '→', copy: '©' };

/** "&nbsp;" and the like. */
function decode(s) {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (all, n) => {
    if (n[0] !== '#') return names[n] ?? all;
    const c = /^#[xX]/.test(n) ? parseInt(n.slice(2), 16) : /^#\d+$/.test(n) ? +n.slice(1) : 0;
    return c >= 32 && c < 0x110000 && (c < 0xD800 || c > 0xDFFF) ? String.fromCodePoint(c) : '';
  });
}

/** The highest heading becomes level 1, whatever the AI started with. */
function levels(all) {
  const heads = all.filter((b) => b.kind[0] === 'h'), top = Math.min(...heads.map((b) => +b.kind[1]));
  for (const b of heads) b.kind = 'h' + Math.min(3, b.kind[1] - top + 1);
  return all;
}

// ---------- web page text, as the clipboard has it when the user selects and copies ----------
export function html(source) {
  const a = source.search(/<!--StartFragment-->/i), z = source.search(/<!--EndFragment-->/i);
  if (a >= 0) source = source.slice(a + 20, z > a ? z : undefined);
  source = source.replace(/<!--[\s\S]*?-->|<(script|style|svg|button)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<math\b[\s\S]*?<\/math\s*>/gi, (f) => { const t = /<annotation\b[^>]*>([\s\S]*?)<\/annotation/i.exec(f); return t ? '<tex>' + t[1] + '</tex>' : f.replace(/<[^>]*>/g, ''); });     // a formula: its LaTeX is inside
  const all = [], look = [{}], lists = [];                                      // lists: the next number of each open one, 0 for bullets
  let now = null, table = null, pre = 0, tex = false;
  const begin = (kind) => all.push(now = block(kind));
  const append = (to, text) => { const like = look.at(-1), last = to.length ? to.at(-1).text : ' '; add(to, like, /[ \n]$/.test(last) && !like.code ? text.replace(/^ +/, '') : text); };
  for (const m of source.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g)) {
    const tag = (m[2] ?? '').toLowerCase(), close = m[1] === '/', css = m[3] ?? '', row = table?.rows.at(-1) ?? null;
    if (tag === '') {
      if (look.at(-1).hidden) continue;
      let t = decode(m[0]);
      if (tex) {
        if (!row && !now) begin('p');
        if (!row) formula(t.trim(), look.at(-1), now.runs); else if (row.length) formula(t.trim(), look.at(-1), row.at(-1));
        continue;
      }
      if (pre === 0) t = t.replace(/\s+/g, ' ');
      if (row) { if (row.length) append(row.at(-1), t); continue; }
      if (table || !now && t.trim() === '') continue;
      if (!now) begin('p');
      append(now.runs, t);
      continue;
    }
    switch (tag) {
      case 'b': case 'strong': case 'i': case 'em': case 's': case 'del': case 'code': case 'a': case 'span': case 'u': case 'sup': case 'sub': {
        if (close) { if (look.length > 1) look.pop(); break; }
        const r = { ...look.at(-1) };
        if (tag === 'b' || tag === 'strong') r.bold = !/font-weight:\s*(normal|400)/.test(css);
        if (tag === 'i' || tag === 'em') r.italic = true;
        if (tag === 's' || tag === 'del') r.strike = true;
        if (tag === 'code') r.code = true;
        if (tag === 'sup' || tag === 'sub') r.up = tag === 'sup' ? 1 : -1;
        if (tag === 'span' && css.includes('katex-html')) r.hidden = true;      // the same formula again, drawn letter by letter
        if (tag === 'a') { const u = /href\s*=\s*["']?(https?:[^"'\s>]+)/i.exec(css); if (u) r.link = decode(u[1]); }
        look.push(r); break;
      }
      case 'br': if (row?.length) append(row.at(-1), '\n'); else if (now) append(now.runs, '\n'); break;
      case 'tex': tex = !close; break;
      case 'ul': case 'ol':
        if (close) lists.pop(); else { const start = /\bstart\s*=\s*["']?([0-9]{1,6})\b/.exec(css); lists.push(tag === 'ul' ? 0 : start ? +start[1] : 1); }
        now = null; break;
      case 'li':
        now = null;
        if (close || row) break;
        if (!lists.length) lists.push(0);
        begin('li'); now.level = Math.min(8, lists.length - 1); now.number = lists.at(-1);
        if (now.number > 0) lists[lists.length - 1]++;
        break;
      case 'table': now = table = null; if (!close) { all.push(table = block('table')); table.rows = []; } break;
      case 'tr': if (!close && table) table.rows.push([]); break;
      case 'td': case 'th': if (!close && row) row.push([]); break;
      case 'pre': pre += close ? -1 : 1; now = null; if (!close && !row) begin('code'); break;
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': now = null; if (!close && !row) begin(tag); break;
      case 'p': case 'div': case 'section': case 'article': case 'blockquote': case 'header':
        if (now && (now.kind === 'code' || textOf(now.runs).trim() === '')) break;          // <li><p>text</p></li> is one item
        now = null; break;
    }
  }
  for (const b of all) if (b.rows) b.rows = b.rows.filter((r) => r.length);
  return levels(all.filter((b) => b.rows ? b.rows.length : textOf(b.runs).trim() !== ''));
}

/** The blocks of an answer: of its Markdown, or, when it has none, of the web page text. */
export const blocks = (text, page) => !page || isMarkdown(text) ? markdown(text) : html(page);

/** In an empty document the first heading of an answer is its title. That takes level 1, so the rest moves up. */
export function titled(all) {
  if (all.length < 2 || all[0].kind !== 'h1') return all;
  const more = all.slice(1).some((b) => b.kind === 'h1');
  return all.map((b, i) => i === 0 ? { ...b, kind: 'title' } : !more && /^h[23]$/.test(b.kind) ? { ...b, kind: 'h' + (b.kind[1] - 1) } : b);
}
