# Opened by RUN-ALL.bat as winword.exe. run.sh runs RUN-ALL.bat twice: the second time all of it is running already.
from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
def said(f):
    f = os.path.join(os.environ['PS_OUT'], f); return open(f, encoding='utf-8', errors='replace').read() if os.path.exists(f) else ''
def story():
    yield from until(lambda: page(d), 25)
    check('RUN-ALL.bat: Word khula, Page Setter juda, page set', page(d), d.page)
    yield from until(asked, 5); check('ChatGPT khula', [x['url'] for x in asked()] == ['https://chatgpt.com/'], asked())
    yield from until(lambda: 'Sab chalu hai' in said('build.txt'), 20)
    t = said('build.txt'); check('pehli baar: program bana, sab khula', all(x in t for x in ('taiyar', '1. Page Setter', '2. Aapka AI', '3. Microsoft Word', 'Sab chalu hai')), t)
    yield from until(lambda: 'Sab chalu hai' in said('again.txt'), 30)
    t = said('again.txt'); words = []; win32gui.EnumWindows(lambda h, l: words.append(h) if win32gui.GetClassName(h) == 'OpusApp' else None, None)
    check('dobara: program phir se nahi bana, Word phir se nahi khula', 'Sab chalu hai' in t and 'taiyar' not in t and len(words) == 1, (t, words)); check('Word saamne', front() == 'OpusApp', front())
    yield from until(lambda: len(asked()) > 1, 5); check('dobara: jo AI chuna hai woh khula', [x['url'] for x in asked()] == ['https://chatgpt.com/', 'https://claude.ai/new'], asked())
    app.front(d); yield 0.8; yield from u.line('/gpt chhota sawal'); yield from until(lambda: 'Bharat ki rajdhani Nayi Dilli hai.' in [p['text'] for p in d.dump()], 15); yield 1
    check('uske baad /gpt ka jawab aaya', 'Bharat ki rajdhani Nayi Dilli hai.' in [p['text'] for p in d.dump()], d.dump()); uniform(d, 'jawab')
run(story(), 90); finish()
