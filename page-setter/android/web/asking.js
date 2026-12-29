// Questions on their way to an AI and back. The question goes to the AI's app or page with the user's own account there, and the files with it;
// the answer comes back by the Copy or Share button there, and goes to where the question stands. When the user has signed in with ChatGPT, account.js,
// its answers come here by themselves.
import { count, markdown, textOf } from './answer.js';
import { hear, signIn, state, stop, warm, watch } from './account.js';
import { GPT, NAMES, OWNAI, Question, ai, ownWord, page } from './ai.js';
import { named } from './grid.js';
import { mine, phone } from './phone.js';
import { ready } from './ready.js';
import { button, choice, field, h, icon, line, menu, row, sheet, toggle, tool } from './ui.js';

const LONG = 20 * 60000, MOST = 10;                                             // ms that a question waits; files
/** An answer as it is shown in the box: bold, headings, lists and tables, without the signs for them. */
function shown(answer) {
  const words = (runs) => runs.map((r) => r.bold ? h('b', {}, r.text) : r.text);
  return h('div', { class: 'said' }, markdown(answer).map((b) => b.rows ? h('div', { class: 'wide' }, h('table', {}, b.rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, words(c))))))) :
    h('p', b.kind === 'li' ? { style: `margin-left:${12 + 16 * b.level}px` } : {}, b.kind === 'li' ? b.number ? count(b) : '• ' : '', /^(title|h\d)$/.test(b.kind) ? h('b', {}, textOf(b.runs)) : words(b.runs))));
}

/** A question about the user's Google Drive: ChatGPT sees that only in its own app, where the user has joined it. */
const CLOUD = /google\s*drive|गूगल\s*ड्राइव|(?<!\p{L})(?:my|our|the|meri|mere|mera|apni|apne|apna|hamari|hamare|मेरी|मेरे|अपनी|अपने|हमारी)\s+(?:drive(?!\p{L})|ड्राइव)|^\s*(?:drive\s+(?:se|me|mein|main|par|pe|ki|ke|ka)(?!\p{L})|ड्राइव\s)/iu;
const place = (kind) => kind === 'xlsx' ? 'sheet' : 'page';

export class Asking {
  /** app: { store, screen, doc, tell(), show(doc) } */
  constructor(app) {
    this.app = app; this.card = document.getElementById('waiting'); this.talks = new Map();
    watch(() => { this.show(); this.box?.fresh?.(); });
  }

  get open() { return this.app.store.question && Object.assign(new Question('', {}), this.app.store.question); }

  // ---------- there ----------
  /** Gives a question to its AI. Returns whether it is on its way. */
  send(q) {
    const { app } = this, { store } = app, { to } = q;
    this.halt(); this.result = undefined;
    if (!to.home) { app.tell('Pehle apne AI app ka naam aur address yahan likhein, phir dobara poochhein.'); app.settings('ai'); return false; }
    q.files = !q.read && store.files.length ? store.files.map((f) => f.name) : undefined;
    Object.assign(q, { doc: app.doc.id, sheet: app.doc.kind === 'xlsx' || undefined });
    const far = this.far(q);
    if (far === '') { this.near(q); return true; }
    store.ask(q);
    this.go(q);
    if (far) app.tell(far);
    return true;
  }

  // ---------- with the user's ChatGPT account ----------
  /** Whether the answers of ChatGPT come by themselves. */
  get direct() { return state.on && this.app.store.settings.way === 'auto'; }

  /** "" when this question can be asked from here, else why not, for the user; undefined when that is no news to him. */
  far(q) {
    if (q.to.id !== GPT || !this.direct) return;
    const drive = 'ChatGPT ko Google Drive apne app ya website par hi dikhta hai, isliye sawal wahan khula.';
    return q.files ? '' : q.rows || !q.prompt && !q.read && CLOUD.test(q.text) || q.talk && CLOUD.test(q.text) ? drive : '';
  }

