// A template of the user's own: a Word file from which the page, the letterhead and the look of each part of a letter are taken.
// Kept in %LOCALAPPDATA%\PageSetter\templates: a copy of the file, "name.docx", and what was read from it, "name.txt".
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace PageSetter
{
    sealed class Template : Design
    {
        public double PaperWide = 595.3, PaperHigh = 841.9, HeadAt = 1.27, FootAt = 1.27;       // in pt; in cm from the edge of the paper
        public double Apart = 8;                                                // between two parts of a letter, where the file has no such place
        public bool Letterhead, FirstPage;                                      // it has one; the first page has another header than the others
        public string Block = "";                                               // the lines of a letterhead that is typed into the text, with a | between
        public int Blanks;                                                      // empty lines below that
        public readonly string Name;

        readonly Dictionary<string, Look> looks = new Dictionary<string, Look>();

        public const string Place = "PageSetterTop";                            // the bookmark around that letterhead in the copy
        static readonly string folder = Path.Combine(Disk.Home, "templates");

        Template(string name) { Name = name; Numbers = false; }

        public override double Wide { get { return PaperWide; } }
        public override double High { get { return PaperHigh; } }
        public override double Head { get { return HeadAt; } }
        public override double Foot { get { return FootAt; } }

        // ---------- the files ----------
        static string At(string name, string end) { return Path.Combine(folder, name + end); }

        /// <summary>The copy of the Word file.</summary>
        public string Paper { get { return At(Name, ".docx"); } }

        public static string[] Names()
        {
            List<string> all = new List<string>();
            if (Directory.Exists(folder)) foreach (string f in Directory.GetFiles(folder, "*.txt")) all.Add(Path.GetFileNameWithoutExtension(f));
            all.RemoveAll(delegate(string n) { return !Exists(n); });
            all.Sort(StringComparer.CurrentCultureIgnoreCase);
            return all.ToArray();
        }

        /// <summary>Whether it is there. The name may come from a document of someone else.</summary>
        public static bool Exists(string name) { return name != "" && name.IndexOfAny(Path.GetInvalidFileNameChars()) < 0 && File.Exists(At(name, ".txt")) && File.Exists(At(name, ".docx")); }

        /// <summary>Null when there is no such template (any more).</summary>
        public static Template Load(string name)
        {
            if (!Exists(name)) return null;
            Template t = new Template(name);
            Each(Disk.Read(At(name, ".txt")), delegate(string key, string value)
            {
                int dot = key.IndexOf('.');
                if (dot < 0) { Take(t, key, value); return; }
                string role = key.Substring(0, dot);
                if (!t.looks.ContainsKey(role)) t.looks[role] = new Look();
                Take(t.looks[role], key.Substring(dot + 1), value);
            });
            Standard usual = new Standard();
            t.Check(usual);
            if (!t.looks.ContainsKey("body")) t.looks["body"] = usual.Of("body");
            return t;
        }

        public bool Save()
        {
            StringBuilder b = new StringBuilder();
            Write(b, "", this);
            foreach (KeyValuePair<string, Look> k in looks) Write(b, k.Key + ".", k.Value);
            return Disk.Write(At(Name, ".txt"), b.ToString());
        }

        public static void Remove(string name) { foreach (string end in new string[] { ".txt", ".docx" }) Disk.Delete(At(name, end)); }

        /// <summary>A file name made of this text.</summary>
        public static string Named(string text)
        {
            foreach (char c in Path.GetInvalidFileNameChars()) text = text.Replace(c, ' ');
            text = Regex.Replace(text, @"\s+", " ").Trim(' ', '.');
            return text == "" ? "Template" : text.Length > 50 ? text.Substring(0, 50).Trim() : text;
        }

        // ---------- how it looks ----------
        /// <summary>What the file does not have looks as the text in it does; a heading is larger, as on the standard page.</summary>
        public override Look Of(string role)
        {
            Look k;
            if (looks.TryGetValue(role, out k)) return k;
            bool part = Letter.Is(role);
            string kind = part ? Letter.Kind(role) : role;
            k = (kind != role ? Of(role.EndsWith("2") ? kind + "1" : kind) : looks["body"]).Copy();
            k.Above = k.Inner = Look.Any;
            if (kind != role || !part && !Plan.Head(role)) return k;
            k.Left = k.Right = k.First = 0;
            if (part) { if (k.Align == 3) k.Align = 0; return k; }
            k.Align = role == "title" ? 1 : 0; k.Bold = -1; k.Color = Look.Auto;
            k.Size = Points(k.Size, role); k.SizeBi = Points(k.SizeBi, role);
            if (k.Rule != 5) { k.Rule = 5; k.Lines = 12; }                      // lines of a fixed height would cut the larger letters
            return k;
        }

        public override double Between(string role, string next)
        {
            bool part = Letter.Is(role);
            if (part ? Letter.Kind(role) == Letter.Kind(next) : role == next) { double inner = Of(part ? Letter.Kind(role) : role).Inner; return inner != Look.Any ? inner : part ? 0 : Gap; }
            double above = next == "body" && !part ? Look.Any : Of(next).Above;
            return above != Look.Any ? above : part || Letter.Is(next) ? Apart : Gap;
        }

        static string Plain(string line) { return Regex.Replace(line.Replace('|', ' '), @"[\s\a]+", " ").Trim().ToLowerInvariant(); }

        /// <summary>How many of the first lines of a document are the letterhead of this template, typed into its text.</summary>
        public int Typed(IList<string> lines)
        {
            string[] all = Block.Split('|');
            int n = 0, k = 0;
            for (int i = 0; i < lines.Count && k < all.Length; i++)
            {
                string t = Plain(lines[i]);
                if (t == "") continue;
                if (t != all[k]) break;
                k++; n = i + 1;
            }
            if (Block == "" || k * 2 <= all.Length) return 0;
            for (int i = 0; i < Blanks && n < lines.Count && Plain(lines[n]) == ""; i++) n++;
            return n;
        }

        /// <summary>What was found in the file, for the user.</summary>
        public string Found
        {
            get
            {
                List<string> all = new List<string>();
                if (Letterhead) all.Add("letterhead");
                string[] parts = { "ref", "date", "from", "to", "subject", "greeting", "closing", "sign", "copy", "place" }, names = { "ref no.", "date", "bhejne wale ka pata", "To (pata)", "subject", "sambodhan", "closing", "sign", "copy to", "place" };
                for (int i = 0; i < parts.Length; i++) if (looks.ContainsKey(parts[i])) all.Add(names[i]);
                Look body = looks["body"];
                all.Add(body.Font + " " + body.Size.ToString("0.#", CultureInfo.InvariantCulture));
                return string.Join(", ", all.ToArray());
            }
        }

        // ---------- reading a Word file ----------
        /// <summary>Does something without any question from Word: not for a password, not for macros, not for what an older format loses.</summary>
        static void Quietly(W app, ThreadStart work)
        {
            int security = app.Int("AutomationSecurity"), alerts = app.Int("DisplayAlerts");
            try { app.Set("AutomationSecurity", 3); app.Set("DisplayAlerts", 0); work(); }
            finally { app.Set("AutomationSecurity", security); app.Set("DisplayAlerts", alerts); }
        }

        static W Hidden(W app, string file) { return app.Obj("Documents").Obj("Open", file, false, true, false, "-", null, false, null, null, 0, null, false); }

        /// <summary>Opens the copy where the user does not see it.</summary>
        public W Open(W app) { W doc = null; Quietly(app, delegate { doc = Hidden(app, Paper); }); return doc; }

        /// <summary>Makes a template of a Word file. What is given is a copy: it is worked on.</summary>
        public static Template Make(W app, string copy, string name)
        {
            Template t = new Template(name);
            Quietly(app, delegate
            {
                W doc = Hidden(app, copy);
                try
                {
                    t.Read(app, doc);
                    Directory.CreateDirectory(folder);
                    doc.Do("SaveAs", t.Paper, 12, false, "", false);
                }
                finally { doc.Do("Close", 0); }
            });
            if (!t.Save()) throw new IOException("save nahi hua, disk bhari ho sakti hai.");
            return t;
        }

        void Read(W app, W doc)
        {
            W section = doc.Obj("Sections").Obj("Item", 1), page = section.Obj("PageSetup");
            PaperWide = page.Num("PageWidth"); PaperHigh = page.Num("PageHeight");
            Top = Math.Abs(page.Num("TopMargin")) / Cm; Bottom = Math.Abs(page.Num("BottomMargin")) / Cm;                      // less than 0: the text begins there even if the header is longer
            Left = (page.Num("LeftMargin") + page.Num("Gutter")) / Cm; Right = page.Num("RightMargin") / Cm;
            HeadAt = page.Num("HeaderDistance") / Cm; FootAt = page.Num("FooterDistance") / Cm;
            FirstPage = page.Yes("DifferentFirstPageHeaderFooter");
            Design paper = new Standard();
            paper.Top = Math.Min(10, Top); paper.Bottom = Math.Min(10, Bottom); paper.Left = Math.Min(10, Left); paper.Right = Math.Min(10, Right);
            foreach (string side in new string[] { "Headers", "Footers" })
            {
                string print = Setter.Print(section, side);
                Letterhead |= print != "";
                Setter.Note(doc, Setter.Mark + side, print);                    // so that in a new letter made of this file it is known as ours
            }

            Setter s = new Setter(app, doc, this);
            looks["body"] = See(doc.Obj("Styles").Obj("Item", -1));
            List<Para> ps = s.Letters(0, Math.Min(doc.Obj("Content").Int("End"), 60000));
            List<string> lines = new List<string>();
            foreach (Para x in ps) lines.Add(Setter.Line(x));
            int top = Heading(doc, ps, lines);
            if (top > 0)
            {
                Letterhead = true;
                doc.Obj("Bookmarks").Do("Add", Place, doc.Obj("Range", 0, ps[top - 1].End));
                List<string> block = new List<string>();
                for (int i = 0; i < top; i++) if (Plain(lines[i]) != "") { block.Add(Plain(lines[i])); Blanks = 0; } else Blanks++;
                Block = string.Join("|", block.ToArray());
            }
            Check(paper);
            Learn(doc, ps.GetRange(top, ps.Count - top), lines.GetRange(top, lines.Count - top));
            Setter.Note(doc, Setter.Mark, Name);
        }

        static readonly Regex contact = new Regex(@"@|www\.|https?:|\b(?:ph|phone|mob|mobile|tel|telephone|fax|e-?mail|website|gst(?:in)?|regd?|affiliat\w+|estd|established|pin)\b|\d{6}|\d{5} ?\d{5}|फोन|फ़ोन|मोबाइल|दूरभाष|ईमेल|ई-मेल|पिन|पंजीकृत|मान्यता", RegexOptions.IgnoreCase);

        /// <summary>
        /// How many paragraphs at the top are a letterhead typed into the text: what stands above the first part of the letter and has a picture,
        /// a table, a line below it, or the address of an office in the middle or under a larger name. Empty lines alone leave room for a printed one.
        /// </summary>
        static int Heading(W doc, List<Para> ps, List<string> lines)
        {
            int end = Letter.First(lines), text = 0;
            while (text < ps.Count && !ps[text].Table && !ps[text].Keep && ps[text].Text.Trim() == "") text++;
            if (text == ps.Count) return 0;                                     // an empty page
            if (end < 0) for (end = text; end < ps.Count && ps[end].Text.Length <= 160; ) end++;        // no letter below: up to the text itself
            if (end == ps.Count && !ps[end - 1].Table && ps[end - 1].Text.Trim() == "") end--;
            if (end <= text) return text > 2 ? text : 0;
            W r = doc.Obj("Range", ps[text].Start, ps[end - 1].End);
            if (r.Obj("Tables").Int("Count") + Setter.Drawn(r) > 0 || r.Obj("ParagraphFormat").Obj("Borders").Int("Enable") != 0) return end;
            if (!contact.IsMatch(r.Str("Text"))) return 0;
            int middle = 0, all = 0;
            for (int i = text; i < end; i++) if (ps[i].Text.Trim() != "") { all++; if (ps[i].Align == 1) middle++; }
            W below = end < ps.Count ? ps[end].P.Obj("Range") : doc.Obj("Styles").Obj("Item", -1);
            return middle * 2 > all || ps[text].P.Obj("Range").Obj("Font").Num("Size") > below.Obj("Font").Num("Size") + 1.9 ? end : 0;
        }

        /// <summary>Takes the look of each kind of text, and the spaces between them.</summary>
        void Learn(W doc, List<Para> ps, List<string> lines)
        {
            double usual = Space(doc.Obj("Styles").Obj("Item", -1).Obj("ParagraphFormat"), "After");
            Gap = Apart = usual > 0 ? usual : 8;                                // when there is no text that shows it
            if (ps.Count == 0) return;
            string[] roles = Plan.Letter(Plan.Roles(ps, true, true, true, false), Letter.Parts(lines), 0);
            Dictionary<string, int> much = new Dictionary<string, int>();       // how many letters have this look
            Dictionary<double, int> apart = new Dictionary<double, int>(), inner = new Dictionary<double, int>();
            double tab = doc.Num("DefaultTabStop"), empty = 0, after = 0;
            string last = null, before = null;                                  // what stands above; its style
            int most = 0, blank = -1;
            bool body = false;
            for (int i = 0; i < ps.Count; i++)
            {
                Para x = ps[i];
                if (x.Table) { last = null; continue; }
                W format = x.P.Obj("Format");
                double down = Space(format, "After"), up = Space(format, "Before");
                if (x.Text.Trim() == "")
                {
                    if (blank < 0 && last == "greeting" || i == ps.Count - 1 && blank < 0) blank = i;
                    double high = x.P.Obj("Range").Obj("Font").Num("Size"), line = format.Num("LineSpacing");
                    empty += (format.Int("LineSpacingRule") == 4 ? line : high * 1.17 * line / 12) + up + down;
                    continue;
                }
                string role = roles[i];
                Look k = See(doc, x, role, tab);
                if (role == "body")
                {
                    string key = k.Font + k.Size + "|" + k.Align + "|" + k.Left + "|" + k.First + "|" + k.Rule + "|" + k.Lines;
                    int n; much.TryGetValue(key, out n);
                    much[key] = n += x.Text.Length;
                    if (n > most) { most = n; looks["body"] = k; }
                    body = true;
                }
                else if (!looks.ContainsKey(role)) looks[role] = k;
                W style = x.P.Obj("Style");
                string name = style.Str("NameLocal");
                if (name == before && style.Yes("NoSpaceBetweenParagraphsOfSameStyle")) after = up = 0;
                if (last != null)
                {
                    double gap = Math.Round(Math.Min(200, empty + Math.Max(after, up)) * 2) / 2;
                    bool same = Letter.Is(role) ? Letter.Kind(last) == Letter.Kind(role) : last == role;
                    if (role == "body" && last == "body") Count(inner, gap);
                    else if (same) { Look first = looks[Letter.Is(role) ? Letter.Kind(role) : role]; if (first.Inner == Look.Any) first.Inner = gap; }
                    else if (role != "body" && looks[role].Above == Look.Any) looks[role].Above = gap;
                    else if (role == "body" && above == Look.Any) above = gap;
                    if (!same && (Letter.Is(role) || Letter.Is(last))) Count(apart, gap);
                }
                last = role; before = name; after = down; empty = 0;
            }
            if (!body && blank >= 0) looks["body"] = See(doc, ps[blank], "body", tab);          // only the frame of a letter: the empty line in it is where the text goes
            Look text = looks["body"];
            Apart = Usual(apart, Usual(inner, Gap));
            Gap = Usual(inner, Apart);
            text.Above = above; text.Inner = Gap;
        }

        double above = Look.Any;                                                // of the text, below the greeting

        static void Count(Dictionary<double, int> all, double v) { int n; all.TryGetValue(v, out n); all[v] = n + 1; }

        /// <summary>The number that comes most often.</summary>
        static double Usual(Dictionary<double, int> all, double none)
        {
            int most = 0;
            foreach (KeyValuePair<double, int> x in all) if (x.Value > most) { most = x.Value; none = x.Key; }
            return none;
        }

        /// <summary>The space before or after a paragraph. "Auto" is what web pages have: 14 pt.</summary>
        static double Space(W format, string side) { return format.Yes("Space" + side + "Auto") ? 14 : format.Num("Space" + side); }

        /// <summary>The look of a style.</summary>
        static Look See(W style) { return See(style.Obj("Font"), style.Obj("ParagraphFormat"), false); }

        static Look See(W font, W format, bool hindi)
        {
            Look k = new Look();
            int rule = format.Int("LineSpacingRule");
            k.Font = font.Str("Name"); k.Size = font.Num("Size");
            k.Hindi = hindi ? font.Str("NameBi") : Fonts.Hindi; k.SizeBi = hindi ? font.Num("SizeBi") : k.Size;
            k.Align = format.Int("Alignment"); k.Left = format.Num("LeftIndent"); k.Right = format.Num("RightIndent"); k.First = format.Num("FirstLineIndent");
            k.Rule = rule == 3 || rule == 4 ? rule : 5; k.Lines = format.Num("LineSpacing");
            return k;
        }

        /// <summary>The look of a paragraph. Where its letters differ, one in the middle counts.</summary>
        static Look See(W doc, Para x, string role, double tab)
        {
            bool part = Letter.Is(role), head = Plan.Head(role);
            string t = x.Text.TrimEnd();
            int lead = t.Length - t.TrimStart(' ', '\t', '\u00a0').Length, label = part ? Letter.Label(t) : 0;
            int a = x.Start + (label < t.Length ? Math.Max(lead, label) : lead), b = Math.Max(a + 1, x.Start + t.Length);
            W format = x.P.Obj("Format"), words = doc.Obj("Range", Math.Min(a, x.End - 1), Math.Min(b, x.End)).Obj("Font"), one = words;
            if (words.Str("Name") == "" || words.Num("Size") >= Look.Any) one = doc.Obj("Range", (a + b) / 2, (a + b) / 2 + 1).Obj("Font");
            Look k = See(one, format, Regex.IsMatch(t, @"[\u0900-\u097F]"));
            int color = words.Int("Color");
            if (color == 0) color = Look.Auto;
            if (part || head)
            {
                k.Bold = words.Int("Bold"); k.Italic = words.Int("Italic"); k.Under = words.Int("Underline"); k.Color = color;
                k.LabelBold = k.Bold; k.LabelUnder = k.Under;
                if (label > lead) { W f = doc.Obj("Range", x.Start + lead, x.Start + label).Obj("Font"); k.LabelBold = f.Int("Bold"); k.LabelUnder = f.Int("Underline"); }
            }
            else if (color != Look.Auto) k.Color = color;
            if (head && k.Bold == Look.Any) k.Bold = -1;

            double at = 0;                                                      // moved to the right with the space bar or with tabs
            List<double> stops = new List<double>();
            if (t.IndexOf('\t') >= 0)
                foreach (W s in format.Obj("TabStops").Each())
                {
                    if (!s.Yes("CustomTab")) continue;
                    stops.Add(s.Num("Position"));
                    k.Tabs += s.Num("Position").ToString(CultureInfo.InvariantCulture) + ":" + s.Int("Alignment") + ":" + s.Int("Leader") + " ";
                }
            for (int i = 0; i < lead; i++)
            {
                if (t[i] != '\t') { at += k.Size / 4; continue; }
                double next = stops.Find(delegate(double s) { return s > at + 0.1; });
                at = next > 0 ? next : (Math.Floor(at / tab + 0.01) + 1) * tab;
            }
            if (t.IndexOf('\t', lead) < 0) k.Tabs = "";
            if (at > 0 && (k.Align == 0 || k.Align == 3)) { if (part) k.Left += at; else k.First += at; }
            return k;
        }
    }
}
