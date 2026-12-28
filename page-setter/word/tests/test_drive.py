"""The files of Google Drive on this computer: they fill tables in Word and Excel by themselves, go along with a question to the AI, and answer without one.
With "alone" as data: without the parts that need a browser, and with a drive of its own (G:), as Google's app makes it. Only for a real Windows: Wine shows no folder as a drive."""
import shutil
from user import *
from fakeexcel import Book, Sheet, xl
app.windows(); xl.windows()
alone = os.environ.get('PS_DATA') == 'alone'; place = r'C:\Google\My Drive' if alone else os.path.expandvars(r'%USERPROFILE%\My Drive')
letter = ctypes.windll.kernel32.DefineDosDeviceW                                # as "subst" does it
def away(): shutil.rmtree(place, True); alone and letter(2, 'G:', None)
def there():
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'drive'); os.makedirs(os.path.join(place, 'Office'))
    for f in os.listdir(here): open(os.path.join(place, 'Office', f), 'wb').write(open(os.path.join(here, f), 'rb').read())      # Wine has no CopyFile2
    if alone: letter(0, 'G:', os.path.dirname(place))
away()
def table(rows): t = Table_(len(rows[0])); return [x for r, row in enumerate(rows) for x in [P(c, cell=(t, r, i), mark='\a') for i, c in enumerate(row)] + [P(cell=(t, r, -1), mark='\a')]]
def grid(d):
    out = {}
    for p in d.main.paras:
        if p.cell and p.cell[2] >= 0: out.setdefault((id(p.cell[0]), p.cell[1]), []).append(p.text)
    return list(out.values())
def cell(d, text): return d.main.start(next(i for i, p in enumerate(d.main.paras) if p.cell and p.text == text))
answers({'20239999': [copy(md([['HRMS ID', 'Name', 'PF No.', 'DOB'], ['20239999', 'Naya Karmchari', '0099999', '02/02/2000']]))], 'Ram Kumar': [copy('Ram Kumar ka PF number 0012345 hai.')], 'Basic': [copy('Basic ka matlab mool vetan hai.')], 'Diwali': [copy('Diwali deepon ka tyohar hai.')]})

def story():
    # no Google Drive yet
    yield from ready(4); yield from window(); yield from until(lambda: seen('Google Drive is computer par nahi mila')); check('Drive nahi hai: bataya, aur kahan se lagayein', seen('Google Drive is computer par nahi mila') and seen('Drive lagao') and not seen('Files dekho'), [t for t, h, r, v in controls() if v])
    # it comes; looked for by itself within a moment
    there(); yield from until(lambda: seen('files judi hain, sab padh li'), 25); check('Drive apne aap mila, sab files padhi', seen('8 files judi hain, sab padh li') and seen('Files dekho') and not seen('Drive lagao'), [t for t, h, r, v in controls() if v])

    # a table in Word
    d.main.paras = [P('Staff ki soochi'), *table([['HRMS ID', 'Name', 'PF No.', 'DOB'], ['20230011', '', '', ''], ['20230013', '', '', ''], ['20239999', '', '', '']]), P()]; d.saved = False
    yield from settled(6); app.front(d); yield 0.5; n = d.undo; u.click(cell(d, '20230011')); yield 1; t = time.time(); u.key('ctrl', 'alt', 'g')
    yield from until(lambda: grid(d)[1][1] != '', 12); print('%.1f s' % (time.time() - t)); yield from settled(3); print(news()); g = grid(d)
    check('Word ki table seedhe Drive se bhari', g[1:3] == [['20230011', 'Ram Kumar', '0012345', '01/04/1985'], ['20230013', 'Mohan Lal Singh', '0012347', '20/08/1990']], g); check('koi AI nahi khula', not asked(), asked()); check('bataya: kitne, kahan se, kaun nahi mila', seen("6 khane bhar gaye. Data 'Staff Data.xlsx' se. Yeh nahi mile: 20239999."), news()); uniform(d, 'Drive se bhari table'); check('ek Ctrl+Z me wapas', once(d, n), (n, d.undo))
    if alone: return (yield from rest())
    click(BUTTON); yield from waiting(0); q = asked()[-1]['q']; check('jo Drive me nahi, woh AI se', '| 20239999 |' in q and '20230011' not in q and 'my Google Drive' in q, q); yield from until(lambda: grid(d)[3][3] != ''); check('AI ke jawab se bhari', grid(d)[3] == ['20239999', 'Naya Karmchari', '0099999', '02/02/2000'], grid(d))

    # questions
    u.click(d.main.end - 1); app.front(d); yield 0.4; n = len(asked()); yield from u.line('/ai Ram Kumar ka PF number kya hai'); yield from waiting(n); q = asked()[-1]; print(q); check('sawal ke saath file ka data', q['q'].startswith('Ram Kumar ka PF number kya hai\n\n(Below is what my own files have') and '20230011 | Ram Kumar | 0012345' in q['q'] and 'Staff Data.xlsx' in q['q'], q); check('data link me nahi, clipboard se', q['url'] == 'https://chatgpt.com/', q['url'])
    check('bataya: kaun si file ka data', seen("'Staff Data.xlsx' ka data jayega"), news()); yield from until(lambda: any('0012345 hai' in p['text'] for p in d.dump())); yield from settled(3); check('jawab usi page me, sawal ki jagah', [p['text'] for p in d.dump()][-2:] == ['Ram Kumar ka PF number 0012345 hai.', ''], d.dump()[-3:]); check('bataya: data kahan se', seen("Data 'Staff Data.xlsx' se."), news())
    n = len(asked()); yield from u.line('/ai Diwali par ek line likho'); yield from waiting(n); q = asked()[-1]; check('aam sawal: file ka data nahi jata, link se', 'my own files' not in q['q'] and 'q=Diwali' in q['url'], q); yield from until(lambda: any('deepon' in p['text'] for p in d.dump())); yield from settled(3)

    yield from rest()

    # not to go along any more
    click('Sawal ke saath inka data AI ko do'); yield 0.5; app.front(d); n = len(asked()); u.click(d.main.end - 1); yield from u.line('/ai Ram Kumar ka PF number kya hai'); yield from waiting(n); check('band karne par data nahi jata', 'my own files' not in asked()[-1]['q'], asked()[-1])

