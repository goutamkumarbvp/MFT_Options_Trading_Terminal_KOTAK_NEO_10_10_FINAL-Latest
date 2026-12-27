# How fast it is, and how little Word is asked: each question to Word takes its time, much more in a long document. The limits are about a third above what it needs.
from user import *
app.windows(); random.seed(5)
WEB = dict(Name='Verdana', Size=9.0)
TEXT = 'Yeh ek paragraph hai jisme project ke baare me likha gaya hai aur yeh do ya teen line tak chalta hai taaki asli lage. '
d = Doc('Document1'); app.show(d); u = User(d)
def page_from_the_web(n):
    """Headings, text, lists, a table now and then."""
    out = []; k = 0
    while len(out) < n:
        k += 1; out += [P(f'{k}. Vishay {k}', f=WEB), P(f=WEB)] + [P(TEXT * (1 + (k + j) % 3), f=WEB, d=dict(SpaceAfter=0.0, Alignment=0)) for j in range(4)]
        if k % 3 == 0: out += [P(f'bindu {k}.{j}', style=-180, lst=(str(k), 0, 'bullet'), f=WEB) for j in range(5)]
        if k % 5 == 0:
            t = Table_(3)
            for r in range(4): out += [P(f'khana {r}{c}', cell=(t, r, c), f=WEB, mark='\a') for c in range(3)] + [P(cell=(t, r, -1), mark='\a')]
            out.append(P(f=WEB))
    return out[:n] if not out[n - 1].cell else out
def font(doc, p): return doc.look(p, p.chars[-1] if p.chars else p.mark, 'Name')
def timed(what, cond, limit, most, act=None):
    """Does something, waits until it is set, and compares the time and the number of questions."""
    calls.clear(); t = time.time()
    if act: act()
    while not cond() and time.time() - t < most + 20: yield 0
    took = time.time() - t; n = sum(calls.values()); seconds.append(took); asked_.append(n)
    if what: check(f'{what}: {took:.2f} s, Word se {n} sawal', cond() and took < most and n <= limit, (most, limit))
seconds, asked_ = [], []
def story():
    yield from ready(4); yield from window(); app.front(d); yield 2.5
    calls.clear(); yield 4; n = sum(calls.values()) / 4; check(f'kuch na karne par: Word se {n:.0f} sawal har second', n < 18, dict(calls))
    for k in range(5):
        for c in f'Yeh line {k} likhi gayi hai aur iska font alag hai.': u.put(c, dict(WEB)); tap(); yield random.uniform(0.6, 1.4) / 14
        i = d.main.at(u.sel.s)[0]; yield from timed('', lambda: font(d, d.main.paras[i]) == 'Times New Roman', 0, 5, lambda: (u.put('\r', dict(WEB)), tap(0x0D)))
    t, n = sorted(seconds)[2], sorted(asked_)[2]; check(f'Enter ke baad line set: {t:.2f} s, Word se {n} sawal', t < 0.7 and n < 125, (seconds, asked_))
    seconds.clear(); asked_.clear()
    for k in range(3):
        yield 1.8; u.key('ctrl', 'v'); yield from u.paste([P(f'Paste {k} ki line {j}: ' + TEXT, f=WEB) for j in range(5)]); p = next(q for q in reversed(d.main.paras) if q.chars)
        yield from timed('', lambda: font(d, p) == 'Times New Roman', 0, 5)
    t, n = sorted(seconds)[1], sorted(asked_)[1]; check(f'Ctrl+V ke baad 5 paragraph set: {t:.2f} s, Word se {n} sawal', t < 0.9 and n < 170, (seconds, asked_))
    b = Doc('Document2'); app.show(b); yield 2.5; v = User(b); u.key('ctrl', 'v'); yield from v.paste(page_from_the_web(200)); p = next(q for q in reversed(b.main.paras) if q.chars and not q.cell)
    yield from timed('200 paragraph ka paste', lambda: font(b, p) == 'Times New Roman' and app.updating, 2300, 15); yield from settled(4); uniform(b, '200 paragraph')
    for q in b.main.paras:
        if not q.cell: q.d['SpaceAfter'] = 3.0; q.d['Line'] = 14.0; q.d['Rule'] = 5
    yield from timed('200 paragraph button se', lambda: b.form(p, 'SpaceAfter') == 8.0 and app.updating, 2600, 15, lambda: click('Abhi set karo')); yield from settled(3); uniform(b, 'button ke baad')
run(story(), 85); finish()
