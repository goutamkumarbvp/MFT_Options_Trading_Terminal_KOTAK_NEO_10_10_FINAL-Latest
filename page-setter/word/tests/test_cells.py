"""A question in a cell of Excel, and its answer beside it or below it, never over anything."""
from user import *
from fakeexcel import Book, Sheet, XlRange, spot, xl
app.windows(); xl.windows(); long = 'GST ek tax hai jo saman aur seva dono par lagta hai. ' * 4
answers({'bharat ki': [copy('**Nayi Dilli**', 1.5)], 'teen rajya': [copy('Yeh rahi table:\n\n' + md([['Rajya', 'Rajdhani', 'Aabadi'], ['Bihar', 'Patna', '10,40,99,452'], ['Goa', 'Panaji', '1458545'], ['Sikkim', 'Gangtok', '=6+1']]) + '\n\n## Dhyan dein\n\n- 2011 ki janganana\n- 01-04-2011 tak', 1.5)],
         'gst kya': [copy(long.strip() + '\n\n1. CGST\n2. SGST', 1.5)], 'mera naam': [copy('Ram', 1.5)], 'chhutti ka': [copy('Line ek\n\nLine do\n\nLine teen', 1.5)], 'kul kitna': [copy('4,500.50', 1.5)], 'jama': [copy('7', 1.5)], 'Word ka sawal': [copy('Word ka jawab.', 1.5)]})
def came(): return until(lambda: seen('ka jawab Excel me aa gaya'), 12)
def write(s, a, text, to, key='\r'): s[a] = text; s.click(to); keys(key)       # and Enter, which goes to another cell

