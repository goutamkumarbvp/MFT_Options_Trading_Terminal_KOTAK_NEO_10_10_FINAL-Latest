"""The user's own ChatGPT account, asked directly. They sign in once, in the browser; from then on what they ask in the box, on the page or in a cell is answered there by itself:
nobody presses Copy, and no browser opens. With "excel" as data: Excel, photos, scans and the other models. With "trouble": all that can go wrong with it.
With "alone": the part for a Windows where browser.py is not the browser; there the one that Windows has goes to the page of fakegpt.py."""
from user import *
from fakeexcel import Book, Sheet, xl
import base64, re, shutil, zlib
import fakegpt as gpt
WHICH = os.environ.get('PS_DATA', ''); ALONE = 'alone' in WHICH; app.windows(); xl.windows()
DOC = ['Bikri ki report', 'Is saal bikri badhi hai.', 'Yeh line galat likha hai.', 'Ant me dhanyavaad.']; SIGN = 'Sign in with ChatGPT'
gpt.SAYS.update({'kahani sunao': ['Ek ', *[0.3, 'baar '] * 60, 'ant.'],            # first, as a talk brings its older questions along
    'rajdhani': ['Main dekhta hoon.', 'web', 'Bharat ki rajdhani ', '**नई दिल्ली** hai.\n\n', '| Sheher | Bhasha |\n|---|---|\n| Dilli | "Hindi" |\n'], 'lamba nibandh': ['Shuru ', *[0.2, 'shabd '] * 16, 'ant.'], 'phoolon par': ['Phool sundar hote hain.'],
    'jansankhya': ['Lagbhag **146 crore** ([Census](https://example.org/census)).'], 'You change a Word document': [1.5, '[3] Yeh line sahi likhi hai.\n', '[4x]'], 'Ram have went': ['"Ram has gone home."'], 'rang kitne': ['| Rang | Ank |\n|---|---|\n| Laal | 1 |\n'],
    '| 501 |': ['| PF No. | Name |\n|---|---|\n| 501 | Asha Devi |\n'], 'kya dikhta': ['Do rang: neela aur laal.'], 'kul kitna': ['Kul 1,250 rupaye.'], 'chhota sawal': ['Chhota jawab.']})
answers({'drive me': [copy('Drive se: 30 din ki chhutti.', 1.2)], 'website se': [copy('Website ka jawab.', 1.2)]})
def clip():
    win32clipboard.OpenClipboard()
    try: return win32clipboard.GetClipboardData(win32con.CF_UNICODETEXT) if win32clipboard.IsClipboardFormatAvailable(win32con.CF_UNICODETEXT) else ''
    finally: win32clipboard.CloseClipboard()
def keep(text): win32clipboard.OpenClipboard(); win32clipboard.EmptyClipboard(); win32clipboard.SetClipboardText(text, win32con.CF_UNICODETEXT); win32clipboard.CloseClipboard()
def pages(): return [x for x in asked() if 'auth.openai.com' not in x['url']]   # those that opened for a question
def data(): return os.path.expandvars(r'%LOCALAPPDATA%\PageSetter\chatgpt.dat')
def close():
    """The browser of this Windows, when the user has signed in."""
    if ALONE: [win32gui.PostMessage(h, win32con.WM_CLOSE, 0, 0) for h in browsers()]
def sign_in(news_='ChatGPT jud gaya'):
    """With the button of the main window."""
    yield from until(lambda: any(v and t == SIGN for t, h, r, v in controls())); click(SIGN); yield from until(lambda: news_ in news(), 25); close()
    if 'jud gaya' in news_: yield from until(lambda: win32gui.GetForegroundWindow() == window_() != 0); yield 0.3        # it goes back to Word by itself: only then does the user go anywhere else
def heard(text): return seen(text) or said(text)                                # in the main window, or in the box
def start(*text):
    yield from until(panel, 25); yield from gone(); launch('quiet')             # again, now that this computer has its proxy: Mono reads that only once
    d = Doc('Document1'); d.main.paras = [P(x) for x in text] or d.main.paras; yield from desktop(); app.show(d); u = User(d); yield from until(window_, 25); yield 1
    return d, u, lambda: [p['text'] for p in d.dump()]

