"""uv run --with pytest --with mcp==2.4.1 --with python-docx==1.2.0 pytest page-setter/word-mcp"""
import asyncio, json, sys
from pathlib import Path
import pytest
from docx import Document
from docx.shared import Inches, Pt
import page_setter_word as P

LONG = "The library serves four neighbourhoods and is run by a small staff with the help of many volunteers all year."


@pytest.fixture(autouse=True)
def home(tmp_path, monkeypatch):
    monkeypatch.setattr(P, "HOME", tmp_path / "home"); monkeypatch.setattr(P, "SAVED", tmp_path / "home/standard.json")


def messy(path, wide=False):
    d = Document(); s = d.sections[0]; s.left_margin, s.right_margin, s.top_margin = Inches(2), Inches(.4), Inches(.3)
    d.add_paragraph("Annual Report"); d.add_paragraph("")
    for i, t in enumerate(["1. Introduction", LONG, "", "", "1.1 Scope", LONG, "2. Budget", LONG]):
        p = d.add_paragraph(t); p.paragraph_format.space_after = Pt(i * 5); p.paragraph_format.line_spacing = 1 + i / 4; p.paragraph_format.left_indent = Pt(i * 9)
    for x in "ab":
        d.add_paragraph("item " + x, style="List Bullet")
    n = 8 if wide else 3
    t = d.add_table(2, n)
    for r in t.rows:
        for c in r.cells: c.text = "x"
    d.add_paragraph(LONG); d.save(path)


def test_file_is_uniform(tmp_path):
    f = tmp_path / "a.docx"; messy(f); before = f.read_bytes()
    out = P.set_file(f); assert f.read_bytes() == before
    d = Document(out["saved"]); s = d.sections[0]
    assert {s.left_margin, s.right_margin, s.top_margin, s.bottom_margin} == {Inches(1)}
    assert {p.paragraph_format.space_after for p in d.paragraphs} == {Pt(8)} and {p.paragraph_format.line_spacing for p in d.paragraphs} == {1.5}
    assert [p.style.name for p in d.paragraphs] == ["Title", "Heading 1", "Normal", "Heading 2", "Normal", "Heading 1", "Normal", "List Bullet", "List Bullet", "Normal"]
    assert [p.paragraph_format.space_before for p in d.paragraphs] == [0] * 9 + [Pt(8)]
    assert "contextualSpacing" not in d.styles.element.xml and "Page " in s.footer.paragraphs[0].text
    assert out["empty_paragraphs_removed"] == 3
    again = Document(P.set_file(out["saved"])["saved"])     # setting twice changes nothing
    assert again.element.body.xml == d.element.body.xml


def test_wide_table_turns_page_and_names(tmp_path):
    f = tmp_path / "b.docx"; messy(f, True); out = P.set_file(f); s = Document(out["saved"]).sections[0]
    assert s.page_width > s.page_height and s.left_margin == s.top_margin == Inches(1)
    assert P.set_file(f)["saved"].endswith("Page Set 2.docx")
    with pytest.raises(ValueError): P.set_file(f, out["saved"])
    with pytest.raises(ValueError): P.set_file(tmp_path / "x.doc")


def test_typed_margins(tmp_path):
    from docx.oxml import OxmlElement
    f = tmp_path / "m.docx"; messy(f); d = Document(f); d.settings.element.insert(0, OxmlElement("w:mirrorMargins")); d.save(f)
    cm = lambda s: [round(x.cm, 1) for x in (s.top_margin, s.bottom_margin, s.left_margin, s.right_margin)]
    answers = iter(["3", "1,5 cm", "abc", "99", "4", "2", ""]); P.ask_margins(lambda q: next(answers))
    d = Document(P.set_file(f)["saved"]); assert cm(d.sections[0]) == [3, 1.5, 4, 2] and "mirrorMargins" not in d.settings.element.xml
    w = sum(int(c.get(c.keys()[0])) for c in d.tables[0]._tbl.tblGrid); assert abs(w / 20 - (595.3 - 6 * 72 / 2.54)) < 1
    app, doc, ps, *_ = fake(["a", LONG]); P.set_open(app, doc, P.standard())
    assert [round(x * 2.54 / 72, 2) for x in (ps.TopMargin, ps.BottomMargin, ps.LeftMargin, ps.RightMargin)] == [3, 1.5, 4, 2] and ps.MirrorMargins is False
    answers = iter([""] * 5); P.ask_margins(lambda q: next(answers)); assert P.standard().left_cm == 4      # Enter keeps
    assert P.standard(left_cm=1).margins()[2] < 30 and P.standard().left_cm == 4                             # once only
    assert P.standard(margin_inch=1).margins() == [72] * 4                                                   # equal again
    with pytest.raises(ValueError): P.standard(left_cm=10, right_cm=10)


def test_letter_has_no_headings():
    t = ["To,", "The Manager", "City Bank", "Subject: Cheque book", "Dear Sir,", LONG, "Yours faithfully,", "A Customer"]
    assert set(P.plan([P.Para(x) for x in t], True)) == {"body"}


def test_limits():
    with pytest.raises(ValueError): P.standard(margin_inch=9)


# A stand-in for Word's object model that refuses any name Word does not have.
class Obj:
    def __init__(self, **k): self.__dict__.update(k)
    def __setattr__(self, k, v):
        if k not in self.__dict__: raise AttributeError(k)
        self.__dict__[k] = v
class Coll(list):
    Count = property(len)
    def __call__(self, i): return self[i - 1]
