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

/** The text in a file. other: what it is written in when it is no Unicode. */
export function decoded(bytes, other) {
  const wide = bytes[0] === 0xFF && bytes[1] === 0xFE ? 'utf-16le' : bytes[0] === 0xFE && bytes[1] === 0xFF ? 'utf-16be' : 'utf-8';
  try { return new TextDecoder(wide, { fatal: other !== undefined }).decode(bytes); } catch { return new TextDecoder(other).decode(bytes); }
}

/** The first place from there on, or null. */
export function first(re, text, from = 0) { const g = every(re); g.lastIndex = from; return g.exec(text); }