def story():
    d, u, texts = yield from start(); check('box: sign in karne ko kaha', there(SIGN) and said('Jawab bina Copy dabaye'), say()); shot('1-box'); keep('mera purana copy')
    # signing in: in the browser, and back
    yield from press_(SIGN); yield from until(lambda: 'authorize' in str(gpt.calls), 25); check('browser khula', 'auth.openai.com/api/accounts/authorize' in gpt.calls, (gpt.calls, news(), asked()))
    yield from until(lambda: heard('ChatGPT jud gaya'), 15); check('jud gaya, kis account se', heard('ChatGPT jud gaya: asha@example.com'), (window_() and say(), news(), gpt.wrong)); check('OpenAI ke niyam poore', not gpt.wrong, gpt.wrong)
    if not ALONE: p = asked()[-1]['page']; check('browser me: jud gaya, wapas jaayein', p and p[0] == 200 and 'ChatGPT Page Setter se jud gaya' in p[2] and 'code' not in p[2], p)
    k = open(data(), 'rb').read(); check('chaabi band karke rakhi', not any(x.encode() in k or x.encode('utf-16-le') in k for x in [*gpt.keys, *gpt.renew, 'asha@example.com']), k[:60])
    shot('2-browser')
    if ALONE: close(); app.front(d)
    yield from until(window_); check('box wapas, ab poochha nahi', window_() and not there(SIGN), (window_() and say(), front())); n = len(pages())
    # a question in the box: the answer comes into the page
    t = time.time(); yield from write('bharat ki rajdhani'); yield from until(lambda: 'Bharat ki rajdhani नई दिल्ली hai.' in texts(), 15); print('seconds', time.time() - t); yield from settled()
    check('jawab apne aap page me', 'Bharat ki rajdhani नई दिल्ली hai.' in texts() and not d.main.marks, (texts(), gpt.got, news())); check('"dekhta hoon" nahi aaya', not any('dekhta' in x for x in texts()), texts()); check('table bani', tables(d) == 1 and '"Hindi"' in texts(), texts()); uniform(d, 'seedha jawab')
    check('na browser, na Copy', len(pages()) == n and clip() == 'mera purana copy', (pages(), clip())); q = gpt.got[-1]; check('sawal: pehla model, web, aaj ki tareekh', q['model'] == 'gpt-5.5' and q['web'] and q['reasoning'] == dict(effort='low') and time.strftime('%Y') in q['instructions'] and 'Write only the answer itself' in q['q'], q)
    # on the page itself; and long: what there is so far can be read, the user goes on writing
    app.front(d); u.click(d.main.end - 1); yield from u.enter(); yield from u.line('/gpt phoolon par ek line'); yield from until(lambda: 'Phool sundar hote hain.' in texts(), 15); yield from settled(); check('/gpt: jawab usi jagah', 'Phool sundar hote hain.' in texts() and not any('/gpt' in x for x in texts()), texts())
    u.click(d.main.end - 1); yield from write('lamba nibandh likho'); t = time.time(); yield from until(lambda: said('Shuru shabd')); print('first words after', round(time.time() - t, 2), 's'); check('likhte likhte dikhta hai', said('Shuru shabd') and said('likh raha hai') and said('Roko'), say()); shot('3-answer')
    MINE = 'Main tab tak apna kaam karta raha.'; yield from u.type(MINE, 14); yield from until(lambda: any(x.startswith('Shuru shabd') for x in texts()), 15); yield from settled(3); check('dono poore', MINE in texts() and 'Shuru ' + 'shabd ' * 16 + 'ant.' in texts(), texts())
    # only talk; where the facts are from can be opened
    e = Doc('Report.docx', r'C:\Data'); e.main.paras = [P(x) for x in DOC]; e.steps = []; app.show(e); v = User(e); yield from until(window_); yield 1; et = lambda: [p['text'] for p in e.dump()]
    yield from press_('Baat karo'); yield 0.6; yield from write('jansankhya kitni'); yield from until(lambda: said('146 crore')); check('baat: jawab box me, srot ke saath', said('Lagbhag 146 crore (Census).') and said('https://example.org/census') and et() == DOC, (say(), et())); shot('4-talk')
    yield from write('chhota sawal'); yield from until(lambda: said('Chhota jawab.')); check('pichhli baat yaad', '146 crore' in gpt.got[-1]['q'], gpt.got[-1]['q'])
    # work on the page itself: only that text goes, and nothing is looked up for it. The user goes on writing above it meanwhile
    yield from press_('Page badlo'); yield 0.6; n = len(gpt.got); yield from write('sudhaaro'); yield from until(lambda: len(gpt.got) > n); app.front(e); v.click(len(DOC[0])); yield from v.type(' Naya.', 14); yield from until(lambda: 'Yeh line sahi likhi hai.' in et(), 15); yield from settled(); check('page khud badla, upar likhte hue bhi', [x for x in et() if x] == [DOC[0] + ' Naya.', DOC[1], 'Yeh line sahi likhi hai.'], (et(), news())); q = gpt.got[-1]; check('iske liye web nahi', not q['web'] and 'instructions' not in q, q)
    if not ALONE:
        # what stands only in the user's Google Drive: ChatGPT sees that on its website
        yield from press_('Page me likho'); yield 0.6; app.front(e); v.click(e.main.end - 1); yield from v.enter(); n, m = len(pages()), len(gpt.got); yield from write('mere google drive me chhutti ke niyam'); yield from until(lambda: heard('ChatGPT ki website khuli hai')); w = news(); yield from until(lambda: len(pages()) > n, 12)
        check('Drive ka sawal: website par, wajah batayi', len(gpt.got) == m and 'Google Drive website par hi dikhta hai' in w and 'Copy dabayein' in w and pages()[-1]['url'].startswith('https://chatgpt.com/?q='), (w, pages()[-1])); yield from until(lambda: 'Drive se: 30 din ki chhutti.' in et(), 15); yield from settled(); check('uska jawab bhi aaya', 'Drive se: 30 din ki chhutti.' in et(), et())
    # signed out while an answer comes: nothing is waited for any more. Here and at OpenAI
    app.front(e); yield from until(window_); yield from press_('Baat karo'); yield 0.6; n, was = len(gpt.got), et(); yield from write('kahani sunao'); yield from until(lambda: len(gpt.got) > n and there('Roko')); check('jawab aa raha hai', there('Roko'), say())
    yield from window(); check('mukhya window: jawab ka intezaar', seen('Intezaar band karo'), news()); check('mukhya window: kaunsa account', seen('ChatGPT juda hai: asha@example.com') and seen('Kitna use hua'), news()); shot('5-window'); n = len(gpt.renew); click('Sign out'); yield from until(lambda: not gpt.renew); check('sign out: OpenAI ko bhi bataya', n == 1 and not gpt.renew and seen('sign out ho gaya'), (gpt.renew, news())); app.front(e); yield from until(lambda: window_() and there(SIGN)); yield from until(lambda: not there('Roko'), 4); check('sign out: adhoora sawal bhi band', not there('Roko') and et() == was, (say(), news(), et())); check('phir se sign in karne ko kaha', there(SIGN) and not os.path.getsize(data()) > 700, say())
    yield from press_('Baad me'); yield 0.8; check('Baad me: ab nahi poochhta', not there(SIGN), say())
    if not ALONE: n = len(pages()); yield from write('website se'); yield from until(lambda: len(pages()) > n, 12); check('bina sign in: website, pehle jaisa', len(pages()) > n, news())
    check('sab niyam ke hisaab se', not gpt.wrong, gpt.wrong)

