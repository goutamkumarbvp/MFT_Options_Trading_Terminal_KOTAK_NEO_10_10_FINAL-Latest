"""A stand-in for Word 2007 and every later version, in its own process, with Word's window classes and COM objects.
Strict: a name that this version of Word does not have is refused, and so is a wrong number of arguments."""
import collections, copy, ctypes, json, os, pickle, re, subprocess, sys, threading, time, zipfile, weakref
import pythoncom, win32gui, win32con, win32api, win32event, winerror
from ctypes import wintypes
from win32com.server.policy import DynamicPolicy
from win32com.server.exception import COMException
from win32com.server.util import wrap
from win32com.client import VARIANT
import lxml.etree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ['PS_OUT']                                                       # the work folder
VERSION = os.environ.get('PS_WORD') or '16.0'; V = int(float(VERSION))           # 12.0 = Word 2007, 14.0 = 2010, 15.0 = 2013, 16.0 = 2016 and every later one
NEWEST, LIST = (json.load(open(os.path.join(OUT, f'word{v}.json')))['types'] for v in (15, min(V, 15)))
PIA = {'Application': '_Application', 'Document': '_Document', 'Font': '_Font', 'ParagraphFormat': '_ParagraphFormat'}
UNDEF = 9999999
AUTO = -16777216
calls = {}; wrote = [0.0]                                                        # how often each thing was asked for; when something was changed last
NAMES = dict(enumerate(sorted({m for t in NEWEST.values() for m in t['members']}), 1000)); NUMBERS = {name: n for n, name in NAMES.items()}          # the same in every Word, as those of its type library
R4 = lambda v: VARIANT(pythoncom.VT_R4, float(v))


class Strict(DynamicPolicy):
    def _getdispid_(self, name, fdex):
        ob = self._obj_
        if name not in ob.LIST[ob.PIA.get(ob.T, ob.T)]['members']: raise COMException(scode=winerror.DISP_E_UNKNOWNNAME, desc=f'{ob.T}.{name}')
        return ob.NUMBERS[name]
    def _invokeex_(self, dispid, *a):
        self._dyn_dispid_to_name_ = self._obj_.NAMES
        return DynamicPolicy._invokeex_(self, dispid, *a)


class Com:
    T = None
    LIST, PIA, NAMES, NUMBERS, REAL, POLICY = LIST, PIA, NAMES, NUMBERS, staticmethod(R4), Strict
    def _dynamic_(self, name, lcid, flags, args):
        m = self.LIST[self.PIA.get(self.T, self.T)]['members'][name]
        kind = 'set' if flags & 4 else 'get' if 'get' in m else 'call'
        if kind not in m: raise COMException(scode=winerror.DISP_E_MEMBERNOTFOUND, desc=f'{self.T}.{name} {kind}')
        most = m[kind]['n']; least = sum(1 for _, opt in m[kind]['names'] if not opt)
        if not least <= len(args) <= most: raise COMException(scode=winerror.DISP_E_BADPARAMCOUNT, desc=f'{self.T}.{name} {len(args)}')
        calls[f'{self.T}.{name} {kind} {len(args)}'] = calls.get(f'{self.T}.{name} {kind} {len(args)}', 0) + 1
        if kind != 'get': wrote[0] = time.time()
        app.before(self, name, kind, args)
        f = getattr(self, ('set_' if kind == 'set' else '') + name, None)
        if f is None: raise COMException(scode=winerror.DISP_E_EXCEPTION, desc=f'the stand-in lacks {self.T}.{name} {kind}')
        args = [pythoncom_unwrap(a) for a in args]
        v = f(*args)
        if isinstance(v, Com): return wrap(v, usePolicy=self.POLICY)
        if isinstance(v, float): return self.REAL(v)
        return (v,) if isinstance(v, tuple) else v                              # pywin32 takes a tuple for the result and what else is given back


def pythoncom_unwrap(a):
    if type(a).__name__ == 'PyIDispatch': return pythoncom.UnwrapObject(a)._obj_
    return a


def fail(text): raise COMException(scode=-2146823683, desc=text, source='Microsoft Word')


# ---------------------------------------------------------------- the text
class P:
    """A paragraph: its letters as [letter, direct look, hidden], and its mark."""
    def __init__(s, text='', style=-1, d=None, f=None, mark='\r', lst=None, cell=None):
        s.chars = [[c, dict(f or {}), False] for c in text]; s.style = style; s.d = dict(d or {}); s.mark = [mark, dict(f or {}), False]
        s.lst = lst; s.cell = cell; s.pics = []; s.shapes = 0
    def __len__(s): return len(s.chars) + 1
    @property
    def text(s): return ''.join(c for c, _, h in s.chars if not h)
    def clone(s):
        q = P(style=s.style, d=s.d, f=s.mark[1], mark='\r', lst=s.lst, cell=s.cell); return q


class Table_:
    def __init__(s, cols, back=AUTO, joined=False): s.cols = cols; s.pw = (1, 0); s.back = back; s.joined = joined       # joined: cells of several rows are one


