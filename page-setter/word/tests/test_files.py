"""PDF, photos and other files that go to the AI with a question, from Word and from Excel."""
from user import *
from fakeexcel import Book, Sheet, xl
app.windows(); xl.windows()
says = {'sirf baat': [copy('Baat ka jawab.', 3), dict(do='front', wait=0.6), copy('Ek aur baat.', 1.2)], 'kul kitna': [copy('Kul **1,250** rupaye.', 1.2)], 'aakhri tareekh': [copy('Aakhri tareekh 15 January hai.', 1.2)], 'photo me kya': [copy('Ek pul hai.', 1.2)], 'kiska bill': [copy('Ram Kumar ka.', 1.2)], 'bina file': [copy('Bina file ka jawab.', 1.2)],
        '20230011': [copy(md([['HRMS ID', 'Name', 'PF No.'], ['20230011', 'Ram Kumar', '0012345']]), 1.2)], 'haath se': [copy('Haath se mila.', 1.2)], 'nayi chat': [copy('Nayi chat ka jawab.', 1.2)]}
home = os.path.expandvars(r'%USERPROFILE%\Documents\AI ke liye'); os.makedirs(home + r'\Folder', exist_ok=True)
bill, photo, staff = [os.path.join(home, x) for x in ('Bijli bill.pdf', 'पुल की फोटो.jpg', 'Staff Data.xlsx')]
for f in (bill, photo, staff): open(f, 'wb').write(b'x')
def texts(d): return [p['text'] for p in d.dump()]
def drop(*files):
    """Drags files from another program over our window and lets them go."""
    r = next(c for c in controls() if c[0].startswith('Word ya Excel ki table'))[2]
    subprocess.Popen([sys.executable, os.path.join(HERE, 'drag.py'), str(r[0] + 60), str(r[1] + 10), *files], **NONE)

