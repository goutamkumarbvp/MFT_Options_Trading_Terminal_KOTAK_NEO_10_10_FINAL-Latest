// The AIs a question can go to, and how their answer is known. The question opens in the app or on the page of that AI, with the user's own account,
// and the answer comes back through the Copy button; from ChatGPT it comes right here when he has signed in, see account.js. The rules are those of Ai.cs of Page Setter for Windows.
import * as R from './rules/ai.js';
import * as grid from './rules/grid.js';
import { Order, line as ACT } from './rules/acts.js';
import { isOpinion } from './checker.js';
import { isEdits } from './edits.js';
import { named } from './grid.js';
import { every } from './text.js';

const OWN = /^(ai|ask|search|gpt|chatgpt|claude|gemini)$/;
/** As they stand in the settings: their page, whether a link can bring the question there, and their app. fills: it is known to fill the question in. */
const known = {
  [R.Gpt]: { home: 'https://chatgpt.com/', link: 'https://chatgpt.com/?q={sawal}', fills: true, app: 'com.openai.chatgpt' },
  Claude: { home: 'https://claude.ai/new', link: 'https://claude.ai/new?q={sawal}', app: 'com.anthropic.claude' },   // claude.ai has filled the question in at some times and not at others
  'Google Gemini': { home: 'https://gemini.google.com/app', app: 'com.google.android.apps.bard' },            // Google has no link that does it
};
export const NAMES = [...Object.keys(known), R.Own];
export const OWNAI = R.Own, GPT = R.Gpt;

/** What the user gave as the address of his own AI: "app:its.package" for an app on this phone, else a link. */
function address(s) {
  s = s.trim().replace(/^"+|"+$/g, '').trim();
  if (s === '' || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) return s;
  return (/^(localhost|\d+\.\d+\.\d+\.\d+)([:/]|$)/i.test(s) ? 'http://' : 'https://') + s;
}

/** One of them: { id, name, home, link, fills, app }. home is "" while the user has not said where his own one is. */
export function ai(id, { aiName = '', aiLink = '' } = {}) {
  if (known[id]) return { id, name: id, ...known[id] };
  if (id !== R.Own) return ai(R.Gpt);
  const home = address(aiLink), app = /^app:(.+)$/.exec(home)?.[1];
  return { id, name: aiName.trim() || R.Own, home: app ? home : home.replace(R.place, ''), app, link: !app && R.place.test(home) ? home : undefined };
}

/** What to write after "/" for the user's own AI: the letters of its name. "" when it has none, or when that word stands for another one. */
export function ownWord({ aiName = '' }) { const word = aiName.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ''); return OWN.test(word) ? '' : word; }

/** The one that "/word" stands for, or undefined. */
function called(word, settings) {
  word = word.toLowerCase();
  if (/^(ai|ask|search)$/.test(word)) return ai(settings.ai, settings);
  const id = { gpt: R.Gpt, chatgpt: R.Gpt, claude: 'Claude', gemini: 'Google Gemini' }[word] ?? (word === ownWord(settings) ? R.Own : undefined);
  return id && ai(id, settings);
}

/** Letters of all languages stay as they are, which keeps a Hindi question nine times shorter. */
const escape = (s) => [...s].map((c) => c > '\x7f' && !/[\s\p{Cc}]/u.test(c) || /[A-Za-z0-9\-_.~]/.test(c) ? c : [...new TextEncoder().encode(c)].map((b) => '%' + b.toString(16).toUpperCase().padStart(2, '0')).join('')).join('');

/** The page of an AI with the question filled in, or undefined when it has none or the question is too long for a link. */
export function page({ link }, question) { const url = link?.replace(every(R.place), () => escape(question)); return url?.length < 2000 ? url : undefined; }

const PAST = 8000;                                                              // letters of what was said before
const flat = (s) => s.replace(/\s+/g, ' ').trim(), cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;

/** A question that waits for its answer. It is kept as JSON, for the phone may close the app while the user is in the AI. */
export class Question {
  constructor(text, to, more) { Object.assign(this, { text, to, since: Date.now(), ...more }); }

  /** The question that these paragraphs be read for mistakes. */
  static read(read, to) {
    const text = R.proof + ' Change only what is wrong: keep the language, the script, the meaning and the style. Reply only with the paragraphs that you changed, each in one line that starts with its number, like this:\n[2] the whole corrected paragraph\nNo explanations and no bold text. If nothing is wrong, reply only: OK\n';
    return new Question(text + read.map((t, i) => `\n[${i + 1}] ${flat(t)}`).join(''), to, { read });
  }

  /** The question in a line like "/gemini Diwali par nibandh likho", or undefined. */
  static in(line, settings) { return Question.of(R.ask.exec(line), settings); }

  /** The question in a cell of a sheet. There it may also be "gemini: Diwali par nibandh likho". */
  static inCell(text, settings) { return Question.in(text, settings) ?? Question.of(R.colon.exec(text), settings); }

  static of(m, settings) { const to = m && called(m[1], settings); return to ? new Question(m[2].trim(), to) : undefined; }

  /**
   * A talk in the box: the answer is only shown there. open: the text of the document that is open; past: what was said before, [{ ask, answer }]. prompt: all that the AI gets.
   */
  static talk(text, to, { open = '', sheet, past = [] } = {}) {
    let before = '';
    for (const { ask, answer } of past.slice(-3).reverse()) { const more = `\nI: ${cut(ask, 200)}\nYou: ${cut(answer, PAST)}`; if (before.length + more.length < PAST) before = more + before; }
    const prompt = text + (before && '\n\nWhat we have said before:' + before) + `\n\n(${open ? 'The text of the file that is open stands below. Copy names, numbers and dates exactly as they stand there, and never guess one that is missing. ' : ''}Reply in the language of the question. Write only the answer itself, right here in the chat, not in a file, canvas or artifact.)` +
      (open && `\n\nThe ${sheet ? 'Excel sheet' : 'document'} that is open:\n${open}`);
    return new Question(text, to, { talk: true, prompt });
  }

  /** The question as the AI gets it. Without these words some put a long answer in a file or a side page, where its Copy button is another one. */
  get full() {
    if (this.read || this.rows) return this.text;
    if (this.prompt) return this.prompt + (this.files ? `\n\n(Use the attached ${named(this.files)} If you cannot read one of them, say so.)` : '');
    return `${this.text}\n\n(${this.files ? 'Use the attached ' + named(this.files) + ' If you cannot read one of them, say so. ' : ''}Reply in the language of the question. Write only the answer itself, right here in the chat, not in a file, canvas or artifact.` +
      (this.sheet ? ' It goes into an Excel sheet: give lists and figures as a table with headings, anything else in short lines.' : '') + ')';
  }

  /** Whether text that was copied while the question is open is the answer to it. */
  isAnswer(text) {
    if (!text) return false;
    if (this.read) return !text.includes(R.proof) && isOpinion(text);
    if (this.edits) return isEdits(text);
    if (this.acts) return !text.includes(Order.slice(0, 60)) && ACT.test(text);
    if (this.rows) return text.trim() !== '' && !text.includes(grid.Begin);
    const t = flat(text);
    return t !== '' && !flat(this.full).includes(t) && !/^https?:\/\/\S+$/.test(t);
  }
}