class Story:
    def __init__(s, doc, kind): s.doc = doc; s.kind = kind; s.paras = [P()]; s.live = weakref.WeakSet(); s.marks = {}
    @property
    def end(s): return sum(len(p) for p in s.paras)
    def at(s, pos):
        for i, p in enumerate(s.paras):
            if pos < len(p): return i, pos
            pos -= len(p)
        return len(s.paras) - 1, len(s.paras[-1]) - 1                            # the end is before the last mark
    def start(s, i): return sum(len(p) for p in s.paras[:i])
    def cells(s, a, b):
        pos = 0
        for p in s.paras:
            n = len(p)
            if pos + n > a and pos < b:
                for k, c in enumerate(p.chars):
                    if a <= pos + k < b: yield p, c
                if a <= pos + n - 1 < b: yield p, p.mark
            pos += n
            if pos >= b: break
    def pars(s, a, b):
        """Indexes of the paragraphs a range touches; a collapsed range touches the one it is in."""
        if a >= b: return [s.at(a)[0]]
        out = []; pos = 0
        for i, p in enumerate(s.paras):
            if pos + len(p) > a and pos < b: out.append(i)
            pos += len(p)
        return out or [len(s.paras) - 1]
    def shift(s, a, removed, added):
        def move(x, stick):
            if x < a or x == a and not (added and stick and not removed): return x
            if x >= a + removed: return x - removed + added
            return a
        for r in list(s.live): r.s, r.e = move(r.s, False), move(r.e, False)
        for k, (x, y) in list(s.marks.items()): s.marks[k] = (move(x, True), move(y, False))
        sel = s.doc.sel
        if sel.story is s: sel.s, sel.e = move(sel.s, True), move(sel.e, True)
    def insert(s, pos, text, f=None):
        """Text at a place, in the look of the letter before."""
        i, k = s.at(pos); p = s.paras[i]; pos = s.start(i) + k
        look = f if f is not None else (p.chars[k - 1][1] if k else p.mark[1])
        s.shift(pos, 0, len(text))
        for ch in text:
            if ch == '\r':
                q = p.clone(); q.chars = p.chars[:k]; q.pics, p.pics = p.pics, []
                p.chars = p.chars[k:]; s.paras.insert(i, q); i += 1; p = s.paras[i]; k = 0
            else: p.chars.insert(k, [ch, dict(look), False]); k += 1
    def insert_paras(s, pos, new, last_joins):
        """Whole paragraphs, as InsertFile and paste do. last_joins: the last one joins the text behind it instead of keeping its own mark."""
        i, k = s.at(pos); p = s.paras[i]; pos = s.start(i) + k
        s.shift(pos, 0, sum(len(q) for q in new) - (1 if last_joins else 0))
        first, new = new[0], list(new)
        head = p.chars[:k]; tail = p.chars[k:]
        for q in new:
            if p.cell and not q.cell: q.cell = p.cell
        if head: new[0].chars = head + new[0].chars
        p.chars = tail
        if last_joins: p.chars = new[-1].chars + p.chars; new = new[:-1]
        s.paras[i:i] = new; s.meld()
    def delete(s, a, b):
        b = min(b, s.end)
        if b == s.end:                                                          # the last mark stays
            b -= 1
            if a >= b:
                if a > 0 and a == s.end - 1 and len(s.paras) > 1 and not s.paras[-1].chars and not s.paras[-2].cell:
                    assert s.kind != 1, 'deleted the last paragraph: the look of the one before is lost'
                    x, y = s.paras[-2:]; y.chars = x.chars; y.pics += x.pics; y.shapes += x.shapes; del s.paras[-2]; s.shift(a - 1, 1, 0)       # the hard case: the one before takes over the look of the empty one
                return
        if a >= b: return
        i, k = s.at(a); j, m = s.at(b)
        if i == j: del s.paras[i].chars[k:m]
        else:
            for t in {id(p.cell[0]): p.cell[0] for p in s.paras[i:j + (m > 0)] if p.cell}.values():
                if any(p.cell and p.cell[0] is t for p in s.paras[:i] + s.paras[j:]): fail('cannot delete part of a table')
            x, y = s.paras[i], s.paras[j]
            if k == 0: y.chars = y.chars[m:]; del s.paras[i:j]                  # whole paragraphs go; the one behind keeps its look
            else: y.chars = x.chars[:k] + y.chars[m:]; y.style, y.d, y.lst = x.style, x.d, x.lst; del s.paras[i:j]
            s.meld()
        s.shift(a, b - a, 0)
    def meld(s):
        """Two tables with nothing between them are one."""
        for x, y in zip(s.paras, s.paras[1:]):
            if x.cell and y.cell and x.cell[0] is not y.cell[0]:
                t, old, n = x.cell[0], y.cell[0], x.cell[1] + 1
                for p in s.paras:
                    if p.cell and p.cell[0] is old: p.cell = (t, p.cell[1] + n, p.cell[2])
    def tables(s, a, b):
        out = []
        for i in s.pars(a, b):
            c = s.paras[i].cell
            if c and c[0] not in out: out.append(c[0])
        return out


# ---------------------------------------------------------------- looks
FONT0 = dict(Name='Calibri', NameBi='Times New Roman', Size=11.0, SizeBi=11.0, Bold=0, BoldBi=0, Italic=0, Underline=0, Spacing=0.0, Color=AUTO, Back=AUTO)
PARA0 = dict(Alignment=0, SpaceBefore=0.0, SpaceAfter=8.0, SpaceBeforeAuto=0, SpaceAfterAuto=0, Rule=5, Line=12.95, LeftIndent=0.0, RightIndent=0.0, FirstLineIndent=0.0, KeepWithNext=0, Back=AUTO, Border=0)


def styles(new=False):
    """The styles of a new document in Word 2007 and 2010, in Word 2013 to 2021, or in Microsoft 365 since it writes in Aptos."""
    old = V < 15
    def head(n, size, before, color): return dict(name=f'Heading {n}', font=dict(Name=face, Size=size, SizeBi=size, Color=color, **(dict(Bold=-1, BoldBi=-1) if old else {})), para=dict(SpaceBefore=before, SpaceAfter=4.0 if new else 0.0, KeepWithNext=-1), next=-1, level=n)
    face = 'Cambria' if old else 'Aptos Display' if new else 'Calibri Light'
    return {
        -1: dict(name='Normal', font=dict(Name='Aptos', Size=12.0, SizeBi=12.0) if new else {}, para=dict(SpaceAfter=10.0, Line=13.8) if old else dict(Line=13.9) if new else {}, next=-1),
        -63: dict(name='Title', font=dict(Name=face, Size=26.0, SizeBi=26.0, Spacing=0.25, Color=0x5D3617), para=dict(SpaceAfter=15.0, Rule=5, Line=12.0), next=-1, tight=True, border=1) if old else
             dict(name='Title', font=dict(Name=face, Size=28.0, SizeBi=28.0, Spacing=-0.5), para=dict(SpaceAfter=4.0 if new else 0.0, Rule=5, Line=12.0), next=-1, tight=True),
        -2: head(1, 14.0, 24.0, 0x916F36) if old else head(1, 20.0, 18.0, 0x61470F) if new else head(1, 16.0, 12.0, 0x96542F),
        -3: head(2, 13.0, 10.0, 0x916F36) if old else head(2, 16.0, 8.0, 0x61470F) if new else head(2, 13.0, 2.0, 0x96542F),
        -4: head(3, 11.0, 10.0, 0x916F36) if old else head(3, 14.0, 8.0, 0x61470F) if new else head(3, 12.0, 2.0, 0x63371F),
        -20: dict(name='TOC 1', font={}, para=dict(SpaceAfter=5.0), next=-1),
        -21: dict(name='TOC 2', font={}, para=dict(SpaceAfter=5.0, LeftIndent=11.0), next=-1),
        -180: dict(name='List Paragraph', font={}, para=dict(LeftIndent=36.0), next=-180, tight=True),
    }


class Font(Com):
    T = 'Font'
    def __init__(s, get, put, back=None, reset=None): s.g = get; s.p = put; s.b = back; s.r = reset
    def _prop(name):
        def g(s): return s.g(name)
        def p(s, v): s.p(name, float(v) if name in ('Size', 'SizeBi', 'Spacing') else int(v) if name not in ('Name', 'NameBi') else v)
        return g, p
    for n in ('Name', 'NameBi', 'Size', 'SizeBi', 'Bold', 'BoldBi', 'Italic', 'Underline', 'Spacing', 'Color'): vars()[n], vars()['set_' + n] = _prop(n)
    def Shading(s): return Shading(s.b)
    def Reset(s): s.r()


class Shading(Com):
    T = 'Shading'
    def __init__(s, gp): s.gp = gp
    def BackgroundPatternColor(s): return s.gp[0]()
    def set_BackgroundPatternColor(s, v): s.gp[1](v)


class Borders(Com):
    T = 'Borders'
    def __init__(s, get, put): s.g = get; s.p = put
    def Enable(s): return s.g()
    def set_Enable(s, v): s.p(v)


class TabStop(Com):
    T = 'TabStop'
    def __init__(s, at, align=0, leader=0, own=True): s.v = float(at), align, leader, own
    def Position(s): return s.v[0]
    def Alignment(s): return s.v[1]
    def Leader(s): return s.v[2]
    def CustomTab(s): return s.v[3]


