// Questions on their way to an AI and back. The question goes to the AI's app or page with the user's own account there, and the files with it;
// the answer comes back by the Copy or Share button there, and goes to where the question stands. This app itself never goes online.
import { NAMES, OWNAI, Question, ai, ownWord, page } from './ai.js';
import { named } from './grid.js';
import { mine, phone } from './phone.js';
import { button, choice, field, h, icon, menu, row, sheet, tool } from './ui.js';

const LONG = 20 * 60000, MOST = 10;                                             // ms that a question waits; files
const place = (kind) => kind === 'xlsx' ? 'sheet' : 'page';

export class Asking {
  /** app: { store, screen, doc, tell(), show(doc) } */
  constructor(app) { this.app = app; this.card = document.getElementById('waiting'); }

  get open() { return this.app.store.question && Object.assign(new Question('', {}), this.app.store.question); }

  // ---------- there ----------
  /** Gives a question to its AI. Returns whether it is on its way. */
  send(q) {
    const { app } = this, { store } = app, { to } = q;
    if (!to.home) { app.tell('Pehle apne AI app ka naam aur address yahan likhein, phir dobara poochhein.'); app.settings('ai'); return false; }
    q.files = !q.read && store.files.length ? store.files.map((f) => f.name) : undefined;
    Object.assign(q, { doc: app.doc.id, sheet: app.doc.kind === 'xlsx' || undefined });
    store.ask(q);
    this.go(q);
    return true;
  }

  /** The AI's app, if it is on this phone and the user has not said that he wants the browser: { takes: whether it takes over these files, or a text }. */
  async there({ app, home }, files = []) {
    if (!app || this.app.store.settings.way === 'web' && !/^app:/.test(home)) return;
    const takes = await phone('takes', { app, text: 'x', files }).catch(() => null);
    return takes === null ? undefined : { takes };
  }

  /** How the question gets there: "app" takes it over, "start": the app is only opened, "link": the page has it, "page": it has to be put in there. */
  async how({ to, files, full }) {
    const there = await this.there(to, files && this.app.store.files);
    if (there) return there.takes ? 'app' : 'start';
    if (to.app && this.app.store.settings.way === 'app' || /^app:/.test(to.home)) return 'start';
    return !files && page(to, full) ? 'link' : 'page';
  }

  async go(q) {
    const { app } = this, { to } = q, files = q.files ? app.store.files : [], how = q.how = await this.how(q);
    try {
      await app.store.ask(q); this.show();
      await app.save();
      await phone('copy', { text: q.full });                                    // so that it can be pasted, however the AI opens
      await phone('wait', { on: true, title: `${to.name} se jawab`, text: 'Jawab ke neeche Copy dabayein, phir yahan tap karein.' });
      if (how === 'app') await phone('send', { app: to.app, text: q.full, files: files.map(({ file, name, type }) => ({ file, name, type })) });
      else if (how === 'start') await phone('launch', { app: to.app });
      else await phone('browse', { url: how === 'link' ? page(to, q.full) : to.home });
    } catch (e) { console.error(e); app.tell(`${to.name} nahi khula: ${e.message}`); }
  }

  /** What the user has to do, for the way it went. */
  steps({ to, how, files, read, rows, sheet }) {
    const into = rows ? 'Data table ke khali khano me apne aap bhar jayega.' : read ? 'AI ke sujhaav galtiyon ki list me aa jayenge.' : `Jawab apne aap ${place(sheet && 'xlsx')} par aa jayega.`;
    return [
      ...files && how !== 'app' ? [`${to.name} me + dabakar yeh file chunein: ${files.join(', ')}.`] : [],
      how === 'app' || how === 'link' ? `${to.name} me sawal bhejein. Sawal na dikhe to wahan Paste karein.` : `${to.name} me likhne ki jagah dabakar rakhein, Paste karein aur bhejein.`,
      'Jawab poora hone par uske neeche Copy dabayein.', 'Is app par wapas aayein. ' + into];
  }