def story():
    s = Sheet('Kaam', [['Kharcha', 'Rakam'], ['Bijli', 1200], ['Paani', 300]], C=0); b = Book(r'C:\Data\Kaam.xlsx', s); xl.open(b)
    yield from window('Excel khula hai'); check('window: Excel me kaise poochhein', seen('Excel ke khane me:  ai: aapka sawal') and seen("Kisi khane me 'ai: aapka sawal' likhkar Enter"), [t for t, h, r, v in controls()][:5])
    xl.front(b); yield 0.6; write(s, 'A5', 'Naam: Ram', 'A6'); yield 1.6; check('aam text: sawal nahi samjha', not asked(), asked())
    write(s, 'A6', 'gpt: bharat ki rajdhani?', 'A7'); yield from until(asked); q = asked()[0] if asked() else {'q': '', 'url': ''}
    check('Enter dabate hi sawal gaya', q['url'].startswith('https://chatgpt.com/?q=bharat%20ki%20rajdhani') and 'It goes into an Excel sheet' in q['q'] and 'gpt:' not in q['q'], q); check('kya karna hai, bataya', seen('ChatGPT me Enter dabayein') and seen('Jawab apne aap Excel me aa jayega'), news())
    yield from came(); yield 0.4; check('ek line ka jawab: sawal ke daayein', s['B6'] == 'Nayi Dilli' and s['A6'] == 'bharat ki rajdhani?' and s.chosen == [(6, 2) * 2], (s.rows(), s.chosen)); check('Excel saamne aaya, Delete ki salah', front() == 'XLMAIN' and seen('na chahiye to Delete'), (front(), news()))
    s.click('A7'); keys('\r'); yield 0.6; s.click('A8'); keys('\r'); yield 1.6; check('wahi sawal dobara nahi gaya', len(asked()) == 1, asked()[1:])

    # a table with text around it: below the question. The user wrote the next cell already, and puts in a row above
    write(s, 'A8', 'Gemini : teen rajya aur rajdhani ki table', 'A9'); xl.edit = True; yield 1.6; check('agle khane me likh rahe hain: ruka', len(asked()) == 1, asked()[1:]); xl.edit = False; yield from waiting(1); s.insert(4)
    yield from came(); yield 0.5; g = s.rows()
    for r in g: print(r)
    check('sawal ki line khisak gayi thi, jawab uske neeche', s['A9'] == 'teen rajya aur rajdhani ki table' and s['A10'] == 'Yeh rahi table:' and [s[c + '12'] for c in 'ABC'] == ['Rajya', 'Rajdhani', 'Aabadi'], g)
    check('table: har khana apni jagah, number asli number', [s[c] for c in ('A13', 'B13', 'C13', 'A14', 'C14')] == ['Bihar', 'Patna', 104099452.0, 'Goa', 1458545.0] and s['C15'] == '=6+1' and (15, 3) in s.marks, (g, s.marks))
    check('table ke pehle aur baad khali line, phir heading aur list', [s['A' + str(n)] for n in (11, 16, 17, 18, 19)] == ['', '', 'Dhyan dein', '• 2011 ki janganana', '• 01-04-2011 tak'], g); check('heading moti', s.bold == {(12, 1), (12, 2), (12, 3), (17, 1), (17, 2), (17, 3)}, s.bold)
    check('naye khane chune hue', s.chosen == [(10, 1, 19, 3)], s.chosen); check('upar ka data waisa hi', [s[c] for c in ('A1', 'B2', 'B3', 'A6')] == ['Kharcha', 1200.0, 300.0, 'Naam: Ram'], g); k = len(asked())

    # a long text; the question with "/", then Tab; another AI
    s = Sheet('GST', [['']]); b.sheets.append(s); b.sheet = s; write(s, 'B2', '/claude gst kya hota hai', 'C2', '\t'); yield from waiting(k); check('/claude bhi, Tab se bhi', asked()[-1]['url'].startswith('https://claude.ai/new?q=gst'), asked()[-1]); yield from came(); yield 0.4
    check('lamba jawab: khane me line todkar, column 60 tak', s['B3'] == long.strip() and s['B4'] == '1. CGST' and s['B5'] == '2. SGST' and s.widths[2] == 60 and s.wrapped == {(3, 2)} and 3 in s.fitted and (3, 2) in s.top, (s.rows(), s.widths, s.wrapped, s.fitted)); k = len(asked())

    # no room below or beside; then there is
    s = Sheet('Bhara', [['gemini: chhutti ka niyam', 'x'], ['', 'y'], ['neeche', 'z']]); b.sheets.append(s); b.sheet = s; s.click('A2'); keys('\r'); yield from waiting(k); yield from until(lambda: seen('jagah khali nahi')); check('jagah nahi: bataya, kuch mitaya nahi', seen('Sawal ke neeche 3 khali row banayein') and [s['A3'], s['B2']] == ['neeche', 'y'], (news(), s.rows()))
    for i in range(3): s.insert(2)
    yield from came(); yield 0.4; check('jagah banate hi jawab aaya', [s['A' + str(n)] for n in range(1, 7)] == ['chhutti ka niyam', 'Line ek', 'Line do', 'Line teen', '', 'neeche'], s.rows()); k = len(asked())
    s = Sheet('Beech', [['', ''], ['ai: kul kitna hua', 'bhara'], ['', '']]); b.sheets.append(s); b.sheet = s; s.click('A3'); keys('\r'); yield from waiting(k); yield from came(); yield 0.4; check('daayein bhara tha: neeche aaya, rakam asli number', s['A3'] == 4500.5 and s['B2'] == 'bhara' and s.text((3, 1)) == '4,500.50', s.rows()); k = len(asked())

    # a merged cell; one of the user's own words; Ctrl+Alt+G on any text; a protected sheet
    s = Sheet('Joda', [['gpt: mera naam kya hai', '', ''], ['', '', '']]); s.merged = [(1, 1, 2, 3)]; b.sheets.append(s); b.sheet = s; s.click('A3'); keys('\r'); yield from waiting(k); yield from came(); yield 0.4; check('jude hue khane ka sawal: jawab uske daayein', s['D1'] == 'Ram' and s['A1'] == 'mera naam kya hai', s.rows()); k = len(asked())
    s = Sheet('Seedha', [['2 aur 5 jama karo']]); b.sheets.append(s); b.sheet = s; s.click('A1'); yield 0.4; User.key(None, 'ctrl', 'alt', 'g'); yield from waiting(k); check('Ctrl+Alt+G: khane ka text hi sawal', asked()[-1]['q'].startswith('2 aur 5 jama karo\n'), asked()[-1]); yield from came(); yield 0.4; check('Ctrl+Alt+G: jawab daayein', s['B1'] == 7.0 and s['A1'] == '2 aur 5 jama karo', s.rows()); k = len(asked())
    s.protected = True; s.click('A2'); xl.front(b); write(s, 'A5', 'gpt: jama 2', 'A6'); yield from until(lambda: seen('protected hai')); check('protected sheet: bataya', seen('Unprotect Sheet') and len(asked()) == k, news()); s.protected = False

    # Word is open too: each gets its own answer
    d = Doc('Document1'); app.show(d); yield from until(lambda: seen('Word se juda hai') and page(d)); u = User(d); yield 0.6; xl.front(b); yield 0.3; write(s, 'A7', 'gpt: jama 3 aur 4', 'A8'); yield from waiting(k); n = d.undo; yield from came(); yield 0.6
    check('Word khula tha: jawab Excel me hi', s['B7'] == 7.0 and d.main.end == 1 and d.undo == n and not d.main.marks, (s.rows(), d.dump())); k = len(asked())
    app.front(d); yield 0.5; yield from u.line('/gpt Word ka sawal'); yield from waiting(k); yield from until(lambda: any(p['text'] == 'Word ka jawab.' for p in d.dump())); yield from settled(4); check('Word ka sawal Word me', any(p['text'] == 'Word ka jawab.' for p in d.dump()) and s['B7'] == 7.0, d.dump()); uniform(d, 'Word me jawab')

check('poora hua', run(story(), 170)); finish()