class TabStops(Com):
    """The stops of a paragraph, and one that Word has by itself."""
    T = 'TabStops'
    def __init__(s, doc, ps): s.doc = doc; s.ps = ps
    def Count(s): return len(s.ps[0].d.get('Tabs', ())) + 1
    def Item(s, i): return ([TabStop(*x) for x in s.ps[0].d.get('Tabs', ())] + [TabStop(36, own=False)])[i - 1]
    def ClearAll(s):
        s.doc.touch()
        for p in s.ps: p.d.pop('Tabs', None)
    def Add(s, at, align=0, leader=0):
        s.doc.touch()
        for p in s.ps: p.d['Tabs'] = p.d.get('Tabs', ()) + ((at, align, leader),)


class ParagraphFormat(Com):
    T = 'ParagraphFormat'
    def __init__(s, get, put, doc=None, ps=None): s.g = get; s.p = put; s.doc = doc; s.ps = ps
    def TabStops(s): return TabStops(s.doc, s.ps)
    def OutlineLevel(s):
        """Nobody has written down what Word gives for paragraphs of several levels: here half of the versions give the first one."""
        all = [s.doc.styles[p.style].get('level', 10) for p in s.ps]; return all[0] if V in (14, 16) else same(all, 'Level')
    def Borders(s): return Borders(lambda: s.g('Border'), lambda v: s.p('Border', v))
    def Reset(s):
        s.doc.touch()
        for p in s.ps: p.d.clear()
    def Shading(s): return Shading((lambda: s.g('Back'), lambda v: s.p('Back', v)))
    def _prop(name):
        whole = name in ('Alignment', 'KeepWithNext', 'SpaceBeforeAuto', 'SpaceAfterAuto')
        def g(s): return s.g(name)
        def p(s, v): s.p(name, int(v) if whole else float(v))
        return g, p
    for n in ('Alignment', 'SpaceBefore', 'SpaceAfter', 'SpaceBeforeAuto', 'SpaceAfterAuto', 'LeftIndent', 'RightIndent', 'FirstLineIndent', 'KeepWithNext'): vars()[n], vars()['set_' + n] = _prop(n)
    def LineSpacing(s): return s.g('Line')
    def set_LineSpacing(s, v):
        if s.g('Rule') not in (3, 4, 5, UNDEF): raise AssertionError
        s.p('Line', float(v))
    def LineSpacingRule(s):
        r, l = s.g('Rule'), s.g('Line')
        if r == UNDEF or l == UNDEF: return UNDEF
        return {12.0: 0, 18.0: 1, 24.0: 2}.get(l, 5) if r == 5 else r            # as Word: 1.5 lines reads back as 1
    def set_LineSpacingRule(s, v):
        s.p('Rule', 5 if v in (0, 1, 2, 5) else v)
        if v in (0, 1, 2): s.p('Line', {0: 12.0, 1: 18.0, 2: 24.0}[v])
        elif v == 5: s.p('Line', 12.0)                                           # the hard case: Word starts a new rule at one line


def same(vals, name):
    vals = set(vals)
    return vals.pop() if len(vals) == 1 else ('' if name in ('Name', 'NameBi') else UNDEF if name not in ('Size', 'SizeBi', 'Spacing', 'SpaceBefore', 'SpaceAfter', 'Line', 'LeftIndent', 'RightIndent', 'FirstLineIndent') else float(UNDEF))


class Style(Com):
    T = 'Style'
    def __init__(s, doc, id): s.doc = doc; s.id = id
    def NameLocal(s): return s.doc.styles[s.id]['name']
    def NextParagraphStyle(s): return Style(s.doc, -1 if s.id in (-2, -3, -4, -63) else s.id)
    def Font(s):
        st = s.doc.styles[s.id]
        def get(n): return st['font'].get(n, s.doc.styles[-1]['font'].get(n, FONT0[n]))
        def put(n, v): s.doc.touch(); st['font'][n] = v
        return Font(get, put)
    def ParagraphFormat(s):
        st = s.doc.styles[s.id]
        def get(n): return st['para'].get(n, s.doc.styles[-1]['para'].get(n, PARA0[n]))
        def put(n, v): s.doc.touch(); st['para'][n] = v
        return ParagraphFormat(get, put)
    def Borders(s): st = s.doc.styles[s.id]; return Borders(lambda: st.get('border', 0), lambda v: (s.doc.touch(), st.__setitem__('border', v)))
    def NoSpaceBetweenParagraphsOfSameStyle(s): return bool(s.doc.styles[s.id].get('tight'))
    def set_NoSpaceBetweenParagraphsOfSameStyle(s, v): s.doc.touch(); s.doc.styles[s.id]['tight'] = v


class Coll(Com):
    def __init__(s, T, items): s.T = T; s.items = items
    def Count(s): return len(s.items)
    def Item(s, i):
        if not 1 <= i <= len(s.items): fail('The requested member of the collection does not exist.')
        return s.items[i - 1]
    def First(s): return s.items[0]
    def Last(s): return s.items[-1]


class Paragraph(Com):
    T = 'Paragraph'
    def __init__(s, story, p): s.st = story; s.p = p
    def i(s): return s.st.paras.index(s.p) if s.p in s.st.paras else fail('Object has been deleted.')
    def Range(s): a = s.st.start(s.i()); return Range(s.st, a, a + len(s.p))
    def Next(s, n=1):
        i = s.i() + n
        return Paragraph(s.st, s.st.paras[i]) if i < len(s.st.paras) else None
    def OutlineLevel(s): return s.st.doc.styles[s.p.style].get('level', 10)
    def Alignment(s): return s.st.doc.form(s.p, 'Alignment')
    def Format(s): return s.Range().ParagraphFormat()
    def Style(s): return Style(s.st.doc, s.p.style)
    def set_Style(s, v):
        d = s.st.doc; v = next((k for k, x in d.styles.items() if x['name'] == v), v)
        if v not in d.styles: fail('style')
        d.touch(); s.p.style = v; s.p.d = {}
        if v in (-2, -3, -4, -63, -1): s.p.lst = None
        looks = [c[1] for c in s.p.chars] or [{}]
        for key in FONT0:                                                        # Word clears a direct look that most of the paragraph has
            if sum(key in f for f in looks) * 2 > len(looks):
                for f in looks: f.pop(key, None)
        s.p.mark[1].clear()


