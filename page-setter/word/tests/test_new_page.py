from user import *
app.windows()
d = Doc('Document1', new='365' in os.environ.get('PS_DATA', '')); app.show(d); u = User(d)           # looks like Word 2019, or like Microsoft 365
def story():
    yield from ready(4)
    check('naya page apne aap A4, 1 inch margin', page(d), d.page)
    check('page number', ''.join(p.text for p in d.foot.paras) == 'Page 1 of 1', d.foot.paras[0].text)
    check('naya page: undo saaf, save ka sawal nahi', d.saved and d.undo == 0, (d.saved, d.undo))
    yield from u.line('Diwali ka tyohar')
    yield 1.2
    yield from u.line('Diwali bharat ka sabse bada tyohar hai aur ise poore desh me bahut khushi ke saath manaya jata hai.', 30)
    yield from until(lambda: d.dump()[0]['style'] == 'Title'); yield from settled()
    show(d)
    uniform(d, 'typing')
    check('pehli line title bani', d.dump()[0]['style'] == 'Title', d.dump()[0])
    # something was typed before Page Setter saw the document: Word must still ask to save it
    e = Doc('Document2'); e.main.paras = [P('Pehle se likha.')]; e.saved = False; app.show(e); yield from until(lambda: page(e)); yield 0.8
    check('pehle se likha hua: page set, save ka sawal bacha', page(e) and not e.saved and e.dump()[0]['text'] == 'Pehle se likha.', (e.page, e.saved, e.dump()))
run(story(), 40); finish()
