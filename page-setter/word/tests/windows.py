"""Page Setter on a real Windows, without Word: installed as a user does it, the quick checks, then tests with the stand-in for Word.
windows.py work test[:data]...     work: a folder for what comes out. SETUP: the setup to install it with; without it, RUN-ALL.bat does it"""
import base64, ctypes, glob, io, os, re, shutil, subprocess, sys, time, urllib.request, winreg, zipfile
import win32api, win32com.client, win32con, win32gui
HERE = os.path.dirname(os.path.abspath(__file__)); WORD = os.path.dirname(HERE)
OUT = os.path.abspath(sys.argv[1]); TESTS = sys.argv[2:]
HOME = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter'); EXE = os.path.join(HOME, 'PageSetter.exe'); NET = os.path.expandvars(r'%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe')
bad = []
for f in (sys.stdout, sys.stderr): f.reconfigure(encoding='utf-8')

def tell(kind, title, text):
    """Also at the pull request itself."""
    print(f'== {title}\n{text}', flush=True)
    print(f'::{kind} title={title}::' + text[:4000].replace('%', '%25').replace('\r', '').replace('\n', '%0A'), flush=True)

def check(what, ok, more=''):
    if not ok: bad.append(what)
    return ('ok   ' if ok else 'FAIL ') + what + ('' if ok else '   ' + str(more))

def run(args, **more): return subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **more)
def opened(title):
    """Waits for a window."""
    end = time.time() + 10
    while not ctypes.windll.user32.FindWindowW(None, title) and time.time() < end: time.sleep(0.1)
    return time.time() < end
def picture(name):
    from PIL import ImageGrab
    try: ImageGrab.grab().save(os.path.join(OUT, name + '.png'))
    except OSError as e: print('no picture', e)

os.makedirs(OUT, exist_ok=True); os.makedirs(HOME, exist_ok=True)
ctypes.windll.user32.SetProcessDPIAware(); ctypes.windll.user32.SystemParametersInfoW(0x2001, 0, None, 3)        # a program may come to the front by itself, as with a click
win32com.client.Dispatch('Shell.Application').MinimizeAll()                      # the desktop, with nothing of the runner in front of it

# the names that Word and Excel have, from Microsoft's own packages
for of, version in ('Word', '15.0.4797.1004'), ('Excel', '15.0.4420.1017'):
    name = f'Microsoft.Office.Interop.{of}'; nuget = f'https://api.nuget.org/v3-flatcontainer/{name}/{version}/{name}.{version}.nupkg'.lower()
    z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(nuget).read())); dll = os.path.join(OUT, name + '.dll')
    open(dll, 'wb').write(z.read(next(n for n in z.namelist() if n.endswith(name + '.dll'))))
    print(run([sys.executable, os.path.join(HERE, 'interop.py'), dll, os.path.join(OUT, of.lower() + '15.json')]).stdout.decode()); os.remove(dll)

def by_bat():
    """In a folder with blanks in its name."""
    d = os.path.join(OUT, 'My Files', 'word'); shutil.copytree(os.path.join(WORD, 'src'), os.path.join(d, 'src')); shutil.copy(os.path.join(WORD, 'RUN-ALL.bat'), d)
    for again in (False, True):
        t = time.time(); f = os.path.join(OUT, f'run-all-{int(again)}.txt')        # not a pipe: the program that stays running would keep it open
        with open(f, 'wb') as to: code = subprocess.run(['cmd', '/c', os.path.join(d, 'RUN-ALL.bat')], cwd=d, stdin=subprocess.DEVNULL, stdout=to, stderr=to, timeout=120).returncode
        text = open(f, 'rb').read().decode('utf-8', 'replace'); took = time.time() - t
        yield from (f'--- {took:.1f} s, exit code {code}', text.strip(), check('taiyar ho raha hai: sirf pehli baar', ('taiyar ho raha hai' in text) != again), check('Word nahi mila: bataya', 'Word nahi mila' in text and code == 1, text), check('window khuli', opened('Page Setter')))
        if not again: picture('run-all')

def show(names, most=9):
    """Pictures of the screen, as text in the log."""
    from PIL import Image
    for f in sorted(glob.glob(os.path.join(OUT, names + '.png')))[:most]:
        b = io.BytesIO(); Image.open(f).convert('RGB').save(b, 'JPEG', quality=60); b = base64.b64encode(b.getvalue()).decode(); print('@@@', os.path.basename(f)); print(*(b[i:i + 1000] for i in range(0, len(b), 1000)), '@@@', sep='\n', flush=True)

def until(known, most=30):
    end = time.time() + most
    while not known() and time.time() < end: time.sleep(0.1)
    return known()
def button(text):
    """A button that can be pressed, in any window."""
    all_ = []
    def child(h, _):
        if win32gui.IsWindowVisible(h) and win32gui.IsWindowEnabled(h) and win32gui.GetClassName(h) == 'Button' and win32gui.GetWindowText(h).replace('&', '') == text: all_.append(h)
    def top(h, _):
        try: win32gui.EnumChildWindows(h, child, None)
        except win32gui.error: pass                                             # it has closed, or has nothing in it
    win32gui.EnumWindows(top, None); return all_ and all_[0]
