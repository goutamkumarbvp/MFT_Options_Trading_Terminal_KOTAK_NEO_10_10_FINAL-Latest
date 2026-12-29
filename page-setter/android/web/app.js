// The app: its screens, the document that is open, and what belongs to all documents: settings, templates, files. All of it stays on the phone; only a question to an AI goes out, with the files that the user adds to it.
import { GPT, OWNAI, ai, ownWord } from './ai.js';
import { begin, signOut, state, watch } from './account.js';
import { Asking } from './asking.js';
import { WordFile } from './docx.js';
import { write } from './docx-write.js';
import { TYPES, between, endingOf, kindOf, plain, tabular, textOf } from './kinds.js';
import { give, load, on, phone, read } from './phone.js';
import { MARK, prints } from './setter.js';
import { Store } from './store.js';
import { button, choice, field, h, icon, line, menu, row, sheet, sure, toggle, tool, top } from './ui.js';

const SOON = 1500, BRIEF = 6000;                                                // ms until a change is written, a large file later; and that a message is seen
const OFFICE = { docx: ['com.microsoft.office.word', 'Word'], xlsx: ['com.microsoft.office.excel', 'Excel'] };
/** What becomes of what the user has chosen on another screen of the phone, see choose(). */
const CHOSEN = {
  open: (app, [f]) => f && app.open(f),
  template: async (app, [f]) => f && app.learnt(await app.read(f).catch(() => undefined), bare(f.name)),
  font: (app, [f]) => f && app.font(f),
  files: (app, all) => app.asking.attached(all),
  shot: (app, taken, { name }) => app.asking.shot(taken, name),
  photos: (app, all) => app.screen?.photos?.(all),
  saved: (app, f, { doc }) => f && app.saved(app.store.find(doc), f),
};
/** What the user is told when such a screen does not open, and what he has chosen then. */
const NOTHING = { pick: ['File chunne wali screen nahi khuli', []], camera: ['Camera nahi khula', false], create: ['Save nahi hua', null] };
const $ = (id) => document.getElementById(id);
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }), hour = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const when = (t) => (new Date(t).toDateString() === new Date().toDateString() ? hour : day).format(t);
const bare = (name) => name.replace(/\.[A-Za-z0-9]{1,5}$/, '');

class App {
  doc; screen; dirty = false; took = 0; came = 0; writing = Promise.resolve();

  async start() {
    const [info] = await Promise.all([phone('start'), begin()]);
    this.info = info;
    this.store = new Store(info.texts);
    document.documentElement.style.setProperty('--letters', String(Math.min(1.3, Math.max(0.85, info.letters || 1))));
    this.asking = new Asking(this);
    const was = this.asking.open?.doc ?? (info.again ? this.store.settings.open : '');                       // the phone had closed the app while the user was in the AI, or in another one
    this.bars();
    on('back', () => this.back()); on('pause', () => { this.asking.out(); this.save(); this.store.flush(); }); on('focus', () => begun.then(() => this.focus())); on('given', (x) => begun.then(() => this.given(x))); on('dark', (yes) => document.documentElement.classList.toggle('dark', yes)); on('keys', (up) => this.keys(up));
    this.home();
    document.body.classList.add('ready');
    this.store.letters();
    const begun = (async () => {                                                // before anything else comes, what was open is open again
      const d = this.store.find(was);
      if (d && !info.gone) await this.show(d);
      if (info.gone) this.tell('Phone ki memory kam pad gayi thi, isliye app dobara khula. Aapki files save hain.');
      if (info.given) await this.given(info.given);
      await this.focus();
    })().catch(this.failed('Nahi khula'));
    await begun;
  }

  /**
   * Opens another screen of the phone: "pick", "camera" or "create". What the user does there goes to CHOSEN[what]. The phone keeps args until then, because
   * Android may close this app behind that screen, above all behind the camera: then the app starts again and gets both, see given().
   */
  async choose(what, call, args) { await this.chosen({ ...args, what, call }, await phone(call, { ...args, what }).catch((e) => e)); }
  async chosen(args, value) {
    const { what, call } = args, [says, none] = NOTHING[call];
    if (value instanceof Error) { this.failed(says)(value); value = none; }
    await CHOSEN[what](this, value, args);
  }

