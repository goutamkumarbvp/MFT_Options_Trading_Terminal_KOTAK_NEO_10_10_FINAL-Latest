# What not every Word has: Protected View, documents in OneDrive that others write in too, one step for Ctrl+Z, all documents in one window.
# And Read Mode, AI plugins that write by themselves, a Word that is too old.
from user import *
app.windows()
home = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter'); cloud = 'https://d.docs.live.net/1a2b3c/Documents'; mine = r'C:\Users\root\Documents'
def odd(text): return P(text, f=dict(Name='Verdana', Size=9.0))
def texts(x): return [p['text'] for p in x.dump()]
def shown(): return [c[0] for c in controls() if c[3]]
def copies(): return len(glob.glob(home + r'\backup\*.xml'))
def close(x): app.docs.remove(x); win32gui.DestroyWindow(x.hwnd)
def opened(x): app.show(x); u = User(x); u.click(x.main.end - 1); return u
def undone(x, u=None):
    """Takes back all that was done by Page Setter: one step, but many in Word 2007. With the arrow in Word's window, or by the person u with Ctrl+Z. Returns what it was."""
    now = x.state()
    while x.steps:
        if u: u.key('ctrl', 'z')
        x.back()
        if u: yield 0.05
    return now
d = Doc('Document1'); u = opened(d)
def story():
    yield from ready(4); yield from window()
    # a file from an e-mail: Word lets nobody change it before the button is pressed. Three ways in which a program can meet that
    for shut in ('process', 'title', 'object') if V > 12 else ():
        m = Doc('Mail se aayi.docx', r'C:\Users\root\Downloads'); m.main.paras = [odd('Mail se aayi file ka text.'), P()]; m.shut = shut; opened(m)
        yield from until(lambda: seen('sirf padhne ke liye') and seen('Enable Editing')); check(f'Protected View ({shut}): bataya kya dabana hai', seen('sirf padhne ke liye') and seen('Enable Editing'), shown())
        click('Abhi set karo'); yield from until(lambda: sum('Enable Editing' in t for t in shown()) == 2, 20); check('button dabane par bhi bataya', sum('Enable Editing' in t for t in shown()) == 2 and m.undo == 0, (m.undo, shown()))
        close(m); m.shut = None; opened(m); yield from until(lambda: seen('Word se juda hai') and seen('Mail se aayi.docx')); yield from settled(); check('Enable Editing ke baad juda', seen('Word se juda hai') and seen('Mail se aayi.docx'), shown()); close(m)
    # Read Mode refuses every change. In the second one, the page has a window that is not known
    k = Doc('Kitab.docx', mine); k.main.paras = [odd('Yeh page Word ne alag tarah se dikhaya hai.'), P()]; k.reading = True; k.drawn = 'Static'; opened(k); app.register()
    yield from until(lambda: seen('Kitab.docx')); click('Abhi set karo'); yield from until(lambda: page(k)); yield from settled(); check('page ki window anjaan: phir bhi juda aur set hua', page(k) and not k.reading, shown()); uniform(k, 'anjaan window'); close(k)
    r = Doc('Padhne wali.docx', mine); r.main.paras = [odd('Padhne wali file, jo Word ne kitab ki tarah kholi hai.'), P(), odd('Doosra paragraph.'), P()]; v = opened(r); r.reading = True
    yield from until(lambda: seen('Padhne wali.docx')); yield 1; check('Read Mode: khud kuch nahi badla', r.reading and r.undo == 0)
    click('Abhi set karo'); yield from until(lambda: page(r)); yield from settled(); check('Abhi set karo: Read Mode band, page set', not r.reading and page(r)); uniform(r, 'Read Mode ke baad'); check('poori file ek Ctrl+Z me wapas', once(r), (r.undo, r.empty))
    app.front(r); yield 0.6; v.click(r.main.end - 1); n = r.undo; yield from v.line('/gpt chhota sawal'); yield from until(lambda: front() == 'Chrome_WidgetWin_1'); r.reading = True
    yield from until(lambda: 'Bharat ki rajdhani Nayi Dilli hai.' in texts(r)); yield from settled(); check('padhte samay jawab aaya', texts(r).count('Bharat ki rajdhani Nayi Dilli hai.') == 1 and not any('/gpt' in t for t in texts(r)), texts(r)); uniform(r, 'jawab'); check('jawab ek Ctrl+Z me wapas', once(r, n), (n, r.undo, r.empty)); close(r)
    # the whole file is taken back in one step, with Ctrl+Z and with the arrow in Word's window: it stays as it was until it is asked for
    f = Doc('Purani file.docx', mine); f.main.paras = [x for i in range(20) for x in (odd(f'Purani file ka paragraph {i + 1}, jo alag font me hai.'), P(), P())]; f.steps = []; y = opened(f); yield from until(lambda: seen('Purani file.docx')); yield 0.8
    yield from y.line('Nayi line.')
    for how in ('Ctrl+Z', 'teer'):
        yield from until(lambda: page(f)); yield from settled(); check('poori file set: 40 khali lines hati', page(f) and once(f) and '' not in texts(f)[:-1], (len(f.steps), texts(f)))
        app.front(f); yield 0.6
        if how == 'teer': yield from y.line('Setting ke baad kuch aur likha.'); yield 1.5                        # so our setting is no longer the last thing that was done
        yield from undone(f, y if how == 'Ctrl+Z' else None); was = f.dump(); yield 2.5; check(how + ': file pehle jaisi rahi', f.dump() == was and f.undo == 0 and texts(f).count('') == 40 and seen('Setting wapas li gayi'), (f.undo, texts(f), shown()))
        yield from y.line('Wapas lene ke baad likha.'); yield from until(lambda: seen('Aapne setting wapas li thi')); yield 1; check(how + ': likhne par bhi nahi badli', f.dump()[:len(was) - 1] == was[:-1] and f.undo == 0 and seen('Aapne setting wapas li thi'), (f.undo, shown()))
        if how == 'Ctrl+Z': click('Abhi set karo')
    f.main.paras = [p for p in f.main.paras if p.text] + [P()]; y.click(f.main.end - 1); click('Abhi set karo'); yield from until(lambda: page(f)); yield from settled(); app.front(f); again = yield from undone(f); was = f.dump()
    yield 1; yield from y.line('Isme khali line nahi thi.'); yield 2; check('text badle bina wapas liya: tab bhi nahi badli', f.dump()[:len(was) - 1] == was[:-1] and f.undo == 0, (f.undo, f.dump()[0]))
    f.become(again); yield 1; yield from y.paste([odd('Setting phir se le aaye, uske baad paste kiya.'), odd('Doosri line.')]); yield from until(lambda: f.dump()[-3]['font'] != 'Verdana'); yield from settled(); check('Ctrl+Y: phir se apne aap set', page(f)); uniform(f, 'Ctrl+Y ke baad'); close(f)
    # others have the document open too: nothing moves under their hands, but what was asked for is done
    if V > 12:
        t = Doc('Team.docx', cloud); t.main.paras = [odd('Sab milkar likhte hain.'), P()]; t.others = 1; w = opened(t); yield from until(lambda: seen('Team.docx')); yield 0.8
        yield from w.paste([odd('Do log ek saath likh rahe hain, isliye kuch nahi badalna chahiye.'), odd('Doosri line.')]); yield from until(lambda: seen('koi aur bhi likh raha hai')); yield 0.6
        check('saath likhne wale: kuch nahi badla, bataya', t.undo == 0 and seen('koi aur bhi likh raha hai'), (t.undo, shown()))
        yield from w.line('/gpt chhota sawal'); yield from until(lambda: 'Bharat ki rajdhani Nayi Dilli hai.' in texts(t)); yield from settled()
        check('jawab aaya, baaki page nahi chheda', t.page['PageWidth'] == 612.0 and t.dump()[0]['font'] == 'Verdana' and seen('page apne aap set nahi hua'), (t.page, texts(t), shown()))
        t.others = 0; app.front(t); yield 0.6; yield from w.line('Ab main akela likh raha hoon.'); yield from until(lambda: page(t)); yield from settled(); uniform(t, 'akele likhna'); close(t)
    # two documents in one window. Both stay known, and the answer goes to the one with the question, which is brought before the other
    if V < 15:
        a = Doc('Document5'); x = opened(a); yield from until(lambda: page(a)); yield 0.6; yield from x.line('Pehla.'); yield 1.3; a.main.paras[0].d['Alignment'] = 2; n = copies()
        b = Doc('Document6'); app.show(b, within=a); y = User(b); yield from until(lambda: page(b)); yield 0.6; check('usi window me doosra naya document: set', page(b), b.page)
        yield from y.line('/gpt chhota sawal'); yield from until(lambda: front() == 'Chrome_WidgetWin_1'); k = a.undo; app.front(a); yield from until(lambda: seen('Document5')); yield from until(lambda: 'Bharat ki rajdhani Nayi Dilli hai.' in texts(b)); yield from settled()
        check('jawab usi window ke sahi document me, wahi saamne', texts(b)[0] == 'Bharat ki rajdhani Nayi Dilli hai.' and texts(a) == ['Pehla.', ''] and app.last is b and front() == 'OpusApp', (texts(a), texts(b), app.last.name, front())); uniform(b, 'usi window me jawab')
        app.front(a); yield 1.5; check('pehla document yaad raha: haath se badla hua waisa hi', a.main.paras[0].d.get('Alignment') == 2 and a.undo == k and copies() == n, (a.dump()[0], k, a.undo, n, copies())); app.docs.remove(b); close(a)
    # an AI plugin in Word writes below the cursor, then above it, while the user only looks on
    app.front(d); yield 0.6
    for line in ('Pehla paragraph jo maine khud likha hai.', 'Doosra paragraph bhi maine khud likha hai.', 'Teesra paragraph bhi.'): yield from u.line(line, 40)
    yield 1.3; u.click(d.main.start(1) + 5); yield 0.8
    for i, where in ((3, 'neeche'), (0, 'upar')):
        at = d.sel.s - d.main.start(d.main.at(d.sel.s)[0]); d.main.insert_paras(d.main.start(i), [odd('Plugin ne yeh paragraph likha hai, cursor se door, alag font me.'), P(), odd('Plugin ka doosra paragraph.')], False)
        yield from until(lambda: all(p['font'] != 'Verdana' for p in d.dump())); yield from settled(); uniform(d, 'plugin ne ' + where + ' likha'); k, x = d.main.at(d.sel.s); check('cursor wahin', d.main.paras[k].text.startswith('Doosra') and x == at == 5, (k, x, at))
    # the plugin puts its work into one step for Ctrl+Z. That is not ours to end, nor to begin another in
    if V > 12: UndoRecord().StartCustomRecord('Plugin')
    u.click(d.main.end - 1); yield from u.paste([odd('Plugin ke kaam ke beech me paste kiya hua text.'), odd('Aur ek.')]); yield from until(lambda: all(p['font'] != 'Verdana' for p in d.dump())); yield from settled()
    uniform(d, 'plugin ke kaam ke beech')
    if V > 12: check('plugin ka step chalta raha', UndoRecord.doc is d and UndoRecord.name == 'Plugin', UndoRecord.name); UndoRecord().EndCustomRecord()
    # Page Setter was stopped in the middle of its work, and starts again
    app.updating = False
    if V > 12: UndoRecord().StartCustomRecord('Page Setter')
    # Microsoft 365 puts a new document into OneDrive by itself: from the start, or in the same moment as a paste
    o = Doc('Document (3).docx', cloud, new=True); opened(o); yield from until(lambda: page(o)); yield from settled(); check('OneDrive ka naya document: page set', page(o) and o.saved and o.undo == 0, (o.page, o.saved, o.undo))
    check('adhoora chhoota kaam band hua', app.updating and not UndoRecord.doc, (app.updating, UndoRecord.name)); close(o)
    e = Doc('Document2', new=True); x = opened(e); yield from until(lambda: page(e)); yield 0.8; n = copies()
    yield from x.line('Naya document'); yield 1.2; yield from x.paste([odd('Paste karte hi Word ne document ko OneDrive me save kar diya.'), P(), odd('Naam bhi badal gaya.')]); e.name = 'Naya document.docx'; e.path = cloud
    yield from until(lambda: all(p['font'] != 'Verdana' for p in e.dump())); yield from settled(); uniform(e, 'OneDrive me naam badalte samay paste'); check('ise purani file nahi samjha', copies() == n, (n, copies())); close(e)
    l = Doc('Letterhead.docx', cloud); l.head.paras = [P('Sharma and Sons')]; opened(l); yield from until(lambda: seen('Letterhead.docx')); yield 1; check('khali letterhead ko chheda nahi', l.page['PageWidth'] == 612.0 and l.undo == 0, l.page); close(l)
    app.version = '11.0'; yield from until(lambda: seen('Yeh Word purana hai')); check('Word 2003: bataya', seen('Yeh Word purana hai') and seen('Word 2007'), shown()); app.version = VERSION
run(story(), 150); finish()
log = home + r'\log.txt'; log = [l for l in open(log, encoding='utf-8-sig') if l[:2] == '20' and 'no access' not in l and ' Page Setter ' not in l] if os.path.exists(log) else []; check('koi galti log me nahi', not log, log)          # "no access": the moment when a window opens or closes
