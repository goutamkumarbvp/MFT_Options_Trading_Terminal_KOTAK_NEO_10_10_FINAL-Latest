// The pieces of which the app's own screens are made.
const paths = {
  back: 'M19 12H5m6-7-7 7 7 7', close: 'M6 6l12 12M18 6 6 18', more: 'M12 5.5v.01M12 12v.01M12 18.5v.01', check: 'M5 12.5 10 17.5 19 7', plus: 'M12 5v14M5 12h14', down: 'M7 10l5 5 5-5', up: 'M7 14l5-5 5 5',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', share: 'M12 15V4m-4 4 4-4 4 4M6 12v8h12v-8',
  ai: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16v4M17 18h4', set: 'M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M9 14.5h7M9 18h4', camera: 'M4 8h4l1.5-3h5L16 8h4v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', spell: 'M4 14 8 4l4 10M5.5 11h5M13 17l3 3 6-7', page: 'M5 3h14v18H5zM8.5 6.5h7v11h-7z',
  add: 'M12 8v8M8 12h8M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14', photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9.5v.01', clip: 'M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7',
  bullets: 'M9 6h11M9 12h11M9 18h11M4.5 6v.01M4.5 12v.01M4.5 18v.01', numbers: 'M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 14.5c0-2 3-2 3 0 0 1.3-3 2-3 3.5h3', left: 'M4 6h16M4 10h10M4 14h16M4 18h10', center: 'M4 6h16M7 10h10M4 14h16M7 18h10', right: 'M4 6h16M10 10h10M4 14h16M10 18h10', both: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  inner: 'M4 5h16M11 10h9M11 14h9M4 19h16M4 9.5l3 2.5-3 2.5', outer: 'M4 5h16M11 10h9M11 14h9M4 19h16M7 9.5 4 12l3 2.5', find: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21', print: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 .9-1 1.7M12 16.5v.01', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', open: 'M4 19V5h6l2 2h8v12z', edit: 'M4 20l1-4L16 5l3 3L8 19z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  breaks: 'M6 3v6h12V3M6 21v-6h12v6M3 12h3M10.5 12h3M18 12h3', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', phone: 'M8 3h8v18H8zM11 18h2', word: 'M5 3h10l4 4v14H5zM15 3v4h4M8 11l1.5 6L12 12l2.5 5L16 11', sheet: 'M5 3h14v18H5zM5 9h14M5 15h14M12 3v18',
  old: 'M12 7v5l3 2M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4', letter: 'M4 6h16v12H4zM4 7l8 6 8-6', font: 'M4 18 9 6l5 12M5.7 14h6.6M15 18l2.5-6 2.5 6M15.8 16h3.4', color: 'M7 16 12 4l5 12M8.7 12h6.6M5 20h14', fill: 'M12 4v10m-4-4 4 4 4-4M5 19h14', send: 'M4 12 20 4l-5 16-3.5-6.5z',
  sum: 'M18 5H6l6 7-6 7h12', lines: 'M4 4h16v16H4zM12 4v16M4 12h16', join: 'M4 5h16v14H4zM7 12h3M8.5 10.5 10 12l-1.5 1.5M17 12h-3M15.5 10.5 14 12l1.5 1.5', wrap: 'M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 16l-2 2 2 2M4 18h5', bucket: 'M5 12l7-7 7 7-7 7zM12 5 9.5 2.5M20.5 16c.7 1.1 1 1.7 1 2.3a1 1 0 0 1-2 0c0-.6.3-1.2 1-2.3z',
  filldown: 'M5 4h14M12 8v12M8 16l4 4 4-4', rowup: 'M4 14h16v6H4zM12 10V4M9 7h6', rowdown: 'M4 4h16v6H4zM12 14v6M9 17h6', colleft: 'M14 4h6v16h-6zM10 12H4M7 9v6', colright: 'M4 4h6v16H4zM14 12h6M17 9v6', width: 'M4 5v14M20 5v14M7 12h10M14.5 9.5 17 12l-2.5 2.5M9.5 9.5 7 12l2.5 2.5',
  cut: 'M8.5 8.5 20 18M8.5 15.5 20 6M6 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', paste: 'M8 5H5v16h14V5h-3M8 3h8v4H8z', erase: 'M9 19h11M5 14l9-9 5 5-9 9H9z', hide: 'M4 4l16 16M10 6c5-1 9 3 10 6-.4 1-1.2 2.3-2.4 3.4M6.5 8C5 9.2 4.3 10.7 4 12c1.5 4 6 7 11 5.5', pin: 'M4 4h16v16H4zM4 9h16M9 4v16',
};

