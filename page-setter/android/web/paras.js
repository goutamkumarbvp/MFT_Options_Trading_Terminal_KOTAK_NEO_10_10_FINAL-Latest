// The paragraphs of the page as the rules want to know them.
import { isParagraph } from './dom.js';
import { TABLE } from './letter.js';
import { read, seen } from './runs.js';

const ALL = 'p,h1,h2,h3', make = (tag) => document.createElement(tag);

/** All paragraphs in a block. */
export const inside = (block) => isParagraph(block) ? [block] : [...block.querySelectorAll(ALL)];

/** An empty paragraph. */
export function empty() { const p = make('p'); p.append(make('br')); return p; }

/** An empty copy of a paragraph, with nothing that belongs to only one. */
export function twin(p) { const n = p.cloneNode(false); for (const k of ['k', 'n', 'z', 'e', 'tall', 'sect', 'sdt']) delete n.dataset[k]; return n; }

/** Changes a tag, for a heading is another element than text. */
export function rename(p, tag) {
  if (p.localName === tag) return p;
  const n = make(tag);
  for (const { name, value } of p.attributes) n.setAttribute(name, value);
  n.append(...p.childNodes); p.replaceWith(n);
  return n;
}

/** Gives a paragraph a style: title, h1, h2, h3, list or body. */
export function dress(p, role, { styles }) {
  const id = styles.for(role), q = rename(p, role[0] === 'h' ? role : 'p');
  if (id === styles.normal) delete q.dataset.s; else if (q.dataset.s !== id) q.dataset.s = id;
  return q;
}

/** Changes how a paragraph stands. what: as lines() in change.js takes it. */
export function shape(p, what, file) { const n = file.p.change(+p.dataset.p || 0, what, file.styles.p(p.dataset.s)); if (!n) delete p.dataset.p; else if (+p.dataset.p !== n) p.dataset.p = n; }

const sign = (n) => n.localName === 'br' ? n.className ? '\f' : '\n' : n.className === 't' ? '\t' : n.matches('.m,del') ? '' : '\uFFFC';

/** The text of pieces. A page break is "\f", a line end "\n", and a picture, a formula and the like one sign. */
export const say = (all) => all.map((x) => x.text?.replaceAll('\u200B', '') ?? sign(x.node)).join('');

/** One paragraph. e: its block, which is another one in a table; all: its pieces; font: "" when it has several; role: title, h1, h2 or h3 when its style says so. */
export class Para {
  table = false; font = ''; align = 0; role = ''; list = false; toc = false; keep = false;

  constructor(e, p, file) {
    Object.assign(this, { e, p, file });
    this.all = read(p, file); this.text = say(this.all);
    if (e !== p) { this.table = true; return; }
    const d = p.dataset, { styles } = file, own = file.p.get(+d.p || 0).look, style = styles.p(d.s), letters = styles.r(d.s), fonts = new Set(), blank = this.text.trim() === '';
    for (const x of this.all) if (x.text !== undefined && (blank || /\S/.test(x.text))) fonts.add(file.r.get(x.look.r).look.font ?? letters.font);
    this.font = fonts.size === 0 ? file.r.get(this.all.look.r).look.font ?? letters.font : fonts.size === 1 ? [...fonts][0] : '';
    this.align = own.align ?? style.align;
    this.role = styles.role(d.s) || (own.outline ? 'h' + Math.min(3, own.outline) : '');
    this.list = +d.num > 0;
    this.toc = /^toc \d/i.test(styles.list.get(d.s)?.name ?? '');
    this.keep = blank && (/[\t\n\f]/.test(this.text) || own.breakBefore === true || d.sect !== undefined || this.all.some((x) => x.node || x.look.u || x.look.s || x.look.x));
  }

  /** The line as letter.js wants it. */
  get line() { return this.table ? this.text + TABLE : this.text; }
  get empty() { return this.text.trim() === '' && !this.table; }

  /** Whether all its letters are bold. */
  bold() { const style = this.file.styles.r(this.p.dataset.s); return this.all.every((x) => !x.text?.trim() || seen(x.look, style, this.file).bold === true); }
}

/** The paragraphs of some blocks. */
export const paras = (blocks, file) => blocks.flatMap((e) => inside(e).map((p) => new Para(e, p, file)));

/** The lines of a block, as letter.js wants them. */
export const linesOf = (e, file) => isParagraph(e) ? [say(read(e, file))] : inside(e).map((p) => say(read(p, file)) + TABLE);
