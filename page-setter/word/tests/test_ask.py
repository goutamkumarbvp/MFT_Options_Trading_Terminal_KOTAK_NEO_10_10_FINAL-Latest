from user import *
app.windows()
app.joins = 'joins' in os.environ.get('PS_DATA', '')                            # the hard case, in what comes in from a file and in Ctrl+Z
d = Doc('Document1'); app.show(d); u = User(d)
def texts(): return [p['text'] for p in d.dump()]
def story():
    yield from ready(4)
    yield from u.line('/gpt Diwali par nibandh likho & table do'); yield from until(asked)
    check('sawal browser me khula', len(asked()) == 1 and asked()[0]['q'].startswith('Diwali par nibandh likho & table do\n'), asked())
    check('jawab se pehle Word me kuch nahi badla', texts()[0].startswith('/gpt') and 'PageSetter' in ''.join(d.main.marks), (texts(), d.main.marks))
    yield 4
    check('sawal, link aur doosre page ki copy ko jawab nahi samjha', texts()[0].startswith('/gpt'), texts())
    yield from until(lambda: front() == 'OpusApp'); yield from settled()
    show(d); check('jawab ek Ctrl+Z me wapas', once(d, app.joins), (d.undo, d.empty))
    t = texts(); x = {p['text']: p for p in d.dump()}
    check('poora jawab Word me aaya', t[0] == 'दिवाली पर निबंध' and 'मुख्य दिन' in t and 'मिठाई' in t and 'भाई दूज' in t and any('done' in s for s in t), t)
    check('/gpt line hat gayi', not any('/gpt' in s for s in t), t)
    check('heading, list, table bane', x['दिवाली पर निबंध']['style'] == 'Title' and x['मुख्य दिन']['style'] == 'Heading 1' and x['छोटी दिवाली']['list'] and x['मिठाई']['cell'], (x['दिवाली पर निबंध'], x['मुख्य दिन'], x['छोटी दिवाली']))
    uniform(d, 'jawab'); check('nishan hata', not d.main.marks, d.main.marks); check('Word saamne aaya', front() == 'OpusApp', front())
    yield from u.line('Iske baad main khud likh raha hoon.'); yield 1.3; uniform(d, 'jawab ke baad likhna')
    # any line, with Ctrl+Alt+G; the answer has no Markdown, only the copied page
    yield from u.type('yoga ke fayde batao'); yield 1; u.key('ctrl', 'alt', 'g'); yield from until(lambda: 'Yoga ke fayde' in texts()); yield from settled()
    show(d); t = texts(); x = {p['text']: p for p in d.dump()}
    check('Ctrl+Alt+G: sawal raha, jawab uske neeche', 'yoga ke fayde batao' in t and t.index('Yoga ke fayde') == t.index('yoga ke fayde batao') + 1, t)
    check('HTML jawab: list, table, code', x.get('Tanav kam hota hai', {}).get('list') and x.get('Tadasana', {}).get('cell') and 'x = 1\vy = 2' in t, t)
    uniform(d, 'doosra jawab')
    # a question in the middle of the text
    i = t.index('Iske baad main khud likh raha hoon.'); u.click(d.main.start(i)); yield 0.7
    yield from u.line('/ask chhota sawal: rajdhani?'); yield from until(lambda: 'Bharat ki rajdhani Nayi Dilli hai.' in texts()); yield from settled()
    t = texts(); i = t.index('Bharat ki rajdhani Nayi Dilli hai.'); check('beech me jawab sahi jagah', t[i + 1] == 'Iske baad main khud likh raha hoon.' and not any('/ask' in s for s in t), t)
    uniform(d, 'beech ka jawab')
    # too long for a link
    u.click(d.main.end - 1); yield 0.7; big = 'lamba ' + 'bahut lamba sawal ' * 130
    u.put('/gpt ' + big); yield 2; yield from u.enter(); yield from until(lambda: 'Lambe sawal ka jawab yeh hai.' in texts()); yield from settled()
    a = asked()[-1]; check('lamba sawal clipboard se gaya', a['url'] == 'https://chatgpt.com/' and a['q'].startswith('lamba bahut'), (a['url'], a['q'][:60]))
    check('lambe sawal ka jawab aaya', 'Lambe sawal ka jawab yeh hai.' in texts(), texts()[-3:]); uniform(d, 'ant')
    # a list that is numbered in Hindi
    yield from u.line('/gpt yatra ke kadam'); yield from until(lambda: 'घर बंद करें' in texts()); yield from settled(); x = {p['text']: p for p in d.dump()}
    check('Hindi ginti wali list', [x.get(t, {}).get('list') for t in ('टिकट बुक करें', 'सामान बाँधें', 'घर बंद करें')] == [(0, 'number')] * 3, x); uniform(d, 'Hindi ginti')
    # chosen text that is still there makes no paste of what is written elsewhere right after
    i = d.main.start(texts().index('Iske baad main khud likh raha hoon.')); u.click(i, i + 34); yield 1.2; u.click(d.main.end - 1); n = len(asked()); yield from u.line('/gpt chhota sawal'); yield from until(lambda: texts().count('Bharat ki rajdhani Nayi Dilli hai.') == 2); yield from settled()
    check('chuna hua chhodkar turant likha: sawal gaya, jawab aaya', len(asked()) == n + 1 and texts()[-2] == 'Bharat ki rajdhani Nayi Dilli hai.' and 'Iske baad main khud likh raha hoon.' in texts(), (texts()[-3:], news())); uniform(d, 'turant likha')
    # the answer stands below a line that was written before: now it is a title
    x = Doc('Document2'); app.show(x); v = User(x); yield from until(lambda: page(x)); yield 0.6
    yield from v.line('Mera Shehar'); yield from v.enter(); yield from v.enter(); yield 1; yield from v.line('/gpt shehar ke baare me ek paragraph'); yield from until(lambda: len(x.dump()[-2]['text']) > 80); yield from settled()
    check('jawab ke upar likhi line: title bani, khali lines hati', [p['style'] for p in x.dump()] == ['Title', 'Normal', 'Normal'], x.dump()); uniform(x, 'title ke neeche jawab')
    # an answer of two tables, and one more right below them: they do not become one
    v.click(x.main.end - 1); yield 0.7; two = ['Shehar', 'Rajya', '', 'Jaipur', 'Rajasthan', '', '', 'Nadi', 'Lambai', '', 'Ganga', '2525 km', '', '']; t = [p['text'] for p in x.dump()][:2]
    for n in (1, 2):
        yield from v.line('/gpt taalika ' + str(n)); yield from until(lambda: tables(x) >= 2 * n); yield from settled()
        check(f'do table ka jawab, baar {n}: sab alag', tables(x) == 2 * n and [p['text'] for p in x.dump()] == t + two * n, x.dump()); uniform(x, f'do table ka jawab, baar {n}')
run(story(), 100); finish()
