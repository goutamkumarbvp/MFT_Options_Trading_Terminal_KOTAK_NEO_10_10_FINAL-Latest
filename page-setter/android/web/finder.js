// Looking for a text, and putting another in its place: the bar above the page or the sheet.
import { button, h, tool } from './ui.js';

const bar = () => document.getElementById('finder');
let end = () => {};

/** Opens the bar, or shuts it when it is open. look(the text in small letters): the places where it is; show(place): the user wants to see it; change(places, the new text): how many are changed; done(): the bar is shut. */
export function find({ look, show, change, done, tell }) {
  if (unfind()) return;
  const box = bar();
  let all = [], n = -1;
  const what = h('input', { type: 'search', placeholder: 'Dhoondho', 'aria-label': 'Dhoondho', enterkeyhint: 'search', autocomplete: 'off' }), by = h('input', { placeholder: 'Iski jagah', 'aria-label': 'Iski jagah', autocomplete: 'off' }), count = h('span', { class: 'count' }, '');
  const again = () => { const w = what.value.toLowerCase(); all = w === '' ? [] : look(w); count.textContent = w === '' ? '' : all.length ? `${Math.min(n + 1, all.length) || 1}/${all.length}` : 'Nahi mila'; };
  const go = (on) => { again(); if (!all.length) return; n = (n + on + all.length) % all.length; count.textContent = `${n + 1}/${all.length}`; show(all[n]); };
  what.addEventListener('input', () => { n = -1; go(1); });
  box.replaceChildren(h('div', {}, what, count, tool('up', 'Pichhla', () => go(-1)), tool('down', 'Agla', () => go(1)), tool('close', 'Band karo', unfind)),
    h('div', {}, by, button('Badlo', () => { again(); if (all[n]) { change([all[n]], by.value); n--; go(1); } }), button('Sab badlo', () => { again(); const many = all.length && change(all, by.value); again(); tell(many ? `${many} jagah badla.` : 'Nahi mila.'); })));
  box.onsubmit = (e) => { e.preventDefault(); go(1); };
  end = done; box.hidden = false; what.focus();
}

/** Shuts the bar. Returns whether it was open. */
export function unfind() { const box = bar(); if (box.hidden) return false; box.hidden = true; box.replaceChildren(); end(); return true; }
