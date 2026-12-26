"""What a person does in Word, for the tests."""
import glob, os, random, site, sys, time
site.addsitedir(r'C:\ps\env\Lib\site-packages')
sys.stdout = sys.stderr = open(os.path.join(os.environ['PS_OUT'], 'out-' + os.environ['PS_TEST'] + '.txt'), 'w', encoding='utf-8', buffering=1)
from fakeword import *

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
    """Every paragraph has the standard: one gap, one line spacing, one font; no empty lines except the last and the one with the cursor."""
    ps = doc.dump(); wrong = []
    pos = 0
    for i, p in enumerate(ps):
        q = doc.main.paras[i]; n = len(q); cur = pos <= doc.sel.s < pos + n; pos += n
        fonts = {doc.look(q, c, 'Name') for c in q.chars + [q.mark] if not c[2]}          # of every letter, and of the paragraph mark: what is typed there next takes it over
        if p['cell']:
            if p['text'] and ((p['after'], p['line'], p['size']) != (0.0, 18.0, 12.0 if doc.main.paras[i].cell[0].cols < 7 else 9.5) or not fonts <= {'Times New Roman', 'Consolas'}): wrong.append((p, fonts))
            continue
        if p['style'].startswith('TOC'): size = 12.0
        size = {'Title': 20.0, 'Heading 1': 16.0, 'Heading 2': 14.0}.get(p['style'], 12.0)
        if not p['text']:
            if i < len(ps) - 1 and not cur: wrong.append(('empty', i))
            continue
        if cur: continue
        gap = 8.0 if i and ps[i - 1]['cell'] else 0.0
        if (p['before'], p['after'], p['line'], p['size']) != (gap, 8.0, 18.0, size): wrong.append(p)
        if not fonts <= {'Times New Roman', 'Consolas'}: wrong.append((p, fonts))
    check(what + ': sab uniform', not wrong, wrong[:3])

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
