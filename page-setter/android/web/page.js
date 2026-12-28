// Puts the text on pages. The document itself is one long text that anybody can write in; it is never cut up. What makes pages of it are floats that stand before it:
// for each page one without any width, as high as the text there, and one as wide as the paper, over the lower edge of the page, the space below it, and the upper edge of
// the next one. No line can stand beside that one, so the browser itself goes on with the text on the next page, in the middle of a paragraph too, while somebody writes.
// How high the text of each page is, is worked out here, so that no heading is left alone at the end of a page, and no single line of a paragraph.
import { CM } from './plan.js';

const PX = 96 / 72, BETWEEN = 24, NEAR = 0.5, SLOW = 12;                        // px in a pt; between two sheets; what may be wrong with a measure; ms
/** A paragraph without anything that takes room. */
export const isEmpty = (e) => e.localName !== 'table' && !/\S/.test(e.textContent) && !e.querySelector('img,.x,.t,br:not(:last-child),br.page');
const make = (tag, name) => { const e = document.createElement(tag); if (name) e.className = name; return e; };

export class Pages {
  boxes = new WeakMap(); pages = []; shown = new Map(); scale = 1; notes = new Map();
  fluid = false;                                                                // the text is as wide as the screen, and has no pages

  /** main: what scrolls; in it stage, and there sheets, flow (gaps and doc) and edges, one above the other. */
  constructor(main) {
    this.main = main;
    for (const n of ['room', 'stage', 'sheets', 'flow', 'gaps', 'doc', 'edges', 'probe']) this[n] = main.querySelector('#' + n);
    main.addEventListener('scroll', () => this.draw(), { passive: true });
  }

  open(file) {
    this.file = file; this.pages = [];
    this.gaps.textContent = '';
    this.paper();
  }

  /** Shows the text on pages, or as wide as the screen. measure() of the editor has to follow. */
  view(fluid) {
    this.fluid = fluid;
    this.main.classList.toggle('fluid', fluid);
    this.stage.style.transform = this.room.style.width = this.room.style.height = this.doc.style.minHeight = '';
    if (fluid) this.scale = 1;
  }

  // ---------- the paper ----------
  /** Works out the paper of each section. To be called again when a margin, a header or a footer has changed. ends: the blocks that end a section, in their order. */
  paper(ends) {
    this.order = ends ? ends.map((e) => e.dataset.sect).join() : this.file.sections.map((_, i) => i).join();
    const { file } = this, all = [...this.order.split(',').filter(Boolean).map((i) => file.sections[i]), file.last], even = file.settings?.one('w:evenAndOddHeaders') !== undefined, edges = {};
    this.wide = Math.max(...all.map((s) => s.wide)) * PX;
    this.sections = all.map((s) => {
      Object.assign(edges, s.edges);                                            // what a section does not say is as in the one before
      const text = (s.wide - (s.left + s.right) * CM) * PX, of = (side) => { const get = (kind) => file.edges[edges[side + ' ' + kind]]; return { default: get('default'), first: s.first ? get('first') : get('default'), even: even ? get('even') : get('default') }; };
      const head = of('header'), foot = of('footer'), most = (o) => Math.max(...Object.values(o).map((e) => this.high(e, text)));
      const top = Math.max(s.top * CM * PX, s.head * CM * PX + most(head)), bottom = Math.max(s.bottom * CM * PX, s.foot * CM * PX + most(foot));
      return { s, head, foot, text, wide: s.wide * PX, high: s.high * PX, at: (this.wide - s.wide * PX) / 2, top, bottom, left: s.left * CM * PX, right: s.right * CM * PX, room: Math.max(100, s.high * PX - top - bottom), fresh: s.kind !== 'continuous' };
    });
    const main = this.sections.at(-1), side = (z) => this.fluid ? '--l:16px;--r:16px;--high:80vh' : `--l:${z.at + z.left}px;--r:${this.wide - z.at - z.wide + z.right}px;--high:${z.room}px`;
    this.flow.style.paddingTop = this.fluid ? '16px' : this.sections[0].top + 'px';
    this.stage.style.width = this.fluid ? '' : this.wide + 'px';
    this.doc.style.cssText = this.probe.style.cssText = this.side = side(main);
    this.rules ??= document.head.appendChild(make('style'));
    this.rules.textContent = this.sections.map((z, i) => side(z) === side(main) ? '' : `[data-z="${i}"]{${side(z)}}`).join('');
    this.odd = this.sections.map((z) => side(z) !== side(main));
    this.least = Math.min(...this.sections.map((z) => z.room));
    this.boxes = new WeakMap(); this.zs = undefined; this.shown.clear();
    this.sheets.textContent = this.edges.textContent = '';
  }

