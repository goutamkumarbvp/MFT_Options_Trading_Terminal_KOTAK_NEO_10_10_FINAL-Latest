"""What a person does in Word, for the tests."""
import glob, os, random, site, sys, time, winreg
site.addsitedir(r'C:\ps\env\Lib\site-packages')
sys.stdout = sys.stderr = open(os.path.join(os.environ['PS_OUT'], 'out-' + os.environ['PS_TEST'] + '.txt'), 'w', encoding='utf-8', buffering=1)
from fakeword import *
import fakeai, win32clipboard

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
            s.put(c); tap(); yield random.uniform(0.6, 1.4) / cps
    def enter(s):
        st = s.m; i, k = st.at(s.sel.s); p = st.paras[i]; style = p.style
        s.put('\r')
        nxt = s.d.styles[style].get('next', style)
        if k == len(p.chars) and nxt != style: q = st.paras[i + 1]; q.style = nxt; q.d = {}; q.mark[1].clear()
        tap(0x0D); yield 0.05
    def line(s, text, cps=18):
        yield from s.type(text, cps); yield from s.enter()
    def paste(s, ps):
        sel = s.sel
        if sel.e > sel.s: s.m.delete(sel.s, sel.e); sel.e = sel.s
        at = sel.s; n = sum(map(len, ps)); s.m.insert_paras(at, ps, False); sel.s = sel.e = at + n; s.d.saved = False
        yield 0.05
    def click(s, pos, end=None): s.sel.s = pos; s.sel.e = end or pos
    def key(s, *names):
        for n in names: stroke(n); time.sleep(0.03)                              # no hand is faster
        for n in reversed(names): stroke(n, True)
    def slowly(s, first, then):
        """Holds the first key down for some time, then presses the other one and lets go of both at once."""
        stroke(first); yield 0.4; stroke(then); stroke(then, True); stroke(first, True)

def tap(key=0x7C):
    """The key itself, F13 for a letter: the windows of this Word do nothing with it, but Page Setter sees that the user is there. Not while another window is in front."""
    if front() == 'OpusApp': win32api.keybd_event(key, 0, 0, 0); win32api.keybd_event(key, 0, 2, 0)

def stroke(name, up=False): win32api.keybd_event({'ctrl': 0x11, 'alt': 0x12, 'g': 0x47, 'z': 0x5A, 'v': 0x56}[name], 0, 2 if up else 0, 0)

def show(doc):
    for p in doc.dump(): print(' ', {k: v for k, v in p.items() if not (k in ('cell', 'list', 'left', 'before', 'back') and not v or k == 'back' and v == AUTO)})

good = []; bad = []
def shot(name=None):
    """The screen as it is now: to be looked at, or for whoever looks why a check has failed."""
    try:
        from PIL import ImageGrab
        ImageGrab.grab().save(os.path.join(OUT, 'seen-%s-%s.png' % (os.environ['PS_TEST'], name) if name else 'fail-%s-%d.png' % (os.environ['PS_TEST'], len(bad))))
    except (ImportError, OSError): pass
def check(what, ok, more=''):
    if not ok: shot()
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
    check(what + ': sab uniform', not wrong, (wrong[:3], [p['text'][:40] for p in ps][-8:], news()))

def tables(doc): return len({id(p.cell[0]) for p in doc.main.paras if p.cell})

def once(doc, n=0):
    """Whether all that came after step n is one step for Ctrl+Z. Word 2007 cannot put changes together: there each is a step of its own."""
    return doc.undo > n if V == 12 else doc.undo == n + 1 and not doc.empty

def page(doc, t=72.0, b=72.0, l=72.0, r=72.0):
    g = doc.page
    return all(abs(x - y) < 0.1 for x, y in [(g['TopMargin'], t), (g['BottomMargin'], b), (g['LeftMargin'], l), (g['RightMargin'], r)]) and abs(g['PageWidth'] - 595.3) < 0.1 and abs(g['PageHeight'] - 841.9) < 0.1

def finish():
    win32gui.EnumWindows(lambda h, l: cls(h) != 'Chrome_WidgetWin_1' or win32gui.PostMessage(h, win32con.WM_CLOSE, 0, 0) or True, None)        # a page that is still open must not disturb the next test
    print(f'{len(good)} ok, {len(bad)} FAIL', bad, flush=True)

