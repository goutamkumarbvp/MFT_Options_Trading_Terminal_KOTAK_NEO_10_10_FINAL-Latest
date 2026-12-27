// What comes into a page from outside: text and web pages as blocks, like the answers of an AI (see answer.js), and blocks as elements of the page.
// More than an answer has: the align of a block, 1 centre or 2 right; the under and the picture of a run; a cell { inside: blocks, wide, high } that goes over several places.
import { html, isMarkdown, markdown } from './answer.js';
import { textOf } from './dom.js';
import { bullets, numbers } from './lists.js';
import { photo } from './picture.js';
import { LINK, PLAIN, altered, fill, pieces } from './runs.js';
import { grid, newTable, widths } from './table.js';

const make = (kind, more) => ({ kind, runs: [], level: 0, number: 0, hindi: false, rows: null, ...more });

// ---------- plain text ----------
const bullet = /^\s*[•●○◦▪■►➢✓✔·*–—-]\s+(?=\S)/, starts = /^\s*(?:[•●○◦▪■►➢✓✔·*–—-]\s|\(?(?:\d{1,3}|[A-Za-z०-९]{1,2})[.)]\s|\d{1,2}(?:\.\d{1,2})+\.?\s)/;
const sure = /^ {0,3}#{1,6} \S|\*\*\S|^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*\||^[ \t]*```|\]\(https?:|\\[(\[]/m;        // marks that only Markdown has

/** The blocks of plain text: a paragraph for each line, as in Word. Lines that were cut at a fixed width, as in a PDF, are put together again. */
export function fromText(text) {
  if (isMarkdown(text) && sure.test(text)) return markdown(text);
  const all = [], lines = text.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/\u00a0/g, ' ').replace(/\n$/, '').split('\n'), long = (list) => Math.max(0, ...list.map((l) => l.length));
  const full = lines.filter((l) => l.trim()), most = long(full), sizes = full.map((l) => l.length).sort((a, b) => a - b), everywhere = full.length > 4 && most >= 45 && most <= 110 && sizes[sizes.length >> 1] > most * 0.72;
  const wide = (i) => {                                                         // where the lines around this one were cut; 0: they were not
    if (everywhere) return most;
    let a = i, z = i;
    while (a > 0 && lines[a - 1].trim()) a--;
    while (lines[z + 1]?.trim()) z++;
    const g = lines.slice(a, z + 1), m = long(g), but = g.slice(0, -1);
    return g.length > 1 && m >= 45 && m <= 110 && !g.some((l) => starts.test(l)) && but.every((l) => l.length >= m * 0.75) && but.some((l) => !/[.!?।:]\s*$/.test(l)) ? m : 0;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], tabs = (l) => l?.trim() ? l.split('\t').length : 0;
    if (tabs(line) > 1 && tabs(lines[i + 1]) === tabs(line)) {                  // rows of a sheet
      const b = make('table', { rows: [] });
      for (const n = tabs(line); tabs(lines[i]) === n; i++) b.rows.push(lines[i].split('\t').map((c) => [{ text: c.trim() }]));
      all.push(b); i--; continue;
    }
    if (bullet.test(line) && (bullet.test(lines[i + 1] ?? '') || bullet.test(lines[i - 1] ?? ''))) {
      const deep = /^\s*/.exec(line)[0].replaceAll('\t', '    ').length;
      all.push(make('li', { runs: [{ text: line.replace(bullet, '').trim() }], level: deep >= 6 ? 2 : deep >= 2 ? 1 : 0 })); continue;
    }
    let t = line.trimEnd(), last = line;
    if (t) for (const m = wide(i); m && last.length > m * 0.7 && lines[i + 1]?.trim() && !starts.test(lines[i + 1]);) { last = lines[++i]; t = /[a-z]-$/.test(t) && /^[a-z]/.test(last) ? t.slice(0, -1) + last.trim() : t + ' ' + last.trim(); }
    all.push(make('p', { runs: t.trim() ? [{ text: t.replace(/^ +/, '') }] : [] }));
  }
  return all;
}

// ---------- web pages, and what Word, Docs and mails copy ----------
const skip = /^(script|style|head|meta|link|title|template|noscript|iframe|object|embed|svg|button|select|input|textarea|canvas|video|audio|xml)$/;
const box = /^(p|div|h[1-6]|ul|ol|li|table|blockquote|pre|hr|section|article|header|footer|main|aside|nav|figure|figcaption|dl|dt|dd|address|form|fieldset|center|body|details|summary)$/;
const same = (a, b) => ['link', 'bold', 'italic', 'under', 'strike', 'code', 'up'].every((k) => (a[k] || 0) === (b[k] || 0)) && !a.picture && !b.picture;

