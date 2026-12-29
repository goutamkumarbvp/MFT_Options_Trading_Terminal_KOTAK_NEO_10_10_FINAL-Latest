// Sees what the letters on the pages of a PDF make: lines, paragraphs, and tables with their rows and columns. The file itself only
// says which letter stands where, and which lines are drawn.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    sealed class Layout : ISheet
    {
        /// <summary>A word as one reads it: from X to To on the line Y, whichever way it is turned.</summary>
        sealed class Word
        {
            public string Text;
            public double X, To, Y, Size, Last;                                 // Last: where its last letter begins
            public double MidX, MidY;                                           // its middle on the page
            public bool New, Taken, More, Head, Tail;                           // there is a blank before it; it stands in a table; it is the rest of the one before; the first and the last of its run
            public int Turn, Run, No, Line;                                     // Run: words that were drawn in one go
            public double Mid { get { return Y + 0.3 * Size; } }
        }

        /// <summary>A line that is drawn: at this height from left to right, or at this place from bottom to top.</summary>
        sealed class Edge
        {
            public double At, From, To;
            public Edge(double at, double from, double to) { At = at; From = Math.Min(from, to); To = Math.Max(from, to); }
        }

        /// <summary>A table, or a part of one that began on the page before.</summary>
        sealed class Table { public List<string[]> Rows; public List<double> X; public double Top; public int Page; public bool Open; }        // Open: no lines are drawn between its columns

        const double tight = 0.85;                                              // lines nearer than this, in heights of a letter, do not stand below each other: a cell with one line stands in the middle beside one with two
        static readonly Regex dashes = new Regex("^[-_=─━═+*┌┬┐├┼┤└┴┘╔╦╗╠╬╣╚╩╝]{5,}$"), id = new Regex(@"^[\p{L}/.(\-]{0,8}\d[\p{L}\d/.,:)\-]*$"), item = new Regex(@"^(?:\(?(?:\d{1,3}|\p{L}|[ivxIVX]{1,4})[.)]|[•▪●○*\-–]|\(\p{L}+\))$");

        // what a scanner app writes at the edge of each page: the page itself is a picture
        static readonly Regex app = new Regex(@"^[ \t]*(?:scanned\s+(?:by|with|using)\s+)?(?:cam ?scanner|tap ?scanner|oken ?scanner|kaagaz(?: ?scanner)?|adobe scan|clear ?scan(?:ner)?|genius ?scan|fast ?scan(?:ner)?|(?:microsoft|office) lens)[ \t]*$", RegexOptions.IgnoreCase | RegexOptions.Multiline);

        readonly StringBuilder text = new StringBuilder();
        readonly List<Table> tables = new List<Table>();
        readonly List<Word> words = new List<Word>();
        List<Edge> across = new List<Edge>(), down = new List<Edge>();
        Word last;
        string said;
        bool blank, moved;
        double space; int spaces, run, page;
        public int Lost, Known;                                                 // letters of which nobody knows what they are, and the others

        /// <summary>The text of a PDF, and its tables. Nothing when it is only a picture, or when its letters are only drawn and nobody knows what they are.</summary>
        public static List<Page> Read(byte[] file, string name)
        {
            Pdf pdf = new Pdf(file);
            Layout l = new Layout();
            string wrong = "";
            foreach (Dictionary<string, object> p in pdf.Pages())
            {
                try { pdf.Draw(p, l); }
                catch (Exception e) { if (e is OutOfMemoryException) throw; if (wrong == "") Disk.Log(name + ": " + (wrong = e.GetType().Name + ", " + e.Message)); }
                l.Next();
                if (l.Known > Office.Most) break;
            }
            if (l.Lost > l.Known) return new List<Page>();
            List<Page> all = l.tables.ConvertAll<Page>(delegate(Table t) { Full(t.Rows); return new Page("", t.Rows); });
            all.RemoveAll(delegate(Page p) { return p.Size == 0; });
            Office.Add(all, 0, app.Replace(l.text.ToString(), ""));
            return all;
        }

        // ---------- what is drawn ----------
        public void Letter(string say, double x, double y, double toX, double toY, double a, double b, double size)
        {
            int turn = Math.Abs(a) >= Math.Abs(b) ? a >= 0 ? 0 : 2 : b > 0 ? 1 : 3;
            double from = turn == 0 ? x : turn == 1 ? y : turn == 2 ? -x : -y, to = turn == 0 ? toX : turn == 1 ? toY : turn == 2 ? -toX : -toY, on = turn == 0 ? y : turn == 1 ? -x : turn == 2 ? -y : x;
            size = Math.Max(size, to - from);
            if (size < 0.1 || !(Math.Abs(x) + Math.Abs(toX) + Math.Abs(y) + Math.Abs(toY) < 100000)) return;       // far away from every page
            bool on1 = last != null && last.Turn == turn && Math.Abs(on - last.Y) < 0.1 * size && from - last.To > -0.5 * size;
            if (say == "" || say[0] == '\uFFFD') { Lost++; if (on1 && from - last.To < 0.17 * size) last.To = Math.Max(last.To, to); return; }
            if (say.Trim() == "") { blank = true; space += (to - from) / size; spaces++; return; }
            if (say.Length == 1 && "|¦│║┃".IndexOf(say) >= 0) { Add("|", from, to, on, size, turn); last = null; blank = true; return; }
            Known += say.Length;
            say = say[0] >= '\uE000' && say[0] < '\uF900' ? Sign(say[0] & 255) : say == "\u00AD" ? "-" : say.Replace('\u00A0', ' ');
            if (last != null && last.Turn == turn && say == said && Math.Abs(from - last.Last) < 0.1 * size && Math.Abs(on - last.Y) < 0.1 * size) return;       // drawn twice, to look bold
            said = say;
            if (on1 && !blank && !moved && from - last.To < 0.17 * size) { last.Text += say; last.To = Math.Max(last.To, to); last.Last = from; last.Size = Math.Max(last.Size, size); return; }
            if (!on1 || moved || from - last.To > 0.6 * size) run++;
            Add(say, from, to, on, size, turn);
            blank = moved = false;
        }

        void Add(string say, double from, double to, double on, double size, int turn)
        {
            Word w = new Word();
            w.Text = say; w.X = w.Last = from; w.To = to; w.Y = on; w.Size = size; w.New = blank; w.Turn = turn; w.Run = run; w.No = words.Count;
            words.Add(last = w);
        }

        public void Moved() { moved = true; }

        /// <summary>A letter of Wingdings and the like: the tick, the boxes, and dots for all others.</summary>
        static string Sign(int c) { return c == 0xFC ? "✓" : c == 0xFE ? "☑" : c == 0xA8 || c == 0x6F ? "☐" : "•"; }

        public void Rule(double x, double y, double toX, double toY)
        {
            double wide = Math.Abs(toX - x), high = Math.Abs(toY - y);
            if (high <= 1 && wide > high) across.Add(new Edge((y + toY) / 2, x, toX)); else if (wide <= 1) down.Add(new Edge((x + toX) / 2, y, toY));
        }

        // ---------- a page ----------
        /// <summary>The page is drawn: sees what is on it.</summary>
        void Next()
        {
            page++;
            int[] ways = new int[4];
            foreach (Word w in words) ways[w.Turn] += w.Text.Length;
            int main = Array.IndexOf(ways, Math.Max(Math.Max(ways[0], ways[1]), Math.Max(ways[2], ways[3])));
            if (main > 0) Turn(main);                                           // it lies on its side
            Typed();
            List<List<Word>> lines = Lines();
            List<Table> here = new List<Table>();
            if (across.Count + down.Count < 40000) Ruled(lines, here);
            List<List<Word>> rest = new List<List<Word>>(), other = new List<List<Word>>();
            foreach (List<Word> line in lines) { line.RemoveAll(delegate(Word w) { return w.Taken; }); if (line.Count > 0) (line[0].Turn == 0 ? rest : other).Add(line); }
            Side(rest, here);
            foreach (List<Word> line in other) text.Append(Say(line)).Append('\n');
            here.Sort(delegate(Table p, Table q) { return q.Top.CompareTo(p.Top); });
            foreach (Table t in here) { t.Page = page; if (t != here[0] || !GoesOn(t)) tables.Add(t); }
            words.Clear(); across.Clear(); down.Clear(); last = null; blank = moved = false; space = 0; spaces = 0;
        }

        void Turn(int way)
        {
            foreach (Word w in words) w.Turn = w.Turn - way + 4 & 3;
            List<Edge> a = across.ConvertAll<Edge>(delegate(Edge e) { return way == 1 ? new Edge(e.At, -e.To, -e.From) : way == 2 ? new Edge(-e.At, -e.To, -e.From) : new Edge(-e.At, e.From, e.To); }),
                d = down.ConvertAll<Edge>(delegate(Edge e) { return way == 1 ? new Edge(-e.At, e.From, e.To) : way == 2 ? new Edge(-e.At, -e.To, -e.From) : new Edge(e.At, -e.To, -e.From); });
            across = way == 2 ? a : d; down = way == 2 ? d : a;
        }

        /// <summary>Old programs draw the lines of a table with | and ----.</summary>
        void Typed()
        {
            List<Word> bars = words.FindAll(delegate(Word w) { return w.Text == "|"; }), some = words.FindAll(delegate(Word w) { return w.Text.Length > 4 && dashes.IsMatch(w.Text); });
            if (bars.Count + some.Count == 0) return;
            bars.RemoveAll(delegate(Word w) { return w.Turn != 0 || bars.FindAll(delegate(Word v) { return Math.Abs(v.X - w.X) < 1; }).Count < 3; });
            foreach (Word w in bars) down.Add(new Edge((w.X + w.To) / 2, w.Y - 0.8 * w.Size, w.Y + 1.4 * w.Size));
            if (bars.Count > 0) foreach (Word w in some) if (w.Turn == 0) across.Add(new Edge(w.Mid, w.X, w.To));
            words.RemoveAll(delegate(Word w) { return w.Text == "|" || w.Text.Length > 4 && dashes.IsMatch(w.Text); });
        }

        /// <summary>Whether two pieces are one word: they were not drawn in one go, but touch each other, and no line is between them.</summary>
        bool One(Word a, Word b)
        {
            double gap = b.X - a.To;
            if (b.New || !b.Head || !a.Tail || gap > 0.17 * b.Size || gap < -0.3 * b.Size) return false;
            if (a.Text.Length > 1 && b.Text.Length > 1 && char.IsUpper(b.Text[0]) && !char.IsUpper(a.Text[a.Text.Length - 1])) return false;
            return !down.Exists(delegate(Edge e) { return e.At > a.X && e.At < b.X + 0.2 * b.Size && e.From < b.Mid && e.To > b.Mid; });
        }

        /// <summary>The words that stand on one line, from left to right; the lines from top to bottom.</summary>
        List<List<Word>> Lines()
        {
            List<List<Word>> all = new List<List<Word>>();
            for (int i = 0; i < words.Count; i++) { words[i].Head = i == 0 || words[i - 1].Run != words[i].Run; words[i].Tail = i + 1 == words.Count || words[i + 1].Run != words[i].Run; }
            words.Sort(delegate(Word p, Word q) { return p.Turn != q.Turn ? p.Turn - q.Turn : p.Mid != q.Mid ? q.Mid.CompareTo(p.Mid) : p.No - q.No; });
            for (int i = 0, end; i < words.Count; i = end)
            {
                for (end = i + 1; end < words.Count && words[end].Turn == words[i].Turn && words[i].Mid - words[end].Mid < 0.225 * (words[i].Size + words[end].Size); ) end++;
                List<Word> some = words.GetRange(i, end - i), line = new List<Word>();
                some.Sort(delegate(Word p, Word q) { return p.X != q.X ? p.X.CompareTo(q.X) : p.No - q.No; });
                foreach (Word w in some)
                {
                    Word p = line.Count > 0 ? line[line.Count - 1] : null;
                    if (p != null && w.Text == p.Text && w.X - p.X < 0.15 * w.Size) continue;       // drawn twice
                    if (p != null && One(p, w)) { p.Text += w.Text; p.To = Math.Max(p.To, w.To); p.Tail = w.Tail; }
                    else line.Add(w);
                }
                foreach (Word w in line)
                {
                    double x = (w.X + w.To) / 2, y = w.Mid;
                    w.MidX = w.Turn == 0 ? x : w.Turn == 1 ? -y : w.Turn == 2 ? -x : y; w.MidY = w.Turn == 0 ? y : w.Turn == 1 ? x : w.Turn == 2 ? -y : -x;
                    w.Line = all.Count;
                }
                all.Add(line);
            }
            return all;
        }

        /// <summary>The words that were drawn in one go.</summary>
        static List<Word> Drawn(List<Word> all, int run) { return all.FindAll(delegate(Word w) { return w.Run == run; }); }

        /// <summary>Words one after the other. One that was cut at the end of a line is joined again.</summary>
        static string Say(List<Word> all)
        {
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < all.Count; i++)
            {
                if (all[i].More) { }
                else if (i > 0 && all[i].Line == all[i - 1].Line) b.Append(all[i].X - all[i - 1].To > 1.2 * all[i].Size ? "   " : " ");
                else if (b.Length > 1 && b[b.Length - 1] == '-' && b[b.Length - 2] != ' ') { if (char.IsLetter(b[b.Length - 2]) && char.IsLower(all[i].Text[0])) b.Length--; }
                else if (i > 0) b.Append(' ');
                b.Append(all[i].Text);
            }
            return b.ToString();
        }

        /// <summary>Whether a word was cut in two because its column is too narrow.</summary>
        static bool Cut(string a, string b)
        {
            a = a.Substring(a.LastIndexOf(' ') + 1); int end = b.IndexOf(' '); if (end > 0) b = b.Substring(0, end);
            if (a == "" || !char.IsLetter(a[a.Length - 1]) || !char.IsLower(b[0])) return false;
            a = a.TrimStart('(').ToLowerInvariant();
            return !Spelling.English.Lists(a) && Spelling.English.Lists(a + b.TrimEnd(',', '.', ')'));
        }

        /// <summary>A number that is too long for its column goes on in the next line, and so does a word. One sees it by this, that it goes up to the end.</summary>
        static void Tie(List<Word> cell, double wide)
        {
            for (int i = 1; i < cell.Count; i++)
            {
                Word a = cell[i - 1], b = cell[i];
                b.More = a.Line != b.Line && Cut(a.Text, b.Text) || a.Line != b.Line && (i == 1 || cell[i - 2].Line != a.Line) && a.To - a.X > wide - 0.65 * a.Size && (Number(a.Text) || a.Text.IndexOf('/') > 0 && Number(b.Text)) && (Number(b.Text) || b.Text[0] < 'A') && a.Text.Length != b.Text.Length;
            }
        }

        // ---------- tables with lines between the cells ----------
        /// <summary>The lines as one sees them: most are drawn piece by piece.</summary>
        static List<Edge> Joined(List<Edge> all)
        {
            List<Edge> found = new List<Edge>();
            all.Sort(delegate(Edge p, Edge q) { return p.At.CompareTo(q.At); });
            for (int i = 0, end; i < all.Count; i = end)
            {
                for (end = i + 1; end < all.Count && all[end].At - all[i].At < 1.5; ) end++;
                List<Edge> some = all.GetRange(i, end - i);
                some.Sort(delegate(Edge p, Edge q) { return p.From.CompareTo(q.From); });
                Edge now = null;
                foreach (Edge e in some)
                    if (now != null && e.From - now.To < 3) now.To = Math.Max(now.To, e.To); else found.Add(now = new Edge(e.At, e.From, e.To));
            }
            found.RemoveAll(delegate(Edge e) { return e.To - e.From < 6; });
            return found;
        }

        static int Root(int[] own, int i) { while (own[i] != i) i = own[i] = own[own[i]]; return i; }
        static void Join(int[] own, int a, int b) { a = Root(own, a); b = Root(own, b); own[Math.Max(a, b)] = Math.Min(a, b); }

        void Ruled(List<List<Word>> lines, List<Table> here)
        {
            List<Edge> v = Joined(down), h = Joined(across);
            if (v.Count == 0 || h.Count < 2 || (long)v.Count * h.Count > 4000000) return;
            int[] own = new int[v.Count + h.Count];
            for (int i = 0; i < own.Length; i++) own[i] = i;
            for (int i = 0; i < v.Count; i++)
                for (int k = 0; k < h.Count; k++)
                    if (h[k].From - 3 <= v[i].At && v[i].At <= h[k].To + 3 && v[i].From - 3 <= h[k].At && h[k].At <= v[i].To + 3) Join(own, i, v.Count + k);
            Dictionary<int, List<Edge>[]> parts = new Dictionary<int, List<Edge>[]>();       // those that touch each other
            for (int i = 0; i < own.Length; i++)
            {
                List<Edge>[] p;
                int r = Root(own, i);
                if (!parts.TryGetValue(r, out p)) parts[r] = p = new List<Edge>[] { new List<Edge>(), new List<Edge>() };
                p[i < v.Count ? 0 : 1].Add(i < v.Count ? v[i] : h[i - v.Count]);
            }
            List<List<Edge>[]> order = new List<List<Edge>[]>(parts.Values);
            order.RemoveAll(delegate(List<Edge>[] p) { return p[0].Count == 0 || p[1].Count < 2; });
            order.Sort(delegate(List<Edge>[] p, List<Edge>[] q) { return High(p).CompareTo(High(q)); });        // one inside another comes first
            foreach (List<Edge>[] p in order) { Table t = Cells(p[0], p[1], lines); if (t != null) here.Add(t); }
        }

        static double High(List<Edge>[] p) { double low = double.MaxValue, high = double.MinValue; foreach (Edge e in p[0]) { low = Math.Min(low, e.From); high = Math.Max(high, e.To); } return high - low; }

        /// <summary>Where lines are, each place once.</summary>
        static List<double> Places(List<Edge> all, double from, double to)
        {
            List<double> at = new List<double>();
            List<Edge> some = new List<Edge>(all);
            some.Sort(delegate(Edge p, Edge q) { return p.At.CompareTo(q.At); });
            foreach (Edge e in some) if (at.Count == 0 || e.At - at[at.Count - 1] > 3) at.Add(e.At);
            if (from < at[0] - 6) at.Insert(0, from);                           // open at the side
            if (to > at[at.Count - 1] + 6) at.Add(to);
            return at;
        }

        /// <summary>Whether a line is drawn there, over most of the way.</summary>
        static bool Drawn(List<Edge> all, double at, double from, double to)
        {
            double sum = 0;
            foreach (Edge e in all) if (Math.Abs(e.At - at) <= 3) sum += Math.Max(0, Math.Min(to, e.To) - Math.Max(from, e.From));
            return sum > 0.6 * (to - from);
        }

        static int Place(List<double> at, double x) { int i = at.BinarySearch(x); return (i < 0 ? ~i : i) - 1; }

        Table Cells(List<Edge> v, List<Edge> h, List<List<Word>> lines)
        {
            double left = double.MaxValue, right = double.MinValue, low = left, high = right;
            foreach (Edge e in h) { left = Math.Min(left, e.From); right = Math.Max(right, e.To); }
            foreach (Edge e in v) { low = Math.Min(low, e.From); high = Math.Max(high, e.To); }
            List<double> x = Places(v, left, right), y = Places(h, low, high);
            int n = x.Count - 1, m = y.Count - 1;
            if (n < 2 || m < 1 || n > 150 || m > 1000) return null;             // a frame, or a drawing
            // a place without a line to the next one is one cell with it
            int[] own = new int[n * m];
            for (int i = 0; i < own.Length; i++) own[i] = i;
            for (int r = 0; r < m; r++)
                for (int c = 0; c < n; c++)
                {
                    double top = y[m - r], bottom = y[m - r - 1];               // row 0 is the one at the top
                    if (c > 0 && !Drawn(v, x[c], bottom, top)) Join(own, r * n + c - 1, r * n + c);
                    if (r > 0 && !Drawn(h, top, x[c], x[c + 1])) Join(own, (r - 1) * n + c, r * n + c);
                }
            // the words in each
            List<Word>[] inside = new List<Word>[n * m];
            Dictionary<int, double> whole = new Dictionary<int, double>();      // text that is too long for its cell, and goes over the line: where it is at home
            List<Word> mine = new List<Word>();
            foreach (List<Word> line in lines) foreach (Word w in line) if (!w.Taken && w.MidX > x[0] && w.MidX < x[n] && w.MidY > y[0] && w.MidY < y[m]) mine.Add(w);
            Dictionary<int, List<Word>> runs = new Dictionary<int, List<Word>>();
            foreach (Word w in mine)
            {
                List<Word> run;
                if (w.Turn != 0) continue;
                if (!runs.TryGetValue(w.Run, out run)) runs[w.Run] = run = new List<Word>();
                Word old = run.Count > 0 && w.X - run[run.Count - 1].To < 0.5 * w.Size ? run[run.Count - 1] : w;
                run.Add(w);
                int r = m - 1 - Place(y, w.MidY);
                if (Root(own, r * n + Column(x, old.X + 0.2 * w.Size)) == Root(own, r * n + Column(x, w.To - 0.2 * w.Size))) continue;
                double start = run[0].X + 0.2 * w.Size;
                whole[w.Run] = start - x[Column(x, start)] < 0.9 * w.Size ? start : 0;       // at the left of its cell, or in the middle
            }
            foreach (int k in new List<int>(whole.Keys)) if (whole[k] == 0) whole[k] = (runs[k][0].X + runs[k][runs[k].Count - 1].To) / 2;
            foreach (Word w in mine)
            {
                double at;
                int r = m - 1 - Place(y, w.MidY), k = Root(own, r * n + Column(x, whole.TryGetValue(w.Run, out at) ? at : w.MidX));
                (inside[k] ?? (inside[k] = new List<Word>())).Add(w);
            }
            // how far each cell goes
            int[] below = new int[n * m], beside = new int[n * m], first = new int[m + 1];
            for (int i = 0; i < own.Length; i++) { int k = Root(own, i); below[k] = Math.Max(below[k], i / n); beside[k] = Math.Max(beside[k], i % n); }
            double[] from1 = new double[n], to1 = new double[n];
            for (int k = 0; k < own.Length; k++)
                if (inside[k] != null && beside[k] == k % n) foreach (Word w in inside[k]) { from1[k % n] = from1[k % n] == 0 ? w.X : Math.Min(from1[k % n], w.X); to1[k % n] = to1[k % n] == 0 ? w.To : Math.Max(to1[k % n], w.To); }
            int spread = 0;
            for (int k = m / 3 * n; k < own.Length; k++) if (Root(own, k) % n != k % n) spread++;
            bool form = spread * 4 > own.Length - m / 3 * n;                    // its cells do not stand in columns: only one after the other
            Rows rows = new Rows();
            for (int r = 0; r < m; r++)
            {
                List<int> cells = new List<int>();
                List<List<Word>> single = new List<List<Word>>();
                for (int k = r * n; k < r * n + n; k++) if (own[k] == k && inside[k] != null) { cells.Add(k); if (below[k] == r) single.Add(inside[k]); }
                List<int> starts = Starts(single);
                if (starts.Count == 0) foreach (int k in cells) if (beside[k] == k % n) Tie(inside[k], to1[k % n] - from1[k % n]);
                first[r + 1] = first[r] + Math.Max(1, starts.Count);
                for (int s = 0, at = 0; s < first[r + 1] - first[r]; s++, at = 0)
                    foreach (int k in cells)
                    {
                        List<Word> some = below[k] > r || starts.Count == 0 ? s == 0 ? inside[k] : new List<Word>() : inside[k].FindAll(delegate(Word w) { return Math.Max(0, starts.FindLastIndex(delegate(int l) { return l <= w.Line; })) == s; });
                        if (some.Count > 0) rows.Put(first[r] + s, form ? at++ : k % n, Say(some));
                    }
            }
            rows.End();
            int places = 0, full = 0;
            for (int k = 0; k < own.Length; k++) if (own[k] == k) { places++; if (inside[k] != null) full++; }
            if (rows.All.Count < 2 || full * 4 < places) return null;             // a drawing
            for (int k = 0; k < own.Length; k++)
                if (own[k] == k && inside[k] != null && !form && (below[k] > k / n || beside[k] > k % n) && Say(inside[k]).Length < 100)
                    if (below[k] > k / n) rows.Merge(first[k / n], k % n, first[below[k] + 1] - 1, beside[k]); else for (int s = first[k / n]; s < first[k / n + 1]; s++) rows.Merge(s, k % n, s, beside[k]);
            foreach (Word w in mine) w.Taken = true;
            Table t = new Table();
            t.Rows = rows.All; t.X = x; t.Top = y[m];
            return t;
        }

        /// <summary>When no line is drawn between the rows: with which lines of text a row begins. One sees it by a column that has a number in each.</summary>
        static List<int> Starts(List<List<Word>> cells)
        {
            List<int> best = new List<int>();
            Dictionary<int, bool> all = new Dictionary<int, bool>();
            bool head = false;
            int least = int.MaxValue;
            foreach (List<Word> cell in cells)
            {
                List<int> here = new List<int>();
                bool names = false, on = true;                                  // names: a heading stands above the numbers
                for (int i = 0; i < cell.Count; i++)
                {
                    all[cell[i].Line] = true;
                    bool alone = (i == 0 || cell[i - 1].Line != cell[i].Line) && (i + 1 == cell.Count || cell[i + 1].Line != cell[i].Line);
                    if (alone && id.IsMatch(cell[i].Text)) here.Add(cell[i].Line); else if (here.Count == 0) names = true; else on = false;
                }
                if (on && here.Count > 0) least = Math.Min(least, here.Count);
                if (on && here.Count > (names ? 2 : 1) && here.Count > best.Count) { best = here; head = names; }
            }
            if (best.Count * 2 < all.Count || least < 0.6 * best.Count) return new List<int>();      // where one column has a single number, the others only go on below
            int with = 0;
            foreach (List<Word> cell in cells) if (best.FindAll(delegate(int l) { return cell.Exists(delegate(Word w) { return w.Line == l; }); }).Count * 2 > best.Count) with++;
            if (with * 2 <= cells.Count) return new List<int>();
            if (head) best.Insert(0, 0);
            return best;
        }

        // ---------- text, and tables without lines ----------
        double Blank { get { return spaces == 0 ? 0.28 : Math.Max(0.2, Math.Min(0.7, space / spaces)); } }

        static bool Wide(List<Word> line) { for (int i = 1; i < line.Count; i++) if (line[i].X - line[i - 1].To > 1.2 * line[i].Size) return true; return false; }
        static double Tall(List<Word> line) { double size = 0; foreach (Word w in line) size = Math.Max(size, w.Size); return size; }

        /// <summary>Whether nothing but a normal distance is between two lines.</summary>
        static bool Near(List<Word> a, List<Word> b, double most, List<Table> here)
        {
            return a[0].Y - b[0].Y < most * Math.Max(Tall(a), Tall(b)) && !here.Exists(delegate(Table t) { return t.Top < a[0].Y && t.Top > b[0].Y; });
        }

        /// <summary>Whether a line has a word at this place, or only a blank.</summary>
        static bool Over(List<Word> line, double x)
        {
            for (int i = 0; i < line.Count; i++) if (line[i].X < x && (line[i].To > x || i + 1 < line.Count && line[i + 1].X > x && line[i + 1].X - line[i].To < 0.9 * line[i].Size)) return true;
            return false;
        }

        /// <summary>Text, and not the column of a table: nearly each line is full.</summary>
        static bool Prose(List<List<Word>> lines)
        {
            double left = double.MaxValue, right = double.MinValue, sum = 0; int count = 0;
            foreach (List<Word> l in lines) { double to = l[l.Count - 1].To; left = Math.Min(left, l[0].X); right = Math.Max(right, to); sum += to - l[0].X; count += l.Count; }
            return lines.Count > 3 && sum > 0.7 * lines.Count * (right - left) && count > 3.5 * lines.Count && lines.FindAll(Wide).Count * 4 < lines.Count;
        }

        /// <summary>Text in columns: first what stands at the left, then what stands at the right.</summary>
        void Side(List<List<Word>> lines, List<Table> here)
        {
            double left = double.MaxValue, right = double.MinValue, size = 0, at = 0;
            foreach (List<Word> l in lines) { left = Math.Min(left, l[0].X); right = Math.Max(right, l[l.Count - 1].To); size += Tall(l) / lines.Count; }
            int least = lines.Count / 4;
            for (double x = left + 0.2 * (right - left); lines.Count > 7 && x < left + 0.8 * (right - left); x += Math.Max(0.4 * size, (right - left) / 200))
            {
                int over = 0;
                for (int i = 0; i < lines.Count && over < least; i++) if (Over(lines[i], x)) over++;
                if (over < least) { least = over; at = x; }
            }
            List<List<Word>> rest = new List<List<Word>>(), some = new List<List<Word>>();
            for (int i = 0; at != 0 && i <= lines.Count; i++)
            {
                if (i < lines.Count && !Over(lines[i], at)) { some.Add(lines[i]); continue; }
                List<List<Word>> one = some.ConvertAll<List<Word>>(delegate(List<Word> l) { return l.FindAll(delegate(Word w) { return w.X < at; }); }), two = some.ConvertAll<List<Word>>(delegate(List<Word> l) { return l.FindAll(delegate(Word w) { return w.X >= at; }); });
                one.RemoveAll(Empty); two.RemoveAll(Empty);
                if (Prose(one) && Prose(two)) { Loose(rest, here); rest.Clear(); Side(one, here); Side(two, here); } else rest.AddRange(some);
                if (i < lines.Count) rest.Add(lines[i]);
                some.Clear();
            }
            Loose(at == 0 ? lines : rest, here);
        }

        static bool Empty(List<Word> line) { return line.Count == 0; }

        /// <summary>Whether another table begins with a line: its columns are others, or it has headings of its own.</summary>
        bool Other(List<List<Word>> lines, int from, int end, int at)
        {
            List<List<Word>> wide = lines.GetRange(from, end - from + 1).FindAll(Wide), next = lines.GetRange(at, Math.Min(4, lines.Count - at)).FindAll(Wide);
            if (wide.Count < 3 || next.Count < 2) return false;
            List<double> x = Cuts(wide, Tall(wide[0]));
            if (next.FindAll(delegate(List<Word> l) { return l.Exists(delegate(Word w) { return Column(x, w.X + 0.2 * w.Size) != Column(x, w.To - 0.2 * w.Size); }); }).Count * 2 >= next.Count) return true;
            return !next[0].Exists(Digit) && next[1].Exists(Digit) && wide[wide.Count - 1].Exists(Digit);
        }

        static bool Digit(Word w) { return Number(w.Text); }

        void Loose(List<List<Word>> lines, List<Table> here)
        {
            List<Table> ruled = new List<Table>(here);
            double right = 0;                                                   // how far the text goes on this page
            foreach (List<Word> line in lines) if (line.Count > 5) right = Math.Max(right, line[line.Count - 1].To);
            if (right == 0) right = 1e9;
            List<Word> paragraph = new List<Word>();
            for (int i = 0; i < lines.Count; i++)
            {
                int end = i;
                double most = 0, gap = 0;                                       // between two lines
                if (Wide(lines[i]))
                    for (int k = i + 1; k < lines.Count && k - end < 4 && Near(lines[k - 1], lines[k], 4, ruled); k++)
                    {
                        gap = Math.Max(gap, lines[k - 1][0].Y - lines[k][0].Y);
                        if (!Wide(lines[k])) continue;
                        if (gap > 1.15 * most && end > i + 1 && Other(lines, i, end, k)) break;
                        most = Math.Max(most, gap); gap = 0; end = k;
                    }
                if (end > i && Columns(lines, i, ref end, here, ruled, paragraph)) { i = end; continue; }
                // a line that is full goes on in the next one
                Word next = lines[i][0], old = paragraph.Count == 0 ? null : paragraph[paragraph.Count - 1];
                if (old != null && !(Near(lines[i - 1], lines[i], 1.95, ruled) && old.To + next.To - next.X > right - 0.5 * next.Size && Math.Abs(old.Size - next.Size) < 0.15 * next.Size && !item.IsMatch(next.Text))) End(paragraph);
                paragraph.AddRange(lines[i]);
            }
            End(paragraph);
        }

        void End(List<Word> paragraph) { if (paragraph.Count > 0) text.Append(Say(paragraph)).Append('\n'); paragraph.Clear(); }

        /// <summary>The places where nothing stands in these lines, or in nearly all: with both ends, one more than there are columns.</summary>
        /// <param name="wide">Those at the end that do not fit are taken out: text below a table can have room in it too.</param>
        List<double> Cuts(List<List<Word>> wide, double size)
        {
            double left = double.MaxValue, right = double.MinValue;
            foreach (List<Word> line in wide) { left = Math.Min(left, line[0].X); right = Math.Max(right, line[line.Count - 1].To); }
            int[] many = new int[wide.Count];
            for (int turn = 0; turn < 2; turn++)
            {
                List<double> x = new List<double>(new double[] { left - 1 });
                int[] over = new int[(int)Math.Min(50000, right - left) + 2];
                for (int i = 0; i < wide.Count; i++)
                {
                    foreach (Word w in wide[i]) for (int p = (int)(w.X - left); p <= (int)(w.To - left) && p < over.Length; p++) over[p]++;
                    if (i < 3 && i + 1 < wide.Count || turn == 1 && i + 1 < wide.Count) continue;
                    double least = (i < 3 ? 1.2 : Math.Max(0.6, 2.1 * Blank)) * size - 1;
                    for (int p = 0, from = -1; p < over.Length; p++)
                    {
                        if (over[p] <= (i + 1) / 10) { if (from < 0) from = p; continue; }
                        double a = left + from, b = left + p;
                        if (from > 0 && p - from >= least)
                            if (turn == 0) many[i]++;
                            else if (wide.FindAll(delegate(List<Word> l) { return l[0].MidX < b && l[l.Count - 1].MidX > a; }).Count >= Math.Max(2, wide.Count * 0.3)) x.Add((a + b) / 2);
                        from = -1;
                    }
                }
                if (turn == 1) { x.Add(right + 1); return x; }
                int most = 0, last = wide.Count - 1;
                foreach (int k in many) most = Math.Max(most, k);
                while (last > 0 && many[last] < 0.7 * most) last--;
                wide.RemoveRange(last + 1, wide.Count - last - 1);
            }
            return null;
        }

        /// <summary>Whether a line goes over the columns.</summary>
        static bool Torn(List<Word> line, List<double> x)
        {
            int over = 0;
            for (int i = 1; i < x.Count - 1; i++) if (Over(line, x[i])) over++;
            return over > 1 && over * 3 > x.Count - 2;
        }

        static int Column(List<double> x, double at) { return Math.Max(0, Math.Min(x.Count - 2, Place(x, at))); }

        /// <summary>Whether a line only has something in single columns below the first one: a cell goes on there.</summary>
        static bool Inside(List<Word> line, List<double> x) { return line.TrueForAll(delegate(Word w) { return Column(x, w.X) > 0 && Column(x, w.X) == Column(x, w.To) && Column(x, w.X) == Column(x, line.Find(delegate(Word v) { return v.Run == w.Run; }).X); }); }

        /// <summary>Where the text of each column begins, when it does so at the same place in most lines.</summary>
        static double[] Begins(List<List<Word>> wide, List<double> x)
        {
            double[] at = new double[x.Count - 1];
            for (int c = 0; c < at.Length; c++)
            {
                List<double> all = new List<double>();
                foreach (List<Word> line in wide) { Word w = line.Find(delegate(Word v) { return Column(x, v.MidX) == c; }); if (w != null) all.Add(w.X); }
                all.Sort();
                double middle = all.Count == 0 ? 0 : all[all.Count / 2];
                at[c] = all.FindAll(delegate(double d) { return Math.Abs(d - middle) < 1; }).Count * 2 > all.Count ? middle : -1e9;
            }
            return at;
        }

        /// <summary>What stands in each column of a line.</summary>
        static List<Word>[] Split(List<Word> line, List<double> x, double[] begins)
        {
            List<Word>[] all = new List<Word>[x.Count - 1];
            for (int c = 0; c < all.Length; c++) all[c] = new List<Word>();
            foreach (Word w in line)
            {
                int c = Column(x, w.MidX);
                List<Word> run = Drawn(line, w.Run);
                for (int i = run.Count - 1; i > 0; i--)                         // several cells were drawn in one go
                {
                    int k = Column(x, run[i].MidX);
                    if (k == Column(x, run[i - 1].X) || Math.Abs(run[i].X - begins[k]) > 0.2 * w.Size) continue;
                    if (run[i].X > w.X) run.RemoveRange(i, run.Count - i); else { run.RemoveRange(0, i); break; }
                }
                double from = run[0].X, to = run[run.Count - 1].To;
                int first = Column(x, from), last = Column(x, to);
                if (first < last)                                               // too long for its column, or was the whole line drawn in one go?
                {
                    bool other = line.Exists(delegate(Word v) { return v.Run != w.Run && Column(x, v.MidX) == last; }), all1 = !other;
                    for (int i = first + 1; i <= last && all1; i++) all1 = !run.Exists(delegate(Word v) { return v.X < x[i] && v.To > x[i]; });
                    if (!all1)
                    {
                        c = first;
                        for (int i = first; i <= (other ? last - 1 : last); i++) if (Math.Min(to, x[i + 1]) - Math.Max(from, x[i]) > Math.Min(to, x[c + 1]) - Math.Max(from, x[c])) c = i;
                    }
                }
                all[c].Add(w);
            }
            return all;
        }

        /// <summary>Lines with much room between some words are a table, when there is room in the same places of all.</summary>
        bool Columns(List<List<Word>> lines, int from, ref int end, List<Table> here, List<Table> ruled, List<Word> paragraph)
        {
            List<List<Word>> mine = lines.GetRange(from, end - from + 1), wide = mine.FindAll(Wide);
            double size = 0;
            foreach (List<Word> line in wide) size += Tall(line) / wide.Count;
            List<double> x = Cuts(wide, size);
            int all = wide.Count;
            while (wide.Count > 3 && Torn(wide[wide.Count - 1], x)) wide.RemoveAt(wide.Count - 1);       // text that begins below the table
            if (wide.Count < all) x = Cuts(wide, size);
            int last = lines.IndexOf(wide[wide.Count - 1]);
            if (last < end) mine.RemoveRange(last - from + 1, end - last);
            Table old = tables.Count > 0 && here.Count == 0 ? tables[tables.Count - 1] : null;       // the one of the page before may go on
            if (old != null && old.Open && old.Page == page - 1 && old.X.Count >= x.Count && wide.FindAll(delegate(List<Word> l) { return l.Exists(delegate(Word w) { return Place(old.X, w.X + 0.2 * w.Size) != Place(old.X, w.To - 0.2 * w.Size); }); }).Count * 10 <= wide.Count) x = old.X;
            int n = x.Count - 1, to = last;
            if (n < 2 || n > 60) return false;
            while (to + 1 < lines.Count && Near(lines[to], lines[to + 1], 1.6, ruled) && Inside(lines[to + 1], x)) mine.Add(lines[++to]);       // the last row goes on
            bool more = paragraph.Count > 0 && paragraph[0].Line == lines[from - 1][0].Line && Near(lines[from - 1], lines[from], tight, ruled) && Inside(lines[from - 1], x);
            if (more) mine.Insert(0, lines[from - 1]);
            if (wide.Count < (n > 2 ? 2 : 3)) return false;
            double[] begins = Begins(wide, x);
            List<string[]> rows = Rows(mine.ConvertAll<List<Word>[]>(delegate(List<Word> line) { return Split(line, x, begins); }), mine);
            int full = 0;
            foreach (string[] r in rows) full += Full(r);
            if (full < 0.4 * rows.Count * n) return false;
            if (more) paragraph.Clear(); else End(paragraph);
            end = to;
            Table t = new Table();
            t.Rows = rows; t.X = x; t.Top = mine[0][0].Y; t.Open = true;
            here.Add(t);
            return true;
        }

        /// <summary>Takes out the columns that are empty: they come from cells with a frame of their own.</summary>
        static void Full(List<string[]> rows)
        {
            List<int> some = new List<int>();
            for (int c = 0; rows.Exists(delegate(string[] r) { return r.Length > c; }); c++) if (rows.Exists(delegate(string[] r) { return r.Length > c && !string.IsNullOrEmpty(r[c]); })) some.Add(c);
            for (int i = 0; i < rows.Count; i++) { string[] r = rows[i]; rows[i] = some.ConvertAll<string>(delegate(int c) { return c < r.Length ? r[c] : null; }).ToArray(); }
        }

        static int Full(string[] row) { return Array.FindAll<string>(row, delegate(string s) { return !string.IsNullOrEmpty(s); }).Length; }
        static bool Number(string s) { if (s != null) foreach (char c in s) if (char.IsDigit(c)) return true; return false; }
        static bool Numbers(string[] row) { return Array.Exists<string>(row, Number); }

        /// <summary>The rows of a table without lines. A cell can go on below, and so can a heading.</summary>
        static List<string[]> Rows(List<List<Word>[]> cells, List<List<Word>> lines)
        {
            List<string[]> each = cells.ConvertAll<string[]>(delegate(List<Word>[] r) { return Array.ConvertAll<List<Word>, string>(r, Say); });
            int head = 0, n = cells[0].Length, pairs = 0, apart = 0;
            while (head < each.Count && !Numbers(each[head])) head++;
            if (head > 4 || head == each.Count || each.FindAll(Numbers).Count < 0.6 * (each.Count - head)) head = 1;
            // whether the rows are further from each other than the lines of one cell
            double[] gap = new double[cells.Count];
            double near = double.MaxValue, far = 0;
            for (int i = 1; i < gap.Length; i++) { gap[i] = (lines[i - 1][0].Y - lines[i][0].Y) / Math.Max(Tall(lines[i]), Tall(lines[i - 1])); far = Math.Max(far, gap[i]); near = Math.Min(near, gap[i] > tight ? gap[i] : gap[i] > 0.4 ? 2 * gap[i] : near); }
            for (int i = 1; i < gap.Length; i++) if (each[i][0] != "" && each[i - 1][0] != "") { pairs++; if (gap[i] > 1.1 * near) apart++; }
            bool clear = far > 1.1 * near && apart >= 0.9 * pairs;
            List<List<Word>[]> joined = new List<List<Word>[]>();
            for (int i = 0; i < cells.Count; i++)
            {
                bool more = i > 0 && (gap[i] < tight || (clear ? gap[i] < 1.08 * near : gap[i] < 1.6 && (i < head || each[i][0] == "" && Full(each[i]) * 2 <= Full(each[i - 1]) + (i > 1 && each[i - 1][0] == "" ? Full(each[i - 1]) : 0))));
                if (!more) joined.Add(cells[i]);
                else for (int c = 0; c < n; c++) joined[joined.Count - 1][c].AddRange(cells[i][c]);
            }
            for (int c = 0; c < n; c++)
            {
                double from = double.MaxValue, to = double.MinValue;
                foreach (List<Word>[] r in joined) foreach (Word w in r[c]) { from = Math.Min(from, w.X); to = Math.Max(to, w.To); }
                foreach (List<Word>[] r in joined) Tie(r[c], to - from);
            }
            List<string[]> rows = joined.ConvertAll<string[]>(delegate(List<Word>[] r) { return Array.ConvertAll<List<Word>, string>(r, Say); });
            // a column with nothing but ":" belongs to the one before it
            for (int c = n - 1; c > 0; c--)
                if (rows.TrueForAll(delegate(string[] r) { return r[c] == "" || r[c].Trim(':', '-', '–', ' ') == ""; }) && rows.Exists(delegate(string[] r) { return r[c].Contains(":"); }))
                    rows = rows.ConvertAll<string[]>(delegate(string[] r) { List<string> l = new List<string>(r); l.RemoveAt(c); return l.ToArray(); });
            // "Name: …   PF No: …" in each line: one below the other
            if (rows[0].Length == 4 && rows.TrueForAll(delegate(string[] r) { return (r[0] == "" || r[0].EndsWith(":")) && (r[2] == "" || r[2].EndsWith(":")); }))
            {
                List<string[]> two = new List<string[]>();
                foreach (string[] r in rows) { two.Add(new string[] { r[0], r[1] }); two.Add(new string[] { r[2], r[3] }); }
                return two;
            }
            return rows;
        }

        // ---------- a table over several pages ----------
        static bool Same(string[] a, string[] b)
        {
            for (int i = 0; i < Math.Max(a.Length, b.Length); i++) if ((i < a.Length ? a[i] ?? "" : "") != (i < b.Length ? b[i] ?? "" : "")) return false;
            return true;
        }

        /// <summary>Puts a table below the one at the end of the page before, when it goes on here. Its headings are not repeated.</summary>
        bool GoesOn(Table t)
        {
            Table old = tables.Count > 0 ? tables[tables.Count - 1] : null;
            if (old == null || old.Page != page - 1 || old.X.Count != t.X.Count || old.Open != t.Open) return false;
            for (int i = 0; i < t.X.Count; i++) if (Math.Abs(old.X[i] - t.X[i]) > 25) return false;
            int same = 0;
            for (int i = 0; i < Math.Min(4, old.Rows.Count) && same == 0; i++) while (same < t.Rows.Count && i + same < old.Rows.Count && Same(old.Rows[i + same], t.Rows[same])) same++;
            string[] row = same < t.Rows.Count ? t.Rows[same] : null, end = old.Rows[old.Rows.Count - 1];
            bool on = row != null && string.IsNullOrEmpty(row[0]) && end.Length >= row.Length && !string.IsNullOrEmpty(end[0]);       // the last row goes on
            if (same == 0 && !on && t.Rows.Count > 1 && !Numbers(t.Rows[0]) && Numbers(t.Rows[1])) return false;       // it has headings of its own
            if (on) for (int c = 0; c < row.Length; c++) if (!string.IsNullOrEmpty(row[c])) end[c] += (string.IsNullOrEmpty(end[c]) || Cut(end[c], row[c]) ? "" : " ") + row[c];
            if (on) same++;
            old.Rows.AddRange(t.Rows.GetRange(same, t.Rows.Count - same));
            old.Page = page;
            return true;
        }
    }
}