  /** How high a header or footer is. */
  high(edge, wide) {
    if (!edge?.html) return 0;
    const box = make('div', 'edge w');
    box.style.width = wide + 'px'; box.innerHTML = edge.html;
    this.probe.append(box);
    const h = box.offsetHeight;
    box.remove();
    return h;
  }

  // ---------- measuring ----------
  /** The place of an element in the text, in px of the page, whatever the zoom is. */
  top(e) { return (e.getBoundingClientRect().top - this.flow.getBoundingClientRect().top) / this.scale; }

  /** What is known about a block: how high it would be if no page ended in it, and what it wants. */
  box(e) {
    let b = this.boxes.get(e);
    if (b) return b;
    const own = this.file.p.get(+e.dataset.p || 0).look, style = this.file.styles.p(e.dataset.s), says = (k) => own[k] ?? style[k];
    if (e.localName === 'table') {
      const rows = [...e.tBodies].flatMap((t) => t.className === 'g' ? [t] : [...t.rows]), heads = [...e.rows].findIndex((r) => r.dataset.h === undefined);
      const high = rows.map((r) => r.getBoundingClientRect().height / this.scale - 1);
      b = { rows: high, h: high.reduce((a, h) => a + h, 1), after: parseFloat(getComputedStyle(e).marginBottom) || 0, heads: rows[0]?.localName === 'tr' && heads > 0 && heads < rows.length ? heads : 0 };
    } else {
      const empty = isEmpty(e);
      if (empty !== ('e' in e.dataset)) e.toggleAttribute('data-e', empty);     // an empty line would find room beside the float of a page end: it has to be a box of its own
      if ('tall' in e.dataset) delete e.dataset.tall;
      b = this.size(e);
      if (b.solid && b.h > this.least) { e.dataset.tall = ''; b = this.size(e); }                  // such a box does not go on over the end of a page: one that no page can hold is none
      Object.assign(b, { keep: says('keepNext'), whole: says('keepLines'), loose: says('widow') === false, fresh: says('breakBefore'), breaks: e.querySelector('br.page') !== null, notes: e.querySelector('[data-note]') !== null });
    }
    this.boxes.set(e, b);
    return b;
  }

  /** The size of a paragraph, as if no page ended in it. */
  size(e) {
    const top = this.top(e), page = this.pageAt(top), h = e.getBoundingClientRect().height / this.scale, css = getComputedStyle(e);
    const b = { h, solid: css.display === 'flow-root', above: parseFloat(css.paddingTop) + parseFloat(css.borderTopWidth), after: parseFloat(css.marginBottom) || 0 };
    if (page && (top < page.from - NEAR || page.then && top + h > page.end + NEAR)) this.copy(e, (c) => b.h = c.getBoundingClientRect().height / this.scale);
    return b;
  }

  /** Measures a copy of a block, that no page end can disturb. */
  copy(e, look) { const c = e.cloneNode(true); this.probe.append(c); look(c); c.remove(); }

