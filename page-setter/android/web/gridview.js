// A sheet on the screen. Only the cells that can be seen are in the page: while the user scrolls, others take their place. Rows and columns that stay lie in
// panes of their own, which the browser itself keeps at the edge. All panes count from the same corner.
import { HIGH, WIDE } from './cells.js';
import { letters, shown } from './formula.js';
import { safe } from './text.js';
import { fingers } from './ui.js';

const HEAD = 26, MOST = 3e7, NEAR = 0.6;                                        // px of the letters above the columns; what a browser can lay out; screens that are drawn beside the one that is seen
const PANES = ['main', 'left', 'top', 'corner'], TINTS = ['#1f6fd1', '#c2410c', '#7c3aed', '#0f766e', '#be185d'];
const make = (name, ...kids) => { const e = document.createElement('div'); e.className = name; e.append(...kids); return e; };
const high = (size) => Math.round(size * 1.627 + 2);                            // px of a row that a line in this size needs

/** Where rows, or columns, begin, one after the other. */
class Axis {
  constructor(count, size) { this.size = size; this.sums = new Float64Array(count + 2); this.count = count; this.fill(1); }
  fill(from) { const { sums, size } = this; for (let i = from; i <= this.count; i++) sums[i + 1] = sums[i] + size(i); }
  at(i) { return this.sums[Math.min(i, this.count + 1)]; }
  of(i) { return this.at(i + 1) - this.at(i); }
  /** The one at this place; the first or last one beyond the ends. */
  find(px) { const { sums } = this; let a = 1, z = this.count; while (a < z) { const i = (a + z + 1) >> 1; if (sums[i] <= px) a = i; else z = i - 1; } return a; }
  longer(count) { const { sums, count: was } = this; this.sums = new Float64Array(count + 2); this.sums.set(sums); this.count = count; this.fill(was + 1); }
}

export class GridView {
  z = 1; box = [1, 1, 1, 1]; at = [1, 1]; marks = new Set(); fits = new WeakMap(); pen = document.createElement('canvas').getContext('2d'); rules = new Set();

  /** main: the element that scrolls. on: { tap(hit), menu(hit), chosen(), sized(rows, px): the chosen rows or columns, undefined: as they need } */
  constructor(main, on) {
    this.main = main; this.on = on;
    this.panes = Object.fromEntries(PANES.map((name) => { const p = { e: make('pane ' + name), rows: new Map(), lines: make('lines'), heads: make('heads'), joined: make('joined'), over: make('over') }; p.e.append(p.lines, p.joined, p.over, ...name === 'main' ? [] : [p.heads]); return [name, p]; }));
    this.space = make('space', ...PANES.map((name) => this.panes[name].e)); this.probe = make('probe');
    this.style = document.head.appendChild(document.createElement('style'));
    main.append(this.space, this.probe);
    main.addEventListener('scroll', () => { this.frame ??= requestAnimationFrame(() => { this.frame = undefined; this.draw(); }); }, { passive: true });
    this.hands();
  }

  // ---------- what is shown ----------
  /** Another sheet. */
  open(sheet, z = this.z) {
    if (sheet.book !== this.book) { this.book = sheet.book; this.style.textContent = ''; this.rules.clear(); }
    this.sheet = sheet; this.z = z; this.marks = new Set(); this.known = this.cols = undefined; this.wiped = true;
    this.main.scrollTo(0, 0);
    this.draw();
  }

  /** px of a column at its own size. */
  width(c) { const { sheet } = this, { digit } = this.book.styles; return sheet.col(c)?.hidden ? 0 : Math.trunc((256 * sheet.width(c) + Math.trunc(128 / digit)) / 256 * digit); }
  height(r) { const { sheet } = this, row = sheet.rows[r]; if (row ? row.hidden : sheet.usual.hidden) return 0; const px = row?.high; if (px !== undefined) return Math.round(px * 4 / 3); const own = row && this.fits.get(row); return own?.cols === sheet.cols ? own.high : Math.round(sheet.usual.high * 4 / 3); }

