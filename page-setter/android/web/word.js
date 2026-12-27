// The screen with a Word document: its bars, its sheets and the list of mistakes. What happens to the text itself is the work of editor.js and paper.js.
import { copy, paste } from './clip.js';
import { spot, textOf } from './dom.js';
import { WordFile } from './docx.js';
import { Editor } from './editor.js';
import { names as fonts } from './fonts.js';
import { Look } from './look.js';
import { Pages } from './page.js';
import { Paper } from './paper.js';
import { elements } from './paste.js';
import { phone } from './phone.js';
import { photo } from './picture.js';
import { print } from './print.js';
import { button, choice, field, h, icon, line, menu, row, sheet, sure, tool } from './ui.js';

const ROLES = [['title', 'Title'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['body', 'Text']], SIDES = ['left', 'center', 'right', 'both'];
const COLORS = ['auto', 'C00000', 'E36C0A', '9A6700', '2E7D32', '1F4E9C', '5B2C83', '666666'], SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
const ROWS = 500, AROUND = 70, EDGE = 14;                                       // mistakes in the list, letters shown beside one, and px beside the text

export class Word {
  kind = 'docx'; ticks = new Map();
  asks = 'Cursor wali line AI se poochho'; how = 'Line page par rahegi, jawab uske neeche aayega';

  constructor(app) {
    this.app = app;
    const { store } = app, $ = (id) => document.getElementById(id);
    this.pages = new Pages($('main'));
    this.host = {
      settings: store.settings, templates: store.templates, get chosen() { return store.settings.template; }, get files() { return store.files.map((f) => f.name); }, get isNew() { return app.doc?.uri === undefined; },
      design: (name) => app.design(name), tell: (text) => app.tell(text), keep: (bytes) => app.keep(bytes), send: (q) => app.asking.send(q), found: () => this.found(), changed: () => app.changed(),
    };
    this.ed = new Editor(this.pages, new Look(), {
      write: (kind) => { this.paper.wrote(kind); this.now(); }, state: () => { this.paper.moved(); this.now(); }, drawn: (t) => this.paper.drawn(t),
      copy: (taken, data, gone) => { const c = copy(taken, this.ed.file, gone); data.setData('text/plain', c.text); if (c.html) data.setData('text/html', c.html); },
      paste: (data) => this.paste(data),
    });
    this.paper = new Paper(this.ed, this.host);
    this.bars($);
    this.hands($('main'));
  }

  // ---------- the document ----------
  async open(bytes) {
    const file = bytes ? await WordFile.open(bytes) : await WordFile.blank();
    this.shut(); this.ticks.clear();
    this.pages.view(this.app.store.settings.fluid);
    this.zoom(this.whole());
    if (!await this.paper.open(file)) return false;
    this.zoom(this.whole());
    this.pages.main.scrollTo(0, 0);
    this.now(); this.found();
    if (file.locked) this.app.tell('Yeh document protected hai: ise padh sakte hain, badal nahi sakte.');
    return true;
  }

  save() { return this.paper.save(); }
  /** The first line of the text, as its name while it has none. */
  get title() { for (const e of this.ed.doc.children) { const t = textOf(e.querySelector?.('p') ?? e).replaceAll('\uFFFC', '').trim(); if (t) return t.slice(0, 60); } return ''; }
  ask(q) { this.there(() => { const { place } = this.ed; this.paper.ask(q, place?.z.p ?? this.ed.doc.lastElementChild); }); }
  askHere() { this.paper.askHere(); }
  fillTable() { this.paper.fillTable(); }
  answer(q, text, page) { return this.paper.answer(q, text, page); }
  leave() { this.shut(); clearTimeout(this.paper.pause); document.activeElement?.blur(); }

  async paste(data) { const make = await paste(data, this.ed.file); if (make) this.paper.paste(make); }

  // ---------- the bars ----------
  bars($) {
    const { ed, paper, app } = this, b = this.buttons = {};
    const add = (name, picture, says, work, kid) => b[name] = tool(picture, says, work, kid);
    $('strip').append(
      add('ask', 'ai', 'AI se poochho', () => app.asking.sheet()), add('whole', 'set', 'Abhi set karo', () => this.set()), h('i'),
      add('bold', '', 'Bold', () => ed.toggle('bold'), h('b', {}, 'B')), add('italic', '', 'Italic', () => ed.toggle('italic'), h('em', {}, 'I')), add('under', '', 'Underline', () => ed.toggle('under'), h('u', {}, 'U')), h('i'),
      add('role', '', 'Heading ya text', () => this.roles(), h('span', { class: 'word' }, 'Text')), add('bullet', 'bullets', 'Bullet list', () => ed.bullets('bullet')), add('number', 'numbers', 'Number list', () => ed.bullets('number')),
      add('align', 'left', 'Line kahan se', () => this.sides()), add('letters', 'font', 'Akshar: font, size, rang', () => this.letters()), h('i'),
      add('outer', 'outer', 'Baayein khiskao', () => ed.indent(-1)), add('inner', 'inner', 'Daayein khiskao', () => ed.indent(1)), add('table', 'table', 'Table', () => this.table()), add('photo', 'photo', 'Photo', () => this.photo()), add('list', 'spell', 'Galtiyan dekho', () => this.list()), add('add', 'add', 'Aur jodo', () => this.add()));
    $('cells').append(button('Table me data bharo', () => paper.fillTable(), { icon: 'fill', class: 'main' }), ...[['Row neeche', 'below'], ['Row upar', 'above'], ['Column daayein', 'right'], ['Column baayein', 'left'], ['Row hatao', 'row'], ['Column hatao', 'column'], ['Table hatao', 'table']].map(([t, w]) => button(t, () => ed.cells(w))));
    const tab = (name, text, work) => h('button', { type: 'button', onclick: work }, icon(name), h('span', {}, text));
    $('tabs').append(tab('set', 'Set karo', () => this.set()), tab('ai', 'AI', () => app.asking.sheet()), this.badge = tab('spell', 'Galtiyan', () => this.list()), tab('add', 'Jodo', () => this.add()), tab('page', 'Page', () => app.pages()));
    for (const id of ['strip', 'cells', 'tabs', 'waiting']) $(id).addEventListener('mousedown', (e) => e.preventDefault());                          // the keyboard stays, and so does what is selected
    b.undo = $('undo'); b.redo = $('redo');
    $('strip').hidden = false;
  }

  /** Shows how the text at the cursor is. */
  now() {
    if (this.later) return;
    this.later = requestAnimationFrame(() => {
      this.later = undefined;
      const { ed, buttons: b, app } = this, { place } = ed;
      if (!ed.file || app.screen !== this) return;
      b.undo.disabled = ed.at === 0 && !ed.start; b.redo.disabled = ed.at === ed.steps.length;
      const look = place ? ed.now(place) : {}, p = place?.a.p, kind = p && ed.kind(p), at = p ? ed.file.p.get(+p.dataset.p || 0).look.align ?? ed.file.styles.p(p.dataset.s).align ?? 0 : 0;
      for (const [n, on] of [['bold', look.bold], ['italic', look.italic], ['under', look.under], ['bullet', kind === 'bullet'], ['number', kind === 'number']]) b[n].setAttribute('aria-pressed', String(on === true));
      const role = p ? ed.file.styles.role(p.dataset.s) : '', word = ROLES.find(([r]) => r === role)?.[1] ?? 'Text';
      if (b.role.textContent !== word) b.role.firstChild.textContent = word;
      if (this.side !== at) { this.side = at; b.align.replaceChildren(icon(SIDES[at] ?? 'left')); }
      document.getElementById('cells').hidden = !p?.closest('td') || ed.locked;
    });
  }

  async set() {
    if (this.ed.locked) { this.app.tell('Yeh document protected hai, isliye set nahi hua.'); return; }
    if (this.paper.bare) { this.paper.begin(); return; }
    if (this.ed.doc.textContent.length > 60000) { this.app.tell('Lamba document hai, set ho raha hai...'); await new Promise((r) => setTimeout(r, 40)); }
    await this.paper.whole(true);
  }

  /** Does something with the text after a sheet was open, where the user was before. */
  there(work) { const { ed } = this, { place } = ed; if (place) ed.select(place.a, place.z); work(); }

  roles() { menu('Yeh line kya hai', ROLES.map(([role, text]) => [role === 'body' ? 'left' : 'font', text, () => this.there(() => this.ed.role(role))])); }
  sides() { menu('Line kahan se', [['left', 'Baayein se'], ['center', 'Beech me'], ['right', 'Daayein se'], ['both', 'Dono taraf barabar']].map(([n, text], i) => [n, text, () => this.there(() => this.ed.align(i))])); }

  letters() {
    const { ed } = this, look = ed.place ? ed.now(ed.place) : {}, set = (what) => this.there(() => ed.letters(what)), all = [...new Set([...fonts, look.font].filter(Boolean))];
    const font = h('select', { onchange: () => set({ font: font.value }) }, all.map((f) => h('option', { value: f }, f))), size = h('select', { onchange: () => set({ size: +size.value, sizeBi: +size.value }) }, [...new Set([...SIZES, look.size ?? 12])].sort((a, b) => a - b).map((n) => h('option', { value: String(n) }, String(n))));
    font.value = look.font ?? fonts[0]; size.value = String(look.size ?? 12);
    const color = (now) => h('div', { class: 'colors' }, COLORS.map((c) => h('button', { type: 'button', 'aria-label': c === 'auto' ? 'Kaala' : '#' + c, 'aria-pressed': String((now ?? 'auto') === c), style: `background:${c === 'auto' ? '#000' : '#' + c}`, onclick: () => { set({ color: c }); d.close(); } })));
    const d = sheet('Akshar', h('div', { class: 'pair' }, field('Font', font), field('Size', size)), h('p', { class: 'label' }, 'Rang'), color(look.color),
      row('font', 'Kaata hua (strike)', () => { set({ strike: !look.strike }); d.close(); }), row('close', 'Sab hatakar saada karo', () => { set({ clear: true }); d.close(); }));
  }

  // ---------- putting things in ----------
  add() {
    menu('Kya jodna hai', [['table', 'Table', () => this.table()], ['photo', 'Photo', () => this.photo()], ['clip', 'PDF, photo ya file AI ke liye', () => this.app.asking.attach(), 'AI ise padh kar jawab degi'],
      ['link', 'Link', () => this.link()], ['breaks', 'Naya page yahan se', () => this.there(() => this.ed.pageBreak())], ['copy', 'Paste karo', () => this.pasteHere()]]);
  }

  table() {
    let rows = 4, columns = 3;
    const number = (now, change) => h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 60, value: String(now), oninput: (e) => change(Math.min(200, Math.max(1, Math.round(+e.target.value) || 1))) });
    const d = sheet('Table', h('div', { class: 'pair' }, field('Kitni row', number(rows, (n) => rows = n)), field('Kitne column', number(columns, (n) => columns = Math.min(30, n)))), h('p', { class: 'hint' }, 'Google Drive se data bharna ho to upar wali row me heading likhein, jaise HRMS ID, Name, PF No., aur har row me ID.'),
      h('div', { class: 'buttons' }, button('Table banao', () => { d.close(); this.there(() => this.ed.table(rows, columns)); }, { class: 'main' })));
  }

  async photo() { await this.photos(await phone('pick', { types: ['image/*'], many: true }) ?? []); }
  async photos(all) {
    for (const f of all) {
      const p = await photo(new Blob([await this.app.read(f)], { type: f.type }));
      if (!p) { this.app.tell(`'${f.name}' photo nahi khuli.`); continue; }
      const by = Math.min(1, this.paper.room() / p.wide, 600 / p.high);
      this.there(() => this.ed.picture(p.bytes, p.kind, Math.round(p.wide * by * 10) / 10, Math.round(p.high * by * 10) / 10));
    }
  }

  /** The user has tapped on a photo. */
  picture(img) {
    const { ed } = this, by = parseFloat(img.style.height) / parseFloat(img.style.width) || img.naturalHeight / img.naturalWidth, room = this.paper.room(), size = (part) => () => { d.close(); ed.resize(img, Math.round(room * part), Math.round(room * part * by)); };
    const d = sheet('Photo', [['Poori chaudai', 1], ['Teen chauthai', 0.75], ['Aadhi', 0.5], ['Chhoti', 0.25]].map(([t, n]) => row('photo', t, size(n))), row('trash', 'Photo hatao', () => { d.close(); ed.resize(img); }));
  }

  async link() { const { place } = this.ed, url = await line('Website ka address', '', 'Link lagao', { inputmode: 'url', placeholder: 'example.com' }); if (!url || !place) return; this.ed.select(place.a, place.z); this.ed.link(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : 'https://' + url); }

  /** What is on the phone's clipboard, by a button. */
  async pasteHere() {
    const c = await phone('clip', {});
    if (!c || !c.text && !c.html) { this.app.tell('Copy kiya hua kuch nahi mila.'); return; }
    this.there(() => this.paste({ getData: (kind) => (kind === 'text/html' ? c.html : c.text) ?? '', files: [] }));
  }

  /** Puts text in at the cursor that came from another app. */
  put(text, html = '') { return this.paste({ getData: (kind) => kind === 'text/html' ? html : text, files: [] }); }

  // ---------- mistakes ----------
  /** There may be another list. */
  found() {
    const { found: all, state } = this.paper.checker, n = all.length, b = this.badge;
    b.lastChild.textContent = n ? `${n > 99 ? '99+' : n} ${n === 1 ? 'galti' : 'galtiyan'}` : 'Galtiyan'; b.classList.toggle('some', n > 0);
    this.buttons.list.classList.toggle('some', n > 0);
    if (this.panel) this.fill(state);
  }

  key({ slip }) { return slip.wrong + '\n' + slip.right; }
  ticked(f) { return this.ticks.get(this.key(f)) ?? f.slip.sure; }

  /** The list, beside the text, so that both can be seen. */
  list() {
    if (this.panel) { this.shut(); return; }
    const { paper } = this;
    this.rows = h('div', { class: 'rows' }); this.about = h('p', { class: 'hint' });
    this.right = button('', () => { const all = paper.checker.found.filter((f) => this.ticked(f)); if (all.length) paper.correct(all); }, { class: 'main' });
    this.panel = h('section', { 'aria-label': 'Galtiyan' }, h('header', {}, h('h2', {}, 'Galtiyan'), tool('close', 'Band karo', () => this.shut())), this.about, this.rows,
      h('div', { class: 'buttons' }, this.right, button('AI se bhi jaanch karao', () => paper.review()), button('Chhode hue wapas lao', () => { paper.checker.unskip(); this.app.store.change({ skipped: [] }); this.app.tell('Chhode hue shabd phir se jaanche jayenge.'); })));
    document.getElementById('side').replaceChildren(this.panel); document.getElementById('side').hidden = false;
    document.activeElement?.blur();
    paper.check();
    this.fill(paper.checker.state);
  }

  shut() { if (!this.panel) return false; this.panel = undefined; const s = document.getElementById('side'); s.hidden = true; s.replaceChildren(); return true; }

  fill(state) {
    const { checker } = this.paper, all = checker.found, some = all.slice(0, ROWS);
    this.about.textContent = state + (all.length > ROWS ? ` Pehli ${ROWS} yahan hain.` : '') + (all.length ? ' Kisi galti par tap karein: woh page par dikhegi. Jo theek karni hain, unhe tick karein.' : '');
    const count = () => { const n = all.filter((f) => this.ticked(f)).length; this.right.textContent = `Tick wali theek karo (${n})`; this.right.disabled = n === 0; };
    this.rows.replaceChildren(...some.map((f) => {
      const { slip } = f, from = Math.max(0, slip.at - AROUND), box = h('input', { type: 'checkbox', checked: this.ticked(f), 'aria-label': 'Theek karna hai', onchange: () => { this.ticks.set(this.key(f), box.checked); count(); } });
      const more = h('div', { class: 'more', hidden: true }, h('p', {}, (from ? '…' : '') + f.text.slice(from, slip.at), h('mark', {}, slip.old), f.text.slice(slip.end, slip.end + AROUND) + (slip.end + AROUND < f.text.length ? '…' : '')), h('small', {}, 'Kyon: ' + slip.why), button('Yeh sahi hai, chhodo', () => { checker.skip(f); this.app.store.change({ skipped: [...checker.skipped] }); this.app.tell(`'${slip.wrong}' ab galti nahi mana jayega.`); }));
      const e = h('div', { class: 'slip' }, box, h('button', { type: 'button', 'aria-expanded': 'false', onclick: () => { for (const m of this.rows.querySelectorAll('.more')) if (m !== more) m.hidden = true; more.hidden = !more.hidden; if (!more.hidden) this.paper.point(f); } }, h('del', {}, slip.short(slip.wrong)), ' ', h('ins', {}, slip.short(slip.right))), more);
      return e;
    }));
    count();
  }

  // ---------- looking for text ----------
  finder() {
    const bar = document.getElementById('finder'), { ed } = this;
    if (!bar.hidden) { this.unfind(); return; }
    let all = [], n = -1;
    const find = h('input', { type: 'search', placeholder: 'Dhoondho', 'aria-label': 'Dhoondho', enterkeyhint: 'search', autocomplete: 'off' }), by = h('input', { placeholder: 'Iski jagah', 'aria-label': 'Iski jagah', autocomplete: 'off' }), count = h('span', { class: 'count' }, '');
    const look = () => {
      const w = find.value.toLowerCase();
      all = w === '' ? [] : [...ed.doc.querySelectorAll('p,h1,h2,h3')].flatMap((p) => { const t = textOf(p).toLowerCase(), found = []; for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + w.length)) found.push({ p, at: i, end: i + w.length }); return found; });
      count.textContent = w === '' ? '' : all.length ? `${Math.min(n + 1, all.length) || 1}/${all.length}` : 'Nahi mila';
    };
    const go = (by) => { look(); if (!all.length) return; n = (n + by + all.length) % all.length; const f = all[n], r = document.createRange(); count.textContent = `${n + 1}/${all.length}`; ed.kept = { a: { p: f.p, at: f.at }, z: { p: f.p, at: f.end }, one: false }; ed.show(f.p); this.light(f); };
    const change = (which) => { ed.act(() => { for (const f of [...which].reverse()) ed.replace(f.p, f.at, f.end, by.value); }); look(); };
    find.addEventListener('input', () => { n = -1; go(1); });
    bar.replaceChildren(h('div', {}, find, count, tool('up', 'Pichhla', () => go(-1)), tool('down', 'Agla', () => go(1)), tool('close', 'Band karo', () => this.unfind())),
      h('div', {}, by, button('Badlo', () => { look(); if (all[n]) { change([all[n]]); n--; go(1); } }), button('Sab badlo', () => { look(); const many = all.length; if (many) change(all); this.app.tell(many ? `${many} jagah badla.` : 'Nahi mila.'); })));
    bar.onsubmit = (e) => { e.preventDefault(); go(1); };
    bar.hidden = false; find.focus();
  }
  light({ p, at, end }) { const r = document.createRange(), [n, i] = spot(p, at, false), [m, k] = spot(p, end, true); r.setStart(n, i); r.setEnd(m, k); CSS.highlights.set('found', new Highlight(r)); }
  unfind() { const bar = document.getElementById('finder'); if (bar.hidden) return false; bar.hidden = true; bar.replaceChildren(); CSS.highlights.delete('found'); return true; }

  // ---------- how large the page is ----------
  get room() { return this.pages.main.clientWidth; }
  /** So that the whole width of the paper is on the screen; on a large one the paper has its real size. */
  whole() { return Math.min(1.25, this.room / (this.pages.wide || 794)); }
  /** How large it is when the text fills the screen. */
  near() { const s = this.pages.sections?.at(-1); return s ? Math.min(1.25, this.room / (s.text + 2 * EDGE)) : this.whole(); }
  /** Makes it as large as that, with the text in the middle. */
  close(x, y) { const { pages } = this, s = pages.sections.at(-1), { main } = pages; this.zoom(this.near(), x, y); if (pages.room.offsetWidth > main.clientWidth) main.scrollLeft = (s.at + s.left - EDGE) * pages.scale; }

  /** x, y: the point of the screen that stays where it is. */
  zoom(scale, x = this.room / 2, y = 0) {
    const { pages } = this, { main } = pages;
    if (pages.fluid) return;
    const now = Math.min(3, Math.max(Math.min(0.3, this.whole()), scale)), box = main.getBoundingClientRect(), left = pages.room.offsetLeft, dx = x - box.left, dy = y - box.top, at = [(main.scrollLeft + dx - left) / pages.scale, (main.scrollTop + dy) / pages.scale];
    pages.zoom(now);
    main.scrollLeft = at[0] * now - dx + pages.room.offsetLeft; main.scrollTop = at[1] * now - dy;
  }

  /** Two fingers make the page larger, two taps make the text as wide as the screen. */
  hands(main) {
    let pinch, tap = 0, spot;
    const of = ([a, b]) => ({ far: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
    main.addEventListener('touchstart', (e) => { if (e.touches.length === 2 && !this.pages.fluid) { pinch = { ...of(e.touches), scale: this.pages.scale }; e.preventDefault(); } else pinch = undefined; }, { passive: false });
    main.addEventListener('touchmove', (e) => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); const now = of(e.touches); this.zoom(pinch.scale * now.far / pinch.far, now.x, now.y); main.scrollLeft -= now.x - pinch.x; main.scrollTop -= now.y - pinch.y; pinch.x = now.x; pinch.y = now.y; }, { passive: false });
    main.addEventListener('touchend', () => { pinch = undefined; });
    main.addEventListener('click', (e) => {
      if (e.target.localName === 'img' && this.ed.doc.contains(e.target) && !this.ed.locked) { this.picture(e.target); return; }
      const on = !this.ed.doc.contains(e.target), twice = e.timeStamp - tap < 350 && spot && Math.hypot(e.clientX - spot[0], e.clientY - spot[1]) < 30;
      tap = twice ? 0 : e.timeStamp; spot = [e.clientX, e.clientY];
      if (on && twice) { if (this.pages.scale < this.near() - 0.01) this.close(e.clientX, e.clientY); else this.zoom(this.whole(), e.clientX, e.clientY); }
      else if (on && !this.ed.locked) { const p = this.ed.doc.lastElementChild; if (e.clientY > p.getBoundingClientRect().bottom) { this.ed.doc.focus(); this.ed.select(this.ed.end().a); } }          // below the text: at its end
    });
    this.ed.doc.addEventListener('focus', () => document.body.classList.add('writing')); this.ed.doc.addEventListener('blur', () => document.body.classList.remove('writing'));
    this.ed.doc.addEventListener('focus', () => setTimeout(() => { if (this.pages.scale < this.near() - 0.01 && document.activeElement === this.ed.doc) { this.close(0, this.ed.caret()?.top ?? 0); this.ed.reveal(); } }, 250));
    new ResizeObserver(() => { if (this.app.screen !== this || !this.ed.file) return; const w = main.clientWidth; if (w !== this.wide) { this.wide = w; if (this.pages.fluid) this.ed.measure(); else this.zoom(this.pages.scale); if (this.pages.scale < this.whole()) this.zoom(this.whole()); } else this.pages.draw(); this.ed.reveal(); }).observe(main);
  }

  /** The text as wide as the screen, or on its pages. */
  view(fluid) { const { place } = this.ed; this.app.store.change({ fluid }); this.pages.view(fluid); this.ed.measure(); if (!fluid) this.zoom(this.whole()); if (place) this.ed.show(place.a.p); }

  // ---------- the menu ----------
  more() {
    const { app, pages } = this;
    return [['find', 'Dhoondho aur badlo', () => this.finder()], pages.fluid ? ['page', 'Page dikhao', () => this.view(false)] : ['phone', 'Phone jitna chauda dikhao', () => this.view(true), 'Likhne aur padhne me aasan'], ['old', 'Purani copy kholo', () => app.copies(), 'Set hone se pehle wala document'], ['print', 'Print ya PDF', () => print(this.ed, app.called(app.doc)).catch(app.failed('Print nahi hua'))]];
  }

  back() { return this.unfind() || this.shut(); }
}