  /** Where the lines of a paragraph end: [top of the first, end of the first, end of the second, ...], from the top of the block. b.blank: which of them are empty. */
  lines(e, b) {
    if (b.lines) return b.lines;
    const look = (c) => {
      const box = c.getBoundingClientRect(), r = document.createRange(), css = getComputedStyle(c), all = [];
      r.selectNodeContents(c);
      const rects = [...r.getClientRects()].filter((q) => q.height > 0).sort((p, q) => p.top - q.top);
      for (const q of rects) { const l = all.at(-1); if (l && q.top < l[1] - Math.min(q.height, l[1] - l[0]) / 2) { l[1] = Math.max(l[1], q.bottom); l[2] += q.width; } else all.push([q.top, q.bottom, q.width]); }
      const of = (y) => (y - box.top) / this.scale, high = parseFloat(css.paddingTop) + parseFloat(css.borderTopWidth), low = of(box.bottom) - parseFloat(css.paddingBottom) - parseFloat(css.borderBottomWidth);
      const above = of(all[0]?.[0] ?? 0) - high, below = low - of(all.at(-1)?.[1] ?? 0), share = Math.min(1, Math.max(0, below / (above + below))) || 0;                  // how the space between two lines belongs to them
      b.lines = [high, ...all.slice(1).map((l, i) => of(all[i][1] + (l[0] - all[i][1]) * share)), low];
      b.blank = all.map((l) => l[2] < NEAR);
      if (b.breaks) b.breaks = [...c.querySelectorAll('br.page')].map((x) => { r.selectNode(x); const y = r.getClientRects()[0]?.top ?? box.top; let n = all.findIndex((l) => y < l[1] - 1); if (n < 0) n = all.length - 1; return n + 1; });
      if (b.notes) b.notes = [...c.querySelectorAll('[data-note]')].map((x) => { const y = x.getBoundingClientRect().top + 2; let n = all.findIndex((l) => y < l[1]); if (n < 0) n = all.length - 1; return { line: n + 1, text: x.textContent + ' ' + x.dataset.note }; });
    };
    if (this.pages.length) this.copy(e, look); else look(e);                    // before there are pages nothing disturbs the block itself
    return b.lines;
  }

  /** Forgets what is known about blocks that have changed. */
  forget(blocks) { for (const e of blocks) this.boxes.delete(e); }

  // ---------- where the pages end ----------
  /** Works out all pages, and moves what has to move. lazy: not now, when the browser would need long for that. Returns whether it was done. */
  update(lazy) {
    const list = this.list = [...this.doc.children], order = list.filter((e) => e.dataset.sect !== undefined);
    if (order.map((e) => e.dataset.sect).join() !== this.order) this.paper(order);
    if (this.sections.length > 1) this.mark(list);
    if (this.fluid) { this.gaps.textContent = ''; this.pages = []; return true; }
    if (this.pages.length) { let n = 0; for (const e of list) if (!this.boxes.has(e) && ++n > 40) { this.gaps.textContent = ''; this.pages = []; break; } }        // much is new: it is measured faster without pages
    const pages = [];
    for (let at = { i: 0, k: 0 }; at; at = pages.at(-1).then) pages.push(this.fill(at, pages.length > 0));
    return this.place(pages, lazy);
  }

  /** Gives each block the number of its section: z is that of the page it stands on. The sides of the paper that are not those of the last section are marked on the block. */
  mark(list) {
    let z = 0;
    this.zs = list.map((e) => {
      const mark = this.odd[z] ? String(z) : undefined;
      if (e.dataset.z !== mark) if (mark === undefined) delete e.dataset.z; else e.dataset.z = mark;
      return e.dataset.sect === undefined ? z : z++;
    });
  }

  /** Where the first line or row of a block ends. */
  first(e) { const b = this.box(e); return b.rows ? b.rows[0] : b.solid ? b.h : this.lines(e, b)[1]; }

