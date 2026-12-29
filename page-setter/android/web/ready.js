// What is offered with one tap in the box of the AI, for the document and the place where the user is. go: it is asked at once; else he goes on writing.
const same = ' Keep its language and script, and all names, numbers and dates. Leave the paragraphs as they are divided.', text = ' Keep all names, numbers and dates. Leave the paragraphs as they are divided.';
const work = (label, order) => ({ label, how: 'change', text: order, go: true }), talk = (label, ask) => ({ label, how: 'talk', text: ask, go: true });

const EMPTY = [['Application', 'Chhutti ke liye application likho. Kaaran aur tareekh: '], ['Letter', 'Office letter likho. Kise aur kis baare me: '], ['Nibandh', 'Nibandh likho. Vishay: ']].map(([label, text]) => ({ label, how: 'write', text }));
const CHOSEN = [
  work('Galtiyan theek karo', 'Correct the spelling and grammar. Change nothing else.' + same), work('Behtar likho', 'Write it better: clear, correct and easy to read. Add nothing that is not there.' + same),
  work('Sarkari bhasha', 'Write it in the formal language of an Indian office letter. Add nothing that is not there.' + same), work('Chhota karo', 'Make it about half as long. Keep what matters.' + same),
  work('Vistar se likho', 'Write it in more detail, about twice as long. Do not make up facts, names or figures.' + same), work('Hindi me', 'Translate it into simple, correct Hindi in Devanagari script.' + text), work('English me', 'Translate it into simple, correct English.' + text),
  { label: 'Table banao', how: 'write', text: 'Put the text below into one table with fitting headings. Copy all names, numbers and dates exactly, and add nothing.', go: true, below: true },
  { label: 'Saaransh neeche likho', how: 'write', text: 'Sum up the text below in a few short points, in its own language and script.', go: true, below: true }];
const PAGE = [
  talk('Saaransh', 'Is page ka saaransh kuch chhote points me batao.'), talk('Khaas baatein', 'Is page ki khaas baatein, kaam ki list (kaun, kab tak) aur khule sawal batao.'),
  work('Page sudhaaro', 'Correct all spelling and grammar mistakes, and make unclear sentences clear.'), work('Sarkari bhasha', CHOSEN[2].text), work('Hindi me', CHOSEN[5].text), work('English me', CHOSEN[6].text)];
const TABLE = talk('Table samjhao', 'Is page ki table me kya hai aur usme khaas kya dikhta hai, kuch points me batao.');
const SHEET = [talk('Khaas baatein', 'Is sheet ke data me khaas kya dikhta hai: sabse bada, sabse chhota, badhat, aur jo ajeeb lage. Kuch points me batao.'),
  { label: 'Naya column', how: 'change', text: 'Naya column jodo: ' }, { label: 'Hisaab', how: 'change', text: 'Nayi sheet me hisaab banao: har ' }, { label: 'Kram', how: 'change', text: 'Is hisaab se kram me lagao: ' }, { label: 'Filter', how: 'change', text: 'Sirf yeh row dikhao: ' }, { label: 'Rang', how: 'change', text: 'In khano me rang bharo: ' }];

/** at: { kind, bare: nothing is written yet, chosen: the text that is selected, table: the cursor is in one }. */
export const ready = ({ kind, bare, chosen, table }) => kind === 'xlsx' ? bare ? [] : SHEET : chosen ? CHOSEN : bare ? EMPTY : table ? [TABLE, ...PAGE] : PAGE;
