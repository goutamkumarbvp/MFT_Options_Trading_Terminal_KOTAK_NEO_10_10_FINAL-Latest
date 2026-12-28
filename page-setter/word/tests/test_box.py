"""The small window beside the page: it comes with every file, the user asks there, and the answer comes into that file."""
from user import *
from fakeexcel import Book, Sheet, xl
app.windows(); xl.windows()
answers({'stay': 60, 'rajdhani': [copy('Bharat ki rajdhani **Nayi Dilli** hai.', 6), dict(do='front', wait=0.6), copy('Yeh page ka tukda hai.', 1.5, html='<p>Yeh page ka tukda hai.</p>', source='https://chatgpt.com/c/1'), copy('Doosra jawab yeh hai.')], 'chhota karo': [copy('Chhota kiya hua paragraph.')], 'kul': [copy('Kul 60 hai.')], 'mahine': [copy(md([['Mahina', 'Din'], ['January', '31'], ['February', '28']]))]})
def place(h): return win32gui.GetWindowRect(h)
def beside(h): return not h or place(h)[2] <= place(panel())[0]                 # that window does not stand over ours
def page_of_ai(): return next((h for h in tops() if cls(h) == 'Chrome_WidgetWin_1'), 0)
def story():
    # the taskbar of a test Windows that has just started takes the front
    d = Doc('Document1'); yield from until(lambda: find('Shell_TrayWnd', None), 5); yield 1; app.show(d); u = User(d); yield from until(window_, 25); w = window_(); check('Word file khulte hi aaya', w, (front(), panel(), calls.get('Window.Selection get 0', 0), [win32gui.GetWindowText(h) for h in tops()]))
    a, b = place(w), place(d.hwnd); check('page ke kone me, Word ke andar', b[0] < a[0] and a[2] <= b[2] and b[1] < a[1] and a[3] <= b[3], (a, b)); check('likhna nahi roka: Word hi saamne', front() == 'OpusApp', front())
    check('sab AI, aur Drive', all(any(t.startswith(x) for t, h, r, v in controls(w) if v) for x in ('ChatGPT', 'Claude', 'Gemini', 'Drive', 'Aur AI')), controls(w))
    yield from u.type('Mera lekh'); yield from u.enter(); yield 1
    yield from write('bharat ki rajdhani kya hai'); keys('\r'); yield from until(asked, 12); q = asked()[-1]; check('sawal AI me gaya', 'rajdhani kya hai' in q['q'] and q['url'].startswith('https://chatgpt.com/?q='), q)
    screen = win32api.GetSystemMetrics(0); yield from until(lambda: page_of_ai() and place(page_of_ai())[2] == screen); h = page_of_ai(); r = place(h)
    check('AI chhoti window me, daayein', q['app'] and r[2] == screen and r[2] - r[0] <= max(480, screen * 0.45), (q['app'], r, screen)); check('box hata, madad AI ke bagal me', not window_() and place(panel())[2] <= r[0], (window_(), place(panel()), r))
    yield from until(lambda: 'Bharat ki rajdhani Nayi Dilli hai.' in [p['text'] for p in d.dump()]); yield from settled(); t = [p['text'] for p in d.dump()]
    check('jawab wahin, jahan cursor tha', t[:2] == ['Mera lekh', 'Bharat ki rajdhani Nayi Dilli hai.'], t); uniform(d, 'jawab'); yield from until(window_); check('box wapas, khali', window_() and said('ka jawab Word me aa gaya') and send(field_(), 14, 0, 0) == 0, controls(window_()))
    # in the same chat the user asks on, and presses Copy: that comes too. A part of the page that the user copies does not
    yield from until(lambda: len(d.dump()) > 2 and 'Doosra jawab yeh hai.' in [p['text'] for p in d.dump()], 15); yield from settled(); t = [p['text'] for p in d.dump()]
    check('usi chat ka agla jawab bhi aaya', t[1:3] == ['Bharat ki rajdhani Nayi Dilli hai.', 'Doosra jawab yeh hai.'], t); check('page ka tukda nahi aaya', not any('tukda' in x for x in t), t); uniform(d, 'agla jawab'); check('Enter do baar: sawal ek hi baar gaya', len(asked()) == 1, asked())
    yield from until(window_); click('Wahi chat kholo', of=window_()); yield 0.8; check('wahi chat saamne', win32gui.GetForegroundWindow() == h, front())
    # our own window comes: the box goes beside it, so that its buttons can be used
    bring(d.hwnd); yield from until(window_); bring(panel(), False); win32gui.SetWindowPos(panel(), 0, *place(window_())[:2], 0, 0, 0x15); yield from until(lambda: beside(window_()), 4)
    check('Page Setter ki window ko nahi dhakta', beside(window_()), (window_() and place(window_()), place(panel())))
    bring(d.hwnd); yield from until(lambda: window_() and place(window_())[2:] == a[2:], 4); check('Page Setter Word ke peeche khula: box apni jagah', window_() and place(window_())[2:] == a[2:], (window_() and place(window_()), a))
    win32gui.PostMessage(window_(), win32con.WM_CLOSE, 0, 0); yield from until(dot); r = place(dot()); bring(panel(), False); win32gui.SetWindowPos(panel(), 0, r[0] - 30, r[1] - 30, 0, 0, 0x15); yield from until(lambda: beside(dot()), 4)
    check('gol button bhi use nahi dhakta', beside(dot()), (dot() and place(dot()), place(panel()))); win32gui.PostMessage(panel(), win32con.WM_CLOSE, 0, 0); yield 1; bring(d.hwnd); yield 0.4; u.key('ctrl', 'alt', 'g'); yield from until(window_)
    # what is selected goes along
    bring(d.hwnd); yield 0.6; i = next(i for i, p in enumerate(d.dump()) if p['text'] == 'Mera lekh'); u.click(d.main.start(i), d.main.start(i) + 9); yield 0.6
    yield from write('ise chhota karo'); yield from until(lambda: len(asked()) > 1, 12); check('chuna hua text saath gaya', asked()[-1]['q'].startswith('ise chhota karo\n\nMera lekh'), asked()[-1]); check('pichhli AI window band', not win32gui.IsWindow(h))
    yield from until(lambda: 'Chhota kiya hua paragraph.' in [p['text'] for p in d.dump()]); yield from settled(); t = [p['text'] for p in d.dump()]; check('uske theek neeche', t[:2] == ['Mera lekh', 'Chhota kiya hua paragraph.'], t)
    # closed by the user: gone for this file, there again with the next one, and when it is asked for
    yield from until(window_); win32gui.PostMessage(window_(), win32con.WM_CLOSE, 0, 0); yield 1.2; check('band kiya: is file par nahi aata', not window_()); u.click(d.main.end - 1); yield 0.8; u.key('ctrl', 'alt', 'g'); yield from until(window_); yield 0.5
    check('Ctrl+Alt+G khali line par: box khula, likhne ko taiyar', window_() and win32gui.GetForegroundWindow() == window_(), (front(), d.dump()[-1])); win32gui.PostMessage(window_(), win32con.WM_CLOSE, 0, 0); yield 1
    e = Doc('Document2'); app.show(e); yield from until(window_); check('nayi file: phir aaya', window_(), (front(), win32gui.GetForegroundWindow() == e.hwnd, [(win32gui.GetWindowText(h), place(h)) for h in tops()]))
    # Excel
    yield from until(lambda: said('Naya page set hai')); s = Sheet('Hisaab', [['Naam', 'Rakam'], ['A', 10], ['B', 20], ['C', 30]]); k = Book(r'C:\Data\Hisaab.xlsx', s); xl.open(k); s.click('D2'); yield 1.5; check('Excel file khulte hi aaya, Word ki purani baat ke bina', said('Jawab isi file me aayega') and front() == 'XLMAIN', (front(), say()))
    s.chosen = [(2, 2, 4, 2)]; s.active = (2, 2); n = len(asked()); yield from write('kul kitna'); yield from until(lambda: len(asked()) > n, 12); check('chune hue khane saath gaye', asked()[-1]['q'].startswith('kul kitna\n\n10\n20\n30'), asked()[-1]['q'][:80])
    yield from until(lambda: 'Kul 60 hai.' in str(s.rows())); check('jawab bagal me', s['C2'] == 'Kul 60 hai.', s.rows())
    yield from until(window_); s.click('F2'); n = len(asked()); yield 0.6; yield from write('saal ke mahine'); yield from until(lambda: s['G4'] != '', 15); check('khali khana: jawab usi me', s['F2'] == 'Mahina' and s['G4'] == 28.0, s.rows())
    # not wanted at all
    yield from until(window_); click('Har file ke saath khulo', dx=8, of=window_()); yield 0.6; win32gui.PostMessage(window_(), win32con.WM_CLOSE, 0, 0); f = Doc('Document3'); app.show(f); yield 2; check('tick hataya: nayi file par nahi aata', not window_(), front())
run(story(), 100); finish()