def asked():
    """The questions that reached the browser, or the AI on this computer."""
    return [dict(q=x['q'], url='', files=[]) for x in fakeai.got] if LOCAL else [json.load(open(f)) for f in sorted(glob.glob(os.path.join(OUT, 'browser-%s-[0-9]*.json' % os.environ['PS_TEST'])))]

def ready(n=12):
    """Waits until Page Setter has looked at the document a few times."""
    t = time.time()
    while calls.get('Window.Selection get 0', 0) < n and time.time() - t < 25: yield 0.1

def settled(looks=2):
    """Waits until Page Setter has begun, has finished what it is doing and looked again: an answer comes in first, the page is set after that. After a key it looks many times a second."""
    n = calls.get('Window.Selection get 0', 0) + looks; t = time.time(); yield 0.9
    while (calls.get('Window.Selection get 0', 0) < n or time.time() - wrote[0] < 0.5) and time.time() - t < 9: yield 0.05

def cls(h):
    """The class of a window, "" when it has just gone."""
    try: return win32gui.GetClassName(h)
    except win32gui.error: return ''
def front():
    """The class of the window in front, "" at the moment when one closes and the next comes."""
    return cls(win32gui.GetForegroundWindow())

def until(cond, most=9):
    """Waits for something, as long as a slow computer needs."""
    t = time.time()
    while not cond() and time.time() - t < most: yield 0.1

# ---------- Page Setter's window ----------
NONE = dict.fromkeys(('stdin', 'stdout', 'stderr'), subprocess.DEVNULL)
EXE = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter\PageSetter.exe')
def launch(*how): return subprocess.Popen([EXE, *how], **NONE)
def gone():
    """Closes the program, as RUN-ALL.bat does before it puts a newer one there. Word goes on meanwhile: nothing here may stand still."""
    t = time.time(); p = launch('quit'); yield from until(lambda: p.poll() is not None, 20); return time.time() - t
def window(joined='Word se juda hai'):
    """Opens it, as a double-click on its icon does."""
    launch(); yield from until(lambda: seen(joined)); yield 0.5
def find(kind, title):
    """A window, 0 when there is none; one that is to be seen before one that is not. Not with FindWindow: on some Windows that also gives one of the bar
    at the lower edge that has the name of the program, though no list of windows has it."""
    out = []; win32gui.EnumWindows(lambda h, l: out.append(h), None)
    def fits(h):
        try: return kind in (None, win32gui.GetClassName(h)) and title in (None, win32gui.GetWindowText(h))
        except win32gui.error: return False                                     # it has just gone
    return next(iter(sorted(filter(fits, out), key=lambda h: not win32gui.IsWindowVisible(h))), 0)
def desktop():
    """The bar at the lower edge comes last in a Windows that has just begun, and takes the front from Word."""
    yield from until(lambda: win32gui.IsWindowVisible(find('Shell_TrayWnd', None)), 20); yield 1
def panel(): return find(None, 'Page Setter')
def tops():
    """All windows that are to be seen."""
    out = []; win32gui.EnumWindows(lambda h, l: out.append(h) if win32gui.IsWindowVisible(h) else None, None); return out
def browsers(): return [h for h in tops() if cls(h) == 'Chrome_WidgetWin_1' and win32gui.GetWindowText(h)]
def unwelcome():
    """No welcome pages of a browser that was never opened before."""
    for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        for name, value in ((r'Software\Policies\Microsoft\Edge', 'HideFirstRunExperience'), (r'Software\Policies\Google\Chrome', 'PromotionalTabsEnabled')):
            try: winreg.SetValueEx(winreg.CreateKeyEx(root, name), value, 0, winreg.REG_DWORD, int('Edge' in name))
            except OSError as e: print(e)
def controls(of=None, up=False):
    """[text, window, place, whether it is visible] of all that is in a window. Up: it comes before the others first, as with a click on its icon, but is not used yet."""
    if up: bring(of or panel(), False)
    out = []
    def one(h, l):
        try: out.append((win32gui.GetWindowText(h), h, win32gui.GetWindowRect(h), win32gui.IsWindowVisible(h)))
        except win32gui.error: pass                                             # it has just gone
        return True
    win32gui.EnumChildWindows(of or panel(), one, None); return out
def written(h):
    """What stands in a field: a window of another program tells that only when it is asked."""
    n = send(h, 14, 0, 0) + 1; b = win32gui.PyMakeBuffer(2 * n + 2); k = send(h, 13, n, b); return bytes(b[:2 * k]).decode('utf-16-le').replace('\r\n', '\n').replace('\r', '\n')