class Range(Com):
    T = 'Range'
    def __init__(s, story, a, b):
        s.st = story; s.s = max(0, min(a, story.end)); s.e = max(s.s, min(b, story.end)); story.live.add(s)
    def Start(s): return s.s
    def End(s): return s.e
    def Text(s):
        out = []; cells = list(s.st.cells(s.s, s.e))
        codes = app.codes and sum(c[0] == '\x13' for _, c in cells) != sum(c[0] == '\x15' for _, c in cells)          # half a field
        for p, c in cells:
            if codes or not c[2]: out.append('\r\a' if c is p.mark and p.cell else c[0])
        return ''.join(out)
    def set_Text(s, v):
        """As Word: the new text looks like the first letter of the old one, and the range is around it."""
        s.st.doc.touch(); (p, c), look = s._chars()[-1], dict(s._chars()[0][1][1]); at = s.s
        s.st.delete(s.s, s.e - 1 if c is p.mark and p.cell else s.e); s.st.insert(at, v, look); s.s = at; s.e = at + len(v)       # the end of a cell stays
    def Select(s): s.st.doc.sel.story = s.st; s.st.doc.sel.s = s.s; s.st.doc.sel.e = s.e
    def Find(s): return Find(s)
    def Paragraphs(s): return Coll('Paragraphs', [Paragraph(s.st, s.st.paras[i]) for i in s.st.pars(s.s, s.e)])
    def _chars(s):
        c = list(s.st.cells(s.s, s.e))
        if not c: i, k = s.st.at(s.s); p = s.st.paras[i]; c = [(p, p.chars[k] if k < len(p.chars) else p.mark)]
        return c
    def Font(s):
        doc = s.st.doc
        def get(n): return same([doc.look(p, c, n) for p, c in s._chars()], n)
        def put(n, v):
            doc.touch()
            for p, c in s._chars(): c[1][n] = v
        def reset():
            doc.touch()
            for p, c in s._chars(): c[1].clear()
        return Font(get, put, (lambda: get('Back'), lambda v: put('Back', v)), reset)
    def _ps(s): return [s.st.paras[i] for i in s.st.pars(s.s, s.e)]
    def _para(s):
        doc = s.st.doc; ps = s._ps()
        def get(n): return same([doc.form(p, n) for p in ps], n)
        def put(n, v):
            doc.touch()
            for p in ps: p.d[n] = v
        return get, put
    def ParagraphFormat(s): return ParagraphFormat(*s._para(), s.st.doc, s._ps())
    def Shading(s): g, p = s._para(); return Shading((lambda: g('Back'), lambda v: p('Back', v)))
    def Information(s, n): assert n == 12; return s.st.paras[s.st.at(s.s)[0]].cell is not None
    def ListFormat(s): return ListFormat(s.st.paras[s.st.at(s.s)[0]])
    def ListParagraphs(s): return Coll('ListParagraphs', [Paragraph(s.st, p) for p in s._ps() if p.lst])
    def ShapeRange(s): return ShapeRange(s.st.doc, s._ps())
    def Cells(s): return Coll('Cells', [Cell(s.st, *c) for c in dict.fromkeys(p.cell for p in s._ps() if p.cell and p.cell[2] >= 0)])
    def Words(s): return Coll('Words', [Range(s.st, s.s + m.start(), s.s + m.end()) for m in re.finditer(r'\r|\w+ *|[^\w\r] *', ''.join(c[0] if c is not p.mark else '\r' for p, c in s.st.cells(s.s, s.e)))])
    def Fields(s): return Fields(s)
    def Bookmarks(s): return Coll('Bookmarks', [k for k, (x, y) in s.st.marks.items() if x < s.e and y > s.s])
    def Tables(s): return Coll('Tables', [Table(s.st, t) for t in s.st.tables(s.s, s.e)])
    def InlineShapes(s): return Coll('InlineShapes', [InlineShape(s.st, p, q) for i in s.st.pars(s.s, s.e) for p in [s.st.paras[i]] for q in p.pics])
    def Sections(s): return s.st.doc.obj().Sections()
    def Collapse(s, d=1):
        if d == 0: s.s = s.e
        else: s.e = s.s
    def MoveEnd(s, unit=1, n=1):
        assert unit == 1 or unit == 4 and n > 0
        s.e = max(0, min(s.st.end, s.e + n)) if unit == 1 else s.st.start(min(len(s.st.paras), s.st.at(s.e)[0] + n)); s.s = min(s.s, s.e); return n
    def MoveStart(s, unit=1, n=1):
        assert unit == 4 and n < 0
        i, k = s.st.at(s.s); s.s = s.st.start(max(0, i + n + (k > 0))); return n
    def FormattedText(s): return s
    def set_FormattedText(s, r):
        """The paragraphs of the other range in the place of this one, with their own marks; the last mark of a story stays below. A drawing that floats over the page does not come."""
        s.st.doc.touch(); s._take([(q, r.st.doc) for q in r._ps()], False)
    def InsertXML(s, xml):
        s.st.doc.touch(); doc, ps = Doc.xml[int(re.search(r'<t n="(\d+)"', xml).group(1))]; s._take([(q, doc) for q in ps], True)
    def _take(s, ps, shapes):
        new = []
        for q, doc in ps:
            n = q.clone(); n.chars = [[c, dict(f), h] for c, f, h in q.chars]; n.pics = copy.deepcopy(q.pics); n.shapes = q.shapes if shapes else 0; n.cell = q.cell; n.mark[0] = q.mark[0]
            if n.style not in s.st.doc.styles: n.style = -1
            new.append(n)
        s.st.delete(s.s, s.e); s.st.insert_paras(s.s, new, False)
    def InsertParagraphAfter(s): s.st.doc.touch(); s.st.insert(min(s.e, s.st.end - 1), '\r'); s.e = min(s.e + 1, s.st.end)
    def InsertAfter(s, t):
        s.st.doc.touch(); at = s.e if s.e < s.st.end else s.e - 1
        s.st.insert(at, t); s.e = at + len(t)
    def InsertBefore(s, t): s.st.doc.touch(); s.st.insert(s.s, t); s.e += len(t)
    def Delete(s): s.st.doc.touch(); s.st.delete(s.s, s.e); s.e = s.s; return 1
    def InsertFile(s, path, *a):
        assert s.s == s.e
        s.st.doc.touch(); s.st.insert_paras(s.s, read_docx(path, s.st.doc), app.joins)
        if app.joins and UndoRecord.doc: UndoRecord().EndCustomRecord()          # Word has opened another document for it
    def WordOpenXML(s):
        """A file that this Word can open and insert again, and any other program can read."""
        Doc.xml.append((s.st.doc, copy.deepcopy(s._ps()))); doc = s.st.doc
        fonts = ''.join(f'<w:rFonts w:ascii="{n}"/>' for n in sorted({doc.look(p, c, 'Name') for p, c in s._chars()}))
        return f'<?xml version="1.0" standalone="yes"?>\r\n<?mso-application progid="Word.Document"?>\r\n<t n="{len(Doc.xml) - 1}" xmlns:w="w"><w:body>{fonts}</w:body>' + re.sub('[<&\x00-\x08\x0b\x0c]', '?', s.Text()) + '</t>'


class Find(Com):
    """Finds visible text only, and moves its range there; the next search goes on behind it."""
    T = 'Find'
    def __init__(s, r): s.r = r
    def Execute(s, text, case, word, wild, sounds, forms, forward, wrap, form):
        assert case and forward and not (word or wild or sounds or forms or wrap or form) and len(text) < 256
        r = s.r; text = text.replace('^^', '^'); at = r.e if getattr(r, 'hit', None) == (r.s, r.e) else r.s
        cells = [(k, c[0]) for k, (p, c) in enumerate(r.st.cells(at, r.st.end), at) if not c[2]]
        k = ''.join(c for _, c in cells).find(text)
        if k < 0: return False
        r.s = cells[k][0]; r.e = cells[k + len(text) - 1][0] + 1; r.hit = (r.s, r.e); return True


class ShapeRange(Com):
    T = 'ShapeRange'
    def __init__(s, doc, ps): s.doc = doc; s.ps = ps
    def Count(s): return sum(p.shapes for p in s.ps)
    def Delete(s):
        s.doc.touch()
        for p in s.ps: p.shapes = 0


class ListFormat(Com):
    T = 'ListFormat'
    def __init__(s, p): s.p = p
    def ListType(s): return 0 if not s.p.lst else {'bullet': 2, 'number': 3}[s.p.lst[2]]


