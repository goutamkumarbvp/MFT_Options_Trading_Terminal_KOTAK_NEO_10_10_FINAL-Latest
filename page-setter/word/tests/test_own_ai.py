# The user's own AI: a website that takes the question in its link, one that does not, and a program (OwnAi.cs), also without the rest: own_ai:program.
from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
LINK = 'Website link ya .exe ka path'
def texts(): return [p['text'] for p in d.dump()]
def again():
    """To the end of the document, on an empty line."""
    app.front(d); u.click(d.main.end - 1); yield 0.7
    if texts()[-1]: yield from u.enter()
def program():
    # opened in its own folder, the question comes from the clipboard
    yield from fill(LINK, '"C:\\Meri AI\\meri-ai.exe"'); yield from again(); yield from u.line('/ai suraj kya hai')
    f = os.path.join(OUT, 'own-%s.txt' % os.environ['PS_TEST']); yield from until(lambda: os.path.exists(f), 12); yield 0.3; t = open(f, encoding='utf-8-sig').read() if os.path.exists(f) else ''
    check('apna program khula, apne folder me, sawal clipboard se', t.startswith('C:\\Meri AI\nsuraj kya hai\n'), t); check('steps', seen('1. Meri AI me Ctrl+V, phir Enter dabayein.'), news())
    yield from until(lambda: 'Suraj ek tara hai.' in texts(), 12); yield from settled(); show(d); t = texts(); x = {p['text']: p for p in d.dump()}
    check('program ka jawab aaya', x.get('Suraj ek tara hai.') and x.get('Garam', {}).get('list') and not any('/ai suraj' in i for i in t), t); uniform(d, 'apna program')
def alone():
    yield from ready(4); yield from window(); yield from choose('Apna AI app'); yield from fill('Naam', 'Meri AI'); yield from program()
def story():
    yield from ready(4); yield from window(); yield from choose('Apna AI app')
    r = win32gui.GetWindowRect(panel()); check('window poori screen par', r[2] <= win32api.GetSystemMetrics(0) and r[3] <= win32api.GetSystemMetrics(1), r)
    check('naam aur link ki jagah dikhi', seen('Naam') and seen(LINK) and seen('{sawal}'), [c[0] for c in controls() if c[3]])
    # no address yet: the window says so
    yield from again(); yield from u.line('/ai kuch bhi'); yield from until(lambda: seen('address likhein')); check('address nahi: bataya', seen('Pehle is window me apne AI app ka address likhein') and not asked() and not d.main.marks, news())
    yield from fill('Naam', 'Meri AI'); yield from fill(LINK, 'ai.example.org/chat?mode=1&q={sawal}'); check('apna shabd dikha', seen('/meriai'), [c[0] for c in controls() if c[3]])
    n = len(asked()); click('AI kholo'); yield from until(lambda: len(asked()) > n); check('AI kholo', asked()[-1]['url'] == 'https://ai.example.org/chat?mode=1&q=', asked()); yield 1.5
    # by its own name, with the question in the link
    yield from again(); n = len(asked()); yield from u.line('/meriai taare kya hain'); yield from until(lambda: len(asked()) > n)
    a = asked()[-1]; check('apni website khuli, sawal link me', a['url'].startswith('https://ai.example.org/chat?mode=1&q=taare%20kya%20hain'), a); yield 0.3; check('steps me apna naam', seen('1. Meri AI me Enter'), news())
    yield from until(lambda: 'Taare' in texts()); yield from settled(); show(d); t = texts(); x = {p['text']: p for p in d.dump()}
    check('jawab aaya, doosre page ki copy nahi', x.get('Taare garam gas ke gole hain.') and x.get('Dhruv', {}).get('list') and 'kisi aur page ka text' not in t and not any('/meriai' in i for i in t), t); check('khabar me apna naam', seen('Meri AI ka jawab Word me aa gaya'), news()); uniform(d, 'apni website')
    yield from program()
    # an address that does not open: the line stays, nothing waits
    yield from until(lambda: not win32gui.FindWindow(None, 'Meri AI')); yield 0.3
    yield from fill(LINK, 'C:\\nahi hai\\ai.exe'); yield from again(); yield from u.line('/ai suraj phir se'); yield from until(lambda: seen('nahi khula') and not d.main.marks); check('galat address: bataya', seen('Meri AI nahi khula') and not d.main.marks and '/ai suraj phir se' in texts(), news())
run(alone() if os.environ.get('PS_DATA') == 'program' else story(), 85); finish()