def talk(of):
    """What stands in the fields with several lines."""
    out = ''
    for t, h, r, v in controls(of):
        try:
            if v and 'RICHEDIT' in cls(h).upper(): out += written(h)
        except win32gui.error: pass                                              # it went away just now
    return out
def seen(text, of=None): return any(v and text in t for t, h, r, v in controls(of))

# the window beside the page
def window_(): h = find(None, 'AI se poochho'); return h if h and win32gui.IsWindowVisible(h) else 0
def dot(): return next((h for h in tops() if win32gui.GetWindowText(h) == 'Page Setter AI'), 0)     # the round button that brings it
def said(text): return bool(window_()) and (seen(text, window_()) or text in talk(window_()))
def there(text): return bool(window_()) and any(v and t == text for t, h, r, v in controls(window_()))
def press_(text):
    for i in range(6):                                                          # it takes no click right after something has moved, and goes and comes again while another window comes to the front
        yield from until(lambda: there(text), 12); yield 0.6
        if there(text): break
    click(text, of=window_())
def say(): return [t for t, h, r, v in controls(window_()) if v] + [talk(window_())]
def field_(): return next((h for t, h, r, v in controls(window_()) if v and cls(h).upper().startswith('WINDOWSFORMS10.EDIT')), 0)
def write(text):
    """Clicks into its field when that has come to rest, writes there and presses Enter."""
    r = None
    while True:
        yield from until(window_); f = field_(); now = f and win32gui.GetWindowRect(f)
        if now and now == r: break
        r = now; yield 0.4
    at(r[0] + 20, r[1] + 12, f); yield 0.4
    for k, up in ((0x11, 0), (0x41, 0), (0x41, 2), (0x11, 2)): win32api.keybd_event(k, 0, up, 0)       # a question that was not taken still stands there
    for c in text: keys(c.upper())
    yield 0.2; keys('\r')
def menu(button, down):
    """Opens the list of a button and takes the entry that many keys below."""
    shown = lambda: next((h for h in tops() if cls(h) == '#32768'), 0)
    there = lambda: window_() and any(t == button and v for t, h, r, v in controls(window_()))
    for i in range(6):                                                              # it goes and comes again while another window comes to the front
        yield from until(there); yield 0.4
        if there(): break
    click(button, of=window_()); yield from until(shown); win32api.mouse_event(0x8001, 0, 0, 0, 0); yield 0.3        # away from the list: it chooses the entry the mouse stands on
    first = 0x24 if hasattr(ctypes.windll.ntdll, 'wine_get_version') else 0x28         # in Wine that stays chosen, and Home goes to the top one; Windows does not know Home there
    for k in [first] + [0x28] * (down - 1): win32api.keybd_event(k, 0, 1, 0); win32api.keybd_event(k, 0, 3, 0); yield 0.05
    yield 0.2; win32api.keybd_event(0x0D, 0, 0, 0); win32api.keybd_event(0x0D, 0, 2, 0); yield from until(lambda: not shown()); yield 0.4
    if shown(): print('open again'); win32api.keybd_event(0x1B, 0, 0, 0); win32api.keybd_event(0x1B, 0, 2, 0); yield 0.2        # Wine gives the Enter to the button too
FIX, SHORT, HINDI, ENGLISH, PAGE = 1, 4, 6, 7, 10                                          # the places in its list of work
def still(x, y):
    """Brings the mouse there. While a window is being opened, Wine can put it back to where it was before."""
    n = 0; t = time.time()
    while n < 6 and time.time() - t < 3:
        if win32api.GetCursorPos() == (x, y): n += 1; aside(lambda: time.sleep(0.05))
        else: win32api.SetCursorPos((x, y)); n = 0
def at(x, y, on=0):
    """A click. On: the window that should get it. Wine has an order of its windows, and so has the X server: when the mouse comes to a place where they differ,
    a window that was behind can come before the one that was just brought to the front. This one must be back before the click. Windows has only one order."""
    on = on and win32gui.GetAncestor(on, 2)
    for i in range(4):
        still(x, y); h = win32gui.GetAncestor(win32gui.WindowFromPoint((x, y)), 2)
        if not on or h == on: break
        print('covered:', (x, y), win32gui.GetWindowText(h), win32gui.GetWindowRect(h), 'is before', win32gui.GetWindowText(on), win32gui.GetWindowRect(on), flush=True)
        aside(lambda: [win32gui.SetWindowPos(on, z, 0, 0, 0, 0, 0x13) for z in (-1, -2)])          # Windows lets no program put another one's window before the one in use, except for a moment above all
    win32api.mouse_event(2, 0, 0, 0, 0); aside(lambda: time.sleep(0.06)); win32api.mouse_event(4, 0, 0, 0, 0)          # a click of no length at all is sometimes lost