class Fields(Com):
    T = 'Fields'
    def __init__(s, r): s.r = r
    def Count(s): return sum(1 for _, c in s.r.st.cells(s.r.s, s.r.e) if c[0] == '\x13')
    def Add(s, r, kind=-1, *a):
        code = {33: 'PAGE', 26: 'NUMPAGES'}[kind]
        st = r.st; st.doc.touch(); i, k = st.at(r.s); p = st.paras[i]
        new = [['\x13', {}, True]] + [[c, {}, True] for c in code] + [['\x14', {}, True], ['1', {}, False], ['\x15', {}, True]]
        st.shift(st.start(i) + k, 0, len(new)); p.chars[k:k] = new


class InlineShape(Com):
    T = 'InlineShape'
    def __init__(s, st, p, q): s.st = st; s.p = p; s.q = q
    def Range(s): return Paragraph(s.st, s.p).Range()
    def Width(s): return s.q[0]
    def Height(s): return s.q[1]
    def set_Width(s, v): s.st.doc.touch(); s.q[0] = float(v)
    def set_Height(s, v): s.st.doc.touch(); k = v / s.q[1]; s.q[1] = float(v); s.q[0] *= k           # with the sides locked, the other follows


class Table(Com):
    T = 'Table'
    def __init__(s, st, t): s.st = st; s.t = t
    def Range(s):
        idx = [i for i, p in enumerate(s.st.paras) if p.cell and p.cell[0] is s.t]
        return Range(s.st, s.st.start(idx[0]), s.st.start(idx[-1]) + len(s.st.paras[idx[-1]]))
    def Columns(s): return Coll('Columns', [0] * s.t.cols)
    def Uniform(s): n = collections.Counter(c.i for c in s.Range().Cells().items); return not s.t.joined and len(set(n.values())) == 1
    def Rows(s): return Rows(s.st, s.t)
    def Cell(s, r, c): return next((x for x in s.Range().Cells().items if (x.i, x.j) == (r - 1, c - 1)), None) or fail('The requested member of the collection does not exist.')
    def Shading(s): return Shading((lambda: s.t.back, lambda v: (s.st.doc.touch(), setattr(s.t, 'back', v))))
    def PreferredWidthType(s): return s.t.pw[0]
    def PreferredWidth(s): return float(s.t.pw[1])
    def AutoFitBehavior(s, n): assert n == 2; s.st.doc.touch(); s.t.pw = (2, 100)


class Cell(Com):
    T = 'Cell'
    def __init__(s, st, t, i, j): s.st = st; s.t = t; s.i = i; s.j = j
    def RowIndex(s): return s.i + 1
    def ColumnIndex(s): return s.j + 1
    def Range(s):
        idx = [i for i, p in enumerate(s.st.paras) if p.cell == (s.t, s.i, s.j)]
        return Range(s.st, s.st.start(idx[0]), s.st.start(idx[-1]) + len(s.st.paras[idx[-1]]))
    def Next(s):
        all = Table(s.st, s.t).Range().Cells().items; i = next(i for i, c in enumerate(all) if (c.i, c.j) == (s.i, s.j)) + 1
        return all[i] if i < len(all) else None


class Rows(Com):
    T = 'Rows'
    def __init__(s, st, t): s.st = st; s.t = t
    def Count(s): return 1 + max(p.cell[1] for p in s.st.paras if p.cell and p.cell[0] is s.t)
    def Item(s, i):
        if s.t.joined: fail('Cannot access individual rows in this collection because the table has vertically merged cells.')
        if not 1 <= i <= s.Count(): fail('The requested member of the collection does not exist.')
        return Row(s.st, s.t, i - 1)


class Row(Com):
    T = 'Row'
    def __init__(s, st, t, i): s.st = st; s.t = t; s.i = i
    def Range(s):
        idx = [i for i, p in enumerate(s.st.paras) if p.cell and p.cell[0] is s.t and p.cell[1] == s.i]
        return Range(s.st, s.st.start(idx[0]), s.st.start(idx[-1]) + len(s.st.paras[idx[-1]]))


class PageSetup(Com):
    T = 'PageSetup'
    def __init__(s, d): s.d = d; s.v = d.page
    def _prop(name):
        def g(s): return s.v[name]
        def p(s, x):
            s.d.touch(); v = s.v
            if name == 'Orientation':
                if x != v['Orientation']: v['PageWidth'], v['PageHeight'] = v['PageHeight'], v['PageWidth']
                v[name] = x; return
            v[name] = float(x) if isinstance(v[name], float) else int(x)
            if v['LeftMargin'] + v['RightMargin'] + v['Gutter'] > v['PageWidth'] - 20: fail('The margins are too large for the page width.')
            if v['TopMargin'] + v['BottomMargin'] > v['PageHeight'] - 20: fail('The margins are too large for the page height.')
        return g, p
    for n in ('Orientation', 'PageWidth', 'PageHeight', 'MirrorMargins', 'Gutter', 'TopMargin', 'BottomMargin', 'LeftMargin', 'RightMargin', 'HeaderDistance', 'FooterDistance', 'LayoutMode', 'DifferentFirstPageHeaderFooter'): vars()[n], vars()['set_' + n] = _prop(n)


class HeaderFooter(Com):
    T = 'HeaderFooter'
    def __init__(s, st, kind): s.st = st; s.kind = kind
    def Exists(s): return s.kind == 1 or s.kind == 2 and s.st.doc.page['DifferentFirstPageHeaderFooter'] != 0
    def LinkToPrevious(s): return False
    def Range(s): return Range(s.st, 0, s.st.end)
    def Shapes(s): return Coll('Shapes', [0] * sum(p.shapes for p in s.st.paras))


class Section(Com):
    T = 'Section'
    def __init__(s, d): s.d = d
    def PageSetup(s): return PageSetup(s.d)
    def Headers(s): return Coll('HeadersFooters', [HeaderFooter(st, i + 1) for i, st in enumerate((s.d.head, s.d.head1))])          # of all pages, of the first one
    def Footers(s): return Coll('HeadersFooters', [HeaderFooter(st, i + 1) for i, st in enumerate((s.d.foot, s.d.foot1))])
    def Range(s): return Range(s.d.main, 0, s.d.main.end)


class Styles(Com):
    T = 'Styles'
    def __init__(s, d): s.d = d
    def Item(s, i):
        if i not in s.d.styles: fail('The requested member of the collection does not exist.')
        return Style(s.d, i)


class Bookmark(Com):
    T = 'Bookmark'
    def __init__(s, st, k): s.st = st; s.k = k
    def Range(s): return Range(s.st, *s.st.marks[s.k])
    def Delete(s): del s.st.marks[s.k]


class Bookmarks(Com):
    T = 'Bookmarks'
    def __init__(s, st): s.st = st
    def Count(s): return len(s.st.marks)
    def Exists(s, k): return k in s.st.marks
    def Item(s, k):
        if k not in s.st.marks: fail('The requested member of the collection does not exist.')
        return Bookmark(s.st, k)
    def Add(s, k, r):
        if not re.match(r'[A-Za-z]\w{0,39}$', k): fail('Bad bookmark name')
        s.st.marks[k] = (r.s, r.e); return Bookmark(s.st, k)


class Selection(Com):
    T = 'Selection'
    def __init__(s, d): s.d = d; s.story = d.main; s.s = s.e = 0
    def StoryType(s): return 1 if s.story is s.d.main else 9
    def Start(s): return s.s
    def End(s): return s.e
    def Range(s): return Range(s.story, s.s, s.e)
    def Paragraphs(s): return s.Range().Paragraphs()
    def Information(s, n): return s.Range().Information(n)
    def Tables(s): return s.Range().Tables()
    def SetRange(s, a, b): s.s, s.e = a, b


