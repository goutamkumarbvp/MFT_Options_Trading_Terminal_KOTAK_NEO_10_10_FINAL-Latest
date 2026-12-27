"""A table in Excel that gets its data from Google Drive through the AI, as one in Word does, also while Word is closed."""
from user import *
from fakeexcel import Book, Sheet, XlRange, xl
app.windows(); xl.windows(); answers({                                          # by what is in the question
    '20230011': [copy('Staff Data.xlsx se:\n\n' + md([['HRMS ID', 'Name', 'Designation', 'PF No.', 'UAN', 'Basic Pay', 'Date of Birth', 'Remarks'], ['20230011', 'Ram Kumar Singh', 'Head Teacher', '0012345', '101234567890', '56,100', '01-04-1985', '=1+1'],
        ['20230012', 'Sita Devi', 'Head Clerk', 'BR/PAT/00123', '100987654321', '1,35,400.50', '15/08/1990', 'TRUE'], ['20230013', 'मोहन लाल', '-', '12347', '', '18000', '7-5-1978', '10-12']]), 1.6)],
    '20230099': [copy('Yeh ID kisi file me nahi mili.', 1.8), copy(md([['HRMS ID', 'Name'], ['20230099', 'Gita Kumari']]), 1.8)],
    '4001': [copy('x', html=html([['PF No.', 'Name', 'Pay Basic', 'DA'], ['4001', 'Asha', '30,000', '15000'], ['4002', 'Usha', '31,000', '15500']]))],
    '31001': [copy(md([['PF No.', 'Name'], *[[str(31000 + i), f'Karmchari {i}'] for i in range(1, 41)]]))], '31041': [copy(md([['PF No.', 'Name'], *[[str(31000 + i), f'Karmchari {i}'] for i in range(41, 46)]]))],
    '777': [copy(md([['PF No.', 'Name'], ['777', 'Word Wala']]))], '888': [copy(md([['PF No.', 'Name'], ['888', 'Excel Wala']]))]})
def keys_(): User.key(None, 'ctrl', 'alt', 'g')
def filled(): return until(lambda: seen('khane bhar gaye'))
def press_(): xl.front(xl.book()); click(BUTTON)                                # as the user does: from Excel to our window

