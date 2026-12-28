"""A letter on the standard page: a name in capitals below its closing is no heading, pasted or typed; a heading of an article is one."""
from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
long = 'Nivedan hai ki kal subah gyarah baje school me meeting rakhi gayi hai, kripya samay par padharne ka kasht karein.'
def styles(d, *names): return [(p['text'], p['style'], p['bold']) for p in d.dump() if p['text'] in names]
def story():
    yield from ready(4)
    web = dict(Name='Verdana', Size=9.0)
    yield from u.paste([P(t, f=web) for t in ('To,', 'The Manager,', 'State Bank, Patna', 'SUBJECT: LEAVE', 'Dear Sir,', long, 'Yours faithfully,', 'RAM KUMAR', 'Principal')]); yield from settled(4)
    show(d); uniform(d, 'letter paste kiya'); all_ = styles(d, 'SUBJECT: LEAVE', 'RAM KUMAR'); check('paste: naam aur subject heading nahi bane', [x[1] for x in all_] == ['Normal'] * 2, all_)
    e = Doc('Document2'); app.show(e); v = User(e); yield from until(lambda: page(e)); yield 0.6
    for t in ('Dear Sir,', long, 'Yours faithfully,', 'SITA DEVI', 'Principal'): yield from v.line(t, 30)
    yield from settled(4); show(e); uniform(e, 'letter likha'); x = styles(e, 'SITA DEVI'); check('likha hua: naam heading nahi bana', [a[1] for a in x] == ['Normal'], x)
    f = Doc('Document3'); app.show(f); w = User(f); yield from until(lambda: page(f)); yield 0.6
    yield from w.paste([P(t, f=web) for t in ('PARICHAY', long, 'NATEEJA', long)]); yield from settled(4); x = styles(f, 'PARICHAY', 'NATEEJA'); check('lekh ki heading ab bhi banti hai', len(x) == 2 and all(a[1] in ('Title', 'Heading 1') for a in x), x)
run(story(), 60); finish()
