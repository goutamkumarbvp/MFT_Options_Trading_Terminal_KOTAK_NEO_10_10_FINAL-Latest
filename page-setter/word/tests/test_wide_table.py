from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
def table():
    t = Table_(8); cells = []
    for r in range(3):
        for c in range(8): cells.append(P(f'c{r}{c}', cell=(t, r, c), f=dict(Name='Arial', Size=14.0), mark='\a'))
        cells.append(P(cell=(t, r, -1), mark='\a'))
    return [P('Mahine ka kharch', f=dict(Name='Arial', Size=14.0)), *cells, P()]
def cells(d):
    c = [p for p in d.dump() if p['cell'] and p['text']]
    return check('table poori chaudai, chhota font', all(p['size'] == 9.5 and p['font'] == 'Times New Roman' for p in c) and all(p.cell[0].pw == (2, 100) for p in d.main.paras if p.cell), c[:2])
def story():
    yield from ready(4); yield from u.paste(table())
    yield from until(lambda: d.page['Orientation'] == 1); yield from settled(4)
    g = d.page; check('8 column: page landscape, charon margin 2.54 cm', g['Orientation'] == 1 and abs(g['PageWidth'] - 841.9) < .1 and abs(g['PageHeight'] - 595.3) < .1 and all(abs(g[k] - 72) < .1 for k in ('TopMargin', 'BottomMargin', 'LeftMargin', 'RightMargin')), g)
    cells(d); u.click(d.main.end - 1); yield from u.line('Table ke neeche likha.'); yield 1.5; yield from settled()
    show(d); uniform(d, 'landscape page')
    # the user goes on below the table while its page is still being set
    e = Doc('Document2'); app.show(e); v = User(e); yield from until(lambda: page(e)); yield 0.6; yield from v.paste(table())
    yield from until(lambda: e.page['Orientation'] == 1); yield 0.3; v.click(e.main.end - 1); yield from v.line('Turant neeche likha.', 40); yield 1.5; yield from settled(4)
    cells(e); uniform(e, 'set hote-hote likha'); check('likha hua sahi jagah', [p['text'] for p in e.dump()][-2:] == ['Turant neeche likha.', ''], e.dump()[-3:])
run(story(), 50); finish()
