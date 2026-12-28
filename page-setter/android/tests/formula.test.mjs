// What the formulas of a sheet give. The numbers are those of Excel; where LibreOffice knows the function, it says the same.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unzip, zip } from '../web/zip.js';
import { DAY, workbook } from './workbook.mjs';

const pages = mkdtempSync(join(tmpdir(), 'pages-'));                             // as they are in the app
execFileSync(process.execPath, [fileURLToPath(new URL('../tools/assets.mjs', import.meta.url)), pages]);
globalThis.window = globalThis;                                                  // where the app's shell would answer
const { Book } = await import(pathToFileURL(join(pages, 'xlsx.js'))), { type } = await import(pathToFileURL(join(pages, 'cells.js')));

const day = (y, m, d) => ({ v: Date.UTC(y, m - 1, d) / 864e5 + 25569, s: DAY });
const STAFF = { name: 'D', rows: [['ID', 'Dept', 'Pay', 'Date', 'Score'], [101, 'HR', 35400, day(2019, 1, 31), 7.5], [102, 'IT', 44900, day(2020, 2, 29), 8], [103, 'HR', 56100, day(2021, 12, 31)], [104, 'Ops', 35400, day(2023, 2, 28), 6.25], [105, 'IT', 18000, day(2024, 2, 29), 9], [106, 'hr', 25500, day(2024, 8, 30), 'NA'], [107, 'Ops', null, day(2025, 3, 31), 8], [108, 'IT', 67700, day(2026, 7, 15), 9]] };
const MONEY = { name: 'M', rows: [[-100000, day(2024, 1, 1), 1, 10], [23000, day(2024, 7, 1), 2, 20], [31000, day(2025, 1, 1), 4, 15], [28000, day(2025, 9, 15), 3, 35], [45000, day(2026, 3, 1), 5, 55]] };
const ERRORS = { name: 'E', rows: [[5], ['=1/0'], [7], ['=NA()'], [2], ['=SUBTOTAL(9,A1:A1)'], [11]] };
/** A book with these sheets, and what a formula gives in it. */
async function gives(formulas, sheets = [STAFF, MONEY, ERRORS]) {
  const b = await Book.open(await workbook([...sheets, { name: 'Out', rows: formulas.map((f) => ['=' + f]) }])), out = b.sheets.at(-1);
  b.act(() => b.sheets[0].put(300, 9, { v: 1 }), {}, () => {}); b.calc.settle([], true);
  return formulas.map((_, i) => { const v = out.value(i + 1, 1); return v?.error ?? v; });
}
const near = (now, want, f) => typeof want === 'number' && typeof now === 'number' ? assert.ok(Math.abs(now - want) <= Math.abs(want) * 1e-9 + 1e-12, `${f}: ${now}, not ${want}`) : assert.equal(now, want, f);
const check = async (table, sheets) => { const all = Object.entries(table), now = await gives(all.map(([f]) => f), sheets); all.forEach(([f, want], i) => near(now[i], want, f)); };

