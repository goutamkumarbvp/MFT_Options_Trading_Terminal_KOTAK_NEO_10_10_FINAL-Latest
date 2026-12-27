"""What a person does in Word, for the tests."""
import glob, os, random, site, sys, time
site.addsitedir(r'C:\ps\env\Lib\site-packages')
sys.stdout = sys.stderr = open(os.path.join(os.environ['PS_OUT'], 'out-' + os.environ['PS_TEST'] + '.txt'), 'w', encoding='utf-8', buffering=1)
from fakeword import *
import win32clipboard

class User:
    def __init__(s, doc): s.d = doc; s.m = doc.main
    @property
    def sel(s): return s.d.sel
    def put(s, text, f=None):
        sel = s.sel
        if sel.e > sel.s: s.m.delete(sel.s, sel.e)
        at = sel.s; n = len(text)
        s.m.insert(at, text, f)
        sel.s = sel.e = at + n; s.d.saved = False
    def type(s, text, cps=18):
        for c in text:
            s.put(c); yield random.uniform(0.6, 1.4) / cps
    def enter(s):
        st = s.m; i, k = st.at(s.sel.s); p = st.paras[i]; style = p.style
        s.put('\r')
        nxt = s.d.styles[style].get('next', style)
        if k == len(p.chars) and nxt != style: q = st.paras[i + 1]; q.style = nxt; q.d = {}; q.mark[1].clear()
        yield 0.05
    def line(s, text, cps=18):
        yield from s.type(text, cps); yield from s.enter()
    def paste(s, ps):
        sel = s.sel
        if sel.e > sel.s: s.m.delete(sel.s, sel.e); sel.e = sel.s
        at = sel.s; n = sum(map(len, ps)); s.m.insert_paras(at, ps, False); sel.s = sel.e = at + n; s.d.saved = False
        yield 0.05
    def click(s, pos, end=None): s.sel.s = pos; s.sel.e = end or pos
    def key(s, *names):
        import win32api, win32con
        codes = {'ctrl': 0x11, 'alt': 0x12, 'g': 0x47, 'z': 0x5A, 'v': 0x56}
        for n in names: win32api.keybd_event(codes[n], 0, 0, 0)
        for n in reversed(names): win32api.keybd_event(codes[n], 0, win32con.KEYEVENTF_KEYUP, 0)

def show(doc):
    for p in doc.dump(): print(' ', {k: v for k, v in p.items() if not (k in ('cell', 'list', 'left', 'before', 'back') and not v or k == 'back' and v == AUTO)})

good = []; bad = []
def check(what, ok, more=''):
    (good if ok else bad).append(what); print(('ok   ' if ok else 'FAIL ') + what + ('' if ok else '   ' + str(more)), flush=True)

def uniform(doc, what):
    """Every paragraph has the standard: one gap, one line spacing, one font; no empty lines except the last, the one with the cursor and one between two tables.
    The first row of a table stays on the page of the second, unless it is long."""
    ps = doc.dump(); wrong = []
    pos = 0
    for i, p in enumerate(ps):
        q = doc.main.paras[i]; n = len(q); cur = pos <= doc.sel.s < pos + n; pos += n
        fonts = {doc.look(q, c, 'Name') for c in q.chars + [q.mark] if not c[2]}          # of every letter, and of the paragraph mark: what is typed there next takes it over
        if p['cell']:
            if p['text'] and ((p['after'], p['line'], p['size']) != (0.0, 18.0, 12.0 if doc.main.paras[i].cell[0].cols < 7 else 9.5) or not fonts <= {'Times New Roman', 'Consolas'}): wrong.append((p, fonts))
            t, row, col = q.cell
            if col >= 0 and not t.joined and p['keep'] != (-1 if row == 0 and any(x.cell and x.cell[:2] == (t, 1) for x in doc.main.paras) and sum(len(x) for x in doc.main.paras if x.cell and x.cell[:2] == (t, 0)) < 500 else 0): wrong.append(('row', row, p))
            continue
        if p['style'].startswith('TOC'): size = 12.0
        size = {'Title': 20.0, 'Heading 1': 16.0, 'Heading 2': 14.0}.get(p['style'], 12.0)
        if not p['text']:
            if i < len(ps) - 1 and not cur and not (i and ps[i - 1]['cell'] and ps[i + 1]['cell']): wrong.append(('empty', i))
            continue
        if cur: continue
        gap = 8.0 if i and ps[i - 1]['cell'] else 0.0
        if (p['before'], p['after'], p['line'], p['size']) != (gap, 8.0, 18.0, size): wrong.append(p)
        if not fonts <= {'Times New Roman', 'Consolas'}: wrong.append((p, fonts))
    check(what + ': sab uniform', not wrong, wrong[:3])

