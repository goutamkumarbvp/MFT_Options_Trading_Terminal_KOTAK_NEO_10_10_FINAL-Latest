from user import *
app.windows()
d = Doc('Document1'); app.show(d); u = User(d)
d.main.paras = [P('Page Setter chalu hone se pehle paste kiya hua text, jo abhi save nahi hua hai aur kaafi lamba bhi hai.', f=dict(Name='Verdana', Size=9.0)), P(), P('Doosra paragraph.', d=dict(SpaceAfter=0.0))]; d.sel.s = d.sel.e = d.main.end - 1
def story():
    yield from ready(8); yield 1.5
    uniform(d, 'pehle se paste kiya hua'); check('page bhi', page(d))
    # a dialog opens right after a paste and closes later
    yield from u.enter(); yield from u.paste([P('Dialog khulne se pehle paste kiya.', f=dict(Name='Arial', Size=20.0)), P('Aur yeh bhi.', f=dict(Name='Arial', Size=20.0))])
    yield 0.3; Filter.on = 1; yield 2; Filter.on = 2; yield 1; Filter.on = 0; check('dialog khula tha, calls wapas hui', Filter.turned > 3, Filter.turned); yield 2.6
    uniform(d, 'dialog ke baad'); check('screen chalu', app.updating)
    # saved under a name: still ours, not treated as an old file
    d.name = 'Mera kaam.docx'; d.path = 'C:\\Users\\root\\Documents'; yield 1.2
    n = len(calls); yield from u.type('Save ke baad likha.'); yield from u.enter(); yield 1.4; uniform(d, 'save as ke baad')
    # a second, new document in its own window
    e = Doc('Document2'); app.show(e); v = User(e); yield 1.6
    check('doosra document bhi set', page(e)); yield from v.line('Doosre document me likha'); yield 1.3; uniform(e, 'doosra document')
    # back to the first by clicking on it, then the second is closed
    app.front(d); yield 0.7; app.docs.remove(e); win32gui.DestroyWindow(e.hwnd); yield 0.8
    yield from u.line('Wapas pehle document me.'); yield 1.4; uniform(d, 'wapas pehla')
    # header: nothing is touched there
    d.sel.story = d.foot; d.sel.s = d.sel.e = 0; before = d.undo; yield 1.2; d.sel.story = d.main; d.sel.s = d.sel.e = d.main.end - 1; check('footer me cursor: kuch nahi badla', d.undo == before)
    # Word closes and opens again
    app.docs.remove(d); win32gui.DestroyWindow(d.hwnd); yield 1.4
    f = Doc('Document1'); app.show(f); w = User(f); yield 2; check('Word dobara khulne par khud juda', page(f)); yield from w.line('PHIR SE'); yield from w.line('Word dobara khola aur likhna shuru kiya, sab kuch apne aap set hona chahiye.'); yield 1.4; show(f); uniform(f, 'dobara khula Word')
run(story(), 70); finish()
