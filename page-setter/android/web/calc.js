// Which formulas of an Excel file read which cells, and working them out again when something has changed.
import { Unknown, Wrong, compile, relative, result, spot } from './formula.js';

const FEW = 64, WIDE = 200, SAMPLE = 120;                                       // cells of an area that are listed one by one; columns likewise; formulas that are tried
const key = (r, c) => r * 16384 + c, put = (map, k, v) => { const own = map.get(k); if (own) own.push(v); else map.set(k, [v]); };

export class Calc {
  made = new Map(); round = 0;
  constructor(book) { this.book = book; }

  /** Names, tables, sheets or places are not what they were: all formulas have to be read again. */
  renew() { this.made.clear(); this.list = undefined; }

  /** Formulas that begin to mean other cells. which: tells it by the name under which they are kept. */
  forget(which) { for (const name of this.made.keys()) if (which(name)) this.made.delete(name); }

  /** The list of all formulas, or undefined when it is not ready after so many ms: it goes on from there the next time. */
  index(ms = Infinity) {
    const end = performance.now() + ms;
    if (!this.list) { this.list = { ready: false, on: new Map(this.book.sheets.map((s) => [s, { all: new Map(), single: new Map(), areas: new Map(), wide: [] }])), volatile: new Set(), unknown: new Set() }; this.reading = this.read(); }
    while (!this.list.ready) { if (this.reading.next().done) this.list.ready = true; else if (performance.now() > end) return; }
    return this.list;
  }
  *read() { let n = 0; for (const s of this.book.sheets) for (const [r, row] of s.sums()) { row.cells.forEach((x, c) => { if (x.f !== undefined) this.enter(s, r, c, x); }); if (++n % 16 === 0) yield; } }

  /** The formula of a cell, ready to run; null when only Excel can work it out. */
  compiled(s, r, c, text) {
    const name = `${s.name}\n${relative(text, r, c)}${text.includes('[') ? '\n' + (this.book.tables.find((t) => t.body(s, r))?.name ?? r) : ''}`;
    let made = this.made.get(name);
    if (made === undefined) { try { made = compile(text, this.book, s, r, c); } catch (e) { if (!(e instanceof Unknown || e instanceof Wrong)) throw e; made = null; } this.made.set(name, made); }
    return made;
  }

  /** A cell has got this formula, or has none any more. */
  enter(s, r, c, x) {
    const { on, volatile, unknown } = this.list, mine = on.get(s), k = key(r, c), old = mine.all.get(k);
    if (old) { old.gone = true; mine.all.delete(k); volatile.delete(old); }
    if (x?.f === undefined || x.f === '') return;
    const whole = / t="array"/.test(x.odd) && !/ ref="[^"]*:/.test(x.odd), made = x.odd && !whole ? null : this.compiled(s, r, c, x.f);
    if (!made) { unknown.add(x); return; }
    const f = { sheet: s, r, c, made, refs: made.refs.map((a) => [on.get(a.on), ...spot(a, r - made.row, c - made.col)]), round: 0, state: 0, gone: false, whole };
    mine.all.set(k, f);
    if (made.volatile) volatile.add(f);
    for (const a of f.refs) {
      const [to, top, left, bottom, right] = a;
      if ((bottom - top + 1) * (right - left + 1) <= FEW) { for (let y = top; y <= bottom; y++) for (let z = left; z <= right; z++) put(to.single, key(y, z), f); } else if (right - left >= WIDE) to.wide.push([a, f]); else for (let z = left; z <= right; z++) put(to.areas, z, [a, f]);
    }
  }

  /** Works out all formulas that depend on these cells, given as [sheet, row, column]; or all there are. */
  settle(touched, everything) {
    const { on, volatile } = this.index(), round = ++this.round, todo = [];
    const add = (f) => { if (!f.gone && f.round !== round) { f.round = round; f.state = 0; todo.push(f); } };
    if (everything) for (const { all } of on.values()) all.forEach(add);
    else {
      const from = ({ single, areas, wide }, r, c) => { single.get(key(r, c))?.forEach(add); for (const [[, top, , bottom], f] of areas.get(c) ?? []) if (r >= top && r <= bottom) add(f); for (const [[, top, left, bottom, right], f] of wide) if (r >= top && r <= bottom && c >= left && c <= right) add(f); };
      volatile.forEach(add);
      for (const [s, r, c] of touched) { const mine = on.get(s), f = mine.all.get(key(r, c)); if (f) add(f); from(mine, r, c); }
      for (let i = 0; i < todo.length; i++) from(on.get(todo[i].sheet), todo[i].r, todo[i].c);
    }
    if (!todo.length) return;

    // each one after those that it needs. state 0: to do, 1: waits for others, 2: done
    const by = new Map();                                                       // for large areas: those to do, by their column, from the top
    for (const f of todo) { const mine = on.get(f.sheet); if (!by.has(mine)) by.set(mine, new Map()); put(by.get(mine), f.c, f); }
    for (const columns of by.values()) for (const own of columns.values()) own.sort((a, b) => a.r - b.r);
    const stack = [], lists = new Map(), { old } = this.book, need = (f) => { if (f !== undefined && f.round === round && f.state === 0) stack.push(f); };
    const wait = {}, ready = ([to, top, left, bottom, right]) => {
      if (top === bottom && left === right) need(to.all.get(key(top, left)));
      else if ((bottom - top + 1) * (right - left + 1) <= FEW) { for (let y = top; y <= bottom; y++) for (let z = left; z <= right; z++) need(to.all.get(key(y, z))); } else by.get(to)?.forEach((own, c) => { if (c >= left && c <= right) within(own, top, bottom); });
    };
    const reach = (a) => { const { length } = stack; ready([on.get(a.sheet), a.top, a.left, a.bottom, a.right]); if (stack.length > length) throw wait; };       // cells that a formula names only while it is worked out: others may have to come first
    const within = (own, top, bottom) => { let a = 0; for (let z = own.length; a < z;) { const i = (a + z) >> 1; if (own[i].r < top) a = i + 1; else z = i; } for (; a < own.length && own[a].r <= bottom; a++) need(own[a]); };
    for (const first of todo) {
      stack.push(first);
      while (stack.length) {
        const f = stack.at(-1), length = stack.length;
        if (f.state === 2) { stack.pop(); continue; }
        if (f.state === 0) {
          f.state = 1;
          f.refs.forEach(ready);
          if (stack.length > length) continue;
        }
        try { f.sheet.answer(f.r, f.c, result(f.made, { row: f.r, col: f.c, old, lists, reach }, f.whole)); } catch (e) { if (e === wait) continue; if (!(e instanceof Unknown)) throw e; }
        stack.pop(); f.state = 2;
      }
    }
  }

  /** Whether the values that stand in the file are right: some formulas are worked out, here and there. */
  sound() {
    const all = [...this.index().on.values()].flatMap((m) => [...m.all.values()]), step = Math.max(1, all.length / SAMPLE), lists = new Map();
    for (let i = 0; i < all.length; i += step) {
      const { sheet, r, c, made, whole } = all[Math.floor(i)], was = sheet.value(r, c);
      let now;
      try { now = result(made, { row: r, col: c, old: this.book.old, lists }, whole); } catch (e) { if (!(e instanceof Unknown)) throw e; continue; }
      if (typeof now === 'number' && typeof was === 'number' ? Math.abs(now - was) > Math.abs(now) * 1e-9 : typeof now === 'object' ? now.error !== was?.error : now !== (was ?? '')) return made.volatile;
    }
    return true;
  }
}