def tables(doc): return len({id(p.cell[0]) for p in doc.main.paras if p.cell})

def once(doc, n=0):
    """Whether all that came after step n is one step for Ctrl+Z. Word 2007 cannot put changes together: there each is a step of its own."""
    return doc.undo > n if V == 12 else doc.undo == n + 1 and not doc.empty

def page(doc, t=72.0, b=72.0, l=72.0, r=72.0):
    g = doc.page
    return all(abs(x - y) < 0.1 for x, y in [(g['TopMargin'], t), (g['BottomMargin'], b), (g['LeftMargin'], l), (g['RightMargin'], r)]) and abs(g['PageWidth'] - 595.3) < 0.1 and abs(g['PageHeight'] - 841.9) < 0.1

def finish():
    print(f'{len(good)} ok, {len(bad)} FAIL', bad, flush=True)

def asked():
    """The questions that reached the browser."""
    return [json.load(open(f)) for f in sorted(glob.glob(os.path.join(OUT, 'browser-%s-[0-9]*.json' % os.environ['PS_TEST'])))]

def ready(n=12):
    """Waits until Page Setter has looked at the document a few times."""
    t = time.time()
    while calls.get('Window.Selection get 0', 0) < n and time.time() - t < 25: yield 0.1

def settled(looks=2):
    """Waits until Page Setter has finished what it is doing and looked again: an answer comes in first, the page is set after that."""
    n = calls.get('Window.Application get 0', 0) + looks; t = time.time()
    while calls.get('Window.Application get 0', 0) < n and time.time() - t < 9: yield 0.05

def front():
    """The class of the window in front, "" at the moment when one closes and the next comes."""
    try: return win32gui.GetClassName(win32gui.GetForegroundWindow())
    except win32gui.error: return ''

def until(cond, most=9):
    """Waits for something, as long as a slow computer needs."""
    t = time.time()
    while not cond() and time.time() - t < most: yield 0.1