/** An element. props: its attributes, on...: what it does; kids: elements and text. */
export function h(name, props, ...kids) {
  const e = document.createElement(name);
  for (const k in props) {
    const v = props[k];
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(2).filter((x) => x !== undefined && x !== null && x !== false));
  return e;
}

export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', paths[name]); s.append(p);
  return s;
}

/** A button with a picture, which a screen reader calls by its name. */
export const tool = (name, says, work, kid = icon(name)) => h('button', { type: 'button', class: 'tool', 'aria-label': says, title: says, onclick: work }, kid);
export const button = (text, work, more = {}) => h('button', { type: 'button', ...more, class: 'button ' + (more.class ?? ''), onclick: work }, more.icon ? icon(more.icon) : undefined, text);

/** A line with a switch. */
export function toggle(text, on, change, hint) {
  const box = h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: () => change(box.checked) });
  return h('label', { class: 'line' }, h('span', {}, text, hint && h('small', {}, hint)), box);
}
export const field = (text, input, hint) => h('label', { class: 'field' }, h('span', {}, text), input, hint && h('small', {}, hint));
export const row = (name, text, work, hint, end) => h('div', { class: 'row' }, h('button', { type: 'button', onclick: work }, icon(name), h('span', {}, text, hint && h('small', {}, hint))), end);

/** A sheet that comes up from the edge of the screen. close() takes it away; so do the back key, the cross and a tap beside it. */
export function sheet(title, ...kids) {
  const d = h('dialog', { class: 'drawer', 'aria-label': title }, h('header', {}, h('h2', {}, title), tool('close', 'Band karo', () => d.close())), h('div', { class: 'inside', tabindex: '-1', autofocus: true }, kids));
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

/** The sheet, menu or question on top, which the back key closes first. */
export const top = () => [...document.querySelectorAll('dialog[open]')].at(-1);

/** Asks for a yes or no. */
export const sure = (text, yes, no = 'Nahi') => new Promise((done) => {
  let answer = false;
  const d = h('dialog', { class: 'ask' }, h('p', {}, text), h('div', { class: 'buttons' }, button(no, () => d.close()), button(yes, () => { answer = true; d.close(); }, { class: 'main' })));
  d.addEventListener('close', () => { d.remove(); done(answer); });
  document.body.append(d); d.showModal();
});

/** Asks for a line of text; undefined when the user does not want to. */
export const line = (title, value = '', yes = 'Theek hai', more = {}) => new Promise((done) => {
  let answer;
  const input = h('input', { value, enterkeyhint: 'done', autocomplete: 'off', ...more }), d = h('dialog', { class: 'ask' }, h('form', { method: 'dialog', onsubmit: (e) => { e.preventDefault(); answer = input.value; d.close(); } }, field(title, input), h('div', { class: 'buttons' }, button('Rehne do', () => d.close()), h('button', { class: 'button main' }, yes))));
  d.addEventListener('close', () => { d.remove(); done(answer?.trim()); });
  document.body.append(d); d.showModal(); input.focus(); input.select();
});

/** A list of things to do: [icon, text, work, hint]. */
export function menu(title, items) {
  const d = sheet(title, items.filter(Boolean).map(([name, text, work, hint]) => row(name, text, () => { d.close(); work(); }, hint)));
  return d;
}

/** Two fingers on the screen: how far they are from each other, and what is between them. */
export const fingers = ([a, b]) => ({ far: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });

/** A row of choices of which one is on. all: [[value, text]]. */
export function choice(all, on, change, name) {
  const e = h('div', { class: 'choice', role: 'radiogroup', 'aria-label': name });
  const show = (now) => e.replaceChildren(...all.map(([v, text]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === now), onclick: () => { show(v); change(v); } }, text)));
  show(on);
  return e;
}
