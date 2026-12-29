// Opens a PDF file: its objects, the fonts, and which letter stands where on each page. What is a line or a table is seen in Layout.cs.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    // An object is null, a bool, a number (double), a name (string with "/" in front), another word (string), a text (byte[]), a list (List of object),
    // a dictionary (Dictionary), a stream (Flow), or the number of another object (Ref).
    sealed class Ref { public int Id; }

    /// <summary>A stream in a PDF: what is known about it, and where its bytes are.</summary>
    sealed class Flow { public Dictionary<string, object> Head; public int At, Size, Id, Turn; }

    /// <summary>Reads one object after the other.</summary>
    sealed class Scan
    {
        public static readonly object End = new object();

        readonly byte[] b;
        readonly bool file;                                                     // "12 0 R" is object 12; on a page it is not
        public int At;
        int deep;

        public Scan(byte[] b, int at, bool file) { this.b = b; At = Math.Max(0, at); this.file = file; }

        public static bool Blank(int c) { return c == 32 || c == 10 || c == 13 || c == 9 || c == 0 || c == 12; }
        public static bool Digit(int c) { return c >= '0' && c <= '9'; }
        static bool Ends(int c) { return Blank(c) || c == '(' || c == ')' || c == '<' || c == '>' || c == '[' || c == ']' || c == '{' || c == '}' || c == '/' || c == '%'; }

        public void Skip()
        {
            for (; At < b.Length; At++)
                if (b[At] == '%') while (At + 1 < b.Length && b[At + 1] != 10 && b[At + 1] != 13) At++;
                else if (!Blank(b[At])) break;
        }

        /// <summary>The next object, or End.</summary>
        public object Next()
        {
            Skip();
            if (At >= b.Length) return End;
            int c = b[At], from = At;
            if (Digit(c) || c == '-' || c == '.' || c == '+') return Number();
            if (c == '/') return Name();
            if (c == '(') return Text();
            if (c == '<') { if (At + 1 == b.Length || b[At + 1] != '<') return Hex(); At += 2; return Pairs(); }
            if (c == '[') { At++; return List(); }
            if (Ends(c)) { At += c == '>' && At + 1 < b.Length && b[At + 1] == '>' ? 2 : 1; return c == '>' ? ">>" : ((char)c).ToString(); }
            while (At < b.Length && !Ends(b[At])) At++;
            string word = Pdf.West.GetString(b, from, At - from);
            return word == "true" ? true : word == "false" ? false : word == "null" ? null : (object)word;
        }

        void Down() { if (++deep > 100) throw new InvalidDataException("too deep"); }

        List<object> List()
        {
            Down();
            List<object> all = new List<object>();
            for (object o; (o = Next()) != End && !Word(o, "]") && !Word(o, ">>") && !Word(o, "endobj"); ) all.Add(o);
            deep--;
            return all;
        }

        Dictionary<string, object> Pairs()
        {
            Down();
            Dictionary<string, object> all = new Dictionary<string, object>();
            for (object o; (o = Next()) != End && !Word(o, ">>") && !Word(o, "endobj"); )
            {
                string key = o as string;
                if (key == null || key[0] != '/') continue;
                o = Next();
                if (o == End || Word(o, ">>")) break;
                all[key.Substring(1)] = o;
            }
            deep--;
            return all;
        }

        static bool Word(object o, string word) { return o as string == word; }

        string Name()
        {
            int from = At++;
            bool plain = true;
            for (; At < b.Length && !Ends(b[At]); At++) plain &= b[At] != '#';
            string s = Pdf.West.GetString(b, from, At - from);
            return plain ? s : Regex.Replace(s, "#([0-9A-Fa-f]{2})", delegate(Match m) { return ((char)Convert.ToInt32(m.Groups[1].Value, 16)).ToString(); });
        }

        object Number()
        {
            double v = 0, part = 0;
            bool minus = b[At] == '-';
            for (; At < b.Length; At++)
            {
                int c = b[At];
                if (Digit(c)) { if (part == 0) v = v * 10 + c - '0'; else { v += (c - '0') * part; part /= 10; } }
                else if (c == '.' && part == 0) part = 0.1;
                else if (c != '-' && c != '+') break;
            }
            if (file && part == 0 && !minus && v < int.MaxValue)
            {
                int i = At, from;
                while (i < b.Length && Blank(b[i])) i++;
                for (from = i; i < b.Length && Digit(b[i]); ) i++;
                if (i > from && i < b.Length && Blank(b[i]))
                {
                    while (i < b.Length && Blank(b[i])) i++;
                    if (i < b.Length && b[i] == 'R' && (i + 1 == b.Length || Ends(b[i + 1]))) { At = i + 1; Ref r = new Ref(); r.Id = (int)v; return r; }
                }
            }
            return minus ? -v : v;
        }

        byte[] Text()
        {
            List<byte> all = new List<byte>();
            int open = 1;
            for (At++; At < b.Length; At++)
            {
                int c = b[At];
                if (c == '\\' && At + 1 < b.Length)
                {
                    c = b[++At];
                    int k = "nrtbf".IndexOf((char)c);
                    if (k >= 0) c = "\n\r\t\b\f"[k];
                    else if (c == 10) continue;                                 // the line goes on
                    else if (c == 13) { if (At + 1 < b.Length && b[At + 1] == 10) At++; continue; }
                    else if (c >= '0' && c < '8')
                    {
                        int v = 0;
                        for (int n = 0; n < 3 && At < b.Length && b[At] >= '0' && b[At] < '8'; n++) v = v * 8 + b[At++] - '0';
                        At--; c = v & 255;
                    }
                }
                else if (c == '(') open++;
                else if (c == ')' && --open == 0) { At++; break; }
                all.Add((byte)c);
            }
            return all.ToArray();
        }

        byte[] Hex()
        {
            List<byte> all = new List<byte>();
            int half = -1;
            for (At++; At < b.Length && b[At] != '>'; At++)
            {
                int d = Pdf.Digit(b[At]);
                if (d < 0) continue;
                if (half < 0) half = d; else { all.Add((byte)(half * 16 + d)); half = -1; }
            }
            At++;
            if (half >= 0) all.Add((byte)(half * 16));
            return all.ToArray();
        }
    }

    /// <summary>How the places on something that is drawn become places on the page.</summary>
    struct Matrix
    {
        public double A, B, C, D, E, F;
        public Matrix(double a, double b, double c, double d, double e, double f) { A = a; B = b; C = c; D = d; E = e; F = f; }
        public static readonly Matrix One = new Matrix(1, 0, 0, 1, 0, 0);
        public static Matrix Move(double x, double y) { return new Matrix(1, 0, 0, 1, x, y); }
        /// <summary>First m, then n.</summary>
        public static Matrix operator *(Matrix m, Matrix n) { return new Matrix(m.A * n.A + m.B * n.C, m.A * n.B + m.B * n.D, m.C * n.A + m.D * n.C, m.C * n.B + m.D * n.D, m.E * n.A + m.F * n.C + n.E, m.E * n.B + m.F * n.D + n.F); }
        public double X(double x, double y) { return x * A + y * C + E; }
        public double Y(double x, double y) { return x * B + y * D + F; }
    }

    /// <summary>A font: for the number of a letter what it is, and how wide.</summary>
    sealed class Face
    {
        const string helvetica = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584",
            times = "250 333 408 500 500 833 778 180 333 333 500 564 250 333 250 278 500 500 500 500 500 500 500 500 500 500 278 278 564 564 564 444 921 722 667 667 722 611 556 722 722 333 389 722 611 889 722 722 556 722 667 556 611 722 722 944 722 722 611 333 278 333 469 500 333 444 500 444 500 444 333 500 500 278 278 500 278 778 500 500 500 500 333 389 278 500 500 722 500 500 444 480 200 480 541";

        /// <summary>What letters are called in a font: "period" is a dot. The accents stand behind their letter, as in "eacute".</summary>
        static readonly Dictionary<string, string> names = Names("space= exclam=! quotedbl=\" numbersign=# dollar=$ percent=% ampersand=& quotesingle=' parenleft=( parenright=) asterisk=* plus=+ comma=, hyphen=- sfthyphen=- minus=- period=. slash=/ fraction=/ " +
            "zero=0 one=1 two=2 three=3 four=4 five=5 six=6 seven=7 eight=8 nine=9 colon=: semicolon=; less=< equal== greater=> question=? at=@ bracketleft=[ backslash=\\ bracketright=] asciicircum=^ underscore=_ grave=` " +
            "braceleft={ bar=| braceright=} asciitilde=~ Euro=€ quotesinglbase=‚ florin=ƒ quotedblbase=„ ellipsis=… dagger=† daggerdbl=‡ perthousand=‰ guilsinglleft=‹ guilsinglright=› quoteleft=‘ quoteright=’ quotedblleft=“ quotedblright=” " +
            "bullet=• endash=– emdash=— trademark=™ exclamdown=¡ cent=¢ sterling=£ currency=¤ yen=¥ brokenbar=¦ section=§ copyright=© ordfeminine=ª guillemotleft=« guillemotright=» logicalnot=¬ registered=® degree=° plusminus=± " +
            "twosuperior=² threesuperior=³ onesuperior=¹ mu=µ paragraph=¶ periodcentered=· ordmasculine=º onequarter=¼ onehalf=½ threequarters=¾ questiondown=¿ AE=Æ ae=æ OE=Œ oe=œ Oslash=Ø oslash=ø Eth=Ð eth=ð Thorn=Þ thorn=þ germandbls=ß " +
            "multiply=× divide=÷ dotlessi=ı Lslash=Ł lslash=ł ff=ff fi=fi fl=fl ffi=ffi ffl=ffl rupee=₹ indianrupee=₹ notequal=≠ lessequal=≤ greaterequal=≥ nbspace= nonbreakingspace=");
        static readonly string[] accents = { "grave\u0300", "acute\u0301", "circumflex\u0302", "tilde\u0303", "macron\u0304", "breve\u0306", "dotaccent\u0307", "dieresis\u0308", "ring\u030A", "hungarumlaut\u030B", "caron\u030C", "cedilla\u0327", "ogonek\u0328" };

        static Dictionary<string, string> Names(string all)
        {
            Dictionary<string, string> names = new Dictionary<string, string>();
            foreach (string x in all.Split(' ')) { int i = x.IndexOf('='); names[x.Substring(0, i)] = i + 1 == x.Length ? " " : x.Substring(i + 1); }
            return names;
        }

        public bool Two;                                                        // a letter has two bytes
        public double Other;                                                    // how wide those are that are not in the list
        public readonly Dictionary<int, string> Says = new Dictionary<int, string>();
        public readonly Dictionary<int, double> Wide = new Dictionary<int, double>();
        public readonly Dictionary<int, int> Known = new Dictionary<int, int>();       // another number under which its width is known

        /// <summary>The letters of a font that everyone has, so that the file does not tell their width.</summary>
        public void Common(string font)
        {
            bool bold = font.Contains("Bold");
            Other = font.Contains("Courier") ? 0.6 : 0.5;
            if (font.Contains("Courier")) return;
            string[] w = (font.Contains("Times") || font.Contains("Serif") || font.Contains("Roman") ? times : helvetica).Split(' ');
            for (int i = 0; i < w.Length; i++) Wide[32 + i] = int.Parse(w[i]) * (bold && i > 25 ? 0.00105 : 0.001);
        }

        /// <summary>The letter with this name; "" when nobody but the font knows it.</summary>
        public static string Letter(string name)
        {
            string s;
            int n;
            if (name.Length < 4 && int.TryParse(name, out n)) return n < 32 ? "" : Encoding.GetEncoding(1252).GetString(new byte[] { (byte)n });
            if (name.Length == 1 || names.TryGetValue(name, out s) && (name = s) != null) return name;
            int dot = name.IndexOf('.');                                        // "one.tab"
            if (dot > 0) return Letter(name.Substring(0, dot));
            if (name.IndexOf('_') > 0) return string.Join("", Array.ConvertAll<string, string>(name.Split('_'), Letter));       // "f_i"
            Match m = Regex.Match(name, "^u(?:ni)?([0-9A-F]{4,5})");
            if (m.Success) return Sign(Convert.ToInt32(m.Groups[1].Value, 16));
            foreach (string a in accents) if (name.Length == a.Length && name.EndsWith(a.Substring(0, a.Length - 1), StringComparison.Ordinal)) return (name.Substring(0, 1) + a[a.Length - 1]).Normalize();
            return "";
        }

        static string Sign(int c) { return c < 0x10000 ? ((char)c).ToString() : c < 0x110000 ? char.ConvertFromUtf32(c) : ""; }

        /// <summary>The list that says for the numbers of letters what they are.</summary>
        public void Codes(byte[] list)
        {
            Scan s = new Scan(list, 0, false);
            List<object> row = new List<object>();
            for (object o; (o = s.Next()) != Scan.End; )
            {
                string word = o as string;
                if (word == null || word[0] == '/') { row.Add(o); continue; }
                if (word == "endcodespacerange") Two = row.Count == 0 || (row[0] as byte[] ?? new byte[2]).Length > 1;
                else if (word == "endcidrange") for (int i = 0; i + 2 < row.Count; i += 3) for (int k = Code(row[i]), more = (row[i + 2] is double ? (int)(double)row[i + 2] : k) - k; more != 0 && k <= Code(row[i + 1]); k++) Known[k] = k + more;
                else if (word == "endcidchar") for (int i = 0; i + 1 < row.Count; i += 2) Known[Code(row[i])] = row[i + 1] is double ? (int)(double)row[i + 1] : 0;
                else if (word == "endbfchar") for (int i = 0; i + 1 < row.Count; i += 2) Put(Code(row[i]), row[i + 1] as byte[], 0);
                else if (word == "endbfrange")
                    for (int i = 0; i + 2 < row.Count; i += 3)
                    {
                        int from = Code(row[i]), to = Math.Min(Code(row[i + 1]), from + 65535);
                        List<object> each = row[i + 2] as List<object>;
                        for (int k = from; k <= to; k++) if (each == null) Put(k, row[i + 2] as byte[], k - from); else if (k - from < each.Count) Put(k, each[k - from] as byte[], 0);
                    }
                row.Clear();
            }
        }

        static int Code(object o) { int n = 0; foreach (byte x in o as byte[] ?? new byte[0]) n = n << 8 | x; return n; }

        void Put(int code, byte[] text, int more)
        {
            if (text == null || code < 0) return;
            string s = text.Length == 1 ? ((char)text[0]).ToString() : Encoding.BigEndianUnicode.GetString(text);
            if (more > 0 && s != "") s = s.Substring(0, s.Length - 1) + (char)(s[s.Length - 1] + more);
            Says[code] = s;
        }
    }

    /// <summary>What a page is drawn on: letters and lines.</summary>
    interface ISheet
    {
        /// <param name="x">Where the letter begins, and to X where it ends; both on the line it stands on.</param>
        /// <param name="a">In which direction one reads.</param>
        void Letter(string say, double x, double y, double toX, double toY, double a, double b, double size);
        /// <summary>The next letter may stand elsewhere.</summary>
        void Moved();
        void Rule(double x, double y, double toX, double toY);
    }

    sealed class Pdf
    {
        public static readonly Encoding West = Encoding.GetEncoding(28591);     // one byte for a letter
        struct Spot { public byte[] In; public int At, Turn; }

        readonly byte[] file;
        readonly Dictionary<int, Spot> spots = new Dictionary<int, Spot>();     // where each object is
        readonly Dictionary<int, object> known = new Dictionary<int, object>();
        readonly Dictionary<object, Face> faces = new Dictionary<object, Face>();
        readonly Dictionary<string, object> root;
        byte[] key;                                                             // for a file that is locked against changes, but not against reading
        string method = "";

        public static int Digit(int c) { return c >= '0' && c <= '9' ? c - '0' : (c |= 32) >= 'a' && c <= 'f' ? c - 'a' + 10 : -1; }

        public Pdf(byte[] file)
        {
            // The list at the end of the file, which says where each object is, is wrong in many files. So all objects are looked for.
            this.file = file;
            List<KeyValuePair<int, Spot>> order = new List<KeyValuePair<int, Spot>>();
            List<int> packs = new List<int>();                                  // those that have others in them
            Dictionary<string, object> last = null, locked = null;
            for (int i = 0; i + 3 < file.Length; i++)
            {
                int c = file[i];
                if (c == 'o' && file[i + 1] == 'b' && file[i + 2] == 'j')
                {
                    int k = i - 1, id, turn;
                    if (Before(ref k, out turn) && Before(ref k, out id)) { Spot s = new Spot(); s.In = file; s.At = i + 3; s.Turn = turn; order.Add(new KeyValuePair<int, Spot>(id, s)); spots[id] = s; }
                    i += 2;
                }
                else if (c == 's' && Is(i, "stream") && i > 0 && file[i - 1] != 'd' && order.Count > 0)
                {
                    Dictionary<string, object> d = new Scan(file, order[order.Count - 1].Value.At, true).Next() as Dictionary<string, object>;
                    if (d == null) continue;
                    string kind = Get(d, "Type") as string;
                    if (kind == "/ObjStm") packs.Add(order.Count - 1);
                    if (kind == "/XRef") { if (d.ContainsKey("Root")) last = d; if (d.ContainsKey("Encrypt")) locked = d; }
                    Flow f = Stream(d, i + 6);
                    i = f.At + f.Size;
                }
                else if (c == 't' && Is(i, "trailer"))
                {
                    Dictionary<string, object> d = new Scan(file, i + 7, true).Next() as Dictionary<string, object>;
                    if (d == null) continue;
                    if (d.ContainsKey("Root")) last = d;
                    if (d.ContainsKey("Encrypt")) locked = d;
                }
            }
            if (locked != null) Unlock(Map(Get(locked, "Encrypt")), Get(locked, "ID") as List<object>);
            foreach (int n in packs)
            {
                Flow f = Load(order[n].Key) as Flow;
                if (f == null || spots[order[n].Key].At != order[n].Value.At) continue;        // an older one with the same number
                byte[] b = Data(f);
                int first = (int)Number(Get(f.Head, "First"), 0), count = (int)Number(Get(f.Head, "N"), 0);
                Scan s = new Scan(b, 0, false);
                for (int i = 0; i < count; i++)
                {
                    object id = s.Next(), at = s.Next();
                    if (!(id is double) || !(at is double)) break;
                    Spot x, old;
                    x = new Spot(); x.In = b; x.At = first + (int)(double)at;
                    if (!spots.TryGetValue((int)(double)id, out old) || old.In != file || old.At < f.At) spots[(int)(double)id] = x;
                }
            }
            known.Clear();
            root = last == null ? null : Map(Get(last, "Root"));
            if (Get(root, "Pages") == null) foreach (int id in new List<int>(spots.Keys)) { Dictionary<string, object> d = Load(id) as Dictionary<string, object>; if (Get(d, "Type") as string == "/Catalog") root = d; }
        }

        /// <summary>The number that ends here, with blanks behind it.</summary>
        bool Before(ref int k, out int number)
        {
            int end, unit = 1;
            for (number = 0, end = k; k >= 0 && Scan.Blank(file[k]); ) k--;
            if (k == end) return false;
            for (end = k; k >= 0 && end - k < 9 && Scan.Digit(file[k]); unit *= 10) number += (file[k--] - '0') * unit;
            return k < end;
        }

        bool Is(int at, string word) { if (at < 0 || at + word.Length > file.Length) return false; for (int i = 0; i < word.Length; i++) if (file[at + i] != word[i]) return false; return true; }

        // ---------- objects ----------
        object Load(int id)
        {
            object o;
            Spot s;
            if (known.TryGetValue(id, out o)) return o;
            if (!spots.TryGetValue(id, out s)) return null;
            known[id] = null;                                                   // for one that speaks of itself
            Scan scan = new Scan(s.In, s.At, true);
            o = scan.Next();
            Dictionary<string, object> d = o as Dictionary<string, object>;
            if (d != null && s.In == file)
            {
                scan.Skip();
                if (Is(scan.At, "stream")) { Flow f = Stream(d, scan.At + 6); f.Id = id; f.Turn = s.Turn; o = f; }
            }
            return known[id] = o == Scan.End ? null : o;
        }

        /// <param name="at">Behind the word "stream".</param>
        Flow Stream(Dictionary<string, object> d, int at)
        {
            Flow f = new Flow();
            if (at < file.Length && file[at] == 13) at++;
            if (at < file.Length && file[at] == 10) at++;
            double size = Number(Get(d, "Length"), -1);
            int end = size < 0 || at + size > file.Length ? -1 : at + (int)size, k = end;
            while (k >= 0 && k < file.Length && k < end + 3 && Scan.Blank(file[k])) k++;
            if (!Is(k, "endstream")) for (end = at; end < file.Length && !(file[end] == 'e' && (Is(end, "endstream") || Is(end, "endobj"))); ) end++;
            f.Head = d; f.At = at; f.Size = end - at;
            return f;
        }

        object Get(object o) { for (int i = 0; o is Ref && i < 20; i++) o = Load(((Ref)o).Id); return o; }
        object Get(Dictionary<string, object> d, string name) { object o; return d != null && d.TryGetValue(name, out o) ? Get(o) : null; }
        Dictionary<string, object> Map(object o) { o = Get(o); Flow f = o as Flow; return f == null ? o as Dictionary<string, object> : f.Head; }
        static double Number(object o, double other) { return o is double ? (double)o : other; }
        double Number(List<object> all, int i) { return all != null && i < all.Count ? Number(Get(all[i]), 0) : 0; }

        // ---------- a file that is locked, with no password to read it ----------
        void Unlock(Dictionary<string, object> d, List<object> id)
        {
            byte[] pad = { 0x28, 0xBF, 0x4E, 0x5E, 0x4E, 0x75, 0x8A, 0x41, 0x64, 0x00, 0x4E, 0x56, 0xFF, 0xFA, 0x01, 0x08, 0x2E, 0x2E, 0x00, 0xB6, 0xD0, 0x68, 0x3E, 0x80, 0x2F, 0x0C, 0xA9, 0xFE, 0x64, 0x53, 0x69, 0x7A };
            int v = (int)Number(Get(d, "V"), 0), r = (int)Number(Get(d, "R"), 0), size = v == 1 ? 5 : Math.Max(5, Math.Min(16, (int)Number(Get(d, "Length"), 40) / 8));
            method = "/V2";
            if (v > 3)
            {
                string name = Get(d, "StmF") as string ?? "/Identity";
                if (name == "/Identity") return;
                method = Get(Map(Get(Map(Get(d, "CF")), name.Substring(1))), "CFM") as string ?? "";
                size = 16;
            }
            if (r < 5)
            {
                MemoryStream m = new MemoryStream();
                byte[] o = Get(d, "O") as byte[], first = id == null || id.Count == 0 ? new byte[0] : Get(id[0]) as byte[] ?? new byte[0];
                int may = unchecked((int)(long)Number(Get(d, "P"), 0));
                m.Write(pad, 0, 32); m.Write(Part(o, 0, 32), 0, 32); m.Write(BitConverter.GetBytes(may), 0, 4); m.Write(first, 0, first.Length);
                if (r > 3 && Get(d, "EncryptMetadata") is bool && !(bool)Get(d, "EncryptMetadata")) m.Write(new byte[] { 255, 255, 255, 255 }, 0, 4);
                MD5 md5 = MD5.Create();
                byte[] h = md5.ComputeHash(m.ToArray());
                if (r > 2) for (int i = 0; i < 50; i++) h = md5.ComputeHash(h, 0, size);
                key = Part(h, 0, size);
            }
            else
            {
                byte[] salt = Part(Get(d, "U") as byte[], 40, 8), h = new SHA256Managed().ComputeHash(salt);
                for (int n = 0, end = 0; r > 5 && (n < 64 || end > n - 32); n++)
                {
                    byte[] many = new byte[64 * h.Length];
                    for (int i = 0; i < 64; i++) Buffer.BlockCopy(h, 0, many, i * h.Length, h.Length);
                    many = Aes(many, Part(h, 0, 16), Part(h, 16, 16), PaddingMode.None, true);
                    int sum = 0;
                    for (int i = 0; i < 16; i++) sum += many[i];
                    h = (sum % 3 == 0 ? (HashAlgorithm)new SHA256Managed() : sum % 3 == 1 ? (HashAlgorithm)new SHA384Managed() : new SHA512Managed()).ComputeHash(many);
                    end = many[many.Length - 1];
                }
                key = Aes(Part(Get(d, "UE") as byte[], 0, 32), Part(h, 0, 32), new byte[16], PaddingMode.None, false);
            }
        }

        static byte[] Part(byte[] b, int at, int size)
        {
            if (b == null || at + size > b.Length) throw new InvalidDataException("damaged");
            byte[] p = new byte[size];
            Buffer.BlockCopy(b, at, p, 0, size);
            return p;
        }

        static byte[] Aes(byte[] b, byte[] key, byte[] start, PaddingMode pad, bool shut)
        {
            using (RijndaelManaged a = new RijndaelManaged())
            {
                a.Mode = CipherMode.CBC; a.Padding = pad; a.Key = key; a.IV = start;
                using (ICryptoTransform t = shut ? a.CreateEncryptor() : a.CreateDecryptor()) return t.TransformFinalBlock(b, 0, b.Length);
            }
        }

        byte[] Open(byte[] b, Flow f)
        {
            byte[] k = key;
            bool aes = method.StartsWith("/AES");
            if (method != "/AESV3")
            {
                MemoryStream m = new MemoryStream();
                m.Write(key, 0, key.Length); m.Write(BitConverter.GetBytes(f.Id), 0, 3); m.Write(BitConverter.GetBytes(f.Turn), 0, 2);
                if (aes) m.Write(new byte[] { 0x73, 0x41, 0x6C, 0x54 }, 0, 4);
                k = Part(MD5.Create().ComputeHash(m.ToArray()), 0, Math.Min(16, key.Length + 5));
            }
            if (aes)
            {
                if (b.Length < 32) return new byte[0];
                b = Aes(Part(b, 16, (b.Length - 16) & ~15), k, Part(b, 0, 16), PaddingMode.None, false);
                int more = b[b.Length - 1];
                return more > 0 && more < 17 ? Part(b, 0, b.Length - more) : b;
            }
            byte[] s = new byte[256];                                           // RC4
            for (int i = 0; i < 256; i++) s[i] = (byte)i;
            for (int i = 0, j = 0; i < 256; i++) { j = j + s[i] + k[i % k.Length] & 255; byte x = s[i]; s[i] = s[j]; s[j] = x; }
            for (int n = 0, i = 0, j = 0; n < b.Length; n++) { i = i + 1 & 255; j = j + s[i] & 255; byte x = s[i]; s[i] = s[j]; s[j] = x; b[n] ^= s[s[i] + s[j] & 255]; }
            return b;
        }

        // ---------- what is in a stream ----------
        List<object> Each(object o) { o = Get(o); return o as List<object> ?? new List<object>(new object[] { o }); }

        /// <summary>The bytes of a stream; none for a picture.</summary>
        byte[] Data(Flow f) { string left; byte[] b = Data(f, out left); return left == null ? b : new byte[0]; }

        /// <param name="left">The way in which a picture is packed, which only its own program knows how to undo; null when all is undone.</param>
        byte[] Data(Flow f, out string left)
        {
            left = null;
            byte[] b = Part(file, f.At, f.Size);
            if (key != null && method != "/None" && Get(f.Head, "Type") as string != "/XRef") b = Open(b, f);
            List<object> how = Each(Get(f.Head, "Filter")), with = Each(Get(f.Head, "DecodeParms"));
            for (int i = 0; i < how.Count; i++)
            {
                string name = Get(how[i]) as string;
                Dictionary<string, object> d = i < with.Count ? Map(with[i]) : null;
                if (name == null || name == "/Crypt") continue;
                if (name == "/FlateDecode" || name == "/Fl") b = Rows(Inflate(b), d);
                else if (name == "/LZWDecode" || name == "/LZW") b = Rows(Lzw(b, (int)Number(Get(d, "EarlyChange"), 1)), d);
                else if (name == "/ASCII85Decode" || name == "/A85") b = Ascii85(b);
                else if (name == "/ASCIIHexDecode" || name == "/AHx") b = new Scan(West.GetBytes("<" + West.GetString(b)), 0, false).Next() as byte[];
                else if (name == "/RunLengthDecode" || name == "/RL") b = Runs(b);
                else { left = name; break; }
            }
            return b;
        }

        const int Most = 100 << 20;                                             // no page has as much as that

        static byte[] Inflate(byte[] b)
        {
            MemoryStream all = new MemoryStream();
            if (b.Length < 3) return b;
            using (DeflateStream z = new DeflateStream(new MemoryStream(b, 2, b.Length - 2), CompressionMode.Decompress))
            {
                byte[] part = new byte[1 << 16];
                try { for (int n; (n = z.Read(part, 0, part.Length)) > 0 && all.Length < Most; ) all.Write(part, 0, n); }
                catch (InvalidDataException) { }                                // cut off, or damaged: up to there
                catch (IOException) { }
            }
            return all.ToArray();
        }

        /// <summary>Some streams only have the difference to the row above, and to the left.</summary>
        byte[] Rows(byte[] b, Dictionary<string, object> d)
        {
            int kind = (int)Number(Get(d, "Predictor"), 1);
            if (kind < 10) return b;
            int one = Math.Max(1, (int)(Number(Get(d, "Colors"), 1) * Number(Get(d, "BitsPerComponent"), 8)) / 8), wide = ((int)(Number(Get(d, "Columns"), 1) * Number(Get(d, "Colors"), 1) * Number(Get(d, "BitsPerComponent"), 8)) + 7) / 8;
            byte[] all = new byte[(b.Length + wide) / (wide + 1) * wide];
            for (int from = 0, to = 0; from < b.Length; to += wide)
            {
                int how = b[from++];
                for (int i = 0; i < wide && from < b.Length; i++, from++)
                {
                    int left = i < one ? 0 : all[to + i - one], up = to == 0 ? 0 : all[to + i - wide], over = i < one || to == 0 ? 0 : all[to + i - wide - one], add = 0;
                    if (how == 1) add = left; else if (how == 2) add = up; else if (how == 3) add = (left + up) / 2;
                    else if (how == 4) { int p = left + up - over, x = Math.Abs(p - left), y = Math.Abs(p - up), z = Math.Abs(p - over); add = x <= y && x <= z ? left : y <= z ? up : over; }
                    all[to + i] = (byte)(b[from] + add);
                }
            }
            return all;
        }

        static byte[] Lzw(byte[] b, int early)
        {
            MemoryStream all = new MemoryStream();
            byte[][] table = new byte[4097][];
            int size = 258, bits = 9, have = 0, left = 0;
            byte[] old = null;
            foreach (byte x in b)
            {
                have = have << 8 | x; left += 8;
                if (left < bits) continue;
                int code = have >> left - bits & (1 << bits) - 1;
                left -= bits;
                if (code == 257) break;
                if (code == 256) { size = 258; bits = 9; old = null; continue; }
                byte[] now = code < 256 ? new byte[] { (byte)code } : code < size ? table[code] : null;
                if (now == null) { if (old == null) break; now = new byte[old.Length + 1]; Buffer.BlockCopy(old, 0, now, 0, old.Length); now[old.Length] = old[0]; }
                all.Write(now, 0, now.Length);
                if (old != null && size < 4096) { byte[] more = new byte[old.Length + 1]; Buffer.BlockCopy(old, 0, more, 0, old.Length); more[old.Length] = now[0]; table[size++] = more; }
                old = now;
                bits = size + early > 2047 ? 12 : size + early > 1023 ? 11 : size + early > 511 ? 10 : 9;
            }
            return all.ToArray();
        }

        static byte[] Ascii85(byte[] b)
        {
            List<byte> all = new List<byte>();
            uint v = 0;
            int n = 0;
            foreach (byte x in b)
            {
                if (x == '~') break;
                if (x == 'z' && n == 0) { for (int i = 0; i < 4; i++) all.Add(0); continue; }
                if (x < '!' || x > 'u') continue;
                v = unchecked(v * 85 + x - '!');
                if (++n == 5) { for (int i = 24; i >= 0; i -= 8) all.Add((byte)(v >> i)); v = 0; n = 0; }
            }
            if (n > 1)
            {
                for (int i = n; i < 5; i++) v = unchecked(v * 85 + 84);
                for (int i = 0; i < n - 1; i++) all.Add((byte)(v >> 24 - 8 * i));
            }
            return all.ToArray();
        }

        static byte[] Runs(byte[] b)
        {
            List<byte> all = new List<byte>();
            for (int i = 0; i < b.Length && b[i] != 128; )
            {
                int n = b[i++];
                if (n < 128) for (n++; n > 0 && i < b.Length; n--) all.Add(b[i++]);
                else if (i < b.Length) { for (n = 257 - n; n > 0; n--) all.Add(b[i]); i++; }
            }
            return all.ToArray();
        }

        // ---------- pages ----------
        /// <summary>All pages, in their order.</summary>
        public List<Dictionary<string, object>> Pages()
        {
            List<Dictionary<string, object>> all = new List<Dictionary<string, object>>();
            Below(Get(root, "Pages"), new Dictionary<string, object>(), all, new Dictionary<object, bool>());
            if (all.Count > 0) return all;
            List<int> ids = new List<int>(spots.Keys);
            ids.Sort();
            foreach (int id in ids) { Dictionary<string, object> d = Load(id) as Dictionary<string, object>; if (Get(d, "Type") as string == "/Page") all.Add(d); }
            return all;
        }

        // ---------- scans ----------
        /// <summary>The pages of a scan, one after the other: for each its picture, as a file, and how far that is to be turned to the right. Null in place of the picture when a page has more than one, or one in a form that Windows does not know.</summary>
        public IEnumerable<KeyValuePair<byte[], int>> Scans()
        {
            foreach (Dictionary<string, object> p in Pages())
            {
                List<Flow> found = new List<Flow>();
                Pictures(Map(Get(p, "Resources")), found, 0);
                found.Sort(delegate(Flow a, Flow b) { return Area(b).CompareTo(Area(a)); });
                double sum = 0;
                foreach (Flow f in found) sum += Area(f);
                if (sum == 0) continue;                                         // an empty page
                yield return new KeyValuePair<byte[], int>(sum > 1.25 * Area(found[0]) ? null : Picture(found[0]), ((int)Number(Get(p, "Rotate"), 0) % 360 + 360) % 360);
            }
        }

        double Area(Flow f) { return Number(Get(f.Head, "Width"), 0) * Number(Get(f.Head, "Height"), 0); }

        void Pictures(Dictionary<string, object> with, List<Flow> found, int deep)
        {
            Dictionary<string, object> all = Map(Get(with, "XObject"));
            if (all == null || deep > 5) return;
            foreach (object o in all.Values)
            {
                Flow f = Get(o) as Flow;
                if (f == null) continue;
                string kind = Get(f.Head, "Subtype") as string;
                if (kind == "/Image" && !found.Contains(f)) found.Add(f);
                if (kind == "/Form") Pictures(Map(Get(f.Head, "Resources")), found, deep + 1);
            }
        }

        /// <summary>A picture as a file: a JPEG as it is; dots, and the pages of a fax, as a TIFF. Null for others.</summary>
        byte[] Picture(Flow f)
        {
            string left;
            byte[] b = Data(f, out left);
            if (left == "/DCTDecode" || left == "/DCT") return b;
            Dictionary<string, object> d = f.Head, how = Map(Each(Get(d, "DecodeParms"))[Each(Get(d, "DecodeParms")).Count - 1]);
            int wide = (int)Number(Get(d, "Width"), 0), high = (int)Number(Get(d, "Height"), 0);
            bool other = Number(Each(Get(d, "Decode"))[0], 0) == 1;             // black and white the other way round
            if (left == "/CCITTFaxDecode" || left == "/CCF")
            {
                double k = Number(Get(how, "K"), 0);
                if (Get(how, "EncodedByteAlign") is bool && (bool)Get(how, "EncodedByteAlign")) return null;
                other ^= Get(how, "BlackIs1") is bool && (bool)Get(how, "BlackIs1");
                return Tiff((int)Number(Get(how, "Columns"), 1728), high, 1, 1, k < 0 ? 4 : 3, other ? 1 : 0, k > 0 ? 1 : 0, b);
            }
            object colour = Get(d, "ColorSpace");
            string kind = colour as string ?? Get(Each(colour)[0]) as string;
            Flow table = kind == "/ICCBased" ? Get(Each(colour)[1]) as Flow : null;
            int bits = (int)Number(Get(d, "BitsPerComponent"), 1), parts = table != null ? (int)Number(Get(table.Head, "N"), 0) : kind == "/DeviceRGB" || kind == "/CalRGB" ? 3 : kind == null || kind == "/DeviceGray" || kind == "/CalGray" ? 1 : 0;
            if (left != null || parts != 1 && parts != 3 || bits != 8 && (bits != 1 || parts != 1) || b.Length < (long)(wide * parts * bits + 7) / 8 * high) return null;
            return Tiff(wide, high, bits, parts, 1, parts == 3 ? 2 : other ? 0 : 1, 0, b);
        }

        static byte[] Tiff(int wide, int high, int bits, int parts, int packed, int light, int fax, byte[] b)
        {
            int[] all = { 256, wide, 257, high, 258, bits, 259, packed, 262, light, 273, 0, 277, parts, 278, high, 279, b.Length, 292, fax }, small = { 258, 259, 262, 277 };       // the sign of each field, and what it says; those that have two bytes
            int n = packed == 3 ? 10 : 9, end = 8 + 2 + 12 * n + 4;
            BinaryWriter to = new BinaryWriter(new MemoryStream());
            to.Write(0x002A4949); to.Write(8); to.Write((short)n);
            for (int i = 0; i < 2 * n; i += 2)
            {
                bool three = all[i] == 258 && parts == 3;                       // these do not fit in: they stand after the list
                to.Write((short)all[i]); to.Write((short)(Array.IndexOf(small, all[i]) < 0 ? 4 : 3)); to.Write(three ? 3 : 1);
                to.Write(three ? end : all[i] == 273 ? end + 6 : all[i + 1]);
            }
            to.Write(0);
            for (int i = 0; i < 3; i++) to.Write((short)bits);
            to.Write(b);
            return ((MemoryStream)to.BaseStream).ToArray();
        }

        void Below(object node, Dictionary<string, object> above, List<Dictionary<string, object>> all, Dictionary<object, bool> seen)
        {
            Dictionary<string, object> d = Map(node);
            if (d == null || seen.ContainsKey(d)) return;
            seen[d] = true;
            foreach (string k in new string[] { "Resources", "Rotate" }) if (!d.ContainsKey(k) && above.ContainsKey(k)) d[k] = above[k];
            List<object> kids = Get(d, "Kids") as List<object>;
            if (kids == null) all.Add(d); else foreach (object k in kids) Below(k, d, all, seen);
        }

        /// <summary>Everything on a page: also what was filled into a form.</summary>
        public void Draw(Dictionary<string, object> page, ISheet to)
        {
            State s = new State();
            int turn = ((int)Number(Get(page, "Rotate"), 0) / 90 % 4 + 4) % 4;
            s.M = turn == 1 ? new Matrix(0, -1, 1, 0, 0, 0) : turn == 2 ? new Matrix(-1, 0, 0, -1, 0, 0) : turn == 3 ? new Matrix(0, 1, -1, 0, 0, 0) : Matrix.One;
            MemoryStream all = new MemoryStream();
            foreach (object o in Each(Get(page, "Contents"))) { Flow f = Get(o) as Flow; if (f == null) continue; byte[] b = Data(f); all.Write(b, 0, b.Length); all.WriteByte(10); }
            Draw(all.ToArray(), Map(Get(page, "Resources")), s, to, 0);
            foreach (object o in Each(Get(page, "Annots")))
            {
                Dictionary<string, object> d = Map(o);
                string kind = Get(d, "Subtype") as string;
                if (kind != "/Widget" && kind != "/FreeText" || ((int)Number(Get(d, "F"), 0) & 2) != 0) continue;       // that one is hidden
                byte[] value = key == null && kind == "/Widget" && Regex.IsMatch(Field(d, "FT") as string ?? "", "^/(Tx|Ch)$") ? Field(d, "V") as byte[] : null;
                List<object> at = Get(d, "Rect") as List<object>;
                if (at != null && value != null) { Fill(Said(value), at, s.M, to); continue; }
                object look = Get(Map(Get(d, "AP")), "N");
                Flow f = look as Flow ?? Get(look as Dictionary<string, object>, (Get(d, "AS") as string ?? "/").Substring(1)) as Flow;
                List<object> box = f == null ? null : Get(f.Head, "BBox") as List<object>;
                if (at == null || box == null) continue;
                Matrix m = Six(Get(f.Head, "Matrix") as List<object>);
                State x = s.Copy();
                x.M = Matrix.Move(Math.Min(Number(at, 0), Number(at, 2)) - Math.Min(m.X(Number(box, 0), Number(box, 1)), m.X(Number(box, 2), Number(box, 3))), Math.Min(Number(at, 1), Number(at, 3)) - Math.Min(m.Y(Number(box, 0), Number(box, 1)), m.Y(Number(box, 2), Number(box, 3)))) * x.M;
                Form(f, Map(Get(page, "Resources")), x, to, 0);
            }
        }

        /// <summary>What a field of a form says; it can stand in the one above it.</summary>
        object Field(Dictionary<string, object> d, string name) { object o = null; for (int i = 0; d != null && o == null && i < 9; i++) { o = Get(d, name); d = Map(Get(d, "Parent")); } return o; }

        /// <summary>Writes into a field, as wide as it is.</summary>
        void Fill(string text, List<object> at, Matrix m, ISheet to)
        {
            string[] lines = text.Replace("\r\n", "\n").Split('\r', '\n');
            double left = Math.Min(Number(at, 0), Number(at, 2)), low = Math.Min(Number(at, 1), Number(at, 3)), wide = Math.Abs(Number(at, 2) - Number(at, 0)), high = Math.Abs(Number(at, 3) - Number(at, 1)), size = Math.Min(10, high / lines.Length);
            for (int i = 0; i < lines.Length; i++)
                for (int k = 0; k < lines[i].Length; k++)
                {
                    double step = Math.Min(0.5 * size, wide / (lines[i].Length + 1)), x = left + (k + 0.5) * step, y = lines.Length == 1 ? low + high / 2 - 0.3 * size : low + high - (i + 0.8) * size;
                    to.Letter(lines[i].Substring(k, 1), m.X(x, y), m.Y(x, y), m.X(x + step, y), m.Y(x + step, y), m.A, m.B, size);
                }
        }

        sealed class State
        {
            public Matrix M;
            public Face Font;
            public double Size, Letter, Space, Wide = 1, Lead, Rise;
            public State Copy() { return (State)MemberwiseClone(); }
        }

        Matrix Six(List<object> x) { return x == null || x.Count < 6 ? Matrix.One : new Matrix(Number(x, 0), Number(x, 1), Number(x, 2), Number(x, 3), Number(x, 4), Number(x, 5)); }

        void Form(Flow f, Dictionary<string, object> with, State s, ISheet to, int deep)
        {
            if (deep > 12) return;
            s = s.Copy();
            s.M = Six(Get(f.Head, "Matrix") as List<object>) * s.M;
            Draw(Data(f), Map(Get(f.Head, "Resources")) ?? with, s, to, deep + 1);
        }

        /// <summary>A line that was drawn, or the corners of an area.</summary>
        sealed class Path { public readonly List<double> X = new List<double>(), Y = new List<double>(); public bool Closed; public void Add(double x, double y) { X.Add(x); Y.Add(y); } }

        void Draw(byte[] b, Dictionary<string, object> with, State s, ISheet to, int deep)
        {
            Scan scan = new Scan(b, 0, false);
            List<object> x = new List<object>();                                // what stands before the word that says what to do with it
            Stack<State> kept = new Stack<State>();
            Stack<string> spoken = new Stack<string>();                         // what is really written, where the letters do not say it
            List<Path> paths = new List<Path>();
            Matrix text = Matrix.One, line = text;
            for (object o; (o = scan.Next()) != Scan.End; )
            {
                string word = o as string;
                if (word == null || word[0] == '/') { x.Add(o); continue; }
                Matrix m = s.M;
                Path p = paths.Count > 0 ? paths[paths.Count - 1] : null;
                double a = Number(x, 0), c = Number(x, 1), d = Number(x, 2), e = Number(x, 3);
                switch (word)
                {
                    case "q": kept.Push(s.Copy()); break;
                    case "Q": if (kept.Count > 0) s = kept.Pop(); break;
                    case "cm": s.M = Six(x) * m; break;
                    case "BT": text = line = Matrix.One; break;
                    case "Tf": s.Font = Font(x.Count > 1 && x[0] is string ? Get(Map(Get(with, "Font")), ((string)x[0]).Substring(1)) : null); s.Size = c; break;
                    case "gs":
                        List<object> font = x.Count > 0 && x[0] is string ? Get(Map(Get(Map(Get(with, "ExtGState")), ((string)x[0]).Substring(1))), "Font") as List<object> : null;
                        if (font != null) { s.Font = Font(font[0]); s.Size = Number(font, 1); }
                        break;
                    case "Tc": s.Letter = a; break;
                    case "Tw": s.Space = a; break;
                    case "Tz": s.Wide = a / 100; break;
                    case "TL": s.Lead = a; break;
                    case "Ts": s.Rise = a; break;
                    case "TD": s.Lead = -c; goto case "Td";
                    case "Td": text = line = Matrix.Move(a, c) * line; break;
                    case "Tm": text = line = Six(x); break;
                    case "T*": text = line = Matrix.Move(0, -s.Lead) * line; break;
                    case "\"": s.Space = a; s.Letter = c; goto case "'";
                    case "'": text = line = Matrix.Move(0, -s.Lead) * line; goto case "Tj";
                    case "Tj": if (x.Count > 0) Show(x[x.Count - 1] as byte[], s, ref text, spoken, true, to); break;
                    case "TJ":
                        bool first = true;
                        foreach (object y in x.Count > 0 ? x[0] as List<object> ?? new List<object>() : new List<object>())
                            if (y is double) text = Matrix.Move(-(double)y / 1000 * s.Size * s.Wide, 0) * text; else { Show(y as byte[], s, ref text, spoken, first, to); first = false; }
                        break;
                    case "Do":
                        Flow f = x.Count > 0 && x[0] is string ? Get(Map(Get(with, "XObject")), ((string)x[0]).Substring(1)) as Flow : null;
                        if (f != null && Get(f.Head, "Subtype") as string == "/Form") Form(f, with, s, to, deep);
                        break;
                    case "BMC": spoken.Push(null); break;
                    case "BDC":
                        object about = x.Count > 1 ? x[1] : null;
                        byte[] real = Get(Map(about is string ? Get(Map(Get(with, "Properties")), ((string)about).Substring(1)) : about), "ActualText") as byte[];
                        spoken.Push(real == null ? null : Said(real));
                        break;
                    case "EMC": if (spoken.Count > 0) spoken.Pop(); break;
                    case "BI":                                                  // a small picture, right here
                        while ((o = scan.Next()) != Scan.End && o as string != "ID") { }
                        for (scan.At++; scan.At + 2 < b.Length && !(b[scan.At] == 'E' && b[scan.At + 1] == 'I' && Scan.Blank(b[scan.At - 1]) && Scan.Blank(b[scan.At + 2])); ) scan.At++;
                        scan.At += 2;
                        break;
                    case "m": paths.Add(p = new Path()); p.Add(m.X(a, c), m.Y(a, c)); break;
                    case "l": if (p != null) p.Add(m.X(a, c), m.Y(a, c)); break;
                    case "c": if (p != null) p.Add(m.X(Number(x, 4), Number(x, 5)), m.Y(Number(x, 4), Number(x, 5))); break;
                    case "v": case "y": if (p != null) p.Add(m.X(d, e), m.Y(d, e)); break;
                    case "h": if (p != null) p.Closed = true; break;
                    case "re":
                        paths.Add(p = new Path()); p.Closed = true;
                        p.Add(m.X(a, c), m.Y(a, c)); p.Add(m.X(a + d, c), m.Y(a + d, c)); p.Add(m.X(a + d, c + e), m.Y(a + d, c + e)); p.Add(m.X(a, c + e), m.Y(a, c + e));
                        break;
                    case "s": case "b": case "b*": if (p != null) p.Closed = true; goto case "S";
                    case "S": case "B": case "B*":
                        foreach (Path y in paths) for (int i = y.Closed ? 0 : 1; i < y.X.Count; i++) { int k = (i + y.X.Count - 1) % y.X.Count; to.Rule(y.X[k], y.Y[k], y.X[i], y.Y[i]); }
                        paths.Clear();
                        break;
                    case "f": case "F": case "f*":                              // a line is often drawn as a very thin area
                        foreach (Path y in paths)
                        {
                            double left = y.X[0], right = left, low = y.Y[0], high = low;
                            for (int i = 1; i < y.X.Count; i++) { left = Math.Min(left, y.X[i]); right = Math.Max(right, y.X[i]); low = Math.Min(low, y.Y[i]); high = Math.Max(high, y.Y[i]); }
                            if (high - low < 3 && right - left >= high - low) to.Rule(left, (low + high) / 2, right, (low + high) / 2);
                            else if (right - left < 3) to.Rule((left + right) / 2, low, (left + right) / 2, high);
                        }
                        paths.Clear();
                        break;
                    case "n": paths.Clear(); break;
                }
                x.Clear();
            }
        }

        static string Said(byte[] b)
        {
            if (b.Length > 1 && b[0] == 0xFE && b[1] == 0xFF) return Encoding.BigEndianUnicode.GetString(b, 2, b.Length - 2);
            return b.Length > 2 && b[0] == 0xEF && b[1] == 0xBB ? Encoding.UTF8.GetString(b, 3, b.Length - 3) : West.GetString(b);
        }

        void Show(byte[] b, State s, ref Matrix text, Stack<string> spoken, bool moved, ISheet to)
        {
            Face f = s.Font;
            if (b == null || f == null) return;
            Matrix m = text * s.M;
            if (moved) to.Moved();
            double at = 0, size = Math.Sqrt(m.C * m.C + m.D * m.D) * Math.Abs(s.Size);
            int step = f.Two ? 2 : 1;
            for (int i = 0; i + step <= b.Length; i += step)
            {
                int c = f.Two ? b[i] << 8 | b[i + 1] : b[i];
                double wide;
                string say;
                int known;
                if (!f.Wide.TryGetValue(f.Known.TryGetValue(c, out known) ? known : c, out wide)) wide = f.Other;
                if (!f.Says.TryGetValue(c, out say)) say = "";
                string real = null;
                foreach (string y in spoken) if (y != null) { real = y; break; }
                if (real != null)                                               // it stands in the place of all letters here
                {
                    say = real;
                    if (real != "") { string[] all = spoken.ToArray(); spoken.Clear(); for (int k = all.Length - 1; k >= 0; k--) spoken.Push(all[k] == null ? null : ""); }
                }
                double next = at + wide * s.Size * s.Wide;
                to.Letter(say, m.X(at, s.Rise), m.Y(at, s.Rise), m.X(next, s.Rise), m.Y(next, s.Rise), m.A * Math.Sign(s.Size * s.Wide), m.B * Math.Sign(s.Size * s.Wide), size);
                at = next + (s.Letter + (c == 32 && !f.Two ? s.Space : 0)) * s.Wide;
            }
            text = Matrix.Move(at, 0) * text;
        }

        // ---------- fonts ----------
        Face Font(object o)
        {
            Dictionary<string, object> d = Map(o);
            Face f;
            if (d == null) return null;
            if (faces.TryGetValue(d, out f)) return f;
            faces[d] = f = new Face();
            string kind = Get(d, "Subtype") as string, name = Get(d, "BaseFont") as string ?? "";
            object code = Get(d, "Encoding");
            if (kind == "/Type0")
            {
                Dictionary<string, object> below = Map(Each(Get(d, "DescendantFonts"))[0]);
                f.Two = true; f.Other = Number(Get(below, "DW"), 1000) / 1000;
                List<object> w = Get(below, "W") as List<object>;
                for (int i = 0; w != null && i + 1 < w.Count; )
                {
                    int from = (int)Number(w, i);
                    List<object> each = Get(w[i + 1]) as List<object>;
                    if (each != null) { for (int k = 0; k < each.Count; k++) f.Wide[from + k] = Number(each, k) / 1000; i += 2; }
                    else { for (int k = from, to = Math.Min((int)Number(w, i + 1), 65535); k <= to; k++) f.Wide[k] = Number(w, i + 2) / 1000; i += 3; }
                }
                if (code is Flow) f.Codes(Data((Flow)code));
                else if (Get(d, "ToUnicode") == null && Get(below, "Subtype") as string == "/CIDFontType2") for (int k = 3; k < 98; k++) f.Says[k] = ((char)(k + 29)).ToString();       // so are the letters of the fonts of Windows numbered
                if (Regex.IsMatch(code as string ?? "", "UCS2|UTF16")) for (int k = 32; k < 65536; k++) f.Says[k] = ((char)k).ToString();
            }
            else
            {
                double unit = kind == "/Type3" ? Math.Abs(Six(Get(d, "FontMatrix") as List<object>).A) : 0.001;
                int first = (int)Number(Get(d, "FirstChar"), 0);
                List<object> w = Get(d, "Widths") as List<object>;
                if (w == null) f.Common(name); else { f.Other = Number(Get(Map(Get(d, "FontDescriptor")), "MissingWidth"), 0) * unit; for (int k = 0; k < w.Count; k++) f.Wide[first + k] = Number(w, k) * unit; }
                Dictionary<string, object> own = code as Dictionary<string, object>;
                string from = code as string ?? Get(own, "BaseEncoding") as string;
                Encoding page = Encoding.GetEncoding(from == "/MacRomanEncoding" ? 10000 : 1252);
                bool signs = Regex.IsMatch(name, "wingdings|dingbats|webdings|symbol", RegexOptions.IgnoreCase);        // only ticks, dots and arrows
                for (int k = 32; k < 256; k++) f.Says[k] = signs && k > 32 ? name.Contains("ingbats") && (k == 51 || k == 52) ? "✓" : ((char)(0xF000 + k)).ToString() : page.GetString(new byte[] { (byte)k });
                if (from == null && kind != "/TrueType" && !signs) for (int k = 0; k < 11; k++) f.Says["\u0027\u0060\u00AE\u00AF\u00B1\u00D0\u00AA\u00BA\u00B7\u00B8\u00B9"[k]] = "’|‘|fi|fl|–|—|“|”|•|‚|„".Split('|')[k];
                int at = 0;
                foreach (object x in Get(own, "Differences") as List<object> ?? new List<object>())
                {
                    object y = Get(x);
                    if (y is double) at = (int)(double)y; else if (y is string) f.Says[at++] = Face.Letter(((string)y).Substring(1));
                }
            }
            Flow list = Get(d, "ToUnicode") as Flow;
            bool two = f.Two;
            if (list != null) f.Codes(Data(list));
            f.Two = two;                                                        // this list is wrong there in many files
            return f;
        }
    }
}