test('money: loans, savings, what a thing loses, rates', () => check({
  'PMT(0.09/12,120,500000)': -6333.78868751248, 'PMT(0.09/12,120,500000,0,1)': -6286.63889579402, 'PMT(0,12,1200)': -100, 'PMT(0.08/12,60,-300000,50000)': 5402.43190543675, 'FV(0.07/12,60,-2000)': 143185.803296225, 'FV(0.07/12,60,-2000,-10000,1)': 158197.306411593, 'FV(0,10,-100,-500)': 1500, 'PV(0.08/12,240,-5000)': 597771.458511878, 'PV(0.08/12,240,-5000,1000,1)': 601553.630179973,
  'IPMT(0.09/12,1,120,500000)': -3750, 'IPMT(0.09/12,1,120,500000,0,1)': 0, 'IPMT(0.09/12,121,120,500000)': '#NUM!', 'IPMT(0.09/12,37,120,500000)+PPMT(0.09/12,37,120,500000)': -6333.78868751248, 'CUMIPMT(0.09/12,120,500000,1,12,0)': -43688.5041150928, 'CUMIPMT(0.09/12,120,500000,13,24,1)': -40354.2931440857, 'CUMPRINC(0.09/12,120,500000,1,12,0)': -32316.9601350569, 'CUMPRINC(0.09/12,120,500000,13,24,1)': -35085.3736054426,
  'NPER(0.09/12,-6500,500000)': 115.12306704314, 'NPER(0.01,-100,-1000,10000,1)': 59.6738656742946, 'NPER(0,-100,1000)': 10, 'RATE(120,-6500,500000)': 0.00800824617343967, 'RATE(10,0,-1000,2000)': 0.0717734625362932, 'RATE(12,-100,1000,0,1)': 0.035031530362283, 'SLN(30000,7500,10)': 2250, 'SYD(30000,7500,10,1)': 4090.90909090909, 'SYD(30000,7500,10,10)': 409.090909090909,
  'DB(1000000,100000,6,1,7)': 186083.333333333, 'DB(1000000,100000,6,2,7)': 259639.416666667, 'DB(1000000,100000,6,7,7)': 15845.0984738481, 'DDB(2400,300,10,1)': 480, 'DDB(2400,300,10,2,1.5)': 306, 'DDB(2400,300,10,10)': 22.1225472000002, 'EFFECT(0.0525,4)': 0.0535426673707582, 'NOMINAL(0.053543,4)': 0.052500319868356,
  'NPV(0.1,-10000,3000,4200,6800)': 1188.4434123352216, 'IRR(M!A1:A5)': 0.0928598239638232, 'IRR(M!A1:A5,0.2)': 0.0928598239638232, 'IRR(M!C1:C5)': '#NUM!', 'ROUND(XIRR(M!A1:A5,M!B1:B5),6)': 0.179975, 'ROUND(XNPV(XIRR(M!A1:A5,M!B1:B5),M!A1:A5,M!B1:B5),3)': 0,
}));

test('days: years between them, days of work, weeks', () => check({
  'YEARFRAC(D!D2,D!D3)': 1.08055555555556, 'YEARFRAC(D!D3,D!D6)': 4, 'YEARFRAC(D!D5,D!D8)': 2.08611111111111, 'YEARFRAC(D!D2,D!D9,1)': 7.45242984257358, 'YEARFRAC(D!D3,D!D6,1)': 3.99835796387521, 'YEARFRAC(D!D6,D!D7,1)': 0.5, 'YEARFRAC(D!D2,D!D3,2)': 1.09444444444444, 'YEARFRAC(D!D2,D!D3,3)': 1.07945205479452, 'YEARFRAC(D!D8,D!D4,4)': 3.25, 'YEARFRAC(D!D8,D!D4,5)': '#NUM!',
  'NETWORKDAYS(D!D2,D!D9,D!D2:D9)': 1938, 'NETWORKDAYS(D!D9,D!D2)': -1945, 'NETWORKDAYS.INTL(D!D2,D!D3)': 282, 'NETWORKDAYS.INTL(D!D2,D!D3,11)': 339, 'NETWORKDAYS.INTL(D!D2,D!D3,7)': 281, 'NETWORKDAYS.INTL(D!D2,D!D3,"0000001")': 339, 'NETWORKDAYS.INTL(D!D2,D!D3,"1000011",D!D2:D9)': 225, 'NETWORKDAYS.INTL(D!D3,D!D2,17)': -338, 'NETWORKDAYS.INTL(D!D2,D!D3,8)': '#NUM!',
  'WORKDAY(D!D2,250,D!D2:D9)': 43846, 'WORKDAY.INTL(D!D2,30)': 43538, 'WORKDAY.INTL(D!D2,30,11)': 43531, 'WORKDAY.INTL(D!D2,-30,2)': 43454, 'WORKDAY.INTL(D!D2,5,"1111111")': '#VALUE!', 'WORKDAY(-5,3)': '#NUM!',
  'ISOWEEKNUM(D!D4)': 52, 'ISOWEEKNUM(DATE(2021,1,3))': 53, 'WEEKNUM(D!D4)': 53, 'WEEKNUM(D!D4,21)': 52, 'WEEKDAY(DATE(2024,2,29))': 5, 'WEEKDAY(DATE(2024,2,29),2)': 4, 'WEEKDAY(DATE(2024,2,29),14)': 1, 'WEEKDAY(DATE(2024,2,29),16)': 6, 'DAYS360(D!D3,D!D8)': 1830, 'DAYS360(D!D3,D!D8,TRUE)': 1831, 'DATEDIF(D!D2,D!D9,"ym")': 5, 'EOMONTH(D!D3,-1)': 43861, 'DATE(2024,14,1)': 45689,
}));

