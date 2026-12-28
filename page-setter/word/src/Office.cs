// Reads the text out of files, without opening them in Word or Excel: sheets and tables cell by cell, everything else line by line.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;

namespace PageSetter
{
    /// <summary>A part of a file: a sheet, a table, or all the text that stands in no table.</summary>
    sealed class Page
    {
        static readonly Encoding west = Encoding.GetEncoding(28591);            // one byte for a letter
        static readonly char[] breaks = { '\r', '\n', '\t' };

        public readonly string Name;                                            // of a sheet
        public readonly bool Table;                                             // its lines are rows, with a tab between two cells
        readonly byte[] small;                                                  // the text, when it has only letters of Western Europe: thousands of files are kept at hand
        readonly string text;                                                   // else
        readonly uint[] words;                                                  // a bit or two for each word in it

        public Page(string name, bool table, string text)
        {
            Name = name; Table = table;
            bool narrow = true;
            foreach (char c in text) if (c > 255) { narrow = false; break; }
            if (narrow) small = west.GetBytes(text); else this.text = text;
            int size = 8;
            while (size < text.Length / 32) size *= 2;                          // so that one bit in six is set, or fewer
            words = new uint[size];
            int at = 0, from;
            uint word;
            while (Token.Next(text, ref at, out from, out word)) { Set(word); Set(Other(word)); }
        }

        public Page(string name, List<string[]> rows) : this(name, true, Joined(rows)) { }

        static uint Other(uint word) { return word * 2654435769 >> 7; }
        void Set(uint n) { words[n >> 5 & words.Length - 1] |= 1u << (int)(n & 31); }
        bool Is(uint n) { return (words[n >> 5 & words.Length - 1] & 1u << (int)(n & 31)) != 0; }

        /// <summary>Whether it can have this word. When not, there is no need to look.</summary>
        public bool Has(uint word) { return Is(word) && Is(Other(word)); }

        /// <summary>The lines, with \n between them; \v inside a cell.</summary>
        public string Text { get { return text ?? west.GetString(small); } }

        public int Size { get { return text == null ? small.Length : text.Length; } }

        static string Joined(List<string[]> rows)
        {
            StringBuilder b = new StringBuilder();
            foreach (string[] r in rows)
            {
                int n = r.Length;
                while (n > 0 && string.IsNullOrEmpty(r[n - 1])) n--;
                if (n == 0) continue;
                if (b.Length > 0) b.Append('\n');
                for (int i = 0; i < n; i++) { if (i > 0) b.Append('\t'); if (r[i] != null) b.Append(r[i].IndexOfAny(breaks) < 0 ? r[i] : r[i].Trim().Replace("\r\n", "\v").Replace('\n', '\v').Replace('\r', '\v').Replace('\t', ' ')); }
            }
            return b.ToString();
        }
    }

    /// <summary>A sheet while it is read: its rows, and the number that each one has there.</summary>
    sealed class Rows
    {
        public readonly List<string[]> All = new List<string[]>();
        readonly List<int> numbers = new List<int>();
        string[] now = new string[64];
        int row = -1, wide, size;

        /// <summary>False when it is too large to go on.</summary>
        public bool Put(int r, int c, string text)
        {
            if (text == "" || c < 0 || c > 1000) return true;
            if (r != row) { End(); row = r; }
            if (c >= now.Length) Array.Resize(ref now, 1001);
            now[c] = text; wide = Math.Max(wide, c + 1); size += text.Length + 1;
            return size < Office.Most;
        }

        public void End()
        {
            if (wide > 0) { string[] line = new string[wide]; Array.Copy(now, line, wide); Array.Clear(now, 0, wide); All.Add(line); numbers.Add(row); }
            wide = 0;
        }

