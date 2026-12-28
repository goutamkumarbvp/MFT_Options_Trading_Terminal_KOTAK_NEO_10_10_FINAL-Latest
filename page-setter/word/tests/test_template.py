"""Templates of the user's own: made of a file with a letterhead in its header, or typed into its text ("typed"), chosen, used, changed ("more"), taken away."""
from user import *
app.windows()
exe = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter\PageSetter.exe'); docs = os.path.expandvars(r'%USERPROFILE%\Documents'); os.makedirs(docs, exist_ok=True)
long = 'Yeh letter ka paragraph hai jisme poori baat likhi jati hai, isliye yeh ek line se lamba hai aur agli line tak jata hai.'

def p(text, align=0, left=0.0, first=0.0, size=11.0, **f): return P(text, d=dict(Alignment=align, LeftIndent=left, FirstLineIndent=first, SpaceAfter=0.0, Line=12.0), f=dict(Name='Cambria', Size=size, **f))
def head(): return [p('ABC PUBLIC SCHOOL', 1, size=20.0, Bold=-1, Color=0x800000), p('Gandhi Nagar, Patna - 800001', 1)]
def sample(): return [p('Ref No: ABC/12'), p('Date: 5 March 2026', 2), p(''), p('To,'), p('The Manager,'), p('State Bank, Patna'), p(''), p('Subject: Leave', 1, Bold=-1, Underline=1), p(''), p('Dear Sir,'), p(''),
                      p(long, 3, first=36.0), p(''), p(long, 3, first=36.0), p(''), p('Yours faithfully,', left=297.0), p(''), p(''), p('Ram Kumar', left=297.0, Bold=-1), p('Principal', left=297.0)]
def paper(name, typed=False, picture=False):
    """A letter in a file of the user's, with other margins than the standard."""
    f = Doc(name, docs); f.page.update(PageWidth=595.3, PageHeight=841.9, TopMargin=113.4, BottomMargin=70.9, LeftMargin=85.05, RightMargin=56.7, HeaderDistance=28.35, FooterDistance=28.35)
    f.styles[-1]['font'].update(Name='Cambria', Size=11.0); f.styles[-1]['para'].update(SpaceAfter=0.0, Line=12.0)
    if typed: f.main.paras = [*head(), p(''), *sample()]
    else: f.head.paras = head(); f.foot.paras = [p('Phone: 0612-1234567', 1, size=9.0)]; f.main.paras = sample()
    if picture: (f.main if typed else f.head).paras[0].shapes = 1               # a logo that floats beside the name
    f.save(docs + '\\' + name); return f

TITLE = 'Template ke liye Word file chunein'
def pick(name):
    """A file, in Windows' own dialog."""
    click('Word file se jodo'); yield from until(lambda: win32gui.FindWindow('#32770', TITLE) and any(c[0] == '&Open' and c[3] for c in controls(win32gui.FindWindow('#32770', TITLE)))); yield 0.8
    h = win32gui.FindWindow('#32770', TITLE); send(next(c[1] for c in controls(h) if win32gui.GetClassName(c[1]) == 'Edit'), win32con.WM_SETTEXT, 0, docs + '\\' + name); click('&Open', of=h)
    yield from until(lambda: not win32gui.FindWindow('#32770', TITLE)); yield 0.3
def text(st): return [x.text for x in st.paras]
def look(d, line):
    q = next(q for q in d.dump() if q['text'] == line); return [q[k] for k in ('font', 'size', 'align', 'left', 'first', 'bold', 'under')]
def gaps(d): return [q['before'] + q['after'] for q in d.dump() if q['text']]
def margins(d): return page(d, 113.4, 70.9, 85.05, 56.7)
usual = [('Ref No: XY/7', 0, 0.0, 0.0, 0, 0), ('Date: 1 January 2027', 2, 0.0, 0.0, 0, 0), ('To,', 0, 0.0, 0.0, 0, 0), ('The District Officer,', 0, 0.0, 0.0, 0, 0), ('Patna', 0, 0.0, 0.0, 0, 0), ('Subject: Request for a new building', 1, 0.0, 0.0, -1, 1),
         ('Respected Sir,', 0, 0.0, 0.0, 0, 0), (long, 3, 0.0, 36.0, 0, 0), (long + ' Do.', 3, 0.0, 36.0, 0, 0), ('Yours faithfully,', 0, 297.0, 0.0, 0, 0), ('Sita Devi', 0, 297.0, 0.0, -1, 0), ('Principal', 0, 297.0, 0.0, 0, 0)]