class Window(Com):
    T = 'Window'
    def __init__(s, d): s.d = d
    def Application(s): return Application(s.d.shut == 'object')
    def Document(s): return s.d.obj()
    def Selection(s): return s.d.sel
    def Hwnd(s): return s.d.hwnd
    def Caption(s): return s.d.name
    def View(s): return View(s.d)


class View(Com):
    T = 'View'
    def __init__(s, d): s.d = d
    def ReadingLayout(s): return s.d.reading
    def set_ReadingLayout(s, v): s.d.reading = v


class CoAuthoring(Com):
    T = 'CoAuthoring'
    def __init__(s, d): s.d = d
    def Authors(s): return Coll('CoAuthors', [CoAuthor(i == 0) for i in range(1 + s.d.others)])


class CoAuthor(Com):
    T = 'CoAuthor'
    def __init__(s, me): s.me = me
    def IsMe(s): return s.me


class Variable(Com):
    T = 'Variable'
    def __init__(s, d, k): s.d = d; s.k = k
    def Name(s): return s.k
    def Value(s): return s.d.notes[s.k]
    def set_Value(s, v): s.d.saved = False; s.d.notes[s.k] = v
    def Delete(s): s.d.saved = False; del s.d.notes[s.k]


class Variables(Com):
    """Not a step for Ctrl+Z."""
    T = 'Variables'
    def __init__(s, d): s.d = d
    def Count(s): return len(s.d.notes)
    def Item(s, i): return Variable(s.d, list(s.d.notes)[i - 1])
    def Add(s, k, v=''):
        if k in s.d.notes: fail('The variable name already exists.')
        if v: s.d.saved = False; s.d.notes[k] = v


class Document(Com):
    T = 'Document'
    def __init__(s, d): s.d = d
    def Name(s): return s.d.name
    def FullName(s): return (s.d.path + '\\' if s.d.path else '') + s.d.name
    def Path(s): return s.d.path
    def ProtectionType(s): return s.d.protection
    def TrackRevisions(s): return s.d.track
    def set_TrackRevisions(s, v): s.d.track = v
    def Revisions(s): return Coll('Revisions', [0] * s.d.revisions)
    def Saved(s): return s.d.saved
    def set_Saved(s, v): s.d.saved = v
    def UndoClear(s): s.d.undo = 0
    def Undo(s, times=1):
        """Only where the test keeps the steps."""
        d = s.d; n = 0
        if d.steps is None: fail('the test keeps no steps')
        while n < times and d.steps: d.redo.append(d.state()); d.become(d.steps.pop()); d.undo -= 1; n += 1
        return n == times
    def Redo(s, times=1):
        d = s.d; n = 0
        while n < times and d.redo: d.steps.append(d.state()); d.become(d.redo.pop()); d.undo += 1; n += 1
        return n == times
    def Content(s): return Range(s.d.main, 0, s.d.main.end)
    def Range(s, a=0, b=None):
        if b is None: b = s.d.main.end
        if a < 0 or b > s.d.main.end or a > b: fail('Value out of range')
        return Range(s.d.main, a, b)
    def Paragraphs(s): return s.Content().Paragraphs()
    def Tables(s): return s.Content().Tables()
    def TablesOfContents(s):
        at = [i for i, p in enumerate(s.d.main.paras) if p.style <= -20 and p.style >= -28]
        return Coll('TablesOfContents', [Toc(s.d.main, s.d.main.start(at[0]), s.d.main.start(at[-1]) + len(s.d.main.paras[at[-1]]))] if at else [])
    def Sections(s): return Coll('Sections', [Section(s.d)])
    def Styles(s): return Styles(s.d)
    def Bookmarks(s): return Bookmarks(s.d.main)
    def ActiveWindow(s): return Window(s.d)
    def Activate(s): app.front(s.d)
    def Variables(s): return Variables(s.d)
    def DefaultTabStop(s): return 36.0
    def WordOpenXML(s): x = s.Content().WordOpenXML(); Doc.xml[-1] = (s.d, copy.deepcopy(s.d.keep())); return x
    def SaveAs(s, path, kind, lock=False, password='', recent=True): assert kind == 12 and not recent and os.path.isdir(os.path.dirname(path)); s.d.save(path)
    def Close(s, save=0): assert s.d in app.hidden and save == 0; app.hidden.remove(s.d); app.over = None; app.ended()
    def CoAuthoring(s):
        if '://' not in s.d.path: fail('This command is not available.')
        return CoAuthoring(s.d)
    def ComputeStatistics(s, n, *a): assert n == 2; return 1 + s.d.main.end // 2500


class Toc(Com):
    T = 'TableOfContents'
    def __init__(s, st, a, b): s.r = Range(st, a, b)
    def Range(s): return s.r


class Documents(Com):
    T = 'Documents'
    def Count(s): return len(app.docs)
    def Item(s, i): return app.docs[i - 1].obj()
    def Open(s, path, *a):
        if len(a) < 11 or a[10]: app.opened.append(path); return app.docs[0].obj()
        assert a[1:3] == (True, False) and (app.security, app.alerts) == (3, 0) and a[3] == '-'         # read only, not in the list of files, no macros, no questions, not even for a password
        d = Doc.load(path); app.hidden.append(d); app.over = d; app.ended(); return d.obj()
    def Add(s, path='', *a):
        """A new document with all that is in the file."""
        d = Doc.load(path); d.name = f'Document{len(app.docs) + 1}'; d.path = ''; app.ended(); app.show(d); return d.obj()


class Application(Com):
    T = 'Application'
    def __init__(s, shut=False): s.shut = shut
    def Version(s): return app.version
    def IsSandboxed(s): return s.shut
    def Documents(s): return Documents()
    def ActiveDocument(s): return app.active().obj()
    def ActiveWindow(s): return Window(app.active())
    def ScreenUpdating(s): return app.updating
    def set_ScreenUpdating(s, v): app.updating = v
    def UndoRecord(s): return UndoRecord()
    def AutomationSecurity(s): return app.security
    def set_AutomationSecurity(s, v): app.security = v
    def DisplayAlerts(s): return app.alerts
    def set_DisplayAlerts(s, v): app.alerts = v


class UndoRecord(Com):
    """Puts the changes of a program in one step for Ctrl+Z. As Microsoft writes, a change in another document ends it."""
    T = 'UndoRecord'
    doc = None; name = ''; used = False                                         # the document that is recorded, and whether anything has changed there
    def StartCustomRecord(s, name=''): assert not UndoRecord.doc and 0 < len(name) < 65; UndoRecord.doc = app.active(); UndoRecord.name = name; UndoRecord.used = False
    def IsRecordingCustomRecord(s): return UndoRecord.doc is not None
    def CustomRecordName(s): return UndoRecord.name if UndoRecord.doc else ''
    def EndCustomRecord(s):
        d = UndoRecord.doc; UndoRecord.doc = None
        if d and not UndoRecord.used: d.undo += 1; d.empty += 1                  # the hard case: a step that takes nothing back


