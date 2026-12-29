"""The window beside the page as a copilot: talk that stays there, an answer that is written again, changed or taken back, and the AI that changes the page itself.
With "local" as data the AI is one on this computer, and there is no browser."""
from user import *
app.windows()
DOC = ['Bikri ki report', 'Is saal bikri badhi hai.', 'Yeh line galat likha hai.', 'Yeh faltu line hai.', 'Ant me dhanyavaad.']
MANY = ['%d. Yeh baat number %d hai.\n' % (i, i) for i in range(1, 41)]
answers({'lambi baat': [copy(''.join(MANY), 1)], 'What we have said before': [copy('Dilli me, **1911** se.', 1)],                                    # the question after the first one
         'You change a Word document': [copy('[3] Yeh line sahi likhi hai.\n[4x]\n[5+] ## Agla kadam\n[5+] Nayi team banayi jayegi.\n[99] kuch nahi', 1)],
         'Write another version': [copy('Doosra roop: phool sundar hain.', 1)], 'about half as long': [copy('Phool.', 1)],
         'saaransh': [copy('- Bikri **badhi**\n- Team banegi', 1)], 'phoolon par': [copy('Phool bahut sundar hote hain.', 1)]})
if LOCAL: fakeai.SAYS['lambi baat'] = [y for x in MANY for y in (x, 0.1)]
def press(text, t):
    """Presses a button that long. All places where it stood meanwhile."""
    place = lambda: [r for x, h, r, v in controls(window_()) if x == text and v]; r = next(r for x, h, r, v in controls(window_(), True) if x == text and v)
    still((r[0] + r[2]) // 2, (r[1] + r[3]) // 2); win32api.mouse_event(2, 0, 0, 0, 0); yield 0.3; seen = place()                # what had begun before the press may still move it
    for i in range(int(10 * t)): yield 0.1; seen += [x for x in place() if x not in seen]
    win32api.mouse_event(4, 0, 0, 0, 0); return seen
def scrolled(h):
    try: return win32gui.GetScrollInfo(h, 1)
    except win32gui.error: return 'not told'                                    # Wine tells it only to the program itself
def story():
    d = Doc('Report.docx', r'C:\Data'); d.main.paras = [P(x) for x in DOC]; d.steps = []; yield from desktop(); app.show(d); u = User(d); yield from ai(); app.front(d); yield from until(window_, 25); yield 1; texts = lambda: [p['text'] for p in d.dump()]
    t = [x[0] for x in controls(window_()) if x[3]]; check('teen tareeke, aur sujhaav', all(x in t for x in ('Page me likho (chuna hua)', 'Page me likho', 'Baat karo', 'Page badlo')) or all(x in t for x in ('Page me likho', 'Baat karo', 'Page badlo', 'Saaransh', 'Page sudhaaro')), t)
    # talk: nothing goes into the page, and the next question knows of the one before
    was = d.dump(); yield from press_('Saaransh'); yield from until(asked, 12); q = asked()[-1]; check('saaransh: page saath gaya, par link me nahi', 'The document that is open:\nBikri ki report' in q['q'] and 'report' not in q['url'], q)
    yield from until(lambda: said('Bikri badhi')); check('jawab box me, saaf', said('• Bikri badhi\n• Team banegi'), say()); check('page waisa hi', d.dump() == was and not d.main.marks, texts())
    yield from press_('Baat karo'); yield 0.6; yield from write('kab se'); yield from until(lambda: len(asked()) > 1, 12); q = asked()[-1]['q']; check('pichhli baat yaad', 'I: Is page ka saaransh' in q and 'You: - Bikri' in q, q); yield from until(lambda: said('1911')); check('dono baatein dikhti hain', said('kab se'.upper()) or said('kab se'), say())
    # into the page, when the user wants it
    app.front(d); u.click(d.main.start(1) + 3); yield 0.8; yield from press_('Page me daalo'); yield from until(lambda: 'Dilli me, 1911 se.' in texts()); yield from settled(); check('cursor wali line ke neeche aaya', texts()[1:3] == [DOC[1], 'Dilli me, 1911 se.'], texts()); uniform(d, 'page me daala')
    yield from press_('Hatao'); yield from until(lambda: texts() == DOC); yield from settled(); check('Hatao: page pehle jaisa', texts() == DOC, texts())
    # the AI changes the page
    yield from press_('Page badlo'); yield 0.6; n = len(asked()); yield from write('sudhaaro'); yield from until(lambda: len(asked()) > n, 12); q = asked()[-1]['q']; check('paragraph number ke saath gaye', '[1] Bikri ki report\n[2] Is saal' in q and 'What I want: ' in q, q)
    NEW = ['Bikri ki report', 'Is saal bikri badhi hai.', 'Yeh line sahi likhi hai.', 'Ant me dhanyavaad.', 'Agla kadam', 'Nayi team banayi jayegi.']; yield from until(lambda: texts()[:6] == NEW); yield from settled(); check('AI ne page khud badla', texts() == NEW, texts())
    p = {x['text']: x['style'] for x in d.dump()}; check('nayi heading, naya paragraph', p.get('Agla kadam', '').startswith('Heading') and p.get('Nayi team banayi jayegi.') == 'Normal', p); uniform(d, 'badla hua page')
    yield from until(window_); check('kya badla, dikhta hai', said('Badla: Yeh line sahi') and said('Hataya: Yeh faltu') and said('Joda: Agla kadam'), say())
    yield from press_('Hatao'); yield from until(lambda: texts() == DOC); yield from settled(); check('sab ek saath wapas', texts() == DOC, texts())
    # a draft: again, another way, back and forth, away
    yield from press_('Page me likho'); yield 0.6; app.front(d); u.click(d.main.end - 1); yield from u.enter(); yield 1; base = texts(); yield from until(window_); yield from write('phoolon par'); yield from until(lambda: any('bahut sundar' in x for x in texts()), 15); yield from settled(); full = lambda: [x for x in texts() if x and x not in DOC]
    check('draft aaya', full() == ['Phool bahut sundar hote hain.'], texts()); n = len(asked()); yield from press_('Dobara likho'); yield from until(lambda: len(asked()) > n, 12); check('purana likha saath gaya', asked()[-1]['q'].endswith('Phool bahut sundar hote hain.'), asked()[-1])
    yield from until(lambda: full() == ['Doosra roop: phool sundar hain.'], 15); yield from settled(); check('usi ki jagah doosra', full() == ['Doosra roop: phool sundar hain.'], texts()); yield from until(lambda: said('2 / 2')); check('version 2 / 2', said('2 / 2'), say())
    yield from press_('<'); yield from until(lambda: full() == ['Phool bahut sundar hote hain.']); yield from settled(); check('< : pehla wapas', full() == ['Phool bahut sundar hote hain.'] and said('1 / 2'), texts()); uniform(d, 'version')
    # written on since then: nothing of the user's is touched
    app.front(d); u.click(d.main.end - 1); yield from u.type('Meri baat'); yield 1.2; yield from until(window_); yield from press_('Hatao'); yield from until(lambda: said('likh chuke hain')); check('beech me likha: kuch nahi hataya', full() == ['Phool bahut sundar hote hain.', 'Meri baat'] or 'Meri baat' in ' '.join(full()) and 'bahut sundar' in ' '.join(full()), texts())
    # others have it open: first the list, then the change. In Word 2007 only one can have a file open: there it is changed at once
    e = Doc('Saanjha.docx', 'https://firma.sharepoint.com/x'); e.main.paras = [P(x) for x in DOC]; e.others = 1; e.steps = []; app.show(e); yield from until(window_); yield 1; et = lambda: [p['text'] for p in e.dump()]; yield from press_('Page badlo'); yield 0.6; yield from write('sudhaaro'); yield from until(lambda: window_() and said('Badlaav karo') or V < 14 and et() == NEW, 15)
    if V >= 14: check('saanjhi file: pehle poocha', et() == DOC and said('Badla: Yeh line sahi'), et()); yield from press_('Badlaav karo')
    yield from until(lambda: et() == NEW); check('haan ke baad badla' if V >= 14 else 'Word 2007: turant badla', et() == NEW, et()); yield from settled()
    # an old file without headings of Word: the one that comes from the AI does not make plain text of its title
    o = Doc('Purani.docx', r'C:\Data'); LONG = DOC[1] + ' Pichhle saal se lagbhag bees pratishat zyada, aur har mahine naye grahak jud rahe hain.'; o.main.paras = [P(DOC[0], f=dict(Size=19.0)), P(LONG), *[P(x) for x in DOC[2:]]]; o.steps = []; app.show(o); yield 2; check('phir doosri file kholi: wahi saamne rahi', win32gui.GetForegroundWindow() == o.hwnd and window_(), (front(), win32gui.GetWindowText(win32gui.GetForegroundWindow()))); yield from press_('Page badlo'); yield 0.6; yield from write('sudhaaro')
    yield from until(lambda: o.dump()[0]['style'] == 'Title', 15); yield from settled(); p = o.dump(); check('AI ki heading aayi, purani title bani rahi', [x['text'] for x in p] == [NEW[0], LONG, *NEW[2:]] and p[0]['style'] == 'Title' and p[4]['style'].startswith('Heading'), (p, news(), asked()[-1], [t for t, h, r, v in controls(window_()) if v] if window_() else 'no box')); uniform(o, 'purani file')
    # closed: the round button brings it again
    win32gui.PostMessage(window_(), win32con.WM_CLOSE, 0, 0); yield from until(dot); yield 0.5; check('band: gol button aaya, likhna nahi roka', dot() and not window_() and front() == 'OpusApp', front())
    if dot(): r = win32gui.GetWindowRect(dot()); at((r[0] + r[2]) // 2, (r[1] + r[3]) // 2, dot())
    yield from until(window_); check('gol button: box wapas', window_() and not dot(), (news(), front(), [(win32gui.GetWindowText(h), win32gui.GetWindowRect(h)) for h in tops()]))
    # a long talk: its end is to be seen. And what the user presses stays under the mouse, though the box grows, or a button beside it goes, at that moment. Some times, as Windows does not always scroll it to its end
    for again in range(4 if LOCAL else 1):
        if not again: yield from press_('Nayi baat'); yield from until(lambda: not talk(window_()))
        yield from press_('Baat karo'); yield 0.6; n = len(asked()); yield from write('lambi baat'); yield from until(lambda: len(asked()) > n, 12)
        if LOCAL: yield from until(lambda: said('3. Yeh baat')); r = yield from press('Page badlo', 1.2); yield from until(lambda: said('Page me kya badalna hai')); check('dabaya hua button wahin raha', len(r) == 1 and said('Page me kya badalna hai'), (r, say()))
        yield from until(lambda: said('40. Yeh baat'), 25); yield 1.5; h, r = next((h, r) for t, h, r, v in controls(window_()) if v and 'RICH' in cls(h).upper()); first, lines = send(h, 0xCE, 0, 0), send(h, 0xBA, 0, 0)       # EM_GETFIRSTVISIBLELINE, EM_GETLINECOUNT
        b, w, z = win32gui.GetWindowRect(window_()), win32gui.GetWindowRect(o.hwnd), win32gui.GetClientRect(h)
        check('lambi baat: jagah li, ant dikhta hai', (r[3] - r[1] > 400 or b[1] - w[1] < 70) and lines >= 41 and lines - first <= (r[3] - r[1]) / 13, (r, first, lines, scrolled(h), again, z, [(send(h, *x), send(h, 0x115, 7, 0), send(h, 0xCE, 0, 0), scrolled(h)) for x in ((5, 0, z[3] << 16 | z[2]), (5, 0, z[3] << 16 | z[2] - 1))], b, w, [(c[0][:12], c[2]) for c in controls(window_()) if c[3]]))
        send(h, 0x20A, 360 << 16, (r[1] + 20) << 16 | r[0] + 20); yield 1.5; up = send(h, 0xCE, 0, 0); check('upar scroll kiya: wahin raha', up < 41 - (r[3] - r[1]) / 13, (up, first, scrolled(h))); r = yield from press('Nayi baat', 0.8); yield from until(lambda: not talk(window_()), 4); check('Nayi baat: khali', len(r) == 1 and not talk(window_()), (r, say()))
    # the letters of an old Hindi font say nothing to an AI
    k = Doc('Kruti.docx', r'C:\Data'); k.main.paras = [P('dfhVy vkSj fgUnh', f=dict(Name='Kruti Dev 010'))]; app.show(k); yield 2; n = len(asked()); yield from press_('Saaransh'); yield from until(lambda: said('purana font')); check('Kruti Dev: bataya, AI ko nahi bheja', said('Kruti Dev jaisa purana font hai') and len(asked()) == n, (say(), asked()[n:]))
check('poora hua', run(story(), 280)); finish()