        /// <summary>A merged cell says the same for each place it covers.</summary>
        public void Merge(int top, int left, int bottom, int right)
        {
            if (right - left > 100 || bottom - top > 5000) return;              // a line over the whole sheet
            int at = numbers.BinarySearch(top);
            string text = at < 0 || left >= All[at].Length ? null : All[at][left];
            if (string.IsNullOrEmpty(text) || top == bottom && Array.TrueForAll<string>(All[at], delegate(string x) { return string.IsNullOrEmpty(x) || x == text; })) return;       // nothing, or a title over the whole table
            for (int i = at; i < All.Count && numbers[i] <= bottom; i++)
            {
                string[] line = All[i];
                if (line.Length <= right && (i > at || right > left)) Array.Resize(ref line, right + 1);
                for (int c = left; c <= right; c++) if (string.IsNullOrEmpty(line[c])) line[c] = text;
                All[i] = line;
            }
        }
    }

    /// <summary>A file of Word or Excel 2007 and later: a ZIP with XML in it.</summary>
    sealed class Package
    {
        struct Entry { public long At; public int Packed, Method; }

        /// <summary>A part of the file, as a stream of its own.</summary>
        sealed class Window : Stream
        {
            readonly Stream from; long left;
            public Window(Stream from, long size) { this.from = from; left = size; }
            public override int Read(byte[] b, int at, int count) { int n = from.Read(b, at, (int)Math.Min(count, left)); left -= n; return n; }
            public override bool CanRead { get { return true; } }
            public override bool CanSeek { get { return false; } }
            public override bool CanWrite { get { return false; } }
            public override long Length { get { throw new NotSupportedException(); } }
            public override long Position { get { throw new NotSupportedException(); } set { throw new NotSupportedException(); } }
            public override void Flush() { }
            public override long Seek(long at, SeekOrigin from) { throw new NotSupportedException(); }
            public override void SetLength(long size) { throw new NotSupportedException(); }
            public override void Write(byte[] b, int at, int count) { throw new NotSupportedException(); }
        }

        readonly Stream file;
        readonly Dictionary<string, Entry> all = new Dictionary<string, Entry>(StringComparer.OrdinalIgnoreCase);

        public Package(Stream file)
        {
            this.file = file;
            byte[] end = Bytes(Math.Max(0, file.Length - 65557), (int)Math.Min(file.Length, 65557));
            int at = end.Length - 22;
            while (at >= 0 && BitConverter.ToUInt32(end, at) != 0x06054B50) at--;
            if (at < 0) throw new InvalidDataException("not a ZIP");
            byte[] list = Bytes(BitConverter.ToUInt32(end, at + 16), BitConverter.ToInt32(end, at + 12));
            for (int i = 0; i + 46 <= list.Length && BitConverter.ToUInt32(list, i) == 0x02014B50; )
            {
                Entry e = new Entry();
                int name = BitConverter.ToUInt16(list, i + 28);
                e.Method = BitConverter.ToUInt16(list, i + 10); e.Packed = BitConverter.ToInt32(list, i + 20); e.At = BitConverter.ToUInt32(list, i + 42);
                all[Encoding.UTF8.GetString(list, i + 46, name).Replace('\\', '/').TrimStart('/')] = e;
                i += 46 + name + BitConverter.ToUInt16(list, i + 30) + BitConverter.ToUInt16(list, i + 32);
            }
        }

        byte[] Bytes(long at, int size)
        {
            if (size < 0 || at + size > file.Length) throw new InvalidDataException("cut off");
            byte[] b = new byte[size];
            file.Position = at;
            for (int n, got = 0; got < size; got += n) if ((n = file.Read(b, got, size - got)) == 0) throw new EndOfStreamException();
            return b;
        }

        public ICollection<string> Names { get { return all.Keys; } }

        /// <summary>One XML in it, or null when there is none of this name.</summary>
        public XmlReader Xml(string name)
        {
            Entry e;
            if (name == null || !all.TryGetValue(name, out e)) return null;
            byte[] head = Bytes(e.At, 30);
            file.Position = e.At + 30 + BitConverter.ToUInt16(head, 26) + BitConverter.ToUInt16(head, 28);
            Stream part = new Window(file, e.Packed);
            XmlReaderSettings s = new XmlReaderSettings();
            s.IgnoreComments = s.IgnoreProcessingInstructions = true; s.CheckCharacters = false; s.XmlResolver = null;
            return XmlReader.Create(e.Method == 0 ? part : new DeflateStream(part, CompressionMode.Decompress), s);
        }

