// A phone for the tests, which does what Bridge.java does: it keeps the app's files, has a clipboard and other apps, and notes what was opened.
export class Phone {
  my = new Map(); uris = new Map();                                             // the app's own files, and those of the user: name or uri -> { bytes, time }
  log = [];                                                                     // [name, args] of what other apps got
  picks = []; places = [];                                                      // what the user chooses next: lists of files, places to save
  shot = null;                                                                  // what the camera takes
  clip = null; pieces = new Map(); count = 0; given = undefined;
  apps = { 'com.openai.chatgpt': { text: true, files: true } };                 // the apps on this phone that take something over from others
  all = [{ app: 'org.example.meraai', name: 'Mera AI' }];                       // some of its other apps
  closes = false;                                                               // whether Android closes the app behind the next screen that it opens

  /** A file of the user. */
  put(uri, bytes, more = {}) { this.uris.set(uri, { bytes: Buffer.from(bytes), time: Date.now() }); return { uri, name: uri.split('/').pop(), type: 'application/octet-stream', size: bytes.length, write: true, ...more }; }
  /** Another app copies something. */
  copied(text, html = '') { this.clip = { text, html, time: Date.now(), own: false }; }
  json(name) { return JSON.parse(this.my.get(name)?.bytes.toString() ?? 'null'); }
  last(name) { return this.log.filter(([n]) => n === name).at(-1)?.[1]; }

  async install(context) {
    await context.exposeBinding('phoneCall', async (_, name, json) => { try { return ['', await this[name + '_'](JSON.parse(json)) ?? null]; } catch (e) { return [e.message, null]; } });
    await context.exposeBinding('phonePiece', (_, id, text) => { this.pieces.get(id).push(Buffer.from(text, 'base64')); });
    await context.addInitScript(() => { window.Phone = { call: (id, name, json) => { window.phoneCall(name, json).then(([problem, value]) => window.phoneDone(id, problem, value)); }, piece: (id, text) => { window.phonePiece(id, text); } }; });
  }

  /** What /my/... and /uri/... give. */
  file(path) { return path.startsWith('my/') ? this.my.get(path.slice(3)) : this.uris.get(path.slice(4)); }

  whole({ piece, size, text }) {
    if (text !== undefined) return Buffer.from(text);
    const all = Buffer.concat(this.pieces.get(piece)); this.pieces.delete(piece);
    if (all.length !== size) throw new Error(`${all.length} of ${size} bytes`);
    return all;
  }

  start_() { const { given } = this; this.given = undefined; return { version: '1.0', texts: Object.fromEntries([...this.my].filter(([n]) => /^[^/]+\.json$/.test(n)).map(([n, f]) => [n, f.bytes.toString()])), given, again: this.again, gone: this.gone, letters: this.letters }; }
  begin_() { this.pieces.set(++this.count, []); return this.count; }
  put_(a) { this.my.set(a.name, { bytes: this.whole(a), time: Date.now() }); }
  take_({ uri, name }) { this.my.set(name, { bytes: this.uris.get(uri).bytes, time: Date.now() }); }
  remove_({ name }) { this.my.delete(name); }
  time_({ name }) { return this.my.get(name)?.time ?? 0; }
  takes_({ app, files }) { const t = this.apps[app]; return t ? files?.length ? t.files : t.text : this.all.some((x) => x.app === app) ? false : null; }
  /** The user comes back from another screen. When the app was closed behind it, the next one gets what he has done there. */
  back(call, a, value) { if (!this.closes) return value; this.closes = false; this.again = true; this.given = { late: { ...a, call }, value, problem: '' }; return new Promise(() => {}); }
  camera_(a) { if (this.shot) this.my.set(a.name, { bytes: this.shot, time: Date.now() }); return this.back('camera', a, !!this.shot); }
  pick_(a) { return this.back('pick', a, this.picks.shift() ?? []); }
  create_(a) { const f = this.places.shift(); if (f) this.put(f.uri, this.whole(a)); return this.back('create', a, f ? { name: a.name, write: true, ...f } : null); }
  save_(a) { if (!this.uris.has(a.uri)) throw new Error('File nahi mili.'); this.put(a.uri, this.whole(a)); }
  clip_() { return this.clip; }
  copy_({ text, html = '' }) { this.clip = { text, html, time: Date.now(), own: true }; this.log.push(['copy', text]); }
  apps_() { return this.all; }
  wait_(a) { this.log.push(['wait', a]); }
  send_(a) { this.log.push(['send', a]); }
  launch_(a) { this.log.push(['launch', a]); if (!this.apps[a.app] && !this.all.some((x) => x.app === a.app)) throw new Error('app nahi mila'); }
  browse_(a) { this.log.push(['browse', a]); }
  share_(a) { this.log.push(['share', a]); }
  view_(a) { this.log.push(['view', a]); if (!this.word) throw new Error('app nahi mila'); }
  print_(a) { this.log.push(['print', a]); return this.printing?.(a); }
  finish_() { this.log.push(['finish']); }
}
