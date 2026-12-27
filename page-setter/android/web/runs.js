// The letters of a paragraph as pieces, each with one look. Whatever changes letters works on these, and writes them back in one form, so that the page never gets tangled.
/** A look that adds nothing. r: the number of a format; b, i, u, s, up: what has a tag; a: where a link goes; x: the change of an author that it belongs to. */
export const PLAIN = Object.freeze({ r: 0, b: false, i: false, u: false, s: false, up: '', a: '', x: '' });

/** What makes a link of letters. */
export const LINK = Object.freeze({ under: true, color: '0000FF' });
const tags = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', s: 's', strike: 's' };

/** The pieces of a paragraph: { text, look } or { node, look }. look, of the list itself: how letters would look in an empty one. */
export function read(p, file) {
  const all = [];
  const walk = (e, look) => {
    for (const n of e.childNodes) {
      if (n.nodeType === 3) { if (n.data !== '') all.push({ text: n.data, look }); } else if (n.nodeType !== 1) continue;
      else if (['br', 'img', 'del'].includes(n.localName) || /^[xmt]\b/.test(n.className)) all.push({ node: n, look });
      else walk(n, deeper(n, look, file));
    }
  };
  walk(p, PLAIN);
  const last = all.at(-1);
  if (last?.node?.localName === 'br' && last.node.className === '') all.pop();  // a browser needs it at the end; it is not one of the text
  all.look = all.length ? PLAIN : last?.look ?? PLAIN;
  return all;
}

