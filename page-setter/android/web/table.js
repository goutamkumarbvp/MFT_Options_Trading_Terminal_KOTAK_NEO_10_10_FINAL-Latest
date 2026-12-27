// Tables on the page: rows and columns are put in and taken out, also where cells go over several of them.
import { tableCss } from './docx.js';

const make = (tag) => document.createElement(tag);

/** Where each cell of a table is: rows of cells, a cell that goes over several places stands in each of them. */
export function grid(table) {
  const all = [...table.rows].map(() => []);
  [...table.rows].forEach((tr, y) => {
    let x = 0;
    for (const td of tr.cells) {
      while (all[y][x]) x++;
      for (let i = 0; i < td.rowSpan; i++) for (let j = 0; j < td.colSpan; j++) if (all[y + i]) all[y + i][x + j] = td;
      x += td.colSpan;
    }
  });
  return all;
}

/** An empty cell like another one. */
function like(td) {
  const n = td.cloneNode(false), old = td.querySelector('p,h1,h2,h3'), p = make('p');
  span(n, 'row', 1); span(n, 'col', 1);
  for (const k of ['s', 'p']) if (old?.localName === 'p' && old.dataset[k]) p.dataset[k] = old.dataset[k];
  p.append(make('br')); n.append(p);
  return n;
}

function span(td, way, n) {
  if (n > 1) td.setAttribute(way + 'span', n); else td.removeAttribute(way + 'span');
  td.style[way === 'row' ? 'gridRow' : 'gridColumn'] = n > 1 ? 'span ' + n : '';
  if (!td.getAttribute('style')) td.removeAttribute('style');
}

/** Rows that a cell ties together stand in one group. */
function group(table) {
  const all = grid(table), rows = [...table.rows];
  let body, left = 0;
  rows.forEach((tr, y) => {
    const tied = Math.max(1, ...[...tr.cells].map((c) => c.rowSpan));
    if (left === 0) { body = make('tbody'); if (tied > 1) body.className = 'g'; table.append(body); }
    left = Math.max(left, tied) - 1;
    body.append(tr);
  });
  for (const b of [...table.tBodies]) if (!b.rows.length) b.remove();
  return all;
}

/** Puts a row in at a place, like the one beside it. */
export function addRow(table, at) {
  const all = grid(table), rows = [...table.rows], from = Math.max(0, at - 1), tr = make('tr'), done = new Set();
  all[from].forEach((td) => {
    if (done.has(td)) return;
    done.add(td);
    if (at > 0 && at < rows.length && all[at].includes(td)) { span(td, 'row', td.rowSpan + 1); return; }
    const n = like(td);
    span(n, 'col', td.colSpan);
    tr.append(n);
  });
  if (at < rows.length) rows[at].before(tr); else rows.at(-1).after(tr);
  group(table);
  return tr;
}

export function removeRow(table, at) {
  const all = grid(table), rows = [...table.rows], next = all[at + 1];
  for (const td of new Set(all[at])) {
    if (td.rowSpan < 2) continue;
    span(td, 'row', td.rowSpan - 1);
    if (td.parentNode === rows[at]) { const x = next.indexOf(td), before = next.slice(0, x).findLast((c) => c.parentNode === rows[at + 1]); if (before) before.after(td); else rows[at + 1].prepend(td); }
  }
  rows[at].remove();
  group(table);
}

/** Puts a column in at a place, like the one beside it. */
export function addColumn(table, at, file) {
  const all = grid(table), rows = [...table.rows], from = Math.max(0, at - 1), done = new Set();
  all.forEach((row, y) => {
    const td = row[from];
    if (!td || done.has(td)) return;
    done.add(td);
    if (at > 0 && row[at] === td) { span(td, 'col', td.colSpan + 1); return; }
    const n = like(td);
    span(n, 'row', td.rowSpan);
    if (at > 0) td.after(n); else rows[y].prepend(n);
  });
  columns(table, file, (c) => [...c.slice(0, at), c[from], ...c.slice(at)]);
}

export function removeColumn(table, at, file) {
  const done = new Set();
  for (const row of grid(table)) { const td = row[at]; if (!td || done.has(td)) continue; done.add(td); if (td.colSpan > 1) span(td, 'col', td.colSpan - 1); else td.remove(); }
  columns(table, file, (c) => c.filter((_, i) => i !== at));
}

/** Gives a table other columns; together they stay as wide as before. */
export function columns(table, file, work) {
  const { parts, columns: old } = file.raw[table.dataset.t], now = work(old), all = (c) => c.reduce((a, b) => a + b, 0), by = all(old) / all(now);
  shape(table, file, parts, now.map((c) => c * by));
}

/** Gives a table other parts or columns. */
export function shape(table, file, parts, wide) {
  table.dataset.t = file.raw.push({ parts, columns: wide }) - 1;
  table.style.cssText = tableCss(parts, wide);
}

/** How wide the columns of a table should be for what stands in them; together as wide as the text. rows: [[text]] */
export function widths(rows) {
  const n = Math.max(...rows.map((r) => r.length)), all = Array(n).fill(4);
  for (const r of rows) r.forEach((t, i) => { const word = Math.max(0, ...t.split(/\s+/).map((w) => w.length)); all[i] = Math.max(all[i], Math.min(34, Math.max(word + 1, Math.sqrt(t.length) * 2.6))); });
  const sum = all.reduce((a, b) => a + b, 0);
  return all.map((w) => Math.round(w / sum * 9000));
}

const line = (s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`;

/** A new table with lines, as wide as the text. rows: for each cell its paragraphs, or { inside, wide, high } when it goes over several places. */
export function newTable(rows, columns, file) {
  const t = make('table'), n = columns.length, taken = rows.map(() => Array(n).fill(false));
  shape(t, file, { tblW: '<w:tblW w:w="5000" w:type="pct"/>', tblBorders: `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line).join('')}</w:tblBorders>`, tblLook: '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>' }, columns);
  rows.forEach((row, y) => {
    const tr = t.appendChild(make('tbody')).appendChild(make('tr')), left = [...row];
    if (y === 0 && rows.length > 1) tr.dataset.h = '';
    for (let x = 0; x < n; x++) {
      if (taken[y][x]) continue;
      const c = left.shift() ?? [], inside = c.inside ?? c, td = tr.appendChild(make('td')), high = Math.min(c.high || 1, rows.length - y);
      let wide = 1;
      while (wide < c.wide && x + wide < n && !taken[y][x + wide]) wide++;
      for (let i = 0; i < high; i++) taken[y + i].fill(true, x, x + wide);
      td.style.border = '0.5pt solid #000';
      span(td, 'row', high); span(td, 'col', wide);
      td.append(...(inside.length ? inside : [like(td).firstChild]));
    }
  });
  group(t);
  return t;
}