def into(label, x):
    """Clicks into the field under its label, and waits until its window has the keyboard."""
    t, h, r, v = next(c for c in controls(up=True) if c[0] == label and c[3]); at(r[0] + x, r[3] + 12, h); yield from until(lambda: win32gui.GetForegroundWindow() == panel(), 3); yield 0.2
def click(text, dx=None, of=None):
    """Clicks on what has this text. A window of Windows itself is there before all that belongs in it."""
    end = time.time() + 5
    while not (it := next((c for c in controls(of, True) if c[0] == text and c[3]), None)):
        if time.time() > end: shot(); raise AssertionError('nothing to click on', text, [c[0] for c in controls(of) if c[3]], [(win32gui.GetWindowText(h), win32gui.GetWindowRect(h)) for h in tops()], 'hangs' if ctypes.windll.user32.IsHungAppWindow(of or panel()) else 'answers', [(h, cls(h), win32gui.IsWindowVisible(h)) for h in (panel(), win32gui.FindWindow(None, 'Page Setter'))])
        aside(lambda: time.sleep(0.1))
    t, h, r, v = it; at(r[0] + (dx or (r[2] - r[0]) // 2), (r[1] + r[3]) // 2, h)
def keys(s):
    for c in s: k = {'.': 0xBE, ',': 0xBC}.get(c, ord(c)); win32api.keybd_event(k, 0, 0, 0); win32api.keybd_event(k, 0, 2, 0)
def news():
    """What the window says: the second text below the state, which begins with a dot."""
    c = [t for t, h, r, v in controls() if v]; return next((c[i + 2] for i, t in enumerate(c[:-2]) if t[:1] == '●'), '')

def opened(title, name):
    """Writes the name of a file into Windows' own dialog, and opens it. A dialog that is still being filled can lose the name again, and stays: then once more."""
    there = lambda: find('#32770', title); field = lambda: next((h for t, h, r, v in controls(there() or -1) if cls(h) == 'Edit'), 0)       # it comes after the window
    yield from until(lambda: field() and any(t == '&Open' and v for t, h, r, v in controls(there() or -1))); assert field(), ('no dialog', title); yield 0.8
    for i in range(4):
        send(field(), win32con.WM_SETTEXT, 0, name); click('&Open', of=there()); yield from until(lambda: not there(), 4)
        if not there(): break
        print('still open, with this name:', written(field()), flush=True)
    yield 0.5

# ---------- the list of mistakes ----------
def found():
    """Its window, 0 while it is closed."""
    h = find(None, 'Grammar aur spelling - Page Setter'); return h if h and win32gui.IsWindowVisible(h) else 0

def rows():
    """[ticked, wrong, right, why] of every row. The texts are in the memory of Page Setter."""
    k = ctypes.WinDLL('kernel32'); k.OpenProcess.restype = k.VirtualAllocEx.restype = ctypes.c_void_p
    lv = next((h for t, h, r, v in controls(found()) if 'SYSLISTVIEW32' in cls(h).upper()), 0)
    if not lv: return []                                                        # the window is just being opened
    import win32process
    p = ctypes.c_void_p(k.OpenProcess(0x38, 0, win32process.GetWindowThreadProcessId(lv)[1])); there = k.VirtualAllocEx(p, None, 4096, 0x1000, 4); out = []
    for i in range(send(lv, 0x1004, 0, 0)):                                      # LVM_GETITEMCOUNT
        row = [send(lv, 0x102C, i, 0xF000) >> 12 == 2]                          # LVM_GETITEMSTATE
        for c in range(3):
            item = (ctypes.c_uint64 * 9)(1 | i << 32, c, 0, there + 1024, 1000)  # LVITEM: mask and row, column, -, text, its size
            k.WriteProcessMemory(p, ctypes.c_void_p(there), item, 72, None); send(lv, 0x1073, i, there)                          # LVM_GETITEMTEXTW
            text = ctypes.create_unicode_buffer(1000); k.ReadProcessMemory(p, ctypes.c_void_p(there + 1024), text, 2000, None); row.append(text.value)
        out.append(row)
    k.VirtualFreeEx(p, ctypes.c_void_p(there), 0, 0x8000); k.CloseHandle(p)
    return out

def wrong(): return [r[1] for r in rows()] if found() else []
def press(text): click(next(t for t, h, r, v in controls(found()) if v and t.startswith(text)), of=found())
def row(i, x=60):
    """Clicks on a row of the list, or with x = 10 on its box."""
    r = win32gui.GetWindowRect(next(h for t, h, r, v in controls(found(), True) if 'SysHeader32' in cls(h))); at(r[0] + x, r[3] + 8 + 16 * i, found())

# ---------- its lists: of the templates (0), and of the AIs (1) ----------
def box(n=1, up=False): return sorted((r[0], h) for t, h, r, v in controls(up=up) if v and 'COMBOBOX' in cls(h).upper())[n][1]
def lines(n=1):
    """What is in a list."""
    b = box(n); out = []
    for i in range(send(b, 0x146, 0, 0)):                                       # CB_GETCOUNT, CB_GETLBTEXT
        t = ctypes.create_unicode_buffer(300); send(b, 0x148, i, t); out.append(t.value)
    return out
def chosen(n=1): return lines(n)[send(box(n), 0x147, 0, 0)]                    # CB_GETCURSEL

def choose(name, n=1):
    """Chooses a line in a list."""
    h = box(n, True); r = win32gui.GetWindowRect(h)
    at(r[2] - 10, (r[1] + r[3]) // 2, h); yield 0.4
    all = lines(n); d = all.index(name) - all.index(chosen(n)); k = 0x28 if d > 0 else 0x26      # from where the list stands now
    for i in range(abs(d)): win32api.keybd_event(k, 0, 1, 0); win32api.keybd_event(k, 0, 3, 0); yield 0.2
    keys('\r'); yield 0.4

def fill(label, text):
    """Pastes a text into the field under its label, in place of what is there."""
    yield from into(label, 20)
    win32clipboard.OpenClipboard(); win32clipboard.EmptyClipboard(); win32clipboard.SetClipboardText(text, win32con.CF_UNICODETEXT); win32clipboard.CloseClipboard()
    for k, up in ((0x24, 0), (0x24, 2), (0x10, 0), (0x23, 0), (0x23, 2), (0x10, 2), (0x2E, 0), (0x2E, 2)) + (((0x11, 0), (0x56, 0), (0x56, 2), (0x11, 2)) if text else ()): win32api.keybd_event(k, 0, up | (1 if k in (0x24, 0x23, 0x2E) else 0), 0)
    yield 0.4

# ---------- a table that gets its data from Google Drive through the AI ----------
BUTTON = 'Table me data bharo'; FILE = 'Drive ki file ka naam (zaroori nahi)'
TITLE = 'AI ke liye file chunein'
def pick(*files): click('File jodo'); yield from opened(TITLE, ' '.join('"%s"' % f for f in files) if len(files) > 1 else files[0])
def md(rows): return '\n'.join('| ' + ' | '.join(r) + ' |' for r in [rows[0], ['---'] * len(rows[0]), *rows[1:]])
def html(rows): return '<table><thead><tr>' + ''.join(f'<th>{c}</th>' for c in rows[0]) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in rows[1:]) + '</tbody></table>'
def copy(text, wait=1.0, **more): return dict(do='copy', text=text, wait=wait, **more)
LOCAL = 'local' in os.environ.get('PS_DATA', '')                                # the answers come from an AI on this computer: for a Windows without the browser that browser.py plays
def answers(says):
    """{what is in the question: what the person does}, for browser.py."""
    if not LOCAL: json.dump(says, open(os.path.join(OUT, 'answers-%s.json' % os.environ['PS_TEST']), 'w', encoding='utf-8')); return
    if not fakeai.SAYS: fakeai.serve(fakeai.Ollama, 11434)
    fakeai.SAYS.update({k: [x['text'] for x in v] for k, v in says.items()})
def ai(joined='Word se juda hai'):
    """Chooses that one."""
    if LOCAL: yield from window(joined); yield from choose('Computer ka AI'); yield 1; win32gui.PostMessage(panel(), win32con.WM_CLOSE, 0, 0); yield 0.6
def waiting(n): return until(lambda: len(asked()) > n, 12)