def dots(kind):
    """A picture 600 wide and 400 high: a PNG or a BMP."""
    rows = [b''.join(bytes((30, 30, 200) if x < 300 else (200, 30, 30)) for x in range(600))] * 400
    if kind == 'bmp': n = 1800 * 400; return b'BM' + (54 + n).to_bytes(4, 'little') + bytes(4) + (54).to_bytes(4, 'little') + (40).to_bytes(4, 'little') + (600).to_bytes(4, 'little') + (400).to_bytes(4, 'little') + b'\1\0\x18\0' + bytes(24) + b''.join(r for r in rows)
    part = lambda k, b: len(b).to_bytes(4, 'big') + k + b + zlib.crc32(k + b).to_bytes(4, 'big'); return b'\x89PNG\r\n\x1a\n' + part(b'IHDR', (600).to_bytes(4, 'big') + (400).to_bytes(4, 'big') + b'\x08\2\0\0\0') + part(b'IDAT', zlib.compress(b''.join(b'\0' + r for r in rows))) + part(b'IEND', b'')
HELD = base64.b64decode('/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAgADADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDjqKKK+xOcK1Ky61K+ez7/AJd/P9D3Ml+38v1Ciiivnj3TLooor9CPhgrUrLrUr57Pv+Xfz/Q9zJft/L9Qooor5490/9k=')      # 48 wide and 32 high; the camera was held upright, and it says so
def scan(picture, wide, high):
    """A PDF of one page that is nothing but this picture."""
    parts = [b'<</Type/Catalog/Pages 2 0 R>>', b'<</Type/Pages/Kids[3 0 R]/Count 1>>', b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 480 320]/Contents 4 0 R/Resources<</XObject<</Im0 5 0 R>>>>>>', b'<</Length 32>>stream\nq 480 0 0 320 0 0 cm /Im0 Do Q  \nendstream',
             b'<</Type/XObject/Subtype/Image/Width %d/Height %d/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length %d>>stream\n' % (wide, high, len(picture)) + picture + b'\nendstream']
    out = b'%PDF-1.4\n'; at = []
    for i, p in enumerate(parts): at.append(len(out)); out += b'%d 0 obj' % (i + 1) + p + b'endobj\n'
    x = len(out); return out + b'xref\n0 6\n0000000000 65535 f \n' + b''.join(b'%010d 00000 n \n' % a for a in at) + b'trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF' % x
