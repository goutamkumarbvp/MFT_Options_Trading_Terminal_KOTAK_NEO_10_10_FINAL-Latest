// The text in a block on the page, and the places in it. A line end is "\n"; a picture, a formula, a page number and the like count as one letter.
const OBJECT = '\uFFFC';

/** Everything in a block that is text: [node, text, length], in order. */
function* pieces(block) {
  const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) => n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : n.localName === 'br' || n.localName === 'img' || n.localName === 'del' || n.classList.contains('x') || n.classList.contains('m') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP);
  for (let n = walk.nextNode(); n;) {
    if (n.nodeType === 3) { yield [n, n.data]; n = walk.nextNode(); continue; }
    if (n.localName === 'br') yield [n, '\n']; else if (n.localName === 'img' || n.classList.contains('x')) yield [n, OBJECT];
    const over = n;                                                             // what is in it is not text of the document
    do n = walk.nextNode(); while (n && over.contains(n));
  }
}

/** The text of a block. The line end that a browser needs at its end is not one of the text. */
export function textOf(block) {
  if (!block.firstElementChild) return block.textContent;
  let s = '';
  for (const [, t] of pieces(block)) s += t;
  return s.endsWith('\n') ? s.slice(0, -1) : s;
}

/** The node and the place in it where the letter number at of a block stands. end: rather behind the letter before it than before this one. */
export function spot(block, at, end = false) {
  let last = [block, 0];
  for (const [n, t] of pieces(block)) {
    const text = n.nodeType === 3, i = [...n.parentNode.childNodes].indexOf(n);
    if (at < t.length || end && at === t.length) return text ? [n, at] : [n.parentNode, i + (at > 0 ? 1 : 0)];
    at -= t.length;
    last = text ? [n, t.length] : n.localName === 'br' ? [n.parentNode, i] : [n.parentNode, i + 1];
  }
  return last;
}

/** The number of the letter at a place in a block. */
export function offset(block, node, at) {
  const r = document.createRange();
  r.setStart(block, 0); r.setEnd(node, at);
  let n = 0;
  for (const [piece, t] of pieces(block)) {
    if (piece === node) return n + Math.min(at, t.length);
    if (r.comparePoint(piece, 0) > 0) return n;
    if (piece.nodeType !== 3 && r.comparePoint(piece.parentNode, [...piece.parentNode.childNodes].indexOf(piece) + 1) > 0) return n;
    n += t.length;
  }
  return n;
}

/** A range over the letters from a to b of a block. */
export function range(block, a, b) { const r = document.createRange(); r.setStart(...spot(block, a)); r.setEnd(...spot(block, b, true)); return r; }

/** The paragraph in which a node is, or undefined: in a table that of its cell. */
export const paragraphOf = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest('.w p,.w h1,.w h2,.w h3') ?? undefined;

/** The block of the document in which a node is. */
export function blockOf(doc, node) { while (node && node.parentNode !== doc) node = node.parentNode; return node ?? undefined; }

export const isParagraph = (e) => /^(p|h[123])$/.test(e?.localName ?? '');
