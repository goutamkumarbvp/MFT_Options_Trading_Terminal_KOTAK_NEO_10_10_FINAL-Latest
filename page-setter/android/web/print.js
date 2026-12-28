// The pages as they go to a printer or into a PDF file. Android prints what is in the window, so the pages are laid out there once more, each on a sheet of its own.
import { phone } from './phone.js';

const MM = 25.4 / 96;                                                           // in a px
const make = (tag, css, ...kids) => { const e = document.createElement(tag); e.style.cssText = css; e.append(...kids); return e; };

/** The sheets of a document. A sheet that lies while the first one stands is turned. */
export function sheets(pages) {
  const { list } = pages, first = pages.pages[0].s, lies = (s) => s.wide > s.high, all = make('div', pages.side);
  all.id = 'print';
  pages.pages.forEach((p, n) => {
    const { s, then } = p, text = make('div', `display:flow-root;width:${pages.wide}px;margin-left:${-s.at}px`), turned = lies(s) !== lies(first), [wide, high] = turned ? [s.high, s.wide] : [s.wide, s.high];
    text.className = 'w';
    for (let j = p.i; j < list.length && (!then || j < then.i || j === then.i && then.k > 0); j++) {
      const e = list[j], b = pages.box(e), k = j === p.i ? p.k : 0, c = e.cloneNode(!b.rows);
      if (b.rows) c.append(...[...e.tBodies].flatMap((t) => t.className === 'g' ? [t] : [...t.rows]).slice(k, j === then?.i ? then.k : undefined).map((r) => { if (r.localName === 'tbody') return r.cloneNode(true); const t = make('tbody', ''); t.append(r.cloneNode(true)); return t; }));
      else if (j === p.i && n > 0) c.style.marginTop = -(k ? pages.lines(e, b)[k] : b.above) + 'px';                   // the lines that are on the page before are above the window
      text.append(c);
    }
    all.append(make('section', `width:${(wide * MM).toFixed(2)}mm;height:${(high * MM).toFixed(2)}mm`, make('div', `position:absolute;left:0;top:0;width:${s.wide}px;height:${p.high}px;${turned ? `transform-origin:0 0;transform:translateX(${wide}px) rotate(90deg)` : ''}`,
      make('div', `position:absolute;left:0;top:${s.top + p.lead}px;width:100%;height:${(p.end - p.from).toFixed(2)}px;overflow:hidden`, text), ...pages.edge(n))));
  });
  return all;
}

/** Prints the document of an editor. */
export async function print(ed, name) {
  const { pages } = ed, { fluid } = pages, first = () => pages.pages[0].s;
  if (fluid) { pages.view(false); ed.measure(); }
  const all = sheets(pages), lying = first().wide > first().high;
  if (fluid) { pages.view(true); ed.measure(); }
  document.body.append(all);
  await Promise.all([...all.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  try { await phone('print', { name, lying }); } finally { all.remove(); }
}
