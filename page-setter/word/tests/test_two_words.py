# Two Words are running: "winword /w" starts another one, Microsoft 365 may keep one ready, and a computer can have an old one and a new one.
# Each knows only its own documents.
import os, subprocess, sys
other = len(sys.argv) > 1
if other: os.environ['PS_TEST'] += '-other'                                      # this file again, as the second Word: it only shows its document, and writes down how that is
from user import *
app.windows()
there = os.path.join(OUT, 'two_words-other.json')
if other:
    b = Doc('Doosre Word ki file.docx', r'C:\Users\root\Documents'); b.main.paras = [P('Yeh doosre Word me khuli hai.', f=dict(Name='Verdana', Size=9.0)), P()]; app.show(b)
    def tell():
        while win32gui.IsWindow(int(sys.argv[1])): json.dump([[p['text'] for p in b.dump()], b.undo], open(there + '.new', 'w')); os.replace(there + '.new', there); yield 0.2
    run(tell(), 60); sys.exit()
home = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter')
d = Doc('Document1'); app.show(d); u = User(d)
def texts(): return [p['text'] for p in d.dump()]
def b(): return win32gui.FindWindow('OpusApp', 'Doosre Word ki file.docx' + (' - Microsoft Word' if V > 12 else ' - Word'))
def story():
    yield from ready(4); yield from window(); app.front(d); yield 0.5
    yield from u.line('Pehle Word me likha hua paragraph.', 40); yield 1.2
    subprocess.Popen([sys.executable, os.path.abspath(__file__), str(d.hwnd)], env=dict(os.environ, PS_WORD='12.0' if V > 12 else '16.0')); yield from until(lambda: seen('Doosre Word ki file.docx')); check('doosre Word se bhi juda', seen('Doosre Word ki file.docx') and seen('Word se juda hai'), [c[0] for c in controls()])
    # asked in the first, then the user looks into the second: the answer goes to the first, which comes to the front
    app.front(d); yield from until(lambda: seen('Document1')); yield from u.line('/gpt chhota sawal'); yield from until(lambda: front() == 'Chrome_WidgetWin_1', 8); win32gui.SetForegroundWindow(b())
    yield from until(lambda: any('Nayi Dilli' in t for t in texts())); yield from settled(); check('jawab sawal wale Word me aaya', texts()[:2] == ['Pehle Word me likha hua paragraph.', 'Bharat ki rajdhani Nayi Dilli hai.'], texts()); uniform(d, 'jawab')
    check('wahi Word saamne aaya', win32gui.GetForegroundWindow() == d.hwnd, win32gui.GetWindowText(win32gui.GetForegroundWindow())); check('doosre Word me kuch nahi badla', json.load(open(there)) == [['Yeh doosre Word me khuli hai.', ''], 0], open(there).read())
    # back from the other Word, the first document is still known: only the new line is set, not all of it again
    n = d.undo; win32gui.SetForegroundWindow(b()); yield from until(lambda: seen('Doosre Word ki file.docx')); yield 0.6; app.front(d); yield from until(lambda: seen('Document1')); yield 0.6
    yield from u.line('Wapas aakar likha.', 40); yield 1.3; uniform(d, 'wapas aakar likhna'); check('pehla document yaad raha', not glob.glob(home + r'\backup\*.xml') and d.undo == n and not seen('Poora document set'), (d.undo, n, news()))
run(story(), 60); finish()