def story():
    # only Excel is open. The user clicks somewhere in the empty part of the table
    m = Sheet('Suchi', [['Vidyalay ke karmchariyon ki soochi'], ['S.No.', 'HRMS ID', 'Name', 'Designation', 'PF No.', 'UAN', 'Basic Pay', 'Date of Birth', 'Remarks', 'Total'],
        ['', 20230011, '', '', '', '', '', '', '', '=G3*2'], ['', 20230012, '', 'Clerk', '', '', '', 33100, '', '=G4*2'], ['', 20230013, '', '', '', '', '', '', '', '=IF(G5="","",G5*2)'], ['', 20230099, '', '', '', '', '', '', '', '#N/A']], B=5, D=30, F=0)
    m.merged = [(1, 1, 1, 10)]; m.looks.update({(4, 8): 'dd-mm-yyyy', (5, 5): '@', (5, 8): '@', (5, 9): '@'}); m.widths[8] = 12; m.shows = {(3, 10): 0.0, (4, 10): 0.0, (5, 10): ''}; b = Book(r'C:\Data\Staff.xlsx', Sheet('Doosri'), m); b.sheet = m; xl.open(b)
    yield from window('Excel khula hai'); check('sirf Excel khula: bataya', seen('● Excel khula hai') and seen('Page set karne ke liye Word kholein'), [t for t, h, r, v in controls()][:4])
    m.click('G5'); xl.front(b); yield 0.6; keys_(); yield from waiting(0); q = asked()[-1]['q'] if asked() else ''; print(q)
    check('sawal: ID poore ank me, tareekh jaisi dikhti hai', all(x in q for x in ('| HRMS ID | Name | Designation | PF No. | UAN | Basic Pay | Date of Birth | Remarks | Total |', '| 20230011 |  |  |  |  |  |  |  | 0 |', '| 20230012 |  | Clerk |  |  |  | 15-08-1990 |  | 0 |', '| 20230013 |  |  |  |  |  |  |  |  |', '#N/A')) and 'S.No.' not in q and 'karmchariyon' not in q, q)
    check('kya karna hai, bataya', seen('ChatGPT me Enter dabayein') and seen('khali khano me apne aap bhar'), news()); m['G5'] = 19100; n = len(xl.written)      # the user goes on while the AI looks
    yield from filled(); yield 0.6; print(news()); g = m.rows()
    for r in g: print(r)
    check('khali khane bhare', g[2][:4] == [1.0, 20230011.0, 'Ram Kumar Singh', 'Head Teacher'] and g[3][:4] == [2.0, 20230012.0, 'Sita Devi', 'Clerk'] and g[4][2] == 'मोहन लाल', g); check('jo likha tha woh waisa hi', g[4][6] == 19100.0 and g[3][7] == 33100.0 and g[4][9] == '' and m['J5'][:3] == '=IF' and m['J3'] == '=G3*2', g)
    check('shunya aur lambe number poore', (g[2][4], g[2][5], g[3][4], g[3][5]) == ('0012345', '101234567890', 'BR/PAT/00123', '100987654321'), g); check('rakam asli number hai, comma ke saath', (g[2][6], m.text((3, 7)), g[3][6], m.text((4, 7))) == (56100.0, '56,100', 135400.5, '135,400.50'), g)
    check('tareekh ulti nahi hui', g[2][7] == '01-04-1985' and g[4][7] == '7-5-1978' and g[4][8] == '10-12', g); check('= wala text formula nahi bana', (3, 9) in m.marks and g[2][8] == '=1+1' and g[3][8] == 'TRUE', (g, m.marks)); check('naam ke aage nishan nahi', (3, 3) not in m.marks, m.marks)
    check("'Text' wale khane: jaisa file me, nishan nahi dikhta", [m.cells[5, c] for c in (5, 8, 9)] == ['12347', '7-5-1978', '10-12'], g)
    check('nahi mila: bataya', seen('Yeh nahi mile: 20230099.') and g[5][:4] == ['', 20230099.0, '', ''], news()); check('bhare hue khane chune hue', sorted(XlRange(m, m.chosen).all()) == sorted({c for c, v in xl.written[n:]}) and seen('Delete dabayein'), (m.chosen, xl.written[n:]))
    check('column khula, chauda kam nahi hua, chhupa hua chhupa raha', m.widths[3] > 15 and m.widths[4] == 30 and m.widths[6] == 0, m.widths); check('Excel saamne aaya', front() == 'XLMAIN', front()); print(b.path)
    # once more with the button: only the row that was not found; the first answer has no table; then the file is closed before the second one
    k = len(asked()); press_(); yield from waiting(k); q = asked()[-1]['q']; check('phir se: sirf bachi hui row', '20230099' in q and '20230011' not in q, q)
    yield from until(lambda: seen('table nahi hai'), 6); check('jawab me table nahi: bataya', seen('table nahi hai'), news()); xl.close(b); yield from until(lambda: seen("kholein, data usme apne aap")); check('file band thi: bataya', seen("Excel me file 'Staff.xlsx' ki sheet 'Suchi' kholein"), news())
    xl.open(b); yield from filled(); yield 0.4; check('file kholte hi bhar gayi', m['C6'] == 'Gita Kumari' and m['A6'] == 4.0, m.rows()); k = len(asked())

    # a cell in which the user still writes: when asking, and when the answer comes
    c = Sheet('Do line', [['PF No.', 'Name', 'Pay', ''], ['', '', 'Basic', 'DA'], ['4001', '', '', ''], ['4002', '', '', '']]); c.merged = [(1, 1, 2, 1), (1, 2, 2, 2), (1, 3, 1, 4)]; e = Book('Book2', c); xl.open(e); c.click('A3'); yield 0.4; xl.edit = True; keys_()
    yield from until(lambda: seen('likhna Enter se')); check('khane me likh rahe hain: bataya', seen('Excel busy hai: khane me likhna Enter se poora karein') and len(asked()) == k, news()); xl.edit = False; yield from waiting(k); q = asked()[-1]['q']
    check('Enter ke baad apne aap poochha; do line ki heading', '| PF No. | Name | Pay Basic | DA |' in q, q); xl.edit = True; yield from until(lambda: seen('Jawab aa gaya hai. Excel busy')); check('jawab ke samay bhi', seen('Jawab aa gaya hai. Excel busy') and c['B3'] == '', news()); xl.edit = False; yield from filled()
    check('phir apne aap bhara', [c[x] for x in ('B3', 'C3', 'D3', 'B4', 'C4', 'D4')] == ['Asha', 30000.0, 15000.0, 'Usha', 31000.0, 15500.0], c.rows()); check('pehli file waisi hi', m['C6'] == 'Gita Kumari', ''); k = len(asked())
    press_(); yield from until(lambda: seen('khana khali nahi')); check('poori table: kuch poochha nahi', seen('koi khana khali nahi hai') and len(asked()) == k, news())

    # more rows than one question takes; the wait ended by the user; a protected sheet; no table; a chart; Protected View
    s = Sheet('Lambi', [['Sl. No.', 'PF No.', 'Name'], *[[i, str(31000 + i), ''] for i in range(1, 46)]]); f = Book(r'C:\Data\Lambi.xlsx', s); xl.open(f); s.click('C20'); yield 0.4; press_(); yield from waiting(k); yield from until(lambda: seen('Baaki 5 row'), 14)
    check('ek baar me 40 row, baaki batayi', s['C41'] == 'Karmchari 40' and s['C42'] == '' and seen('40 khane bhar gaye') and '31041' not in asked()[-1]['q'], (s.rows()[38:], news())); press_(); yield from waiting(k + 1); check('intezaar', seen('Intezaar band karo')); click('Intezaar band karo'); yield from until(lambda: not seen('Intezaar band karo'), 4); yield 2.5
    check('intezaar band kiya: kuch nahi bhara', not seen('Intezaar band karo') and s['C42'] == '', news()); press_(); yield from waiting(k + 2); yield from until(lambda: s['C46'] != ''); check('baaki 5 bhi', s['C46'] == 'Karmchari 45' and '31040' not in asked()[-1]['q'], s.rows()[38:]); k = len(asked()); yield 0.6
    s.protected = True; s['C46'] = ''; del s.cells[46, 3]; press_(); yield from until(lambda: seen('protected hai')); check('protected sheet: bataya', seen('Unprotect Sheet') and len(asked()) == k, news()); s.protected = False
    g = Book('Book3', Sheet('Khali'), 'chart'); xl.open(g); yield 0.4; press_(); yield from until(lambda: seen('upar wali row me heading')); check('khali sheet: bataya ki kya likhein', seen('upar wali row me heading likhein') and len(asked()) == k, news()); g.sheet = 'chart'; press_(); yield from until(lambda: seen('sheet khuli nahi')); check('chart: bataya', seen('khane par click karein') and len(asked()) == k, news())
    if V > 12: p = Book(r'C:\Data\mail.xlsx', Sheet('Mail')); xl.open(p, locked=True) if V > 14 else None
    if V > 14: yield 1.5; press_(); yield from until(lambda: seen('Enable Editing')); check('Protected View: bataya', seen("Excel me upar peeli patti par 'Enable Editing' dabayein") and len(asked()) == k, news()); xl.close(p)

    # Word is open too: the one that was used last is meant
    d = Doc('Document1'); app.show(d); yield from until(lambda: seen('Word se juda hai') and page(d)); u = User(d); yield 0.5; t = Table_(2); d.main.paras = [P(x, cell=(t, r, i), mark='\a') if i < 2 else P(cell=(t, r, -1), mark='\a') for r, row in enumerate((['PF No.', 'Name', ''], ['777', '', ''])) for i, x in enumerate(row)] + [P()]; yield from settled(6)
    w = Sheet('Wahi', [['PF No.', 'Name'], ['888', '']]); h = Book('Book4', w); xl.open(h); w.click('B2'); yield 0.4; app.front(d); yield 0.4; u.click(1); click(BUTTON); yield from waiting(k); yield from until(lambda: any('Word Wala' in x['text'] for x in d.dump())); yield from settled(3)
    check('Word me the: Word ki table bhari', '777' in asked()[-1]['q'] and any('Word Wala' in x['text'] for x in d.dump()) and w['B2'] == '' and seen('Ek baar asli file'), (news(), d.dump())); n = d.undo
    press_(); yield from waiting(k + 1); yield from until(lambda: w['B2'] != ''); yield 0.6; check('Excel me the: Excel ki table bhari', '888' in asked()[-1]['q'] and w['B2'] == 'Excel Wala' and d.undo == n and not d.main.marks, (news(), w.rows())); check('Word se jud kar kaam chalu', seen('Word se juda hai'), [t for t, h, r, v in controls()][:3])
    app.front(d); yield 0.5; u.click(d.main.end - 1); yield from u.line('yeh line apne aap set honi chahiye'); yield from settled(4); uniform(d, 'Excel ke baad Word me likha')

check('poora hua', run(story(), 200)); finish()