def press(text):
    """With the mouse, as a user does it."""
    if not until(lambda: button(text)): raise SystemExit(f'no button "{text}"')
    left, top, right, bottom = win32gui.GetWindowRect(button(text)); at = (left + right) // 2, (top + bottom) // 2
    for _ in range(5): win32api.SetCursorPos(at); time.sleep(0.05)
    for how in (win32con.MOUSEEVENTF_LEFTDOWN, win32con.MOUSEEVENTF_LEFTUP): win32api.mouse_event(how, 0, 0); time.sleep(0.05)
def cut_off(text):
    """What does not fit where it stands, in the window with this button. Windows lends no font to another program: this one makes its own like it."""
    font = win32gui.LOGFONT(); font.lfFaceName = 'MS Shell Dlg'; font.lfHeight = -11; font = win32gui.CreateFontIndirect(font); all_ = []
    def child(h, _):
        said = win32gui.GetWindowText(h); room = win32gui.GetClientRect(h); d = win32gui.GetDC(h); win32gui.SelectObject(d, font)
        needs = win32gui.DrawText(d, said, -1, room, win32con.DT_CALCRECT | win32con.DT_WORDBREAK)[0]; win32gui.ReleaseDC(h, d)
        if win32gui.IsWindowVisible(h) and win32gui.GetClassName(h) == 'Static' and said and needs > room[3]: all_.append((said, needs, room[3]))
    win32gui.EnumChildWindows(win32gui.GetAncestor(button(text), 2), child, None); return all_
def value(key, name):
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\Windows\CurrentVersion' + key) as k: return winreg.QueryValueEx(k, name)[0]
    except FileNotFoundError: return None
def by_setup():
    """Without a window; then with its window over the one that runs; off the computer; and once more, for the tests."""
    links = [os.path.expandvars(x) for x in (r'%USERPROFILE%\Desktop\Page Setter.lnk', r'%APPDATA%\Microsoft\Windows\Start Menu\Programs\Page Setter.lnk')]
    def quietly(): t = time.time(); return subprocess.run([SETUP, '/S'], timeout=60).returncode, round(time.time() - t, 1)
    code, took = quietly(); yield f'--- {os.path.getsize(SETUP)} bytes, {took} s, exit code {code}'
    of = win32api.GetFileVersionInfo(EXE, '\\'); version = f"{of['FileVersionMS'] >> 16}.{of['FileVersionMS'] & 0xFFFF}"
    yield check('install hua: program, madad, icon, Windows ki list', code == 0 and all(map(os.path.exists, [EXE, os.path.join(HOME, 'README.txt'), *links])) and value(r'\Uninstall\PageSetter', 'DisplayVersion') == version, (code, os.listdir(HOME), [*map(os.path.exists, links)]))
    modules = lambda: run(['tasklist', '/m', 'clr.dll']).stdout.decode(errors='replace')
    yield check('chalu hai, Windows ke apne .NET 4 par, 64-bit', until(lambda: 'PageSetter.exe' in modules()), modules()); yield check('window nahi khuli', not win32gui.FindWindow(None, 'Page Setter') or not win32gui.IsWindowVisible(win32gui.FindWindow(None, 'Page Setter')))
    p = subprocess.Popen([SETUP]); until(lambda: button('Install karo')); time.sleep(1); picture('setup-1'); lost = cut_off('Install karo'); press('Install karo'); until(lambda: button('Theek hai')); time.sleep(1); picture('setup-2'); lost += cut_off('Theek hai'); yield check('setup me poora text dikhta hai', not lost, lost)
    auto = 'Computer ke saath apne aap chalu ho'; ticked = lambda: until(lambda: button(auto)) and win32gui.SendMessage(button(auto), win32con.BM_GETCHECK, 0, 0)
    yield check('pehle se laga tha, bina is tick ke: waisa hi raha', ticked() == 0); press(auto); time.sleep(0.3); press('Theek hai')
    yield check('Word nahi mila: bataya', until(lambda: button('OK'))); time.sleep(1); picture('setup-3'); press('OK'); yield check('setup band hua', p.wait(30) == 0, p.returncode); yield check('window khuli', opened('Page Setter'))
    yield check('computer ke saath chalu hoga', (value(r'\Run', 'PageSetter') or '').endswith('PageSetter.exe" quiet'), value(r'\Run', 'PageSetter')); picture('setup-4')
    subprocess.Popen([EXE, 'remove']); until(lambda: button('Yes')); time.sleep(0.5); picture('setup-5'); press('Yes')
    left = lambda: [x for x in (HOME, *links) if os.path.exists(x)] + [x for x in (value(r'\Run', 'PageSetter'), value(r'\Uninstall\PageSetter', 'DisplayName')) if x]
    yield check('computer se hata: kuch nahi bacha', until(lambda: not left()), left() + (os.listdir(HOME) if os.path.exists(HOME) else []))
    p = subprocess.Popen([SETUP]); press('Install karo'); yield check('nayi jagah: computer ke saath chalu hone par tick hai', ticked() == 1); press('Page Setter, mera AI aur Word abhi kholo'); time.sleep(0.3); press('Theek hai'); yield check('bina khole band hua', p.wait(30) == 0 and not win32gui.FindWindow(None, 'Page Setter'))

