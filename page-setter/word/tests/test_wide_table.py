from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
def story():
    yield from ready(4)
    t = Table_(8); cells = []
    for r in range(3):
        for c in range(8): cells.append(P(f'c{r}{c}', cell=(t, r, c), f=dict(Name='Arial', Size=14.0), mark='\a'))
        cells.append(P(cell=(t, r, -1), mark='\a'))
    yield from u.paste([P('Mahine ka kharch', f=dict(Name='Arial', Size=14.0)), *cells, P()])
    yield from until(lambda: d.page['Orientation'] == 1); yield 1
    g = d.page; check('8 column: page landscape, charon margin 2.54 cm', g['Orientation'] == 1 and abs(g['PageWidth'] - 841.9) < .1 and abs(g['PageHeight'] - 595.3) < .1 and all(abs(g[k] - 72) < .1 for k in ('TopMargin', 'BottomMargin', 'LeftMargin', 'RightMargin')), g)
    c = [p for p in d.dump() if p['cell'] and p['text']]; check('table poori chaudai, chhota font', all(p['size'] == 9.5 and p['font'] == 'Times New Roman' for p in c) and all(p.cell[0].pw == (2, 100) for p in d.main.paras if p.cell), c[:2])
    u.click(d.main.end - 1); yield from u.line('Table ke neeche likha.'); yield 1.5
    show(d); uniform(d, 'landscape page')
run(story(), 50); finish()
