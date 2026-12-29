// The user's own ChatGPT account, when he has signed in with it: then the answers come right into the app, without Copy. Account.java does the talking
// with OpenAI; the keys never come to this side.
import { on, phone } from './phone.js';

export const state = { on: false, busy: false, barred: false, mail: '', models: [] };       // barred: OpenAI has said that this account cannot be used here
const watchers = new Set(), asks = new Map();
let last = 0;

const take = (now) => { Object.assign(state, now); for (const w of watchers) w(); };
/** work is done whenever something about the account changes. Returns what ends that. */
export const watch = (work) => { watchers.add(work); return () => watchers.delete(work); };

export async function begin() {
  on('account', take);
  on('heard', ([n, text]) => asks.get(n)?.(text));
  take(await phone('account'));
}
/** The user is about to ask. */
export const warm = () => { if (state.on) phone('account').then(take, (e) => console.warn(e.message)); };
/** Opens the browser for it, and ends when the user is back from there. Fails with the reason. */
export const signIn = async () => { try { take(await phone('signin')); } finally { take(await phone('account')); } };
export const stop = () => phone('stop');
/** Returns whether OpenAI knows of it. */
export const signOut = async () => { const told = await phone('signout'); take(await phone('account')); return told; };

/** Why there is no answer. code: OpenAI's own word for it; status 0: there was no way to OpenAI. */
export class Refused extends Error { constructor({ problem, code, status }) { super(problem); this.code = code; this.status = status; } }

/** Asks. so(text): what has come until now. Returns { done: a promise of the answer, stop() }. */
export function hear({ model, text, photos, free }, so) {
  const n = ++last;
  let over = false;
  asks.set(n, so);
  const done = phone('hear', { n, model, text, photos, free }).then((r) => { if (r.problem) throw new Refused(r); return r.text; }).finally(() => { over = true; asks.delete(n); });
  return { done, stop: () => { asks.delete(n); if (!over) phone('hush', { n }); } };
}