/** The blocks of copied web page text. */
export function fromHTML(source) {
  if (/<annotation\b/i.test(source)) return html(source);                       // it has formulas
  const page = new DOMParser().parseFromString(source.replace(/<!--\[if !supportLists\]-->([\s\S]*?)<!--\[endif\]-->/gi, '<span data-mark>$1</span>'), 'text/html');
  return read(page.body);
}

function read(root) {
  const all = [];
  let now = null;
  const add = (text, look, c) => {
    if (!now) all.push(now = make(c.item?.used ? 'p' : c.kind ?? 'p', { align: c.align, ...(c.item?.used ? {} : c.item?.is) }));
    if (c.item) c.item.used = true;
    const last = now.runs.at(-1);
    if (/^ /.test(text) && !look.pre && (!last || /[ \n]$/.test(last.text))) text = text.slice(1);
    const run = { ...look, text, bold: look.bold && now.kind[0] !== 'h' && now.kind !== 'title' };
    if (text === '' && !run.picture) return;
    if (last && same(last, run)) last.text += text; else now.runs.push(run);
  };
  const walk = (parent, look, c) => {
    for (const n of parent.childNodes) {
      if (n.nodeType === 3) { const t = look.pre ? n.data.replace(/\r/g, '') : n.data.replace(/[\s\u00a0]+/g, ' '); if (t !== '' && (now || t !== ' ')) add(t, look, c); continue; }
      if (n.nodeType !== 1 || skip.test(n.localName)) continue;
      const tag = n.localName, css = n.getAttribute('style') ?? '', s = n.style ?? {}, k = { ...look };
      if (n.hidden || s.display === 'none' || n.getAttribute('aria-hidden') === 'true' || /mso-hide\s*:\s*all|mso-list\s*:\s*ignore/i.test(css) || n.hasAttribute('data-mark')) continue;
      if (tag === 'br') { const last = now?.runs.at(-1); if (last?.text.endsWith('\n') && !look.pre) { last.text = last.text.slice(0, -1); now = null; } else if (now) add('\n', look, c); continue; }
      if (tag === 'img') { const src = n.getAttribute('src') ?? ''; if (/^(data:image\/|blob:)/i.test(src)) add('', { picture: { src, wide: parseFloat(n.getAttribute('width') ?? s.width) || 0 } }, c); continue; }
      if (/^(b|strong|th)$/.test(tag)) k.bold = true;
      if (/^(i|em|cite)$/.test(tag)) k.italic = true;
      if (/^(u|ins)$/.test(tag)) k.under = true;
      if (/^(s|strike|del)$/.test(tag)) k.strike = true;
      if (/^(code|kbd|samp)$/.test(tag)) k.code = true;
      if (s.fontWeight) k.bold = /^bold/.test(s.fontWeight) || +s.fontWeight >= 600;
      if (s.fontStyle) k.italic = /italic|oblique/.test(s.fontStyle);
      const line = s.textDecorationLine || s.textDecoration || '', up = tag === 'sup' || s.verticalAlign === 'super' ? 1 : tag === 'sub' || s.verticalAlign === 'sub' ? -1 : 0;
      if (line.includes('underline')) k.under = true;
      if (line.includes('line-through')) k.strike = true;
      if (up) k.up = up;
      if (tag === 'pre' || /^pre/.test(s.whiteSpace)) k.pre = true;
      if (tag === 'a' && /^(https?:|mailto:)/i.test(n.getAttribute('href') ?? '')) { k.link = n.getAttribute('href'); k.under = false; }
      if (!box.test(tag)) { walk(n, k, c); continue; }
      now = null;
      const side = s.textAlign || n.getAttribute('align') || (tag === 'center' ? tag : ''), list = /mso-list\s*:\s*l\d+\s+level(\d+)/i.exec(css), to = { ...c };
      if (side) to.align = { center: 1, right: 2, end: 2 }[side.toLowerCase()];
      if (tag === 'table') table(n, all);
      else if (tag === 'pre') walk(n, k, { kind: 'code' });
      else if (/^h\d$/.test(tag)) walk(n, k, { ...to, kind: 'h' + Math.min(3, tag[1]), item: undefined });
      else if (/MsoTitle/.test(n.className)) walk(n, k, { ...to, kind: 'title' });
      else if (list) {                                                          // Word writes the number of an item as text
        const mark = (n.querySelector('[data-mark],[style*="Ignore" i]')?.textContent ?? '').trim(), v = /^\(?(\d{1,4}|[a-z])[.)]/i.exec(mark)?.[1];
        walk(n, k, { ...to, kind: 'li', item: { is: { level: Math.min(8, list[1] - 1), number: v ? +v || v.toLowerCase().charCodeAt(0) - 96 : 0 } } });
      } else if (tag === 'ul' || tag === 'ol') walk(n, k, { ...to, item: undefined, open: { level: (c.open?.level ?? -1) + 1, next: tag === 'ol' ? n.start || 1 : 0 } });
      else if (tag === 'li') { const o = c.open ?? { level: 0, next: 0 }; walk(n, k, { ...to, kind: 'li', item: { is: { level: Math.min(8, o.level), number: o.next } } }); if (o.next) o.next++; }
      else walk(n, k, to);
      now = null;
    }
  };
  walk(root, {}, {});
  for (const b of all) {
    const { runs } = b;
    while (runs.length && !runs.at(-1).picture && (runs.at(-1).text = runs.at(-1).text.trimEnd()) === '') runs.pop();
    if (runs[0] && !runs[0].picture && b.kind !== 'code') runs[0].text = runs[0].text.trimStart();
  }
  return all.filter((b) => b.rows || b.runs.length);
}

