"""A stand-in for Excel 2007 and every later version, next to the one for Word, and as strict: a name that this version of Excel does not have is refused.
A program that writes into a cell is understood as Excel does it, in the American way: 01-04-2015 is the 4th of January."""
import datetime
from fakeword import *

TYPES = [json.load(open(os.path.join(OUT, f'excel{v}.json')))['types'] for v in (15, min(V, 15))]
XL = dict(enumerate(sorted({m for t in TYPES[0].values() for m in t['members']}, reverse=True), 30000))      # not the numbers that Word has for the same names
WIDE = 8.43                                                                     # letters in a column that nobody has made wider


class Busy(Strict):
    """While the user writes in a cell, Excel does not do anything for other programs."""
    def _Invoke_(self, *a): return (-2146777998, -1, None) if xl.edit else Strict._Invoke_(self, *a)        # 0x800AC472


class Xl(Com):
    LIST = TYPES[1]; NAMES = XL; NUMBERS = {name: n for n, name in XL.items()}; REAL = float; POLICY = Busy
    PIA = {'xlFont': 'Font', 'xlWindow': 'Window', 'xlApplication': '_Application', 'xlWorkbooks': 'Workbooks', 'xlWorkbook': '_Workbook', 'xlSheets': 'Sheets', 'xlWorksheet': '_Worksheet', 'xlRange': 'Range', 'xlCharts': 'ChartObjects', 'xlBox': 'ChartObject', 'xlChart': '_Chart', 'xlTitle': 'ChartTitle', 'xlRules': 'FormatConditions', 'xlRule': 'FormatCondition', 'xlInterior': 'Interior', 'xlAuto': 'AutoFilter', 'xlSeriesAll': 'SeriesCollection', 'xlSeries': 'Series', 'xlList': 'ListObject'}
    def Application(s): return XlApplication()


def refuse(text='Application-defined or object-defined error'): raise COMException(scode=-2146827284, desc=text, source='Microsoft Excel')


def spot(a):
    """'B5' or '$B$5' -> (5, 2)"""
    m = re.fullmatch(r'\$?([A-Z]+)\$?(\d+)', a); n = 0
    for c in m[1]: n = n * 26 + ord(c) - 64
    return int(m[2]), n


