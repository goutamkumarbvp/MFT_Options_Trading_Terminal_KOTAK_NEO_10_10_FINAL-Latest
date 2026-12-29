from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
def pasted():
    web = dict(Name='Arial', Size=10.5, SizeBi=10.5, Color=0xFFFFFF, Back=0x202020)
    t = Table_(3, 0x202020); cells = []
    for r in range(2):
        for c in range(3): cells.append(P(f'cell {r}{c}', cell=(t, r, c), f=web, mark='\a'))
        cells.append(P(cell=(t, r, -1), mark='\a'))
    pic = P(' ', f=web); pic.pics.append([900.0, 600.0])
    return [P('MERA PROJECT', f=dict(Name='Verdana', Size=18.0)), P(), P(), P('Yeh pehla paragraph hai jo web page se copy kiya gaya hai aur isme bahut kuch alag tarah ka likha hua hai.', d=dict(SpaceAfter=0.0, Line=20.0, Rule=4, Alignment=0, Back=0x202020), f=web), P(),
            P('1. Parichay', f=web), P('Is hisse me project ka parichay diya gaya hai. Yeh kaafi lamba paragraph hai taaki upar wali line heading samjhi jaye.', d=dict(SpaceBefore=30.0, LeftIndent=50.0), f=web), P(),
            P('pehla bullet', style=-180, lst=('9', 0, 'bullet'), f=web), P('doosra bullet', style=-180, lst=('9', 0, 'bullet'), f=web), P(), *cells, P(), P('Table ke baad ka paragraph yahan hai.', f=web), pic, P('dfhVy vkSj fgUnh', f=dict(Name='Kruti Dev 010', Size=16.0)), P(), P()]