  /** Counts the places of rows and columns again, as far as they have changed. */
  measure() {
    const { sheet } = this, { rows, cols } = sheet;
    if (this.widths !== cols || !this.cols) { this.widths = cols; this.cols = new Axis(Math.min(WIDE, Math.max(this.cols?.count ?? 26, sheet.wide + 8)), (c) => this.width(c)); this.wiped = true; this.known = undefined; }
    if (this.known === rows) return;
    const count = Math.min(HIGH, Math.max(this.rows && this.known ? this.rows.count : 100, sheet.last + 60));
    if (!this.known || !this.rows) this.rows = new Axis(count, (r) => this.height(r));
    else {
      if (count > this.rows.count) this.rows.longer(count);
      let first = 0;
      for (let r = 1; r < Math.max(rows.length, this.known.length) && !first; r++) if (rows[r] !== this.known[r] && this.height(r) !== this.rows.of(r)) first = r;
      if (first) this.rows.fill(first);
    }
    this.known = rows;
  }

  /** The rows and columns that stay; none when they would fill the screen. */
  get frozen() { const { main, sheet: { frozen: [r, c] }, z } = this; return [HEAD + this.rows.at(r + 1) * z > main.clientHeight * 0.6 ? 0 : r, this.side + this.cols.at(c + 1) * z > main.clientWidth * 0.6 ? 0 : c]; }
  x(c) { return this.side + Math.round(this.cols.at(c) * this.z); }
  y(r) { return HEAD + Math.round(this.rows.at(r) * this.z); }

  /** Draws what can be seen, and a little more on all sides. */
  draw() {
    const { main, sheet, z, panes } = this;
    if (!sheet || !main.clientHeight) return;
    this.measure();
    const { rows, cols } = this, digits = String(rows.count).length;
    this.side = Math.max(34, digits * 8 + 14);
    let [fr, fc] = this.frozen, top = this.y(fr + 1), left = this.x(fc + 1);
    // beyond the end there is always more
    if (rows.find((main.scrollTop + 2 * main.clientHeight) / z) >= rows.count && rows.count < HIGH && rows.at(rows.count) * z < MOST) rows.longer(Math.min(HIGH, rows.count + 200));
    if (cols.find((main.scrollLeft + 2 * main.clientWidth) / z) >= cols.count && cols.count < WIDE) cols.longer(Math.min(WIDE, cols.count + 12));
    const across = main.clientWidth, down = main.clientHeight, x = main.scrollLeft, y = main.scrollTop;
    const seen = [rows.find((y + top - HEAD) / z), cols.find((x + left - this.side) / z), rows.find((y + down - HEAD) / z), cols.find((x + across - this.side) / z)], was = this.window;
    const more = Math.ceil((seen[2] - seen[0] + 1) * NEAR), wide = Math.ceil((seen[3] - seen[1] + 1) * NEAR), clear = (a, b, end, by) => a <= 1 || b - a > by / 3 || end;
    if (!this.wiped && was && this.shown === sheet.rows && this.joins.of === sheet.merges && was.z === z && was.fr === fr && was.fc === fc && was[0] <= Math.max(fr + 1, seen[0] - (more >> 1)) && was[2] >= Math.min(rows.count, seen[2] + (more >> 1)) && was[1] <= Math.max(fc + 1, seen[1] - (wide >> 1)) && was[3] >= Math.min(cols.count, seen[3] + (wide >> 1))) return;
    let r0 = Math.max(fr + 1, seen[0] - more), r1 = Math.min(rows.count, seen[2] + more);
    const same = !this.wiped && was && was.z === z && was.fc === fc && was[1] <= Math.max(fc + 1, seen[1] - (wide >> 1)) && was[3] >= Math.min(cols.count, seen[3] + (wide >> 1)), c0 = same ? was[1] : Math.max(fc + 1, seen[1] - wide), c1 = same ? was[3] : Math.min(cols.count, seen[3] + wide);

    // rows that have to be as high as their text
    const before = this.y(seen[0]);
    if (this.fit([...Array(fr).keys()].map((i) => i + 1).concat(Array.from({ length: r1 - r0 + 1 }, (_, i) => r0 + i)))) { top = this.y(fr + 1); r1 = Math.min(rows.count, Math.max(r1, rows.find((y + down - HEAD) / z) + 2)); const moved = this.y(seen[0]) - before; if (moved && y > 0) main.scrollTop = y + moved; }

    this.window = Object.assign([r0, c0, r1, c1], { z, fr, fc }); this.shown = sheet.rows;
    this.space.style.cssText = `width:${Math.max(across, this.x(cols.count + 1))}px;height:${Math.max(down, this.y(rows.count + 1))}px;--z:${z}`;
    panes.corner.e.style.cssText = `width:${left}px;height:${top}px`; panes.top.e.style.height = top + 'px'; panes.left.e.style.width = left + 'px';
    panes.corner.e.classList.toggle('low', fr > 0); panes.top.e.classList.toggle('low', fr > 0); panes.corner.e.classList.toggle('far', fc > 0); panes.left.e.classList.toggle('far', fc > 0);
    if (this.wiped || !this.joins || this.joins.of !== sheet.merges) { this.joins = Object.assign(sheet.merges.filter((m) => m), { of: sheet.merges }); this.wiped = true; }
    const wiped = this.wiped || !was || was.z !== z || was.fr !== fr || was.fc !== fc;
    this.pane(panes.main, r0, r1, c0, c1, wiped); this.pane(panes.top, 1, fr, c0, c1, wiped); this.pane(panes.left, r0, r1, 1, fc, wiped); this.pane(panes.corner, 1, fr, 1, fc, wiped);
    this.wiped = false;
    this.heads(); this.choose();
  }