function table(e, all) {
  const rows = [...e.rows];
  if (!rows.length) return;
  if (rows.every((r) => r.cells.length < 2) && !e.querySelector('th')) { for (const r of rows) for (const c of r.cells) all.push(...read(c)); return; }                       // it only arranges a page
  const flat = (b) => b.rows ? b.rows.map((r) => make('p', { runs: r.flatMap((c, i) => [...(i ? [{ text: '  ' }] : []), ...(c.inside?.flatMap((x) => x.runs) ?? [])]) })) : [b];
  all.push(make('table', { rows: rows.map((r) => [...r.cells].map((c) => ({ inside: read(c).flatMap(flat), wide: c.colSpan, high: c.rowSpan }))), columns: Math.max(...grid(e).map((r) => r.length)) }));
}

/** Gets the pictures in blocks. Those of other computers stay away: this app never goes online. */
export async function pictures(all) {
  for (const b of all) {
    if (b.rows) { for (const r of b.rows) for (const c of r) if (c.inside) await pictures(c.inside); continue; }
    for (const r of b.runs) {
      if (!r.picture?.src) continue;
      const { wide } = r.picture, p = await fetch(r.picture.src).then((a) => a.blob()).then(photo).catch(() => undefined);
      if (p && wide && wide * 0.75 < p.wide) { p.high *= wide * 0.75 / p.wide; p.wide = wide * 0.75; }
      r.picture = p;
    }
    b.runs = b.runs.filter((r) => r.picture || r.text !== '');
  }
  return all;
}

// ---------- onto the page ----------
/** The levels of the list that begins with the block number at: each has bullets or numbers, whatever comes there first. */
function levels(all, at) {
  const kinds = [], { number, level, hindi } = all[at];
  for (let i = at; i < all.length && all[i].kind[0] !== 'h'; i++) if (all[i].kind === 'li') kinds[all[i].level] ??= all[i].number > 0;
  const n = numbers(Math.max(1, number), hindi, level);
  return bullets().map((b, l) => kinds[l] ? n[l] : b);
}

