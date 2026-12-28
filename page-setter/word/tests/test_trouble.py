# What goes wrong on real computers: a damaged settings file, a locked one, a Page Setter that runs as administrator. And taking the program off the computer.
# trouble:temp: there is no folder for temporary files, so an answer cannot be put into Word. Nothing else may wait for that.
from user import *
import shutil, winreg, win32api, win32file, win32event, win32security
app.windows()
home = os.path.expandvars(r'%LOCALAPPDATA%\PageSetter'); exe = home + r'\PageSetter.exe'; settings = home + r'\settings.txt'; spare = os.path.join(OUT, 'spare.exe'); shutil.copy(exe, spare)
links = [os.path.expandvars(x) + r'\Page Setter.lnk' for x in (r'%USERPROFILE%\Desktop', r'%APPDATA%\Microsoft\Windows\Start Menu\Programs')]; apps = r'Software\Microsoft\Windows\CurrentVersion\Uninstall\PageSetter'
d = Doc('Document1'); app.show(d); u = User(d)
def start(*how): return subprocess.Popen([exe, *how], **NONE)
def box(): return next((h for h in tops() if win32gui.GetClassName(h) == '#32770' and win32gui.GetWindowText(h).startswith('Page Setter')), 0)
def gone():
    """Closes it, as RUN-ALL.bat does before it puts a newer one there."""
    t = time.time(); p = start('quit'); yield from until(lambda: p.poll() is not None, 20); print('quit:', round(time.time() - t, 1), 's'); return time.time() - t
def listed():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, apps) as k: return [winreg.QueryValueEx(k, n)[0] for n in ('DisplayName', 'DisplayVersion', 'UninstallString')]
    except OSError: return None
def version(): v = win32api.GetFileVersionInfo(exe, '\\')['FileVersionMS']; return f'{v >> 16}.{v & 0xFFFF}'
def new(name):
    n = Doc(name); app.show(n); yield from until(lambda: page(n)); return n
def story():
    yield from ready(4)
    took = yield from gone(); check('band hona: turant', took < 4, took)
    # the computer was switched off while it was written, or someone has been at it
    open(settings, 'wb').write(b'\0' * 300 + b'\r\nTop = 1e999\r\nLeft = 99999999999999999999\r\nRight = abc\r\nSize = -5\r\nAuto = shayad\r\nBottom = 3\r\n')
    start(); yield from until(lambda: seen('Word se juda hai')); check('kharab settings file: phir bhi juda', seen('Word se juda hai') and not box(), [c[0] for c in controls() if c[3]])
    n = yield from new('Document2'); check('kharab ki jagah default, sahi wali rahi', page(n) or (n.page['TopMargin'], n.page['LeftMargin'], round(n.page['BottomMargin'], 1)) == (72, 72, 85.0), n.page)
    p = start('new'); yield from until(lambda: p.poll() is not None); check('Windows ki app list me, desktop aur Start menu me', listed() == ['Page Setter', version(), f'"{exe}" remove'] and all(map(os.path.exists, links)), (listed(), [*map(os.path.exists, links)]))
    # something else has the file open
    click('Neeche page number lagao'); yield from until(lambda: os.path.exists(settings) and 'Numbers = False' in open(settings, encoding='utf-8-sig').read()); yield 1
    h = win32file.CreateFile(settings, win32file.GENERIC_READ | win32file.GENERIC_WRITE, 0, None, win32file.OPEN_EXISTING, 0, None)
    click('Neeche page number lagao'); yield from until(lambda: seen('save nahi hui')); check('settings file band: bataya', seen('save nahi hui'), news()); h.Close(); yield 0.5
    click('Neeche page number lagao'); yield 0.5; click('Neeche page number lagao'); yield from until(lambda: 'Numbers = True' in open(settings, encoding='utf-8-sig').read()); check('uske baad save hui', 'Numbers = True' in open(settings, encoding='utf-8-sig').read() and not os.path.exists(settings + '.new'))
    app.front(n); w = User(n); yield 0.5; yield from w.line('Page Setter uske baad bhi kaam karta hai.', 40); yield from settled(4); uniform(n, 'uske baad')
    # one that runs as administrator lets no other in
    yield from gone(); sd = win32security.SECURITY_DESCRIPTOR(); sd.SetSecurityDescriptorDacl(1, win32security.ACL(), 0); sa = win32security.SECURITY_ATTRIBUTES(); sa.SECURITY_DESCRIPTOR = sd
    held = win32event.CreateEvent(sa, 0, 0, 'PageSetter.Show'); p = start(); yield from until(box)
    check('administrator wala chalu ho: bataya', box() and seen('Run as administrator', box()), [c[0] for c in controls(box())] if box() else p.poll()); held.Close()
    if box(): click('OK', of=box()); yield from until(lambda: p.poll() is not None)
    # taken off the computer
    os.makedirs(home + r'\templates', exist_ok=True); mine = home + r'\templates\Mera.txt'; open(mine, 'w').write('Top = 3\n')
    start('quiet'); yield from until(lambda: panel(), 15); yield 1; start('remove'); yield from until(box); click('&No', of=box()); yield 1; check('Nahi: kuch nahi hata', os.path.exists(exe) and os.path.exists(settings) and listed())
    start('remove'); yield from until(box); click('&Yes', of=box()); yield from until(lambda: not os.path.exists(exe), 25); yield 0.5
    check('hataya: program, setting, icon, list se', not os.path.exists(exe) and not any(map(os.path.exists, links)) and not listed() and not panel(), (os.listdir(home), [*map(os.path.exists, links)], listed()))
    check('template aur copies nahi hati', os.listdir(home) in (['templates'], ['backup', 'templates']) and os.path.exists(mine), os.listdir(home))
    shutil.copy(spare, exe); os.remove(spare); shutil.rmtree(home + r'\templates')
def nowhere():
    yield from ready(4); yield from gone(); subprocess.Popen([exe], env=dict(os.environ, TEMP=r'C:\nahi hai', TMP=r'C:\nahi hai'), **NONE); yield from until(lambda: seen('Word se juda hai')); app.front(d); yield 0.5
    note = home + r'\jawab.txt'
    if os.path.exists(note): os.remove(note)
    yield from u.line('/gpt chhota sawal'); yield from until(lambda: os.path.exists(note), 15); yield 1; t = [p['text'] for p in d.dump()]
    check('jawab Word me nahi lag paya: Notepad me', os.path.exists(note) and 'Nayi Dilli' in open(note, encoding='utf-8-sig').read() and seen('Notepad me khol diya'), news()); check('sawal wahin hai, ek baar', t.count('/gpt chhota sawal') == 1 and 'Bharat ki rajdhani Nayi Dilli hai.' not in t, t)
    app.front(d); u.click(d.main.end - 1); yield from u.enter(); yield from u.paste([P('Uske baad paste kiya hua paragraph.', f=dict(Name='Verdana', Size=9.0)), P('Aur ek.', f=dict(Name='Verdana', Size=9.0))]); yield from settled(4); uniform(d, 'uske baad')
    click('Khule document se jodo'); yield from until(lambda: seen('Template nahi bana')); check('template nahi bana: bataya', seen('Template nahi bana'), news())
    click('Abhi set karo'); yield from until(lambda: seen('Poora document set ho gaya')); check('baaki sab chalta raha', seen('Poora document set ho gaya'), news())
run(nowhere() if os.environ.get('PS_DATA') == 'temp' else story(), 85); finish()
