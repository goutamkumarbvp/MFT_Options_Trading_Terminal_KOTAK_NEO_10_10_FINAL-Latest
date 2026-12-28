"""An AI on this computer, played here as Ollama talks: the answer comes without a copy. Then work on text that stands in the page already, with it and with an AI in the browser.
With "alone" as data: without the parts that need a browser. With "more": it talks as LM Studio does; tables, mistakes and files, and one at an address of the user's own.
With "model": Ollama is not there, then closed, then without a model. With "table": data for a table in Word and in Excel, another model, and work on cells."""
from user import *
from fakeexcel import Book, Sheet, xl
import http.server, shutil, threading
app.windows(); xl.windows(); BAD = 'I has two book.\nHe go to school.'
answers({BAD: [copy('Here is the corrected text:\n\nI have two books.\nHe goes to school.')], 'chaand': [copy('Chaand dharti ka upgrah hai.', source='https://grok.com/c/1', html='<p>Chaand dharti ka <b>upgrah</b> hai.</p>')]})
got = []; SAYS = {                                                              # by what is in the question: the parts of the answer, a number is a wait
    'rajdhani': ['<think>\nBharat... "content": "x"\n</think>\n\n', 'Bharat ki rajdhani ', '**नई दिल्ली** hai.\n\n', '| Sheher | Bhasha |\n|---|---|\n| Dilli | \\"Hindi\\" |\n'.replace('\\"', '"')], 'Ram have went': ['"Ram has gone', ' home."'],
    'Pehla para': ['Pehla chhota.\n\n', 'Doosra chhota.'], 'Teesra para': ['Sab ek me.'], 'lamba nibandh': ['Shuru ', *[0.25, 'shabd '] * 16, 'ant.'], 'kabhi nahi': [*['aur ', 0.2] * 60], 'bhaari': None, 'Sita go': ['Sita goes.'],
    'rang kitne': ['| Rang | Ank |\n|---|---|\n| Laal | 1 |\n'], '| 501 |': ['| PF No. | Name |\n|---|---|\n| 501 | Asha Devi |\n'], 'kaun hai': ['Gita Kumari.']}
