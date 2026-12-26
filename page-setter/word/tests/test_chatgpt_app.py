from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
home = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter')
def texts(): return [p['text'] for p in d.dump()]
def story():
    yield from ready(4)
    yield from until(lambda: os.path.exists(home + r'\chat\waiting.txt'), 25)
    check('ChatGPT app sun raha hai', os.path.exists(home + r'\chat\waiting.txt'))
    t0 = time.time()
    yield from u.line('/gpt Holi par do line'); yield from until(lambda: 'Holi rangon ka tyohar hai.' in texts(), 12); t1 = time.time() - t0; yield from settled()
    check('jawab apne aap aaya, bina kuch dabaye (%.1f s)' % t1, texts()[:2] == ['Holi', 'Holi rangon ka tyohar hai.'], texts()); uniform(d, 'app ka jawab')
    yield from u.line('Main likh raha hoon.'); yield from u.line('/gpt doosra sawal'); yield from until(lambda: 'Doosra jawab.' in texts(), 12); yield from settled()
    t = texts(); check('doosra jawab bhi', 'Doosra jawab.' in t and not any('/gpt' in x for x in t), t); uniform(d, 'doosra')
    yield from until(lambda: 'ChatGPT me hi likha gaya.' in texts(), 12); check('ChatGPT me kaha hua bhi Word me aaya', 'ChatGPT me hi likha gaya.' in texts(), texts()); yield from settled(); uniform(d, 'ant'); show(d)
run(story(), 85); finish()