        /// <summary>What a part refers to: the names of the others, by the ID, and also by the last word of the kind.</summary>
        public Dictionary<string, string> Links(string name)
        {
            Dictionary<string, string> links = new Dictionary<string, string>();
            int cut = name.LastIndexOf('/') + 1;
            using (XmlReader x = Xml(name.Substring(0, cut) + "_rels/" + name.Substring(cut) + ".rels"))
                while (x != null && x.Read())
                {
                    if (x.NodeType != XmlNodeType.Element || x.LocalName != "Relationship" || x.GetAttribute("TargetMode") == "External") continue;
                    string to = x.GetAttribute("Target") ?? "", type = x.GetAttribute("Type") ?? "";
                    to = to.StartsWith("/") ? to.Substring(1) : name.Substring(0, cut) + to;
                    while (to.Contains("/../")) to = Regex.Replace(to, @"[^/]+/\.\./", "");
                    links[x.GetAttribute("Id") ?? ""] = to; links[type.Substring(type.LastIndexOf('/') + 1)] = to;
                }
            return links;
        }
    }

    static class Office
    {
        public const int Most = 6000000;                                        // letters of one sheet or text: 50,000 rows of a staff list

        static readonly Regex own = new Regex(@"\.(xlsx|xlsm|xltx|xls|xlt|docx|docm|dotx|doc|dot|csv|tsv|txt|pptx|pdf|html?)$", RegexOptions.IgnoreCase), others = new Regex(@"\.(rtf|ppt|odt|ods)$", RegexOptions.IgnoreCase);

        /// <summary>Whether text can be read out of a file of this kind.</summary>
        public static bool Can(string path) { return own.IsMatch(path) || others.IsMatch(path); }