SETUP = os.environ.get('SETUP')
open(os.path.join(HOME, 'settings.txt'), 'w').write('Ai = Apna AI app\n')            # no page of an AI opens: this one has no address yet
said = []
try:
    for line in by_setup() if SETUP else by_bat(): said.append(line)
except (Exception, SystemExit) as e: said.append(check('bina ruke poora hua', False, repr(e))); picture('stopped')
tell('error' if bad else 'notice', 'Setup' if SETUP else 'RUN-ALL.bat', '\n'.join(said)); show('setup-*' if SETUP else 'run-all*')
subprocess.run([EXE, 'quit'], timeout=30)

exe = os.path.join(OUT, 'tests.exe'); src = os.path.join(WORD, 'src'); shutil.copy(os.path.join(HERE, 'answer.md'), OUT); shutil.copytree(os.path.join(HERE, 'drive'), os.path.join(OUT, 'drive'))
r = run([NET, '/nologo', '/codepage:65001', '/main:PageSetter.Tests', '/out:' + exe, *(f'/resource:{src}\\{n}.txt,{n}' for n in ('words-en', 'words-hi')), '/r:System.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', '/r:System.Xml.dll', '/r:System.Security.dll', os.path.join(HERE, 'Tests.cs'), src + r'\*.cs'])
text = r.stdout.decode('utf-8', 'replace') + (run([exe], cwd=OUT).stdout.decode('utf-8', 'replace') if r.returncode == 0 else '')
lines = [x for x in text.splitlines() if 'FAIL' in x or 'error' in x or re.match(r'\d+ ok', x)]; ok = r.returncode == 0 and re.search(r'^\d+ ok, 0 FAIL', text, re.M)
if not ok: bad.append('quick checks')
tell('notice' if ok else 'error', 'Quick checks', '\n'.join(lines) or text[-3000:])
rtf, read = os.path.join(OUT, 'letter.rtf'), os.path.join(OUT, 'letter.txt'); open(rtf, 'w').write(r'{\rtf1\ansi{\fonttbl{\f0 Arial;}}\f0 Kiran Verma ka tabadla ho gaya.\par}')
t = time.time(); code = run([EXE, 'read', rtf, read]).returncode; took = time.time() - t; ok = os.path.exists(read) and 'Kiran Verma' in open(read, encoding='utf-8-sig').read()
tell('notice' if ok else 'error', 'The reader of Windows itself', f'{took:.1f} s, exit code {code}')
if not ok: bad.append('RTF')

os.makedirs(r'C:\Meri AI', exist_ok=True); print(run([NET, '/nologo', '/target:winexe', r'/out:C:\Meri AI\meri-ai.exe', '/r:System.Windows.Forms.dll', os.path.join(HERE, 'OwnAi.cs')]).stdout.decode('utf-8', 'replace'))
for name in TESTS:
    script, _, data = name.partition(':'); t = name.replace(':', '_')
    for f in ('log.txt', 'settings.txt', 'chhode.txt', 'jawab.txt', 'drive.dat', 'chatgpt.dat'):
        if os.path.exists(os.path.join(HOME, f)): os.remove(os.path.join(HOME, f))
    for f in ('backup', 'templates', 'sheets'): shutil.rmtree(os.path.join(HOME, f), True)
    env = dict(os.environ, PS_OUT=OUT, PS_TEST=t, PS_DATA=data, PS_WORD='16.0', PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1')
    p = subprocess.Popen([EXE, 'quiet'], env=env); start = time.time()
    try: r = run([sys.executable, os.path.join(HERE, f'test_{script}.py')], env=env, timeout=300); text = r.stdout.decode('utf-8', 'replace')
    except subprocess.TimeoutExpired: text = 'FAIL no end'
    subprocess.run([EXE, 'quit'], timeout=30)
    out = os.path.join(OUT, f'out-{t}.txt'); text += open(out, encoding='utf-8').read() if os.path.exists(out) else 'FAIL no result'
    log = os.path.join(HOME, 'log.txt'); text += '\nlog: ' + open(log, encoding='utf-8-sig').read()[:1500] if os.path.exists(log) else ''
    ok = re.search(r'^\d+ ok, 0 FAIL', text, re.M) and 'Traceback' not in text
    if not ok: bad.append(t)
    tell('notice' if ok else 'error', f'{t}: {time.time() - start:.0f} s', '\n'.join(x[:1500 if x.startswith('FAIL') or 'Error' in x else 300] for x in text.splitlines() if re.match(r'ok|FAIL|\d+ ok|log', x) or 'Error' in x or 'Traceback' in x or not ok)[-3900:])
    show(f'seen-{t}-*'); ok or show(f'fail-{t}-*', 4)
print('bad:', bad); sys.exit(bool(bad))
