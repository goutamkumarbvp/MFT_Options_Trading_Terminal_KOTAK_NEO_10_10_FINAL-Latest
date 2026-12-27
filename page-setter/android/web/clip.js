// The clipboard. Other apps get what is copied here as a web page and as text; what comes back to a page of this app keeps all of its looks.
import { isMarkdown } from './answer.js';
import { carry, media } from './carry.js';
import { isParagraph } from './dom.js';
import { lettersCss } from './format.js';
import { inside } from './paras.js';
import { elements, fromHTML, fromText, pictures, sure } from './paste.js';
import { photo } from './picture.js';
import { read, seen } from './runs.js';

const MOST = 300000;                                                            // letters: more does not get through the clipboard of a phone
const SIDES = ['left', 'center', 'right', 'justify'];
let own;                                                                        // what was copied here last: { blocks, text, file, gone }

const flat = (s) => s.replace(/\s+/g, ' ').trim();
const safe = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Keeps what the editor has taken, and gives what other apps get: { text, html }. gone: it was cut, so it is not on the page any more. */
export function copy({ blocks, text }, file, gone) {
  own = { blocks, text: flat(text), file, gone };
  return { text, html: [true, false].map((photos) => page(blocks, file, photos)).find((html) => html.length < MOST) ?? '' };
}

/** What is on the clipboard, as a function that makes elements of it for a document; undefined when there is nothing for a page. data: as a paste event has it. */
export async function paste(data, file) {
  const text = data.getData('text/plain') ?? '', html = data.getData('text/html') ?? '', files = [...data.files ?? []];
  if (own && own.text !== '' && flat(text) === own.text) {
    const { blocks, file: from, gone } = own;
    own.gone = false;
    if (gone && from === file) return () => blocks.map((e) => e.cloneNode(true));
    const photos = await media(blocks, from);
    return (to) => carry(blocks, from, to, photos);
  }
  let all = html.trim() && !(isMarkdown(text) && sure.test(text)) ? await pictures(fromHTML(html)) : [];
  if (!all.length && text.trim()) all = fromText(text);
  if (!all.length) for (const f of files) { const picture = /^image\//.test(f.type) && await photo(f); if (picture) all.push({ kind: 'p', runs: [{ text: '', picture }], level: 0, number: 0, rows: null }); }
  return all.length ? (to, room) => elements(all, to, room) : undefined;
}

/** Blocks as a web page. Word, Docs and mail apps take the looks from the elements themselves. */
function page(all, file, photos) {
  const { styles } = file, open = [];                                           // the lists that are open
  const letters = (p) => read(p, file).map(({ text, node, look }) => {
    const k = seen(look, styles.r(p.dataset.s), file);
    let t = text !== undefined ? safe(text) : node.localName === 'br' ? node.className === 'page' ? '' : '<br>' : node.className === 't' ? '&#9;' : node.localName === 'img' ? photos ? image(node) : '' : node.matches('.m,del') ? '' : safe(node.textContent);
    if (t === '') return '';
    if (look.up) t = `<${look.up}>${t}</${look.up}>`;
    t = `<span style="${safe(lettersCss(k))}">${t}</span>`;
    return look.a ? `<a href="${safe(look.a)}">${t}</a>` : t;
  }).join('');
  const block = (p, tag, more = '') => {
    const { align = 0, before = 0, after = 0, lines, rule, left = 0, right = 0, first = 0 } = { ...styles.p(p.dataset.s), ...file.p.get(+p.dataset.p || 0).look }, item = tag === 'li';
    return `<${tag}${more} style="text-align:${SIDES[align]};margin:${before}pt ${item ? 0 : right}pt ${after}pt ${item ? 0 : left}pt${item ? '' : `;text-indent:${first}pt`}${lines ? `;line-height:${rule === 4 ? lines + 'pt' : rule === 3 ? 'normal' : Math.round(lines / 12 * 100) + '%'}` : ''}">${letters(p)}</${tag}>`;
  };
  const table = (t) => `<table style="border-collapse:collapse;width:100%">${[...t.rows].map((tr) => `<tr>${[...tr.cells].map((td) => `<td${td.colSpan > 1 ? ` colspan="${td.colSpan}"` : ''}${td.rowSpan > 1 ? ` rowspan="${td.rowSpan}"` : ''} style="border:1px solid #000;padding:0 5pt;vertical-align:top">${inside(td).map((p) => block(p, 'p')).join('')}</td>`).join('')}</tr>`).join('')}</table>`;
  const upto = (n) => open.splice(n).reverse().map((t) => `</${t}>`).join('');
  let out = '';
  for (const e of all) {
    const l = isParagraph(e) && +e.dataset.num ? file.lists.of(+e.dataset.num, +(e.dataset.lv ?? 0)) : undefined, tag = l && (l.format === 'bullet' ? 'ul' : 'ol'), deep = l ? +(e.dataset.lv ?? 0) + 1 : 0;
    out += upto(open[deep - 1] === tag ? deep : Math.max(0, deep - 1));
    while (open.length < deep) { const n = /\d+/.exec(e.dataset.n ?? '')?.[0]; out += `<${tag}${tag === 'ol' && n > 1 ? ` start="${n}"` : ''}>`; open.push(tag); }
    out += !isParagraph(e) ? table(e) : block(e, l ? 'li' : e.localName);
  }
  return out + upto(0);
}

/** A picture of the page, in the text itself. */
function image({ dataset: { m }, style }) {
  const img = document.querySelector(`.w img[data-m="${CSS.escape(m)}"]`);
  if (!img?.naturalWidth) return '';
  const by = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'), px = (s) => Math.round(parseFloat(s) * 4 / 3) || undefined, to = c.getContext('2d');
  c.width = Math.round(img.naturalWidth * by); c.height = Math.round(img.naturalHeight * by);
  to.fillStyle = '#fff'; to.fillRect(0, 0, c.width, c.height); to.drawImage(img, 0, 0, c.width, c.height);
  return `<img src="${c.toDataURL('image/jpeg', 0.85)}" width="${px(style.width) ?? c.width}" height="${px(style.height) ?? c.height}">`;
}