# ---------- Page Setter's window ----------
def window():
    """Opens it, as a double-click on its icon does."""
    import subprocess; subprocess.Popen([os.path.expandvars(r'%LOCALAPPDATA%\PageSetter\PageSetter.exe')], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    yield from until(lambda: seen('Word se juda hai')); yield 0.5
def panel(): return win32gui.FindWindow(None, 'Page Setter')
def controls(of=None):
    out = []; win32gui.EnumChildWindows(of or panel(), lambda h, l: out.append((win32gui.GetWindowText(h), h, win32gui.GetWindowRect(h), win32gui.IsWindowVisible(h))) or True, None); return out
def seen(text, of=None): return any(v and text in t for t, h, r, v in controls(of))
def at(x, y):
    win32api.SetCursorPos((x, y)); win32api.mouse_event(2, 0, 0, 0, 0); win32api.mouse_event(4, 0, 0, 0, 0)
def click(text, dx=None, of=None):
    t, h, r, v = next(c for c in controls(of) if c[0] == text and c[3]); at(r[0] + (dx or (r[2] - r[0]) // 2), (r[1] + r[3]) // 2)
def keys(s):
    for c in s: k = 0xBE if c == '.' else 9 if c == '\t' else ord(c); win32api.keybd_event(k, 0, 0, 0); win32api.keybd_event(k, 0, 2, 0)
def news(): return max((t for t, h, r, v in controls() if v), key=len, default='')

# ---------- the list of mistakes ----------
def found():
    """Its window, 0 while it is closed."""
    h = win32gui.FindWindow(None, 'Grammar aur spelling - Page Setter'); return h if h and win32gui.IsWindowVisible(h) else 0

def rows():
    """[ticked, wrong, right, why] of every row. The texts are in the memory of Page Setter."""
    k = ctypes.WinDLL('kernel32'); k.OpenProcess.restype = k.VirtualAllocEx.restype = ctypes.c_void_p
    lv = next(h for t, h, r, v in controls(found()) if 'SysListView32' in win32gui.GetClassName(h) or 'SYSLISTVIEW32' in win32gui.GetClassName(h).upper())
    import win32process
    p = ctypes.c_void_p(k.OpenProcess(0x38, 0, win32process.GetWindowThreadProcessId(lv)[1])); there = k.VirtualAllocEx(p, None, 4096, 0x1000, 4); out = []
    for i in range(win32gui.SendMessage(lv, 0x1004, 0, 0)):                      # LVM_GETITEMCOUNT
        row = [win32gui.SendMessage(lv, 0x102C, i, 0xF000) >> 12 == 2]          # LVM_GETITEMSTATE
        for c in range(3):
            item = (ctypes.c_uint64 * 9)(1 | i << 32, c, 0, there + 1024, 1000)  # LVITEM: mask and row, column, -, text, its size
            k.WriteProcessMemory(p, ctypes.c_void_p(there), item, 72, None); win32gui.SendMessage(lv, 0x1073, i, there)          # LVM_GETITEMTEXTW
            text = ctypes.create_unicode_buffer(1000); k.ReadProcessMemory(p, ctypes.c_void_p(there + 1024), text, 2000, None); row.append(text.value)
        out.append(row)
    k.VirtualFreeEx(p, ctypes.c_void_p(there), 0, 0x8000); k.CloseHandle(p)
    return out

def wrong(): return [r[1] for r in rows()] if found() else []
def press(text): click(next(t for t, h, r, v in controls(found()) if v and t.startswith(text)), of=found())
def row(i, x=60):
    """Clicks on a row of the list, or with x = 10 on its box."""
    r = win32gui.GetWindowRect(next(h for t, h, r, v in controls(found()) if 'SysHeader32' in win32gui.GetClassName(h))); at(r[0] + x, r[3] + 8 + 16 * i)

names = ['ChatGPT', 'Claude', 'Google Gemini', 'Apna AI app']
def box(): return next(h for t, h, r, v in controls() if v and 'COMBOBOX' in win32gui.GetClassName(h).upper())
def chosen(): return names[win32gui.SendMessage(box(), 0x147, 0, 0)]           # CB_GETCURSEL

def choose(name):
    """Chooses an AI in the list."""
    r = win32gui.GetWindowRect(box())
    at(r[2] - 10, (r[1] + r[3]) // 2); yield 0.4
    n = names.index(name) - names.index(chosen()); k = 0x28 if n > 0 else 0x26  # from where the list stands now
    for i in range(abs(n)): win32api.keybd_event(k, 0, 1, 0); win32api.keybd_event(k, 0, 3, 0); yield 0.2
    keys('\r'); yield 0.4

def fill(label, text):
    """Pastes a text into the field under its label, in place of what is there."""
    r = next(c for c in controls() if c[0] == label and c[3])[2]; at(r[0] + 20, r[3] + 12); yield 0.2
    win32clipboard.OpenClipboard(); win32clipboard.EmptyClipboard(); win32clipboard.SetClipboardText(text, win32con.CF_UNICODETEXT); win32clipboard.CloseClipboard()
    for k, up in ((0x24, 0), (0x24, 2), (0x10, 0), (0x23, 0), (0x23, 2), (0x10, 2), (0x2E, 0), (0x2E, 2)) + (((0x11, 0), (0x56, 0), (0x56, 2), (0x11, 2)) if text else ()): win32api.keybd_event(k, 0, up | (1 if k in (0x24, 0x23, 0x2E) else 0), 0)
    yield 0.4