        /// <summary>The text of a file; nothing for one with a password, or one that is only a picture.</summary>
        /// <param name="exact">Numbers and dates come with the number itself (Figure.Open), to go into another sheet.</param>
        public static List<Page> Read(string path, bool exact)
        {
            if (!own.IsMatch(path)) return Filtered(path);
            using (FileStream f = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16))      // it may be open in Excel
            {
                byte[] head = new byte[8];
                int n = f.Read(head, 0, 8);
                f.Position = 0;
                try
                {
                    if (path.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)) return Layout.Read(All(f), Path.GetFileName(path));
                    if (n == 8 && BitConverter.ToUInt32(head, 0) == 0x04034B50) return Zipped(new Package(f), exact);
                    if (n == 8 && BitConverter.ToUInt64(head, 0) == 0xE11AB1A1E011CFD0) return Old.Read(All(f), exact);
                    return Text(All(f), path);
                }
                catch (Exception e)                                             // damaged, or made by a program that takes its own way
                {
                    if (!(e is InvalidDataException || e is XmlException || e is FormatException || e is ArgumentException || e is IndexOutOfRangeException || e is OverflowException || e is NotSupportedException || e is KeyNotFoundException)) throw;
                    Disk.Log(Path.GetFileName(path) + ": " + e.GetType().Name + ", " + e.Message);
                    return new List<Page>();
                }
            }
        }

        static byte[] All(Stream f)
        {
            byte[] b = new byte[f.Length];
            for (int n, got = 0; got < b.Length; got += n) if ((n = f.Read(b, got, b.Length - got)) == 0) throw new EndOfStreamException();
            return b;
        }

        static List<Page> Zipped(Package p, bool exact)
        {
            List<Page> all = new List<Page>();
            string main;
            if (!p.Links("").TryGetValue("officeDocument", out main)) return all;
            if (main.EndsWith("workbook.xml", StringComparison.OrdinalIgnoreCase)) Sheets(p, main, exact, all);
            else if (main.EndsWith("presentation.xml", StringComparison.OrdinalIgnoreCase)) Slides(p, all);
            else using (XmlReader x = p.Xml(main)) if (x != null) Document(x, all);
            return all;
        }

        // ---------- Excel ----------
        static void Sheets(Package p, string main, bool exact, List<Page> all)
        {
            Dictionary<string, string> links = p.Links(main);
            List<string> texts = new List<string>(), formats = new List<string>();
            string part;
            int size = 0;
            if (links.TryGetValue("sharedStrings", out part)) using (XmlReader x = p.Xml(part)) while (x != null && x.Read()) if (Is(x, "si")) { string t = Inside(x); texts.Add(t); if ((size += t.Length) > 4 * Most) throw new InvalidDataException("too large"); }
            if (links.TryGetValue("styles", out part)) using (XmlReader x = p.Xml(part)) Styles(x, formats);
            bool old = false;
            List<string[]> sheets = new List<string[]>();
            using (XmlReader x = p.Xml(main))
                while (x.Read())
                    if (Is(x, "workbookPr")) old = x.GetAttribute("date1904") == "1" || x.GetAttribute("date1904") == "true";
                    else if (Is(x, "sheet") && !(x.GetAttribute("state") ?? "").EndsWith("idden", StringComparison.OrdinalIgnoreCase)) sheets.Add(new string[] { x.GetAttribute("name") ?? "", Linked(x) });
            foreach (string[] s in sheets)
                if (links.TryGetValue(s[1], out part)) using (XmlReader x = p.Xml(part)) if (x != null) { Page page = new Page(s[0], Cells(x, texts, formats, old, exact)); if (page.Size > 0) all.Add(page); }
        }

        static bool Is(XmlReader x, string name) { return x.NodeType == XmlNodeType.Element && x.LocalName == name; }

        static string Linked(XmlReader x) { string id = ""; while (x.MoveToNextAttribute()) if (x.LocalName == "id") id = x.Value; x.MoveToElement(); return id; }

        /// <summary>All text in this element, without what is written above a word to say how it is spoken.</summary>
        static string Inside(XmlReader x)
        {
            if (x.IsEmptyElement) return "";
            string one = null;
            StringBuilder b = null;
            int depth = x.Depth, skip = -1;
            while (x.Read() && x.Depth > depth)
            {
                if (skip >= 0) { if (x.NodeType == XmlNodeType.EndElement && x.Depth == skip) skip = -1; continue; }
                if (Is(x, "rPh") && !x.IsEmptyElement) { skip = x.Depth; continue; }
                if (x.NodeType != XmlNodeType.Text && x.NodeType != XmlNodeType.SignificantWhitespace && x.NodeType != XmlNodeType.Whitespace && x.NodeType != XmlNodeType.CDATA) continue;
                if (one == null) one = x.Value; else { if (b == null) b = new StringBuilder(one); b.Append(x.Value); }
            }
            string s = b == null ? one ?? "" : b.ToString();
            return s.IndexOf("_x", StringComparison.Ordinal) < 0 ? s : Regex.Replace(s, "_x([0-9A-Fa-f]{4})_", delegate(Match m) { char c = (char)int.Parse(m.Groups[1].Value, NumberStyles.HexNumber); return c < ' ' && c != '\n' && c != '\t' ? "" : c.ToString(); });
        }

        static void Styles(XmlReader x, List<string> formats)
        {
            Dictionary<string, string> own = new Dictionary<string, string>();
            bool cells = false;
            while (x != null && x.Read())
                if (Is(x, "numFmt")) own[x.GetAttribute("numFmtId") ?? ""] = x.GetAttribute("formatCode") ?? "General";
                else if (x.LocalName == "cellXfs") cells = x.NodeType == XmlNodeType.Element && !x.IsEmptyElement;
                else if (cells && Is(x, "xf")) { string id = x.GetAttribute("numFmtId") ?? "0", code; int n; formats.Add(own.TryGetValue(id, out code) ? code : Figure.Built(int.TryParse(id, out n) ? n : 0)); }
        }

        static List<string[]> Cells(XmlReader x, List<string> texts, List<string> formats, bool old, bool exact)
        {
            Rows rows = new Rows();
            int row = -1, column = -1;
            string type = null;
            int style = 0;
            bool on = true;
            while (x.Read())
            {
                if (x.NodeType != XmlNodeType.Element) continue;
                switch (x.LocalName)
                {
                    case "row": int r; row = int.TryParse(x.GetAttribute("r"), out r) ? r - 1 : row + 1; column = -1; break;
                    case "c":
                        string at = x.GetAttribute("r"), s = x.GetAttribute("s");
                        type = x.GetAttribute("t"); column = at == null ? column + 1 : Column(at);
                        if (s == null || !int.TryParse(s, out style)) style = 0;
                        break;
                    case "v":
                        if (on) on = rows.Put(row, column, Value(Inside(x), type, texts, style < formats.Count ? formats[style] : "General", old, exact));
                        break;
                    case "is": if (on) on = rows.Put(row, column, Inside(x)); break;
                    case "mergeCell":
                        rows.End();
                        string[] ends = (x.GetAttribute("ref") ?? "").Split(':');
                        if (ends.Length == 2) rows.Merge(Row(ends[0]), Column(ends[0]), Row(ends[1]), Column(ends[1]));
                        break;
                    case "extLst": x.Skip(); break;
                }
            }
            rows.End();
            return rows.All;
        }

        static int Column(string at) { int n = 0; foreach (char c in at) if (c >= 'A' && c <= 'Z') n = n * 26 + c - 'A' + 1; else break; return n - 1; }
        static int Row(string at) { int n; return int.TryParse(at.TrimStart("ABCDEFGHIJKLMNOPQRSTUVWXYZ".ToCharArray()), out n) ? n - 1 : -1; }

        static string Value(string v, string type, List<string> texts, string format, bool old, bool exact)
        {
            double n;
            switch (type)
            {
                case "s": int i; return int.TryParse(v, out i) && i >= 0 && i < texts.Count ? texts[i] : "";
                case "b": return v == "1" ? "TRUE" : "FALSE";
                case "e": return "";
                case null: case "n": return double.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out n) ? Number(n, format, old, exact) : v;
            }
            return v;
        }

        public static string Number(double n, string format, bool old, bool exact)
        {
            if (format == "General" || format == "@") return exact ? Figure.Plain(n) : Figure.Show(n, format, old);
            string shown = Figure.Show(n, format, old).Trim();
            return exact ? Figure.Pack(old && n > 59 ? n + 1462 : n, format, shown) : shown;
        }

        // ---------- Word ----------
        /// <summary>The tables in it, each as a page, and before them the text around them.</summary>
        static void Document(XmlReader x, List<Page> all)
        {
            StringBuilder text = new StringBuilder(), cell = null;
            Rows rows = null;
            int deep = 0, row = -1, column = 0, wide = 1, top = 0;
            bool joined = false;
            List<int[]> merged = new List<int[]>();                             // cells that go on below another one: row, column
            int first = all.Count;
            all.Add(null);
            for (bool on = x.Read(); on; )
            {
                bool begin = x.NodeType == XmlNodeType.Element, end = x.NodeType == XmlNodeType.EndElement || begin && x.IsEmptyElement;
                StringBuilder to = cell ?? text;
                if (x.NodeType == XmlNodeType.Text || x.NodeType == XmlNodeType.SignificantWhitespace) { if (text.Length < Most) to.Append(x.Value); }
                else if (begin || end)
                    switch (x.LocalName)
                    {
                        case "pPr": case "rPr": case "instrText": case "delText": case "del": case "Fallback": case "sectPr": case "tblPr": case "tblGrid": case "trPr": case "drawing": case "pict":
                            if (begin) { if ((x.LocalName == "drawing" || x.LocalName == "pict") && !x.IsEmptyElement) break; x.Skip(); continue; }        // a drawing may have a text box
                            break;
                        case "tab": if (begin) to.Append(cell == null ? '\t' : ' '); break;
                        case "br": case "cr": if (begin) to.Append(cell == null ? '\n' : '\v'); break;
                        case "noBreakHyphen": if (begin) to.Append('-'); break;
                        case "p": if (end) to.Append(cell == null ? '\n' : '\v'); break;
                        case "tbl":
                            if (begin && deep++ == 0) { rows = new Rows(); row = -1; merged.Clear(); }
                            if (end && --deep == 0)
                            {
                                rows.End();
                                foreach (int[] m in merged) rows.Merge(m[0], m[1], m[2], m[1]);
                                Page page = new Page("", rows.All);
                                if (page.Size > 0) all.Add(page);
                                cell = null;
                            }
                            break;
                        case "tr": if (deep == 1 && begin) { row++; column = 0; } break;
                        case "tc":
                            if (deep != 1) break;
                            if (begin) { cell = new StringBuilder(); wide = 1; joined = false; }
                            if (end)
                            {
                                string s = cell.ToString().Trim('\v', ' ');
                                if (joined) { top = merged.FindLastIndex(delegate(int[] m) { return m[1] == column; }); if (top >= 0 && merged[top][2] == row - 1) merged[top][2] = row; }
                                else { merged.Add(new int[] { row, column, row }); for (int i = 0; i < wide; i++) rows.Put(row, column + i, s); }
                                column += wide; cell = null;
                            }
                            break;
                        case "gridSpan": if (begin && deep == 1) wide = Math.Max(1, Math.Min(63, Number(x))); break;
                        case "vMerge": if (begin && deep == 1) joined = Attribute(x, "val") != "restart"; break;
                    }
                on = x.Read();
            }
            all.RemoveAt(first);
            Add(all, first, text.ToString());
        }

        static string Attribute(XmlReader x, string name) { string v = null; while (x.MoveToNextAttribute()) if (x.LocalName == name) v = x.Value; x.MoveToElement(); return v; }
        static int Number(XmlReader x) { int n; return int.TryParse(Attribute(x, "val"), out n) ? n : 1; }

        static void Slides(Package p, List<Page> all)
        {
            List<string> names = new List<string>();
            foreach (string n in p.Names) if (Regex.IsMatch(n, @"^ppt/slides/slide\d+\.xml$", RegexOptions.IgnoreCase)) names.Add(n);
            names.Sort(delegate(string a, string b) { return a.Length != b.Length ? a.Length - b.Length : string.CompareOrdinal(a, b); });
            StringBuilder text = new StringBuilder();
            foreach (string n in names)
                using (XmlReader x = p.Xml(n))
                    while (x.Read()) if (x.NodeType == XmlNodeType.Text) text.Append(x.Value); else if (x.NodeType == XmlNodeType.EndElement && x.LocalName == "p") text.Append('\n');
            Add(all, 0, text.ToString());
        }

        /// <summary>Puts text that stands in no table before the page with this number.</summary>
        public static void Add(List<Page> all, int at, string text)
        {
            text = Regex.Replace(text.Replace("\r\n", "\n").Replace('\r', '\n').Replace("\0", ""), @"[ \t\f]*\n\s*", "\n").Trim();
            if (text.Length > Most) text = text.Substring(0, Most);
            if (text != "") all.Insert(at, new Page("", false, text));
        }

        // ---------- plain text, and what only calls itself Excel ----------
        static List<Page> Text(byte[] b, string path)
        {
            List<Page> all = new List<Page>();
            string text = Decode(b), start = text.TrimStart();
            bool word = Regex.IsMatch(path, @"\.(txt|do[ct]\w?)$", RegexOptions.IgnoreCase);
            if (start.StartsWith("<"))                                          // office websites give a web page the name .xls
            {
                if (start.IndexOf("urn:schemas-microsoft-com:office:spreadsheet", 0, Math.Min(start.Length, 3000), StringComparison.Ordinal) > 0) Book(start, all);
                else if (start.Length < 3000000)
                {
                    StringBuilder rest = new StringBuilder();
                    foreach (Block x in Answer.Html(start))
                        if (x.Rows == null) rest.Append(x.Text).Append('\n');
                        else all.Add(new Page("", x.Rows.ConvertAll<string[]>(delegate(List<List<Run>> row) { return row.ConvertAll<string>(Grid.Plain).ToArray(); })));
                    Add(all, 0, rest.ToString());
                }
                return all;
            }
            if (word) { Add(all, 0, text); return all; }
            Page page = new Page("", Lines(text));
            if (page.Size > 0) all.Add(page);
            return all;
        }

        static string Decode(byte[] b)
        {
            if (b.Length > 1 && b[0] == 0xFF && b[1] == 0xFE) return Encoding.Unicode.GetString(b, 2, b.Length - 2);
            if (b.Length > 1 && b[0] == 0xFE && b[1] == 0xFF) return Encoding.BigEndianUnicode.GetString(b, 2, b.Length - 2);
            int from = b.Length > 2 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF ? 3 : 0;
            try { return new UTF8Encoding(false, true).GetString(b, from, b.Length - from); }
            catch (ArgumentException) { return Encoding.Default.GetString(b); }
        }

        /// <summary>Lines of values with commas, semicolons or tabs between them.</summary>
        static List<string[]> Lines(string text)
        {
            char between = ',';
            int most = 0;
            string first = Regex.Match(text, @"\A\s*([^\r\n]*)").Groups[1].Value;
            foreach (char c in "\t;,|") { int n = first.Split(c).Length; if (n > most) { most = n; between = c; } }
            Rows rows = new Rows();
            StringBuilder v = new StringBuilder();
            bool quoted = false, on = true;
            int row = 0, column = 0;
            for (int i = 0; i <= text.Length && on; i++)
            {
                char c = i < text.Length ? text[i] : '\n';
                if (quoted && i < text.Length) { if (c != '"') v.Append(c); else if (i + 1 < text.Length && text[i + 1] == '"') { v.Append(c); i++; } else quoted = false; }
                else if (c == '"' && v.ToString().Trim() == "") { quoted = true; v.Length = 0; }
                else if (c == between || c == '\n' || c == '\r')
                {
                    on = rows.Put(row, column++, Regex.Replace(v.ToString().Trim(), "^=\"(.*)\"$", "$1"));       // ="00123" is how a program keeps the zeros
                    v.Length = 0;
                    if (c != between) { column = 0; row++; }
                }
                else v.Append(c);
            }
            rows.End();
            return rows.All;
        }

        /// <summary>The one XML in which Excel 2003 could also save.</summary>
        static void Book(string text, List<Page> all)
        {
            using (XmlTextReader x = new XmlTextReader(new StringReader(text)))
            {
                x.XmlResolver = null;
                Rows rows = null;
                string name = "";
                int row = -1, column = -1;
                while (x.Read())
                {
                    if (Is(x, "Worksheet")) { rows = new Rows(); name = Attribute(x, "Name") ?? ""; row = -1; }
                    else if (rows == null) continue;
                    else if (Is(x, "Row")) { int n; row = int.TryParse(Attribute(x, "Index"), out n) ? n - 1 : row + 1; column = -1; }
                    else if (Is(x, "Cell")) { int n; column = int.TryParse(Attribute(x, "Index"), out n) ? n - 1 : column + 1; }
                    else if (Is(x, "Data")) { bool date = Attribute(x, "Type") == "DateTime"; string v = Inside(x); rows.Put(row, column, date ? Regex.Replace(v, @"^(\d+)-(\d+)-(\d+)T.*$", "$3-$2-$1") : v); }
                    else if (x.NodeType == XmlNodeType.EndElement && x.LocalName == "Worksheet") { rows.End(); Page p = new Page(name, rows.All); if (p.Size > 0) all.Add(p); rows = null; }
                }
            }
        }

        // ---------- other kinds: Windows itself has a reader for them, as for its own search ----------
        /// <summary>It runs in a process of its own: one that hangs or falls takes nothing with it.</summary>
        static volatile string unknown = "";                                    // the kinds for which Windows has no reader

        static List<Page> Filtered(string path)
        {
            List<Page> all = new List<Page>();
            string kind = Path.GetExtension(path).ToLowerInvariant() + " ";
            if (unknown.Contains(kind)) return all;
            string to = Disk.Temp(".txt");
            try
            {
                ProcessStartInfo i = new ProcessStartInfo(Program.Exe, "read \"" + path + "\" \"" + to + "\"");
                i.UseShellExecute = false; i.CreateNoWindow = true;
                using (Process p = Process.Start(i)) if (!p.WaitForExit(60000)) { p.Kill(); p.WaitForExit(5000); } else if (p.ExitCode == Filter.Unknown) unknown += kind;
                if (File.Exists(to)) Add(all, 0, File.ReadAllText(to));
            }
            finally { Disk.Delete(to); }
            return all;
        }
    }
}