/** Elements of the page for blocks. room: how wide the text is there, in pt. */
export function elements(all, file, room = 451) {
  const { styles, lists } = file, out = [];
  let open, last, id;                                                           // the list that goes on: the kind and the last number of each level
  const letters = (p, runs, bold) => {
    const style = styles.r(p.dataset.s);
    fill(p, runs.flatMap((r) => {
      if (r.picture) { const { bytes, kind, wide, high } = r.picture, e = document.createElement('img'), by = Math.min(1, room / wide); e.dataset.m = file.add(bytes, kind); e.alt = ''; e.style.width = wide * by + 'pt'; e.style.height = high * by + 'pt'; return [{ node: e, look: PLAIN }]; }
      const what = { ...(r.code && { font: 'Consolas', hindi: 'Consolas' }), ...(r.link && LINK), ...((r.bold || bold) && { bold: true }), ...(r.italic && { italic: true }), ...(r.under && { under: true }), ...(r.strike && { strike: true }), ...(r.up && { up: r.up }) };
      return pieces(r.text, { ...altered(PLAIN, what, style, file), a: r.link ?? '' });
    }), PLAIN);
    return p;
  };
  const shape = (p, what) => { const n = file.p.change(0, what, styles.p(p.dataset.s)); if (n) p.dataset.p = n; };
  all.forEach((b, i) => {
    const p = document.createElement(/^h[123]$/.test(b.kind) ? b.kind : 'p'), role = b.kind === 'li' ? 'list' : b.kind;
    if (b.rows) {
      const n = b.columns ?? Math.max(...b.rows.map((r) => r.length)), plain = b.rows.map((r) => r.map((c) => (c.inside ?? [{ runs: c }]).map((x) => x.runs.map((t) => t.text).join('')).join('\n')));
      const cell = (runs, head, align) => { const q = document.createElement('p'); shape(q, { after: 0, align: align ?? 0, ...(head && b.rows.length > 1 && { keepNext: true }) }); return letters(q, runs, head && !b.columns); };
      const cells = b.rows.map((r, y) => r.map((c) => ({ ...c, inside: (c.inside ?? [{ runs: c }]).map((x) => cell(x.kind === 'li' ? [{ text: (x.number ? x.number + '.' : '•') + ' ' }, ...x.runs] : x.runs, y === 0, x.align)) })));
      if (out.at(-1)?.localName === 'table') out.push(letters(document.createElement('p'), []));                                 // with nothing between them, Word makes one of two tables
      out.push(newTable(cells, b.columns && b.rows.some((r) => r.some((c) => c.wide > 1 || c.high > 1)) ? Array(n).fill(Math.round(9000 / n)) : widths(plain), file));
      return;
    }
    if (role !== 'p' && role !== 'code') { const s = styles.for(/^h[456]$/.test(role) ? 'h3' : role); if (s !== styles.normal) p.dataset.s = s; }
    if (b.kind === 'li') {
      const kind = b.number > 0 ? 1 : 2, l = b.level;
      if (!open || open[l] && open[l] !== kind || l === 0 && kind === 1 && b.number !== last[0] + 1) { id = lists.add(levels(all, i)); open = []; last = [0]; }
      open[l] = kind; last[l] = b.number;
      p.dataset.num = id; p.dataset.lv = l; lists.use(id, l);
    } else if (b.kind[0] === 'h') open = undefined;
    if (b.align) shape(p, { align: b.align });
    out.push(letters(p, b.runs));
  });
  return out;
}

/** Copies of elements for another document: their formats, styles, lists and pictures come along. What belongs to the old file alone stays there. */
export async function carry(all, from, to) {
  const lists = new Map(), copies = all.map((e) => e.cloneNode(true));
  for (const top of copies) for (const e of [top, ...top.querySelectorAll('*')]) {
    const d = e.dataset;
    if (d.r) d.r = to.r.of(from.r.get(+d.r).parts);
    if (d.p) d.p = to.p.of(from.p.get(+d.p).parts);
    if (d.s) { const { list } = from.styles, name = list.get(d.s)?.name.toLowerCase() ?? '', s = to.styles.named(name); if (s && s.id !== to.styles.normal) d.s = s.id; else if (from.styles.role(d.s)) d.s = to.styles.for(from.styles.role(d.s)); else delete d.s; }
    if (+d.num) { const old = from.lists.nums.get(+d.num); if (!old) delete d.num; else { if (!lists.has(d.num)) lists.set(d.num, to.lists.add(Array.from({ length: 9 }, (_, l) => { const v = from.lists.of(+d.num, l); return { format: v?.format ?? 'decimal', text: v?.text ?? `%${l + 1}.`, start: v?.start || 1 }; }))); d.num = lists.get(d.num); to.lists.use(+d.num, +(d.lv ?? 0)); } }
    if (d.t) { const { parts, columns } = from.raw[d.t]; d.t = to.raw.push({ parts: { ...parts, tblStyle: undefined }, columns }) - 1; }
    if (d.m) { const name = d.m; d.m = to.add(from.added.get(name) ?? await from.files.get(name).bytes(), /\w+$/.exec(name)[0].toLowerCase()); e.removeAttribute('src'); }
    if (e.matches('.m,.x,del')) e.remove(); else for (const k of ['x', 'k', 'sdt', 'sect', 'ts', 'n', 'z', 'e', 'tall']) delete d[k];
    if (e.localName === 'ins') e.replaceWith(...e.childNodes);
  }
  for (const p of copies.flatMap((e) => e.localName === 'table' ? [...e.querySelectorAll('p,h1,h2,h3')] : [e])) if (textOf(p) === '' && !p.querySelector('br')) p.append(document.createElement('br'));
  return copies;
}