class Doc:
    xml = []                                                                    # what was given to other programs as XML
    def __init__(s, name, path='', new=False):
        s.name = name; s.path = path; s.protection = -1; s.track = False; s.revisions = 0; s.saved = True; s.undo = 0; s.empty = 0
        s.reading = False; s.others = 0                                         # Read Mode; how many other people have it open
        s.shut = None                                                           # Protected View, as "process": drawn by another process; "title": Word gives no object; "object": Word gives one, and says so
        s.drawn = '_WwG'                                                        # what the window with the page is called
        s.steps = None; s.redo = []                                             # a list, to be able to go back: the document before each step of a program
        s.styles = styles(new); s.main = None; s.sel = None
        s.main = Story(s, 1); s.sel = Selection(s); s.head = Story(s, 7); s.foot = Story(s, 9); s.head1 = Story(s, 10); s.foot1 = Story(s, 11)        # head1, foot1: of the first page
        s.notes = {}                                                            # document variables
        s.page = dict(Orientation=0, PageWidth=612.0, PageHeight=792.0, MirrorMargins=0, Gutter=0.0, TopMargin=72.0, BottomMargin=72.0, LeftMargin=72.0, RightMargin=72.0, HeaderDistance=36.0, FooterDistance=36.0, LayoutMode=0, DifferentFirstPageHeaderFooter=0)
        s.hwnd = None; s._obj = None
    def obj(s): s._obj = s._obj or Document(s); return s._obj
    def touch(s):
        """Before every change: counts the steps that Ctrl+Z goes back."""
        if s.reading or s.shut: fail('This method or property is not available because this command is not available for reading.')
        s.saved = False
        if UndoRecord.doc not in (None, s): UndoRecord().EndCustomRecord()
        if UndoRecord.doc is None or not UndoRecord.used:
            s.undo += 1
            s.redo = []
            if s.steps is not None: s.steps.append(s.state())
        UndoRecord.used = True
    def keep(s): return [[st.paras for st in (s.main, s.head, s.foot, s.head1, s.foot1)], s.main.marks, s.page, s.styles, s.notes]
    def fill(s, all):
        for st, ps in zip((s.main, s.head, s.foot, s.head1, s.foot1), all[0]): st.paras = ps
        s.main.marks, s.page, s.styles, s.notes = all[1:]
    def state(s): return copy.deepcopy((s.keep(), (s.sel.s, s.sel.e)))
    def become(s, state): notes = s.notes; s.fill(state[0]); s.notes = notes; s.sel.s, s.sel.e = state[1]
    def save(s, path): open(path, 'wb').write(pickle.dumps(s.keep()))
    def load(path):
        """A file that this Word has saved, or the XML it has given."""
        d = Doc(os.path.basename(path), os.path.dirname(path)); data = open(path, 'rb').read()
        d.fill(pickle.loads(data) if data[:1] == b'\x80' else copy.deepcopy(Doc.xml[int(re.search(rb'<t n="(\d+)"', data).group(1))][1])); return d
    def back(s):
        """Ctrl+Z, or the arrow in Word's window. Returns what the arrow next to it brings again, for become()."""
        now = s.state(); s.become(s.steps.pop()); s.undo -= 1; return now
    def look(s, p, c, n):
        if n in c[1]: return c[1][n]
        return s.styles[p.style]['font'].get(n, s.styles[-1]['font'].get(n, FONT0[n]))
    def form(s, p, n):
        if n in p.d: return p.d[n]
        return s.styles[p.style]['para'].get(n, s.styles[-1]['para'].get(n, PARA0[n]))
    def dump(s, st=None):
        out = []
        for p in (st or s.main).paras:
            looks = [c for c in p.chars if not c[2]] or [p.mark]
            f = lambda n: same([s.look(p, c, n) for c in looks], n)
            out.append(dict(text=p.text, style=s.styles[p.style]['name'], font=f('Name'), size=f('Size'), bold=f('Bold'), italic=f('Italic'), under=f('Underline'), color=f('Color'), back=f('Back'), align=s.form(p, 'Alignment'), before=s.form(p, 'SpaceBefore'), after=s.form(p, 'SpaceAfter'),
                            line=s.form(p, 'Line') if s.form(p, 'Rule') == 5 else -1, left=s.form(p, 'LeftIndent'), first=s.form(p, 'FirstLineIndent'), list=p.lst and p.lst[1:], cell=bool(p.cell), keep=s.form(p, 'KeepWithNext')))
        return out


W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'


def read_docx(path, doc):
    """The paragraphs of a .docx, taking the styles of the document they come into, as InsertFile does."""
    z = zipfile.ZipFile(path); body = ET.fromstring(z.read('word/document.xml'))[0]
    num = ET.fromstring(z.read('word/numbering.xml')) if 'word/numbering.xml' in z.namelist() else None
    ids = {'Normal': -1, 'Title': -63, 'Heading1': -2, 'Heading2': -3, 'Heading3': -4, 'ListParagraph': -180}
    kinds = {}; same = {}                                                       # lists with the same nsid go on counting, as in Word
    if num is not None:
        ab = {a.get(W + 'abstractNumId'): a for a in num.findall(W + 'abstractNum')}
        for n in num.findall(W + 'num'):
            a = ab[n.find(W + 'abstractNumId').get(W + 'val')]
            x = a.find(W + 'nsid'); same[n.get(W + 'numId')] = 'none' if x is None else x.get(W + 'val')
            for l in a.findall(W + 'lvl'): kinds[n.get(W + 'numId'), l.get(W + 'ilvl')] = 'bullet' if l.find(W + 'numFmt').get(W + 'val') == 'bullet' else 'number'
    def par(x, cell=None):
        pr = x.find(W + 'pPr'); g = lambda t: pr.find(W + t) if pr is not None else None
        st = g('pStyle'); q = P(style=ids[st.get(W + 'val')] if st is not None else -1, mark='\a' if cell else '\r', cell=cell)
        n = g('numPr')
        if n is not None: l, i = n.find(W + 'ilvl').get(W + 'val'), n.find(W + 'numId').get(W + 'val'); q.lst = (same[i], int(l), kinds[i, l]); q.d['LeftIndent'] = 36.0 * (int(l) + 1); q.d['FirstLineIndent'] = -18.0
        if g('keepNext') is not None: q.d['KeepWithNext'] = -1
        j = g('jc')
        if j is not None: q.d['Alignment'] = {'left': 0, 'center': 1, 'both': 3}[j.get(W + 'val')]
        sp = g('spacing')
        if sp is not None:
            for a, b in (('before', 'SpaceBefore'), ('after', 'SpaceAfter')):
                if sp.get(W + a): q.d[b] = int(sp.get(W + a)) / 20
        for r in x.iter(W + 'r'):
            rp = r.find(W + 'rPr'); f = {}
            if rp is not None:
                if rp.find(W + 'b') is not None: f['Bold'] = -1
                if rp.find(W + 'i') is not None: f['Italic'] = -1
                if rp.find(W + 'rFonts') is not None: f['Name'] = rp.find(W + 'rFonts').get(W + 'ascii')
                if rp.find(W + 'rStyle') is not None: f['Color'] = 0xFF0000
            link = r.getparent().tag == W + 'hyperlink'
            if link: q.chars += [[c, {}, True] for c in '\x13HYPERLINK "u"\x14']
            for t in r:
                if t.tag == W + 't': q.chars += [[c, dict(f), False] for c in t.text]
                if t.tag == W + 'br': q.chars.append(['\v', dict(f), False])
            if link: q.chars.append(['\x15', {}, True])
        return q
    out = []
    for x in body:
        if x.tag == W + 'p': out.append(par(x))
        if x.tag == W + 'tbl':
            rows = x.findall(W + 'tr'); t = Table_(max(len(r.findall(W + 'tc')) for r in rows)); t.pw = (2, 100)
            for i, r in enumerate(rows):
                for j, c in enumerate(r.findall(W + 'tc')):
                    ps = c.findall(W + 'p')
                    for k, y in enumerate(ps): q = par(y, (t, i, j)); q.mark[0] = '\a' if k == len(ps) - 1 else '\r'; out.append(q)
                out.append(P(mark='\a', cell=(t, i, -1)))
    return out


