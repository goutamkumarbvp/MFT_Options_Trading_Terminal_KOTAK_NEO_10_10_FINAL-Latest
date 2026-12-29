// What the app keeps in its own folder on the phone: the settings, the user's documents, his templates, the files he has added for the AI,
// and copies of documents as they were before they were set.
import { add as addFont } from './fonts.js';
import { load, phone, put, remove } from './phone.js';
import { Standard } from './plan.js';
import { Template } from './template.js';

const USUAL = { auto: true, proof: true, numbers: true, top: 2.54, bottom: 2.54, left: 2.54, right: 2.54, template: '', ai: 'ChatGPT', aiName: '', aiLink: '', way: 'auto', model: '', later: false, sees: true, driveFile: '', skipped: [], fluid: false, open: '' };          // open: the document on the screen
const COPIES = 20;                                                              // that are kept of all documents together
const parsed = (text, usual) => { try { return text ? JSON.parse(text) : usual; } catch (e) { console.error(e); return usual; } };

export class Store {
  templates = new Map();
  writing = Promise.resolve();                                                  // one file after the other

  /** texts: the files with the lists, as the phone gives them when the app starts. */
  constructor(texts) {
    this.settings = { ...USUAL, ...parsed(texts['settings.json'], {}) };
    this.docs = parsed(texts['docs.json'], []); this.copies = parsed(texts['copies.json'], []); this.files = parsed(texts['files.json'], []); this.fonts = parsed(texts['fonts.json'], []);
    this.question = parsed(texts['question.json']);
    for (const [name, all] of Object.entries(parsed(texts['templates.json'], {}))) this.templates.set(name, new Template(name, all));
    if (!this.templates.has(this.settings.template)) this.settings.template = '';
  }

  /** Writes a file after those that are being written. */
  put(name, data) { const done = this.writing.then(() => put(name, data)); this.writing = done.catch(() => {}); return done; }
  list(name) { return this.put(name + '.json', JSON.stringify(this[name])); }

  // ---------- settings ----------
  change(what) { Object.assign(this.settings, what); clearTimeout(this.later); this.later = setTimeout(() => this.flush(), 300); }
  /** Writes the settings if they have changed. */
  flush() { if (this.later === undefined) return; clearTimeout(this.later); this.later = undefined; return this.list('settings'); }

  // ---------- documents ----------
  /** A document: { id, name: "" while the user has given it none, title: its first line, kind: docx or xlsx, time, uri: the file it came from, write: that file can be written, late: it does not have the last changes yet, bare: nothing is written in it }. */
  path(d) { return `docs/${d.id}.${d.kind}`; }
  find(id) { return this.docs.find((d) => d.id === id); }
  load(d) { return load(this.path(d)); }

  async add(kind, bytes, more = {}) {
    const d = { id: Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, '0'), name: '', title: '', kind, time: Date.now(), ...more };
    if (bytes) await this.put(this.path(d), bytes); else d.bare = true;
    this.docs.unshift(d);
    await this.list('docs');
    return d;
  }

  /** Writes a document that has changed. */
  async write(d, bytes, title) {
    await this.put(this.path(d), bytes);
    Object.assign(d, { time: Date.now(), title, late: d.uri !== undefined, bare: undefined });
    this.docs = [d, ...this.docs.filter((x) => x !== d)];
    await this.list('docs');
  }

  async drop(d) {
    this.docs = this.docs.filter((x) => x !== d);
    await this.list('docs');
    await remove(this.path(d));
  }

  // ---------- copies from before the setting ----------
  async keep(d, name, bytes) {
    const c = { file: `copies/${Date.now()}.${d.kind}`, id: d.id, name, kind: d.kind, time: Date.now() };
    await this.put(c.file, bytes);
    this.copies.unshift(c);
    const old = this.copies.splice(COPIES);
    await this.list('copies');
    for (const x of old) await remove(x.file);
  }

  // ---------- templates ----------
  /** The page to follow: that of a template, or the standard with the user's margins. */
  async design(name) {
    const t = this.templates.get(name);
    if (!t) return new Standard(this.settings);
    if (!t.paper) await t.open(await load(`templates/${name}.docx`));
    return t;
  }

  /** Makes a template of a Word file. Returns it, and whether there was one of that name. */
  async learn(bytes, name) {
    const was = [...this.templates.keys()].find((n) => n.toLowerCase() === name.toLowerCase()), t = await Template.make(bytes, was ?? name);
    await this.put(`templates/${t.name}.docx`, bytes);
    this.templates.set(t.name, t);
    await this.shapes();
    return { t, known: was !== undefined };
  }
  shapes() { return this.put('templates.json', JSON.stringify(Object.fromEntries(this.templates))); }
  async forget(name) { this.templates.delete(name); await this.shapes(); await remove(`templates/${name}.docx`); }

  // ---------- files for the AI ----------
  async attach(all) {
    for (const { uri, name, type } of all) {
      const f = { file: `files/${Date.now().toString(36)}${this.files.length}/${name}`, name, type };
      await phone('take', { uri, name: f.file });
      this.files.push(f);
    }
    await this.list('files');
  }
  /** The name of the next photo. */
  photo() {
    const t = new Date(), two = (n) => String(n).padStart(2, '0');
    return `files/${t.getTime().toString(36)}/Photo ${two(t.getDate())}-${two(t.getMonth() + 1)} ${two(t.getHours())}.${two(t.getMinutes())}.${two(t.getSeconds())}.jpg`;
  }
  /** The camera has written a photo there, or the user has not taken one. Returns its file. */
  async shot(taken, file) {
    if (!taken) { await remove(file); return; }
    const f = { file, name: file.split('/').pop(), type: 'image/jpeg' };
    this.files.push(f); await this.list('files');
    return f;
  }
  async detach(f) { this.files = this.files.filter((x) => x !== f); await this.list('files'); await remove(f.file); }

  // ---------- the question that waits ----------
  ask(q) { this.question = q; return q ? this.list('question') : this.writing = this.writing.then(() => remove('question.json')).catch(() => {}); }

  // ---------- fonts ----------
  async font(bytes, file) { const name = await addFont(bytes); if (!name) return; await this.put('fonts/' + file, bytes); if (!this.fonts.includes(file)) { this.fonts.push(file); await this.list('fonts'); } return name; }
  async letters() { for (const f of this.fonts) await load('fonts/' + f).then(addFont).catch((e) => console.error(e)); }

  /** Waits until all is written. */
  async done() { await this.flush(); await this.writing; }
}