def letters(n): return ('' if n < 27 else letters((n - 1) // 26)) + chr(65 + (n - 1) % 26)


def moved(v, down, right):
    """A formula in another cell: what has no $ goes along, but for the places in other sheets, which nobody here needs exactly."""
    one = lambda m: letters(spot(m[1] + '1')[1] + right) + str(int(m[2]) + down)
    return ''.join(x if i % 2 else re.sub(r'(?<![A-Z$a-z])([A-Z]{1,3})(\d+)(?![\d(])', one, x) for i, x in enumerate(re.split(r"('[^']*'!\S*?(?=[,)]|$))", v)))


class Sheet:
    """Rows of values, from A1 on: text, numbers, True and False. A text that begins with = is a formula, and Sheet.shows says what it gives."""
    def __init__(s, name, rows=(), **widths):
        s.name = name; s.cells = {}; s.marks = set(); s.looks = {}; s.bold = set(); s.wrapped = set(); s.top = set(); s.fitted = set(); s.merged = []; s.widths = {spot(c + '1')[1]: w for c, w in widths.items()}; s.shows = {}; s.charts = []; s.rules = []; s.filter = None; s.hidden = set(); s.list = None; s.protected = False; s.active = (1, 1); s.chosen = [(1, 1, 1, 1)]
        for i, row in enumerate(rows, 1):
            for j, v in enumerate(row, 1):
                if v != '': s.cells[i, j] = float(v) if type(v) is int else v
    def __getitem__(s, a): return s.cells.get(spot(a), '')
    def __setitem__(s, a, v): s.cells[spot(a)] = float(v) if type(v) is int else v
    def click(s, a): s.active = spot(a); s.chosen = [s.active * 2]
    def insert(s, row):
        """An empty row, above this one."""
        s.cells = {(r + (r >= row), c): v for (r, c), v in s.cells.items()}; s.marks = {(r + (r >= row), c) for r, c in s.marks}
    def value(s, c):
        v = s.cells.get(c, ''); return s.shows.get(c, '') if type(v) is str and v[:1] == '=' and c not in s.marks else v
    def text(s, c):
        """As it is shown: a number that does not fit is ####, a long one 1.01E+11."""
        v = s.value(c); look = s.looks.get(c, 'General'); wide = s.widths.get(c[1], WIDE)
        if v is True or v is False: return str(v).upper()
        if type(v) is str: return v
        if re.fullmatch('dd.mm.yyyy', look): t = (datetime.date(1899, 12, 30) + datetime.timedelta(v)).strftime(f'%d{look[2]}%m{look[5]}%Y')
        elif set(look) == {'0'}: t = f'{v:0{len(look)}.0f}'
        elif look.startswith('#,##0'): t = f'{v:,.{len(look.partition(".")[2])}f}'
        else: t = f'{v:.15g}'; t = f'{v:.5E}' if len(t) > 11 else t
        return t if len(t) <= wide else '#' * max(1, int(wide))
    def hide(s):
        """The rows that the filter does not let through."""
        s.hidden = set()
        if not s.filter: return
        a, b = (spot(x) for x in s.filter[0].split(':')); tests = {'=': lambda x, y: x == y, '<>': lambda x, y: x != y, '>': lambda x, y: x > y, '<': lambda x, y: x < y, '>=': lambda x, y: x >= y, '<=': lambda x, y: x <= y}
        for field, what in s.filter[1].items():
            sign, than = re.match('(<>|>=|<=|=|>|<)(.*)', what).groups(); number = re.fullmatch(r'-?\d+(\.\d+)?', than)
            for r in range(a[0] + 1, b[0] + 1):
                v = s.value((r, a[1] + field - 1))
                if number and type(v) is not float or not tests[sign](v if number else str(v).lower(), float(than) if number else than.lower()): s.hidden.add(r)
    def full(s, r1, c1, r2, c2): return any(r1 <= r <= r2 and c1 <= c <= c2 for r, c in s.cells)
    def rows(s): n = max(c for r, c in s.cells); return [[s.value((r, c)) for c in range(1, n + 1)] for r in range(1, max(r for r, c in s.cells) + 1)]


class XlRange(Xl):
    T = 'xlRange'
    def __init__(s, sheet, areas, by='cells'): s.sheet = sheet; s.areas = areas; s.by = by
    def same(s, f): v = {f(c) for c in s.all()}; return v.pop() if len(v) == 1 else None
    def all(s): return [(r, c) for r1, c1, r2, c2 in s.areas for r in range(r1, r2 + 1) for c in range(c1, c2 + 1)]
    def seen(s): a = s.all(); return a if len(a) == 1 else [c for c in a if c[0] not in s.sheet.hidden]          # the hard case: what is done to more than one cell does not reach the rows that a filter hides
    def table(s, f):
        r1, c1, r2, c2 = s.areas[0]; return f((r1, c1)) if (r1, c1) == (r2, c2) else tuple(tuple(f((r, c)) for c in range(c1, c2 + 1)) for r in range(r1, r2 + 1))
    def Item(s, r, c=None):
        r1, c1, r2, c2 = s.areas[0]
        if c is None and s.by == 'columns': return XlRange(s.sheet, [(r1, c1 + r - 1, r2, c1 + r - 1)], s.by)
        if c is None and s.by == 'rows': return XlRange(s.sheet, [(r1 + r - 1, c1, r1 + r - 1, c2)], s.by)
        if c is None: r, c = (r - 1) // (c2 - c1 + 1) + 1, (r - 1) % (c2 - c1 + 1) + 1
        if min(r1 + r, c1 + c) < 2: refuse()                                    # beyond the edge
        return XlRange(s.sheet, [(r1 + r - 1, c1 + c - 1) * 2])
    def Rows(s): return XlRange(s.sheet, s.areas, 'rows')
    def Columns(s): return XlRange(s.sheet, s.areas, 'columns')
    def Count(s): r1, c1, r2, c2 = s.areas[0]; return r2 - r1 + 1 if s.by == 'rows' else c2 - c1 + 1 if s.by == 'columns' else len(s.all())
    def Row(s): return s.areas[0][0]
    def Column(s): return s.areas[0][1]
    def Address(s, *a): return ','.join('$%s$%d' % (letters(c1), r1) + ('' if (r1, c1) == (r2, c2) else ':$%s$%d' % (letters(c2), r2)) for r1, c1, r2, c2 in s.areas)
    def Worksheet(s): return XlWorksheet(s.sheet)
    def Resize(s, r, c): r1, c1, *_ = s.areas[0]; return XlRange(s.sheet, [(r1, c1, r1 + r - 1, c1 + c - 1)])
    def Formula(s):
        f = lambda c: s.sheet.cells.get(c, ''); g = lambda v: v if type(v) is str else str(v).upper() if type(v) is bool else f'{v:.15G}'
        return s.table(lambda c: g(f(c)))
    def set_Formula(s, v):
        """In a range each cell gets it with its own row and column, but for what has a $."""
        if s.sheet.protected: refuse('The cell or chart you are trying to change is protected.')
        r0, c0, *_ = s.areas[0]
        if type(v) is tuple:                                                     # one for each cell
            for r, c in s.seen(): XlRange(s.sheet, [(r, c) * 2]).set_Formula(v[r - r0][c - c0])
            return
        if v.count('(') != v.count(')'): refuse()
        for name in re.findall(r"'([^']+)'!|\b(\w+)!", re.sub('"[^"]*"', '', v)):
            if ''.join(name) not in [x.name for x in XlWorksheet(s.sheet).book().sheets]: xl.dialogs.append(''.join(name)); refuse()        # "Update Values": Excel asks the user for a file, and the program waits
        if 'XLOOKUP(' in v: s.sheet.shows.update(dict.fromkeys(s.all(), '#NAME?'))        # that one came with Microsoft 365
        for r, c in s.seen():
            if v[:1] == '=' and s.sheet.looks.get((r, c)) == '@': s.sheet.marks.add((r, c))          # in a cell for text it is no formula
            s.sheet.cells[r, c] = moved(v, r - r0, c - c0)
        l = s.sheet.list
        if l and c0 == l[3] + 1 and l[0] <= r0 <= l[2]: l[3] += 1
    def ClearContents(s):
        for c in s.seen(): s.sheet.cells.pop(c, None); s.sheet.shows.pop(c, None); s.sheet.marks.discard(c)
    def Left(s): return 60.0 * (s.areas[0][1] - 1)
    def Top(s): return 15.0 * (s.areas[0][0] - 1)
    def Width(s): return 60.0 * (s.areas[0][3] - s.areas[0][1] + 1)
    def ListObject(s): return XlList(s.sheet) if s.sheet.list and all(s.sheet.list[0] <= r <= s.sheet.list[2] and s.sheet.list[1] <= c <= s.sheet.list[3] for r, c in s.all()) else None
    def Sort(s, key, order, *a):
        """The rows go with their looks; numbers before text, empty cells last."""
        assert a[5:] == (1, 1, False, 1), a; r1, c1, r2, c2 = s.areas[0]; k = key.areas[0][1]; x = s.sheet
        if x.list and [r1, c1, r2, c2] != x.list: refuse('This operation is not allowed.')
        rank = lambda r: x.value((r, k)); seen = [r for r in range(r1 + 1, r2 + 1) if r not in x.hidden]; rows = sorted([r for r in seen if rank(r) != ''], key=lambda r: (type(rank(r)) is str, str(rank(r)).lower() if type(rank(r)) is str else rank(r)), reverse=order == 2) + [r for r in seen if rank(r) == '']
        for keep in (x.cells, x.looks, x.shows):
            old = {q: keep.pop(q) for q in list(keep) if q[0] in seen and c1 <= q[1] <= c2}
            for to, r in zip(seen, rows): keep.update({(to, c): moved(old[r, c], to - r, 0) if keep is x.cells and str(old[r, c])[:1] == '=' else old[r, c] for c in range(c1, c2 + 1) if (r, c) in old})
    def AutoFilter(s, field, what=None):
        """Where there is a filter already, its own range counts."""
        if s.sheet.filter and s.sheet.filter[0] != s.Address(): refuse('AutoFilter method of Range class failed')
        s.sheet.filter = s.sheet.filter or [s.Address(), {}]; s.sheet.filter[1].pop(field, None)
        if what: s.sheet.filter[1][field] = what
        s.sheet.hide()
    def FormatConditions(s): return XlRules(s)
    def Value2(s): return s.table(lambda c: None if s.sheet.value(c) == '' and c not in s.sheet.cells else VARIANT(pythoncom.VT_ERROR, -2146826246) if s.sheet.value(c) == '#N/A' else s.sheet.value(c))
    def Text(s): return s.same(s.sheet.text)
    def NumberFormat(s): return s.same(lambda c: s.sheet.looks.get(c, 'General'))
    def set_NumberFormat(s, v): s.sheet.looks.update(dict.fromkeys(s.all(), v))
    def MergeArea(s): a = s.areas[0]; return XlRange(s.sheet, [next((m for m in s.sheet.merged if m[0] <= a[0] <= m[2] and m[1] <= a[1] <= m[3]), a)])
    def MergeCells(s): return s.same(lambda c: any(m[0] <= c[0] <= m[2] and m[1] <= c[1] <= m[3] for m in s.sheet.merged))
    def CurrentRegion(s):
        """All around that touches it, up to an empty row and column on each side."""
        if s.sheet.protected: refuse()
        r1, c1, r2, c2 = s.areas[0]; f = s.sheet.full
        while True:
            now = r1, c1, r2, c2
            if r1 > 1 and f(r1 - 1, c1 - 1, r1 - 1, c2 + 1): r1 -= 1
            if c1 > 1 and f(r1 - 1, c1 - 1, r2 + 1, c1 - 1): c1 -= 1
            if f(r2 + 1, c1 - 1, r2 + 1, c2 + 1): r2 += 1
            if f(r1 - 1, c2 + 1, r2 + 1, c2 + 1): c2 += 1
            if (r1, c1, r2, c2) == now: return XlRange(s.sheet, [now])
    def End(s, way):
        r, c, *_ = s.areas[0]; y, x = {-4159: (0, -1), -4161: (0, 1), -4162: (-1, 0)}[way]; full = lambda r, c: (r, c) in s.sheet.cells
        run = full(r, c) and full(r + y, c + x)                                 # to the last one in a row of full cells, else to the next full one
        while min(r + y, c + x) > 0 and c + x <= 16384:
            if run and not full(r + y, c + x): break
            r += y; c += x
            if not run and full(r, c): break
        return XlRange(s.sheet, [(r, c) * 2])
    def set_Value2(s, v):
        if s.sheet.protected: refuse('The cell or chart you are trying to change is protected.')
        if type(v) is tuple:                                                     # one for each cell
            r1, c1, *_ = s.areas[0]
            for r, c in s.seen(): XlRange(s.sheet, [(r, c) * 2]).set_Value2(v[r - r1][c - c1])
            return
        for c in s.all():
            xl.written.append((c, v)); s.sheet.marks.discard(c); s.sheet.shows.pop(c, None); d = type(v) is str and re.fullmatch(r'(\d{1,2})[-/](\d{1,2})(?:[-/](\d{4}))?', v)
            if s.sheet.looks.get(c) == '@': v = v if type(v) is str else f'{v:.15G}'          # a cell for text keeps all as it comes, also the mark
            elif type(v) is str and v[:1] == "'": v = v[1:]; s.sheet.marks.add(c)
            elif type(v) is str and re.fullmatch(r'-?[\d,]*\d(\.\d+)?', v): v = float(v.replace(',', ''))
            elif d and int(d[1]) < 13 and int(d[2]) < 32: v = float((datetime.date(int(d[3] or 2026), int(d[1]), int(d[2])) - datetime.date(1899, 12, 30)).days); s.sheet.looks[c] = 'dd-mm-yyyy'
            elif type(v) is str and v.upper() in ('TRUE', 'FALSE'): v = v.upper() == 'TRUE'
            if v == '': s.sheet.cells.pop(c, None)
            else: s.sheet.cells[c] = v
    def ColumnWidth(s): return float(s.sheet.widths.get(s.areas[0][1], WIDE))
    def set_ColumnWidth(s, v): s.sheet.widths[s.areas[0][1]] = v
    def AutoFit(s):
        if s.by == 'cells': refuse('AutoFit method of Range class failed')
        if s.by == 'rows': s.sheet.fitted |= {r for r, c in s.all()}; return
        s.sheet.widths[s.areas[0][1]] = 255; s.sheet.widths[s.areas[0][1]] = max([len(s.sheet.text(c)) + 0.71 for c in s.all() if s.sheet.text(c)] or [WIDE])
    def Font(s): return XlFont(s)
    def set_WrapText(s, v): (s.sheet.wrapped.update if v else s.sheet.wrapped.difference_update)(s.all())
    def set_VerticalAlignment(s, v): assert v == -4160; s.sheet.top.update(s.all())
    def Select(s):
        b = xl.book()
        if b.sheet is not s.sheet: refuse('Select method of Range class failed')
        s.sheet.chosen = s.areas; s.sheet.active = s.areas[0][:2]


class XlFont(Xl):
    T = 'xlFont'
    def __init__(s, r): s.r = r
    def set_Bold(s, v): assert v is True; s.r.sheet.bold.update(s.r.all())


class XlWorksheet(Xl):
    T = 'xlWorksheet'
    def __init__(s, sheet): s.sheet = sheet
    def book(s): return next(b for b in xl.books if s.sheet in b.sheets)
    def Name(s): return s.sheet.name
    def Parent(s): return XlWorkbook(s.book())
    def ProtectContents(s): return s.sheet.protected
    def Range(s, a, b=None): return XlRange(s.sheet, [spot(x.partition(':')[0]) + spot(x.partition(':')[2] or x) for x in a.split(',')])
    def Activate(s): s.book().sheet = s.sheet
    def ChartObjects(s, name=None): return XlCharts(s.sheet) if name is None else XlBox(s.sheet, next(c for c in s.sheet.charts if c['name'] == name))
    def UsedRange(s): r = [r for r, c in s.sheet.cells] or [1]; c = [c for r, c in s.sheet.cells] or [1]; return XlRange(s.sheet, [(min(r), min(c), max(r), max(c))])
    def AutoFilter(s): return XlAuto(s.sheet) if s.sheet.filter else None
    def AutoFilterMode(s): return s.sheet.filter is not None
    def set_AutoFilterMode(s, v): assert not v; s.sheet.filter = None; s.sheet.hide()
    def FilterMode(s): return bool(s.sheet.hidden)
    def Delete(s): assert not xl.alerts, 'Excel would ask'; b = s.book(); b.sheets.remove(s.sheet); b.sheet = b.sheets[0] if b.sheet is s.sheet else b.sheet


class XlAuto(Xl):
    T = 'xlAuto'
    def __init__(s, sheet): s.sheet = sheet
    def Range(s): return XlWorksheet(s.sheet).Range(s.sheet.filter[0].replace('$', ''))


class XlList(Xl):
    """What Excel itself calls a table: sheet.list is where it stands. It takes in what a program writes right beside it."""
    T = 'xlList'
    def __init__(s, sheet): s.sheet = sheet
    def Parent(s): return XlWorksheet(s.sheet)
    def Range(s): return XlRange(s.sheet, [tuple(s.sheet.list)])
    def Resize(s, to): s.sheet.list = list(to.areas[0])


class XlCharts(Xl):
    T = 'xlCharts'
    def __init__(s, sheet): s.sheet = sheet
    def Add(s, *place): c = dict(name=f'Chart {len(s.sheet.charts) + 1}', place=place, series=[dict(name='begun by Excel')]); s.sheet.charts.append(c); return XlBox(s.sheet, c)


class XlBox(Xl):
    T = 'xlBox'
    def __init__(s, sheet, c): s.sheet = sheet; s.c = c
    def Name(s): return s.c['name']
    def Chart(s): return XlChart(s.c)
    def Delete(s): s.sheet.charts.remove(s.c)


class XlChart(Xl):
    T = 'xlChart'
    def __init__(s, c): s.c = c
    def SeriesCollection(s): return XlSeriesAll(s.c['series'])
    def set_ChartType(s, v): assert s.c['series']; s.c['type'] = v
    def set_HasTitle(s, v): assert v
    def ChartTitle(s): return XlTitle(s.c)


class XlSeriesAll(Xl):
    T = 'xlSeriesAll'
    def __init__(s, all): s.all = all
    def Count(s): return len(s.all)
    def Item(s, i): return XlSeries(s.all, s.all[i - 1])
    def NewSeries(s): s.all.append({}); return XlSeries(s.all, s.all[-1])


class XlSeries(Xl):
    T = 'xlSeries'
    def __init__(s, all, x): s.all = all; s.x = x
    def set_Name(s, v): s.x['name'] = v
    def set_Values(s, v): s.x['values'] = v.Address()
    def set_XValues(s, v): s.x['labels'] = v.Address()
    def Delete(s): s.all.remove(s.x)


class XlTitle(Xl):
    T = 'xlTitle'
    def __init__(s, c): s.c = c
    def set_Text(s, v): s.c['title'] = v


class XlRules(Xl):
    T = 'xlRules'
    def __init__(s, r): s.r = r
    def Add(s, kind, how, value): x = dict(place=s.r.Address(), how=how, value=value); s.r.sheet.rules.append(x); return XlRule(s.r.sheet, x)
    def Count(s): return len(s.r.sheet.rules)
    def Item(s, i): return XlRule(s.r.sheet, s.r.sheet.rules[i - 1])


class XlRule(Xl):
    T = 'xlRule'
    def __init__(s, sheet, x): s.sheet = sheet; s.x = x
    def Interior(s): return XlInterior(s.x)
    def Delete(s): s.sheet.rules.remove(s.x)


class XlInterior(Xl):
    T = 'xlInterior'
    def __init__(s, x): s.x = x
    def set_Color(s, v): s.x['colour'] = v


class XlSheets(Xl):
    T = 'xlSheets'
    def __init__(s, book): s.book = book
    def Count(s): return len(s.book.sheets)
    def Add(s, before=None, after=None): x = Sheet(f'Sheet{len(s.book.sheets) + 1}'); s.book.sheets.insert(s.book.sheets.index(after.sheet) + 1, x); s.book.sheet = x; return XlWorksheet(x)
    def Item(s, i): return XlWorksheet(s.book.sheets[i - 1] if type(i) is int else next(x for x in s.book.sheets if x.name == i))


class XlWorkbook(Xl):
    T = 'xlWorkbook'
    def __init__(s, book): s.book = book
    def FullName(s): return s.book.path
    def Worksheets(s): return XlSheets(s.book)
    def Activate(s): xl.now = s.book
    def Date1904(s): return s.book.mac


class XlWorkbooks(Xl):
    T = 'xlWorkbooks'
    def Count(s): return len(xl.books)
    def Item(s, i): return XlWorkbook(xl.books[i - 1])


class XlApplication(Xl):
    T = 'xlApplication'
    def Workbooks(s): return XlWorkbooks()
    def Hwnd(s): return xl.book().hwnd
    def DisplayAlerts(s): return xl.alerts
    def set_DisplayAlerts(s, v): xl.alerts = v
    def Union(s, *a): assert len({x.sheet for x in a}) == 1; return XlRange(a[0].sheet, [y for x in a for y in x.areas])


class XlWindow(Xl):
    T = 'xlWindow'
    def __init__(s, book): s.book = book
    def RangeSelection(s): return XlRange(s.book.sheet, s.book.sheet.chosen)
    def ActiveCell(s): return XlRange(s.book.sheet, [s.book.sheet.active * 2]) if type(s.book.sheet) is Sheet else None          # there is none on a sheet that is a chart


class Book:
    def __init__(s, path, *sheets, mac=False): s.path = path; s.mac = mac; s.sheets = list(sheets); s.sheet = s.sheets[0]


class Excel:
    def __init__(s): s.books = []; s.now = None; s.edit = False; s.frame = 0; s.keep = {}; s.written = []; s.alerts = True; s.dialogs = []       # written: all that programs have put into cells; dialogs: what Excel has asked the user because of them
    def windows(s):
        for name, f in (('XLMAIN', {}), ('EXCEL7', {0x3D: s.getobject})): wc = win32gui.WNDCLASS(); wc.lpszClassName = name; wc.hbrBackground = win32con.COLOR_WINDOW + 1; wc.lpfnWndProc = f; win32gui.RegisterClass(wc)
    def book(s): return s.now if s.now in s.books else s.books[0]
    def open(s, book, locked=False):
        """In a window of its own since Excel 2013, before that in the one that there is. Locked: in Protected View, drawn by another process."""
        style = win32con.WS_OVERLAPPEDWINDOW | win32con.WS_VISIBLE; name = os.path.basename(book.path)
        if V > 14 or not s.frame or not win32gui.IsWindow(s.frame): s.frame = win32gui.CreateWindow('XLMAIN', name + ' - Excel' if V > 14 else 'Microsoft Excel - ' + name, style, 60, 90, 780, 600, 0, 0, 0, None)
        book.hwnd = s.frame; book.pane = 0
        if locked: subprocess.Popen([sys.executable, '-c', PANE, str(book.hwnd), 'EXCEL7'])
        else: book.pane = win32gui.CreateWindow('EXCEL7', name, win32con.WS_CHILD | win32con.WS_VISIBLE, 0, 40, 740, 520, book.hwnd, 0, 0, None)
        s.books.insert(0, book); s.front(book)
    def front(s, book):
        s.now = book
        if book.pane: win32gui.BringWindowToTop(book.pane)
        bring(book.hwnd)
    def close(s, book):
        s.books.remove(book); alone = not any(b.hwnd == book.hwnd for b in s.books); win32gui.DestroyWindow(book.hwnd if alone else book.pane)
    def getobject(s, h, m, w, l):
        if l & 0xFFFFFFFF != 0xFFFFFFF0: return 0
        s.keep[h] = wrap(XlWindow(next(b for b in s.books if b.pane == h)), usePolicy=Busy); return given(s.keep[h], w)


xl = Excel()