  /**
   * One page. at: its first block, and how many lines or rows of that are on the pages before. Gives { i, k, s, z, limit, lead, notes, used, next, then }.
   * used: the end of the last line on it; next: where the first line that is not on it any more would end; then: where the next page begins.
   */
  fill(at, later) {
    const { list } = this, z = this.sections.length > 1 ? this.zs[at.i] : 0, s = this.sections[z], page = { ...at, z, s, limit: s.room, lead: 0, notes: [] }, tops = [];
    const end = (i, k, used, next) => Object.assign(page, { used, next, then: { i, k } });
    const before = (i, y) => {                                                  // it ends before a block, and before the headings that stand above that one
      let c = i;
      while (c - 1 > at.i && this.box(list[c - 1]).keep) c--;
      if (c - 1 === at.i && at.k === 0 && this.box(list[at.i]).keep) c = i;     // nothing else is on this page
      if (c < i) y = tops[c];
      return end(c, 0, y - this.box(list[c - 1]).after, y + this.first(list[c]));
    };
    let y = 0, { i, k } = at;
    if (k > 0 && this.box(list[i]).heads) { const b = this.box(list[i]), lead = b.rows.slice(0, b.heads).reduce((a, h) => a + h, 0); if (k >= b.heads && lead < s.room / 2) { page.heads = list[i]; page.lead = lead; } }
    for (; i < list.length; i++, k = 0) {
      const e = list[i], b = this.box(e), room = () => page.limit - page.lead + NEAR;
      if (i > at.i && (b.fresh || list[i - 1].dataset.sect !== undefined && this.sections[this.zs?.[i]]?.fresh)) return end(i, 0, y - this.box(list[i - 1]).after, y + this.first(e));
      tops[i] = y;
      if (b.rows) {
        for (let r = k; r < b.rows.length; r++) {
          const h = b.rows[r];
          if (y + h + 1 > room()) {                                             // 1: the line below the last row
            if (y > 0) return i > at.i && r <= Math.max(1, b.heads) ? before(i, tops[i]) : end(i, r, y + 1, y + h + 1);     // the heading of a table is not left alone
            page.limit = h + page.lead + 1;                                     // a row that no page can hold: this sheet is longer
          }
          y += h;
        }
        y += 1 + b.after;
        continue;
      }
      if (b.solid) {
        if (y > 0 && y + b.h > room()) return before(i, y);
        y += b.h + b.after;
        continue;
      }
      let low = i === at.i && k === 0 && later ? b.above : 0;                   // the space above a paragraph is not seen at the top of a page
      if (k === 0 && !b.breaks && !b.notes && y + b.h - low <= room()) { y += b.h - low + b.after; continue; }
      const lines = this.lines(e, b), n = lines.length - 1, turn = (at) => {     // empty lines are not seen at the top of a page
        let next = at;
        while (next < n && b.blank[next]) next++;
        if (next === n && i + 1 === list.length) return Object.assign(page, { used: y + b.h - low });
        return end(next < n ? i : i + 1, next < n ? next : 0, y + lines[at] - low, at < n ? y + lines[at + 1] - low : y + b.h - low + b.after + this.first(list[i + 1]));
      };
      if (k > 0) low = lines[k];
      let last = k;
      while (last < n) {
        const notes = b.notes ? b.notes.filter((x) => x.line === last + 1) : [], h = notes.reduce((a, x) => a + this.note(x.text, s.text), notes.length && !page.notes.length ? 6 : 0);
        const more = y + lines[last + 1] - low - (room() - h);
        if (more > 0) { if (last > k || y > 0) break; page.limit += more; }     // a line that no page can hold: this sheet is longer
        page.limit -= h; page.notes.push(...notes.map((x) => x.text));
        last++;
        if (b.breaks && b.breaks.includes(last)) return turn(last);             // a page break stands in this line
      }
      if (last === n) { y += b.h - low + b.after; continue; }
      let stay = b.whole && k === 0 && b.h <= s.room ? 0 : last;
      if (!b.loose) { if (n - stay === 1) stay--; if (k === 0 && stay === 1) stay = 0; }            // no single line, neither here nor on the next page
      if (stay <= k) { if (k === 0 && y > 0) return before(i, y); stay = last; }
      return turn(stay);
    }
    return Object.assign(page, { used: y });
  }