  bars() {
    const set = (id, picture, says, work) => { const b = $(id); b.append(icon(picture)); b.setAttribute('aria-label', says); b.title = says; b.addEventListener('click', work); };
    set('help', 'help', 'Kaise chalayein', () => this.help()); set('settings', 'settings', 'Settings', () => this.settings());
    set('back', 'back', 'Wapas', () => this.back()); set('undo', 'undo', 'Undo', () => this.screen?.undo()); set('redo', 'redo', 'Redo', () => this.screen?.redo()); set('more', 'more', 'Aur', () => this.more());
    $('ask').append(icon('ai'), 'AI se poochho: likho, badlo, baat karo'); $('ask').addEventListener('click', () => this.asking.sheet()); $('ask').addEventListener('mousedown', (e) => e.preventDefault());
    for (const id of ['undo', 'redo']) $(id).addEventListener('mousedown', (e) => e.preventDefault());
    $('name').addEventListener('click', () => this.rename(this.doc));
    $('news').addEventListener('click', () => { $('news').hidden = true; });
    addEventListener('keydown', (e) => { if (e.ctrlKey && e.altKey && e.code === 'KeyG' && this.doc && !document.querySelector('dialog[open]')) { e.preventDefault(); this.screen.askHere(); } });             // as on Windows
    addEventListener('focusin', () => { this.came = performance.now(); });
    const size = new ResizeObserver(() => this.lift());
    for (const id of ['home', 'main', 'table']) size.observe($(id));            // a bar has come or gone
    const door = (name, kind, text, small, work) => h('button', { type: 'button', class: 'door ' + kind, onclick: work }, icon(name), h('span', {}, text, h('small', {}, small)));
    $('doors').append(door('word', 'blue', 'Naya Word page', 'Likhein ya paste karein, page apne aap set', () => this.add('docx')), door('sheet', 'green', 'Naya Excel sheet', 'Table bharein, sawal poochhein', () => this.add('xlsx')), door('open', '', 'File kholo', 'Word, Excel, text', () => this.pick()));
  }

  // ---------- messages ----------
  tell(text) {
    const e = $('news');
    clearTimeout(this.quiet);
    e.textContent = text; e.hidden = !text;
    this.lift();
    this.quiet = setTimeout(() => { e.hidden = true; }, Math.max(BRIEF, text.length * 80));
  }
  /** The message stands above the bars. */
  lift() { const e = $('news'); if (!e.hidden) e.style.bottom = innerHeight - Math.min(innerHeight, ...[...$('middle').querySelectorAll('.tools, .nav, aside')].filter((x) => x.offsetHeight).map((x) => x.getBoundingClientRect().top)) + 12 + 'px'; }
  failed(what) { return (e) => { console.error(e); this.tell(`${what}: ${e.message}`); }; }

  // ---------- the first screen ----------
  home() {
    for (const id of ['paper', 'word', 'grid']) $(id).hidden = true;
    $('home').hidden = false;
    this.doc = this.screen = undefined; this.store.change({ open: '' });
    this.fresh();
  }

  /** Shows what is chosen, and the documents. */
  fresh() {
    this.titled();
    if ($('home').hidden) return;
    const { settings, docs, templates } = this.store, chip = (name, what, value, work) => h('button', { type: 'button', class: 'pick', onclick: work }, icon(name), h('span', {}, h('small', {}, what), value), icon('down'));
    $('chosen').replaceChildren(chip('letter', 'Letter ka format', settings.template || 'Default', () => this.formats()), chip('ai', 'AI', ai(settings.ai, settings).name, () => this.settings('ai')));
    $('docs').replaceChildren(...docs.length ? docs.map((d) => row(d.kind === 'docx' ? 'word' : 'sheet', this.called(d), () => this.show(d), `${when(d.time)}${d.late ? ' · asli file me save nahi hua' : d.uri ? '' : ' · app me save hai'}`, tool('more', `${this.called(d)}: aur`, () => this.about(d))))
      : [h('p', { class: 'hint' }, `Abhi koi file nahi hai. "Naya Word page" dabakar likhna shuru karein${templates.size ? '' : ', ya koi purani file kholein'}.`)]);
    for (const b of $('docs').querySelectorAll('.row')) b.classList.add('file');
  }
  called(d) { return d.name || d.title || (d.kind === 'docx' ? 'Naya page' : 'Nayi sheet'); }