def like(d, what, lines=usual, last=0):
    """Each part of the letter looks as in the file, and has the spaces of the file above it, but no empty lines."""
    got = [(l[0], look(d, l[0])) for l in lines if any(q['text'] == l[0] for q in d.dump())]; want = [(l[0], ['Cambria', 11.0, *l[1:]]) for l in lines]
    check(what + ': har hissa template jaisa', got == want, [x for x in zip(got, want) if x[0] != x[1]] or [q['text'] for q in d.dump()])
    g = gaps(d)[-len(lines):]; w = [0.0, 13.0, 0.0, 0.0, 13.0, 13.0, 13.0, 13.0, 13.0, 25.5, 0.0]
    check(what + ': beech ki jagah template jaisi, khali line nahi', all(abs(a - b) < 0.6 for a, b in zip(g, w)) and '' not in [q['text'] for q in d.dump()][:-1], (g, w, [q['text'] for q in d.dump()]))

def story():
    yield from ready(4); yield from window()
    paper('School ka letter.docx'); yield from pick('School ka letter.docx'); yield from until(lambda: seen('jud gaya'), 15); yield 0.6
    print(news()); check('file se template bana, aur batay ki kya mila', seen("Template 'School ka letter' jud gaya") and seen('letterhead') and seen('Cambria 11'), news())
    check('wahi chuna gaya', chosen(0) == 'School ka letter' and lines(0) == ['Default (standard page)', 'School ka letter'], lines(0))
    check('khula khali page: letterhead, margin, footer', text(d.head)[:2] == [q.text for q in head()] and text(d.foot)[0] == 'Phone: 0612-1234567' and margins(d), (text(d.head), text(d.foot), d.page))
    h = d.dump(d.head); check('letterhead waisa hi dikhta hai', [(q['font'], q['size'], q['align'], q['bold'], q['color'], q['after']) for q in h[:2]] == [('Cambria', 20.0, 1, -1, 0x800000, 0.0), ('Cambria', 11.0, 1, 0, AUTO, 0.0)], h)
    check('khali page: undo saaf, save ka sawal nahi', d.saved and d.undo == 0 and not app.hidden, (d.saved, d.undo, app.hidden))
    # by hand
    app.front(d); yield 0.4
    for l in usual: yield from u.line(l[0], 60)
    yield 1.6; yield from settled(); show(d); like(d, 'haath se likha')
    # pasted, from a page with other fonts and with empty lines
    e = Doc('Document2'); app.show(e); v = User(e); yield from until(lambda: text(e.head)[0] != ''); check('naya document: apne aap letterhead', text(e.head)[:2] == [q.text for q in head()] and margins(e), text(e.head)); yield 0.6
    odd = [P(x, f=dict(Name='Verdana', Size=9.0, Color=0x0000FF), d=dict(SpaceAfter=20.0, Line=30.0)) for l in usual for x in (l[0], '')]; yield from v.paste(odd); yield from until(lambda: seen('Naya text set')); yield from settled(4)
    show(e); like(e, 'paste'); check('paste: ek Ctrl+Z me wapas', once(e), (e.undo, e.empty)); check('paste: rang hata', all(q['color'] == AUTO for q in e.dump() if q['text']), e.dump())
    # from an AI, whose letters have a heading, bold words and empty places to fill in
    f = Doc('Document3'); app.show(f); w = User(f); yield from until(lambda: text(f.head)[0] != ''); yield 0.6
    yield from w.line('/gpt avedan patra likho'); yield from until(lambda: any('Yours' in t for t in text(f.main))); yield from settled(6); show(f)
    check('AI ka letter: har hissa template jaisa', [look(f, l)[2:] for l in ('Date: [Date]', 'The Manager', 'Subject: Leave for two days', 'Dear Sir,', 'Yours faithfully,', '[Your Name]')] == [[2, 0.0, 0.0, 0, 0], [0, 0.0, 0.0, 0, 0], [1, 0.0, 0.0, -1, 1], [0, 0.0, 0.0, 0, 0], [0, 297.0, 0.0, 0, 0], [0, 297.0, 0.0, -1, 0]], f.dump())
    check('AI ka letter: text aur letterhead', [look(f, q['text'])[:5] for q in f.dump() if q['text'].startswith('Main do din')] == [['Cambria', 11.0, 3, 0.0, 36.0]] and text(f.head)[0] == 'ABC PUBLIC SCHOOL', f.dump())
    # the standard again: nothing of the template stays
    n = f.undo; yield from choose('Default (standard page)', 0); yield from until(lambda: seen('Poora document set')); yield from settled(4)
    show(f); uniform(f, 'wapas Default'); check('wapas Default: letterhead hata, standard margin, page number', text(f.head) == [''] and page(f) and 'Page 1 of 1' in text(f.foot)[0], (text(f.head), text(f.foot), f.page))
    check('wapas Default: bold, underline, indent hate', all(q['under'] == 0 and q['first'] == 0 and (q['bold'] == 0 or q['style'] in ('Title', 'Heading 1')) and q['align'] in (0, 1, 3) for q in f.dump() if q['text']), f.dump()); check('ek Ctrl+Z me wapas', once(f, n), (n, f.undo, f.empty))
    # another document keeps its template; a new one has the standard now
    app.front(e); yield from until(lambda: chosen(0) == 'School ka letter'); check('doosra letter apne template me raha', chosen(0) == 'School ka letter' and margins(e), (chosen(0), e.page))
    g = Doc('Document4'); app.show(g); yield from until(lambda: page(g)); yield 0.6; check('Default chuna: naya page standard', page(g) and text(g.head) == [''] and 'Page 1 of 1' in text(g.foot)[0] and chosen(0) == 'Default (standard page)', (g.page, text(g.head), chosen(0)))
    yield from choose('School ka letter', 0); yield from until(lambda: text(g.foot)[0][:5] == 'Phone'); check('khule khali page par template chuna: turant laga', text(g.head)[:2] == [q.text for q in head()] and margins(g) and text(g.foot)[0] == 'Phone: 0612-1234567', (text(g.head), text(g.foot)))
    # the program starts again
    q = subprocess.Popen([exe, 'quit'], **NONE); yield from until(lambda: q.poll() is not None); subprocess.Popen([exe, 'quiet'], **NONE); k = Doc('Document5'); app.show(k); yield from until(lambda: text(k.head)[0] != '', 15)
    check('Page Setter dobara chala: template yaad raha', text(k.head)[:2] == [q.text for q in head()] and margins(k), text(k.head))
    app.front(e); yield 1.5; before = e.dump(); v.click(e.main.end - 1); yield 0.6; yield from v.line('Copy to:', 40); yield from v.line('1. Head office', 40); yield 1.5; yield from settled(); check('purane letter me aage likha: baaki waisa hi', e.dump()[:11] == before[:11], [(k, a[k], b[k]) for a, b in zip(before, e.dump()[:11]) for k in a if a[k] != b[k]]); check('naya hissa bhi set', [q['after'] for q in e.dump() if q['text'] == 'Principal'] == [13.0], e.dump()[-4:])