class Ollama(http.server.BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def do_GET(s): s.send_response(200); s.end_headers(); s.wfile.write(json.dumps({'object': 'list', 'data': [{'id': x, 'object': 'model'} for x in ('nomic-embed-text:latest', 'gemma3:4b', 'qwen3:4b')]}).encode())
    def do_POST(s):
        q = json.loads(s.rfile.read(int(s.headers['Content-Length'])).decode('utf-8')); q['path'] = s.path; q['q'] = q['messages'][0]['content']; q['whole'] = False; got.append(q); parts = next((v for k, v in SAYS.items() if k in q['q']), ['?'])
        if parts is None: s.send_response(500); s.end_headers(); s.wfile.write(b'{"error":"model requires more system memory (5.6 GiB) than is available (3.1 GiB)"}'); return
        s.send_response(200); s.end_headers()
        try:
            for x in parts:
                if isinstance(x, float): time.sleep(x); continue
                s.wfile.write((json.dumps({'model': q['model'], 'message': {'role': 'assistant', 'content': x}, 'done': False}) + '\n').encode()); s.wfile.flush(); time.sleep(0.05)
            s.wfile.write(b'{"model":"x","message":{"role":"assistant","content":""},"done_reason":"stop","done":true}\n'); q['whole'] = True
        except OSError: pass
class Studio(Ollama):
    def do_POST(s):
        q = json.loads(s.rfile.read(int(s.headers['Content-Length'])).decode('utf-8')); q['path'] = s.path; q['q'] = q['messages'][0]['content']; got.append(q); s.send_response(200); s.send_header('Content-Type', 'text/event-stream'); s.end_headers()
        for x in ['', *next((v for k, v in SAYS.items() if k in q['q']), ['?'])]: s.wfile.write(('data: ' + json.dumps({'id': 'c1', 'object': 'chat.completion.chunk', 'choices': [{'index': 0, 'delta': {'role': 'assistant', 'content': x}, 'finish_reason': None}]}, ensure_ascii=False) + '\n\n').encode())
        s.wfile.write(b'data: {"id":"c1","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
class Empty(Ollama):                                                            # as its setup leaves it: without a model
    have = []; pulls = []
    def do_GET(s): s.send_response(200); s.end_headers(); s.wfile.write(json.dumps({'object': 'list', 'data': [{'id': x, 'object': 'model'} for x in Empty.have] or None}).encode())
    def do_POST(s):
        if s.path != '/api/pull': return Ollama.do_POST(s)
        Empty.pulls.append(json.loads(s.rfile.read(int(s.headers['Content-Length'])))); s.send_response(200); s.end_headers(); n = 3338792448; big = [{'status': 'pulling aeda25e63ebd', 'digest': 'sha256:aeda25e63ebd', 'total': n, 'completed': n * i // 20} for i in range(21)]
        try:
            for x in [{'status': 'pulling manifest'}, *big[:9], *([] if len(Empty.pulls) > 1 else [{'error': 'max retries exceeded: no such host'}])]: s.wfile.write((json.dumps(x) + '\n').encode()); s.wfile.flush(); time.sleep(0.25)
            if len(Empty.pulls) == 1: return
            for x in [*big[9:], {'status': 'pulling e0a42594d802', 'digest': 'sha256:e0a42594d802', 'total': 358, 'completed': 358}, {'status': 'verifying sha256 digest'}, {'status': 'writing manifest'}]: s.wfile.write((json.dumps(x) + '\n').encode()); s.wfile.flush(); time.sleep(0.25)
            Empty.have = ['gemma3:4b']; s.wfile.write(b'{"status":"success"}\n')
        except OSError: pass
def serve(kind, port): server = http.server.ThreadingHTTPServer(('127.0.0.1', port), kind); threading.Thread(target=server.serve_forever, daemon=True).start()
def window_(): h = find(None, 'AI se poochho'); return h if h and win32gui.IsWindowVisible(h) else 0
def dialog(): h = find('#32770', 'Page Setter'); return h if h and win32gui.IsWindowVisible(h) else 0       # not one of Windows itself
def write(text):
    f = next(h for t, h, r, v in controls(window_()) if 'EDIT' in win32gui.GetClassName(h).upper()); r = win32gui.GetWindowRect(f); at(r[0] + 20, r[1] + 12, f); yield 0.4
    for c in text: keys(c.upper())
    yield 0.2; keys('\r')
def menu(button, down):
    """Opens the list of a button and takes the entry that many keys below."""
    shown = lambda: next((h for h in tops() if win32gui.GetClassName(h) == '#32768'), 0)
    there = lambda: window_() and any(t == button and v for t, h, r, v in controls(window_()))
    for i in range(6):                                                              # it goes and comes again while another window comes to the front
        yield from until(there); yield 0.4
        if there(): break
    click(button, of=window_()); yield from until(shown); yield 0.3
    for i in range(down): win32api.keybd_event(0x28, 0, 0, 0); win32api.keybd_event(0x28, 0, 2, 0); yield 0.05
    yield 0.2; win32api.keybd_event(0x0D, 0, 0, 0); win32api.keybd_event(0x0D, 0, 2, 0); yield from until(lambda: not shown()); yield 0.4
    if shown(): print('open again'); win32api.keybd_event(0x1B, 0, 0, 0); win32api.keybd_event(0x1B, 0, 2, 0); yield 0.2        # Wine gives the Enter to the button too
FIX, SHORT, HINDI, ENGLISH, PAGE = 1, 4, 6, 7, 10                                          # their places in the list of the box
def said(text): return any(v and text in t for t, h, r, v in controls(window_() or panel()))
def story():
    d = Doc('Document1'); yield from until(lambda: find('Shell_TrayWnd', None), 5); yield 1; app.show(d); u = User(d); yield from until(window_, 25); yield from until(lambda: said('Naya page set hai')); yield 0.5        # until then it still grows
    texts = lambda: [p['text'] for p in d.dump()]; has = lambda *x: until(lambda: all(i in texts() for i in x), 12)
    def pick(a, b=None): app.front(d); i = texts().index(a); j = texts().index(b or a); u.click(d.main.start(i) + (0 if b else 2), d.main.start(j) + 3 if b else None); return until(window_)
    # none is running: it says so, and the question stays
    n = 6; yield from menu('Aur AI ▼', n); yield from until(dialog, 12); check('list se bhi: Ollama lagane ko poocha', dialog()); click('&No', of=dialog()); yield 0.6; app.front(d); yield from until(window_); yield from until(lambda: any(v and t == 'Computer ka AI' for t, h, r, v in controls(window_()))); check('list se chuna', any(v and t == 'Computer ka AI' for t, h, r, v in controls(window_())), controls(window_()))
    yield from write('bharat ki rajdhani'); yield from until(lambda: said('Ollama ya LM Studio kholein'), 12); check('AI band hai: bataya', said('chalta hua AI nahi mila') and not asked(), [t for t, h, r, v in controls(window_())])
    # it is started, and the question asked again
    serve(Ollama, 11434); yield 1
    f = next(h for t, h, r, v in controls(window_()) if 'EDIT' in win32gui.GetClassName(h).upper()); SAYS['BHARAT'] = SAYS['rajdhani']; t = time.time(); keys('\r'); yield from has('Bharat ki rajdhani नई दिल्ली hai.'); print('seconds', time.time() - t); yield from settled()
    check('jawab bina copy ke aaya', 'Bharat ki rajdhani नई दिल्ली hai.' in texts() and not asked() and not d.main.marks, (texts(), got, news())); check('soch-vichaar nahi aaya', not any('think' in x for x in texts()), texts()); check('table bani', tables(d) == 1 and '"Hindi"' in texts(), texts()); uniform(d, 'computer ka jawab')
    q = got[0]; check('sahi model, poora sawal, kaafi jagah', q['path'] == '/api/chat' and q['model'] == 'gemma3:4b' and q['stream'] and q['options']['num_ctx'] == 4096 and 'Write only the answer itself' in q['q'], q); check('Word saamne raha', front() in ('OpusApp', win32gui.GetClassName(window_() or panel())), front())
    # one paragraph is put right in its place; Ctrl+Z brings the old one back
    u.click(d.main.end - 1); yield from u.enter(); yield from u.line('Ram have went home.'); yield from u.line('Yeh line waisi hi rahe.'); yield from settled(); yield from pick('Ram have went home.'); d.steps = []; yield from menu('Text par kaam ▼', FIX); yield from has('Ram has gone home.'); yield from settled(); t = texts()
    check('galti wahin theek hui', 'Ram has gone home.' in t and 'Ram have went home.' not in t and t[t.index('Ram has gone home.') + 1] == 'Yeh line waisi hi rahe.', t); check('sirf wahi text gaya', got[-1]['q'].endswith('\n\nRam have went home.') and got[-1]['q'].startswith('Correct the spelling'), got[-1]['q']); uniform(d, 'theek kiya'); check('bataya', said('us text ki jagah'), news())
    app.front(d); yield 0.3; steps = len(d.steps); d.back(); yield from settled(); check('ek Ctrl+Z se wapas', V < 14 or steps == 1 and 'Ram have went home.' in texts() and 'Ram has gone home.' not in texts(), texts())
    # several paragraphs: each in its own place, or below when they are not as many
    u.click(d.main.end - 1); yield from u.line('Pehla para jo lamba hai.'); yield from u.line('Doosra para jo lamba hai.'); yield from u.line('Teesra para yahan.'); yield from u.line('Chautha para yahan.'); yield from settled(); yield from pick('Pehla para jo lamba hai.', 'Doosra para jo lamba hai.')
    yield from menu('Text par kaam ▼', SHORT); yield from has('Pehla chhota.', 'Doosra chhota.'); yield from settled(); t = texts(); i = t.index('Pehla chhota.') if 'Pehla chhota.' in t else 0; check('do paragraph, apni apni jagah', t[i:i + 3] == ['Pehla chhota.', 'Doosra chhota.', 'Teesra para yahan.'], t)
    yield from pick('Teesra para yahan.', 'Chautha para yahan.'); yield from menu('Text par kaam ▼', SHORT); yield from has('Sab ek me.'); yield from settled(); t = texts(); i = t.index('Teesra para yahan.'); check('ginti alag: neeche, purana bacha', t[i:i + 3] == ['Teesra para yahan.', 'Chautha para yahan.', 'Sab ek me.'] and said('neeche aa gaya'), (t, news())); uniform(d, 'kaam ke baad')
    # the user goes on writing while it comes; and stops one that he does not want
    wide = lambda: win32gui.GetWindowRect(window_())[2] - win32gui.GetWindowRect(window_())[0]; before = wide(); u.click(d.main.end - 1); yield from write('lamba nibandh likho'); yield from until(lambda: said('likh raha hai')); check('Roko dikha, box utna hi chauda', said('Roko') and wide() == before, (before, wide())); check('kitna likha, dikhta hai', said('shabd. Poora hote hi'), news()); check('AI ki window nahi khuli', not asked()); app.front(d); u.click(d.main.end - 1); yield from u.enter()
    MINE = 'Main tab tak apna kaam karta raha aur kuch bhi nahi ruka, ek bhi akshar nahi khoya.'; yield from u.type(MINE, 14); yield from until(lambda: any(x.startswith('Shuru shabd') for x in texts()), 15); yield from settled(3); t = texts()
    check('likhna nahi bigda', MINE in t and d.sel.s == d.sel.e == d.main.start(t.index(MINE)) + len(MINE), (t, d.sel.s)); check('jawab poora', any(x == 'Shuru ' + 'shabd ' * 16 + 'ant.' for x in t), t)
    marks = dict(d.main.marks); yield from write('kabhi nahi'); yield from until(lambda: said('likh raha hai')); click('Roko', of=window_()); yield from until(lambda: said('Rok diya')); n = len(texts()); yield 1.5; check('roka: kuch nahi aaya, AI bhi ruka', len(texts()) == n and d.main.marks == marks and not got[-1]['whole'] and not said('Roko '), (texts(), got[-1]['whole'], d.main.marks, marks))
    yield from write('bhaari sawal'); yield from until(lambda: said('RAM kam hai')); check('memory kam: bataya', said('RAM kam hai') and d.main.marks == marks, ([t for t, h, r, v in controls(window_() or panel()) if v], got[-1]['q'][:60], d.main.marks))
    # one question after the other, with the cursor left where it is: the answers stand in that order
    SAYS.update({'pehla sawal': ['Pehla jawab.'], 'agla sawal': ['Agla jawab.']}); app.front(d); u.click(d.main.end - 1); yield from u.enter(); yield from u.type('Meri apni line.', 14); yield from write('pehla sawal'); yield from has('Pehla jawab.'); yield from settled(); yield from write('agla sawal'); yield from has('Agla jawab.'); yield from settled()
    t = [x for x in texts() if x]; i = t.index('Meri apni line.'); check('jawab sawal ke kram me', t[i:i + 3] == ['Meri apni line.', 'Pehla jawab.', 'Agla jawab.'], t)
    # text in a table; the whole page
    t = Table_(1); d.main.paras[-1:-1] = [P('Sita go.', cell=(t, 0, 0), mark='\a'), P(cell=(t, 0, -1), mark='\a')]; yield from settled(); yield from pick('Sita go.'); yield from menu('Text par kaam ▼', FIX); yield from has('Sita goes.'); yield from settled(); x = next((p for p in d.dump() if p['text'] == 'Sita goes.'), {}); check('table ke khane me bhi', x.get('cell') and tables(d) == 2, d.dump())
    # Excel: the answer comes beside the cell, and the user is left where he is
    s = Sheet('Hisaab', [['PF No.', 'Name'], ['501', '']]); k = Book(r'C:\Data\Hisaab.xlsx', s); xl.open(k); s.click('D2'); yield from until(window_); s['D2'] = 'computer se: x'; s['D2'] = '/computer rang kitne'; s.click('D3'); tap(); win32api.keybd_event(13, 0, 0, 0); win32api.keybd_event(13, 0, 2, 0)
    yield from until(lambda: s['D2'] == 'rang kitne' and s['E4'] != '', 12); check('Excel me aaya, bina copy', s['D3'] == 'Rang' and s['E4'] == 1 and s['D2'] == 'rang kitne', (s.rows(), news())); check('user apni jagah raha', s.active == (3, 4), s.active)
    if WHICH == 'alone': return
    # the browser: the same work, with one copy; and one of the new AIs
    app.front(d); u.click(d.main.end - 1); yield from u.enter(); yield from u.line('I has two book.'); yield from u.line('He go to school.'); yield from settled(); yield from pick('I has two book.', 'He go to school.'); click('ChatGPT', of=window_()); yield 0.6; app.front(d); yield from until(window_); yield from menu('Text par kaam ▼', ENGLISH)
    yield from has('I have two books.', 'He goes to school.'); yield from settled(); check('ChatGPT se: wahin badla', 'I have two books.' in texts() and 'I has two book.' not in texts() and not any('corrected text' in x for x in texts()), (texts(), asked())); uniform(d, 'ChatGPT ka kaam')
    app.front(d); u.click(d.main.end - 1); n = len(asked()); yield from u.line('/grok chaand kya hai'); yield from waiting(n); check('Grok khula, sawal link me', asked()[-1]['url'].startswith('https://grok.com/?q=chaand%20kya%20hai'), asked()[-1]); yield from has('Chaand dharti ka upgrah hai.'); yield from settled(); check('Grok ka jawab aaya', 'Chaand dharti ka upgrah hai.' in texts(), texts()); uniform(d, 'Grok')
    print('models asked', [(g['model'], len(g['q'])) for g in got])
def more():
    d = Doc('Document1'); app.show(d); u = User(d); yield from ready(4); yield from window(); texts = lambda: [p['text'] for p in d.dump()]; serve(Studio, 1234)
    yield from choose('Computer ka AI'); click('AI kholo'); yield from until(lambda: seen('chalu hai (gemma3:4b)'), 40); check('LM Studio mila', seen('Computer ka AI chalu hai (gemma3:4b)'), news()); check('koi website nahi khuli', not asked(), asked())
    app.front(d); yield 0.4; yield from u.line('/ai yeh kaun hai'); yield from until(lambda: 'Gita Kumari.' in texts(), 12); yield from settled(); check('/ai: jawab apne aap', 'Gita Kumari.' in texts() and not any('/ai' in t for t in texts()) and got[-1]['path'] == '/v1/chat/completions' and 'options' not in got[-1], (texts(), got)); uniform(d, 'LM Studio ka jawab')
    # a table from a file: the text of the file goes along
    f = os.path.expandvars(r'%USERPROFILE%\Documents\Karmchari.csv'); open(f, 'w', encoding='utf-8').write('PF No.,Name\n501,Asha Devi\n'); yield from pick(f); app.front(d); yield 0.4; yield from u.line('/computer is file me kaun hai'); yield from until(lambda: len(got) > 1, 12); yield 1
    check('file ka text saath gaya', 'Karmchari.csv' in got[-1]['q'] and 'Asha Devi' in got[-1]['q'], got[-1]['q']); check('kis file se, bataya', seen('Karmchari.csv'), news())
    g = os.path.expandvars(r'%USERPROFILE%\Documents\Photo.jpg'); open(g, 'wb').write(b'x'); click('Hatao'); yield 0.4; yield from pick(g); app.front(d); yield 0.4; n = len(got); yield from u.line('/computer photo me kya hai'); yield from until(lambda: seen('text nahi mila') and not d.main.marks); check('photo: bataya', seen("'Photo.jpg' me aisa text nahi mila") and len(got) == n and not d.main.marks, (len(got), n, d.main.marks, texts())); click('Hatao')
    # mistakes
    SAYS['Correct the spelling and grammar in the numbered'] = ['[2] Mohan goes to school every day.']; e = Doc('Document2'); app.show(e); v = User(e); yield 0.6; yield from v.paste([P('Ram is a good boy.'), P('Mohan go to school every day.'), P()]); yield from settled(3); click('Galtiyan dekho'); yield from until(found); yield 0.5
    press('AI se bhi'); yield from until(lambda: any('AI ka sujhaav' in r[3] for r in rows()), 12); check('galtiyon ki jaanch, bina copy', any(r[1:3] == ['go', 'goes'] for r in rows()), (rows(), news())); win32gui.PostMessage(found(), win32con.WM_CLOSE, 0, 0)
    # one of the user's own, in the office's network
    serve(Studio, 8123); yield from choose('Apna AI app'); yield from fill('Naam', 'Daftar AI'); yield from fill('Website link ya .exe ka path', 'http://127.0.0.1:8123/v1'); n = len(got); app.front(e); v.click(e.main.end - 1); yield 0.5; yield from v.line('/daftarai woh kaun hai'); yield from until(lambda: any('Gita' in p['text'] for p in e.dump()), 14)
    yield from settled(); check('apna AI, apne address par', len(got) > n and any(p['text'] == 'Gita Kumari.' for p in e.dump()) and seen('Daftar AI ka jawab Word me aa gaya'), ([p['text'] for p in e.dump()], news())); uniform(e, 'apna AI')
def table():
    d = Doc('Document1'); app.show(d); u = User(d); yield from ready(4); serve(Ollama, 11434); yield from window(); yield from choose('Computer ka AI'); f = os.path.expandvars(r'%USERPROFILE%\Documents\Soochi.txt'); open(f, 'w', encoding='utf-8').write('Asha Devi ka PF number 501 hai. Woh Gaya me hain.\n')
    SAYS['| 501 |'] = ['Yeh rahi table:\n\n| PF No. | Name | Office |\n|---|---|---|\n| 501 | Asha Devi | Gaya |\n']; row = lambda: [p['text'] for p in d.dump() if p['cell']][4:7]; t = Table_(3)
    app.front(d); d.main.paras = [P('Staff ki soochi'), *[x for r, line in enumerate([['PF No.', 'Name', 'Office'], ['501', '', '']]) for x in [*[P(c, cell=(t, r, i), mark='\a') for i, c in enumerate(line)], P(cell=(t, r, -1), mark='\a')]], P(), P()]; yield from settled(6); print(d.dump())
    click(BUTTON); yield from until(lambda: seen('nahi dekh sakta') and not d.main.marks); check('koi file nahi: File jodo batata hai', seen("Computer ka AI Google Drive me nahi dekh sakta. 'File jodo'") and not got and not d.main.marks, (news(), got))
    # the file has the data, but not as a table: so the AI reads it
    yield from pick(f); app.front(d); yield 0.4; click(BUTTON); yield from until(lambda: 'Gaya' in row(), 12); yield from settled(); check('Word ki table bhari, bina copy', row() == ['501', 'Asha Devi', 'Gaya'] and not asked(), (d.dump(), news())); check('file ka text AI ko gaya', got and 'Asha Devi ka PF number 501 hai' in got[-1]['q'] and '| 501 |  |  |' in got[-1]['q'], got and got[-1]['q']); check('milaan karne ko kaha', seen('khane bhar gaye') and seen('milaan'), news()); uniform(d, 'bhari hui table')
    s = Sheet('Staff', [['PF No.', 'Name', 'Office'], ['501', '', '']]); k = Book(r'C:\Data\Staff.xlsx', s); xl.open(k); s.click('E5'); yield from until(lambda: seen('Excel khula hai')); s.click('A2'); yield 0.6; n = len(got); click(BUTTON); yield from until(lambda: len(got) > n); s.click('E7'); yield from until(lambda: s['C2'] != '', 12); yield 0.4
    check('Excel ki table bhari, bina copy', [s['B2'], s['C2']] == ['Asha Devi', 'Gaya'] and s.active == (7, 5), (s.rows(), s.active, news()))
    # another of the models; and work on the text in cells
    click('Hatao'); yield 0.4; xl.front(k); s.click('E9'); yield 0.6; click('AI ka box'); yield from until(window_); yield from menu('Aur AI ▼', 7); yield from until(window_); yield from write('yeh kaun hai'); yield from until(lambda: got[-1]['q'].startswith('yeh kaun hai'), 12); check('doosra model chuna', got[-1]['model'] == 'qwen3:4b', got[-1]); yield from until(lambda: 'Gita Kumari.' in str(s.rows())); check('jawab chune hue khane se', 'Gita Kumari.' in str(s.rows()), s.rows())
    s['E15'] = 'Ram have went home.'; s.click('E15'); yield 0.6; yield from menu('Text par kaam ▼', FIX); yield from until(lambda: 'Ram has gone home.' in str(s.rows()), 12); check('khane ka text theek hua, purana bacha', s['E15'] == 'Ram have went home.' and s['F15'] == 'Ram has gone home.', (s.rows(), news()))
    SAYS['Sabzi'] = ['Here is the translation:\n\n', 'सब्जी और फल\n', '**दूध**\t2 लीटर\n', '1 किलो']; s['H20'] = 'Sabzi aur phal'; s['H22'] = 'Doodh'; s['I22'] = '2 litre'; s['J21'] = 700; s['I23'] = '1 kilo'; s.active = (20, 8); s.chosen = [(20, 8, 23, 9)]; yield 0.6; yield from menu('Text par kaam ▼', HINDI); yield from until(lambda: 'किलो' in str(s.rows()), 12)
    check('kai khane: har jawab apni row me, bhare khane ke aage', [s[c] for c in ('K20', 'K21', 'K22', 'L22', 'K23', 'L23', 'H20', 'H22', 'J21')] == ['सब्जी और फल', '', 'दूध', '2 लीटर', '', '1 किलो', 'Sabzi aur phal', 'Doodh', 700], (s.rows(), got[-1]['q'], news()))
def model():
    d = Doc('Document1'); app.show(d); u = User(d); yield from ready(4); yield from window(); texts = lambda: [p['text'] for p in d.dump()]; asks = lambda: ' '.join(t for t, h, r, v in controls(dialog())) if dialog() else ''
    def press_(b): click(b, of=dialog()); yield from until(lambda: not dialog()); yield 0.5
    # there is none: it offers the page of Ollama
    yield from choose('Computer ka AI'); click('AI kholo'); click('AI kholo'); yield from until(dialog, 12); check('AI nahi: Ollama lagane ko poocha', 'Ollama lagana hai' in asks(), asks()); yield from press_('&No'); yield 0.6; check('No: na page khula, na dobara poocha', not asked() and not dialog() and seen('chalta hua AI nahi mila'), (asked(), asks(), news()))
    if hasattr(ctypes.windll.ntdll, 'wine_get_version'): click('AI kholo'); yield from until(dialog, 12); yield from press_('&Yes'); yield from until(asked, 12); check('Yes: Ollama ka page', asked() and asked()[-1]['url'] == 'https://ollama.com/download/windows', asked()); yield 1
    # it is on the computer, but closed: it is opened. It has no model: one is offered
    os.makedirs(HOME, exist_ok=True); shutil.copy(r'C:\Meri AI\meri-ai.exe', HOME + r'\ollama app.exe'); app.front(d); yield 0.4; yield from u.line('/computer yeh kaun hai'); yield from until(lambda: find(None, 'Meri AI'), 15); check('band Ollama khud khula', find(None, 'Meri AI'), news()); serve(Empty, 11434)
    yield from until(lambda: seen('koi model nahi hai') and not d.main.marks, 15); check('sawal: model nahi, bataya', seen("Page Setter me 'AI kholo' dabayein") and not d.main.marks and any('/computer' in t for t in texts()), (news(), texts()))
    click('AI kholo'); yield from until(dialog, 12); check('model ke liye poocha', 'gemma3:4b download karein' in asks() and '3.3 GB' in asks() and not Empty.pulls, asks()); yield from press_('&Yes'); yield from until(lambda: seen('% (')); check('kitna aaya, dikhta hai', seen('gemma3:4b download ho raha hai') and seen('/ 3.3 GB)') and Empty.pulls[0]['model'] == 'gemma3:4b', (news(), Empty.pulls))
    # the internet fails; again, and it comes to its end
    yield from until(lambda: seen('download nahi hua')); check('internet gaya: bataya', seen('no such host') and seen('wahin se aage chalega'), news())
    click('AI kholo'); yield from until(dialog, 12); yield from press_('&Yes'); yield from until(lambda: seen('download ho raha hai')); click('AI kholo'); yield from until(dialog, 5); check('beech me dabaya: rokne ko poocha', 'Rokna hai' in asks(), asks()); yield from press_('&No')
    yield from until(lambda: seen('taiyar hai'), 20); check('model taiyar', seen('Computer ka AI taiyar hai') and len(Empty.pulls) == 2, (news(), Empty.pulls))
    app.front(d); u.click(d.main.end - 1); yield from u.line('/computer yeh kaun hai'); yield from until(lambda: 'Gita Kumari.' in texts(), 12); yield from settled(); check('ab jawab bhi aaya', 'Gita Kumari.' in texts() and got and got[-1]['model'] == 'gemma3:4b', (texts(), news()))
HOME = os.path.expandvars(r'%LOCALAPPDATA%\Programs\Ollama'); WHICH = os.environ.get('PS_DATA')
try: check('poora hua', run({'more': more, 'model': model, 'table': table}.get(WHICH, story)(), 200)); finish()
finally: WHICH == 'model' and shutil.rmtree(HOME, True)