def size(photo):
    """(width, height) of a JPEG as it came."""
    b = base64.b64decode(photo.split(',')[1]); assert photo.startswith('data:image/jpeg') and b[:2] == b'\xff\xd8', photo[:40]; i = 2
    while b[i + 1] not in (0xC0, 0xC1, 0xC2): i += 2 + int.from_bytes(b[i + 2:i + 4], 'big')
    return int.from_bytes(b[i + 7:i + 9], 'big'), int.from_bytes(b[i + 5:i + 7], 'big')

def excel():
    d, u, texts = yield from start(); yield from window(); check('mukhya window me bhi button', seen(SIGN) and seen('Plus ya Pro'), [t for t, h, r, v in controls() if v]); yield from sign_in(); check('jud gaya', seen('ChatGPT jud gaya: asha@example.com'), (news(), gpt.wrong)); n = len(pages()); keep('mera purana copy')
    # a question in a cell; the user is left where they are
    s = Sheet('Hisaab', [['PF No.', 'Name'], ['501', '']]); k = Book(r'C:\Data\Hisaab.xlsx', s); xl.open(k); s.click('D2'); yield from until(window_); s['D2'] = '/gpt rang kitne'; s.click('D3'); keys('\r'); yield from until(lambda: s['E4'] != '' and s['D2'] == 'rang kitne', 15)
    check('khane ka jawab bagal me, apne aap', s['D3'] == 'Rang' and s['E4'] == 1 and s['D2'] == 'rang kitne' and 'It goes into an Excel sheet' in gpt.got[-1]['q'], (s.rows(), news())); check('user apni jagah raha', s.active == (3, 4), s.active)
    s.click('G2'); yield 0.6; yield from write('chhota sawal'); yield from until(lambda: s['G2'] == 'Chhota jawab.', 15); check('box se: jawab khane me', s['G2'] == 'Chhota jawab.', (s.rows(), news()))
    # a table that gets its data from a file; text in a cell that is put right
    home = os.path.expandvars(r'%USERPROFILE%\Documents\ChatGPT ke liye'); os.makedirs(home, exist_ok=True); at = lambda x: os.path.join(home, x)
    for name, b in {'Soochi.txt': 'Asha Devi ka PF number 501 hai.\n'.encode(), 'Photo.png': dots('png'), 'Purani.bmp': dots('bmp'), 'Phone.jpg': HELD, 'Scan.pdf': scan(HELD, 48, 32), 'Tooti.jpg': b'x'}.items(): open(at(name), 'wb').write(b)
    yield from pick(at('Soochi.txt')); xl.front(k); s.click('A2'); yield 0.6; click(BUTTON); yield from until(lambda: s['B2'] == 'Asha Devi', 15); q = gpt.got[-1]; check('table bhari, file ke data se', s['B2'] == 'Asha Devi' and 'PF number 501 hai' in q['q'] and not q['web'], (s.rows(), news(), q))
    xl.front(k); s['K15'] = 'Ram have went home.'; s.click('K15'); yield 0.6; yield from menu('Text par kaam ▼', FIX); yield from until(lambda: s['L15'] == 'Ram has gone home.', 15); check('khane ka text theek hua', s['L15'] == 'Ram has gone home.' and s['K15'] == 'Ram have went home.', s.rows())
    # photos and a scan go along as pictures, upright (Wine does not read how a camera was held); the file with text as text
    click('Hatao'); yield 0.4; yield from pick(at('Photo.png'), at('Purani.bmp'), at('Phone.jpg'), at('Scan.pdf'), at('Soochi.txt')); xl.front(k); s.click('G5'); yield 0.6; yield from write('kya dikhta hai'); yield from until(lambda: s['G5'] != '', 20); q = gpt.got[-1]
    check('photo aur scan ka jawab', s['G5'] == 'Do rang: neela aur laal.', (s.rows(), news())); check('chaar tasveerein, seedhi', [size(p) for p in q['photos']] == [(600, 400), (600, 400), (48, 32) if gpt.WINE else (32, 48), (48, 32)], [size(p) for p in q['photos']])
    check('kaunsi file kaunsi tasveer', 'File "Photo.png":\n(It is picture 1.)' in q['q'] and '"Scan.pdf":\n(It is picture 4.)' in q['q'] and 'PF number 501 hai' in q['q'], q['q'])
    # another model; one that sees no pictures does not get any
    yield from menu('Aur AI ▼', 3); yield 0.6; s.click('G8'); yield 0.6; yield from write('kya dikhta hai phir'); yield from until(lambda: s['G8'] != '', 20); check('photo: model jo dekh sakta hai', gpt.got[-1]['model'] == 'gpt-5.5' and len(gpt.got[-1]['photos']) == 4, gpt.got[-1]['model'])
    click('Hatao'); yield 0.4; xl.front(k); s.click('G10'); yield 0.6; yield from write('chhota sawal'); yield from until(lambda: s['G10'] != '', 15); q = gpt.got[-1]; check('baaki sawal: chuna hua model', q['model'] == 'gpt-5.5-mini' and 'reasoning' not in q and s['G10'] == 'Chhota jawab.', (q, s.rows())); check('ab tak na browser, na Copy', len(pages()) == n and clip() == 'mera purana copy', (pages(), clip()))
    if ALONE: check('sab niyam ke hisaab se', not gpt.wrong, gpt.wrong); return
    # a file that cannot be read here goes to the website; and the website when the user wants it
    yield from pick(at('Tooti.jpg')); xl.front(k); s.click('G12'); yield 0.6; m = len(gpt.got); yield from write('kul kitna'); yield from until(lambda: seen('ChatGPT ki website khuli hai')); w = news(); yield from until(lambda: len(pages()) > n, 14); check('tooti file: website par, wajah batayi', len(gpt.got) == m and "'Tooti.jpg' website par hi khul sakti hai" in w and pages()[-1]['files'] == [at('Tooti.jpg')], (w, pages()[-1:]))
    click('Intezaar band karo'); yield 0.6; click('Hatao'); yield 0.4; xl.front(k); s.click('G14'); yield from until(window_); yield 0.6; n = len(pages()); yield from menu('Aur AI ▼', 4); yield 0.6; yield from write('website se'); yield from until(lambda: len(pages()) > n, 14); check('website chuni: website khuli', len(pages()) > n and len(gpt.got) == m, (pages()[-1:], news())); yield from until(lambda: s['G14'] != '', 15); yield 1; check('Copy wala raasta waisa hi', s['G14'] == 'Website ka jawab.' and seen('Abhi website chuni hai'), (s.rows(), news()))
    check('sab niyam ke hisaab se', not gpt.wrong, gpt.wrong)

