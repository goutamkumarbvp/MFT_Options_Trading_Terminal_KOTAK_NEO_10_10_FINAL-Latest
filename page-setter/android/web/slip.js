// One mistake in a paragraph, as the grammar checker or the AI finds it. The same as Slip in Grammar.cs of Page Setter for Windows.
/** Whether this belongs to a word. */
export const isLetter = (c) => c !== undefined && (c < '\x80' ? /[A-Za-z0-9']/.test(c) : /[\p{L}\p{Nd}’\u200C\u200D\u0900-\u0963]/u.test(c));
const edge = (s, i) => i <= 0 || i >= s.length || !isLetter(s[i - 1]) || !isLetter(s[i]);
const edges = (s, a, z) => edge(s, a) && edge(s, s.length - z);

/** One mistake in a paragraph. wrong and right are for the list, with the words around it; old and now are the words that change and what they become, from at to end. */
export class Slip {
  constructor(start, wrong, right, why, sure) {
    Object.assign(this, { start, wrong, right, why, sure });
    const most = Math.min(wrong.length, right.length);
    let a = 0, z = 0;
    while (a < most && wrong[a] === right[a]) a++;
    while (z < most - a && wrong[wrong.length - 1 - z] === right[right.length - 1 - z]) z++;
    while (!edges(wrong, a, z) || !edges(right, a, z)) if (a > 0 && !(edge(wrong, a) && edge(right, a))) a--; else z--;                      // whole words
    while (wrong.length === a + z || right.length === a + z)                    // never nothing: a word that changes is easier to understand
      if (a > 0) do a--; while (!edge(wrong, a)); else do z--; while (!edge(wrong, wrong.length - z));
    this.at = start + a; this.old = wrong.slice(a, wrong.length - z); this.now = right.slice(a, right.length - z);
    this.end = this.at + this.old.length;
  }

  /** wrong or right without what comes long before the change. */
  short(text) { let a = this.at - this.start; for (let words = 0; a > 0; a--) if (text[a - 1] === ' ' && ++words > 2) break; return text.slice(a); }

  /** The same one after something before it became longer or shorter. */
  moved(by) { return new Slip(this.start + by, this.wrong, this.right, this.why, this.sure); }

  /** This one and another that touches it, in one: "freind ," becomes "friend,". Where both change the same word, only this one. */
  and(b) {
    let k = b.at - this.start;
    const there = () => k >= 0 && this.right.startsWith(b.old, k);
    if (!there()) k += this.right.length - this.wrong.length;
    if (b.end > this.end || !there() || !edges(this.right, k, this.right.length - k - b.old.length)) return this;
    return new Slip(this.start, this.wrong, this.right.slice(0, k) + b.now + this.right.slice(k + b.old.length), this.why === b.why ? this.why : this.why + ', ' + b.why, this.sure && b.sure);
  }
}