  /** Asks it from here. again: it had broken off. */
  async near(q, again) {
    const { app } = this, { store } = app, { settings } = store, run = this.run = { q, text: '', says: 'ChatGPT soch raha hai...', again };
    const here = () => this.run === run;
    q.how = 'direct'; q.since = Date.now();
    store.ask(q); this.show(); warm();
    try {
      let text = q.full, photos = [], left = 0;
      if (q.files) {
        run.says = 'File padhi ja rahi hai...'; this.show();
        const { matter } = await import('./matter.js'), m = await matter(store.files.filter((f) => q.files.includes(f.name)));
        if (!here()) return;
        if (m.why || text.length + m.text.length > 260000) { this.run = undefined; await this.go(q); app.tell(`${m.why ?? 'File bahut lambi hai'}, isliye sawal ChatGPT ke app ya website par khula.`); return; }
        ({ photos, left } = m); text += '\n\n--- From my files ---' + m.text;
        if (left) app.tell(`PDF lambi hai: pehle ${photos.length} page hi gaye, ${left} page nahi.`);
      }
      run.says = 'ChatGPT soch raha hai...'; this.show();
      const it = hear({ model: settings.model, text, photos, free: !(q.read || q.rows || q.edits || q.acts) }, (t) => { run.text = t; this.soon(); });
      run.stop = it.stop;
      const got = await it.done;
      if (!here()) return;
      run.text = got; run.stop = undefined;
      await this.landed(run);
    } catch (e) {
      if (!here()) return;
      console.warn(e.message); run.stop = undefined;
      const broken = e.status === 0 || e.code === 'cut';
      if (broken && !again && (this.gone || run.gone)) { if (this.gone) run.later = true; else { this.near(q, true); return; } }                // the phone lets no app go online for long behind another one
      run.problem = e.message; run.out = e.code === 'signed_out'; this.show();
    }
  }

  /** An answer has come by itself: it goes to its place. */
  async landed(run) {
    const { q, text } = run, { app } = this;
    if (!q.isAnswer(text)) { run.problem = 'ChatGPT ka jawab is kaam ka nahi nikla. Dobara koshish karein.'; this.show(); return; }
    const d = app.store.find(q.doc);
    if (d && app.doc !== d) await app.show(d);
    const past = app.screen?.past, last = past?.steps[past.at - 1];
    this.did = undefined;
    if (!await this.take(text, '')) return;
    if (this.open) { run.problem = 'Jawab aa gaya hai, par uske liye jagah nahi mili.'; run.full = true; this.show(); return; }                  // the screen has said why
    this.run = undefined;
    const now = app.screen?.past;
    if (d && now === past && !q.talk && !q.read) { const all = past.steps.slice(past.steps.indexOf(last) + 1, past.at); if (all.length) this.result = { q, text, did: this.did, own: new Set(all), d }; }
    this.show();
  }

  /** Stops the question that is being answered. */
  halt() { const { run } = this; this.run = undefined; run?.stop?.(); }
  soon() { this.frame ??= requestAnimationFrame(() => { this.frame = undefined; if (this.run?.text) this.run.says = `ChatGPT likh raha hai: ${this.run.text.split(/\s+/).length} shabd...`; this.show(); }); }

  /** Whether nothing has been changed since the answer came. */
  get last() { const { result: r, app } = this, past = r && app.doc === r.d ? app.screen.past : undefined; return past && r.own.has(past.steps[past.at - 1]); }
  /** The document has changed: when the user goes on, there is nothing more to decide. */
  wrote() { if (this.result && !this.last) { this.result = undefined; this.show(); } }
  /** Takes the answer away again. */
  away() {
    const { result: r, app } = this;
    for (let n = r.own.size; n > 0 && this.last; n--) app.screen.undo();
    this.result = undefined; this.show();
  }
  /** The same question once more, or with a wish about the answer. */
  async once(wish) {
    const { q, text } = this.result, now = Object.assign(new Question('', {}), q);
    if (wish) now.prompt = `${q.text}\n\nThis was your answer:\n${text}\n\nGive the whole answer again, changed like this: ${wish}\n\n(Write only the answer itself, right here in the chat, not in a file, canvas or artifact.)`;
    this.away(); this.near(now);
  }

  /** The user goes to another app, or is back. */
  out() { this.gone = true; if (this.run) this.run.gone = true; }
  back() { this.gone = false; const { run } = this; if (run?.later) this.near(run.q, true); }