def typed():
    """The letterhead stands in the text of the file; own headers, the open document as a template, a new letter, and away with it."""
    yield from ready(4); yield from window()
    paper('Office.docx', typed=True, picture=True); yield from pick('Office.docx'); yield from until(lambda: seen('jud gaya'), 15); yield 0.8
    check('text me likha letterhead mila', seen('letterhead'), news()); check('khali page: pehle page ke header me aaya', d.page['DifferentFirstPageHeaderFooter'] == -1 and [t for t in text(d.head1) if t][:2] == [q.text for q in head()] and text(d.main) == [''], (d.page, text(d.head1)))
    check('logo bhi aaya', sum(q.shapes for q in d.head1.paras) == 1 and not seen('photo nahi aa payi'), [q.shapes for q in d.head1.paras])
    app.front(d); yield 0.4
    for l in usual: yield from u.line(l[0], 60)
    yield 1.6; yield from settled(); like(d, 'letterhead ke neeche likha')
    # a new letter with all that is in the file
    click('Is template ka naya letter'); yield from until(lambda: app.docs[0] is not d, 15); yield 1.5; e = app.docs[0]
    check('naya letter: file ka sab kuch', text(e.main) == [q.text for q in head()] + [''] + [q.text for q in sample()] and e.path == '' and margins(e), text(e.main)); check('naya letter: letterhead do baar nahi', not any(text(e.head1)) and front() == 'OpusApp', text(e.head1))
    v = User(e); i = text(e.main).index('State Bank, Patna'); v.click(e.main.start(i), e.main.start(i) + 17); v.put('Punjab Bank, Gaya'); yield from v.enter(); yield 1.6; yield from settled(); check('naya letter me badla: letterhead waisa hi', text(e.main)[:2] == [q.text for q in head()] and e.dump()[0]['size'] == 20.0 and look(e, 'Punjab Bank, Gaya')[:3] == ['Cambria', 11.0, 0], e.dump()[:8])
    # a file with a header of its own keeps it
    f = Doc('Mera.docx', docs); f.head.paras = [P('Meri dukaan')]; f.main.paras = [P(l[0], f=dict(Name='Arial', Size=10.0)) for l in usual] + [P()]; app.show(f); yield from settled(4); yield from until(lambda: seen('Mera.docx'))
    check('purani file apne aap nahi badli', f.undo == 0 and f.dump()[0]['font'] == 'Arial', f.dump()[0]); click('Abhi set karo'); yield from until(lambda: seen('Poora document template')); yield from settled(4)
    like(f, 'purani file, Abhi set karo'); check('apna header raha, aur bataya', text(f.head) == ['Meri dukaan'] and 'Meri dukaan' in text(f.head1) + text(f.head) and seen('apna header'), (text(f.head), text(f.head1), news())); check('purani file: ek Ctrl+Z me wapas', once(f), (f.undo, f.empty))
    # the open document as a template
    g = Doc('Document7'); g.page.update(LeftMargin=100.0); g.main.paras = [P('NOTICE', d=dict(Alignment=1), f=dict(Name='Georgia', Size=18.0, Bold=-1)), P('Date: 5 March 2026', d=dict(Alignment=2), f=dict(Name='Georgia', Size=13.0)), P(long, f=dict(Name='Georgia', Size=13.0)), P('For ABC School,', d=dict(Alignment=2), f=dict(Name='Georgia', Size=13.0))]
    g.notes = {}; g.saved = False; f2 = [x.clone() for x in g.main.paras]; click('Likhte aur paste karte hi apne aap set karo', 8); yield 0.5; app.show(g); yield from settled(4); n = g.undo
    click('Khule document se jodo'); yield from until(lambda: seen('jud gaya'), 15); yield 0.8; print(news())
    check('khula document template bana', chosen(0) == 'NOTICE' and lines(0) == ['Default (standard page)', 'NOTICE', 'Office'], lines(0)); check('khula document khud nahi badla', g.undo == n and g.dump()[0]['font'] == 'Georgia', (n, g.undo))
    click('Likhte aur paste karte hi apne aap set karo', 8); yield 0.5; h = Doc('Document8'); app.show(h); yield from until(lambda: abs(h.page['LeftMargin'] - 100) < 0.1); yield 0.6; w = User(h); yield from w.line('NOTICE', 40); yield from w.line('Date: 1/1/2027', 40); yield from w.line(long, 80); yield 1.6; yield from settled()
    show(h); check('usse naya: title, date, text', [look(h, t)[:3] for t in ('NOTICE', 'Date: 1/1/2027', long)] == [['Georgia', 18.0, 1], ['Georgia', 13.0, 2], ['Georgia', 13.0, 0]], h.dump())
    # margins typed in the window belong to the template that is shown
    yield from into('Baayein', 14); keys('4'); yield 0.3; app.front(h); yield from until(lambda: abs(h.page['LeftMargin'] - 113.4) < 0.1); check('margin haath se: isi template me', abs(h.page['LeftMargin'] - 113.4) < 0.1, h.page); yield from choose('Office', 0); yield 1; check('doosre template ki margin wahi', abs(h.page['LeftMargin'] - 85.05) < 0.1, h.page); yield from choose('NOTICE', 0); yield from until(lambda: abs(h.page['LeftMargin'] - 113.4) < 0.1); check('margin yaad rahi', abs(h.page['LeftMargin'] - 113.4) < 0.1, h.page); yield from settled(6)
    # chosen while Page Setter is just looking at Word: the old name does not come back in the list, not even for a moment
    names = []
    def down(ob, name, kind, args):
        if (ob.T, name) == ('Window', 'Document'): app.hooks.remove(down); send(box(0, True), 0x100, 0x28, 0); names.append(chosen(0))
    app.hooks.append(down); yield from until(lambda: names)
    for i in range(20): names.append(chosen(0)); yield 0.08
    check('chunte hi: list me wahi naam raha', set(names) == {'Office'}, names); yield from settled(6); yield from choose('NOTICE', 0); yield from until(lambda: abs(h.page['LeftMargin'] - 113.4) < 0.1); yield from settled(6)
    # taken away
    before = h.dump(); n = h.undo; click('Hatao'); yield from until(lambda: win32gui.FindWindow('#32770', 'Page Setter')); yield 0.4; q = win32gui.FindWindow('#32770', 'Page Setter'); click('&Yes', of=q); yield from until(lambda: seen('hata diya')); yield 1.2
    check('template hataya', chosen(0) == 'Default (standard page)' and lines(0) == ['Default (standard page)', 'Office'], lines(0)); check('usse bana letter waisa hi', h.dump() == before and h.undo == n, h.undo)
    app.front(h); yield 0.5; w.click(h.main.end - 1); yield from w.line('Aage ki line, jo hatane ke baad likhi.', 40); yield 1.5; yield from settled(); check('hatane ke baad likha: letter nahi badla', h.dump()[:3] == before[:3], h.dump()); check('bataya', seen('ab nahi hai'), news())