def fmt(): return Obj(SpaceBeforeAuto=True, SpaceAfterAuto=True, SpaceBefore=3, SpaceAfter=30, LineSpacingRule=0, LineSpacing=12, Alignment=0, LeftIndent=9, RightIndent=9, FirstLineIndent=9, KeepWithNext=False)
def fnt(): return Obj(Name="Arial", Size=9, SizeBi=9, Bold=0, Color=255)
def fake(texts):
    log = []; pars = Coll()
    for t in texts:
        r = Obj(Text=t + "\r", Font=fnt(), ShapeRange=Coll(), Fields=Coll(), Bookmarks=Coll(), ListFormat=Obj(ListType=0), Information=lambda n: False)
        r.__dict__["Delete"] = lambda t=t: log.append(t)
        pars.append(Obj(Range=r, Format=fmt(), OutlineLevel=10, Style=Obj(NameLocal="Normal")))
    ps = Obj(Orientation=0, PageWidth=1, PageHeight=1, LeftMargin=1, RightMargin=2, TopMargin=3, BottomMargin=4, Gutter=5, HeaderDistance=1, FooterDistance=1, LayoutMode=2, MirrorMargins=True)
    styles = {-1: Obj(NameLocal="Normal", Font=fnt(), ParagraphFormat=fmt()), -63: Obj(NameLocal="Title"), -2: Obj(NameLocal="H1"), -3: Obj(NameLocal="H2"), -4: Obj(NameLocal="H3")}
    class Styles:
        def __call__(self, i): return styles[i]
        def __iter__(self): return iter([])
    class Whole(Obj):
        def __setattr__(self, k, v): super().__setattr__(k, v)
    wf = fmt()
    foot = Obj(LinkToPrevious=False, Range=Obj(Text='Draft\r', Fields=Coll()))
    doc = Obj(Name="d.docx", FullName="C:\\d.docx", ProtectionType=-1, Sections=Coll([Obj(Range=Obj(Tables=Coll()), PageSetup=ps, Footers=lambda i: foot)]), Paragraphs=pars, Styles=Styles(), Content=Obj(Font=fnt(), ParagraphFormat=wf, End=1), Tables=Coll(), InlineShapes=Coll(), ComputeStatistics=lambda n: 1)
    rec = []
    app = Obj(UndoRecord=Obj(StartCustomRecord=lambda n: rec.append("start"), EndCustomRecord=lambda: rec.append("end")), ScreenUpdating=True, Documents=Coll([doc]), ActiveDocument=doc)
    return app, doc, ps, wf, log, rec


def test_open_document_calls():
    app, doc, ps, wf, log, rec = fake(["Annual Report", "", "1. Introduction", LONG, LONG])
    out = P.set_open(app, P.pick(app), P.Standard())
    assert {ps.LeftMargin, ps.RightMargin, ps.TopMargin, ps.BottomMargin} == {72} and ps.Gutter == 0
    assert (wf.SpaceBefore, wf.SpaceAfter, wf.LineSpacing, wf.LineSpacingRule) == (0, 8, 18, 5)
    assert log == [""] and rec == ["start", "end"] and app.ScreenUpdating and out["headings"] == 2
    assert [p.Style.NameLocal for p in doc.Paragraphs] == ["Title", "Normal", "H1", "Normal", "Normal"] and doc.Paragraphs[3].Format.Alignment == 3
    doc.__dict__["ProtectionType"] = 3
    with pytest.raises(RuntimeError): P.set_open(app, doc, P.Standard())


def watch(monkeypatch, sizes):
    """Runs auto mode over these document sizes; returns the size at each time it set the document."""
    app, doc, *_ = fake([LONG]); now, calls = [0], []
    doc.__dict__["Content"] = type("C", (), {"End": property(lambda s: sizes[min(now[0], len(sizes) - 1)])})()
    monkeypatch.setattr(P, "word", lambda: app); monkeypatch.setattr(P, "set_open", lambda *a: calls.append(sizes[now[0]]) or {"document": "d", "pages": 1})
    monkeypatch.setattr(P.time, "sleep", lambda n: now.__setitem__(0, now[0] + 1))
    P.auto(rounds=len(sizes)); return calls


def test_auto_mode(monkeypatch):
    assert watch(monkeypatch, [500, 900, 900, 900, 900, 900]) == [900]                          # one paste, set once
    assert watch(monkeypatch, [500, 600, 640, 645, 800, 803, 803, 803, 803]) == [803]           # an add-in writing in parts: once, at the end
    assert watch(monkeypatch, [500, 510, 522, 530, 530, 530, 530, 541]) == []                   # typing
    assert watch(monkeypatch, [900] * 6) == [] and watch(monkeypatch, [900, 300, 300, 300]) == []  # opened; deleted


def test_mcp_over_stdio(tmp_path):
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client
    f = tmp_path / "c.docx"; messy(f)
    async def go():
        async with stdio_client(StdioServerParameters(command=sys.executable, args=[str(Path(P.__file__)), "serve"])) as (r, w), ClientSession(r, w) as s:
            await s.initialize(); names = {t.name for t in (await s.list_tools()).tools}
            return names, await s.call_tool("set_word_file", {"path": str(f), "paragraph_gap_pt": 10, "left_cm": 4}), await s.call_tool("set_open_word_document", {})
    names, ok, live = asyncio.run(asyncio.wait_for(go(), 40))
    assert names == {"set_open_word_document", "paste_and_set", "set_word_file", "list_open_word_documents", "change_standard"}
    d = Document(json.loads(ok.content[0].text)["saved"]); assert {p.paragraph_format.space_after for p in d.paragraphs} == {Pt(10)} and round(d.sections[0].left_margin.cm, 1) == 4 and d.sections[0].right_margin == Inches(1)
    if sys.platform != "win32": assert "Windows only" in live.content[0].text
