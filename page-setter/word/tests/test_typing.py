from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
long = 'Yeh ek lamba paragraph hai jo bina ruke likha ja raha hai, aur likhne wala kabhi nahi rukta.'
def texts(): return [p['text'] for p in d.dump()]
def story():
    yield from ready(4)
    # someone who never stops: everything above the line being written is set while the writing goes on
    yield from u.line('Mera Lekh', 14)
    for k in range(2): yield from u.line(long, 22)
    t = d.dump(); yield from u.type('chalta hi raha', 14); a = d.dump()
    check('bina ruke likhte hue bhi title bana', a[0]['style'] == 'Title', a[0]); check('cursor ki line ko chheda nahi', a[-1]['text'] == 'chalta hi raha')
    yield from u.enter(); yield 1.3; uniform(d, 'bina ruke likhna'); check('Ctrl+Z me sirf heading, baaki lines me kuch badalna nahi tha', d.undo == 1 and not d.empty, (d.undo, d.empty))
    # a paste, then Ctrl+Z several times: it stays taken back
    n = d.main.end; at = d.sel.s
    yield from u.paste([P('Pehla paste kiya hua paragraph, web page ke font me.', f=dict(Name='Verdana', Size=9.0)), P(), P(), P('Doosra paste kiya hua paragraph.', f=dict(Name='Verdana', Size=9.0))])
    yield from settled(4); uniform(d, 'paste'); check('khali lines hati', d.main.end == n + 53 + 33, (n, d.main.end))
    i = texts().index('Doosra paste kiya hua paragraph.')
    for k in range(2):
        u.key('ctrl', 'z'); pos = d.main.start(i); d.main.insert_paras(pos, [P(f=dict(Name='Verdana', Size=9.0))], False); u.click(pos); yield 0.7
    u.key('ctrl', 'z')
    for q in d.main.paras[i - 1:i + 3]: q.d = dict(SpaceAfter=0.0); q.style = -1; [c[1].update(Name='Verdana', Size=9.0) for c in q.chars]
    u.click(0); yield 2
    a = d.dump()[i - 1]; check('Ctrl+Z ke baad wapas nahi badla', texts()[i:i + 2] == ['', ''] and a['font'] == 'Verdana' and a['after'] == 0.0, (texts()[i - 1:i + 3], a))
    u.key('ctrl', 'z'); s = d.main.start(i - 1); d.main.delete(s, d.main.end - 1); u.click(d.main.end - 1); yield 1.2                     # the paste itself is taken back
    yield from u.line('Ctrl+Z ke baad naya likha.'); yield 1.4; uniform(d, 'Ctrl+Z ke baad likhna')
    # a table drawn from the ribbon, with the cursor in its first cell
    t = Table_(3); rows = []
    for r in range(3): rows += [P(cell=(t, r, c), mark='\a', d=dict(SpaceAfter=8.0)) for c in range(3)] + [P(cell=(t, r, -1), mark='\a')]
    at = d.sel.s; d.main.insert_paras(at, rows, False); u.click(at); yield 1.3
    c = [p for p in d.dump() if p['cell']]; check('banayi hui table set hui', t.pw == (2, 100) and all(p['after'] == 0.0 for p in c), (t.pw, c[0]))
    # the user undoes that: it is not done again
    u.key('ctrl', 'z'); t.pw = (1, 0)
    for p in d.main.paras:
        if p.cell: p.d['SpaceAfter'] = 8.0
    yield 1.6; check('table ka Ctrl+Z bhi tika', t.pw == (1, 0))
    yield from u.type('Naam'); yield 1.2; check('cell me likhne par set', t.pw == (2, 100))
    # text pasted into a cell
    q = d.main.paras[d.main.at(d.sel.s)[0]]; u.put(' cell me paste kiya hua lamba text jo alag font me hai', dict(Name='Arial', Size=8.0, Color=0x0000FF)); yield 1.4
    p = [p for p in d.dump() if p['text'].startswith('Naam')][0]; check('cell me paste bhi set', (p['font'], p['size'], p['color']) == ('Times New Roman', 12.0, AUTO), p)
    # writing on right below the table
    u.click(d.main.end - 1); yield 0.7; yield from u.line('Table ke theek neeche likha.'); yield 1.4; uniform(d, 'table ke neeche'); show(d)
run(story(), 75); finish()
