"""A table that gets its data from Google Drive through the AI: the top row says what is wanted, an HRMS ID or PF No. in each row says of whom."""
from user import *
app.windows()
docs = os.path.expandvars(r'%USERPROFILE%\Documents'); os.makedirs(docs, exist_ok=True)

def table(rows, **f):
    """Paragraphs of a table, as Word has them: one for each cell, and one more at the end of each row."""
    t = Table_(len(rows[0])); return [x for r, row in enumerate(rows) for x in [P(c, cell=(t, r, i), mark='\a', f=dict(f)) for i, c in enumerate(row)] + [P(cell=(t, r, -1), mark='\a')]]
def grid(d, n=0):
    """The texts of the n-th table, by rows."""
    all = []
    for p in d.main.paras:
        if p.cell and p.cell[0] not in all: all.append(p.cell[0])
    out = {}
    for p in d.main.paras:
        if p.cell and p.cell[0] is all[n] and p.cell[2] >= 0: out.setdefault(p.cell[1], []).append(p.text)
    return list(out.values())
def cell(d, text): return d.main.start(next(i for i, p in enumerate(d.main.paras) if p.cell and p.text == text))
HEAD = ['S.No.', 'HRMS ID', 'Name', 'Designation', 'PF No.', 'Basic Pay']
first = [['HRMS ID', 'Name', 'PF No.', 'Designation', 'Basic Pay (Rs.)'], ['20230011', 'Ram Kumar', '0012345', 'Head Teacher', '56,100'], ['20230012', 'Sita Devi', 'BR/PAT/00123', 'Head Clerk', '35,400'], ['20230013', 'मोहन लाल', '0012347', '-', '18,000']]
many = [[str(31000 + i), f'Karmchari {i}'] for i in range(1, 46)]
says = {                                                                        # by what is in the question
    '20230011': [copy('Google Drive ki file "Staff Data.xlsx" se:\n\n' + md(first) + '\n\nHRMS ID 20230099 file me nahi mila.\n\nSource: [Staff Data.xlsx](https://drive.google.com/x)')],
    '20230099': [copy('HRMS ID 20230099 kisi bhi file me nahi mila. Kya aap file ka naam bata sakte hain?', 1.6), copy('x', html=html([HEAD[1:], ['20230099', 'Gita Kumari <a href="https://drive.google.com/x">Staff</a>', 'Teacher', '0012399', '44,900']]))],
    '20240021': [copy(md([['HRMS ID', '20240021'], ['Name', 'Anil Singh'], ['PF No.', '0098765'], ['Date of Joining', '01-04-2015']]), source='https://gemini.google.com/app/1')],
    '31001': [copy(md([['PF No.', 'Name'], *many[:40]]))],
    '31041': [copy('PF No.\tName\n' + '\n'.join('\t'.join(r) for r in many[40:]))],         # marked with the mouse in the page of the AI
    '50001': [copy(md([['PF No.', 'Name', 'Office'], ['50001', 'Ravi Ranjan', 'Patna'], ['50001', 'Ravi Kumar', 'Patna'], ['50002.0', 'Neha Rani', 'Gaya'], ['7', 'Koi Aur', 'Siwan']]))],
    'Ganga': [copy('Ganga Bharat ki sabse lambi nadi hai.')]}
answers(says)