function deeper(e, look, file) {
  const k = { ...look }, tag = e.localName, s = e.style;
  if (e.dataset.r) { k.r = +e.dataset.r; const own = file.r.get(k.r).look; if (own.bold === false) k.b = false; if (own.italic === false) k.i = false; }
  if (tags[tag]) k[tags[tag]] = true;
  if (tag === 'sup' || tag === 'sub') k.up = tag;
  if (tag === 'a') k.a = e.getAttribute('href') ?? '';
  if (tag === 'ins') k.x = e.dataset.x ?? '';
  if (!s.length) return k;
  const what = {}, size = parseFloat(s.fontSize);                               // the browser has kept the look of something that it has taken out
  if (s.fontWeight) what.bold = s.fontWeight === 'bold' || +s.fontWeight > 500;
  if (s.fontStyle) what.italic = s.fontStyle === 'italic';
  if (size) what.size = what.sizeBi = Math.round(size * (s.fontSize.endsWith('px') ? 1.5 : 2)) / 2;
  if (s.fontFamily) what.font = s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
  if (/^rgb\(/.test(s.color)) what.color = hex(s.color);
  return altered(k, what, file.styles.r(e.closest('p,h1,h2,h3')?.dataset.s), file);
}

/** "rgb(255, 0, 0)" as Word writes it; black is "auto". */
export function hex(css) { const c = (css.match(/\d+/g) ?? []).slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('').toUpperCase(); return c === '000000' || c.length < 6 ? 'auto' : c; }

/** Text as pieces: line ends and tabs are elements. */
export function pieces(text, look) {
  return text.split(/([\n\t])/).filter(Boolean).map((t) => {
    if (t === '\n') return { node: document.createElement('br'), look };
    if (t !== '\t') return { text: t, look };
    const node = document.createElement('span');
    node.className = 't'; node.append('\t');
    return { node, look };
  });
}

/** How many letters a piece is long. */
const size = (x) => x.text !== undefined ? x.text.length : x.node.matches('.m,del') ? 0 : 1;

/** The pieces before and behind a letter. */
export function cut(all, at) {
  let i = 0;
  for (; i < all.length; i++) {
    const n = size(all[i]);
    if (at === 0 && n > 0) break;
    if (n > at) { const { text, look } = all[i]; return [[...all.slice(0, i), { text: text.slice(0, at), look }], [{ text: text.slice(at), look }, ...all.slice(i + 1)]]; }
    at -= n;
  }
  return [all.slice(0, i), all.slice(i)];
}

/** How letters look that are written at this place: as those before it. A link does not go on. */
export function lookAt(all, at) { const [a, z] = cut(all, at), real = (x) => size(x) > 0; return { ...(a.findLast(real) ?? z.find(real) ?? all).look, a: '' }; }

const levels = (k, mark) => mark ? [k.x && 'x' + k.x, k.a && 'a' + k.a].filter(Boolean) : [k.x && 'x' + k.x, k.a && 'a' + k.a, k.r && 'r' + k.r, k.b && 'b', k.i && 'i', k.u && 'u', k.s && 's', k.up].filter(Boolean);

function element(level) {
  if (level.length === 1 || level === 'sup' || level === 'sub') return document.createElement(level);
  const e = document.createElement({ x: 'ins', a: 'a', r: 'span' }[level[0]]);
  if (level[0] === 'a') e.setAttribute('href', level.slice(1)); else e.dataset[level[0]] = level.slice(1);
  return e;
}

/** Writes the pieces into a paragraph. look: that of an empty one. */
export function fill(p, all, look = all.look) {
  const root = document.createDocumentFragment(), open = [];                    // open: the elements around the piece before: [level, element]
  const into = (want) => {
    let n = 0;
    while (n < open.length && open[n][0] === want[n]) n++;
    open.length = n;
    for (; n < want.length; n++) { const e = element(want[n]); (open.at(-1)?.[1] ?? root).append(e); open.push([want[n], e]); }
    return open.at(-1)?.[1] ?? root;
  };
  for (const { text, node, look } of all) {
    const to = into(levels(look, node && size({ node }) === 0));
    if (node) to.append(node); else if (to.lastChild?.nodeType === 3) to.lastChild.appendData(text); else if (text !== '') to.append(text);
  }
  if (!all.some((x) => size(x) > 0)) into(levels({ ...(look ?? PLAIN), a: '' })).append(document.createElement('br'));
  else if (all.at(-1).node?.localName === 'br' && all.at(-1).node.className === '') root.append(document.createElement('br'));
  p.replaceChildren(root);
}

/** Changes the letters from a to z of a paragraph: work gets their pieces and gives the new ones. */
export function edit(p, a, z, work, file) {
  const all = read(p, file), [before, rest] = cut(all, a), [these, after] = cut(rest, z - a);
  const now = work(these);
  fill(p, [...before, ...now, ...after], now.look ?? these[0]?.look ?? all.look);
}

/**
 * A look with something changed. what: { bold, italic, under, strike, up: 1, 0 or -1, font, hindi, size, sizeBi, color, mark, bare, clear }.
 * style: how letters look here anyway.
 */
export function altered(k, what, style, file) {
  const n = what.clear ? { ...PLAIN, a: k.a, x: k.x } : { ...k }, more = {};
  for (const w in what) {
    const tag = { bold: 'b', italic: 'i', under: 'u', strike: 's' }[w];
    if (w === 'up') n.up = what.up > 0 ? 'sup' : what.up < 0 ? 'sub' : '';
    else if (!tag) more[w] = what[w];
    else {
      const usual = style[w] ?? false, own = w === 'under' && file.r.get(n.r).look.under;           // own: the format has a line under the letters, maybe another than a single one
      n[tag] = what[w] && !usual && !own;
      if (!what[w] || !own) more[w] = what[w] && usual;                         // on: the tag says it; off: the format does, where the style says otherwise
    }
  }
  n.r = file.r.change(n.r, more, style);
  return n;
}

/** How letters really look: with what their style says. */
export function seen(k, style, file) {
  const all = { ...style, ...file.r.get(k.r).look };
  if (k.b) all.bold = true;
  if (k.i) all.italic = true;
  if (k.u) all.under = true;
  if (k.s) all.strike = true;
  if (k.up) all.up = k.up === 'sup' ? 1 : -1;
  return all;
}