def story():
    d = Doc('Document1'); app.show(d); u = User(d); yield from ready(4); yield from window(); answers(says)
    check('pehle: file nahi, Hatao nahi', seen('Yahan mouse se kheench kar') and not any(v and t == 'Hatao' for t, h, r, v in controls()), [t for t, h, r, v in controls() if v])
    yield from pick(bill, photo); check('do file judi', seen('Bijli bill.pdf, पुल की फोटो.jpg') and seen('Har sawal ke saath jayegi') and seen('File jud gayi') and seen('Hatao'), [t for t, h, r, v in controls() if v])

    # Word: the files first, then the question
    app.front(d); yield 0.4; yield from u.line('/gpt is bill me kul kitna hai?'); yield from waiting(0); a = asked()[-1] if asked() else {}; print(a)
    check('AI khula, sawal link me nahi', a['url'] == 'https://chatgpt.com/', a['url']); check('dono file pahunchi', a['files'] == [bill, photo], a['files']); check('phir sawal, file ke naam ke saath', a['q'].startswith('is bill me kul kitna hai?\n') and 'Use the attached files: "Bijli bill.pdf", "पुल की फोटो.jpg".' in a['q'], a['q'])
    yield from until(lambda: any('1,250' in t for t in texts(d))); yield from settled(3); check('jawab Word me', any(t == 'Kul 1,250 rupaye.' for t in texts(d)) and not any('/gpt' in t for t in texts(d)), texts(d)); uniform(d, 'file wala jawab')

    # Excel, with another AI that stays open: the next question goes to the same chat, without the files
    answers({**says, 'stay': 25}); s = Sheet('Bill', [['']]); b = Book(r'C:\Data\Bill.xlsx', s); xl.open(b); yield 0.4; n = len(asked()); s['A1'] = 'claude: photo me kya hai?'; s.click('A2'); keys('\r')
    yield from until(lambda: seen('Claude me Ctrl+V dabayein: file jud jayegi') and seen('Sawal copy karo'), 6); check('pehla kadam bataya, file ka naam aur button', seen('Phir se Ctrl+V dabayein: ab sawal aayega') and seen('mouse se pakad kar') and seen('Sawal copy karo'), news())
    yield from until(lambda: seen('Ab Ctrl+V dabayein: sawal aayega') and seen('File dobara copy karo'), 6); check('file ke baad: ab sawal', seen('File jud gayi? Ab Ctrl+V dabayein') and seen('File dobara copy karo'), news()); yield from waiting(n); a = asked()[-1]
    check('Excel ka sawal: Claude, dono file', a['url'] == 'https://claude.ai/new' and a['files'] == [bill, photo] and 'It goes into an Excel sheet' in a['q'], a); yield from until(lambda: s['A1'] == 'photo me kya hai?'); check('jawab Excel me', s['B1'] == 'Ek pul hai.' and s['A1'] == 'photo me kya hai?', s.rows()); yield 1
    n = len(asked()); xl.front(b); s['A3'] = 'claude: yeh kiska bill hai?'; s.click('A4'); keys('\r'); yield from until(lambda: seen('usi chat me Ctrl+V'), 6); check('agla sawal usi chat me: bataya', seen('File wahan pehle se hai'), news()); yield from waiting(n); a = asked()[-1]
    check('usi window me, file dobara nahi', a['url'] == '' and a['files'] == [] and a['q'].startswith('yeh kiska bill hai?\n'), a); yield from until(lambda: s['B3'] != ''); check('us sawal ka jawab bhi', s['B3'] == 'Ram Kumar ka.', s.rows())

    # that chat was closed meanwhile; a table that gets its data from a file, in Word
    answers(says); yield from until(lambda: not find(None, 'claude.ai - Google Chrome'), 30); app.front(d); yield from until(lambda: seen('Word se juda hai')); n = len(asked())
    if seen('Hatao'): click('Hatao')
    yield 0.4; check('Hatao: file gayi', seen('File hata di') and seen('Yahan mouse se kheench kar'), news()); drop(staff, home + r'\Folder'); yield from until(lambda: seen('Staff Data.xlsx')); check('window par chhodi file judi, folder nahi', seen('Staff Data.xlsx\nHar sawal') and seen('File jud gayi'), [t for t, h, r, v in controls() if v])
    e = Doc('Document2'); app.show(e); v = User(e); yield from until(lambda: page(e)); yield 0.6; t = Table_(3); e.main.paras = [P(x, cell=(t, r, i), mark='\a') if i < 3 else P(cell=(t, r, -1), mark='\a') for r, row in enumerate((['HRMS ID', 'Name', 'PF No.', ''], ['20230011', '', '', ''])) for i, x in enumerate(row)] + [P()]; yield from settled(5)
    v.click(1); click(BUTTON); yield from waiting(n); a = asked()[-1]; check('table: data judi hui file se', a['files'] == [staff] and 'data from the attached file: "Staff Data.xlsx".' in a['q'] and 'Google Drive' not in a['q'], a['q']); yield from until(lambda: '0012345' in texts(e)); yield from settled(3); check('table bhar gayi', 'Ram Kumar' in texts(e) and '0012345' in texts(e), texts(e)); n = len(asked())

    # the AI does not take Ctrl+V: dragged from the small window; then the button
    answers({**says, 'by hand': True, 'stay': 25}); app.front(e); yield 0.5; v.click(e.main.end - 1); yield from v.line('/gemini haath se file di'); yield from until(lambda: find(None, 'gemini.google.com - Google Chrome') and seen('mouse se pakad kar')); yield 0.8
    g = win32gui.GetWindowRect(find(None, 'gemini.google.com - Google Chrome')); tx, ty = (g[0] + g[2]) // 2, (g[1] + g[3]) // 2
    for go in range(3):                                                         # a person tries again when the file did not come along
        r = next(c for c in controls() if 'mouse se pakad kar' in c[0])[2]; x, y = r[0] + 40, r[1] + 14; still(x, y); win32api.mouse_event(2, 0, 0, 0, 0)
        for i in range(1, 21): yield 0.05; win32api.SetCursorPos((x + (tx - x) * i // 20, y + (ty - y) * i // 20))
        for i in range(12): yield 0.1; win32api.SetCursorPos((tx + i % 2, ty))   # over the page for a moment, as with a hand: a slow computer begins late
        win32api.mouse_event(4, 0, 0, 0, 0); yield from until(lambda: len(asked()) > n, 6)
        if len(asked()) > n: break
        print('kheenchna dobara', go + 1)
    a = asked()[-1]; check('kheench kar di: file mili, sawal apne aap copy hua', a['files'] == [staff] and a['q'].startswith('haath se file di\n'), a); yield from until(lambda: 'Haath se mila.' in texts(e)); check('uska jawab', 'Haath se mila.' in texts(e), texts(e)); yield from settled(4); n = len(asked())
    yield from v.line('/gemini nayi chat me poocho'); yield from waiting(n); check('usi chat me sawal', asked()[-1]['url'] == '' and asked()[-1]['files'] == [], asked()[-1])

    # a file that is not there any more
    yield from until(lambda: 'Nayi chat ka jawab.' in texts(e)); yield from settled(4); yield from until(window_); yield from press_('Gemini'); yield from press_('Baat karo'); yield 0.6; n = len(asked()); yield from write('sirf baat'); yield from waiting(n); yield from until(lambda: said('Baat ka jawab.')); yield 6; app.front(e); yield from until(window_)
    check('usi chat me baat: jawab box me, agla Copy bhi page me nahi', asked()[-1]['url'] == '' and said('Baat ka jawab.') and not any('baat' in x.lower() for x in texts(e)), (texts(e), say()))
    os.remove(staff); n = len(asked()); app.front(e); yield 0.4; v.click(e.main.end - 1); yield from v.line('/gpt bina file'); yield from until(lambda: seen('ab apni jagah par nahi hai') and seen('Yahan mouse se kheench kar')); check('file hat chuki: bataya', seen("File 'Staff Data.xlsx' ab apni jagah par nahi hai") and len(asked()) == n and seen('Yahan mouse se kheench kar'), news())
    v.click(e.main.end - 2); yield 1; User.key(None, 'ctrl', 'alt', 'g'); yield from waiting(n); check('phir bina file ke gaya', 'bina%20file' in asked()[-1]['url'] and asked()[-1]['files'] == [], asked()[-1])

check('poora hua', run(story(), 200)); finish()