  /** Signs in with ChatGPT, in the browser. */
  async enter() {
    if (state.busy) { await stop(); return; }
    this.app.tell('Browser khul raha hai. Wahan apne ChatGPT account se ijazat dein.');
    try { await signIn(); this.app.store.change({ ai: GPT, way: 'auto' }); this.app.fresh(); this.app.tell('Sign in ho gaya. Ab ChatGPT ka jawab bina Copy ke yahin aayega.'); } catch (e) { this.app.tell(e.message); }
  }

  /** What offers it: undefined when there is nothing to offer. more: also when the user has said "later". */
  offer(id, more) {
    const { settings } = this.app.store;
    if (id !== GPT || state.on || state.barred && !more || settings.later && !more) return;
    return h('div', { class: 'offer' }, h('p', {}, state.busy ? 'Browser me apne ChatGPT account se ijazat dein, phir yahan wapas aayein.' : 'Jawab bina Copy dabaye seedha yahan aaye: ek baar sign in karein. ChatGPT ka Plus ya Pro plan chahiye.'),
      h('div', { class: 'buttons' }, button(state.busy ? 'Rehne do' : 'Sign in with ChatGPT', () => this.enter()), !more && !state.busy && button('Baad me', () => { this.app.store.change({ later: true }); this.box?.fresh?.(); })));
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
    if (!q || this.busy || q.how === 'direct') return;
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
    if (q.talk) { await this.forget(); this.said(q, text); return true; }
    if (!await app.screen.answer(q, text, html ?? '')) return true;             // it has said why, and goes on waiting
    this.did = q.did;
    await this.forget();
    if (q.says) this.said(q, q.says);
    return true;
  }

  /** What was said in the box about this document. */
  talk(d = this.app.doc) { let t = this.talks.get(d.id); if (!t) this.talks.set(d.id, t = []); return t; }
  /** Something was answered that is only for the box. */
  said(q, answer) { this.talk().push({ ask: q.text, answer }); this.run = undefined; if (this.box?.there()) this.box.turn(); else this.sheet('talk'); }

  /** The document of the question is gone: the answer is shown by itself. */
  read(q, text) {
    const d = sheet(`${q.to.name} ka jawab`, h('p', { class: 'hint' }, 'Jis document me sawal tha, woh ab nahi hai.'), h('pre', {}, text),
      h('div', { class: 'buttons' }, button('Naye page me daalo', async () => { d.close(); await this.app.add('docx'); await this.app.screen.put(text); }, { class: 'main' })));
  }

  /** Stops waiting. */
  async forget() { if (this.run?.stop) this.halt(); const gone = this.app.store.ask(undefined); this.show(); await gone; await phone('wait', { on: false }); }

  // ---------- what is seen ----------
  /** The card of the question that waits. */
  show() {
    const { card, run, result } = this, q = this.open;
    this.box?.live?.();
    card.hidden = !q && !result;
    if (!q && result) { this.done(result); return; }
    if (!q) { card.replaceChildren(); return; }
    if (q.how === 'direct') {                                                   // without a run the app was closed meanwhile
      const says = run ? run.problem : 'App beech me band ho gayi thi, jawab nahi aaya.', shut = () => { this.halt(); this.forget(); };
      card.replaceChildren(h('header', {}, !says && h('i', { class: 'spin' }), h('strong', {}, says ?? run.says), tool('close', says ? 'Band karo' : 'Roko', shut)), !says && run.text ? h('p', { class: 'tail' }, run.text.slice(-160)) : '',
        h('div', { class: 'buttons' }, !says ? button('Roko', shut) : run?.full ? button('Jawab daalo', () => this.landed(run), { class: 'main' }) : run?.out ? button('Sign in with ChatGPT', () => this.enter(), { class: 'main' }) : button('Dobara poochho', () => this.near(q), { class: 'main' }),
          says && !run?.full && button('ChatGPT kholo', () => { this.halt(); this.go(q); }), run?.full && button('Copy', () => this.copy(run.text))));
      return;
    }
    card.replaceChildren(
      h('header', {}, h('i', { class: 'spin' }), h('strong', {}, `${q.to.name} ke jawab ka intezaar`), tool('close', 'Intezaar band karo', () => this.forget())),
      h('ol', {}, this.steps(q).map((s) => h('li', {}, s))),
      h('div', { class: 'buttons' }, button('Jawab daalo', () => this.put(), { class: 'main' }), button(`${q.to.name} kholo`, () => this.go(q)), button('Sawal copy karo', async () => { await phone('copy', { text: q.full }); this.app.tell('Sawal copy ho gaya.'); })));
  }