def trouble():
    d, u, texts = yield from start(*DOC); yield from window(); T = lambda: gpt.calls.count('auth.openai.com/api/accounts/oauth/token')
    # the user does not come back; does not allow it; has no plan for it
    answers({'sign in': 'never'}); click(SIGN); yield from until(asked, 15); check('intezaar: rokne ka button', 'Browser me apne ChatGPT account se login karein' in news() and seen('Intezaar band karo'), news()); click('Intezaar band karo'); yield from until(lambda: seen('Aapne rok diya')); check('roka', seen('ChatGPT nahi juda. Aapne rok diya') and seen(SIGN), news())
    answers({}); gpt.now['deny'] = True; yield from sign_in('ijazat nahi di gayi'); check('ijazat nahi di: bataya', seen('ChatGPT nahi juda. Browser me ijazat nahi di gayi'), news()); gpt.now['deny'] = False; yield 1
    gpt.now['plan'] = 'Free'; yield from sign_in('Plus ya Pro plan chahiye'); p = asked()[-1]['page']; check('Free account: bataya, browser me bhi', seen('ijazat nahi di. Iske liye ChatGPT ka Plus ya Pro plan') and 'Plus ya Pro plan' in p[2], (news(), p)); app.front(d); yield from until(window_); yield 0.6; check('box ab nahi kehta', not there(SIGN), say()); gpt.now['plan'] = 'Plus'; bring(panel(), False)
    gpt.now['scope'] = False; yield from sign_in('Plan use karne ki ijazat nahi mili'); check('plan ki ijazat nahi: bataya', seen('Plan use karne ki ijazat nahi mili'), news()); gpt.now['scope'] = True
    # others knock at the door while it is open; the next time OpenAI is asked for the plan again
    answers({'sign in': 'stranger'}); yield from sign_in(); a = asked()[-1]; check('ajnabi ko mana, sahi wala juda', seen('ChatGPT jud gaya') and [x and x[0] for x in a['strange'][:5]] == [404] * 5 and a['page'][0] == 200, (a['strange'], a['page'], news())); check('ijazat phir se maangi, wahi app', 'prompt=consent' in a['url'] and 'client_id=oaiapp_' in a['url'] and len(gpt.apps) == 1, (a['url'], gpt.apps)); answers({})
    # the key has ended: a new one, once, though two things want it at the same moment
    def ask(text, want, most=15):
        app.front(d); u.click(d.main.end - 1); yield 0.3; n = texts().count(want)
        if texts()[-1]: yield from u.enter()
        yield from u.line('/gpt ' + text); yield from until(lambda: texts().count(want) > n or seen(want), most); yield from settled()
    yield from ask('chhota sawal', 'Chhota jawab.'); check('jawab aaya', 'Chhota jawab.' in texts(), (texts(), news())); n = T(); [gpt.keys.update({k: (v[0], 0)}) for k, v in gpt.keys.items()]; yield from ask('phoolon par', 'Phool sundar hote hain.'); check('chaabi purani: apne aap nayi, sawal dobara', 'Phool sundar hote hain.' in texts() and T() == n + 1, (texts(), news(), T() - n))
    # no look on the web; the model has gone; a mistake of the server, once; the line breaks before anything came, and in the middle
    gpt.now['web'] = False; m = len(gpt.got); yield from ask('jansankhya', 'Lagbhag 146 crore (Census).'); check('web nahi: bina uske poochha', [x['web'] for x in gpt.got[m:]] == [True, False] and any('146 crore' in x for x in texts()), ([x['web'] for x in gpt.got[m:]], news())); m = len(gpt.got); yield from ask('chhota sawal 2', 'Chhota jawab.'); yield 1; check('agli baar seedha bina uske', [x['web'] for x in gpt.got[m:]] == [False], [x['web'] for x in gpt.got[m:]])
    old = gpt.MODELS.pop(0); gpt.MODELS.append(dict(old, slug='gpt-6', display_name='GPT-6')); m = len(gpt.got); yield from ask('kul kitna', 'Kul 1,250 rupaye.'); check('model badla: naya wala khud chuna', [x['model'] for x in gpt.got[m:]] == ['gpt-5.5', 'gpt-5.5-mini'] and 'Kul 1,250 rupaye.' in texts(), ([x['model'] for x in gpt.got[m:]], news()))
    gpt.SAYS['toota'] = ['cut']; m = len(gpt.got); marks = dict(d.main.marks); yield from ask('toota', 'raasta band hai', 20); check('line tooti: ek baar aur, phir bataya', len(gpt.got) == m + 2 and seen('Internet ya OpenAI tak raasta band hai') and d.main.marks == marks, (len(gpt.got) - m, news(), d.main.marks)); gpt.SAYS['aadha'] = ['Aadha ', 0.5, 'jawab', 'cut']; m = len(gpt.got); yield from ask('aadha', 'raasta band hai', 20)
    check('beech me tooti: dobara nahi, aadha page me nahi', len(gpt.got) == m + 1 and not any('Aadha' in x for x in texts()), (len(gpt.got) - m, texts()))
    # the limit of the plan; OpenAI is not there
    gpt.SAYS['seema'] = (429, 'subscription_sharing_usage_limit_exceeded'); yield from ask('seema', 'limit abhi poori'); check('limit: bataya, raasta bhi', seen('plan ki limit abhi poori ho gayi hai') and seen("'Aur AI' me ChatGPT ki website") and d.main.marks == marks, (news(), d.main.marks)); gpt.now['down'] = 502; yield from ask('chhota sawal 3', 'OpenAI abhi jawab nahi de pa raha'); check('OpenAI band: bataya', seen('OpenAI abhi jawab nahi de pa raha'), news()); gpt.now['down'] = None
    # started again: it still knows the account. Then the same computer without one: the file of another says nothing
    yield from gone(); launch(); yield from until(lambda: seen('ChatGPT juda hai: asha@example.com') and seen('Word se juda hai'), 20); n = T(); yield from ask('chhota sawal 4', 'Chhota jawab.'); check('dobara chalaya: juda hi raha', texts().count('Chhota jawab.') == 3 and T() == n, (texts(), news(), T() - n))
    # taken back in ChatGPT's own settings: here it is over too, and the user gets to know what to do
    gpt.keys.clear(); gpt.renew.clear(); yield from ask('chhota sawal 5', 'sign in khatam'); check('OpenAI ne hataya: bataya, sign out', seen('sign in khatam ho gaya hai') and seen(SIGN), news()); yield from sign_in(); check('phir se juda', seen('ChatGPT jud gaya') and len(gpt.apps) == 1, (news(), gpt.apps))
    yield from gone(); os.truncate(data(), 60); launch(); yield from until(lambda: seen('Word se juda hai') and seen(SIGN), 20); check('tooti chaabi: chalta raha, dobara sign in', seen(SIGN), [t for t, h, r, v in controls() if v]); check('sab niyam ke hisaab se', not gpt.wrong, gpt.wrong)

if ALONE: unwelcome()
end = gpt.serve(OUT)
try: check('poora hua', run({'excel': excel, 'trouble': trouble}.get(WHICH.replace('-alone', ''), story)(), 200)); print(gpt.calls, end.server.refused); finish()
finally: end(); shutil.rmtree(os.path.expandvars(r'%USERPROFILE%\Documents\ChatGPT ke liye'), True)