  /** Which letter new pages follow. */
  formats() {
    const { templates } = this.store;
    const d = sheet('Letter ka format', this.templateList(() => d.close()), row('add', 'Word file se template jodo', () => { d.close(); this.learn(); }, 'Aapka purana letter: uska letterhead, margin aur format'), this.another(() => d.close()));
    return templates;
  }
  /** A new letter like the template that is chosen. */
  another(shut) { const { template } = this.store.settings; return template && row('letter', `'${template}' ka naya letter`, () => { shut(); this.letter(template); }, 'Us file ki copy khulegi'); }

  // ---------- documents ----------
  screenOf(kind) { return (this.screens ??= {})[kind] ??= import(kind === 'docx' ? './word.js' : './sheet.js').then((m) => new m[kind === 'docx' ? 'Word' : 'Excel'](this)); }

  /** A new document, or one with these bytes. */
  async add(kind, bytes, more) { await this.show(await this.store.add(kind, bytes, more)); }

  async show(d) {
    if (this.doc === d) return;
    if (this.doc) await this.leave();
    const kind = d.kind, screen = await this.screenOf(kind);
    this.doc = d; this.screen = screen; this.dirty = false; this.store.change({ open: d.id });
    this.tell(''); $('home').hidden = true; $('paper').hidden = false;
    for (const id of ['word', 'grid']) $(id).hidden = id !== (kind === 'docx' ? 'word' : 'grid');
    this.titled(); this.asking.show();
    try {
      const bytes = d.bare ? undefined : await this.store.load(d);
      if (this.doc !== d) return;
      await screen.open(bytes);
    } catch (e) { this.home(); this.failed(`'${this.called(d)}' nahi khuli`)(e); }
  }

  /** The document that is open is finished with. */
  async leave() {
    const { doc: d, screen } = this;
    screen.leave();
    await this.save();
    if (d.bare && !d.name) await this.store.drop(d);
    else if (d.late && d.write && await sure(`'${this.called(d)}' me badlav hue hain. Asli file me bhi save karein?`, 'Haan, save karo', 'Abhi nahi')) await this.saveBack(d);
  }

  titled() {
    const { doc: d } = this;
    if (!d) return;
    $('name').firstChild.textContent = this.called(d);
    $('name').lastChild.textContent = this.dirty ? 'Save ho raha hai...' : d.late ? 'App me save, asli file me nahi' : d.uri ? 'Save hai' : 'App me save hai';
  }

  /** The document has changed: it is written soon. */
  changed() { this.asking.wrote(); this.dirty = true; clearTimeout(this.soon); this.soon = setTimeout(() => this.save(), Math.max(SOON, 15 * this.took)); this.titled(); }

  /** Writes the open document into the app's folder. */
  save() {
    clearTimeout(this.soon);
    const { doc: d, screen } = this;
    if (!this.dirty || !d) return this.writing;
    this.dirty = false;
    return this.writing = this.writing.then(async () => {
      const begin = performance.now(), bytes = await screen.save();
      this.took = performance.now() - begin;
      if (!bytes) throw new Error('file nahi bani');
      await this.store.write(d, bytes, screen.title);
      if (this.doc === d) this.titled();
    }).catch((e) => { this.dirty = this.doc === d; this.failed('Save nahi hua')(e); });
  }

  /** Writes it into the file it came from. */
  async saveBack(d) {
    await this.save();
    try { await phone('save', { uri: d.uri, ...await give(await this.store.load(d)) }); d.late = false; await this.store.list('docs'); this.tell(`'${this.called(d)}' save ho gayi.`); } catch (e) { this.failed('Asli file me save nahi hua')(e); }
    this.fresh();
  }

  /** Writes it into a file that the user chooses. */
  async saveAs(d) {
    await this.save();
    const { name, type } = this.file(d);
    await this.choose('saved', 'create', { name, type, doc: d.id, ...await give(await this.store.load(d)) });
  }
  async saved(d, f) {
    if (d) { Object.assign(d, { uri: f.uri, write: true, name: bare(f.name), late: false }); await this.store.list('docs'); }
    this.tell(`'${f.name}' save ho gayi.`); this.fresh();
  }