def story():
    yield from ready(4)
    yield from u.paste(pasted())
    yield from settled(4)
    show(d); check('ek Ctrl+Z me wapas', once(d), (d.undo, d.empty))
    uniform_ps = [p for p in d.dump()]
    x = {p['text']: p for p in uniform_ps}
    k = x.get('dfhVy vkSj fgUnh'); check('Kruti Dev waisa hi raha', k and k['font'] == 'Kruti Dev 010' and k['size'] == 16.0, k)
    i = [p['text'] for p in uniform_ps].index('dfhVy vkSj fgUnh'); d.main.paras[i].chars = []      # judged above
    del d.main.paras[i]; d.sel.s = d.sel.e = d.main.end - 1
    uniform(d, 'paste')
    check('rang aur background hate', all(p['color'] == AUTO and p['back'] == AUTO for p in d.dump() if p['text'].strip()), [p for p in d.dump() if p['color'] != AUTO or p['back'] != AUTO])
    check('heading mili', x['MERA PROJECT']['style'] in ('Title', 'Heading 1') and x['1. Parichay']['style'].startswith('Heading'), (x['MERA PROJECT'], x['1. Parichay']))
    check('list bani rahi', x['pehla bullet']['list'] and x['pehla bullet']['left'] == 36.0, x['pehla bullet'])
    pics = [q for p in d.main.paras for q in p.pics]; check('badi photo page me aayi', abs(pics[0][0] - 451.3) < 1 and abs(pics[0][1] - 300.9) < 1, pics)
    check('table poori chaudai, kaala background hata', all(p.cell[0].pw == (2, 100) and p.cell[0].back == AUTO for p in d.main.paras if p.cell))
    yield 1
    # everything selected and replaced by a shorter paste
    u.click(0, d.main.end - 1); yield 1.2
    j = Table_(2, joined=True); cells = [P(f'{r}{c}', cell=(j, r, c), f=dict(Name='Arial', Size=9.0), mark='\a') for r in range(2) for c in (0, 1, -1)]          # Word gives no single row of this one
    k = Table_(1); cells += [P('Do table ke beech ki line.'), P('Yeh table ka pehla khana hai, par isme heading nahi, poora text likha hua hai. ' * 8, cell=(k, 0, 0), mark='\a'), P(cell=(k, 0, -1), mark='\a'), P('doosri line', cell=(k, 1, 0), mark='\a'), P(cell=(k, 1, -1), mark='\a')]
    yield from u.paste([P('Naya chhota text jo purane ki jagah aaya hai, alag font me.', f=dict(Name='Verdana', Size=9.0, Color=0x0000FF)), *cells, P('Doosri line bhi alag hai.', f=dict(Name='Georgia', Size=20.0)), P('Yeh line ek anjaan font me hai, aur iske ant me ek bindu hai jo akela kuch nahi batata.', f=dict(Name='Baloo 2', Size=15.0)), P('1,200 / 2,500', f=dict(Name='Baloo 2', Size=15.0))])
    yield from settled(4)
    show(d); uniform(d, 'poora badal kar paste'); check('judi hui cells wali table bhi set', j.pw == (2, 100), j.pw); check('rang hata', all(p['color'] == AUTO for p in d.dump()), d.dump())
    # typing goes on, with empty lines
    yield from u.line('Ab aage likh raha hoon.'); yield from u.enter(); yield from u.enter(); yield 1.3
    n = sum(1 for p in d.dump() if not p['text']); check('Enter dabate hi cursor nahi koodta', n >= 3, d.dump())
    yield from u.line('Khali lines ke baad ka paragraph.'); yield 1.3
    show(d); uniform(d, 'khali lines ke baad')
    # a short paste with Ctrl+V, in colour, in the middle of the text
    u.click(d.main.end - 1); yield from u.enter(); yield 0.7; u.key('ctrl', 'v'); yield from u.paste([P('Laal heading', f=dict(Name='Arial', Size=30.0, Color=0x0000FF))]); yield from until(lambda: any(p['text'] == 'Laal heading' and p['color'] == AUTO for p in d.dump()), 4)
    p = [p for p in d.dump() if p['text'] == 'Laal heading'][0]; check('chhota paste bhi set', (p['font'], p['size'], p['color']) == ('Times New Roman', 12.0, AUTO), p)
    # the same with Ctrl pressed long before V, and at the moment when Page Setter is looking at the text
    look = lambda t: [(p['font'], p['size'], p['color']) for p in d.dump() if p['text'] == t]; plain = [('Times New Roman', 12.0, AUTO)]; green = [P('Hara heading', f=dict(Name='Arial', Size=30.0, Color=0x00FF00))]; blue = [P('Neela heading', f=dict(Name='Arial', Size=30.0, Color=0xFF0000))]
    u.click(d.main.end - 1); yield from u.enter(); yield from settled(); yield from u.slowly('ctrl', 'v'); yield from u.paste(green); yield from until(lambda: look('Hara heading') == plain, 4); check('Ctrl pehle se daba tha, phir V: set', look('Hara heading') == plain, look('Hara heading'))
    u.click(d.main.end - 1); yield from u.enter(); yield from settled()
    def now(ob, name, kind, args):
        if (ob.T, name) == ('Window', 'Selection'): app.hooks.remove(now); u.key('ctrl', 'v'); list(u.paste(blue))
    app.hooks.append(now); yield from until(lambda: look('Neela heading') == plain, 4); check('usi pal kiya hua paste bhi set', look('Neela heading') == plain, look('Neela heading'))
    # a title written by hand, its text pasted below; and what was above is left as it was
    x = Doc('Document2'); app.show(x); v = User(x); yield from until(lambda: page(x)); yield 0.6
    yield from v.line('Mera Lekh'); yield from v.enter(); yield 1; lamba = 'Yeh lamba paragraph doosri jagah se copy kiya gaya hai, aur upar wali line maine khud likhi thi, isliye woh is lekh ka naam hai.'
    yield from v.paste([P(lamba, f=dict(Name='Verdana', Size=9.0)), P('Doosra paragraph.', f=dict(Name='Verdana', Size=9.0))]); yield from settled(4)
    check('khud likhi line, neeche paste: title bani', [(p['style'], p['text']) for p in x.dump()][:2] == [('Title', 'Mera Lekh'), ('Normal', lamba)], x.dump()); uniform(x, 'title ke neeche paste')
    # a table below a line that is its heading, and one more below that
    def table(a): t = Table_(2); return [P(a + str(r) + str(c), cell=(t, r, c), f=dict(Name='Verdana', Size=9.0), mark='\a') for r in range(2) for c in (0, 1, -1)]
    v.click(x.main.end - 1); yield from v.line('SALARY SHEET'); yield 1; yield from v.paste(table('pehli ')); yield from settled(4); check('table ke upar likhi line: heading bani', [p['style'] for p in x.dump() if p['text'] == 'SALARY SHEET'] == ['Heading 1'], x.dump()); yield from v.enter(); yield from v.enter(); yield 1; yield from v.paste(table('doosri ')); yield from settled(4)
    show(x); check('do table alag rahi', tables(x) == 2, x.dump()); uniform(x, 'do table')
    # a short paste without a key, as with Word's own button: nobody types that fast, so the empty line below it goes. First in the moment after Word was slow with a new document
    # (some 70 letters: that is too much for two seconds, even with a key held down), then when nothing has been touched for half a minute, as when an AI plugin in Word has been thinking
    touch = lambda: [win32api.keybd_event(0x10, 0, up, 0) for up in (0, 2)]; slow = lambda *a: time.sleep(0.03)
    def short(name, what, wait, a, b):
        y = Doc(name); app.show(y); v = User(y); yield from until(lambda: page(y), 20); yield from wait()
        yield from v.paste([P(a, f=dict(Name='Verdana', Size=9.0)), P(), P(b, f=dict(Name='Verdana', Size=9.0)), P()]); yield from until(lambda: [p['text'] for p in y.dump()] == [a, b, '']); yield from settled(4); show(y); uniform(y, what)
    def slowly():
        n = -1
        while n != sum(calls.values()): n = sum(calls.values()); yield 0.15
        app.hooks.remove(slow); touch()
    def nobody(): touch(); yield 31
    app.hooks.append(slow); yield from short('Document3', 'dheema Word, chhota paste', slowly, 'Yeh chhota sa paste hai.', 'Iske neeche ki line bhi usi ke saath aayi hai.')
    yield from short('Document4', 'der se kuch chhua nahi, chhota paste', nobody, 'Chhota paste.', 'Doosri line yahan.')
run(story(), 170); finish()
