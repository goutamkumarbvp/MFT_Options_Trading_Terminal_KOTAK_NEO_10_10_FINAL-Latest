"""Page Setter on a real Windows, without Word: RUN-ALL.bat as a user starts it, the quick checks, then tests with the stand-in for Word.
windows.py work [test[:data]]...     work: a folder for what comes out"""
import ctypes, glob, io, os, re, shutil, subprocess, sys, time, urllib.request, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); WORD = os.path.dirname(HERE)
OUT = os.path.abspath(sys.argv[1]); TESTS = sys.argv[2:] or 'new_page typing paste old_file documents grammar wide_table closed window template own_ai:program speed trouble long'.split()
HOME = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter'); EXE = os.path.join(HOME, 'PageSetter.exe'); NET = os.path.expandvars(r'%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe')
bad = []

def tell(kind, title, text):
    """Also at the pull request itself."""
    print(f'== {title}\n{text}', flush=True)
    print(f'::{kind} title={title}::' + text[:4000].replace('%', '%25').replace('\r', '').replace('\n', '%0A'), flush=True)

def check(what, ok, more=''):
    if not ok: bad.append(what)
    return ('ok   ' if ok else 'FAIL ') + what + ('' if ok else '   ' + str(more))

def run(args, **more): return subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **more)
def windows(title): return ctypes.windll.user32.FindWindowW(None, title)
def picture(name):
    from PIL import ImageGrab
    try: ImageGrab.grab().save(os.path.join(OUT, name + '.png'))
    except OSError as e: print('no picture', e)

os.makedirs(OUT, exist_ok=True); os.makedirs(HOME, exist_ok=True)
ctypes.windll.user32.SetProcessDPIAware(); ctypes.windll.user32.SystemParametersInfoW(0x2001, 0, None, 3)        # a program may come to the front by itself, as with a click

# the names that Word has, from Microsoft's own package
nuget = 'https://api.nuget.org/v3-flatcontainer/microsoft.office.interop.word/15.0.4797.1004/microsoft.office.interop.word.15.0.4797.1004.nupkg'
z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(nuget).read())); dll = os.path.join(OUT, 'Microsoft.Office.Interop.Word.dll')
open(dll, 'wb').write(z.read(next(n for n in z.namelist() if n.endswith('Microsoft.Office.Interop.Word.dll'))))
print(run([sys.executable, os.path.join(HERE, 'interop.py'), dll, os.path.join(OUT, 'word15.json')]).stdout.decode()); os.remove(dll)

# as a user does it, in a folder with blanks in its name. No page of an AI opens: the user's own one was chosen, and has no address yet
d = os.path.join(OUT, 'My Files', 'word'); shutil.copytree(os.path.join(WORD, 'src'), os.path.join(d, 'src')); shutil.copy(os.path.join(WORD, 'RUN-ALL.bat'), d)
open(os.path.join(HOME, 'settings.txt'), 'w').write('Ai = Apna AI app\n')
said = []
for again in (False, True):
    t = time.time(); f = os.path.join(OUT, f'run-all-{int(again)}.txt')            # not a pipe: the program that stays running would keep it open
    with open(f, 'wb') as to: code = subprocess.run(['cmd', '/c', os.path.join(d, 'RUN-ALL.bat')], cwd=d, stdin=subprocess.DEVNULL, stdout=to, stderr=to, timeout=120).returncode
    text = open(f, 'rb').read().decode('utf-8', 'replace'); took = time.time() - t
    said += [f'--- {took:.1f} s, exit code {code}', text.strip(), check('taiyar ho raha hai: sirf pehli baar', ('taiyar ho raha hai' in text) != again), check('Word nahi mila: bataya', 'Word nahi mila' in text and code == 1, text), check('window khuli', windows('Page Setter'))]
    if not again: picture('run-all')
tell('notice', 'RUN-ALL.bat', '\n'.join(said))
subprocess.run([EXE, 'quit'], timeout=30)

exe = os.path.join(OUT, 'tests.exe'); src = os.path.join(WORD, 'src'); shutil.copy(os.path.join(HERE, 'answer.md'), OUT)
r = run([NET, '/nologo', '/codepage:65001', '/main:PageSetter.Tests', '/out:' + exe, *(f'/resource:{src}\\{n}.txt,{n}' for n in ('words-en', 'words-hi')), '/r:System.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', os.path.join(HERE, 'Tests.cs'), src + r'\*.cs'])
text = r.stdout.decode('utf-8', 'replace') + (run([exe], cwd=OUT).stdout.decode('utf-8', 'replace') if r.returncode == 0 else '')
lines = [x for x in text.splitlines() if 'FAIL' in x or 'error' in x or re.match(r'\d+ ok', x)]; ok = r.returncode == 0 and re.search(r'^\d+ ok, 0 FAIL', text, re.M)
if not ok: bad.append('quick checks')
tell('notice' if ok else 'error', 'Quick checks', '\n'.join(lines) or text[-3000:])

os.makedirs(r'C:\Meri AI', exist_ok=True); print(run([NET, '/nologo', '/target:winexe', r'/out:C:\Meri AI\meri-ai.exe', '/r:System.Windows.Forms.dll', os.path.join(HERE, 'OwnAi.cs')]).stdout.decode('utf-8', 'replace'))
for name in TESTS:
    script, _, data = name.partition(':'); t = name.replace(':', '_')
    for f in ('log.txt', 'settings.txt', 'chhode.txt', 'jawab.txt'):
        if os.path.exists(os.path.join(HOME, f)): os.remove(os.path.join(HOME, f))
    for f in ('backup', 'templates'): shutil.rmtree(os.path.join(HOME, f), True)
    env = dict(os.environ, PS_OUT=OUT, PS_TEST=t, PS_DATA=data, PS_WORD='16.0', PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1')
    p = subprocess.Popen([EXE, 'quiet'], env=env); start = time.time()
    try: r = run([sys.executable, os.path.join(HERE, f'test_{script}.py')], env=env, timeout=150); text = r.stdout.decode('utf-8', 'replace')
    except subprocess.TimeoutExpired: text = 'FAIL no end'
    picture(t); subprocess.run([EXE, 'quit'], timeout=30)
    out = os.path.join(OUT, f'out-{t}.txt'); text += open(out, encoding='utf-8').read() if os.path.exists(out) else 'FAIL no result'
    log = os.path.join(HOME, 'log.txt'); text += '\nlog: ' + open(log, encoding='utf-8-sig').read()[:1500] if os.path.exists(log) else ''
    ok = re.search(r'^\d+ ok, 0 FAIL', text, re.M) and 'Traceback' not in text
    if not ok: bad.append(t)
    tell('notice' if ok else 'error', f'{t}: {time.time() - start:.0f} s', '\n'.join(x[:300] for x in text.splitlines() if re.match(r'ok|FAIL|\d+ ok|log', x) or 'Error' in x or 'Traceback' in x or not ok)[-3900:])
print('bad:', bad); sys.exit(bool(bad))