# ---------------------------------------------------------------- windows
oleacc = ctypes.WinDLL('oleacc'); oleacc.LresultFromObject.restype = ctypes.c_ssize_t
oleacc.LresultFromObject.argtypes = [ctypes.c_void_p, wintypes.WPARAM, ctypes.c_void_p]
IDISP = (ctypes.c_byte * 16)(*bytes.fromhex('0004020000000000C000000000000046'))


def given(ob, w):
    """What a window answers to the one who wants its object."""
    return oleacc.LresultFromObject(IDISP, w, int(re.search(r'obj at 0x([0-9A-Fa-f]+)', repr(ob)).group(1), 16))


PANE = r"""import site, sys, time; kind = sys.argv[2]; site.addsitedir(r'C:\ps\env\Lib\site-packages'); import win32gui, win32con
wc = win32gui.WNDCLASS(); wc.lpszClassName = kind; wc.lpfnWndProc = {}; win32gui.RegisterClass(wc); up = int(sys.argv[1])
h = win32gui.CreateWindow(kind, '', win32con.WS_CHILD | win32con.WS_VISIBLE, 0, 40, 740, 560, up, 0, 0, None)
while win32gui.IsWindow(up): win32gui.PumpWaitingMessages(); time.sleep(0.05)"""


class App:
    def __init__(s):
        s.docs = []; s.opened = []; s.updating = True; s.version = VERSION; s.joins = False; s.codes = False; s.hooks = []; s.keep = {}
        s.hidden = []; s.over = None; s.security = 1; s.alerts = -1             # documents without a window, and the hard case: one of them is the active one until Activate; macros, questions
    def ended(s):
        """To open or close a document ends the step that is recorded."""
        if UndoRecord.doc: UndoRecord().EndCustomRecord()
    def before(s, ob, name, kind, args):
        for h in list(s.hooks): h(ob, name, kind, args)
    def windows(s):
        wc = win32gui.WNDCLASS(); wc.lpszClassName = 'OpusApp'; wc.hbrBackground = win32con.COLOR_WINDOW + 1; wc.lpfnWndProc = {}; win32gui.RegisterClass(wc)
        wc = win32gui.WNDCLASS(); wc.lpszClassName = '_WwG'; wc.hbrBackground = win32con.COLOR_WINDOW + 1; wc.lpfnWndProc = {0x3D: s.getobject}; win32gui.RegisterClass(wc)
    def show(s, doc, within=None):
        """In a window of its own, or, as Word 2007 and 2010 can do it, in that of another document, which is then behind it."""
        doc.hwnd = within.hwnd if within else s.frame(doc.name + (('  [Protected View]' if V > 14 else ' (Protected View)') if doc.shut == 'title' else '') + (' - Word' if V > 14 else ' - Microsoft Word'))
        if doc.shut == 'process': doc.pane = 0; subprocess.Popen([sys.executable, '-c', PANE, str(doc.hwnd), '_WwG'])
        else: doc.pane = win32gui.CreateWindow(doc.drawn, '', win32con.WS_CHILD | win32con.WS_VISIBLE, 0, 40, 740, 560, doc.hwnd, 0, 0, None)
        s.docs.insert(0, doc); s.front(doc)
    def register(s): pythoncom.RegisterActiveObject(wrap(Application(), usePolicy=Strict), '{000209FF-0000-0000-C000-000000000046}', 0)        # as Word does when it loses the focus
    def frame(s, title): return win32gui.CreateWindow('OpusApp', title, win32con.WS_OVERLAPPEDWINDOW | win32con.WS_VISIBLE, 40, 60, 760, 640, 0, 0, 0, None)
    def front(s, doc):
        s.over = None
        if doc.pane: win32gui.BringWindowToTop(doc.pane)
        bring(doc.hwnd); s.last = doc      # Wine does not raise it by itself, as Windows does
    def active(s):
        if s.over: return s.over
        h = win32gui.GetForegroundWindow(); return next((d for d in [s.last] + s.docs if d in s.docs and d.hwnd == h), s.last if s.last in s.docs else s.docs[0])
    def getobject(s, h, m, w, l):
        if l & 0xFFFFFFFF != 0xFFFFFFF0: return 0
        doc = next(d for d in s.docs if d.pane == h)
        if doc.shut == 'title': return 0
        s.keep[h] = wrap(Window(doc), usePolicy=Strict); return given(s.keep[h], w)


class Filter:
    """While a dialog is open, Word turns calls from other programs away before they reach an object. An IMessageFilter, made by hand."""
    on = 0; turned = 0                                                          # 1 rejected, 2 retry later
    def start():
        F = ctypes.WINFUNCTYPE; V = ctypes.c_void_p; U = ctypes.c_ulong; L = ctypes.c_long
        def query(me, iid, out): out[0] = me; return 0
        def incoming(me, kind, task, ticks, info):
            if not Filter.on: return 0
            Filter.turned += 1; return Filter.on
        Filter.parts = [F(L, V, V, ctypes.POINTER(V))(query), F(U, V)(lambda me: 2), F(U, V)(lambda me: 1), F(U, V, U, V, U, V)(incoming), F(U, V, V, U, U)(lambda *a: 0xFFFFFFFF), F(U, V, V, U, U)(lambda *a: 2)]
        Filter.table = (V * 6)(*[ctypes.cast(f, V).value for f in Filter.parts]); Filter.ob = (V * 1)(ctypes.addressof(Filter.table))
        hr = ctypes.WinDLL('ole32').CoRegisterMessageFilter(ctypes.byref(Filter.ob), None); assert hr == 0, hr


app = App()
Filter.start()


def aside(work):
    """Does what waits for a window of Page Setter in a second thread, while Word goes on answering: Mono stops all of a program that lets go of an object of Word, its window too, until Word has answered."""
    out = []; t = threading.Thread(target=lambda: out.append(work())); t.start()
    while t.is_alive(): win32event.MsgWaitForMultipleObjects([], 0, 4, win32event.QS_ALLINPUT); pythoncom.PumpWaitingMessages()
    return out[0]
def bring(h, focus=True): aside(lambda: ctypes.windll.user32.BringWindowToTop(h) and focus and ctypes.windll.user32.SetForegroundWindow(h))        # before all others
def send(*a): return aside(lambda: win32gui.SendMessage(*a))

def run(user, limit=100):
    """Runs the user's actions, a generator that yields how long to wait, while Word answers other programs."""
    t0 = time.time(); due = t0
    while time.time() - t0 < limit:
        win32event.MsgWaitForMultipleObjects([], 0, 4, win32event.QS_ALLINPUT)
        pythoncom.PumpWaitingMessages()
        if time.time() >= due:
            try: wait = next(user) or 0
            except StopIteration: return True
            due = time.time() + wait                                            # counted from now: what the user has just done may have taken a while
    return False