test('numbers of a list: percentiles, ranks, how two lists belong together', () => check({
  'PERCENTILE(D!C2:C9,0.9)': 60740, 'PERCENTILE(D!C2:C9,1.1)': '#NUM!', 'PERCENTILE.EXC(D!C2:C9,0.25)': 25500, 'PERCENTILE.EXC(D!C2:C9,0.01)': '#NUM!', 'QUARTILE(D!C2:C9,1)': 30450, 'QUARTILE.EXC(D!C2:C9,1)': 25500, 'QUARTILE.INC(D!C2:C9,2)': 35400, 'PERCENTRANK(D!C2:C9,35400)': 0.333, 'PERCENTRANK(D!C2:C9,40000)': 0.58, 'PERCENTRANK(D!C2:C9,1)': '#N/A',
  'RANK(35400,D!C2:C9)': 4, 'RANK.AVG(35400,D!C2:C9)': 4.5, 'RANK.EQ(18000,D!C2:C9,1)': 1, 'AVERAGEA(D!E2:E9)': 6.82142857142857, 'MAXA(D!E2:E9)': 9, 'MINA(D!E2:E9)': 0, 'DEVSQ(D!C2:C9)': 1785794285.71429, 'AVEDEV(D!C2:C9)': 13546.9387755102, 'GEOMEAN(D!C2:C9)': 37173.2910042228, 'HARMEAN(D!C2:C9)': 33958.0823965798, 'GEOMEAN(M!A1:A5)': '#NUM!',
  'CORREL(M!C1:C5,M!D1:D5)': 0.737043474095502, 'RSQ(M!C1:C5,M!D1:D5)': 0.543233082706767, 'COVAR(M!C1:C5,M!D1:D5)': 17, 'COVARIANCE.S(M!C1:C5,M!D1:D5)': 21.25, 'SLOPE(M!D1:D5,M!C1:C5)': 8.5, 'INTERCEPT(M!D1:D5,M!C1:C5)': 1.5, 'FORECAST(6,M!D1:D5,M!C1:C5)': 52.5, 'CORREL(M!C1:C5,M!D1:D4)': '#N/A', 'SUM(FREQUENCY(D!C2:C9,{20000,40000}))': 7,
  'FACT(5)': 120, 'FACT(171)': '#NUM!', 'COMBIN(52,5)': 2598960, 'COMBIN(3,5)': '#NUM!', 'PERMUT(10,3)': 720, 'GCD(24,36,60)': 12, 'LCM(M!C1:C5)': 60, 'ROMAN(1994)': 'MCMXCIV', 'ATAN2(1,-1)': -0.785398163397448, 'ATAN2(0,0)': '#DIV/0!', 'MROUND(1.25,0.5)': 1.5, 'CEILING.MATH(-5.5,2)': -4, 'CEILING.MATH(-5.5,2,-1)': -6, 'FLOOR.MATH(-5.5,2)': -6, 'FLOOR.MATH(-5.5,2,-1)': -4,
  'AGGREGATE(9,6,E!A1:A7)': 30, 'AGGREGATE(9,2,E!A1:A7)': 25, 'AGGREGATE(9,4,E!A1:A7)': '#DIV/0!', 'AGGREGATE(14,6,E!A1:A7,2)': 7, 'AGGREGATE(15,6,D!C2:C9/(D!B2:B9="HR"),1)': 25500, 'AGGREGATE(2,6,E!A1:A7)': 5, 'SUBTOTAL(9,E!A5:A7)': 13, 'SUBTOTAL(12,D!C2:C9)': '#VALUE!',
}));

