"""Plays the browser: gets the link as Windows gives it, and the person who pastes files and question, sends them and presses Copy under the answer."""
import os, site, sys, time, urllib.parse, json
site.addsitedir(r'C:\ps\env\Lib\site-packages')
import pythoncom, win32gui, win32con, win32clipboard, win32api
from win32com.server.util import wrap
here = os.path.dirname(os.path.abspath(__file__)); app = sys.argv[1].startswith('--app='); url = sys.argv[1][6 * app:]      # app: in a small window of its own
own = os.path.join(os.environ['PS_OUT'], 'answers-%s.json' % os.environ.get('PS_TEST'))      # a test may bring its own answers
answers = json.load(open(own if os.path.exists(own) else os.path.join(here, 'answers.json'), encoding='utf-8'))
byhand = answers.pop('by hand', False); stay = answers.pop('stay', 0)           # by hand: the person does not press Ctrl+V for the files; stay: seconds for which the page stays open for another question
q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query, keep_blank_values=True).get('q', [''])[0]
wc = win32gui.WNDCLASS(); wc.lpszClassName = 'Chrome_WidgetWin_1'; wc.lpfnWndProc = {}; win32gui.RegisterClass(wc)
h = win32gui.CreateWindow('Chrome_WidgetWin_1', urllib.parse.urlparse(url).hostname + ' - Google Chrome', win32con.WS_OVERLAPPEDWINDOW | win32con.WS_VISIBLE, 0, 0, 1000, 700, 0, 0, 0, None)
win32gui.SetForegroundWindow(h)

class Page:
    """Takes files that are dropped on it."""
    _com_interfaces_ = [pythoncom.IID_IDropTarget]; _public_methods_ = ['DragEnter', 'DragOver', 'DragLeave', 'Drop']; dropped = []
    def DragEnter(s, data, keys, point, effect): return 1
    def DragOver(s, keys, point, effect): return 1
    def DragLeave(s): pass
    def Drop(s, data, keys, point, effect):
        m = data.GetData((win32con.CF_HDROP, None, 1, -1, pythoncom.TYMED_HGLOBAL))     # the handle lives as long as this
        s.dropped += [win32api.DragQueryFile(m.data_handle, i) for i in range(win32api.DragQueryFile(m.data_handle))]; return 1
pythoncom.OleInitialize(); pythoncom.RegisterDragDrop(h, wrap(Page(), pythoncom.IID_IDropTarget))

def clip(kind=win32con.CF_UNICODETEXT):
    for i in range(20):
        try: win32clipboard.OpenClipboard(h); break
        except Exception: time.sleep(0.05)
    try: return win32clipboard.GetClipboardData(kind) if win32clipboard.IsClipboardFormatAvailable(kind) else ''
    finally: win32clipboard.CloseClipboard()
def copy(text, html=None, source=''):
    win32clipboard.OpenClipboard(h); win32clipboard.EmptyClipboard()
    win32clipboard.SetClipboardText(text, win32con.CF_UNICODETEXT)
    if html:
        body = ('<html><body>\r\n<!--StartFragment-->' + html + '<!--EndFragment-->\r\n</body></html>').encode()
        head = 'Version:0.9\r\nStartHTML:%010d\r\nEndHTML:%010d\r\nStartFragment:%010d\r\nEndFragment:%010d\r\n' + (f'SourceURL:{source}\r\n' if source else '')
        n = len(head % (0, 0, 0, 0)); a = body.index(b'<!--StartFragment-->') + 20; z = body.index(b'<!--EndFragment-->')
        win32clipboard.SetClipboardData(win32clipboard.RegisterClipboardFormat('HTML Format'), (head % (n, n + len(body), n + a, n + z)).encode() + body + b'\0')
    win32clipboard.CloseClipboard()
def paste():
    for key, up in ((0x11, 0), (0x56, 0), (0x56, 2), (0x11, 2)): win32api.keybd_event(key, 0, up, 0)
def wait(t):
    end = time.time() + t
    while time.time() < end: win32gui.PumpWaitingMessages(); time.sleep(0.02)
def until(cond, most):
    end = time.time() + most
    while not cond() and time.time() < end: wait(0.05)
    return cond()
def question(): t = clip().replace('\r\n', '\n'); return t if any(x in t for x in ('Write only the answer itself', 'You change a Word document', 'You work on a table', 'Correct the spelling', 'Fill in the table below')) else ''

