# The text is as it was before one of Page Setter's steps. Brought back with the arrow in Word's window, it stays so. Written or pasted once
# more by the person, in the same document or in the next one, it is new.
from user import *
app.windows()
answer = 'Bharat ki rajdhani Nayi Dilli hai.'
def texts(x): return [p['text'] for p in x.dump()]
def opened(x): x.steps = []; app.show(x); return User(x)
def ask(x, u, line):
    yield from u.line(line); yield from until(lambda: front() == 'Chrome_WidgetWin_1'); k = len(x.steps)
    yield from until(lambda: answer in texts(x)); yield from settled(); app.front(x); return k
d = Doc('Document1'); u = opened(d)
def story():
    yield from ready(4)
    # an answer is taken back: the question comes back, and is not asked once more. The second is longer than its answer
    for line in ('/gpt chhota sawal', '/gpt chhota sawal, jo apne jawab se bhi lamba hai aur ek hi line me likha hua hai'):
        n = len(asked()); k = yield from ask(d, u, line)
        while len(d.steps) > k: d.back()                                        # one step, but many in Word 2007
        yield 3; check('jawab wapas liya: sawal wapas aaya, dobara nahi poocha', texts(d) == [line, ''] and len(asked()) == n + 1 and front() == 'OpusApp', (texts(d), n, len(asked()), front()))
        u.click(0, d.main.end - 1); u.put(''); yield 1
    # the same question, written once more
    for i, where in enumerate(('usi document me', 'naye document me')):
        x = d if i == 0 else Doc('Document2'); v = u if i == 0 else opened(x); yield 1.5
        n = len(asked()); yield from ask(x, v, '/gpt chhota sawal'); check('wahi sawal ' + where + ': jawab aaya', texts(x)[0] == answer and len(asked()) == n + 1, (texts(x), n, len(asked())))
    # the same page, pasted with the mouse; and the same first line, which is a title each time
    for i in range(4):
        x = Doc(f'Document{3 + i // 2}') if i % 2 == 0 else x; v = opened(x) if i % 2 == 0 else v
        if i % 2: v.click(0, x.main.end - 1); v.put('')
        yield from until(lambda: page(x)); yield 1.5
        if i < 2: yield from v.paste([P('Mera Lekh', f=dict(Name='Verdana', Size=9.0)), P(), P('Yeh text maine ek se zyada baar paste kiya hai, aur ise har baar apne aap set hona chahiye, bina kisi button ko dabaye.', f=dict(Name='Verdana', Size=9.0))]); yield from until(lambda: '' not in texts(x))
        else:
            yield from v.line('Mera Lekh'); yield from v.type('Yeh lines maine ek se zyada baar likhi hain, aur inhe har baar apne aap set hona chahiye, bina kisi button ko dabaey.', 40); yield 0.8
            v.click(x.main.end - 8, x.main.end - 1); v.put('dabaye.'); yield from v.enter(); yield 1         # Word corrects the last word when Enter is pressed
        yield from settled(); what = ('paste, ' if i < 2 else 'likha, ') + ('phir se' if i % 2 else 'pehli baar'); check(what + ': title bana', x.dump()[0]['style'] == 'Title', x.dump()); uniform(x, what)
run(story(), 85); finish()
