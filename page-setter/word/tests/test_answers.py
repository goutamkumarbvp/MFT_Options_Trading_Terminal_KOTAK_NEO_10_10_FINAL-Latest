from user import *
app.windows()
home = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter')
d = Doc('Document1'); app.show(d); u = User(d)
def texts(x=d): return [p['text'] for p in x.dump()]
def story():
    yield from ready(4)
    # the user goes on typing while the answer comes in: it comes once, in its place, and nothing typed gets lost
    yield from u.line('/gpt yoga par likho')
    yield from u.line('Main likhta raha jab tak jawab aaya, ek poora paragraph likh diya bina ruke hue yahan par.', 22); yield from u.type('aur aage bhi likha', 22)
    yield from until(lambda: 'Yoga ke fayde' in texts()); yield from settled(); t = texts(); show(d)
    check('jawab ek hi baar aaya', t.count('Yoga ke fayde') == 1 and t.count('Ant me yahan dekhein.') == 1, t)
    check('likha hua bacha, jawab ke neeche', t[-2:] == ['Main likhta raha jab tak jawab aaya, ek poora paragraph likh diya bina ruke hue yahan par.', 'aur aage bhi likha'] and not any('/gpt' in x for x in t), t[-3:])
    yield from u.enter(); yield 1.2; uniform(d, 'jawab + likhna')
    # an old document that was never set: an answer comes, and all of it is set, after a copy. Word refuses that once, when the
    # answer has just come in: it does not come a second time, and the page is set at the next quiet moment
    e = Doc('Purana.docx', r'C:\Users\root\Documents'); e.main.paras = [P('Purani file ka paragraph jo alag font me hai aur kaafi lamba bhi hai, isliye ise bhi set hona chahiye.', f=dict(Name='Arial', Size=9.0)), P(), P('Doosra.', f=dict(Name='Arial', Size=9.0)), P()]
    app.show(e); v = User(e); v.click(e.main.end - 1); yield 1.6
    def refuse(ob, name, kind, args):
        if (ob.T, name, kind) == ('ParagraphFormat', 'SpaceAfter', 'set'): app.hooks.remove(refuse); fail('not now')
    app.hooks.append(refuse); yield from v.line('/gpt chhota sawal'); yield from until(lambda: 'Bharat ki rajdhani Nayi Dilli hai.' in texts(e)); yield from until(lambda: '' not in texts(e)[:-1]); yield from settled()
    check('Word ne ek baar mana kiya', not app.hooks); check('purani file: jawab aaya, poori set hui', texts(e)[:3] == ['Purani file ka paragraph jo alag font me hai aur kaafi lamba bhi hai, isliye ise bhi set hona chahiye.', 'Doosra.', 'Bharat ki rajdhani Nayi Dilli hai.'], texts(e)); uniform(e, 'purani file'); check('page set', page(e))
    check('copy bani', len(glob.glob(home + r'\backup\Purana*.xml')) == 1)
    # asked there, then the user goes to the other document: the answer goes to the one with the question
    yield from v.line('/gpt yoga dobara'); yield 0.8; app.front(d); yield from until(lambda: 'Yoga ke fayde' in texts(e)); yield from settled()
    check('jawab sahi document me gaya', texts(e).count('Yoga ke fayde') == 1 and texts().count('Yoga ke fayde') == 1, (texts(e), texts()))
    # the document with the question is closed: the answer is kept in a text file
    app.front(e); yield 0.8; n = len(asked()); yield from v.line('/gpt chhota aur'); yield from until(lambda: len(asked()) > n, 5)
    app.docs.remove(e); win32gui.DestroyWindow(e.hwnd); app.front(d); yield from until(lambda: os.path.exists(home + r'\jawab.txt')); yield 0.5
    f = home + r'\jawab.txt'; check('document band: jawab Notepad ki file me', os.path.exists(f) and 'Nayi Dilli' in open(f, encoding='utf-8-sig').read()); check('doosre document me nahi gaya', 'Bharat ki rajdhani Nayi Dilli hai.' not in texts(), texts())
    # a dialog is open in Word when the answer comes
    app.front(d); yield 0.8; u.click(d.main.end - 1); yield from u.line('/gpt chhota teesra'); yield 0.8; Filter.on = 1; yield 3; Filter.on = 0; yield from until(lambda: 'Bharat ki rajdhani Nayi Dilli hai.' in texts()); yield 1
    check('dialog ke baad jawab aaya, ek baar', texts().count('Bharat ki rajdhani Nayi Dilli hai.') == 1, texts()); uniform(d, 'ant')
run(story(), 85); finish()