  /** One of the panes: these rows and columns. */
  pane(p, r0, r1, c0, c1, wiped) {
    const { sheet } = this, none = r1 < r0 || c1 < c0;
    if (none) { for (const { e } of p.rows.values()) e.remove(); p.rows.clear(); p.lines.replaceChildren(); p.joined.replaceChildren(); return; }
    const left = this.x(c0), right = this.x(c1 + 1), fresh = wiped || p.c0 !== c0 || p.c1 !== c1;
    for (const [r, { e }] of p.rows) if (r < r0 || r > r1 || fresh) { e.remove(); p.rows.delete(r); }
    if (fresh || p.from !== r0 || p.to !== r1) p.lines.innerHTML = sheet.lines ? Array.from({ length: c1 - c0 + 1 }, (_, i) => `<i style="left:${this.x(c0 + i + 1) - 1}px;top:${this.y(r0)}px;height:${this.y(r1 + 1) - this.y(r0)}px"></i>`).join('') : '';
    Object.assign(p, { c0, c1, from: r0, to: r1 });
    const add = document.createDocumentFragment();
    let changed = fresh;
    for (let r = r0; r <= r1; r++) {
      const top = this.y(r), tall = this.y(r + 1) - top, row = sheet.rows[r], below = sheet.rows[this.under(r)], old = p.rows.get(r);
      if (old && old.row === row && old.below === below && old.tall === tall) { if (old.top !== top) { old.top = top; old.e.style.top = top + 'px'; changed = true; } continue; }
      changed = true;
      if (!tall) { old?.e.remove(); p.rows.delete(r); continue; }
      const e = old?.e ?? make(sheet.lines ? 'r' : 'r bare');
      e.style.cssText = `left:${left}px;width:${right - left}px;top:${top}px;height:${tall}px`;
      e.innerHTML = this.row(r, c0, c1, left);
      if (!old) add.append(e);
      p.rows.set(r, { e, row, below, top, tall });
    }
    if (add.childNodes.length) p.joined.before(add);
    if (changed) p.joined.innerHTML = this.joins.map((m) => m[0] <= r1 && m[2] >= r0 && m[1] <= c1 && m[3] >= c0 ? this.join(m) : '').join('');
  }

  /** The next row, or column, that is not hidden. */
  under(r) { const { rows } = this; do r++; while (r < rows.count && rows.of(r) === 0); return r; }
  beside(c) { const { cols } = this; do c++; while (c < cols.count && cols.of(c) === 0); return c; }

