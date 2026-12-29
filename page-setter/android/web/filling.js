// The data for a table, on a page or in a sheet: the question for it, and what is told about the answer.
import { Question, ai } from './ai.js';

/** "Ravi, Sita": the first four of them, for a message. */
const some = (before, what) => what.length === 0 ? '' : ` ${before}${what.length > 4 ? ` (kul ${what.length})` : ''}: ${what.slice(0, 4).join(', ')}${what.length > 4 ? '...' : '.'}`;

/** What is told when the answer for a table has come. left: the rows that have not been asked for yet. */
export function filled(name, grid, n, left, last) {
  return name + (n === 0 ? ' ke jawab me in khano ka data nahi mila.' : ` ke jawab se table me ${n} khane bhar gaye.`) + some('Yeh nahi mile', grid.missing) + some('Inke do alag data mile, isliye khali chhode', grid.doubt) +
    (left > 0 ? ` Baaki ${left} row ke liye phir 'Table me data bharo' dabayein.` : '') + (n > 0 ? last : '');
}

/** The question about the next rows of a table. asked: the rows that the AI has been asked for. */
export function wanted(grid, asked, { settings, files }) {
  let rows = grid.open(asked);
  if (!rows.length) { asked.length = 0; rows = grid.open(asked); }              // those that were not found, once more
  const { text, rows: names } = grid.ask(rows, files.length ? files : null, settings.driveFile);
  return new Question(text, ai(settings.ai, settings), { rows: names });
}

export const NOTABLE = ({ to: { name }, how }) => name + (how === 'direct' ? ' ke jawab me table nahi hai. Dobara poochhein.' : ' ke is jawab me table nahi hai. Usse kahein ki file dekhkar wahi table bhar kar de, phir us jawab ke neeche Copy dabayein.');
