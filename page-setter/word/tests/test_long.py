# A long day in a minute: writing, pasting, undoing, going to and fro between documents and the window. What Windows gives the program must not grow from round to round.
from user import *
import win32process
app.windows(); random.seed(3)
WEB = dict(Name='Verdana', Size=9.0)
d = Doc('Document1'); e = Doc('Document2'); app.show(e); app.show(d)
def used():
    """[handles, drawing objects, windows and menus, MB] that belong to Page Setter."""
    p = win32api.OpenProcess(0x410, 0, win32process.GetWindowThreadProcessId(panel())[1]); g = lambda what: ctypes.windll.user32.GetGuiResources(int(p), what); n = ctypes.c_ulong(); ctypes.windll.kernel32.GetProcessHandleCount(int(p), ctypes.byref(n))
    return [n.value, g(0), g(1), round(win32process.GetProcessMemoryInfo(p)['PagefileUsage'] / 2 ** 20)]
def round_(k):
    for doc in (d, e):
        app.front(doc); u = User(doc); u.click(doc.main.end - 1); yield 0.3
        yield from u.type(f'He have two book in round {k}.', 40); yield from u.enter()
        yield from u.paste([P(f'Paste {k}, line {j}: yeh paragraph kisi website se aaya hai.', f=WEB) for j in range(12)]); yield 0.5
    click('Abhi set karo'); yield 0.6; click('Galtiyan dekho'); yield from until(found, 4); win32gui.PostMessage(found(), win32con.WM_CLOSE, 0, 0); yield from until(lambda: not found())
def story():
    yield from ready(4); yield from window(); t = time.time(); all_ = []
    for k in range(14):
        yield from round_(k); all_.append(used())
        if time.time() - t > 62: break
    a, b = all_[len(all_) // 3], all_[-1]; n = len(all_) - 1 - len(all_) // 3; print('used:', all_)
    check(f'{len(all_)} baar: ' + ('Windows ki cheezein nahi badhi' if a[0] else 'chalta raha (Wine cheezein nahi ginta)'), n > 2 and all(y - x <= 2 * n for x, y in zip(a[:3], b[:3])), all_); check('memory nahi badhi', b[3] - a[3] < 25 and b[3] < 250, all_)
    for doc in (d, e): app.front(doc); yield 0.5; User(doc).click(doc.main.end - 1); yield from settled(4); uniform(doc, doc.name)
    log = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter\log.txt'); check('koi error nahi', not os.path.exists(log) or not os.path.getsize(log), open(log, encoding='utf-8-sig').read()[:600] if os.path.exists(log) else '')
run(story(), 85); finish()