def story():
    yield from ready(4); yield from window()
    d.main.paras = [P('Staff ki soochi'), *table([HEAD, ['', '20230011', '', '', '', ''], ['', '20230012', '', 'Clerk', '', ''], ['', '20230013', '', '', '', ''], ['', '20230099', '', '', '', '']]), P('Upar di gayi soochi office ke record se li gayi hai aur sahi hai.'), P()]; d.saved = False
    yield from settled(6); app.front(d); yield 0.5; n = d.undo; d.steps = []
    # Ctrl+Alt+G in the table
    u.click(cell(d, '20230011')); yield 0.4; u.key('ctrl', 'alt', 'g'); yield from waiting(0); q = asked()[-1]['q'] if asked() else ''; print(q)
    check('sawal: kya chahiye, kis ID ke liye', 'Fill in the table below' in q and '| HRMS ID | Name | Designation | PF No. | Basic Pay |' in q and all(x in q for x in ('| 20230011 |  |  |  |  |', '| 20230012 |  | Clerk |  |  |', '"HRMS ID"')) and 'S.No.' not in q, q); check('sawal me baaki document nahi', 'soochi' not in q and 'office ke record' not in q, q)
    i = d.main.start(next(i for i, p in enumerate(d.main.paras) if p.cell and p.cell[1:] == (3, 5))); u.click(i); u.put('19,100'); u.click(d.main.end - 1)      # the user goes on while the AI looks
    yield from until(lambda: seen('khane bhar gaye')); yield from settled(4); show(d); print(news()); g = grid(d)
    check('khali khane bhare', g[1] == ['1', '20230011', 'Ram Kumar', 'Head Teacher', '0012345', '56,100'], g); check('jo likha tha woh waisa hi', g[2] == ['2', '20230012', 'Sita Devi', 'Clerk', 'BR/PAT/00123', '35,400'] and g[3][5] == '19,100', g)
    check('jo file me nahi, woh khali', g[3] == ['3', '20230013', 'मोहन लाल', '', '0012347', '19,100'] and g[4] == ['', '20230099', '', '', '', ''], g); check('bataya ki kaun nahi mila', seen('12 khane bhar gaye') and seen('Yeh nahi mile: 20230099.') and seen('milaan'), news())
    check('aas paas ka text waisa hi', [q['text'] for q in d.dump() if not q['cell']] == ['Staff ki soochi', 'Upar di gayi soochi office ke record se li gayi hai aur sahi hai.', ''], d.dump()); uniform(d, 'bhari hui table'); check('nishan hat gaya', not d.main.marks, d.main.marks)
    check('ek Ctrl+Z me wapas', once(d, n), (n, d.undo, d.empty))
    if V > 12:
        d.back(); yield 2.5; check('Ctrl+Z: khane phir khali, aur apne aap dobara nahi bhare', grid(d)[1] == ['', '20230011', '', '', '', ''] and grid(d)[3][5] == '19,100' and len(asked()) == 1, grid(d))
        u.click(cell(d, '20230011')); click(BUTTON); yield from waiting(1); yield from until(lambda: seen('khane bhar gaye') and grid(d)[1][2] != ''); yield from settled(3); check('dobara mangne par phir bhare', grid(d)[1][2:5] == ['Ram Kumar', 'Head Teacher', '0012345'], (grid(d), news()))
    # what was not found, once more; the first answer has no table
    n = len(asked()); click(BUTTON); yield from waiting(n); q = asked()[-1]['q']; check('phir se: sirf bachi hui row', '20230013' in q and '20230099' in q and '20230011' not in q, q)
    yield from until(lambda: seen('table nahi hai'), 6); check('jawab me table nahi: bataya, kuch nahi badla', seen('table nahi hai') and grid(d)[4][2] == '', news()); yield from until(lambda: grid(d)[4][2] != ''); yield from settled(3); check('agla jawab: row bhari, source ka link nahi aaya', grid(d)[4] == ['4', '20230099', 'Gita Kumari', 'Teacher', '0012399', '44,900'], grid(d)); uniform(d, 'dobara bhari hui table')

    # one person, with the headings below each other; Gemini, whose link cannot carry the question; the name of the file
    e = Doc('Document2'); app.show(e); v = User(e); yield from until(lambda: page(e)); yield 0.6
    yield from v.paste([*table([['Name', ''], ['HRMS ID', '20240021'], ['PF No.', ''], ['Date of Joining', '']]), P()]); yield from settled(6)
    yield from choose('Google Gemini'); yield from fill(FILE, 'Staff Data 2024'); n = len(asked()); click(BUTTON); yield from waiting(n); q = asked()[-1]['q']
    check('Gemini: file ka naam sawal me, sawal clipboard se', 'The data is in the file "Staff Data 2024".' in q and '| Name | HRMS ID | PF No. | Date of Joining |' in q and 'gemini.google.com' in asked()[-1]['url'], asked()[-1])
    yield from until(lambda: grid(e)[0][1] != ''); yield from settled(3); check('heading neeche-neeche wali table bhi bhari', grid(e) == [['Name', 'Anil Singh'], ['HRMS ID', '20240021'], ['PF No.', '0098765'], ['Date of Joining', '01-04-2015']], grid(e)); uniform(e, 'ek vyakti ki table')
    yield from fill(FILE, ''); yield from choose('ChatGPT')

    # a file of the user's own keeps its look; more rows than one question takes
    f = Doc('Suchi.docx', docs); f.main.paras = [P('PF ki suchi', f=dict(Name='Arial', Size=10.0)), *table([['Sl. No.', 'PF No.', 'Name'], *[[str(i), str(31000 + i), ''] for i in range(1, 46)]], Name='Arial', Size=10.0), P()]; app.show(f); yield from settled(5); yield from until(lambda: seen('Suchi.docx')); n = len(asked()); m = f.undo
    click(BUTTON); yield from waiting(n); q = asked()[-1]['q']; check('ek baar me 40 row', '| 31040 |' in q and '31041' not in q, q[-200:]); yield from until(lambda: grid(f)[40][2] != '', 15); yield from settled(4)
    check('40 row bhari, baaki batayi', [r[2] for r in grid(f)[1:]] == [r[1] for r in many[:40]] + [''] * 5 and seen('Baaki 5 row'), news()); check('purani file ka roop waisa hi', all(q['font'] == 'Arial' and q['size'] == 10.0 for q in f.dump() if q['text']) and once(f, m), (f.dump()[:3], f.undo))
    click(BUTTON); yield from waiting(n + 1); q = asked()[-1]['q']; check('baaki 5 ka sawal', '31041' in q and '31040' not in q, q[-200:]); yield from until(lambda: grid(f)[45][2] != ''); yield from settled(3); check('sab bhar gaye', [r[2] for r in grid(f)[1:]] == [r[1] for r in many], grid(f)[-6:])
    click(BUTTON); yield from until(lambda: seen('khali nahi')); check('poori table: kuch poochha nahi', seen('koi khana khali nahi hai') and len(asked()) == n + 2, news())

    # two answers for one ID; an ID that Excel has as a number; one that is not in the table
    g = Doc('Document4'); g.main.paras = [P('Do table'), *table([['PF No.', 'Name', 'Office'], ['50001', '', ''], ['0050002', '', '']]), P('Beech ka text jo do table ko alag karta hai.'), *table([['Nadi', 'Lambai'], ['Ganga', '']]), P('Aur ant me ek line, jahan cursor hai.')]; app.show(g); yield from settled(6)
    n = len(asked()); User(g).click(g.main.end - 1); yield 0.5; click(BUTTON); yield from until(lambda: seen('andar click')); check('kaunsi table: poochha', seen('us table ke andar click karein') and len(asked()) == n, news())
    User(g).click(cell(g, '50001')); yield 0.4; click(BUTTON); yield from waiting(n); yield from until(lambda: seen('khane bhar gaye')); yield from settled(3); print(news())
    check('do alag naam: khali chhoda; Excel ki tarah likha ID mila', grid(g)[1:] == [['50001', '', 'Patna'], ['0050002', 'Neha Rani', 'Gaya']] and seen('do alag data mile, isliye khali chhode: 50001.'), (grid(g), news())); check('doosri table waisi hi', grid(g, 1) == [['Nadi', 'Lambai'], ['Ganga', '']], grid(g, 1))
    # a table with one cell over the whole width at its top: Word has to be asked where each one is
    h = Doc('Document5'); rows = table([['HRMS ID', 'Name', 'PF No.'], ['20240021', '', '']]); t = rows[0].cell[0]
    for p in rows: p.cell = (t, p.cell[1] + 1, p.cell[2])
    h.main.paras = [P('Nayi soochi'), P('Naye karmchari', cell=(t, 0, 0), mark='\a'), P(cell=(t, 0, -1), mark='\a'), *rows, P()]; app.show(h); yield from settled(6); app.front(h); User(h).click(cell(h, '20240021')); yield 0.4; n = len(asked()); click(BUTTON); yield from waiting(n); yield from until(lambda: grid(h)[2][1] != ''); yield from settled(3)
    check('upar judi hui row: sahi khane bhare', grid(h) == [['Naye karmchari'], ['HRMS ID', 'Name', 'PF No.'], ['20240021', 'Anil Singh', '0098765']], (grid(h), news()))
    # a table of words: Ctrl+Alt+G asks what stands there, as always
    n = len(asked()); app.front(g); yield 0.4; User(g).click(cell(g, 'Ganga')); yield 0.4; User(g).key('ctrl', 'alt', 'g'); yield from waiting(n); check('bina ID wali table: Ctrl+Alt+G pehle jaisa', 'Fill in the table' not in asked()[-1]['q'] and 'Ganga' in asked()[-1]['q'], asked()[-1]['q'])

d = Doc('Document1'); app.show(d); u = User(d)
check('poora hua', run(story(), 170)); finish()