wait(0.4)
if url.startswith('https://auth.openai.com/'):                                  # the user signs in with ChatGPT and allows it, on the page that fakegpt.py plays; that sends the browser back to the program
    import http.client, re, ssl
    gpt = json.load(open(os.path.join(os.environ['PS_OUT'], 'gpt-%s.json' % os.environ['PS_TEST']))); how = answers.get('sign in', 'allow'); wait(1.0)
    def get(line, path, **head): line.request('GET', path, headers=head); r = line.getresponse(); return r.status, r.headers['Location'], r.read().decode('utf-8')
    def back(to, **head): return get(http.client.HTTPConnection(urllib.parse.urlparse(to).netloc, timeout=30), to[to.index('/', 8):], **head)
    def tell(**more): json.dump({'url': url, 'app': app, 'q': '', **more}, open(os.path.join(os.environ['PS_OUT'], 'browser-%s-%d.json' % (os.environ.get('PS_TEST'), int(time.time() * 10))), 'w'))
    if how == 'never': tell(); until(lambda: not win32gui.IsWindow(h), 60); sys.exit()
    line = http.client.HTTPSConnection('127.0.0.1', gpt['port'], timeout=30, context=ssl.create_default_context(cafile=gpt['cert'])); line.set_tunnel('auth.openai.com', 443); status, to, text = get(line, url[len('https://auth.openai.com'):])
    strange = how == 'stranger' and [back(re.sub('state=[^&]*', 'state=' + 'A' * 43, to)), back(to + '&code=x'), back(to.replace('/auth/callback', '/')), back(to, Host='evil.example.com'), back(to.replace('state=', 'x='))]        # others find the door, before the user comes back
    tell(page=back(to) if to else (status, to, text), strange=strange); wait(0.5); sys.exit()
if '/export?format=xlsx' in url:                                                # a Google Sheet as an Excel file: it is saved in Downloads, or, where the test has none, the page to log in stays open
    json.dump({'url': url, 'app': app, 'q': ''}, open(os.path.join(os.environ['PS_OUT'], 'browser-%s-%d.json' % (os.environ.get('PS_TEST'), int(time.time() * 10))), 'w'))
    f = os.path.join(os.environ['PS_OUT'], 'sheet-%s.json' % url.split('/d/')[1].split('/')[0])
    if not os.path.exists(f): until(lambda: not win32gui.IsWindow(h), 20); sys.exit()
    f = json.load(open(f, encoding='utf-8')); d = os.path.expandvars('%USERPROFILE%\\Downloads\\'); os.makedirs(d, exist_ok=True); n = 0; data = bytes.fromhex(f['data'])
    while os.path.exists(d + f['name'] + (' (%d)' % n if n else '') + '.xlsx'): n += 1
    to = d + f['name'] + (' (%d)' % n if n else '') + '.xlsx'
    with open(to + '.crdownload', 'wb') as x: x.write(data[:500]); x.flush(); wait(0.5); x.write(data[500:])
    os.rename(to + '.crdownload', to); sys.exit()
while True:
    files = [] if q else list(clip(win32con.CF_HDROP)); Page.dropped.clear()
    if files and not byhand: paste()                                            # the files, and then once more for the question
    if files: until(question, 12)
    if files and byhand: win32gui.BringWindowToTop(h); win32gui.SetForegroundWindow(h)      # the person clicks into the chat
    there = clip().replace('\r\n', '\n')
    if not q: q = question(); paste()                                           # not in the link: the person pastes it
    json.dump({'url': url, 'app': app, 'place': win32gui.GetWindowRect(h), 'q': q, 'clip': there, 'files': Page.dropped if byhand else files}, open(os.path.join(os.environ['PS_OUT'], 'browser-%s-%d.json' % (os.environ.get('PS_TEST'), int(time.time() * 10))), 'w'))
    wait(1.0)
    for key, steps in answers.items():
        if key in q:
            for s in steps:
                if s['do'] == 'front': win32gui.BringWindowToTop(h); win32gui.SetForegroundWindow(h)
                if s['do'] == 'copy': copy(s['text'], s.get('html'), s.get('source', ''))
                wait(s.get('wait', 1.5))
            break
    wait(1)
    q = url = ''
    if not until(lambda: not win32gui.IsWindow(h) or win32gui.GetForegroundWindow() == h and (question() or clip(win32con.CF_HDROP)), stay) or not win32gui.IsWindow(h): break