  /** How high a note at the foot of a page is. */
  note(text, wide) {
    const key = wide + text;
    if (!this.notes.has(key)) { const e = make('div', 'note'); e.style.width = wide + 'px'; e.textContent = text; this.probe.append(e); this.notes.set(key, e.offsetHeight); e.remove(); }
    return this.notes.get(key);
  }

  /** Sets the floats, and with them the sheets. */
  place(pages, lazy) {
    const high = [], begin = performance.now();
    let y = 0;
    for (const p of pages) {
      const room = p.limit - p.lead;
      p.sheet = y; p.high = p.s.high + Math.max(0, p.limit - p.s.room); p.from = y + p.s.top + p.lead;
      p.end = p.from + (p.then ? Math.min((p.used + p.next) / 2, Math.max(room, p.used + 3 * NEAR)) : room);
      y += p.high + BETWEEN;
    }
    for (let n = 0; n < pages.length - 1; n++) high.push(pages[n].end - pages[n].from, pages[n + 1].from - pages[n].end);
    const all = high.map((h) => h.toFixed(2)), moves = all.length !== this.gaps.childElementCount || all.some((h, i) => h !== this.heights[i]);
    if (moves) {
      if (lazy && this.cost > SLOW) return false;
      while (this.gaps.childElementCount > all.length) this.gaps.lastChild.remove();
      while (this.gaps.childElementCount < all.length) this.gaps.append(make(this.gaps.childElementCount % 2 ? 'b' : 'i'));
      [...this.gaps.children].forEach((e, i) => { if (all[i] !== e.dataset.h) e.style.height = (e.dataset.h = all[i]) + 'px'; });
      this.heights = all;
    }
    this.pages = pages;
    this.all = y - BETWEEN;
    this.doc.style.minHeight = this.all - this.sections[0].top - pages.at(-1).s.bottom + 'px';
    this.zoom(this.scale);
    if (moves) this.cost = performance.now() - begin;                           // with the layout, which draw() has asked for
    return true;
  }

  /** The page at a height of the stage. */
  pageAt(y) { let a = 0, b = this.pages.length - 1; while (a < b) { const m = a + b + 1 >> 1; if (this.pages[m].sheet <= y) a = m; else b = m - 1; } return this.pages[a]; }

  // ---------- what is seen ----------
  zoom(scale) {
    this.scale = scale;
    this.stage.style.transform = scale === 1 ? '' : `scale(${scale})`;
    this.room.style.width = this.wide * scale + 'px'; this.room.style.height = this.all * scale + 'px';
    this.draw(true);
  }

  /** Draws the sheets that can be seen, with header and footer. */
  draw(all) {
    if (!this.pages.length) return;
    const view = this.main.getBoundingClientRect(), y = (view.top - this.room.getBoundingClientRect().top) / this.scale, high = view.height / this.scale, a = this.pages.indexOf(this.pageAt(y - high / 2)), b = this.pages.indexOf(this.pageAt(y + high * 1.5));
    if (!all && a === this.a && b === this.b) return;
    this.a = a; this.b = b;
    for (const [n, s] of this.shown) if (n < a || n > b) { s.sheet.remove(); s.edge.remove(); this.shown.delete(n); }
    for (let n = a; n <= b; n++) {
      let s = this.shown.get(n);
      if (!s) { s = { sheet: make('div', 'sheet'), edge: make('div', 'edges') }; this.shown.set(n, s); this.sheets.append(s.sheet); this.edges.append(s.edge); }
      const p = this.pages[n], place = `left:${p.s.at}px;top:${p.sheet}px;width:${p.s.wide}px;height:${p.high}px`, key = place + [n, this.pages.length, p.z, p.lead, p.notes.length];
      if (s.key === key && s.head === p.heads) continue;
      s.key = key; s.head = p.heads;
      s.sheet.style.cssText = s.edge.style.cssText = place;
      s.edge.replaceChildren(...this.edge(n));
      this.finish(s.edge);
    }
  }

