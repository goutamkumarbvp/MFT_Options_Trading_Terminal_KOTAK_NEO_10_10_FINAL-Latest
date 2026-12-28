# Documents are closed, and others come in their place: nothing that was known about the old one may be taken for the new one.
from user import *
app.windows()
home = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter')
def odd(text): return P(text, f=dict(Name='Verdana', Size=9.0))
def copies(): return len(glob.glob(home + r'\backup\*.xml'))
def leave(x): app.docs.remove(x); win32gui.DestroyWindow(x.pane)               # Ctrl+W: Word stays open, its window is empty
def opened(x, within=None): app.show(x, within); u = User(x); u.click(x.main.end - 1); return u
def file(): x = Doc('Report.docx', r'C:\Users\root\Documents'); x.main.paras = [p for i in range(6) for p in (odd(f'Purani file ka paragraph {i + 1}, jo alag font me hai.'), P())]; return x
d = Doc('Document1'); u = opened(d)
def story():
    yield from ready(4); yield from window(); app.front(d); yield 0.5
    # Ctrl+W, then Ctrl+N: the new document comes in the window of the old one, after a while or at once
    x = d; v = u
    for i, wait in ((2, 1.5), (3, 0.0)):
        yield from until(lambda: page(x)); yield from v.type('Mera document, jo main band karunga.'); yield 1.2
        leave(x); old = x; yield wait
        if wait: check('khali window: bataya', seen('document nahi'), [c[0] for c in controls() if c[3]][:3])
        x = Doc(f'Document{i}'); v = opened(x, old); yield from until(lambda: page(x)); yield from settled()
        check(f'usi window me naya document ({wait} s baad): page set', page(x) and x.saved and x.undo == 0, (x.page, x.saved, x.undo)); yield from v.line('MERA NAYA LEKH'); yield from v.line('Isme bhi sab kuch apne aap set hona chahiye.', 40); yield 1.3; uniform(x, 'usi window me likhna')
    # an old file is set, closed without saving, and opened again as it was: it is set again. In a window of its own, then in the same one
    for own in (True, False):
        for n in (1, 2):
            f = file(); w = opened(f, None if own or n == 1 else g); yield from until(lambda: seen('Report.docx')); yield 0.8; k = copies(); check(f'file {n}: kholne se kuch nahi badla', f.undo == 0 and copies() == k)
            yield from w.line('Nayi line likhi.'); yield from until(lambda: page(f)); yield from settled(); check(f'file {n}: nayi line likhte hi poori set', page(f) and copies() == k + 1, (f.page, k, copies(), [c[0] for c in controls() if c[3]][:5])); uniform(f, f'file {n}')
            if own: app.docs.remove(f); win32gui.DestroyWindow(f.hwnd); app.front(x)
            else: leave(f); g = f
            yield 1.5
run(story(), 85); finish()