test('cells that are found while a formula is worked out', () => check({
  'OFFSET(D!A1,3,2)': 56100, 'SUM(OFFSET(D!C1,1,0,4,1))': 171800, 'SUM(OFFSET(D!C5,0,0,-3,1))': 136400, 'SUM(OFFSET(D!C2,0,0,COUNT(D!C2:C9),1))': 215300, 'OFFSET(D!A1,-1,0)': '#REF!', 'INDIRECT("D!B"&3)': 'IT', 'SUM(INDIRECT("\'D\'!C2:C"&6))': 189800, 'INDIRECT("nahi")': '#REF!', 'INDIRECT(ADDRESS(3,2,1,TRUE,"D"))': 'IT', 'ADDRESS(2,30,4)': 'AD2', 'ADDRESS(2,3,2)': 'C$2', 'ADDRESS(2,3,1,TRUE,"My Sheet")': "'My Sheet'!$C$2",
  'XMATCH(35400,D!C2:C9,0,-1)': 4, 'XMATCH(40000,D!C2:C9,-1)': 1, 'XMATCH(40000,D!C2:C9,1)': 2, 'XMATCH("h*",D!B2:B9,2)': 1, 'XLOOKUP(103,D!A2:A9,D!B2:B9)': 'HR', 'XLOOKUP(99999,D!C2:C9,D!A2:A9,"nahi",1)': 'nahi', 'XLOOKUP("hr",D!B2:B9,D!C2:C9,0,0,-1)': 25500, 'HYPERLINK("https://example.org","Dekho")': 'Dekho', 'FORMULATEXT(E!A6)': '=SUBTOTAL(9,A1:A1)', 'ISFORMULA(E!A1)': false, 'SHEET(M!A1)': 2, 'SHEETS()': 4, 'TYPE({1,2})': 64, 'ERROR.TYPE(NA())': 7,
  'SUM(_xlfn._xlws.FILTER(D!C2:C9,D!B2:B9="HR"))': 117000, 'SUM(_xlfn._xlws.FILTER(D!C2:C9,D!B2:B9="zz",0))': 0, 'SUM(_xlfn._xlws.FILTER(D!C2:C9,D!B2:B9="zz"))': '#CALC!', '_xlfn.TEXTJOIN(",",TRUE,_xlfn._xlws.SORT(_xlfn.UNIQUE(D!B2:B9)))': 'HR,IT,Ops', '_xlfn.TEXTJOIN(",",TRUE,_xlfn._xlws.SORTBY(D!A2:A9,D!C2:C9))': '105,106,101,104,102,103,108,107', '_xlfn.TEXTJOIN(",",TRUE,_xlfn._xlws.SORT(D!A2:A9,1,-1))': '108,107,106,105,104,103,102,101', 'SUM(_xlfn.SEQUENCE(3,4,5,2))': 192, '_xlfn.TEXTJOIN("-",TRUE,TRANSPOSE(D!A2:A5))': '101-102-103-104',
}));

test('whatever comes first: cells that are only named by a text, and circles, come to an end', async () => {
  const rows = [['=INDIRECT("B1")', '=C1*2', '=OFFSET(D1,0,1)', 0, '=INDIRECT("F1")+1', '=SUM(OFFSET(G1,0,0,3,1))', '=INDIRECT("H1")', '=20+1'], [null, null, null, null, null, null, 5], [null, null, null, null, null, null, 7], ['=INDIRECT("B4")+1', '=INDIRECT("A4")+1', '=INDIRECT("C4")']], b = await Book.open(await workbook([{ name: 'Ek', rows }])), s = b.sheets[0];
  b.calc.settle([], true); assert.deepEqual([1, 2, 3, 5, 6, 7].map((c) => s.value(1, c)), [68, 68, 34, 34, 33, 21]);
  b.act(() => s.put(3, 7, { v: 107 }), {}, () => {}); assert.equal(s.value(1, 1), 268, 'a cell that no formula names is felt all the same');
});

