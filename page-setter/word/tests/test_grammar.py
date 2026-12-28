# The check of grammar and spelling: by itself while the user writes, and in the list window.
from user import *
app.windows()
home = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter')
proof = os.path.expandvars(r'%APPDATA%\Microsoft\UProof'); os.makedirs(proof, exist_ok=True)
open(proof + r'\CUSTOM.DIC', 'w', encoding='utf-16').write('Zorblat\r\n')
proof = os.path.expandvars(r'%APPDATA%\Microsoft\Office\16.0\1a2b3c\Proofing'); os.makedirs(proof, exist_ok=True)        # Word is signed in to a Microsoft account
open(proof + r'\RoamingCustom.dic', 'w', encoding='utf-16').write('Quibblix\r\n')
d = Doc('Document1'); app.show(d); u = User(d)
def texts(): return [p['text'] for p in d.dump()]
def picked(): return ''.join(c[0] for p, c in d.main.cells(d.sel.s, d.sel.e) if not c[2])
def link(before, after):
    """A paragraph with a link, whose address is hidden in the text."""
    p = P(before + 'this page' + after); n = len(before)
    p.chars[n + 9:n + 9] = [['\x15', {}, True]]; p.chars[n:n] = [[c, {}, True] for c in '\x13HYPERLINK "https://example.com/a/long/address"\x14']; return p
def story():
    yield from ready(4); yield from window()
    app.front(d); yield 0.5
    yield from u.line('He go to school every day.', 40); yield from u.line('Please recieve the zorblat quibblix, my freind .', 40)
    yield from until(lambda: seen('3 galtiyan mili.')); check('likhte hi galtiyan mili', seen('3 galtiyan mili.'), [c[0] for c in controls() if c[3]])
    uniform(d, 'jaanch ke saath page'); check('Word me kuch nahi badla', texts()[:2] == ['He go to school every day.', 'Please recieve the zorblat quibblix, my freind .'], texts())
    click('Galtiyan dekho'); yield from until(lambda: len(wrong()) == 3); r = rows(); print(r)
    check('list: galat, sahi, tick', [x[:3] for x in r] == [[True, 'He go', 'He goes'], [True, 'recieve', 'receive'], [True, 'freind .', 'friend.']], r)
    # a click shows it in Word; "this is right" takes it off the list for good, until it is brought back
    row(1); yield from until(picked); check('click: Word me dikha', picked() == 'recieve', picked()); check('poora vaakya dikha', seen('Please [ recieve ] the zorblat quibblix', found()), [c[0] for c in controls(found())])
    press('Yeh sahi hai'); yield from until(lambda: len(wrong()) == 2); check('chhoda hua hata', wrong() == ['He go', 'freind .'] and 'recieve' in open(home + r'\chhode.txt', encoding='utf-8-sig').read(), wrong())
    press('Chhode hue'); yield from until(lambda: len(wrong()) == 3); check('chhoda hua wapas', len(wrong()) == 3 and not os.path.exists(home + r'\chhode.txt'), wrong())
    # only the ticked ones are put right
    row(1, 10); yield 0.5; check('tick hata', [x[0] for x in rows()] == [True, False, True] and seen('Tick wali theek karo (2)', found()), rows())
    n = d.undo; press('Tick wali'); yield from until(lambda: seen('2 galtiyan theek')); check('sirf tick wali theek hui', texts()[:2] == ['He goes to school every day.', 'Please recieve the zorblat quibblix, my friend.'], texts()); uniform(d, 'theek karne ke baad'); check('ek Ctrl+Z me wapas (Word 2007 me har galti ke liye ek)', once(d, n) and seen('har galti ke liye ek baar') == (V == 12), (n, d.undo, d.empty, news()))
    yield from until(lambda: wrong() == ['recieve']); check('baaki list me, bina tick', [x[:2] for x in rows()] == [[False, 'recieve']], rows())
    row(0, 10); yield 0.4; press('Tick wali'); yield from until(lambda: seen('Koi galti nahi mili.')); check('sab theek', texts()[1] == 'Please receive the zorblat quibblix, my friend.' and seen('Koi galti nahi mili.'), texts())
    # behind a link, whose hidden part Word may or may not count; and text in Kruti Dev, which is no English
    hidden = sum(c[2] for c in link('', '').chars)
    for app.codes in (False, True):
        u.click(d.main.end - 1); yield from u.paste([link('See ', ' and recieve it. He go home.'), P('recieve esjk uke jkgqy gS vkSj the and of to is', f=dict(Name='Kruti Dev 010')), P()])
        yield from until(lambda: len(wrong()) == 2, 25); check('link ke baad ki galtiyan, Kruti Dev nahi', wrong() == ['recieve', 'He go'], (rows(), news(), [c[0] for c in controls() if 'galti' in c[0] or 'aanch' in c[0]]))
        press('Tick wali'); yield from until(lambda: 'See this page and receive it. He goes home.' in texts()); q = next(p for p in d.main.paras if p.text.startswith('See'))
        check('link ke baad theek hua', q.text == 'See this page and receive it. He goes home.' and sum(c[2] for c in q.chars) == hidden, (q.text, sum(c[2] for c in q.chars), news()))
        q.chars = P('Done.').chars; u.click(d.main.end - 1); yield 1
    app.codes = False
run(story(), 85); finish()
