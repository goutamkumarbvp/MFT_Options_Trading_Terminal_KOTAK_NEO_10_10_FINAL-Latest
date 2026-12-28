// Small helpers for texts and patterns.

/** A text as it stands in HTML. */
export const safe = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const globals = new WeakMap();

/** The same pattern for all its places in a text. */
export function every(re) {
  let g = globals.get(re);
  if (!g) globals.set(re, g = new RegExp(re.source, re.flags.replace('g', '') + 'g'));
  return g;
}

/** The first place from there on, or null. */
export function first(re, text, from = 0) { const g = every(re); g.lastIndex = from; return g.exec(text); }
