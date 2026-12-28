// A table in Word or Excel that gets its data from Google Drive, through the AI: its top row says what is wanted, and one value in each row, like an HRMS ID or PF No., says of whom.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    sealed class Cell
    {
        public readonly int Row, Column, Size;                                  // the number of letters in it, also of blanks
        public readonly string Text;
        public readonly W At;                                                   // null where Row and Column tell which one it is
        public Cell(int row, int column, string text, W at) { Row = row; Column = column; Size = text.TrimEnd('\r', '\a').Length; Text = Regex.Replace(text, @"[\s\a]+", " ").Trim(); At = at; }
    }

    sealed class Grid
    {
        public const string Begin = "Fill in the table below with data from the ";
        const int Most = 40;                                                    // rows in one question
        const RegexOptions I = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;

        static readonly Regex serial = new Regex(@"^\W*(?:(?:s|sl|sr|si|srl|ser|serial)?\W*(?:no|nos|number)|s\W*n|sl|sr|क्र\W*सं|क्र|क्रम(?:\s*(?:संख्या|सं))?|क्रमांक|सं)?\W*$", I);
        static readonly Regex code = new Regex(@"(?<![\p{L}\p{M}])(?:id|no|num|number|code|nambar|sankhya|kramank|संख्या|सं|नंबर|नम्बर|नं|क्रमांक|अनुक्रमांक|कोड|आईडी|आई\.? ?डी)(?![\p{L}\p{M}])|(?:hrms|pf|uan|pran|ppo|emp|employee|staff|member|student|teacher|roll|reg)[\W_]*(?:id|no|code)(?![\p{L}\p{M}])|^\W*(?:hrms|[gce]?pf|uan|pran|ppo|pan|aadhaa?r|roll|पीएफ|एचआरएमएस|आधार)\W*$", I);
        static readonly Regex many = new Regex(@"\b(?:no|nos|number)\.? of\b|की संख्या", I);     // how many there are, not which one it is
        static readonly Regex best = new Regex(@"hrms|p\.? ?f\b|\bpf|uan|pran|ppo|emp|staff|karm|कर्म|पी\.? ?एफ|एचआरएमएस", I);
        static readonly Regex none = new Regex(@"^(?:[\s\-–—_.…?*]*|\W*(?:n/?a|not (?:found|available|given|listed|mentioned)|no (?:data|record)s?|nahi mila|(?:उपलब्ध )?नहीं(?: मिला)?)\W*)$", I);
        static readonly Regex digit = new Regex(@"\d");

        readonly Dictionary<int, Cell> cells = new Dictionary<int, Cell>();     // by row and column
        readonly bool form;                                                     // the headings stand below each other
        readonly int high, wide, first, count;                                  // first: the first row below the headings; count: the column of serial numbers, or 0
        readonly string[] heads;                                                // the heading of each column
        readonly List<int> lines = new List<int>();                             // the rows that have a key
        readonly Dictionary<int, int> keys = new Dictionary<int, int>();        // the column of the key in each of them

        /// <summary>Why there is nothing to ask for, or null.</summary>
        public readonly string Problem;

        /// <summary>Whether the rows are known by an ID or number, not just by a name.</summary>
        public readonly bool Ids;

        /// <summary>What stands in a cell for the user: Excel may show a number in another way than it keeps it.</summary>
        public Converter<Cell, string> Shown = delegate(Cell c) { return c.Text; };

        /// <summary>After Fill: the keys the answer does not have, and those it has two different answers for.</summary>
        public readonly List<string> Missing = new List<string>(), Doubt = new List<string>();

        public static List<Cell> Read(W table)
        {
            List<Cell> all = new List<Cell>();
            W range = table.Obj("Range"), cells = range.Obj("Cells");
            string[] t = range.Str("Text").Split('\a');                         // one after each cell, and one more after each row
            int wide = Setter.Columns(table), high = (t.Length - 1) / (wide + 1);
            if (table.Yes("Uniform") && t.Length == high * (wide + 1) + 1 && cells.Int("Count") == high * wide)
                for (int r = 0; r < high; r++) for (int c = 0; c < wide; c++) all.Add(new Cell(r + 1, c + 1, t[r * (wide + 1) + c], null));
            else                                                                // some are joined or divided, or have a table in them: Word tells where each one is, which is slow
                for (W c = cells.Obj("Item", 1); c != null; c = c.Obj("Next")) all.Add(new Cell(c.Int("RowIndex"), c.Int("ColumnIndex"), c.Obj("Range").Str("Text"), c));
            return all;
        }

        public Grid(List<Cell> all)
        {
            Dictionary<int, string[]> two = new Dictionary<int, string[]>();    // what stands in the first two columns
            foreach (Cell c in all) if (c.Column < 3) { if (!two.ContainsKey(c.Row)) two[c.Row] = new string[] { "", "" }; two[c.Row][c.Column - 1] = c.Text; }
            form = Form(two.Values);
            foreach (Cell c in all)
            {
                int row = form ? c.Column : c.Row, column = form ? c.Row : c.Column;
                cells[Place(row, column)] = c;
                high = Math.Max(high, row); wide = Math.Max(wide, column);
            }
            heads = new string[wide + 1];
            for (first = 1; first <= high && Full(first) < 2; ) first++;        // a title above the headings
            for (int c = 0; c <= wide; c++) heads[c] = At(first, c);

            List<int> ids = new List<int>();                                    // the columns with an ID, the best one first
            for (int c = 1; c <= wide; c++)
            {
                if (serial.IsMatch(heads[c])) { if (count == 0 && heads[c] != "") count = c; }
                else if (Names(heads[c])) ids.Insert(best.IsMatch(heads[c]) ? ids.FindAll(delegate(int x) { return best.IsMatch(heads[x]); }).Count : ids.Count, c);
            }
            int key = ids.Count > 0 ? ids[0] : 1;
            for (first++; first <= high && Full(first) > 1 && !cells.ContainsKey(Place(first, key)); first++)       // headings in two rows: "Pay", and below it "Basic" and "DA"
                for (int c = 1; c <= wide; c++) heads[c] = (heads[c] + " " + At(first, c)).Trim();

            for (int r = first; r <= high; r++)
            {
                int row = r, c = ids.Find(delegate(int x) { return digit.IsMatch(At(row, x)); });
                if (c > 0) { lines.Add(r); keys[r] = c; }
            }
            Ids = lines.Count > 0;
            if (!Ids)                                                           // a name will do
                for (int r = first; r <= high; r++)
                    for (int c = 1; c <= wide && !keys.ContainsKey(r); c++) if (Asked(c) && At(r, c) != "") { lines.Add(r); keys[r] = c; }

            if (lines.Count == 0) Problem = "Table ki upar wali row me heading likhein, jaise HRMS ID, Name, PF No. Neeche har row me ID likhein aur baaki khane khali chhodein.";
            else if (Open(new List<string>()).Count == 0) Problem = "Is table me koi khana khali nahi hai.";
        }

        /// <summary>Whether the headings stand in the first column, with the data right of them.</summary>
        /// <param name="rows">What stands in the first two columns.</param>
        public static bool Form(IEnumerable<string[]> rows)
        {
            int labels = 0, numbers = 0;
            bool id = false;
            foreach (string[] r in rows)
            {
                if (r[0] == "") continue;
                labels++;
                if (digit.IsMatch(r[0])) numbers++;
                id |= code.IsMatch(r[0]) && digit.IsMatch(r[1]);
            }
            return id && labels > 1 && numbers * 2 < labels;
        }

        /// <summary>Whether this is the heading of an ID or number that says of whom a row is.</summary>
        public static bool Names(string heading) { return code.IsMatch(heading) && !many.IsMatch(heading) && !serial.IsMatch(heading); }

        static int Place(int row, int column) { return row * 65536 + column; }
        string At(int row, int column) { Cell c; return cells.TryGetValue(Place(row, column), out c) ? c.Text : ""; }
        int Full(int row) { int n = 0; for (int c = 1; c <= wide; c++) if (At(row, c) != "") n++; return n; }
        bool Asked(int column) { return heads[column] != "" && column != count; }
        bool Empty(int row, int column) { Cell c; return Asked(column) && cells.TryGetValue(Place(row, column), out c) && c.Text == ""; }
        public string Key(int row) { return At(row, keys[row]); }
        string Name(int row) { return string.Join("|", heads) + "\n" + Key(row); }       // the same ID may stand in another table, with other headings

        /// <summary>The rows in which something is missing, but for those that have been asked for.</summary>
        public List<int> Open(List<string> asked)
        {
            return lines.FindAll(delegate(int r) { for (int c = 1; c <= wide; c++) if (Empty(r, c)) return !asked.Contains(Name(r)); return false; });
        }

        /// <summary>The rows for the next question: the first of those that were in none so far, or, when all were, of those that were not found.</summary>
        public List<int> Next(List<string> asked)
        {
            List<int> rows = Open(asked);
            if (rows.Count == 0) { asked.Clear(); rows = Open(asked); }
            return rows.Count > Most ? rows.GetRange(0, Most) : rows;
        }

        /// <summary>The question about these rows.</summary>
        /// <param name="files">Those that go with the question; null when the data is in Google Drive.</param>
        /// <param name="file">The name of the one in Google Drive, or "".</param>
        /// <param name="data">Whether something from the user's files stands at the end of it.</param>
        /// <param name="asked">Gets the names of the rows that are in the question.</param>
        public string Ask(List<int> rows, string[] files, string file, bool data, List<string> asked)
        {
            List<string> by = new List<string>();
            StringBuilder t = new StringBuilder("\n\n|"), line = new StringBuilder("\n|");
            for (int c = 1; c <= wide; c++) if (Asked(c)) { t.Append(' ').Append(heads[c].Replace('|', '/')).Append(" |"); line.Append("---|"); }
            t.Append(line);
            foreach (int r in rows)
            {
                string head = "\"" + heads[keys[r]] + "\"";
                if (!by.Contains(head)) by.Add(head);
                asked.Add(Name(r));
                t.Append("\n|");
                for (int c = 1; c <= wide; c++) if (Asked(c)) t.Append(' ').Append(At(r, c) == "" ? "" : Shown(cells[Place(r, c)]).Replace('|', '/')).Append(" |");
            }
            return Begin + (files != null ? "attached " + Question.Named(files) : (data ? "lists at the end, or, if you can open it, from the " : "") + "Excel and Word files in my Google Drive." + (file == "" ? "" : " The data is in the file \"" + file + "\".")) + " Find each row by its " + string.Join(" or ", by.ToArray()) + ": the whole value must be the same. " +
                "Copy every value exactly as it stands in the file. Never guess: where the file does not have the value or the row, leave the cell empty. " +
                "Reply only with the whole table, here in the chat, with the same headings and the same rows in the same order, without sources or links." + t;
        }

        // ---------- the answer ----------
        /// <summary>The tables in an answer, as text; the first row has the headings.</summary>
        public static List<List<string[]>> Tables(string text, string html)
        {
            List<List<string[]>> all = Tables(html == null ? new List<Block>() : Answer.Html(html));
            if (all.Count == 0) all = Tables(Answer.Markdown(Regex.Replace(text, @"^\s*(?:```|~~~).*$", "", RegexOptions.Multiline)));       // also when it is shown as computer code
            if (all.Count > 0) return all;
            List<string[]> rows = new List<string[]>();                         // copied from a page with the mouse
            foreach (string line in text.Split('\n')) if (line.IndexOf('\t') >= 0) rows.Add(line.Split('\t'));
            if (rows.Count > 1) all.Add(rows);
            return all;
        }

        static List<List<string[]>> Tables(List<Block> blocks)
        {
            List<List<string[]>> all = new List<List<string[]>>();
            foreach (Block b in blocks) if (b.Rows != null && b.Rows.Count > 1) all.Add(b.Rows.ConvertAll<string[]>(delegate(List<List<Run>> row) { return row.ConvertAll<string>(Plain).ToArray(); }));
            return all;
        }

        /// <summary>The text of a cell. A link behind it is a source that the AI has added.</summary>
        public static string Plain(List<Run> cell)
        {
            StringBuilder text = new StringBuilder(), all = new StringBuilder();
            foreach (Run r in cell) if (!r.Hidden) { all.Append(r.Text); if (r.Link == null) text.Append(r.Text); }
            return (text.ToString().Trim() == "" ? all : text).ToString();
        }

        // ---------- a sheet of a file ----------
        static readonly Regex title = new Regex(@"^(?:(?:shri|sri|smt|shrimati|kumari|mr|mrs|ms|dr|श्री|श्रीमती|कुमारी|कु|डॉ)\b[\s.]*)+(?=\S)", I);

        /// <summary>What a key is compared by.</summary>
        string Known(string key) { return Token.Bare(Ids ? key : title.Replace(key, "")); }

        /// <summary>The keys of these rows.</summary>
        public List<string> Keys(List<int> rows) { return rows.ConvertAll<string>(delegate(int r) { return Ids ? Key(r) : title.Replace(Key(r), ""); }); }

        /// <summary>How many rows still have an empty cell when these values are in.</summary>
        public int Left(List<KeyValuePair<Cell, string>> got)
        {
            Dictionary<Cell, bool> full = new Dictionary<Cell, bool>();
            foreach (KeyValuePair<Cell, string> x in got) full[x.Key] = true;
            return lines.FindAll(delegate(int r) { for (int c = 1; c <= wide; c++) if (Empty(r, c) && !full.ContainsKey(cells[Place(r, c)])) return true; return false; }).Count;
        }

        /// <summary>The key of the row in which this cell stands.</summary>
        public string Whose(Cell c) { return Key(form ? c.Column : c.Row); }

        /// <summary>The rows of a sheet that are about ours, in our columns, below our headings. Null when it has none, or nothing that is missing here.</summary>
        public List<string[]> Of(Register there)
        {
            string[] ours = new string[wide + 1];
            for (int c = 1; c <= wide; c++) if (Asked(c)) ours[c] = heads[c];
            int[] at = Heading.Match(ours, there.Heads);
            List<int> open = Open(new List<string>());
            Dictionary<string, int> rows = new Dictionary<string, int>();       // which of our rows a key is of
            foreach (int r in open) rows[keys[r] + " " + Known(Key(r))] = r;
            List<int> by = new List<int>();                                     // the columns with a key
            foreach (int r in open) if (!by.Contains(keys[r])) by.Add(keys[r]);
            foreach (int k in by) if (at[k] < 0 && Ids) at[k] = Like(there, k, rows);
            if (by.TrueForAll(delegate(int k) { return at[k] < 0; }) || Array.FindAll(at, delegate(int i) { return i >= 0; }).Length < 2) return null;

            Dictionary<int, List<string[]>> found = new Dictionary<int, List<string[]>>();
            for (int i = there.First; i < there.Count; i++)
            {
                string[] line = there[i];
                foreach (int k in by)
                {
                    int r;
                    if (at[k] < 0 || at[k] >= line.Length || line[at[k]] == "" || !rows.TryGetValue(k + " " + Known(Figure.Shown(line[at[k]])), out r)) continue;
                    string[] x = new string[wide + 1];
                    bool other = false;                                         // it says something else than ours: with the same name this is another person
                    for (int c = 0; c <= wide; c++)
                    {
                        x[c] = at[c] < 0 || at[c] >= line.Length ? "" : line[at[c]];
                        other |= c != k && x[c] != "" && At(r, c) != "" && !Token.Same(Figure.Shown(x[c]), At(r, c));
                    }
                    if (other && !Ids) continue;
                    x[k] = Key(r);
                    if (!found.ContainsKey(r)) found[r] = new List<string[]>();
                    found[r].Add(x);
                    break;
                }
            }
            if (found.Count == 0) return null;
            List<string[]> all = new List<string[]>();
            for (int c = 0; c <= wide; c++) if (ours[c] == null) ours[c] = "";
            all.Add(ours);
            foreach (List<string[]> f in found.Values) all.AddRange(f);
            return all;
        }

        /// <summary>The column in which our keys stand there, when its heading does not tell. Only long numbers are certain enough.</summary>
        static int Like(Register there, int key, Dictionary<string, int> rows)
        {
            int[] n = new int[there.Heads.Length];
            for (int i = there.First; i < there.Count; i++)
            {
                string[] line = there[i];
                for (int c = 0; c < Math.Min(n.Length, line.Length); c++)
                {
                    string x = Token.Bare(Figure.Shown(line[c]));
                    if (x.Length > 5 && digit.IsMatch(x) && rows.ContainsKey(key + " " + x)) n[c]++;
                }
            }
            int best = 0;
            for (int c = 1; c < n.Length; c++) if (n[c] > n[best]) best = c;
            return n.Length > 0 && n[best] > 0 ? best : -1;
        }

        // ---------- what is new for our cells ----------
        /// <summary>What the answer has for the empty cells in the rows that were asked for.</summary>
        /// <param name="asked">Null for all rows.</param>
        public List<KeyValuePair<Cell, string>> Fill(List<List<string[]>> tables, List<string> asked)
        {
            Missing.Clear(); Doubt.Clear();
            List<string[]> got = new List<string[]>();                          // the rows of the answer, in our columns
            foreach (List<string[]> t in tables)
            {
                List<string[]> rows = t, turned = Turn(t);
                if (Same(turned[0]) > Same(rows[0])) rows = turned;             // one person, with the headings below each other
                int[] from = Match(rows[0]);
                for (int i = 1; i < rows.Count; i++)
                {
                    string[] x = new string[wide + 1];
                    for (int c = 0; c <= wide; c++) x[c] = from[c] < 0 || from[c] >= rows[i].Length || none.IsMatch(Figure.Shown(rows[i][from[c]])) ? "" : rows[i][from[c]].Trim();
                    got.Add(x);
                }
            }

            List<KeyValuePair<Cell, string>> all = new List<KeyValuePair<Cell, string>>();
            bool counted = Counted();
            Dictionary<int, Dictionary<string, List<string[]>>> by = new Dictionary<int, Dictionary<string, List<string[]>>>();       // the rows there for each key, for each column that has one
            foreach (int k in keys.Values) if (!by.ContainsKey(k)) by[k] = By(got, k);
            foreach (int r in Open(new List<string>()))
            {
                string key = Key(r);
                int k = keys[r], n = all.Count;
                if (asked != null && !asked.Exists(delegate(string x) { return x.EndsWith("\n" + key); })) continue;
                List<string[]> found;
                if (!by[k].TryGetValue(key, out found)) found = new List<string[]>();
                if (found.Count == 0 && asked != null && Token.Bare(key) != "" && !lines.Exists(delegate(int o) { return Key(o) != key && Token.Bare(Key(o)) == Token.Bare(key); })) found = got.FindAll(delegate(string[] x) { return Token.Bare(x[k]) == Token.Bare(key); });       // Excel leaves the zeros in front out
                bool two = false;
                for (int c = 1; c <= wide; c++)
                {
                    if (!Empty(r, c)) continue;
                    string value = "";
                    foreach (string[] x in found) if (x[c] != "" && (value == "" || !Token.Same(Figure.Shown(x[c]), Figure.Shown(value)))) { two |= value != ""; value = value == "" ? x[c] : "\n"; }
                    if (value != "" && value != "\n") all.Add(new KeyValuePair<Cell, string>(cells[Place(r, c)], value.Replace('\n', '\v')));
                }
                if (two) Doubt.Add(key); else if (all.Count == n) Missing.Add(key);
                if (counted && all.Count > n && cells.ContainsKey(Place(r, count)) && At(r, count) == "") all.Add(new KeyValuePair<Cell, string>(cells[Place(r, count)], (r - first + 1).ToString()));
            }
            return all;
        }

        static Dictionary<string, List<string[]>> By(List<string[]> rows, int column)
        {
            Dictionary<string, List<string[]>> all = new Dictionary<string, List<string[]>>(StringComparer.OrdinalIgnoreCase);
            foreach (string[] r in rows)
            {
                string x = Figure.Shown(r[column]);
                if (!all.ContainsKey(x)) all[x] = new List<string[]>();
                all[x].Add(r);
            }
            return all;
        }

        /// <summary>Whether there is a column of serial numbers in which those that are written go 1, 2, 3.</summary>
        bool Counted()
        {
            for (int r = first; r <= high && count > 0; r++) if (At(r, count) != "" && At(r, count).TrimEnd('.') != (r - first + 1).ToString()) return false;
            return count > 0;
        }

        /// <summary>For each of our columns the place of the one with the same heading there, or -1.</summary>
        int[] Match(string[] there)
        {
            int[] from = new int[wide + 1];
            int n = 0, at = 0;
            for (int c = 0; c <= wide; c++) from[c] = -1;
            for (int c = 1; c <= wide; c++)
            {
                if (!Asked(c)) continue;
                n++;
                for (int i = 0; i < there.Length && from[c] < 0; i++) if (Token.Bare(there[i]) == Token.Bare(heads[c]) && Array.IndexOf(from, i) < 0) from[c] = i;
            }
            for (int c = 1; c <= wide && n == there.Length; c++)                // as many as were asked for: one in other words is known by its place
            {
                if (!Asked(c)) continue;
                if (from[c] < 0 && Array.IndexOf(from, at) < 0) from[c] = at;
                at++;
            }
            return from;
        }

        /// <summary>How many of our headings are there.</summary>
        int Same(string[] there)
        {
            int n = 0;
            for (int c = 1; c <= wide; c++) if (Asked(c) && Array.Exists(there, delegate(string x) { return Token.Bare(x) == Token.Bare(heads[c]); })) n++;
            return n;
        }

        public static List<string[]> Turn(List<string[]> rows)
        {
            List<string[]> all = new List<string[]>();
            int wide = 0;
            foreach (string[] r in rows) wide = Math.Max(wide, r.Length);
            for (int c = 0; c < wide; c++) all.Add(rows.ConvertAll<string>(delegate(string[] r) { return c < r.Length ? r[c] : ""; }).ToArray());
            return all;
        }
    }
}
