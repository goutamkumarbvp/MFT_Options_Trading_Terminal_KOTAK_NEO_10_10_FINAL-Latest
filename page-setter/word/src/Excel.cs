// Excel: a table in a sheet that gets its data through the AI, as one in Word does, and a question in a cell, with the answer beside or below it.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    /// <summary>One cell, and what is around it.</summary>
    sealed partial class Excel
    {
        static readonly Regex number = new Regex(@"^-?(?:0|[1-9][0-9]{0,10}|[1-9][0-9]{0,2}(?:,[0-9]{2,3})+)(?:\.[0-9]+)?$");       // a longer one, or one with zeros in front, is an ID: Excel would change it
        static readonly Regex words = new Regex(@"^(?!(?:true|false)$)[\p{L}\p{M}][\p{L}\p{M} .,()&/-]*$", RegexOptions.IgnoreCase);

        readonly W sheet, cell;
        W area;                                                                 // the table around it
        int high, wide;

        /// <summary>The file and the sheet, and with Place also the cell, each in its own line.</summary>
        public readonly string Sheet, Place;

        /// <summary>What the user has written in the cell.</summary>
        public readonly string Text;

        /// <summary>Why nothing can be written here, or null.</summary>
        public readonly string Shut;

        /// <summary>The cells that are chosen, and what they show, when that is more than one: a line for each row, also for an empty one.</summary>
        public string Area, Chose = "";

        /// <summary>What the cell shows.</summary>
        public string Shows { get { return (Text.StartsWith("=") ? cell.Str("Text") : Text).Trim(); } }

        /// <summary>The table, after Table.</summary>
        public Grid Grid;

        Excel(W cell)
        {
            this.cell = cell;
            sheet = cell.Obj("Worksheet");
            Sheet = sheet.Obj("Parent").Str("FullName") + "\n" + sheet.Str("Name");
            Place = Sheet + "\n" + cell.Str("Address");
            Text = cell.Str("Formula");
            if (sheet.Yes("ProtectContents")) Shut = "Yeh sheet protected hai. Excel me Review > Unprotect Sheet dabayein, phir dobara koshish karein.";
        }

        /// <summary>The window that was used last. Null when no sheet is open there.</summary>
        static W Front() { IntPtr h = Native.ExcelWindow(); return h == IntPtr.Zero ? null : Native.Excel(h); }

        /// <summary>The cell the user is in there.</summary>
        static W Chosen() { W window = Front(); return window == null ? null : window.Obj("ActiveCell"); }

        public static Excel Here() { W at = Chosen(); return at == null ? null : new Excel(at); }

        /// <summary>The same with all cells that are chosen, not only the one with the cursor.</summary>
        public static Excel Marked()
        {
            Excel x = Here();
            if (x == null) return null;
            W all = Front().Obj("RangeSelection");
            int high = Math.Min(200, all.Obj("Rows").Int("Count")), wide = Math.Min(30, all.Obj("Columns").Int("Count"));       // the user may have chosen whole columns
            all = all.Obj("Item", 1, 1).Obj("Resize", high, wide);
            x.Area = all.Str("Address");
            if (high * wide == 1 || x.cell.Obj("MergeArea").Str("Address") == x.Area) return x;
            object[] has = all.All("Formula"), values = all.All("Value2");
            StringBuilder b = new StringBuilder();
            for (int r = 1; r <= high; r++)
            {
                string line = "";
                for (int c = 1; c <= wide; c++)
                {
                    string text = Held(has[(c - 1) * high + r - 1], values, (c - 1) * high + r - 1);
                    line += (c > 1 ? "\t" : "") + (text == "" ? "" : Shown(all.Obj("Item", r, c), text));
                }
                b.Append(line.TrimEnd()).Append('\n');
            }
            x.Chose = b.ToString().TrimEnd();
            return x;
        }

        /// <summary>The cell of an open question, or null when its file is closed.</summary>
        public static Excel At(string place)
        {
            string[] p = place.Split('\n');
            foreach (IntPtr h in Native.ExcelWindows())
            {
                W window;
                try { window = Native.Excel(h); } catch (WordShut) { continue; }
                if (window == null) continue;
                foreach (W book in window.Obj("Application").Obj("Workbooks").Each())
                    if (book.Str("FullName") == p[0])
                        foreach (W s in book.Obj("Worksheets").Each()) if (s.Str("Name") == p[1]) return new Excel(s.Obj("Range", p[2]));
            }
            return null;
        }

        // ---------- a table ----------
        /// <summary>Reads the table around the cell. For an empty one with nothing beside it that is the one to the left, or above.</summary>
        public Excel Table()
        {
            Excel x = this;
            x.Read();
            foreach (int way in new int[] { -4159, -4162 })
                if (x.high * x.wide == 1 && x.Text == "") { x = new Excel(cell.Obj("End", way)); x.Read(); }
            return x;
        }

        void Read()
        {
            Around();
            object[] texts = area.All("Formula"), values = null;
            List<Cell> cells = new List<Cell>();
            for (int i = 0; i < texts.Length; i++)
            {
                int row = i % high + 1, column = i / high + 1;
                if (values == null && Plain(texts[i]).StartsWith("=")) values = area.All("Value2");
                string text = Held(texts[i], values, i);
                if (text != "" || row > 5 || !Inside(area.Obj("Item", row, column))) cells.Add(new Cell(row, column, text, null));
            }
            Grid = new Grid(cells); Grid.Shown = delegate(Cell c) { return Shown(area.Obj("Item", c.Row, c.Column), c.Text); };
        }

        /// <summary>Finds all cells of the table. Among empty cells Excel sees only the part around the chosen one, so it is asked from the full ones beside and above it too: from the ID, or a heading, it sees all.</summary>
        void Around()
        {
            int row = cell.Int("Row"), column = cell.Int("Column");
            foreach (int way in new int[] { -4159, -4161, -4162 })              // to the left, to the right, up
            {
                W c = cell, next;
                for (int i = 0; i < 30 && c != null; i++, c = next)
                {
                    W all = c.Obj("CurrentRegion");
                    int r = all.Int("Row"), x = all.Int("Column"), rows = all.Obj("Rows").Int("Count"), columns = all.Obj("Columns").Int("Count");
                    if (row >= r && row < r + rows && column >= x && column < x + columns && rows * columns > high * wide) { area = all; high = rows; wide = columns; }
                    next = c.Obj("End", way);
                    if (next.Int("Column") == c.Int("Column") && next.Int("Row") == c.Int("Row")) next = null;       // the edge of the sheet
                }
            }
            high = Math.Min(30000, high); wide = Math.Min(99, wide);
            area = area.Obj("Resize", high, wide);
        }

        /// <summary>Whether this cell belongs to a merged one that begins elsewhere, as in a heading over two columns.</summary>
        static bool Inside(W cell)
        {
            if (!cell.Yes("MergeCells")) return false;
            W first = cell.Obj("MergeArea").Obj("Item", 1, 1);
            return first.Int("Row") != cell.Int("Row") || first.Int("Column") != cell.Int("Column");
        }

        static string Plain(object value)
        {
            if (value is double) return ((double)value).ToString("0.###############", CultureInfo.InvariantCulture);
            return value is bool ? (bool)value ? "TRUE" : "FALSE" : value as string ?? "";
        }

        /// <summary>What a cell holds, for a formula what came out of it: "=" when that is nothing to see, or an error, as the cell is not empty.</summary>
        static string Held(object formula, object[] values, int i)
        {
            string s = Plain(formula);
            if (!s.StartsWith("=")) return s;
            s = Plain(values[i]);
            return s.Trim() == "" ? "=" : s;
        }

        /// <summary>A cell as the user sees it, a date above all; but a number with all its digits.</summary>
        static string Shown(W cell, string held)
        {
            string s = Regex.Replace(cell.Str("Text"), @"\s+", " ").Trim();
            return held != "=" && (s == "" || s[0] == '#' || s.Contains("E+") || s.Replace(",", "") == held) ? held : s;
        }

        /// <summary>Writes the data into the table.</summary>
        /// <param name="show">Not when the user may be writing somewhere else by now.</param>
        public void Write(List<KeyValuePair<Cell, string>> all, bool show)
        {
            W app = sheet.Obj("Application"), done = null;
            bool old = sheet.Obj("Parent").Yes("Date1904");                     // a file from a Mac counts the days in another way: a date goes in as it is shown
            List<int> columns = new List<int>();
            foreach (KeyValuePair<Cell, string> x in all)
            {
                W at = area.Obj("Item", x.Key.Row, x.Key.Column);
                Put(at, old ? Figure.Shown(x.Value) : x.Value);
                done = done == null ? at : app.Obj("Union", done, at);
                if (!columns.Contains(x.Key.Column)) columns.Add(x.Key.Column);
            }
            foreach (int c in columns) Fit(area.Obj("Columns").Obj("Item", c), 50);
            if (show) Show(done);
        }

        // ---------- a question ----------
        /// <summary>The cell with a question that the user has just finished: above the one they are in now, left of it, that one itself, right of it or below it. Null when there is none, or only one that was asked before.</summary>
        public static Excel Finished(Standard s, List<string> asked)
        {
            W at = Chosen();
            if (at == null) return null;
            int row = at.Int("Row"), column = at.Int("Column");
            int[] down = { 0, 1, 1, 1, 2 }, right = { 1, 0, 1, 2, 1 };
            for (int i = 0; i < 5; i++)
            {
                if (row + down[i] < 2 || column + right[i] < 2) continue;       // beyond the edge of the sheet
                W c = at.Obj("Item", down[i], right[i]);
                if (Inside(c)) c = c.Obj("MergeArea").Obj("Item", 1, 1);
                if (Question.InCell(c.Str("Formula"), s) == null) continue;
                Excel x = new Excel(c);
                if (!asked.Contains(x.Key)) return x;
            }
            return null;
        }

        /// <summary>By this a question is known again.</summary>
        public string Key { get { return Place + "\n" + Text; } }

        /// <summary>Puts the answer beside the question when it is one line, else below it, and never over anything. Returns why that has to wait, or null.</summary>
        /// <param name="same">For work on the text in cells: what comes beside each row of them. Null for any other answer.</param>
        public string Answer(Question open, List<Block> blocks, List<string[]> same, Standard s)
        {
            List<string[]> rows = same ?? new List<string[]>();
            List<int> heads = new List<int>();
            int across = 1;
            bool table = false;
            foreach (string[] r in rows) across = Math.Max(across, r.Length);
            if (same == null) foreach (Block b in blocks)
            {
                if (rows.Count > 0 && (table || b.Rows != null)) rows.Add(new string[] { "" });        // before and after a table
                table = b.Rows != null;
                if (table || b.Kind[0] == 'h' || b.Kind == "title") heads.Add(rows.Count);
                if (table) foreach (List<List<Run>> r in b.Rows) { rows.Add(r.ConvertAll<string>(Grid.Plain).ToArray()); across = Math.Max(across, r.Count); }
                else
                {
                    string mark = b.Kind != "li" ? "" : new string(' ', 4 * b.Level) + (b.Number > 0 ? b.Count : "• ");
                    foreach (string line in Grid.Plain(b.Runs).Split('\n', '\v')) if (line.Trim() != "") { rows.Add(new string[] { mark + (b.Kind == "code" ? line.TrimEnd() : line.Trim()) }); mark = ""; }
                }
            }
            if (rows.Count == 0) return null;

            W own = open.Area == null ? Find(open.Typed).Obj("MergeArea") : sheet.Obj("Range", open.Area), q = own.Obj("Item", 1, 1), to = open.Spot == null ? null : sheet.Obj("Range", open.Spot);       // that is known when it was begun, and Excel was busy then
            bool into = open.Area != null && Array.TrueForAll<object>(own.All("Formula"), delegate(object x) { return Plain(x) == ""; });       // the chosen cell is empty: it is for the answer
            List<int[]> places = new List<int[]>();                             // row and column, counted from the question
            if (into) places.Add(new int[] { 1, 1 });
            for (int i = 1; i <= (same == null ? 1 : 20); i++) places.Add(new int[] { 1, own.Obj("Columns").Int("Count") + i });       // for work also farther to the right: beside a name there may be its amount
            places.Insert(places.Count - (same == null && (rows.Count > 1 || across > 1) ? 1 : 0), new int[] { own.Obj("Rows").Int("Count") + 1, 1 });
            for (int i = 0; i < places.Count && to == null; i++)
            {
                to = q.Obj("Item", places[i][0], places[i][1]).Obj("Resize", rows.Count, across);
                if (to.Str("MergeCells") != "False" || !Array.TrueForAll<object>(to.All("Formula"), delegate(object x) { return Plain(x) == ""; })) to = null;
            }
            if (to == null) return "" + (open.Area == null ? "Sawal" : "Chune hue khane") + " ke neeche aur daayein jagah khali nahi hai. Uske neeche " + rows.Count + " khali row banayein, jawab apne aap aa jayega.";
            open.Spot = to.Str("Address");

            for (int r = 0; r < rows.Count; r++) for (int c = 0; c < rows[r].Length; c++) if (rows[r][c].Trim() != "") Put(to.Obj("Item", r + 1, c + 1), rows[r][c]);
            foreach (int r in heads) to.Obj("Rows").Obj("Item", r + 1).Obj("Font").Set("Bold", true);
            Question asked = q.Str("Formula") == open.Typed ? Question.InCell(open.Typed, s) : null;
            if (asked != null) Put(q, asked.Text);                              // without "gpt:", so that it is not asked again
            if (to.Int("Row") == q.Int("Row")) Fit(q.Obj("Columns"), 40);       // else its text goes on over the empty cells beside it
            bool tall = false;
            for (int c = 0; c < across; c++)
            {
                W column = to.Obj("Columns").Obj("Item", c + 1);
                Fit(column, 60);
                double width = column.Num("ColumnWidth");
                for (int r = 0; r < rows.Count; r++) if (c < rows[r].Length && rows[r][c].Length > width) { to.Obj("Item", r + 1, c + 1).Set("WrapText", true); tall = true; }
            }
            if (tall) { to.Set("VerticalAlignment", -4160); to.Obj("Rows").Do("AutoFit"); }
            if (!open.To.Direct) Show(to);
            return null;
        }

        /// <summary>The cell with the question. The user may have put rows in above it since then.</summary>
        W Find(string typed)
        {
            int row = cell.Int("Row"), top = Math.Max(1, row - 99), best = 0;
            object[] near = cell.Obj("Item", top - row + 1, 1).Obj("Resize", 199, 1).All("Formula");
            for (int i = 0; i < near.Length; i++) if (Plain(near[i]) == typed && (best == 0 || Math.Abs(top + i - row) < Math.Abs(best - row))) best = top + i;
            return best == 0 ? cell : cell.Obj("Item", best - row + 1, 1);
        }

        // ---------- writing ----------
        /// <summary>Writes one value: a plain number as a number, one from another sheet as it is there, anything else exactly as it is.</summary>
        static void Put(W at, string value)
        {
            string format = at.Str("NumberFormat");
            string[] exact = Figure.Open(value);
            if (exact != null && format != "@")
            {
                at.Set("Value2", double.Parse(exact[0], CultureInfo.InvariantCulture));
                if (format == "General") at.Try("NumberFormat", exact[1]);
                return;
            }
            value = Figure.Shown(value);
            bool text = format == "@" || words.IsMatch(value);                  // a cell for text keeps all as it comes, also the mark
            if (text || !number.IsMatch(value)) { at.Set("Value2", (text ? "" : "'") + value.Replace('\v', '\n')); return; }       // with the mark it stays as it is; else Excel would take 01-04-2015 for the 4th of January, and what begins with = for a formula
            at.Set("Value2", double.Parse(value.Replace(",", ""), CultureInfo.InvariantCulture));
            if (value.IndexOf(',') > 0 && format == "General") at.Set("NumberFormat", value.IndexOf('.') > 0 ? "#,##0.00" : "#,##0");
        }

        /// <summary>Makes a column wide enough for these cells of it, up to this many letters, but never narrower than it was.</summary>
        static void Fit(W column, int most)
        {
            double old = column.Num("ColumnWidth");
            if (old == 0) return;                                               // hidden
            column.Do("AutoFit");
            column.Want("ColumnWidth", Math.Max(old, Math.Min(most, column.Num("ColumnWidth"))));
        }

        /// <summary>Brings these cells before the user, selected: Ctrl+Z does not take back what a program wrote in Excel, but Delete empties them.</summary>
        void Show(W cells)
        {
            sheet.Obj("Parent").Do("Activate"); sheet.Do("Activate");
            if (cells != null) cells.Do("Select");
            Native.Front(new IntPtr(sheet.Obj("Application").Int("Hwnd")));
        }
    }
}
