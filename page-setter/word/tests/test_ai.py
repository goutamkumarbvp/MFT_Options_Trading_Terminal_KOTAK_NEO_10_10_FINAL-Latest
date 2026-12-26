# Claude, Google Gemini and ChatGPT: chosen in the window, or called by name in Word.
from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
def texts(): return [p['text'] for p in d.dump()]
def lists(): return [(p['text'],) + p['list'] for p in d.dump() if p['list']]
def story():
    yield from ready(4); yield from window()
    check('pehle ChatGPT chuna hua', chosen() == 'ChatGPT' and seen('/ai aapka sawal') and seen('/claude') and not seen('Naam'), [c[0] for c in controls() if c[3]])
    yield from choose('Claude')
    s = open(os.path.expandvars(r'%LOCALAPPDATA%\PageSetter\settings.txt'), encoding='utf-8-sig').read(); check('Claude yaad rahega', 'Ai = Claude' in s, s)
    # /ai goes to the chosen one; Claude does not always take the question from the link, so it is on the clipboard too
    app.front(d); yield 0.6; yield from u.line('/ai megh kaise bante hain?'); yield from until(asked)
    a = asked()[0]; check('/ai: Claude khula', a['url'].startswith('https://claude.ai/new?q=megh%20kaise'), a['url']); check('sawal clipboard par bhi', a['clip'] == a['q'] and a['q'].startswith('megh kaise bante hain?\n'), a)
    yield 0.3; check('steps me Claude ka naam', seen('1. Claude me Enter dabayein. Sawal na dikhe to pehle Ctrl+V.') and seen('Copy dabayein'), news())
    yield from until(lambda: 'Megh kaise bante hain' in texts()); yield from settled(); show(d); t = texts(); x = {p['text']: p for p in d.dump()}
    check('Claude ka jawab: heading, list, table', x.get('Megh kaise bante hain', {}).get('style') == 'Title' and x.get('Charan', {}).get('style') == 'Heading 1' and lists() == [('Vashpikaran: paani bhaap banta hai', 0, 'number'), ('Sanghanan: bhaap thandi hokar boondein banti hai', 0, 'number')] and x['Cirrus']['cell'] and t[-1] in ('', 'Aage padhein: Megh'), t)
    check('sawal ki line hat gayi', not any('/ai' in i for i in t), t); check('khabar me Claude', seen('Claude ka jawab Word me aa gaya'), news()); uniform(d, 'Claude')
    # the numbers of a second answer start at 1 again: Word sees another list
    u.click(d.main.end - 1); yield 0.7
    if texts()[-1]: yield from u.enter()
    n = len(asked()); yield from u.line('/claude megh phir se'); yield from until(lambda: len(asked()) > n); yield from until(lambda: texts().count('Megh kaise bante hain') == 2); yield from settled()
    check('doosre jawab ki list 1 se', len(lists()) == 4 and len({p.lst[0] for p in d.main.paras if p.lst}) == 2, (lists(), [p.lst for p in d.main.paras if p.lst]))
    # by name: Gemini, while Claude is the chosen one. It has no link that takes a question
    u.click(d.main.end - 1); yield 0.7
    if texts()[-1]: yield from u.enter()
    n = len(asked()); yield from u.line('/gemini chaand ke charan'); yield from until(lambda: len(asked()) > n)
    a = asked()[-1]; check('/gemini: Gemini khula, sawal clipboard se', a['url'] == 'https://gemini.google.com/app' and a['q'].startswith('chaand ke charan\n'), a)
    yield 0.3; check('steps me Gemini ka naam', seen('1. Google Gemini me Ctrl+V, phir Enter dabayein.'), news())
    yield from until(lambda: 'Chaand ke charan' in texts()); yield from settled(); show(d); t = texts(); x = {p['text']: p for p in d.dump()}
    check('Gemini ka jawab: heading, list, table, formula', x.get('Chaand ke charan', {}).get('style') == 'Heading 1' and x.get('Naap', {}).get('style') == 'Heading 2' and lists()[4:] == [('Amavasya: chaand nahi dikhta', 0, 'bullet'), ('Purnima: poora chaand', 0, 'bullet'), ('Holi isi din hoti hai', 1, 'bullet')] and x['Doori']['cell'] and any(i.startswith('3.84 × 10') for i in t), (t, lists()))
    check('source ke nishan nahi aaye', not any('cite' in i for i in t) and 'Chaand har mahine apna roop badalta hai.' in t, t); uniform(d, 'Gemini')
    # ChatGPT by name: the question is in its link, and what the user had copied stays on the clipboard
    u.click(d.main.end - 1); yield 0.7
    if texts()[-1]: yield from u.enter()
    win32clipboard.OpenClipboard(); win32clipboard.EmptyClipboard(); win32clipboard.SetClipboardText('mera copy kiya hua', win32con.CF_UNICODETEXT); win32clipboard.CloseClipboard(); yield 0.7
    n = len(asked()); yield from u.line('/gpt chhota sawal'); yield from until(lambda: len(asked()) > n)
    a = asked()[-1]; check('/gpt: ChatGPT khula, clipboard waisa hi', a['url'].startswith('https://chatgpt.com/?q=chhota') and a['clip'] == 'mera copy kiya hua', a)
    yield from until(lambda: 'Bharat ki rajdhani Nayi Dilli hai.' in texts()); yield from settled(); check('ChatGPT ka jawab aaya', 'Bharat ki rajdhani Nayi Dilli hai.' in texts() and seen('ChatGPT ka jawab'), texts()); uniform(d, 'ant')
    # a word that only starts like one of them is no question
    n = len(asked()); yield from u.line('/aim'); yield from u.line('/geminis kaun hain'); yield 2; check('/aim koi sawal nahi', len(asked()) == n and not d.main.marks and '/aim' in texts(), texts()[-4:])
    # another program holds the clipboard: the AI must not open, or something else that was copied would be pasted there
    win32clipboard.OpenClipboard(); yield from u.line('/gemini kuch aur'); yield from until(lambda: seen('Sawal copy nahi hua')); win32clipboard.CloseClipboard(); yield 0.5
    check('clipboard band: bataya, AI nahi khula', seen('Sawal copy nahi hua') and len(asked()) == n and not d.main.marks, (news(), len(asked()), d.main.marks))
run(story(), 85); finish()