  // ---------- back ----------
  /** Looks whether the answer has been copied, when the user comes back. */
  async look() {
    const q = this.open;
    if (!q || this.busy) return;
    if (Date.now() - q.since > LONG) { await this.forget(); this.app.tell('20 minute tak jawab nahi aaya. Sawal dobara poochhein.'); return; }
    this.busy = true;
    try { const c = await phone('clip'); if (c && !c.own && !mine(c.text) && (c.time === undefined || c.time > q.since)) await this.take(c.text, c.html); } finally { this.busy = false; }
  }

  /** The user says that what is on the clipboard is the answer. */
  async put() {
    const c = await phone('clip');
    if (!c?.text || c.own || !await this.take(c.text, c.html)) this.app.tell(`${this.open?.to.name ?? 'AI'} ka jawab copy nahi mila. Wahan jawab ke neeche Copy dabayein, phir yahan wapas aayein.`);
  }

  /** Takes text for the answer to the open question. Returns whether it was one. */
  async take(text, html) {
    const { app } = this, q = this.open, d = q && app.store.find(q.doc);
    if (!q?.isAnswer(text)) return false;
    if (!d) { await this.forget(); this.read(q, text); return true; }
    if (app.doc !== d) await app.show(d);
    if (!await app.screen.answer(q, text, html ?? '')) return true;             // it has said why, and goes on waiting
    await this.forget();
    return true;
  }

  /** The document of the question is gone: the answer is shown by itself. */
  read(q, text) {
    const d = sheet(`${q.to.name} ka jawab`, h('p', { class: 'hint' }, 'Jis document me sawal tha, woh ab nahi hai.'), h('pre', {}, text),
      h('div', { class: 'buttons' }, button('Naye page me daalo', async () => { d.close(); await this.app.add('docx'); await this.app.screen.put(text); }, { class: 'main' })));
  }

  /** Stops waiting. */
  async forget() { const gone = this.app.store.ask(undefined); this.show(); await gone; await phone('wait', { on: false }); }

  // ---------- what is seen ----------
  /** The card of the question that waits. */
  show() {
    const { card } = this, q = this.open;
    card.hidden = !q;
    if (!q) { card.replaceChildren(); return; }
    card.replaceChildren(
      h('header', {}, h('i', { class: 'spin' }), h('strong', {}, `${q.to.name} ke jawab ka intezaar`), tool('close', 'Intezaar band karo', () => this.forget())),
      h('ol', {}, this.steps(q).map((s) => h('li', {}, s))),
      h('div', { class: 'buttons' }, button('Jawab daalo', () => this.put(), { class: 'main' }), button(`${q.to.name} kholo`, () => this.go(q)), button('Sawal copy karo', async () => { await phone('copy', { text: q.full }); this.app.tell('Sawal copy ho gaya.'); })));
  }

  /** Which AI answers. */
  chooser(change = () => {}) {
    const { settings } = this.app.store, name = (id) => id === OWNAI && settings.aiName ? settings.aiName : id === 'Google Gemini' ? 'Gemini' : id;
    return choice(NAMES.map((id) => [id, name(id)]), settings.ai, (id) => { this.app.store.change({ ai: id }); change(id); this.app.fresh(); }, 'AI: jawab kaun de');
  }