test('formulas as they are typed', async () => {
  const b = await Book.open(await workbook([{ name: 'Ek', rows: [['Naam', 'Dept', 'Basic'], ['Ram', 'HR', 100], ['Sita', 'IT', 200], ['Mohan', 'HR', 300]] }])), s = b.sheets[0];
  const put = (r, text) => { let says; b.act(() => { says = type(s, r, 8, text); }, {}, () => {}); const x = s.cell(r, 8); return [x.f, x.v?.error ?? x.v, / t="array"/.test(x.odd), says]; };
  assert.deepEqual(put(1, '=sum(c2:c4'), ['SUM(C2:C4)', 600, false, undefined]);
  assert.deepEqual(put(2, '=sum(if(b2:b4="HR",c2:c4))'), ['SUM(IF(B2:B4="HR",C2:C4))', 400, true, undefined], 'no Ctrl+Shift+Enter on a phone');
  assert.deepEqual(put(3, '=sum(filter(c2:c4,b2:b4="HR"))'), ['SUM(_xlfn._xlws.FILTER(C2:C4,B2:B4="HR"))', 400, true, undefined]);
  assert.deepEqual(put(4, '=c2:c4*2'), ['C2:C4*2', 200, true, 'Is formula ke kai jawab hain. Is khane me ek hi aayega.']);
  assert.deepEqual(put(5, '=xlookup("Sita",a2:a4,c2:c4)'), ['_xlfn.XLOOKUP("Sita",A2:A4,C2:C4)', 200, false, undefined]);
  assert.deepEqual(put(6, '=summ(c2:c4)'), ['SUMM(C2:C4)', '#NAME?', false, "Excel me 'SUMM' naam ka koi formula nahi hai. Naam dekh lein."]);
  assert.deepEqual(put(7, '=cubevalue("a","b")'), ['CUBEVALUE("a","b")', null, false, 'Is formula ka jawab yahan nahi nikalta. Excel me kholte hi nikal aayega.']);
  assert.throws(() => put(8, '=let(x,5,x+1)'), { says: 'LET wala formula yahan nahi likh sakte. Ise Excel me likhein.' });
  b.act(() => s.put(2, 3, { v: 150 }), {}, () => {}); assert.equal(s.value(2, 8), 450);
  assert.match(await unzip(await b.save()).get('xl/worksheets/sheet1.xml').text(), /<c r="H2"><f t="array" ref="H2">SUM\(IF\(B2:B4=&quot;HR&quot;,C2:C4\)\)<\/f><v>450<\/v><\/c>/, 'it stays one for many values, although its own has changed');
});

test('what Excel has written about a formula stays when its value changes', async () => {
  const old = unzip(await workbook([{ name: 'Ek', rows: [['HR', 100], ['IT', 200], ['x']] }])), part = 'xl/worksheets/sheet1.xml', xml = (await old.get(part).text()).replace(/<c r="A3"[^]*?<\/c>/, '<c r="A3" cm="1" vm="2"><f t="array" ref="A3">SUM(IF(A1:A2="HR",B1:B2))</f><v>100</v></c>');
  const b = await Book.open(await zip(old, new Map([[part, xml]])));
  b.act(() => b.sheets[0].put(1, 2, { v: 555 }), {}, () => {}); assert.match(await unzip(await b.save()).get(part).text(), /<c r="A3" cm="1"><f t="array" ref="A3">SUM\(IF\(A1:A2=&quot;HR&quot;,B1:B2\)\)<\/f><v>555<\/v><\/c>/);
});