  /** An answer that has come by itself: whether it stays. */
  done({ q, did: lines = [] }) {
    const end = () => { this.result = undefined; this.show(); };
    this.card.replaceChildren(h('header', {}, icon('check'), h('strong', {}, lines.length ? 'AI ne yeh kiya' : 'Jawab aa gaya'), tool('close', 'Band karo', end)),
      lines.length ? h('ul', {}, lines.slice(0, 8).map((l) => h('li', {}, l)), lines.length > 8 && h('li', {}, `aur ${lines.length - 8}...`)) : '',
      h('div', { class: 'buttons' }, button('Rakho', end, { class: 'main' }), button('Hatao', () => this.away()), button('Dobara likho', () => this.once()),
        !lines.length && !q.rows && button('Aise badlo', async () => { const wish = await line('Jawab me kya badalna hai', '', 'Badlo', { placeholder: 'Jaise: chhota karo' }); if (wish && this.result) this.once(wish); })));
  }
  async copy(text) { await phone('copy', { text }); this.app.tell('Copy ho gaya.'); }

  /** Which AI answers. */
  chooser(change = () => {}) {
    const { settings } = this.app.store, name = (id) => id === OWNAI && settings.aiName ? settings.aiName : id === 'Google Gemini' ? 'Gemini' : id;
    return choice(NAMES.map((id) => [id, name(id)]), settings.ai, (id) => { this.app.store.change({ ai: id }); change(id); this.app.fresh(); }, 'AI: jawab kaun de');
  }