def more():
    """A certificate on a page on its side, in colour: back to the standard, taken away while its page is still empty, and the same file once more."""
    f = paper('Certificate.docx'); f.page.update(Orientation=1, PageWidth=841.9, PageHeight=595.3); wide = lambda d: d.page['Orientation'] == 1 and abs(d.page['PageWidth'] - 841.9) < 0.1 and margins_only(d, 113.4, 70.9, 85.05, 56.7)
    def margins_only(d, *m): return all(abs(d.page[k] - x) < 0.1 for k, x in zip(('TopMargin', 'BottomMargin', 'LeftMargin', 'RightMargin'), m))
    f.main.paras = [p('Certificate', 1, size=24.0, Bold=-1, Color=0x0000C0), p('Date: 5 March 2026', 2, Color=0x800000), p(long, 3, Color=0x800000), p(long, 3, Color=0x800000)]; f.save(docs + '\\Certificate.docx')
    yield from ready(4); yield from window(); yield from pick('Certificate.docx'); yield from until(lambda: seen('jud gaya'), 15); yield 0.8; check('aada page aur rang', wide(d) and text(d.head)[0] == 'ABC PUBLIC SCHOOL', (d.page, text(d.head)))
    app.front(d); yield 0.4
    for l in ('Certificate', 'Date: 1 January 2027', long): yield from u.line(l, 60)
    yield from until(lambda: d.dump()[1]['align'] == 2); yield from settled(4)
    check('likha hua: title, date, text file jaise, rang bhi', [(q['font'], q['size'], q['bold'], q['align'], q['color']) for q in d.dump()[:3]] == [('Cambria', 24.0, -1, 1, 0x0000C0), ('Cambria', 11.0, 0, 2, 0x800000), ('Cambria', 11.0, 0, 3, 0x800000)], d.dump()); n = d.undo
    yield from choose('Default (standard page)', 0); yield from until(lambda: seen('Poora document set')); yield from settled(4); show(d)
    check('wapas Default: page seedha, margin standard', page(d) and d.page['Orientation'] == 0, d.page); check('wapas Default: rang aur letterhead hata', all(q['color'] == AUTO for q in d.dump() if q['text']) and text(d.head) == [''], d.dump()); uniform(d, 'wapas Default'); check('ek Ctrl+Z me wapas', once(d, n), (n, d.undo))
    # a page that is still empty does not keep a template that is not there any more
    e = Doc('Document2'); app.show(e); yield from until(lambda: page(e)); yield 0.6; yield from choose('Certificate', 0); yield from until(lambda: text(e.head)[0] != ''); check('khule khali page par laga', wide(e), e.page); yield 0.6
    click('Hatao'); yield from until(lambda: win32gui.FindWindow('#32770', 'Page Setter')); yield 0.4; click('&Yes', of=win32gui.FindWindow('#32770', 'Page Setter')); yield from until(lambda: page(e) and text(e.head) == ['']); yield 0.6
    check('template hataya: khali page wapas standard', page(e) and e.page['Orientation'] == 0 and text(e.head) == [''] and 'Page 1 of 1' in text(e.foot)[0] and lines(0) == ['Default (standard page)'], (e.page, text(e.head), text(e.foot), lines(0))); check('khali page: undo saaf, save ka sawal nahi', e.saved and e.undo == 0, (e.saved, e.undo))
    # the same file, then again after the user has changed it
    yield from pick('Certificate.docx'); yield from until(lambda: seen('jud gaya'), 15); yield 0.8; f.page.update(LeftMargin=141.75); f.save(docs + '\\Certificate.docx'); yield from pick('Certificate.docx'); yield from until(lambda: seen('pehle se tha'), 15); yield 0.8; print(news())
    check('wahi file dobara: ek hi template, nayi file jaisa', seen("Template 'Certificate' pehle se tha, ab is file jaisa ho gaya") and lines(0) == ['Default (standard page)', 'Certificate'] and margins_only(e, 113.4, 70.9, 141.75, 56.7), (news(), lines(0), e.page))

WHAT = os.environ.get('PS_DATA', ''); d = Doc('Document1'); app.show(d); u = User(d)
check('poora hua', run(typed() if 'typed' in WHAT else more() if 'more' in WHAT else story(), 150)); finish()
