// Reads paragraphs from Word. Word takes as long to tell about one as about a hundred, so it is asked about many at a time,
// and about fewer only where they are not all alike.
using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace PageSetter
{
    /// <summary>A paragraph as Word has it.</summary>
    sealed class Para
    {
        public W Doc;
        public int Start, End, Align;                                           // in a table: of the whole table
        public string Text = "", Font = "", Role = "";                          // font: "" when there are several; role: title, h1, h2, h3 when Word already says so
        public int Weight = Look.Any;                                           // -1: bold, 0: no letter is; Any: some may be
        public bool List, Table, Toc, Keep, Styled;                             // toc: a line of the table of contents; keep: empty, but holds a picture, break or field; styled: it has just got another style, so its look is not known
        W p;

        public W Range { get { return Doc.Obj("Range", Start, End); } }

        /// <summary>Word's object for it.</summary>
        public W P { get { return p ?? (p = Range.Obj("Paragraphs").Obj("First")); } set { p = value; } }

        /// <summary>Whether all its letters are bold. Word is asked only about the few lines that would be a heading then.</summary>
        public bool Bold { get { if (Weight == Look.Any && Doc != null) Weight = Range.Obj("Font").Int("Bold"); return Weight == -1; } }
    }

    sealed class Reader
    {
        readonly W doc;
        readonly Dictionary<string, int[]> written = new Dictionary<string, int[]>();       // what is written here in each font: a dot or a number alone does not tell whether its font is an old Hindi one
        W area;                                                                 // what was read last
        bool? ordinary;

        public List<W> Tables = new List<W>();                                  // those in it
        public string Xml;                                                      // of the whole document, when Word has given that already

        public Reader(W doc) { this.doc = doc; }

        /// <summary>The lines of a text from Word. Those in a table end in \a.</summary>
        public static List<string> Lines(string text)
        {
            List<string> all = new List<string>(text.Replace("\r\a", "\a\r").Split('\r'));
            if (all[all.Count - 1] == "") all.RemoveAt(all.Count - 1);          // behind the end of the last line
            return all;
        }

        public List<Para> Read(int from, int to)
        {
            List<Para> ps = new List<Para>();
            W part = doc.Obj("Range", from, to), lines = part.Obj("Paragraphs");
            int at = lines.Obj("First").Obj("Range").Int("Start"), end = lines.Obj("Last").Obj("Range").Int("End");
            Tables = new List<W>(part.Obj("Tables").Each());
            Area(part);
            foreach (W table in Tables)
            {
                W r = table.Obj("Range");
                int a = r.Int("Start"), b = r.Int("End");
                if (a > at) Stretch(ps, at, a);
                foreach (string line in Lines(r.Str("Text"))) { Para x = new Para(); x.Doc = doc; x.Start = a; x.End = b; x.Table = true; x.Text = line.TrimEnd('\a').Replace('\v', '\n'); ps.Add(x); }
                at = b;
            }
            if (end > at) Stretch(ps, at, end);
            foreach (W toc in doc.Obj("TablesOfContents").Each())
            {
                W r = toc.Obj("Range");
                int a = r.Int("Start"), b = r.Int("End");
                foreach (Para x in ps) x.Toc |= x.Start >= a && x.Start < b;
            }
            foreach (Para x in ps) if (!x.Table) Fonts.Count(x.Text, Written(x.Font));
            return ps;
        }

        /// <summary>
        /// The paragraphs of a stretch without a table. Its text comes in one piece, and tells by its length where each of them is. Where that does
        /// not fit, as with fields or hidden letters, Word is asked about each.
        /// </summary>
        void Stretch(List<Para> ps, int a, int b)
        {
            W r = doc.Obj("Range", a, b), all = r.Obj("Paragraphs"), p = null;
            string text = r.Str("Text");
            string[] lines = text.Split('\r');
            int n = all.Int("Count"), first = ps.Count;
            bool each = lines.Length != n + 1 || lines[n] != "", fits = !each && text.Length == b - a, empty = false;
            if (!fits && n > 40)
            {
                int half = all.Obj("Item", n / 2).Obj("Range").Int("End");
                if (half <= a || half >= b) throw new Moved();
                Stretch(ps, a, half); Stretch(ps, half, b);
                return;
            }
            for (int i = 0; i < n; i++)
            {
                Para x = new Para();
                string line = each ? null : lines[i] + "\r";
                x.Doc = doc; x.Start = a;
                if (fits) a += line.Length;
                else
                {
                    p = i == 0 ? all.Obj("First") : p.Obj("Next");
                    if (p == null) throw new Moved();
                    W q = p.Obj("Range");
                    a = q.Int("End");
                    if (each) line = q.Str("Text");
                }
                x.End = a;
                x.Text = line.TrimEnd('\r', '\a').Replace('\v', '\n');
                if (x.Text.Trim() == "") { x.Keep = line != "\r"; empty = true; }
                ps.Add(x);
            }
            if (empty && Holds(r)) foreach (Para x in ps.GetRange(first, n)) if (x.Text.Trim() == "" && !x.Keep) x.Keep = Holds(x.Range);
            See(ps, first, ps.Count, All);
        }

        /// <summary>Whether there is something in the text that cannot be read.</summary>
        static bool Holds(W r) { return r.Obj("ShapeRange").Int("Count") + r.Obj("Fields").Int("Count") + r.Obj("Bookmarks").Int("Count") > 0; }

        const int Level = 1, Side = 2, Face = 4, Item = 8, First = 16, All = 31;

        /// <summary>How paragraphs look. What they have in common is asked once; where they differ, it is asked again about fewer.</summary>
        /// <param name="open">What is not known yet.</param>
        void See(List<Para> ps, int i, int j, int open)
        {
            bool one = j - i == 1;
            int left = 0, k;
            W r = doc.Obj("Range", ps[i].Start, ps[j - 1].End), lines = (open & (Level | Side)) == 0 ? null : r.Obj("ParagraphFormat"), letters = (open & Face) == 0 ? null : r.Obj("Font");
            if ((open & Level) != 0)
            {
                int level = lines.Int("OutlineLevel");
                if (!one && (level != 10 || lines.Int("KeepWithNext") != 0)) left |= Level;         // a heading stays with the text below it, so one may be among them
                else if (level < 10) for (k = i; k < j; k++) ps[k].Role = "h" + Math.Min(3, level);
            }
            if ((open & Side) != 0)
            {
                int side = lines.Int("Alignment");
                if (side == Look.Any) left |= Side; else for (k = i; k < j; k++) ps[k].Align = side;
            }
            if ((open & Face) != 0)
            {
                string name = letters.Str("Name");
                if ((open & First) != 0)
                {
                    if (letters.Int("Bold") == 0) for (k = i; k < j; k++) ps[k].Weight = 0;
                    if (name == "" && ps[j - 1].End - ps[i].Start > 1000 && Ordinary) name = Fonts.Several;
                }
                if (name == "" && !one) left |= Face; else for (k = i; k < j; k++) ps[k].Font = name;
            }
            if ((open & Item) != 0)
            {
                int n = one ? Math.Min(1, r.Obj("ListFormat").Int("ListType")) : r.Obj("ListParagraphs").Int("Count");
                if (n > 0 && n < j - i) left |= Item; else for (k = i; k < j; k++) ps[k].List = n > 0;
            }
            if (left == 0) return;
            if (j - i > 8) { k = (i + j) / 2; See(ps, i, k, left); See(ps, k, j, left); return; }
            for (W p = null; i < j; i++)                                        // a few: from one to the next
            {
                if ((left & (Level | Side)) != 0)
                {
                    ps[i].P = p = p == null ? ps[i].P : p.Obj("Next");
                    if (p == null) throw new Moved();
                    if ((left & Side) != 0) ps[i].Align = p.Int("Alignment");
                    if ((left & Level) != 0 && (k = p.Int("OutlineLevel")) < 10) ps[i].Role = "h" + Math.Min(3, k);
                }
                if ((left & (Face | Item)) != 0) See(ps, i, i + 1, left & (Face | Item));
            }
        }

        // ---------- fonts ----------
        void Area(W part) { area = part; if (Xml == null) ordinary = null; }

        int[] Written(string font)
        {
            int[] n;
            if (!written.TryGetValue(font, out n)) written[font] = n = new int[2];
            return n;
        }

        /// <summary>Whether text in this font can get another one.</summary>
        public bool Replaceable(string font) { return Fonts.Replaceable(font, Written(font)); }

        /// <summary>Whether all fonts here are ordinary ones for text. The XML tells that at once, however often they change.</summary>
        bool Ordinary
        {
            get
            {
                if (ordinary == null)
                    try { ordinary = Plain(Xml ?? area.Str("WordOpenXML")); }
                    catch (WordError e) { Disk.Log(e); ordinary = false; }
                    catch (OutOfMemoryException e) { Disk.Log(e); ordinary = false; }
                return ordinary.Value;
            }
        }

        static readonly Regex font = new Regex(@"(?:w:ascii|w:hAnsi|<a:latin typeface)=""([^""]+)""");

        static bool Plain(string xml)
        {
            string text = Part(xml, "w:body");
            if (text == "" || text.Contains("<w:sym ")) return false;
            foreach (string part in new string[] { text, Part(xml, "w:styles"), Part(xml, "a:fontScheme") })
                foreach (Match m in font.Matches(part)) if (!Fonts.Common(m.Groups[1].Value)) return false;
            return true;
        }

        static string Part(string xml, string name)
        {
            int a = xml.IndexOf("<" + name, StringComparison.Ordinal), b = a < 0 ? -1 : xml.IndexOf("</" + name + ">", a, StringComparison.Ordinal);
            return b < 0 ? "" : xml.Substring(a, b - a);
        }

        /// <summary>The pieces of a paragraph that have one font each, with its name.</summary>
        public List<KeyValuePair<string, Place>> Pieces(Para x, Place place)
        {
            List<KeyValuePair<string, Place>> all = new List<KeyValuePair<string, Place>>();
            string text = x.Text.Replace('\n', '\v') + "\r";
            Pieces(x.Start, x.End, place, text.Length == x.End - x.Start ? text : null, all);
            return all;
        }

        /// <summary>The same for a table. When all its fonts are ordinary ones, it is one piece.</summary>
        public List<KeyValuePair<string, Place>> Pieces(Place table)
        {
            List<KeyValuePair<string, Place>> all = new List<KeyValuePair<string, Place>>();
            string name = table.Font.Str("Name"), text = table.Text.Str("Text").Replace("\r\a", "\a");
            if (name != "") { Fonts.Count(text, Written(name)); all.Add(new KeyValuePair<string, Place>(name, table)); return all; }
            int a = table.Text.Int("Start"), b = table.Text.Int("End");
            if (b - a > 60)
            {
                if (area == null || b > area.Int("End")) Area(table.Text);
                if (Ordinary) name = Fonts.Several;
            }
            Pieces(a, b, table, text.Length == b - a ? text : null, all, name);
            return all;
        }

        void Pieces(int a, int b, Place place, string text, List<KeyValuePair<string, Place>> all) { Pieces(a, b, place, text, all, place.Font.Str("Name")); }

        /// <param name="text">What stands there, or null when that does not show where each letter is.</param>
        void Pieces(int a, int b, Place place, string text, List<KeyValuePair<string, Place>> all, string name)
        {
            if (name != "" || b - a < 2)
            {
                Fonts.Count(text ?? place.Text.Str("Text"), Written(name));
                all.Add(new KeyValuePair<string, Place>(name, place));
                return;
            }
            int half = 0;
            for (int i = 1; text != null && half == 0 && i < b - a; i++) if (Kind(text[i]) != Kind(text[i - 1])) half = i;
            if (half == 0)
            {
                half = (b - a) / 2;
                int word = text == null ? -1 : text.IndexOf(' ', half);
                if (word > 0 && word < b - a - 1) half = word + 1;
            }
            Pieces(a, a + half, new Place(doc.Obj("Range", a, a + half)), text == null ? null : text.Substring(0, half), all);
            Pieces(a + half, b, new Place(doc.Obj("Range", a + half, b)), text == null ? null : text.Substring(half), all);
        }

        /// <summary>Another font mostly begins where another kind of letter does: 1 is the end of a line, 2 are arrows, signs and emojis.</summary>
        static int Kind(char c) { return c < ' ' ? 1 : c >= '\u2190' && c < '\u2c00' || c >= '\ud800' && c < '\uf900' || c == '\u200d' || c == '\ufe0f' ? 2 : 0; }
    }
}
