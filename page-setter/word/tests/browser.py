"""Plays the browser: gets the link as Windows gives it, and the person who sends the question and presses Copy under the answer."""
import os, site, sys, time, urllib.parse, json
site.addsitedir(r'C:\ps\env\Lib\site-packages')
import win32gui, win32con, win32clipboard, win32api
here = os.path.dirname(os.path.abspath(__file__)); url = sys.argv[1]
q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query, keep_blank_values=True).get('q', [''])[0]
wc = win32gui.WNDCLASS(); wc.lpszClassName = 'Chrome_WidgetWin_1'; wc.lpfnWndProc = {}; win32gui.RegisterClass(wc)
h = win32gui.CreateWindow('Chrome_WidgetWin_1', urllib.parse.urlparse(url).hostname + ' - Google Chrome', win32con.WS_OVERLAPPEDWINDOW | win32con.WS_VISIBLE, 0, 0, 1000, 700, 0, 0, 0, None)
win32gui.SetForegroundWindow(h)
def clip():
    win32clipboard.OpenClipboard(h)
    try: return win32clipboard.GetClipboardData(win32con.CF_UNICODETEXT) if win32clipboard.IsClipboardFormatAvailable(win32con.CF_UNICODETEXT) else ''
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
def wait(t):
    end = time.time() + t
    while time.time() < end: win32gui.PumpWaitingMessages(); time.sleep(0.02)
wait(0.4)
there = clip().replace('\r\n', '\n')
if not q and ('Write only the answer itself' in there or 'Correct the spelling' in there): q = there                  # not in the link: the person pastes it
json.dump({'url': url, 'q': q, 'clip': there}, open(os.path.join(os.environ['PS_OUT'], 'browser-%s-%d.json' % (os.environ.get('PS_TEST'), int(time.time() * 10))), 'w'))
answers = json.load(open(os.path.join(here, 'answers.json'), encoding='utf-8'))
wait(1.0)
for key, steps in answers.items():
    if key in q:
        for s in steps:
            if s['do'] == 'copy': copy(s['text'], s.get('html'), s.get('source', ''))
            wait(s.get('wait', 1.5))
        break
wait(1)