  async rename(d) {
    const name = await line('File ka naam', this.called(d), 'Badlo');
    if (!name) return;
    d.name = name.replace(/[\\/:*?"<>|]+/g, ' ').trim(); await this.store.list('docs'); this.fresh();
  }

  async remove(d) {
    if (!await sure(`'${this.called(d)}' app se hata dein?${d.uri ? ' Asli file apni jagah rahegi.' : ' Yeh wapas nahi aayegi.'}`, 'Haan, hatao')) return;
    if (this.doc === d) { clearTimeout(this.soon); this.dirty = false; this.screen.leave(); this.home(); }
    await this.store.drop(d); this.fresh();
  }

  file(d) { const end = d.end ?? d.kind; return { file: this.store.path(d), name: `${this.called(d)}.${end}`, type: TYPES[end] }; }
  async share(d) { await this.save(); await phone('share', { files: [this.file(d)] }).catch(this.failed('Share nahi hua')); }
  /** Opens it in Word or Excel. What is changed there comes back. */
  async outside(d) { await this.save(); const [app, name] = OFFICE[d.kind]; await phone('view', { ...this.file(d), app }).then(() => { this.out = { d, time: Date.now() }; }, () => this.tell(`Is phone me ${name} ki file kholne wala app nahi mila. Microsoft ${name} Play Store se le sakte hain.`)); }

  /** What can be done with a document. */
  deeds(d) {
    return [d.uri && d.write && ['save', 'Asli file me save karo', () => this.saveBack(d)], ['save', 'Phone ya Drive me save karo', () => this.saveAs(d), 'Nayi file, jahan aap chahein'], ['share', 'Bhejo', () => this.share(d), 'WhatsApp, Gmail...'],
      ['open', `${OFFICE[d.kind][1]} me kholo`, () => this.outside(d)], ['edit', 'Naam badlo', () => this.rename(d)], ['trash', 'Hatao', () => this.remove(d)]];
  }
  about(d) { menu(this.called(d), this.deeds(d)); }
  more() { menu(this.called(this.doc), [...this.screen.more(), ...this.deeds(this.doc), ['settings', 'Settings', () => this.settings()], ['help', 'Kaise chalayein', () => this.help()]]); }

  // ---------- files from outside ----------
  pick() { return this.choose('open', 'pick', { types: ['*/*'] }); }
  /** The bytes of a file of the user. One from the Drive may take its time. */
  async read(f) {
    const slow = setTimeout(() => this.tell(`'${f.name}' aa rahi hai...`), 400);
    try { return await read(f.uri); } finally { clearTimeout(slow); if ($('news').textContent === `'${f.name}' aa rahi hai...`) this.tell(''); }
  }

  /** Opens a file of the phone, of the Drive or of another app. */
  async open(f) {
    const here = this.store.docs.find((d) => d.uri === f.uri);
    try {
      const bytes = await this.read(f), kind = kindOf(bytes, f.name);
      if (kind === 'old') { this.tell(`'${f.name}' purani ya doosri tarah ki file hai, ya us par password hai. Use Word me kholkar .docx (Excel me .xlsx) me save karein, phir yahan kholein.`); return; }
      if (!kind) { menu(f.name, [['clip', 'AI ke liye jodo', () => this.forAI([f]), 'AI ise padh kar jawab degi'], ...this.doc?.kind === 'docx' && /^image\//.test(f.type) ? [['photo', 'Page me photo lagao', () => this.screen.photos([f])]] : []]); return; }
      if (!TYPES[kind]) {
        const text = textOf(bytes), web = kind === 'web', cells = kind === 'cells' || web && tabular(f.name) && /<t[dh][\s>]/i.test(text);
        await this.add(cells ? 'xlsx' : 'docx', undefined, { name: bare(f.name) });
        await this.screen.put(web ? '' : text, web ? text : '', cells ? web ? '' : between(text) : undefined); return;
      }
      if (here && !here.late) { await this.store.put(this.store.path(here), bytes); if (this.doc === here) this.doc = undefined; await this.show(here); return; }
      if (here && !await sure(`'${this.called(here)}' me aapke badlav hain jo asli file me save nahi hue. Kya kholein?`, 'Asli file', 'Badlav wali')) { await this.show(here); return; }
      if (here) await this.store.drop(here);
      await this.add(kind, bytes, { name: bare(f.name), uri: f.uri, write: f.write, end: await endingOf(bytes, kind) });
    } catch (e) { this.failed(`'${f.name}' nahi khuli`)(e); }
  }

  async forAI(files) { await this.asking.attached(files); if (this.doc) this.asking.sheet(); else await this.add('docx').then(() => this.asking.sheet()); }

  /** Another app has given us something: { open: a file, files, text, html, make: "docx" or "xlsx" }; or a screen of the phone, after this app was closed behind it: { late: what it was asked, value, problem }. */
  async given({ open, files = [], text, html, make, late, value, problem }) {
    if (late) {
      await this.chosen(late, problem ? new Error(problem) : value);
      if (this.doc && /files|shot/.test(late.what)) this.asking.sheet();        // from there he has chosen them
    } else if (make) await this.add(make);
    else if (open) await this.open(open);
    else if (files.length === 1) await this.open(files[0]);
    else if (files.length) await this.forAI(files);
    else if (text && !await this.asking.take(text, html)) {
      if (!this.doc) { await this.add('docx'); await this.screen.put(text, html); } else menu('Yeh text kahan daalein', [['page', 'Khule document me', () => this.screen.put(text, html)], ['add', 'Naye page me', async () => { await this.add('docx'); await this.screen.put(text, html); }]]);
    }
  }

  /** The keyboard has come or gone. When it is gone, the writing is over; but not when only another keyboard comes. */
  keys(up) {
    const e = document.activeElement;
    document.body.classList.toggle('keys', up); clearTimeout(this.gone);
    if (up) this.came = 0;
    else if (performance.now() - this.came > 500) this.gone = setTimeout(() => { if (document.activeElement === e) e.blur(); }, 600);          // but not where he has only just gone to: it comes again for that
  }

  /** The user is back. */
  async focus() {
    this.asking.back();
    await this.asking.look();
    const { out } = this;
    if (!out) return;
    this.out = undefined;
    const time = await phone('time', { name: this.store.path(out.d) });
    if (!(time > out.time)) return;
    Object.assign(out.d, { late: out.d.uri !== undefined, time });              // changed in Word
    await this.store.list('docs');
    if (this.doc === out.d) { this.doc = undefined; await this.show(out.d); this.tell(`${OFFICE[out.d.kind][1]} me kiye badlav aa gaye.`); } else this.fresh();
  }

  async back() {
    const d = top();
    if (d) { d.close(); return; }
    if (!this.doc) { await phone('finish'); return; }
    if (this.screen.back()) return;
    await this.leave(); this.home();
  }

  // ---------- copies from before the setting ----------
  keep(bytes) { const { doc: d } = this; if (d) this.store.keep(d, this.called(d), bytes).catch((e) => console.error(e)); }
  copies() {
    const { copies } = this.store, own = this.doc ? copies.filter((c) => c.id === this.doc.id) : [], all = own.length ? own : copies;
    if (!all.length) { this.tell('Abhi koi purani copy nahi hai.'); return; }
    menu('Set hone se pehle ki copy', all.map((c) => ['old', c.name, async () => { const bytes = await load(c.file); await this.add(c.kind, bytes, { name: c.name + ' (purani copy)' }); }, when(c.time)]));
  }

  // ---------- templates ----------
  design(name) { return this.store.design(name); }

  /** The templates to choose from; of the document that is open, else for new ones. */
  templateList(done = () => {}) {
    const { store } = this, { templates } = store, now = this.screen?.paper?.form ?? store.settings.template;
    const pick = async (name) => { store.change({ template: name }); done(); if (this.screen?.paper) await this.screen.paper.choose(name); this.fresh(); };
    return h('div', { class: 'list' }, ['', ...templates.keys()].map((name) => { const e = row(name === now ? 'check' : 'letter', name || 'Default (standard page)', () => pick(name), name ? 'Isme mila: ' + templates.get(name).found : 'A4, Times New Roman 12, line spacing 1.5', name && tool('trash', `${name} hatao`, async () => { if (await sure(`Template '${name}' hata dein?`, 'Haan, hatao')) { await this.forget(name); e.remove(); } })); e.setAttribute('aria-current', String(name === now)); return e; }));
  }

  async forget(name) {
    const { store, screen } = this;
    await store.forget(name);
    if (store.settings.template === name) store.change({ template: '' });
    if (screen?.paper?.form === name) await screen.paper.choose('');
    this.tell(`Template '${name}' hata diya.`); this.fresh();
  }

  /** A template from a Word file. */
  learn() { return this.choose('template', 'pick', { types: ['*/*'] }); }

  async learnt(bytes, name) {
    if (!bytes || kindOf(bytes) !== 'docx') { this.tell(`'${name}' Word (.docx) file nahi hai ya us par password hai.`); return; }
    this.tell('Template ban raha hai...');
    try {
      const { t, known } = await this.store.learn(bytes, name.trim().slice(0, 60) || 'Template');
      this.store.change({ template: t.name });
      if (this.screen?.paper?.bare) await this.screen.paper.choose(t.name);
      this.tell(`Template '${t.name}' ${known ? 'pehle se tha, ab is file jaisa ho gaya' : 'jud gaya'}. Isme mila: ${t.found}. Ab naye page isi format me set honge.`); this.fresh();
      return t;
    } catch (e) { this.failed('Template nahi bana')(e); }
  }

  /** A template from the letter that is open. */
  async learnHere() {
    const { screen, doc: d } = this, bytes = await screen.save(), t = bytes && await this.learnt(bytes, this.called(d));
    if (t) await screen.paper.adopt(t.name);
  }

  /** A new letter from the copy of the template's file. */
  async letter(name) {
    try {
      const file = await WordFile.open(await plain(await load(`templates/${name}.docx`))), first = file.sections[0] ?? file.last, box = h('div');
      file.vars.set(MARK, name);
      for (const side of ['header', 'footer']) file.vars.set(`${MARK}${side[0].toUpperCase()}${side.slice(1)}s`, prints(first, side, file));
      file.varied = true;
      box.innerHTML = [...file.text()].flat().join('');
      await this.add('docx', await write(file, box), { name: `${name} - naya letter` });
      this.tell(`Template '${name}' ka naya letter khul gaya. Isme apna text likhein.`);
    } catch (e) { this.failed('Naya letter nahi bana')(e); }
  }

  // ---------- settings ----------
  /** A change in the settings of the page: the open document follows it. */
  margins() {
    const { store, screen } = this, { settings } = store, name = screen?.paper?.form ?? settings.template, of = store.templates.get(name) ?? settings, cm = (side, text) => {
      const e = h('input', { type: 'number', inputmode: 'decimal', step: '0.25', min: '0.5', max: '10', value: String(Math.round(of[side] * 100) / 100), onchange: () => { const n = Math.round(Math.min(10, Math.max(0.5, +e.value || 2.54)) * 100) / 100; e.value = String(n); set({ [side]: n }); } });
      return field(text, e);
    };
    const set = async (what) => {
      if (of === settings) store.change(what); else { Object.assign(of, what); await store.shapes(); }
      if (screen?.paper) { screen.paper.design = await this.design(screen.paper.form); if (screen.paper.ours) { screen.paper.pages(); this.tell('Nayi margin lag gayi.'); } }
    };
    return [h('p', { class: 'label' }, name ? `Margin (cm), template '${name}'` : 'Margin (cm)'), h('div', { class: 'four' }, cm('top', 'Upar'), cm('bottom', 'Neeche'), cm('left', 'Baayein'), cm('right', 'Daayein')),
      toggle('Neeche page number lagao', settings.numbers, async (on) => { store.change({ numbers: on }); if (screen?.paper?.ours) { screen.paper.design = await this.design(screen.paper.form); screen.paper.pages(); } }, 'Page 1 of 3')];
  }

  /** How the open page is set. */
  pages() {
    const { store, screen } = this, { settings } = store, wide = screen.pages.fluid;
    const d = sheet('Page', button('Abhi set karo', () => { d.close(); screen.set(); }, { class: 'main', icon: 'set' }), toggle('Likhte aur paste karte hi apne aap set karo', settings.auto, (on) => store.change({ auto: on })), this.margins(),
      h('p', { class: 'label' }, 'Letter ka format'), this.templateList(() => d.close()), row('add', 'Word file se template jodo', () => { d.close(); this.learn(); }), row('letter', 'Khule document se template banao', () => { d.close(); this.learnHere(); }), this.another(() => d.close()),
      h('hr'), row(wide ? 'page' : 'phone', wide ? 'Page dikhao' : 'Phone jitna chauda dikhao', () => { d.close(); screen.view(!wide); }), row('old', 'Purani copy kholo', () => { d.close(); this.copies(); }, 'Set hone se pehle wala document'));
  }

  settings(at) {
    const { store, screen } = this, { settings } = store, change = (key) => (on) => { store.change({ [key]: on }); screen?.paper?.check(); };
    const name = h('input', { value: settings.aiName, maxlength: 24, autocomplete: 'off', placeholder: 'Jaise: Perplexity', oninput: () => { store.change({ aiName: name.value.trim() }); this.fresh(); } });
    const link = h('input', { value: settings.aiLink, inputmode: 'url', autocapitalize: 'off', autocomplete: 'off', placeholder: 'example.com/?q={sawal}', oninput: () => store.change({ aiLink: link.value.trim() }) });
    const own = h('div', { class: 'own' }, field('Naam', name), field('Website link', link, 'Website link se hi sawal leti ho to link aise likhein: example.com/?q={sawal}'), button('Phone ka app chuno', async () => { const a = await this.asking.apps(); if (a) { name.value = a.name.slice(0, 24); link.value = 'app:' + a.app; store.change({ aiName: name.value, aiLink: link.value }); this.fresh(); } }, { icon: 'phone' }));
    const show = (id) => { own.hidden = id !== OWNAI; }, part = (id, title, ...kids) => h('section', { id: 'set-' + id }, h('h3', {}, title), kids);
    show(settings.ai);
    const account = h('div', {}), fill = () => account.replaceChildren(...state.on ? [h('p', { class: 'label' }, 'ChatGPT ka jawab seedha'), h('p', {}, `Sign in hai${state.mail && ': ' + state.mail}.`),
      ...state.models.length > 1 ? [choice([['', 'Apne aap'], ...state.models], state.models.some(([id]) => id === settings.model) ? settings.model : '', (model) => store.change({ model }), 'ChatGPT ka model')] : [],
      button('Sign out', async () => { if (await sure('ChatGPT se sign out karein? Uske baad jawab Copy se aayega.', 'Haan, sign out')) this.tell(await signOut().then((told) => told ? 'Sign out ho gaya.' : 'Is phone se sign out ho gaya. Internet nahi tha, isliye chatgpt.com ki Settings me bhi Page Setter ko hata dein.', (e) => e.message)); })] : [this.asking.offer(GPT, true)]);
    fill();
    const d = sheet('Settings',
      part('page', 'Page', toggle('Likhte aur paste karte hi apne aap set karo', settings.auto, change('auto')), this.margins(), h('p', { class: 'label' }, 'Letter ka format'), this.templateList(), row('add', 'Word file se template jodo', () => { d.close(); this.learn(); }, 'Aapka purana letter: uska letterhead, margin aur format')),
      part('ai', 'AI: jawab kaun de', this.asking.chooser(show), own, account, h('p', { class: 'label' }, 'Sawal kahan khule'), choice([['auto', 'Apne aap'], ['app', 'AI ka app'], ['web', 'Browser']], settings.way, (way) => store.change({ way }), 'Sawal kahan khule'), h('p', { class: 'hint' }, '"Apne aap" me, sign in hone par, ChatGPT ka jawab seedha yahin aata hai. AI me aapka apna account chalta hai. Google Drive bhi wahin jodi jati hai.')),
      part('proof', 'Grammar aur spelling', toggle('Likhte hi galtiyan jaancho', settings.proof, change('proof'), 'English, Hindi, Hinglish. Internet ke bina')),
      part('more', 'Aur', row('font', 'Font jodo (.ttf)', () => this.choose('font', 'pick', { types: ['*/*'] }), 'Jaise Kruti Dev, agar aapke paas uski file hai'), row('old', 'Purani copy kholo', () => { d.close(); this.copies(); }), row('help', 'Kaise chalayein', () => { d.close(); this.help(); })),
      h('p', { class: 'hint' }, `Page Setter ${this.info.version}. Aapki files isi phone me rehti hain. AI ko sirf aapka sawal, uske saath judi file, aur jis page ya table par kaam ho uska text jata hai.`));
    d.addEventListener('close', watch(fill));
    if (at) d.querySelector('#set-' + at)?.scrollIntoView();
  }
  async font(f) {
    const name = await this.read(f).then((bytes) => this.store.font(bytes, f.name.replace(/[^\w.-]+/g, '_'))).catch((e) => { console.error(e); });
    this.tell(name ? `Font '${name}' jud gaya. Is font wali files ab sahi dikhengi.` : `'${f.name}' font file (.ttf) nahi hai.`);
    if (name) this.screen?.measure();
  }

  help() {
    const { settings } = this.store, own = ownWord(settings), part = (title, ...all) => [h('h3', {}, title), h('ol', {}, all.map((t) => h('li', {}, t)))];
    sheet('Kaise chalayein',
      part('Page set karna', '"Naya Word page" dabayein aur likhein ya paste karein. Margin, heading, line aur paragraph ki doori apne aap set hoti hai.', 'Pasand na aaye to Undo dabayein.', 'Purani file kholne par kuch nahi badalta. "Set karo" dabayein, ya nayi line likhein: tab poori file set hogi, aur pehle uski copy rakhi jayegi.'),
      part('AI se poochna', `Nayi line par likhein: /ai Diwali par nibandh likho, aur Enter dabayein. Seedha bhi: /gpt /claude /gemini${own ? ' /' + own : ''}`, 'AI khulega. Sawal bhejein, aur jawab ke neeche Copy dabayein.', 'Page Setter par wapas aayein: jawab page me aakar set ho jata hai.'),
      part('Bina Copy ke jawab (ChatGPT Plus ya Pro)', 'Settings > AI me "Sign in with ChatGPT" dabayein aur browser me ijazat dein.', 'Ab ChatGPT ka jawab apne aap page ya sheet me aata hai. "Hatao" se wapas, "Aise badlo" se dobara.', 'Google Drive ke sawal phir bhi ChatGPT ke app me khulte hain, kyunki Drive wahin juda hai.'),
      part('AI ka box', 'File ke upar "AI se poochho" dabayein.', '"Page me likho": naya text. "Baat karo": sirf jawab, file me kuch nahi badalta. "Page badlo": AI khud page badalti hai.', 'Text chunkar box kholein: galtiyan, Hindi, English, sarkari bhasha, chhota ya lamba, ek tap me.', 'Excel me "Sheet par kaam": naya column, kram, filter, rang aur hisaab.'),
      part('Table bharna (Google Drive ya file se)', 'Table me upar heading likhein: HRMS ID, Name, PF No. ... Har row me sirf ID likhein.', 'Table me tap karke "Table me data bharo" dabayein.', 'AI ke jawab ke neeche Copy dabayein aur wapas aayein. Sirf khali khane bharte hain. Asli file se milaan kar lein.'),
      part('PDF, photo ya file se sawal', 'AI > "File jodo" dabakar file chunein.', 'Sawal likhein. File sawal ke saath AI ko jati hai.'),
      part('Letter ka format (template)', 'Page > "Word file se template jodo" dabakar apna purana letter chunein.', 'Ab naye page usi format me set honge. Wapas chahiye to "Default" chunein.'),
      part('Galtiyan', '"Galtiyan" dabayein: spelling aur grammar ki list khulegi.', 'Jo theek karni hain unhe tick karke "Tick wali theek karo" dabayein.'),
      part('Excel', '"Naya Excel sheet" dabayein ya .xlsx file kholein.', 'Khane me likhein: ai: is bill ka total kitna hai. Jawab paas ke khane me aata hai.'));
  }
}

const app = new App();
app.start().catch((e) => { console.error(e); document.body.classList.add('ready'); app.tell('App shuru nahi hua: ' + e.message); });
