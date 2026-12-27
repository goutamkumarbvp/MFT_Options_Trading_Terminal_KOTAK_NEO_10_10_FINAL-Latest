// The CSS of a document: a rule for each style in the file, for each list, and for each format that a paragraph or a piece of text has of its own.
// They are for everything in an element with the class w. A later rule wins: styles, lists, formats.
import { lettersCss, lineOf, paragraphCss } from './format.js';

const named = (id) => `"${id.replace(/["\\]/g, '\\$&')}"`;

export class Look {
  styles = new CSSStyleSheet(); lists = new CSSStyleSheet(); formats = new CSSStyleSheet();

  constructor() { document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.styles, this.lists, this.formats]; }

  open(file) {
    this.file = file;
    this.restyle();
    this.lists.replaceSync([...file.lists.used].map((k) => this.list(...k.split(' '))).join('\n'));
    file.lists.shown = (id, level) => this.lists.insertRule(`@media all{${this.list(id, level)}}`, this.lists.cssRules.length);
    const rules = [];
    for (const f of [file.p, file.r]) {
      const rule = (n) => { const on = `.w [data-${f.kind}="${n}"]`; return `${on}{${f.css(f.get(n).look)}}${f.get(n).look.same ? `${on}:has(+ ${on.slice(3)}){margin-bottom:0}` : ''}`; };
      for (let n = 1; n < f.list.length; n++) rules.push(rule(n));
      f.added = (n) => this.formats.insertRule(`@media all{${rule(n)}}`, this.formats.cssRules.length - 1);
    }
    this.formats.replaceSync(rules.join('\n') + '\n.w [lang="hi"]{--h:var(--hh)}');
  }

  /** After a style has changed. */
  restyle() {
    const { styles } = this.file, { normal } = styles, css = (id, table) => { const r = styles.r(id); return `${paragraphCss(styles.p(id, table))};${lettersCss(r)};--h:${lineOf(r.font)}`; };
    const all = [`.w{--hh:${lineOf(styles.r().hindi ?? 'Mangal')}}`, `.w :where(p,h1,h2,h3){${css(normal)}}`], which = (id) => id === normal ? 'p:not([data-s])' : `[data-s=${named(id)}]`;
    for (const s of styles.list.values()) if (s.type === 'table') { const p = Object.assign({}, ...styles.chain(s.id).map((x) => x.p)); if (Object.keys(p).length) all.push(`.w :where([data-ts=${named(s.id)}] p:not([data-s])){${css(normal, p)}}`); }
    for (const s of styles.list.values()) {
      if (s.type !== 'paragraph') continue;
      if (s.id !== normal) all.push(`.w ${which(s.id)}{${css(s.id)}}`);
      if (styles.p(s.id).same) all.push(`.w ${which(s.id)}:has(+ ${which(s.id)}){margin-bottom:0}`);         // no space between two of the same style
    }
    this.styles.replaceSync(all.join('\n'));
  }

  /** The items of a list on one level: their place, and how the label looks. */
  list(id, level) {
    const l = this.file.lists.of(+id, +level);
    if (!l) return `.w{}`;
    const { font, hindi, size, ...look } = l.letters, on = `.w :where([data-lv="${level}"])[data-num="${id}"]`, first = l.first ?? 0;
    return `${on}{${paragraphCss({ left: l.left, first })}}${on}::before{min-width:${l.after === 'tab' ? Math.max(0, -first) : 0}pt;${l.after === 'nothing' ? '' : `padding-right:${l.after === 'space' || first >= 0 ? '.3em' : '1pt'};`}${lettersCss(look)}}`;
  }
}