  /** The box to ask from. how: "write", "talk" or "change"; text: what stands in it at first. */
  sheet(how, text = '') {
    const { app } = this, { store, screen } = app, { settings } = store, on = place(app.doc?.kind), { where } = screen, page = on === 'page';
    how ??= where.chosen ? 'change' : 'write';
    const HOW = { write: page ? 'Jawab page me aayega, jahan cursor hai.' : 'Jawab chune hue khane ke paas aayega.', talk: 'Jawab yahin aayega. File me kuch nahi badlega.', change: page ? where.chosen ? 'Sirf chuna hua hissa badlega.' : 'Likhein ki page me kya badalna hai. AI khud badlegi.' : 'Table me tap karke likhein: naya column, kram, filter, rang ya hisaab.' };
    const HINT = { write: 'Jaise: Diwali par nibandh likho', talk: 'Is file ke baare me kuch bhi poochhein', change: page ? 'Jaise: tareekh 5 March kar do' : 'Jaise: har vibhag ka kul jod' };
    const input = h('textarea', { rows: 3, 'aria-label': 'Sawal', enterkeyhint: 'enter', value: text }), files = h('div', { class: 'files' }), offer = h('div', {}), hint = h('p', { class: 'hint' }), chips = h('div', { class: 'chips' }), turns = h('div', { class: 'turns' }), live = h('div', { class: 'live' });
    const sees = toggle('Khuli hui file bhi padhe', settings.sees, (yes) => store.change({ sees: yes }));
    const modes = h('div', {}), mode = (now) => {
      how = now;
      modes.replaceChildren(choice([['write', page ? 'Page me likho' : 'Sheet me likho'], ['talk', 'Baat karo'], ['change', page ? 'Page badlo' : 'Sheet par kaam']], how, mode, 'Jawab kahan'));
      hint.textContent = HOW[how]; input.placeholder = HINT[how]; sees.hidden = turns.hidden = how !== 'talk';
    };
    const ask = (more) => {
      let s = input.value.trim();
      if (!s) { input.focus(); return; }
      const named = Question.in(s, settings), to = named?.to ?? ai(settings.ai, settings);
      if (named) s = named.text;
      if (more?.below) s += '\n\n' + where.chosen;
      if (how === 'talk') {
        const open = settings.sees && !where.bare ? screen.text : '';
        if (open.length > 240000) { app.tell('Khuli hui file bahut lambi hai. "Khuli hui file bhi padhe" band karke poochhein.'); return; }
        const q = Question.talk(s, to, { open, sheet: !page, past: this.talk() });
        if (!to.home || this.far(q) !== '') d.close(); else input.value = '';
        this.send(q); live.scrollIntoView({ block: 'nearest' });
        return;
      }
      d.close();
      if (how === 'change') screen.wish(s, to); else screen.ask(named ?? new Question(s, to));
    };
    for (const c of ready(where)) chips.append(button(c.label, () => { mode(c.how); input.value = c.text; if (c.go) ask(c); else { input.focus(); input.setSelectionRange(c.text.length, c.text.length); } }));
    const list = () => files.replaceChildren(...store.files.map((f) => h('span', { class: 'chip' }, icon('clip'), f.name, tool('close', `${f.name} hatao`, async () => { await store.detach(f); app.tell('File hata di. Ab sawal bina is file ke jayega.'); list(); }))), button('File jodo', async () => { await this.attach(); list(); }, { icon: 'clip' }), button('Photo kheencho', async () => { await this.camera(); list(); }, { icon: 'camera' }));
    const drive = h('input', { value: settings.driveFile, placeholder: 'Jaise: Staff Data', autocomplete: 'off', oninput: () => store.change({ driveFile: drive.value.trim() }) });
    const box = {
      there: () => d.open,                                                       // it can be shut a moment before the page hears of it
      fresh: () => offer.replaceChildren(...[this.offer(settings.ai)].filter(Boolean)),
      turn: () => {
        const all = this.talk();
        turns.replaceChildren(...all.map(({ ask: a, answer }) => h('article', {}, h('p', { class: 'asked' }, a), shown(answer), h('div', { class: 'buttons' }, button(page ? 'Page me daalo' : 'Sheet me daalo', () => { d.close(); screen.there(() => screen.put(answer)); }), button('Copy', () => this.copy(answer))))),
          ...all.length ? [button('Nayi baat', () => { all.length = 0; box.turn(); })] : []);
        box.live(); turns.querySelector('article:last-of-type')?.scrollIntoView({ block: 'start' });
      },
      /** What is being answered to a question of the box. */
      live: () => { const r = this.run; live.replaceChildren(...r?.q.talk ? [h('p', { class: 'asked' }, r.q.text), h('p', { class: 'hint' }, r.problem ?? r.says), r.text ? shown(r.text) : '', button(r.problem ? 'Dobara poochho' : 'Roko', () => { if (r.problem) this.near(r.q); else { this.halt(); this.forget(); } })] : []); },
    };
    list(); mode(how); box.fresh();
    const d = sheet('AI se poochho', this.chooser((id) => { box.fresh(); if (!ai(id, settings).home) { d.close(); app.settings('ai'); } }), offer, modes, hint, chips, turns, live, input, sees, files,
      h('div', { class: 'buttons' }, button('Poochho', () => ask(), { class: 'main', icon: 'send' })),
      row('edit', screen.asks, () => { d.close(); screen.there(() => screen.askHere()); }, screen.how),
      h('hr'), field('Drive ki file ka naam (zaroori nahi)', drive), row('fill', 'Table me data bharo', () => { d.close(); screen.there(() => screen.fillTable()); }, 'Google Drive ya judi hui file se, HRMS ID ya PF No. ke hisaab se'),
      h('hr'), row('open', `${ai(settings.ai, settings).name} kholo`, () => { d.close(); this.start(); }),
      h('p', { class: 'hint' }, `Seedha ${on} par bhi likh sakte hain: ${this.words(on)}, phir Enter dabayein.`));
    this.box = box; d.addEventListener('close', () => { if (this.box === box) this.box = undefined; });
    warm();
    if (this.talk().length) { box.turn(); if (how !== 'talk') d.querySelector('.inside').scrollTo(0, 0); } else box.live();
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