  /** The sheet to ask from. */
  sheet() {
    const { app } = this, { store, screen } = app, { settings } = store, on = place(app.doc?.kind);
    const text = h('textarea', { rows: 3, placeholder: 'Jaise: Diwali par nibandh likho', 'aria-label': 'Sawal', enterkeyhint: 'enter' }), files = h('div', { class: 'files' });
    const ask = () => { const s = text.value.trim(); if (!s) { text.focus(); return; } d.close(); screen.ask(Question.in(s, settings) ?? new Question(s, ai(settings.ai, settings))); };
    const list = () => files.replaceChildren(...store.files.map((f) => h('span', { class: 'chip' }, icon('clip'), f.name, tool('close', `${f.name} hatao`, async () => { await store.detach(f); app.tell('File hata di. Ab sawal bina is file ke jayega.'); list(); }))), button('File jodo', async () => { await this.attach(); list(); }, { icon: 'clip' }), button('Photo kheencho', async () => { await this.camera(); list(); }, { icon: 'camera' }));
    const drive = h('input', { value: settings.driveFile, placeholder: 'Jaise: Staff Data', autocomplete: 'off', oninput: () => store.change({ driveFile: drive.value.trim() }) });
    list();
    const d = sheet('AI se poochho', this.chooser((id) => { if (!ai(id, settings).home) { d.close(); app.settings('ai'); } }), text, files,
      h('div', { class: 'buttons' }, button('Poochho', ask, { class: 'main', icon: 'send' })),
      row('edit', screen.asks, () => { d.close(); screen.there(() => screen.askHere()); }, screen.how),
      h('hr'), field('Drive ki file ka naam (zaroori nahi)', drive), row('fill', 'Table me data bharo', () => { d.close(); screen.there(() => screen.fillTable()); }, 'Google Drive ya judi hui file se, HRMS ID ya PF No. ke hisaab se'),
      h('hr'), row('open', `${ai(settings.ai, settings).name} kholo`, () => { d.close(); this.start(); }),
      h('p', { class: 'hint' }, `Seedha ${on} par bhi likh sakte hain: ${this.words(on)}, phir Enter dabayein.`));
  }

  words(on) { const own = ownWord(this.app.store.settings); return on === 'page' ? ['/ai aapka sawal', '/gpt', '/claude', '/gemini', ...own ? ['/' + own] : []].join('  ') : ['ai: aapka sawal', 'gpt:', 'claude:', 'gemini:', ...own ? [own + ':'] : []].join('  '); }

  /** Opens the AI without a question. */
  async start() {
    const { app } = this, { settings } = app.store, to = ai(settings.ai, settings);
    if (!to.home) { app.settings('ai'); return; }
    await (/^app:/.test(to.home) || await this.there(to) ? phone('launch', { app: to.app }) : phone('browse', { url: to.home })).catch((e) => app.tell(`${to.name} nahi khula: ${e.message}`));
  }

  // ---------- files ----------
  /** The user chooses files that go with every question. */
  attach() { return this.app.choose('files', 'pick', { types: ['*/*'], many: true }); }
  async attached(all) {
    const { app } = this, { store } = app, room = MOST - store.files.length;
    if (!all.length) return;
    if (all.length > room) app.tell(`Ek baar me ${MOST} file tak jod sakte hain.`);
    await store.attach(all.slice(0, Math.max(0, room)));
    if (all.length <= room) app.tell(`${named(all.map((f) => f.name)).replace(/^files?: |\.$/g, '')} jud gayi. Ab sawal poochhein: file sawal ke saath jayegi.`);
  }

  /** A photo from the camera, of a bill or a page of a book. */
  async camera() {
    const { app } = this;
    if (app.store.files.length >= MOST) { app.tell(`Ek baar me ${MOST} file tak jod sakte hain.`); return; }
    await app.choose('shot', 'camera', { name: app.store.photo() });
  }
  async shot(taken, file) { const f = await this.app.store.shot(taken, file); if (f) this.app.tell(`${f.name} jud gayi. Ab sawal poochhein: photo sawal ke saath jayegi.`); }

  /** Lets the user choose an app on this phone as his own AI. */
  async apps() {
    const all = await phone('apps');
    return new Promise((done) => { const d = menu('Aapki AI ka app', all.map(({ app, name }) => ['open', name, () => done({ app, name })])); d.addEventListener('close', () => setTimeout(() => done(undefined))); });
  }
}
