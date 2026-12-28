// The sheet to choose a font, its size and its colour, for text on a page and in cells.
import { names } from './fonts.js';
import { field, h, sheet } from './ui.js';

const COLORS = ['auto', 'C00000', 'E36C0A', '9A6700', '2E7D32', '1F4E9C', '5B2C83', '666666'], SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];

/** Colours to tap on. all: "auto" for the usual one; now: which it is. */
export const colors = (all, now, usual, pick) => h('div', { class: 'colors' }, all.map((c) => h('button', { type: 'button', 'aria-label': c === 'auto' ? usual.name : '#' + c, 'aria-pressed': String((now ?? 'auto') === c), style: `background:#${c === 'auto' ? usual.color : c}`, onclick: () => pick(c) })));

/** look: { font, size, color }, as far as they are known; set({ font | size | color }); more(close): what else is in the sheet. */
export function letters(look, set, more = () => []) {
  const select = (all, now, change) => { const e = h('select', { onchange: () => change(e.value) }, [...new Set([...all, now].filter(Boolean))].map((v) => h('option', { value: String(v) }, String(v)))); e.value = String(now); return e; };
  const { font = names[0], size = 12 } = look, shut = () => d.close();
  const d = sheet('Akshar', h('div', { class: 'pair' }, field('Font', select(names, font, (f) => set({ font: f }))), field('Size', select([...SIZES, size].sort((a, b) => a - b), size, (n) => set({ size: +n })))),
    h('p', { class: 'label' }, 'Rang'), colors(COLORS, look.color, { name: 'Kaala', color: '000' }, (color) => { set({ color }); shut(); }), more(shut));
}