  /** Header, footer, notes and the repeated heading of a table on one page. */
  edge(n) {
    const p = this.pages[n], { s } = p, first = n === 0 || this.pages[n - 1].z !== p.z, kind = first ? 'first' : n % 2 ? 'even' : 'default', all = [];
    const add = (name, html, css) => { const e = make('div', name); e.style.cssText = `left:${s.left}px;width:${s.text}px;${css}`; if (typeof html === 'string') e.innerHTML = html; else e.append(html); all.push(e); return e; };
    let number = n + 1;
    for (let i = n; i >= 0; i--) if ((i === 0 || this.pages[i - 1].z !== this.pages[i].z) && this.pages[i].s.s.start >= 0) { number = this.pages[i].s.s.start + n - i; break; }
    for (const [side, edge] of [['head', s.head[kind]], ['foot', s.foot[kind]]]) {
      if (!edge?.html) continue;
      const e = add('edge w ' + side, edge.html, side === 'head' ? `top:${s.s.head * CM * PX}px` : `bottom:${s.s.foot * CM * PX}px`);
      e.dataset.edge = edge.name;
      for (const x of e.querySelectorAll('[data-f]')) if (x.dataset.f !== 'math') x.textContent = x.dataset.f === 'PAGE' ? number : this.pages.length;
    }
    if (p.heads) { const t = p.heads.cloneNode(false), body = make('tbody'); body.append(...[...p.heads.rows].slice(0, this.box(p.heads).heads).map((r) => r.cloneNode(true))); t.append(body); add('w again', t, `top:${s.top}px;--l:0px;--r:0px`); }
    if (p.notes.length) add('notes', '', `bottom:${s.bottom}px`).append(...p.notes.map((t) => { const e = make('div', 'note'); e.textContent = t; return e; }));
    return all;
  }

  /** What only a script can do in a new piece of the document: pictures are loaded, and tabs get their width. */
  finish(root) {
    for (const i of root.querySelectorAll('img[data-m]:not([src])')) this.file.picture(i.dataset.m).then((u) => i.src = u, () => i.alt ||= 'Photo');
    const done = new Set();
    for (const t of root.querySelectorAll('.t')) { const p = t.closest('p,h1,h2,h3'); if (p && !done.has(p)) { done.add(p); this.tabs(p); } }
  }

  /** Tabs go to the places that the paragraph says, and behind those to every half inch. */
  tabs(p) {
    const stops = (this.file.p.get(+p.dataset.p || 0).look.tabs ?? this.file.styles.p(p.dataset.s).tabs)?.filter((s) => !['clear', 'bar', 'num'].includes(s.side)).sort((a, b) => a.at - b.at);
    if (!stops?.length) return;
    const all = [...p.querySelectorAll('.t')], css = getComputedStyle(p), z = this.scale;
    for (const t of all) t.style.cssText = 'display:inline-block;width:0;text-indent:0';
    const left = p.getBoundingClientRect().left / z - parseFloat(css.marginLeft) + parseFloat(css.getPropertyValue('--l')), r = document.createRange();       // where the text of the page begins
    all.forEach((t, i) => {
      const x = t.getBoundingClientRect().left / z - left, stop = stops.find((s) => s.at * PX > x + 1);
      if (!stop) { t.style.cssText = `display:inline-block;width:${(48 - x % 48).toFixed(1)}px;text-indent:0`; return; }
      r.setStartAfter(t); if (all[i + 1]) r.setEndBefore(all[i + 1]); else r.setEnd(p, p.childNodes.length);
      const text = stop.side === 'left' || stop.side === 'start' ? 0 : r.getBoundingClientRect().width / z + 1, wide = stop.at * PX - x - (stop.side === 'center' ? text / 2 : text);
      t.style.width = Math.max(4, wide).toFixed(1) + 'px';
      t.classList.toggle('dots', !['none', undefined].includes(stop.leader));
    });
  }
}