  /** A class for a format of the file. */
  rule(s) {
    if (!this.rules.has(s)) {
      this.rules.add(s);
      const k = this.book.styles.look(s), side = { left: 'left', center: 'center', centerContinuous: 'center', right: 'right', justify: 'justify', distributed: 'justify' }[k.side];
      this.style.sheet.insertRule(`.s${s}{${k.css}${k.back ? `;background:#${k.back}` : ''}${side ? `;text-align:${side}` : ''}${k.high === 'top' ? ';justify-content:flex-start' : k.high === 'bottom' ? '' : ';justify-content:center'}${k.wrap ? ';white-space:pre-wrap;overflow-wrap:anywhere' : ''}${k.indent ? `;padding-${side === 'right' ? 'right' : 'left'}:calc(${k.indent * 9 + 3}px * var(--z))` : ''}}`);
    }
    return 's' + s;
  }
  /** How wide a text is in this format, in px of its own size. */
  wide(text, { font }) { const f = `${font.italic ? 'italic ' : ''}${font.bold ? '700 ' : ''}${font.size * 1.26}px "${font.name}",Calibri,sans-serif`; if (this.penned !== f) { this.pen.font = this.penned = f; this.penned = f; } return this.pen.measureText(text).width; }

  /** What a cell shows: { text, kind: n for a number, t for a text, b in the middle, color, faint }. room: px, or nothing when all has to be shown. */
  text(r, c, look, room) {
    const { sheet } = this, x = sheet.cell(r, c);
    if (!x || x.v === null) return x?.f && x.v === null ? { text: '=' + shown(x.f), kind: 't', faint: true } : { text: '', kind: 't' };
    if (typeof x.v !== 'number') { const { text, color } = sheet.seen(r, c); return { text, color, kind: typeof x.v === 'string' ? 't' : 'b' }; }
    const one = this.wide('0', look), { text, color } = sheet.seen(r, c, room === undefined ? undefined : Math.max(1, Math.floor((room - 4) / one)));
    return { text: room !== undefined && this.wide(text, look) > room - 2 ? '#'.repeat(Math.max(1, Math.floor((room - 4) / one))) : text, color, kind: 'n' };
  }

  /** The cells of a row, as HTML. from: the px at which it begins. */
  row(r, c0, c1, from) {
    const { sheet, cols } = this, { styles } = this.book, under = this.under(r), joined = this.joins.length > 0;
    let out = '', first = c0;
    for (let c = c0 - 1, n = 0; c > 0 && n < 40; c--, n++) if (!sheet.empty(r, c)) { if (typeof sheet.value(r, c) === 'string') first = c; break; }              // a long text that begins further left
    for (let c = first; c <= c1; c = c < c0 ? c0 : c + 1) {
      const px = cols.of(c);
      if (px === 0) continue;
      if (joined && sheet.merge(r, c)) continue;
      const s = sheet.format(r, c), look = styles.look(s), next = sheet.look(r, this.beside(c)), low = sheet.look(under, c), some = !sheet.empty(r, c), right = look.lines[2] ?? next.lines[0], bottom = look.lines[3] ?? low.lines[1], start = c === 1 ? look.lines[0] : undefined, top = r === 1 ? look.lines[1] : undefined;
      if (!some && !look.back && !right && !bottom && !start && !top && !this.marks.has(r * WIDE + c)) continue;
      const t = some ? this.text(r, c, look, look.turn ? undefined : px) : { text: '', kind: 't' };
      let a = c, z = c;
      if (t.kind === 't' && t.text !== '' && !look.wrap && !look.turn && !/^(fill|justify|distributed|centerContinuous)$/.test(look.side)) {                       // it runs on over empty cells
        let need = this.wide(t.text, look) + 6 + look.indent * 9 - px;
        const left = look.side === 'right' || look.side === 'center', way = look.side !== 'right', half = look.side === 'center' ? need / 2 : need, free = (n) => n > 0 && n <= cols.count && sheet.empty(r, n) && !(joined && sheet.merge(r, n));
        if (way) for (need = half; need > 0 && free(z + 1); need -= cols.of(z)) z++;
        if (left) for (need = half; need > 0 && free(a - 1); need -= cols.of(a)) a--;
        if (c < c0 && z < c0) continue;
      }
      const at = this.x(a) - from, over = look.back || right && z === c, end = this.x(z + 1) - from - (over ? 0 : 1), css = `left:${at}px;width:${Math.max(0, end - at)}px${right && z === c ? `;border-right:${right}` : ''}${bottom ? `;border-bottom:${bottom}` : ''}${start ? `;border-left:${start}` : ''}${top ? `;border-top:${top}` : ''}${t.color ? `;color:${t.color}` : ''}`;
      out += `<div class="c ${this.rule(s)}${look.side === 'general' && t.kind !== 't' ? ' ' + t.kind : ''}${look.back || bottom ? ' full' : ''}${t.faint ? ' faint' : ''}${this.marks.has(r * WIDE + c) ? ' new' : ''}${look.turn ? look.turn === 255 ? ' tower' : look.turn > 0 ? ' rise fall' : ' rise' : ''}" style="${css}">${safe(t.text)}</div>`;
    }
    return out;
  }

  /** A merged area. */
  join([r, c, z, x]) {
    const { sheet } = this, s = sheet.format(r, c), look = this.book.styles.look(s), left = this.x(c), top = this.y(r), wide = this.x(x + 1) - left, tall = this.y(z + 1) - top;
    if (!wide || !tall) return '';
    const right = sheet.look(r, x).lines[2] ?? sheet.look(r, this.beside(x)).lines[0], bottom = sheet.look(z, c).lines[3] ?? sheet.look(this.under(z), c).lines[1], t = this.text(r, c, look, look.turn ? undefined : wide / this.z), line = sheet.lines && !look.back;
    return `<div class="c ${this.rule(s)}${look.side === 'general' && t.kind !== 't' ? ' ' + t.kind : ''}${t.faint ? ' faint' : ''}${this.marks.has(r * WIDE + c) ? ' new' : ''}${look.turn ? look.turn === 255 ? ' tower' : look.turn > 0 ? ' rise fall' : ' rise' : ''}" style="left:${left}px;top:${top}px;width:${wide}px;height:${tall}px;border-right:${right ?? (line ? 'var(--rule)' : 0)};border-bottom:${bottom ?? (line ? 'var(--rule)' : 0)}${c === 1 && look.lines[0] ? `;border-left:${look.lines[0]}` : ''}${r === 1 && look.lines[1] ? `;border-top:${look.lines[1]}` : ''}${t.color ? `;color:${t.color}` : ''}">${safe(t.text)}</div>`;
  }

  /** Makes rows as high as their text, when the file does not say how high they are. Returns whether one has changed. */
  fit(all) {
    const { sheet, rows } = this, { styles } = this.book, usual = Math.round(sheet.usual.high * 4 / 3), todo = [];
    let out = '';
    for (const r of all) {
      const row = sheet.rows[r];
      if (!row || row.high !== undefined || row.hidden || this.fits.get(row)?.cols === sheet.cols) continue;
      const one = { r, row, high: usual, probes: [] };
      todo.push(one);
      row.cells.forEach((x, c) => {
        const look = styles.look(x.s), line = high(look.font.size);
        if (x.v === null || sheet.merge(r, c)) return;
        one.high = Math.max(one.high, line > usual + 1 ? line : 0);
        if (!look.wrap || typeof x.v !== 'string') return;
        const room = this.cols.of(c);
        if (room && (x.v.includes('\n') || this.wide(x.v, look) > room - 6)) { one.probes.push(line); out += `<div class="c ${this.rule(x.s)}" style="width:${room}px">${safe(x.v)}</div>`; }
      });
    }
    if (!todo.length) return false;
    if (out) {
      this.probe.innerHTML = out;
      const tall = [...this.probe.children].map((e) => e.offsetHeight / parseFloat(getComputedStyle(e).lineHeight));
      this.probe.replaceChildren();
      let i = 0;
      for (const one of todo) for (const line of one.probes) one.high = Math.max(one.high, Math.min(545, Math.round(tall[i++]) * line));
    }
    let first = 0;
    for (const { r, row, high } of todo) { this.fits.set(row, { cols: sheet.cols, high }); if (rows.of(r) !== high && !first) first = r; }
    if (first) rows.fill(first);
    return first > 0;
  }

  /** Cells as a table for paper. The rows that stay on the screen stand at the top of each page. */
  paper([top, left, bottom, right]) {
    const { sheet } = this, { styles } = this.book, all = Array.from({ length: right - left + 1 }, (_, i) => left + i).filter((c) => this.width(c)), rows = Array.from({ length: bottom - top + 1 }, (_, i) => top + i).filter((r) => this.height(r)), some = (list, a, z) => list.filter((n) => n >= a && n <= z).length;
    const line = (r) => `<tr>${all.map((c) => {
      const m = sheet.merge(r, c), s = sheet.format(r, c), look = styles.look(s);
      if (m && (r !== rows.find((n) => n >= m[0]) || c !== all.find((n) => n >= m[1]))) return '';
      const [y, x] = m ?? [r, c], t = this.text(y, x, look, m || look.turn ? undefined : this.width(c)), span = m ? ` colspan="${some(all, m[1], m[3])}" rowspan="${some(rows, m[0], m[2])}"` : '', next = all[all.indexOf(c) + 1], [a, b, right, low] = look.lines;
      return `<td class="${this.rule(s)}${look.side === 'general' && t.kind !== 't' ? ' ' + t.kind : ''}"${span} style="${next && !sheet.empty(r, next) ? 'overflow:hidden;' : ''}${t.color ? `color:${t.color};` : ''}${[['left', a], ['top', b], ['right', right], ['bottom', low]].map(([k, v]) => v ? `border-${k}:${v};` : sheet.lines ? '' : `border-${k}:0;`).join('')}">${safe(t.text)}</td>`;
    }).join('')}</tr>`, stay = rows.filter((r) => r <= sheet.frozen[0]);
    return `<table><colgroup>${all.map((c) => `<col style="width:${this.width(c)}px">`).join('')}</colgroup><thead>${stay.map(line).join('')}</thead><tbody>${rows.slice(stay.length).map(line).join('')}</tbody></table>`;
  }

  /** How wide a column has to be for these cells of it, in letters as the file counts them. */
  needs(sheet, c, top, bottom) {
    const { styles } = sheet.book;
    let most = 0;
    for (let r = top; r <= Math.min(bottom, sheet.last); r++) {
      if (sheet.empty(r, c) || sheet.merge(r, c)) continue;
      const look = styles.look(sheet.format(r, c)), { text } = sheet.seen(r, c);
      for (const line of text.split('\n')) most = Math.max(most, this.wide(line, look) + look.indent * 9);
    }
    return most ? Math.ceil(most + 7) / styles.digit : 0;
  }

  // ---------- letters and numbers at the edges ----------
  heads() {
    const { panes, window: [r0, c0, r1, c1, ], box: [top, left, bottom, right] } = this, { fr, fc } = this.window, all = bottom === HIGH, wide = right === WIDE;
    const column = (c) => { const x = this.x(c), px = this.x(c + 1) - x; return px ? `<b class="${c >= left && c <= right ? all ? 'all' : 'on' : ''}" style="left:${x}px;width:${px}px">${letters(c)}</b>` : ''; };
    const row = (r) => { const y = this.y(r), px = this.y(r + 1) - y; return px ? `<u class="${r >= top && r <= bottom ? wide ? 'all' : 'on' : ''}" style="top:${y}px;height:${px}px;width:${this.side}px">${r}</u>` : ''; };
    const many = (work, a, z) => { let s = ''; for (let i = a; i <= z; i++) s += work(i); return s; };
    panes.top.heads.innerHTML = many(column, c0, c1); panes.left.heads.innerHTML = many(row, r0, r1);
    panes.corner.heads.innerHTML = many(column, 1, fc) + many(row, 1, fr) + `<s style="width:${this.side}px"></s>`;
  }

  // ---------- what is chosen ----------
  /** Chooses cells. at: the one that is written in. */
  select(box, at = [box[0], box[1]]) { this.box = box; this.at = at; this.heads(); this.choose(); this.on.chosen(); }

  /** Shows what is chosen, what is written, and the cells that a formula names. */
  choose() {
    const { panes, box, writing, refs = [], window: { fr, fc } } = this, [top, left] = box, bottom = Math.min(box[2], this.rows.count), right = Math.min(box[3], this.cols.count), area = ([r, c, z, x], name, css = '') => `<div class="${name}" style="left:${this.x(c) - 1}px;top:${this.y(r) - 1}px;width:${this.x(Math.min(x, this.cols.count) + 1) - this.x(c) + 1}px;height:${this.y(Math.min(z, this.rows.count) + 1) - this.y(r) + 1}px${css}"></div>`;
    const [r, c] = this.at, m = this.sheet.merge(r, c) ?? [r, c, r, c], whole = box[2] === HIGH || box[3] === WIDE, one = !whole && top === m[0] && left === m[1] && box[2] === m[2] && box[3] === m[3];
    const out = area([top, left, bottom, right], 'box' + (one ? '' : ' many')) + (one ? '' : area(m, 'at')) + refs.map((a, i) => area(a, 'ref', `;--tint:${TINTS[i % TINTS.length]}`)).join(''), pane = (y, x) => panes[y <= fr ? x <= fc ? 'corner' : 'top' : x <= fc ? 'left' : 'main'].over;
    for (const p of Object.values(panes)) p.over.innerHTML = `<div class="clip">${out}</div>`;
    if (writing !== undefined) { const look = this.sheet.look(r, c); pane(r, c).insertAdjacentHTML('beforeend', `<div class="c ${this.rule(this.sheet.format(r, c))} pen${look.wrap ? '' : ' free'}" style="left:${this.x(m[1])}px;top:${this.y(m[0])}px;min-width:${this.x(m[3] + 1) - this.x(m[1])}px;min-height:${this.y(m[2] + 1) - this.y(m[0])}px;max-width:${Math.max(120, this.main.clientWidth - 8)}px">${safe(writing) || '&nbsp;'}</div>`); }
    if (writing !== undefined || this.still) return;
    const grab = (end, y, x, name) => { const e = make('grab ' + name, make('')); e.dataset.end = end; e.style.cssText = `left:${x}px;top:${y}px`; return e; };
    if (!whole) { pane(top, left).append(grab('0', this.y(top), this.x(left), 'dot')); pane(bottom, right).append(grab('1', this.y(bottom + 1), this.x(right + 1), 'dot')); }
    else if (box[2] === HIGH && box[3] < WIDE) panes[right <= fc ? 'corner' : 'top'].over.append(grab('wide', HEAD / 2, this.x(right + 1), 'grip'));
    else if (box[3] === WIDE && box[2] < HIGH) panes[bottom <= fr ? 'corner' : 'left'].over.append(grab('high', this.y(bottom + 1), this.side / 2, 'grip low'));
  }

  /** The formulas on the screen: [row, column]. */
  get results() { const { sheet, window: w } = this, all = []; for (let r = w[0]; r <= w[2]; r++) sheet.rows[r]?.cells.forEach((x, c) => { if (x.f !== undefined && c >= w[1] && c <= w[3]) all.push([r, c]); }); return all; }

  /** Shows cells as new ones: [row, column]. */
  mark(all) { if (!all.length && !this.marks.size) return; this.marks = new Set(all.map(([r, c]) => r * WIDE + c)); this.wiped = true; this.draw(); }

  /** What is being written into the cell; undefined: nothing. refs: areas that the formula names. */
  write(text, refs = []) { this.writing = text; this.refs = refs; this.choose(); }

  /** Scrolls so that a cell can be seen. */
  reveal(r = this.at[0], c = this.at[1]) {
    const { main } = this, { fr, fc } = this.window ?? { fr: 0, fc: 0 };
    if (!this.rows) return;
    if (r > this.rows.count) { this.rows.longer(Math.min(HIGH, r + 60)); this.wiped = true; this.draw(); }
    if (c > this.cols.count) { this.cols.longer(Math.min(WIDE, c + 8)); this.wiped = true; this.draw(); }
    const top = this.y(r), bottom = this.y(r + 1), left = this.x(c), right = this.x(c + 1), head = this.y(fr + 1), side = this.x(fc + 1);
    if (r > fr) if (top < main.scrollTop + head) main.scrollTop = top - head; else if (bottom > main.scrollTop + main.clientHeight) main.scrollTop = Math.min(top - head, bottom - main.clientHeight + 4);
    if (c > fc) if (left < main.scrollLeft + side) main.scrollLeft = left - side; else if (right > main.scrollLeft + main.clientWidth) main.scrollLeft = Math.min(left - side, right - main.clientWidth + 4);
    this.draw();
  }

  /** What is at a point of the screen: { r, c }, of which one is 0 on a letter or number at the edge. */
  hit(x, y) {
    const { main, window: { fr, fc } } = this, b = main.getBoundingClientRect(), dx = x - b.left, dy = y - b.top, find = (axis, d, edge, stays, scroll) => d < edge ? 0 : axis.find((d < stays ? d - edge : d + scroll - edge) / this.z);
    return { c: find(this.cols, dx, this.side, this.x(fc + 1), main.scrollLeft), r: find(this.rows, dy, HEAD, this.y(fr + 1), main.scrollTop) };
  }

  /** The area that a tap at the edge means, else the cell with the merged one that it is in. */
  area({ r, c }) { return r && c ? this.sheet.merge(r, c) ?? [r, c, r, c] : [r || 1, c || 1, r || HIGH, c || WIDE]; }

  // ---------- fingers ----------
  hands() {
    const { main } = this;
    main.addEventListener('click', (e) => { if (this.sheet && !this.dragged && !e.target.closest('.grip')) this.on.tap(this.hit(e.clientX, e.clientY), e); });
    main.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.sheet || this.dragged) return; this.on.menu(this.hit(e.clientX, e.clientY)); });
    main.addEventListener('pointerdown', (e) => {
      const grab = e.target.closest('.grab'), mouse = e.pointerType === 'mouse' && e.button === 0 && !grab;
      if (!grab && !mouse) return;
      const { end } = grab?.dataset ?? { end: '1' }, hit = this.hit(e.clientX, e.clientY);
      if (mouse && (!hit.r || !hit.c || this.on.busy?.())) return;
      if (grab) e.preventDefault();
      this.drag(e, end, mouse ? [hit.r, hit.c] : end === '0' ? [this.box[2], this.box[3]] : [this.box[0], this.box[1]]);
    });
    let pinch;
    main.addEventListener('touchstart', (e) => { if (e.touches.length !== 2) { pinch = undefined; return; } const b = main.getBoundingClientRect(); pinch = fingers(e.touches); pinch.at = [pinch.x - b.left, pinch.y - b.top]; e.preventDefault(); }, { passive: false });
    main.addEventListener('touchmove', (e) => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); pinch.by = Math.min(3 / this.z, Math.max(0.4 / this.z, fingers(e.touches).far / pinch.far)); this.space.style.transformOrigin = `${main.scrollLeft + pinch.at[0]}px ${main.scrollTop + pinch.at[1]}px`; this.space.style.transform = `scale(${pinch.by})`; }, { passive: false });
    main.addEventListener('touchend', () => { if (!pinch?.by) return; const { by, at } = pinch; pinch = undefined; this.space.style.transform = ''; this.zoom(this.z * by, ...at); });
  }

  /** x, y: the point of the window that stays where it is. */
  zoom(z, x = 0, y = 0) {
    const { main } = this, now = Math.min(3, Math.max(0.4, Math.round(z * 20) / 20)), by = now / this.z, left = (main.scrollLeft + x - this.side) * by + this.side - x, top = (main.scrollTop + y - HEAD) * by + HEAD - y;
    if (now === this.z) return;
    this.z = now; this.wiped = true; this.draw();
    main.scrollTo(left, top); this.draw();
  }

  /** The user pulls: more cells, or the edge of a column or row. from: the cell that stays. */
  drag(e, end, from) {
    const { main } = this, size = end === 'wide' || end === 'high', begin = [e.clientX, e.clientY], id = e.pointerId, [, , bottom, right] = this.box, was = end === 'wide' ? this.cols.of(right) : this.rows.of(bottom);
    let last = begin, going, px = was;
    const pull = () => {
      if (size) { px = Math.max(8, was + (end === 'wide' ? last[0] - begin[0] : last[1] - begin[1]) / this.z); for (const g of main.querySelectorAll('.grip')) g.style.transform = end === 'wide' ? `translateX(${(px - was) * this.z}px)` : `translateY(${(px - was) * this.z}px)`; return; }
      const { r, c } = this.hit(...last), box = [Math.min(from[0], r || 1), Math.min(from[1], c || 1), Math.max(from[0], r || 1), Math.max(from[1], c || 1)];
      if (box.join() !== this.box.join()) this.select(this.on.whole(box), end === '0' ? [box[0], box[1]] : this.on.busy?.() ? this.at : from);
    };
    const edge = () => {                                                        // at the edge of the window it scrolls by itself
      going = undefined;
      const b = main.getBoundingClientRect(), by = (v, a, z) => v < a + 28 ? Math.max(-24, (v - a - 28) / 2) : v > z - 28 ? Math.min(24, (v - z + 28) / 2) : 0, x = by(last[0], b.left + this.x(this.window.fc + 1), b.right), y = by(last[1], b.top + this.y(this.window.fr + 1), b.bottom);
      if (size || !x && !y || Math.hypot(last[0] - begin[0], last[1] - begin[1]) < 8) return;
      main.scrollLeft += x; main.scrollTop += y; this.draw(); pull();
      going = requestAnimationFrame(edge);
    };
    const move = (m) => { if (m.pointerId !== id) return; last = [m.clientX, m.clientY]; if (!this.dragged && Math.hypot(last[0] - begin[0], last[1] - begin[1]) < 5) return; this.dragged = true; pull(); going ??= requestAnimationFrame(edge); };
    const stop = (m) => {
      if (m.pointerId !== id) return;
      for (const [n, w] of [['pointermove', move], ['pointerup', stop], ['pointercancel', stop]]) removeEventListener(n, w);
      if (going) cancelAnimationFrame(going);
      const twice = size && !this.dragged && m.timeStamp - (this.tapped ?? -999) < 400;
      this.tapped = m.timeStamp;
      if (size) { if (this.dragged && m.type === 'pointerup') this.on.sized(end === 'high', px); else if (twice) this.on.sized(end === 'high'); else this.choose(); }
      else if (this.dragged) this.on.pulled?.();
      setTimeout(() => { this.dragged = false; });
    };
    for (const [n, w] of [['pointermove', move], ['pointerup', stop], ['pointercancel', stop]]) addEventListener(n, w);
  }
}
