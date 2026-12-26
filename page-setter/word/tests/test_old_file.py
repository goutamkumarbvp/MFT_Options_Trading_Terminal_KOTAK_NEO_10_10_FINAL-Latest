from user import *
app.windows()
d = Doc('Purani file.docx', r'C:\Users\root\Documents'); u = User(d)
long = 'Yeh ek purani file ka paragraph hai jisme pehle se kuch likha hua hai aur jiski setting alag hai. '
ps = [P('Varshik Report', style=-63), P(long * 2, d=dict(SpaceAfter=0.0)), P()]
for i in range(12): ps += [P(f'{i + 1}.1 Vibhag', f=dict(Bold=-1)), P(long * 3, d=dict(LeftIndent=20.0, Line=12.0), f=dict(Name='Arial', Size=10.0)), P()]
ps[2:2] = [P('1. Parichay\t2', style=-20), P('1.1 Vibhag\t3', style=-21, d=dict(LeftIndent=11.0))]
d.main.paras = ps + [P('Aakhri line.')]; d.page.update(LeftMargin=100.0, RightMargin=40.0); app.show(d)
before = json.dumps(d.dump())
def story():
    yield from ready(5)
    check('file kholne se kuch nahi badla', json.dumps(d.dump()) == before and d.saved and d.page['LeftMargin'] == 100.0)
    u.click(30); yield from u.type('ab'); yield 2.5
    check('chhoti galti theek karne se bhi nahi', d.page['LeftMargin'] == 100.0)
    d.track = True
    u.click(d.main.end - 1); yield from u.enter(); yield from u.type('Track changes chalu hai'); yield 2.2
    check('Track Changes me kuch nahi badla', d.page['LeftMargin'] == 100.0)
    d.track = False
    d.protection = 3; yield from u.enter(); yield from u.type('x'); yield 1.5; check('protected me kuch nahi badla', d.page['LeftMargin'] == 100.0)
    # the protection goes, and the person presses Enter, in the middle of a look
    def unlock(ob, name, kind, args):
        if name == 'ProtectionType': app.hooks.append(enter); app.hooks.remove(unlock)
    def enter(ob, name, kind, args): app.hooks.remove(enter); d.protection = -1; u.put('\r')
    app.hooks.append(unlock); yield from until(lambda: d.protection == -1); yield from u.type('Ab ek nayi line likhi'); yield 1.3
    typing = d.main.end                                                        # the change of the whole document starts now, and the person goes on typing
    yield from u.type(' aur ruke bina likhte rahe', 8); yield 6
    check('nayi line likhte hi poori file set', page(d), d.page); uniform(d, 'poori file')
    t = [p for p in d.dump() if p['style'].startswith('TOC')]; check('vishay soochi ka indent bacha', len(t) == 2 and t[1]['left'] == 11.0 and t[1]['align'] == 0 and t[1]['after'] == 8.0, t)
    x = [p for p in d.dump() if 'Vibhag' in p['text'] and '\t' not in p['text']]; check('12 heading', len(x) == 12 and all(p['style'].startswith('Heading') for p in x), x[:2])
    check('Title bana raha', d.dump()[0]['style'] == 'Title', d.dump()[0])
    i, k = d.main.at(d.sel.s); check('cursor wahin hai', d.main.paras[i].text.endswith('likhte rahe') and k == len(d.main.paras[i].chars), d.main.paras[i].text)
    check('screen chalu hai', app.updating in (True, 1, -1), app.updating)
run(story(), 60); finish()
f = glob.glob(os.path.expandvars(r'%LOCALAPPDATA%\PageSetter\backup\*.xml')); check('ek purani copy bani', len(f) == 1, f)
if f: check('copy me purana text hai', 'Aakhri line.' in open(f[0], encoding='utf-8').read())
