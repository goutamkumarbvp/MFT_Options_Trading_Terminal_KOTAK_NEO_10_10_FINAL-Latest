"""With the browser of this Windows, as it is: a page of our own takes the place of the AI. Its window comes beside Word, and what its Copy button gives comes into the page."""
import http.server, threading, winreg
from PIL import ImageGrab
from user import *
app.windows()
PAGE = '''<!doctype html><meta charset=utf-8><title>Nakal AI</title><body style="margin:0"><button style="width:100vw;height:100vh;font-size:30px" onclick="navigator.clipboard.write([new ClipboardItem({'text/plain':
new Blob(['Bharat ki rajdhani **Nayi Dilli** hai.'],{type:'text/plain'}),'text/html':new Blob(['<p>Bharat ki rajdhani <strong>Nayi Dilli</strong> hai.</p>'],{type:'text/html'})})]).then(()=>document.title='copied',e=>document.title=''+e)">Copy</button>'''
paths = []
def clipboard():
    """What is on it, for the log."""
    win32clipboard.OpenClipboard()
    try: return [win32clipboard.GetClipboardData(f) if win32clipboard.IsClipboardFormatAvailable(f) else None for f in (win32con.CF_UNICODETEXT, win32clipboard.RegisterClipboardFormat('HTML Format'))]
    finally: win32clipboard.CloseClipboard()
class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(s): paths.append(s.path); s.send_response(200); s.send_header('Content-Type', 'text/html; charset=utf-8'); s.end_headers(); s.wfile.write(PAGE.encode())
    def log_message(s, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 8123), Site); threading.Thread(target=server.serve_forever, daemon=True).start()
for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):               # no welcome pages of a browser that was never opened before
    for name, value in ((r'Software\Policies\Microsoft\Edge', 'HideFirstRunExperience'), (r'Software\Policies\Google\Chrome', 'PromotionalTabsEnabled')):
        try: winreg.SetValueEx(winreg.CreateKeyEx(root, name), value, 0, winreg.REG_DWORD, int('Edge' in name))
        except OSError as e: print(e)
def browsers(): return [h for h in tops() if win32gui.GetClassName(h) == 'Chrome_WidgetWin_1' and win32gui.GetWindowText(h)]
def story():
    d = Doc('Document1'); app.show(d); u = User(d); yield from window(); yield from choose('Apna AI app'); yield from fill('Naam', 'Nakal'); yield from fill('Website link ya .exe ka path', 'http://localhost:8123/?q={sawal}')
    win32gui.PostMessage(panel(), win32con.WM_CLOSE, 0, 0); yield 0.6; app.front(d); yield 0.6; yield from u.type('Mera lekh'); yield from u.enter(); yield 1; box = lambda: next((h for h in tops() if win32gui.GetWindowText(h) == 'AI se poochho'), 0); yield from until(box); old = browsers()
    f = next(h for t, h, r, v in controls(box()) if 'EDIT' in win32gui.GetClassName(h).upper()); r = win32gui.GetWindowRect(f); at(r[0] + 20, r[1] + 12, f); yield 0.4; keys('RAJDHANI KYA HAI'); yield 0.2; keys('\r')
    yield from until(lambda: any('q=rajdhani' in p for p in paths), 30); check('sawal asli browser me pahuncha', any('q=rajdhani' in p for p in paths), (paths, news()))
    screen = win32api.GetSystemMetrics(0); mine = lambda: [h for h in browsers() if h not in old and win32gui.GetWindowRect(h)[2] == screen and win32gui.GetWindowRect(h)[2] - win32gui.GetWindowRect(h)[0] <= max(480, screen // 2)]
    yield from until(mine, 15); check('chhoti window me, Word ke daayein', mine(), [(win32gui.GetWindowText(h), win32gui.GetWindowRect(h)) for h in browsers()]); yield 2
    for i in range(3):
        if len(d.dump()) > 1 and 'Nayi Dilli' in str(d.dump()): break
        r = win32gui.GetWindowRect(mine()[0]); at((r[0] + r[2]) // 2, (r[1] + r[3]) // 2, mine()[0]); yield from until(lambda: 'Nayi Dilli' in str(d.dump()), 5); print([win32gui.GetWindowText(h) for h in mine()], clipboard()); ImageGrab.grab().save(os.path.join(OUT, f'beside-{i}.png'))
    yield from settled(); t = [p['text'] for p in d.dump()]; check('Copy dabate hi jawab page me', t[:2] == ['Mera lekh', 'Bharat ki rajdhani Nayi Dilli hai.'], (t, news())); uniform(d, 'jawab'); check('Word saamne aaya', front() == 'OpusApp', front())
    for h in mine(): win32gui.PostMessage(h, win32con.WM_CLOSE, 0, 0)
run(story(), 90); server.shutdown(); finish()
