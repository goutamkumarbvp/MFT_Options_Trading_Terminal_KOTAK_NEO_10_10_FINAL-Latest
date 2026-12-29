// What the AI can do in an Excel sheet when the user asks for it: a column with a formula, a chart, sorting, a filter, colours, a summary on a sheet of its own.
// The AI only says what is wanted, in lines of a fixed form. The user sees them first, as Excel's own Ctrl+Z does not take back what a program does; what can be taken back is taken back from here.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    /// <summary>One thing to do in a table.</summary>
    sealed class Act
    {
        static readonly Regex line = new Regex(@"^[\s>*`•|-]*(COLUMN|CHART|SORT|FILTER|COLOU?R|SUMMARY|TEXT)\W*?\\?\|(.*)$", RegexOptions.Multiline | RegexOptions.IgnoreCase);

        /// <summary>A formula that would go out of the file, or start something, is never written.</summary>
        static readonly Regex outside = new Regex(@"\b(WEBSERVICE|HYPERLINK|CALL|REGISTER(\.ID)?|RTD|EXEC|IMAGE|FILTERXML|IMPORT\w*|DDE\w*|COPILOT|STOCKHISTORY|SQL\.REQUEST)\s*\(|[\[\]\\|]|://", RegexOptions.IgnoreCase);

        public string Kind;
        public string[] Parts;
        public string Sheet, Place, Back;                                       // where it was done, and what is there to be taken away again; Back is null when that cannot be
        public int Print, Field;                                                // how it was right after that, to see whether the user has changed something there since; for a filter: its column
        public bool Had;                                                        // for a filter: there was one before; for a column: its cells were for text
        public object[,] Were;                                                  // where each row was before the sorting

        string Part(int i) { return i < Parts.Length ? Parts[i].Trim().Trim('`').Trim() : ""; }
        public string First { get { return Part(0); } }
        public string Second { get { return Part(1); } }
        public string Third { get { return Part(2); } }
        public string Fourth { get { return Part(3); } }

        /// <summary>What the AI is told about them.</summary>
        public const string Order = "Reply only with commands, one in each line, from this list. Leave out all others, and write no explanations:\n" +
            "COLUMN | the new heading | its formula for the first row of data, like =B2*C2 | why, in a few words\n" +
            "CHART | column, bar, line or pie | heading of the labels | headings of the figures, with commas | title\n" +
            "SORT | heading | up or down\nFILTER | heading | a condition like >100 or =Patna\nCOLOUR | heading | a condition like <33\n" +
            "SUMMARY | heading to group by | sum, average or count | heading of the figures\nTEXT | the answer, when none of these can do it\n" +
            "Use the headings exactly as they stand in the table. In formulas use English names and commas.";

        public static bool Is(string answer) { return line.IsMatch(answer); }

        public static List<Act> Read(string answer)
        {
            List<Act> all = new List<Act>();
            foreach (Match m in line.Matches(answer.Replace("\r", "")))
            {
                Act a = new Act();
                a.Kind = m.Groups[1].Value.ToUpperInvariant();
                if (a.Kind == "COLOR") a.Kind = "COLOUR";
                a.Parts = a.Kind == "TEXT" ? new string[] { m.Groups[2].Value } : m.Groups[2].Value.Replace("\\", "").TrimEnd('|', ' ', '\t').Split('|');
                if (a.Kind == "COLUMN" && !a.Second.StartsWith("=")) a.Parts[Math.Min(1, a.Parts.Length - 1)] = "=" + a.Second;
                all.Add(a);
            }
            return all;
        }

        /// <summary>Why it cannot be done, or null.</summary>
        public string Wrong(List<string> heads)
        {
            if (Kind == "COLUMN") return First == "" || Second.Length < 2 ? "formula adhoora hai" : outside.IsMatch(Second) ? "formula is file se bahar jata hai, isliye nahi likha jayega" : null;
            foreach (string h in Kind == "CHART" ? (Second + "," + Third).Split(',') : Kind == "SUMMARY" && !Counts ? new string[] { First, Third } : Kind == "TEXT" ? new string[0] : new string[] { First })
                if (At(heads, h) == 0) return "'" + h.Trim() + "' naam ka column nahi mila";
            if ((Kind == "FILTER" || Kind == "COLOUR") && Second == "") return "shart nahi likhi hai";
            return null;
        }

        public bool Counts { get { return Second.StartsWith("count", StringComparison.OrdinalIgnoreCase); } }
        public bool Down { get { return Regex.IsMatch(Second, "^(down|desc|z)", RegexOptions.IgnoreCase); } }

        /// <summary>The column with this heading, from 1 on; 0 when there is none.</summary>
        public static int At(List<string> heads, string name) { return 1 + heads.FindIndex(delegate(string h) { return Question.Flat(h).Equals(Question.Flat(name), StringComparison.OrdinalIgnoreCase); }); }

        /// <summary>For the user, before and after it is done.</summary>
        public string Says
        {
            get
            {
                switch (Kind)
                {
                    case "COLUMN": return "Naya column '" + First + "': " + Second + (Third == "" ? "" : " (" + Third + ")");
                    case "CHART": return "Chart (" + First.ToLowerInvariant() + "): " + Third + ", " + Second + " ke hisaab se";
                    case "SORT": return "Kram: '" + First + "' " + (Down ? "bade se chhota" : "chhote se bada");
                    case "FILTER": return "Filter: '" + First + "' " + Second;
                    case "COLOUR": return "Rang: '" + First + "' " + Second;
                    case "SUMMARY": return "Nayi sheet me hisaab: har '" + First + "' " + (Counts ? "ki ginti" : (Average ? "ka ausat " : "ka jod ") + Third);
                }
                return Parts[0].Trim();
            }
        }

        public bool Average { get { return Regex.IsMatch(Second, "^(av|mean)", RegexOptions.IgnoreCase); } }

        /// <summary>The parts of a condition: Excel's number for its sign, and its value.</summary>
        public static int Sign(string condition, out string value)
        {
            Match m = Regex.Match(condition, @"^\s*(>=|<=|<>|!=|=|>|<)?\s*(.*?)\s*$");
            value = m.Groups[2].Value.Trim('"');
            switch (m.Groups[1].Value) { case ">": return 5; case "<": return 6; case ">=": return 7; case "<=": return 8; case "<>": case "!=": return 4; }
            return 3;
        }
    }

    sealed partial class Excel
    {
        int Top { get { return area.Int("Row"); } }
        int Left { get { return area.Int("Column"); } }

        static string Letters(int n) { string s = ""; for (; n > 0; n = (n - 1) / 26) s = (char)('A' + (n - 1) % 26) + s; return s; }

        /// <summary>The cells of one column of the table, as an address.</summary>
        string Cells(int column, int from) { string c = "$" + Letters(Left + column - 1) + "$"; return c + (Top + from - 1) + ":" + c + (Top + high - 1); }

        static readonly Regex sum = new Regex(@"^\W*(?:(?:grand|sub)[ -]?)?(?:total|sum|kul|jod|yog|maha ?yog|कुल|योग|महायोग|जोड़)(?![\p{L}\p{M}])", RegexOptions.IgnoreCase);

        /// <summary>The table around the cell as something to work on: from its headings on, without the title above them and the totals below.</summary>
        public Excel Rowed()
        {
            Excel x = Table();
            W lines = x.area.Obj("Rows"), columns = x.area.Obj("Columns");
            int left = x.wide > 1 && Free(columns.Obj("Item", 1)) ? 1 : 0;      // an empty cell beside the table was chosen: for Excel its row and column belong to it then
            if (x.wide > 1 + left && Free(columns.Obj("Item", x.wide))) x.wide--;
            if (x.high > 1 && Free(lines.Obj("Item", x.high))) x.high--;
            x.wide -= left; x.area = x.area.Obj("Item", 1, 1 + left).Obj("Resize", x.high, x.wide);
            int rows = Math.Min(7, x.high), most = 0, skip = 0;
            object[] has = x.area.Obj("Resize", rows, x.wide).All("Formula");
            int[] full = new int[rows];
            for (int i = 0; i < has.Length; i++) if (Plain(has[i]).Trim() != "") most = Math.Max(most, ++full[i % rows]);
            while (skip < rows - 1 && 2 * full[skip] < most) skip++;
            if (skip == rows - 1) skip = 0;                                     // no row looks like headings
            x.high -= skip;
            for (; x.high > 2; x.high--)
            {
                object[] end = x.area.Obj("Item", skip + x.high, 1).Obj("Resize", 1, x.wide).All("Formula");
                if (!sum.IsMatch(Plain(Array.Find<object>(end, delegate(object o) { return Plain(o).Trim() != ""; })))) break;
                x.totals++;
            }
            if (skip + x.totals > 0) x.area = x.area.Obj("Item", skip + 1, 1).Obj("Resize", x.high, x.wide);
            return x;
        }

        int totals;                                                             // the rows with totals that were left out

        /// <summary>The rows with data, after Rowed.</summary>
        public int Rows { get { return high - 1; } }

        /// <summary>The headings, after Rowed.</summary>
        public List<string> Heads()
        {
            List<string> all = new List<string>();
            foreach (object o in area.Obj("Rows").Obj("Item", 1).All("Value2")) all.Add(Plain(o).Trim());
            return all;
        }

        /// <summary>Where the headings stand, and what they are, after Rowed.</summary>
        public string Frame { get { return Top + "\n" + Left + "\n" + string.Join("\n", Heads().ToArray()); } }

        /// <summary>Why nothing can be done with this table, or null.</summary>
        public string Bare { get { return high < 2 || Heads().FindAll(delegate(string h) { return h != ""; }).Count == 0 ? "Pehle us table ke kisi khane me click karein jis par kaam karna hai. Uski pehli row me heading honi chahiye." : null; } }

        /// <summary>The formats in which a number is seen as it is, but for commas. A date, a percentage or an ID with zeros in front is another thing.</summary>
        static readonly Regex usual = new Regex(@"^(General|@|[#,]*0(\.0+)?)$");

        /// <summary>The table for the AI: where it stands, and its first rows.</summary>
        /// <param name="most">Rows, and then letters.</param>
        /// <param name="some">How many rows go along.</param>
        public string Sample(int most, int letters, out int some)
        {
            int top = Top, left = Left, rows = Math.Min(high, most + 1);
            StringBuilder b = new StringBuilder("The table stands in " + area.Str("Address").Replace("$", "") + ". Row " + top + " has the headings, the data is in rows " + (top + 1) + " to " + (top + high - 1) + (totals > 0 ? ", with totals below them that stay as they are" : "") + ".\nrow");
            W part = area.Obj("Resize", rows, wide);
            object[] has = part.All("Formula"), values = part.All("Value2");
            bool[] ask = new bool[wide];                                        // the columns in which Excel has to tell how a number looks: that takes some time for each of them
            for (int c = 0; c < wide; c++)
            {
                b.Append(" | ").Append(Letters(left + c));
                for (int r = 1; r < rows; r++) if (values[c * rows + r] is double) { ask[c] = !usual.IsMatch(area.Obj("Item", 2, c + 1).Obj("Resize", rows - 1, 1).Str("NumberFormat")); break; }
            }
            some = 0;
            for (int r = 0; r < rows && b.Length < letters; r++)
            {
                b.Append('\n').Append(top + r); some = r;
                for (int c = 0; c < wide; c++)
                {
                    int i = c * rows + r;
                    string s = Held(has[i], values, i);
                    if (s == "=" || values[i] is double && (r == 0 || ask[c])) s = Shown(area.Obj("Item", r + 1, c + 1), s);
                    b.Append(" | ").Append(Talk.Cut(s, 80));
                }
            }
            return b.Append(some < high - 1 ? "\n(and so on: these are only the first " + some + " of " + (high - 1) + " rows)" : "").ToString();
        }

        /// <summary>Whether there is nothing in these cells.</summary>
        static bool Free(W cells) { return cells.Str("MergeCells") == "False" && Array.TrueForAll<object>(cells.All("Formula"), delegate(object x) { return Plain(x) == ""; }); }

        /// <summary>By this it is seen whether anything in these cells was changed.</summary>
        static int Print(W cells) { int h = 17; foreach (object x in cells.All("Formula")) h = h * 31 + Plain(x).GetHashCode(); return h; }

        /// <summary>Does it. Returns why it did not work, or null.</summary>
        public string Do(Act a)
        {
            List<string> heads = Heads();
            string why = a.Wrong(heads);
            if (why != null) return why;
            int column = Act.At(heads, a.First);
            W data = column == 0 ? null : sheet.Obj("Range", Cells(column, 2));
            string value;
            a.Sheet = Sheet; a.Back = null;
            switch (a.Kind)
            {
                case "COLUMN":
                    if (column > 0) return "'" + a.First + "' naam ka column pehle se hai";
                    if ((why = Sees(a.Second)) != null) return why;
                    W all = sheet.Obj("Range", Cells(wide + 1, 1)), cells = sheet.Obj("Range", Cells(wide + 1, 2)), list = List();
                    if (!Free(all)) return "table ke daayein wala column khali nahi hai";
                    if (list != null) a.Place = list.Obj("Range").Str("Address");
                    string look = cells.Str("NumberFormat");
                    a.Had = look == "@";                                        // there a formula would stay a text; "" when only some are like that
                    if (a.Had || look == "") cells.Set("NumberFormat", "General");
                    try
                    {
                        cells.Set("Formula", a.Second);
                        if (cells.Obj("Item", 1, 1).Str("Text") == "#NAME?") why = "is Excel me yeh formula nahi chalta: " + a.Second;        // with a function that it does not have
                        else if (Array.Exists<object>(cells.All("Formula"), delegate(object x) { return Plain(x) == ""; })) why = "filter ki wajah se chhupi rows me formula nahi gaya. Pehle filter hatayein";
                    }
                    catch (WordError) { why = "Excel ne formula nahi mana: " + a.Second; }
                    if (why != null) { Clear(list, a, cells); return why; }
                    W head = all.Obj("Item", 1, 1);
                    Put(head, a.First); head.Obj("Font").Set("Bold", true);
                    Fit(all.Obj("Columns").Obj("Item", 1), 40);
                    a.Back = all.Str("Address"); a.Print = Print(all); wide++; area = area.Obj("Resize", high, wide);
                    Show(all);
                    break;
                case "CHART":
                    string type = a.First.ToLowerInvariant();
                    W box = sheet.Obj("ChartObjects").Obj("Add", area.Num("Left") + area.Num("Width") + 20, area.Num("Top"), 420.0, 260.0), chart = box.Obj("Chart"), its = chart.Obj("SeriesCollection");
                    a.Back = box.Str("Name");
                    for (int i = its.Int("Count"); i > 0; i--) its.Obj("Item", i).Do("Delete");        // Excel may have begun with the cells that are chosen
                    foreach (string h in a.Third.Split(','))
                    {
                        int of = Act.At(heads, h);
                        W line = chart.Obj("SeriesCollection").Obj("NewSeries");
                        line.Set("Name", "=" + Own + "$" + Letters(Left + of - 1) + "$" + Top);
                        line.Set("Values", sheet.Obj("Range", Cells(of, 2))); line.Set("XValues", sheet.Obj("Range", Cells(Act.At(heads, a.Second), 2)));
                    }
                    chart.Set("ChartType", type.StartsWith("pie") ? 5 : type.StartsWith("line") ? 4 : type.StartsWith("bar") ? 57 : 51);
                    chart.Set("HasTitle", true); chart.Obj("ChartTitle").Set("Text", a.Fourth != "" ? a.Fourth : a.Third);
                    Show(null);
                    break;
                case "SORT":
                    if (area.Str("MergeCells") != "False") return "table me jude hue (merged) khane hain, isliye kram nahi badla";
                    W beside = sheet.Obj("Range", Cells(wide + 1, 2));
                    if (List() == null && !sheet.Yes("FilterMode") && Free(beside))        // the numbers of the rows go along in the column beside the table for a moment: they tell the way back
                    {
                        a.Were = new object[high - 1, 1];
                        for (int i = 0; i < high - 1; i++) a.Were[i, 0] = i + 1.0;
                    }
                    Sort(beside, a.Were, column, a.Down ? 2 : 1);
                    if (a.Were != null) { a.Place = area.Str("Address"); a.Print = Print(area); a.Back = beside.Str("Address"); }
                    Show(null);
                    break;
                case "FILTER":
                    int sign = Act.Sign(a.Second, out value);
                    W mine = List();
                    a.Had = mine == null && sheet.Yes("AutoFilterMode");
                    W on = mine != null ? mine.Obj("Range") : a.Had ? sheet.Obj("AutoFilter").Obj("Range") : area;       // where there is one already
                    a.Field = Left + column - on.Int("Column");
                    if (on.Int("Row") != Top || a.Field < 1 || a.Field > on.Obj("Columns").Int("Count")) return "is sheet me doosri jagah filter laga hua hai";
                    on.Do("AutoFilter", a.Field, new string[] { "=", "<>", ">", "<", ">=", "<=" }[sign - 3] + value);
                    a.Back = on.Str("Address");
                    Show(null);
                    break;
                case "COLOUR":
                    int how = Act.Sign(a.Second, out value);
                    double n;
                    object than = double.TryParse(value.Replace(",", ""), NumberStyles.Float, CultureInfo.InvariantCulture, out n) ? (object)n : "=\"" + value.Replace("\"", "\"\"") + "\"";
                    data.Obj("FormatConditions").Obj("Add", 1, how, than).Obj("Interior").Set("Color", 0x9CE6FF);
                    a.Back = data.Str("Address"); a.Print = data.Obj("FormatConditions").Int("Count");
                    Show(null);
                    break;
                case "SUMMARY": return Sum(a, column, Act.At(heads, a.Third));
            }
            return null;
        }

        static readonly Regex quoted = new Regex("\"[^\"]*\""), other = new Regex(@"(?:'((?:[^']|'')+)'|(?<![\p{L}\p{M}\p{N}_.#])([\p{L}_][\p{L}\p{M}\p{N}_.]*))!((?:\$?[A-Z]{1,3})?\$?\d*(?::(?:\$?[A-Z]{1,3})?\$?\d*)?)", RegexOptions.IgnoreCase);

        /// <summary>Why a formula in the column beside the table looks at a wrong place, or null. For a sheet that is not there Excel would ask the user for a file.</summary>
        string Sees(string formula)
        {
            string own = sheet.Str("Name"), no = null;
            List<string> names = new List<string>();
            foreach (W x in sheet.Obj("Parent").Obj("Worksheets").Each()) names.Add(x.Str("Name"));
            string here = other.Replace(quoted.Replace(formula, "\"\""), delegate(Match m)
            {
                string name = m.Groups[1].Value.Replace("''", "'") + m.Groups[2].Value;
                if (!names.Exists(delegate(string x) { return x.Equals(name, StringComparison.OrdinalIgnoreCase); })) no = no ?? name;
                return name.Equals(own, StringComparison.OrdinalIgnoreCase) ? m.Groups[3].Value : "";
            });
            return no != null ? "'" + no + "' naam ki sheet nahi mili" : Regex.IsMatch(here, @"(?<![A-Za-z$])\$?" + Letters(Left + wide) + @"\$?\d", RegexOptions.IgnoreCase) ? "formula apne hi column ko dekhta hai" : null;
        }

        /// <summary>Takes a column beside the table away again.</summary>
        /// <param name="list">What Excel itself calls a table, or null: it takes a new column in, and has to become what it was.</param>
        static void Clear(W list, Act a, W cells)
        {
            if (list != null && a.Place != null) list.Do("Resize", list.Obj("Parent").Obj("Range", a.Place));
            cells.Do("ClearContents");
            if (a.Had) cells.Set("NumberFormat", "@");
        }

        /// <summary>The name of the sheet, as it stands in a formula.</summary>
        string Own { get { return "'" + sheet.Str("Name").Replace("'", "''") + "'!"; } }

        /// <summary>What Excel itself calls a table, when the data is in one, else null.</summary>
        W List() { return area.Obj("Item", high, wide).Obj("ListObject"); }

        /// <summary>Sorts the rows, with a column of numbers beside them, which then tells where each of them was.</summary>
        /// <param name="numbers">Null when there is no room for them.</param>
        /// <param name="by">The column of the table to sort by; the one with the numbers comes right after the last.</param>
        void Sort(W beside, object[,] numbers, int by, int way)
        {
            W all = numbers == null ? area : area.Obj("Resize", high, wide + 1);
            if (numbers != null) beside.Set("Value2", numbers);
            try
            {
                all.Do("Sort", all.Obj("Item", 2, by), way, null, null, null, null, null, 1, 1, false, 1);       // Excel remembers how it was done last, so all is said
                if (numbers != null) { object[] now = beside.All("Value2"); for (int i = 0; i < now.Length; i++) numbers[i, 0] = now[i]; }
            }
            finally { if (numbers != null) beside.Do("ClearContents"); }
        }

        /// <summary>Names with which SUMIF finds others too, as it takes them for a pattern, a comparison, a date or a number, of which it sees only 15 digits.</summary>
        static readonly Regex odd = new Regex(@"^(?![1-9]\d{0,14}$)\P{L}|[~*?]|^.{256}", RegexOptions.Singleline);

        /// <summary>Numbers and dates look as in the column they come from.</summary>
        void Look(W cells, int column) { string f = sheet.Obj("Range", Cells(column, 2)).Str("NumberFormat"); if (f != "" && f != "@") cells.Set("NumberFormat", f); }

        /// <summary>A new sheet with one row for each different value of a column. All in it are formulas, so it goes on being right when the table changes.</summary>
        string Sum(Act a, int by, int of)
        {
            object[] keys = sheet.Obj("Range", Cells(by, 2)).All("Value2");
            Dictionary<string, bool> seen = new Dictionary<string, bool>();
            List<int> rows = new List<int>();
            bool empty = false;                                                 // rows without a name count as well, else the total would be wrong
            for (int i = 0; i < keys.Length; i++)
            {
                string k = Plain(keys[i]).ToLowerInvariant();
                if (k == "") empty = true;
                else if (!seen.ContainsKey(k)) { seen[k] = true; rows.Add(i); }
            }
            if (rows.Count == 0 || rows.Count > 2000) return "'" + a.First + "' me " + rows.Count + " alag naam hain, inka hisaab nahi ban sakta";
            string here = Own, keyed = here + Cells(by, 2), figures = of == 0 ? "" : here + Cells(of, 2);
            W book = sheet.Obj("Parent"), to = book.Obj("Worksheets").Obj("Add", null, sheet);
            a.Back = to.Str("Name");
            Put(to.Obj("Range", "A1"), a.First); Put(to.Obj("Range", "B1"), a.Counts ? "Ginti" : (a.Average ? "Ausat " : "Jod ") + a.Third);
            to.Obj("Range", "A1:B1").Obj("Font").Set("Bold", true);
            int last = rows.Count + (empty ? 2 : 1);
            object[,] names = new object[last - 1, 1], all = new object[last - 1, 1];
            for (int i = 0; i < last - 1; i++)
            {
                bool none = i == rows.Count;
                string name = none ? "\"\"" : "A" + (i + 2), same = "(" + keyed + "=" + name + ")", what = a.Counts ? "" : "," + figures;
                names[i, 0] = none ? "(khali)" : "=" + here + "$" + Letters(Left + by - 1) + "$" + (Top + 1 + rows[i]);
                all[i, 0] = !none && !odd.IsMatch(keys[rows[i]] as string ?? "a") ? (a.Counts ? "=COUNTIF(" : a.Average ? "=AVERAGEIF(" : "=SUMIF(") + keyed + "," + name + what + ")" :
                    "=SUMPRODUCT(--" + same + what + ")" + (a.Average ? "/SUMPRODUCT(" + same + "*ISNUMBER(" + figures + "))" : "");
            }
            to.Obj("Range", "A2:A" + last).Set("Formula", names); Look(to.Obj("Range", "A2:A" + last), by);
            to.Obj("Range", "B2:B" + last).Set("Formula", all); if (of > 0) Look(to.Obj("Range", "B2:B" + (last + 1)), of);
            if (!a.Average)
            {
                Put(to.Obj("Range", "A" + (last + 1)), "Kul"); to.Obj("Range", "B" + (last + 1)).Set("Formula", "=SUM(B2:B" + last + ")");
                to.Obj("Range", "A" + (last + 1) + ":B" + (last + 1)).Obj("Font").Set("Bold", true);
            }
            foreach (string c in new string[] { "A", "B" }) Fit(to.Obj("Range", c + "1:" + c + (last + 1)).Obj("Columns").Obj("Item", 1), 50);
            a.Print = Print(to.Obj("UsedRange"));
            return null;
        }

        /// <summary>Takes away what was done. False when it is not there any more, or the user has changed something in it since then.</summary>
        public static bool Undo(Act a)
        {
            try
            {
                Excel x = At(a.Sheet + "\n$A$1");
                if (x == null) return false;
                W sheet = x.sheet, it = a.Kind == "CHART" || a.Kind == "SUMMARY" ? null : sheet.Obj("Range", a.Back);
                switch (a.Kind)
                {
                    case "COLUMN":
                        if (Print(it) != a.Print) return false;
                        Clear(it.Obj("Item", 1, 1).Obj("ListObject"), a, it);
                        break;
                    case "CHART": sheet.Obj("ChartObjects", a.Back).Do("Delete"); break;
                    case "SORT":
                        x.area = sheet.Obj("Range", a.Place);
                        x.high = x.area.Obj("Rows").Int("Count"); x.wide = x.area.Obj("Columns").Int("Count");
                        if (Print(x.area) != a.Print || !Free(it) || sheet.Yes("FilterMode")) return false;       // Excel moves only the rows that are seen
                        x.Sort(it, a.Were, x.wide + 1, 1);
                        break;
                    case "FILTER":
                        bool still = sheet.Yes("AutoFilterMode");
                        if (it.Obj("Item", 1, 1).Obj("ListObject") != null || a.Had && still) it.Do("AutoFilter", a.Field);       // the user's own filters stay
                        else if (still) sheet.Set("AutoFilterMode", false);
                        break;
                    case "COLOUR":
                        W all = it.Obj("FormatConditions");
                        int n = all.Int("Count");
                        if (n == 0 || n != a.Print) return false;               // the last one is the user's
                        all.Obj("Item", n).Do("Delete");
                        break;
                    case "SUMMARY":
                        W app = sheet.Obj("Application"), its = sheet.Obj("Parent").Obj("Worksheets").Obj("Item", a.Back);
                        if (Print(its.Obj("UsedRange")) != a.Print) return false;
                        app.Set("DisplayAlerts", false);
                        try { its.Do("Delete"); } finally { app.Set("DisplayAlerts", true); }
                        break;
                }
                return true;
            }
            catch (WordError e) { Disk.Log(e); return false; }
        }
    }
}
