"""The window of Page Setter: its buttons, closed and opened again, margins by hand; and next to an AI ("ask")."""
from user import *
app.windows()
home = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter')
long = 'Yeh ek purani file ka paragraph hai jisme pehle se kuch likha hua hai aur jiski setting alag hai.'
d = Doc('Purani file.docx', r'C:\Users\root\Documents'); d.main.paras = [P('MERI FILE', f=dict(Name='Arial', Size=15.0)), P(), P(long, d=dict(SpaceAfter=0.0), f=dict(Name='Arial', Size=10.0)), P(), P()]; app.show(d); u = User(d)
def texts(): return [p['text'] for p in d.dump()]
def story():
    yield from ready(4)
    yield from window(); app.front(d); yield 0.5
    check('window: Word se juda', seen('Word se juda hai') and seen('Purani file.docx'), [c[0] for c in controls()])
    click('Abhi set karo'); yield from until(lambda: seen('Poora document set ho gaya')); yield 0.2
    uniform(d, 'Abhi set karo'); check('khabar', seen('Poora document set ho gaya'), [c[0] for c in controls()])
    click('Purani copy kholo'); yield from until(lambda: app.opened, 4); check('purani copy khuli', len(app.opened) == 1 and 'Purani file' in app.opened[0] and os.path.exists(app.opened[0]), app.opened)
    # both windows are only hidden when they are closed: by another program, which sends WM_CLOSE alone, and with the X
    for who, close in (('doosra program', lambda h: win32gui.PostMessage(h, win32con.WM_CLOSE, 0, 0)), ('X', lambda h: win32gui.PostMessage(h, win32con.WM_SYSCOMMAND, win32con.SC_CLOSE, 0))):
        click('Galtiyan dekho'); yield from until(found); close(found()); yield from until(lambda: not found()); yield 0.3
        click('Galtiyan dekho'); yield from until(found, 4); check(f'galtiyon ki list band ki ({who}): phir khuli', bool(found()), front())
        if found(): close(found()); yield from until(lambda: not found())
        h = panel(); close(h); yield from until(lambda: not win32gui.IsWindow(h) or not win32gui.IsWindowVisible(h)); yield 1
        yield from window(); check(f'window band ki ({who}): Word se juda raha', panel() == h and seen('Word se juda hai'), (h, panel())); app.front(d); yield 0.5
    # the message next to the clock is in Wine a window above all others, and while it is there, clicks go astray
    for h in tops(): win32gui.GetClassName(h) == 'tooltips_class32' and ctypes.windll.user32.ShowWindowAsync(h, 0)
    # margins by hand: the left one 4 cm
    yield from into('Baayein', 14); keys('4'); yield 0.3; app.front(d); yield from until(lambda: page(d, l=4 * 72 / 2.54), 5)
    yield from until(lambda: seen('Nayi margin'), 4); check('manual margin: baayein 4 cm', page(d, l=4 * 72 / 2.54), d.page); check('khabar margin', seen('Nayi margin'), news())
    s = open(home + r'\settings.txt', encoding='utf-8-sig').read(); check('yaad rahega', 'Left = 4' in s, s)
    click('Neeche page number lagao', 8); yield from until(lambda: ''.join(p.text for p in d.foot.paras) == '', 5); check('page number hata', ''.join(p.text for p in d.foot.paras) == '', d.foot.paras[0].text)
    click('Neeche page number lagao', 8); yield from until(lambda: 'Page 1 of 1' in ''.join(p.text for p in d.foot.paras), 5); check('page number wapas', 'Page 1 of 1' in ''.join(p.text for p in d.foot.paras), d.foot.paras[0].text)

def ask():
    """With questions to an AI: what the window shows then, and the automatic setting switched off."""
    yield from ready(4); yield from window(); app.front(d); yield 0.5; u.click(d.main.end - 1); yield 0.8
    # small window with the steps, above the browser, that does not take the keyboard
    yield from u.line('/gpt kuch aisa jiska jawab koi copy na kare'); yield from until(lambda: front() == 'Chrome_WidgetWin_1', 8); yield 0.5
    check('steps dikhe', seen('Copy dabayein') and not seen('Margin (cm)'), [c[0] for c in controls() if c[3]]); check('browser saamne raha', front() == 'Chrome_WidgetWin_1')
    click('Intezaar band karo'); yield from until(lambda: not d.main.marks, 4); yield 0.4; check('intezaar band', not d.main.marks and seen('Margin (cm)') and not seen('Intezaar band karo'), d.main.marks)
    # automatic setting off: nothing is touched, but a question still works
    click('Likhte aur paste karte hi apne aap set karo', 8); yield 0.5; app.front(d); yield 0.6
    yield from u.paste([P('Auto band hai.', f=dict(Name='Verdana', Size=9.0)), P('Do.', f=dict(Name='Verdana', Size=9.0))]); yield 1.8
    p = [p for p in d.dump() if p['text'] == 'Auto band hai.'][0]; check('auto band: kuch nahi badla', p['font'] == 'Verdana', p)
    yield from u.line('/gpt chhota'); yield from until(lambda: any('Nayi Dilli' in t for t in texts())); yield from settled(); check('auto band: jawab phir bhi aaya', any('Nayi Dilli' in t for t in texts()) and [p for p in d.dump() if p['text'] == 'Auto band hai.'][0]['font'] == 'Verdana', texts())
    yield from u.line('/gpt taalika'); yield from until(lambda: 'Ganga' in texts()); yield from settled(); check('auto band: do table alag, beech me ek khali line', tables(d) == 2 and texts()[-9:] == ['', '', 'Nadi', 'Lambai', '', 'Ganga', '2525 km', '', ''], texts())
run(ask() if os.environ.get('PS_DATA') else story(), 85); finish()