def rest():
    # without an AI
    n = len(asked()); app.front(d); u.click(d.main.end - 1); yield 0.4; yield from u.line('/drive Sunita Devi ka mobile number'); yield from until(lambda: any(p['text'] == '9000000012' for p in d.dump())); yield from settled(3); print(news()); show(d)
    check('/drive: jawab page me, AI ke bina', grid(d)[-2:] == [['S.No.', 'HRMS ID', 'Name of Employee', 'Mobile No.'], ['2', '20230012', 'Sunita Devi', '9000000012']] and len(asked()) == n and not any('/drive' in p['text'] for p in d.dump()), grid(d)); uniform(d, '/drive ka jawab')
    u.click(d.main.end - 1); yield from u.line('/drive Qwerty Zxcvb'); yield from until(lambda: seen('kuch nahi mila')); check('/drive: kuch nahi mila, bataya, sawal wahin', seen('Google Drive ki files me iske baare me kuch nahi mila') and any(p['text'] == '/drive Qwerty Zxcvb' for p in d.dump()), news())

    # Excel: numbers and dates as they are in the file
    s = Sheet('Vetan', [['HRMS ID', 'Name', 'Date of Birth', 'Basic Pay', 'P.F. No.'], [20230011, '', '', '', ''], [20230014, '', '', '', '']]); s.looks.update({(3, 4): '0'}); b = Book('Book1', s); xl.open(b); s.click('B2'); yield 0.4; xl.front(b); click(BUTTON); yield from until(lambda: s['B2'] != ''); yield 0.5; print(news()); g = s.rows()
    check('Excel ki table seedhe Drive se bhari', g[1] == [20230011.0, 'Ram Kumar', 31138.0, 45200.0, 12345.0] and g[2] == [20230014.0, 'अनीता कुमारी', 28499.0, 78800.0, 12348.0], g); check('tareekh aur rakam asli, roop file jaisa', [s.looks.get((2, c)) for c in (3, 4, 5)] == ['dd/mm/yyyy', '#,##0.00', '0000000'] and s.looks.get((3, 4)) == '0', s.looks); check('koi AI nahi khula: Excel', len(asked()) == n, asked()[-1:])
    m = Sheet('Mac', [['HRMS ID', 'Date of Birth', 'Basic Pay'], [20230011, '', '']]); e = Book('Mac.xlsx', m, mac=True); xl.open(e); m.click('B2'); yield 0.4; click(BUTTON); yield from until(lambda: m['B2'] != ''); yield 0.4; check('Mac ki file: tareekh waisi hi', m['B2'] == '01/04/1985' and m['C2'] == 45200.0, m.rows())
    c = Sheet('Sawal', [['drive: Kamla Devi ki retirement date', '']]); e = Book('Book2', c); xl.open(e); c.click('A1'); yield 1; User.key(None, 'ctrl', 'alt', 'g'); yield from until(lambda: '30-06-2020' in str(c.rows())); print(c.rows(), news()); check('Excel me drive: ka jawab', '30-06-2020' in str(c.rows()) and len(asked()) == n, (c.rows(), news()))

    # a file that is changed: known at once
    f = os.path.join(place, 'Office', 'Quarters.csv'); open(f, 'a', encoding='utf-8').write('T-15/C,I,Kiran Verma,20239998,\n')
    e = Doc('Document2'); app.show(e); v = User(e); yield from until(lambda: page(e)); yield 0.6; yield from v.paste([*table([['HRMS ID', 'Quarter No'], ['20239998', '']]), P()]); yield from settled(4); app.front(e); yield 0.4; v.click(cell(e, '20239998')); yield 0.3; click(BUTTON); yield from until(lambda: grid(e)[1][1] != ''); check('abhi badli hui file bhi', grid(e)[1] == ['20239998', 'T-15/C'] and len(asked()) == n, (grid(e), news()))

    # the list of files
    click('Files dekho'); w = 'Google Drive ki files - Page Setter'; yield from until(lambda: win32gui.FindWindow(None, w)); yield 1.0; h = win32gui.FindWindow(None, w); print([t for t, x, r, v in controls(h) if v]); check('files ki list khuli', seen('8 files judi hain', h), [t for t, x, r, v in controls(h)])
    win32gui.PostMessage(h, win32con.WM_CLOSE, 0, 0); yield 0.5
    if alone: app.front(e); v.click(e.main.end - 1); yield from v.line('/drive Imran Ali ka PF number'); yield from until(lambda: any('0034517' in p['text'] for p in e.dump())); show(e); check('PDF me se jawab', any('0034517' in p['text'] for p in e.dump()), news())

d = Doc('Document1'); app.show(d); u = User(d)
try: check('poora hua', run(story(), 170))
finally: away()
finish()
