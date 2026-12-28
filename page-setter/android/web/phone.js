// The phone: its files, its other apps and its clipboard. What a page cannot do is done by Bridge.java, which stands here as window.Phone; in the tests
// another one stands in its place.
const PIECE = 3 << 18;                                                          // bytes that go over at once
const calls = new Map(), heard = new Map();
let last = 0;

/** Has something done by the phone. Fails with the phone's own words. */
export const phone = (name, args = {}) => new Promise((ok, no) => { calls.set(++last, [ok, no]); window.Phone.call(last, name, JSON.stringify(args)); });
window.phoneDone = (id, problem, value) => { const [ok, no] = calls.get(id) ?? []; calls.delete(id); if (problem) no?.(new Error(problem)); else ok?.(value); };

/** What to do when the phone has something to say: "back", "pause", "back again", a file to open. */
export const on = (name, work) => heard.set(name, work);
window.phoneSays = (name, value) => { heard.get(name)?.(value); };

const base64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x6000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x6000)); return btoa(s); };

/** Gives bytes to the phone. Returns what the other calls need to do something with them. */
export async function give(bytes) {
  const piece = await phone('begin');
  for (let i = 0; i < bytes.length; i += PIECE) window.Phone.piece(piece, base64(bytes.subarray(i, i + PIECE)));
  return { piece, size: bytes.length };
}

async function get(path) { const r = await fetch(path); if (!r.ok) throw new Error(r.status === 404 ? 'File nahi mili.' : 'File nahi khuli.'); return new Uint8Array(await r.arrayBuffer()); }
const parts = (name) => name.split('/').map(encodeURIComponent).join('/');

const flat = (s) => s.replace(/\s+/g, ' ').trim();
let own;
/** Keeps what the user has copied in this app, with all that the screens need when he pastes it here: { text, ... }. */
export const copied = (what) => own = { ...what, flat: flat(what.text) };
/** That, when this text from the clipboard is what was copied here. */
export const mine = (text) => own?.flat && flat(text) === own.flat ? own : undefined;

/** A file of the app's own folder. */
export const load = (name) => get('/my/' + parts(name));
export const put = async (name, data) => phone('put', { name, ...(typeof data === 'string' ? { text: data } : await give(data)) });
export const remove = (name) => phone('remove', { name });

/** A file of the user's, which he has chosen or another app has given to us. */
export const read = (uri) => get('/uri/' + encodeURIComponent(uri));
