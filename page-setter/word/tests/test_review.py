# The AI looks for mistakes too; and when the check has to wait, or is not wanted.
from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
def texts(x=d): return [p['text'] for p in x.dump()]
hindi = 'उसके घर में दो कमरे है और एक आँगन हैं।'
def story():
    yield from ready(4); yield from window(); app.front(d); yield 0.5
    yield from u.paste([P('He goes to school every day.'), P('Yesterday I go to the market because my mother needs some vegetable.'), P('Yeh teesri line bilkul theek hai.'), P(hindi), P()]); yield from settled(3)
    click('Galtiyan dekho'); yield from until(found); yield 0.5; before = texts(); press('AI se bhi'); yield from until(asked)
    q = asked()[0]['q']; check('AI ko numbered paragraphs gaye', q.startswith('Correct the spelling and grammar') and q.endswith('\n[1] He goes to school every day.\n[2] ' + before[1] + '\n[3] ' + before[2] + '\n[4] ' + hindi), q)
    yield 0.4; check('steps: list me aayenge', seen('3. AI ke sujhaav galtiyon ki list me aa jayenge.'), news()); yield 0.8; check('jawab se pehle Word waisa hi', texts() == before, texts())
    yield from until(lambda: any('AI ka sujhaav' in r[3] for r in rows())); r = [x for x in rows() if 'AI' in x[3]]; print(rows())
    check('AI ke sujhaav list me', [x[1:3] for x in r] == [['go', 'went'], ['needs', 'needed'], ['vegetable', 'vegetables'], ['है', 'हैं'], ['हैं', 'है']] and all(x[0] for x in r), rows()); check('Word saamne, nishan hata', front() == 'OpusApp' and not d.main.marks and not seen('Intezaar band karo'), (front(), d.main.marks))
    press('Tick wali'); yield from until(lambda: seen('galtiyan theek ho gayi')); t = texts(); check('AI ke sujhaav lage', t[1] == 'Yesterday I went to the market because my mother needed some vegetables.' and t[3] == 'उसके घर में दो कमरे हैं और एक आँगन है।' and t[0] == before[0] and t[2] == before[2], t); uniform(d, 'AI ke baad')
    yield 1; press('AI se bhi'); yield from until(lambda: seen('AI yeh sab jaanch chuka hai')); check('dobara wahi paragraph nahi bheje', seen('AI yeh sab jaanch chuka hai') and len(asked()) == 1, news())
    # a word that is still being written is no mistake yet
    app.front(d); u.click(d.main.end - 1); yield from u.type('Please send the accomodat', 30); yield 2.6; check('adhoora shabd galti nahi', wrong() == [], rows())
    yield from until(lambda: wrong() == ['accomodat']); check('ruk jaane par galti', wrong() == ['accomodat'], rows())
    # no check while changes are tracked, in a protected document, or when it is switched off
    d.track = True; tap(); yield from until(lambda: seen('Track Changes chalu hai, isliye')); check('Track Changes: ruki', seen('Track Changes chalu hai, isliye') and wrong() == [], [c[0] for c in controls()]); d.track = False
    d.protection = 2; tap(); yield from until(lambda: seen('Protected document ki')); check('protected: nahi', seen('Protected document ki'), [c[0] for c in controls()]); d.protection = -1; tap()
    yield from until(lambda: seen('1 galti mili.')); check('wapas chalu', seen('1 galti mili.'), [c[0] for c in controls()])
    click('Likhte hi galtiyan jaancho', 8); yield from until(lambda: seen('Jaanch band hai.')); check('band kiya', seen('Jaanch band hai.') and wrong() == [], [c[0] for c in controls()])
    click('Likhte hi galtiyan jaancho', 8); yield from until(lambda: seen('1 galti mili.')); check('phir chalu kiya', seen('1 galti mili.'), [c[0] for c in controls()])
    # another document has its own list, also when a dialog opens in Word just as the list is taken
    def dialog(ob, name, kind, args):
        if name == 'Font': app.hooks.remove(dialog); Filter.on = 1
    app.hooks.append(dialog); Filter.turned = 0
    e = Doc('Doosri.docx', r'C:\Users\root\Documents'); e.main.paras = [P('He have two cars and a biger house.'), P('All is well here.', f=dict(Name='Arial'))]; app.show(e)
    yield from until(lambda: Filter.turned); yield 1.5; check('dialog khula tha: list ruki', Filter.turned > 1 and wrong() == [], (Filter.turned, rows())); Filter.on = 0
    yield from until(lambda: len(wrong()) == 2); check('doosra document, doosri list', wrong() == ['He have', 'biger'], rows()); check('purani file ko chheda nahi', texts(e) == ['He have two cars and a biger house.', 'All is well here.'] and e.saved, texts(e))
run(story(), 85); finish()
