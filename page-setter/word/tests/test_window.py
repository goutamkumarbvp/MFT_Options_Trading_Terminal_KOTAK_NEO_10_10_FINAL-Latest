from user import *
app.windows()
home = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter')
long = 'Yeh ek purani file ka paragraph hai jisme pehle se kuch likha hua hai aur jiski setting alag hai.'
d = Doc('Purani file.docx', r'C:\Users\root\Documents'); d.main.paras = [P('MERI FILE', f=dict(Name='Arial', Size=15.0)), P(), P(long, d=dict(SpaceAfter=0.0), f=dict(Name='Arial', Size=10.0)), P(), P()]; app.show(d); u = User(d)
def panel(): return win32gui.FindWindow(None, 'Page Setter')
def controls():
    out = []; win32gui.EnumChildWindows(panel(), lambda h, l: out.append((win32gui.GetWindowText(h), h, win32gui.GetWindowRect(h), win32gui.IsWindowVisible(h))) or True, None); return out
def seen(text): return any(v and text in t for t, h, r, v in controls())
def at(x, y):
    win32api.SetCursorPos((x, y)); win32api.mouse_event(2, 0, 0, 0, 0); win32api.mouse_event(4, 0, 0, 0, 0)
def click(text, dx=None):
    t, h, r, v = next(c for c in controls() if c[0] == text and c[3]); at(r[0] + (dx or (r[2] - r[0]) // 2), (r[1] + r[3]) // 2)
def keys(s):
    for c in s: k = 0xBE if c == '.' else 9 if c == '\t' else ord(c); win32api.keybd_event(k, 0, 0, 0); win32api.keybd_event(k, 0, 2, 0)
def news(): return max((t for t, h, r, v in controls() if v), key=len, default='')
def texts(): return [p['text'] for p in d.dump()]
def story():
    yield from ready(4)
    import subprocess; subprocess.Popen([home + r'\PageSetter.exe'], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); yield from until(lambda: seen('Word se juda hai')); yield 0.5; app.front(d); yield 0.5
    check('window: Word se juda', seen('Word se juda hai') and seen('Purani file.docx'), [c[0] for c in controls()])
    click('Abhi set karo'); yield from until(lambda: seen('Poora document set ho gaya')); yield 0.2
    uniform(d, 'Abhi set karo'); check('khabar', seen('Poora document set ho gaya'), [c[0] for c in controls()])
    click('Purani copy kholo'); yield from until(lambda: app.opened, 4); check('purani copy khuli', len(app.opened) == 1 and 'Purani file' in app.opened[0] and os.path.exists(app.opened[0]), app.opened)
    # margins by hand: the left one 4 cm
    r = next(c for c in controls() if c[0] == 'Baayein')[2]; at(r[0] + 14, r[3] + 12); yield 0.3
    keys('4'); yield 0.3; app.front(d); yield from until(lambda: page(d, l=4 * 72 / 2.54), 5)
    yield from until(lambda: seen('Nayi margin'), 4); check('manual margin: baayein 4 cm', page(d, l=4 * 72 / 2.54), d.page); check('khabar margin', seen('Nayi margin'), news())
    s = open(home + r'\settings.txt', encoding='utf-8-sig').read(); check('yaad rahega', 'Left = 4' in s, s)
    click('Neeche page number lagao', 8); yield from until(lambda: ''.join(p.text for p in d.foot.paras) == '', 5); check('page number hata', ''.join(p.text for p in d.foot.paras) == '', d.foot.paras[0].text)
    click('Neeche page number lagao', 8); yield from until(lambda: 'Page 1' in ''.join(p.text for p in d.foot.paras), 5); check('page number wapas', 'Page 1 of 1' in ''.join(p.text for p in d.foot.paras), d.foot.paras[0].text)
    # a question: small window with the steps, above the browser, that does not take the keyboard
    app.front(d); u.click(d.main.end - 1); yield 0.8
    yield from u.line('/gpt kuch aisa jiska jawab koi copy na kare'); yield from until(lambda: win32gui.GetClassName(win32gui.GetForegroundWindow()) == 'Chrome_WidgetWin_1', 8); yield 0.5
    check('steps dikhe', seen('Copy dabayein') and not seen('Margin (cm)'), [c[0] for c in controls() if c[3]]); check('browser saamne raha', win32gui.GetClassName(win32gui.GetForegroundWindow()) == 'Chrome_WidgetWin_1')
    click('Intezaar band karo'); yield from until(lambda: not d.main.marks, 4); yield 0.4; check('intezaar band', not d.main.marks and seen('Margin (cm)') and not seen('Intezaar band karo'), d.main.marks)
    # automatic setting off: nothing is touched, but a question still works
    click('Likhte aur paste karte hi apne aap set karo', 8); yield 0.5; app.front(d); yield 0.6
    yield from u.paste([P('Auto band hai.', f=dict(Name='Verdana', Size=9.0)), P('Do.', f=dict(Name='Verdana', Size=9.0))]); yield 1.8
    p = [p for p in d.dump() if p['text'] == 'Auto band hai.'][0]; check('auto band: kuch nahi badla', p['font'] == 'Verdana', p)
    yield from u.line('/gpt chhota'); yield from until(lambda: any('Nayi Dilli' in t for t in texts())); yield 0.6; check('auto band: jawab phir bhi aaya', any('Nayi Dilli' in t for t in texts()) and [p for p in d.dump() if p['text'] == 'Auto band hai.'][0]['font'] == 'Verdana', texts())
run(story(), 85); finish()
