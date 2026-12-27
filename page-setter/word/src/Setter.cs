// Puts the page standard on a Word document: all of it, or only the part that was just written or pasted.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    /// <summary>The user typed while a longer change was going on. Nothing is wrong: look again and go on.</summary>
    class Moved : Exception { }

    sealed class Setter
    {
        const int Undefined = 9999999, Auto = -16777216;                        // Word's "mixed" and "automatic colour"
        const double A4W = 595.3, A4H = 841.9;
        const string Name = "Page Setter";                                      // of our step in Word's list for Ctrl+Z

        readonly W app, doc;
        readonly Standard s;
        bool below;                                                             // the text to set starts right after a table
        public int Headings, Dropped;
        public bool Typing;                                                     // the user has just pressed Enter: leave empty lines above the cursor until there is text below them

        public Setter(W app, W doc, Standard s) { this.app = app; this.doc = doc; this.s = s; }

        // ---------- a new, empty document ----------
        /// <summary>Page and styles only, so that text is in standard from its first letter.</summary>
        public void Prepare()
        {
            bool saved = doc.Yes("Saved");
            Page();
            Styles();
            doc.Do("UndoClear");
            if (saved) doc.Set("Saved", true);                                  // closing it empty must not ask to save
        }

        // ---------- the whole document ----------
        public void Whole(int cursor)
        {
            Together(true, delegate
            {
                Page();
                Styles();
                Paragraphs(0, doc.Obj("Content").Int("End"), cursor, true, false);
            });
        }

        /// <summary>Only the paragraphs from here to there. Pasted text also loses its colours and backgrounds.</summary>
        public void Part(int from, int to, int cursor, bool pasted)
        {
            Together(pasted, delegate { if (pasted && doc.Obj("Range", from, to).Obj("Tables").Int("Count") > 0) Page(); Paragraphs(from, to, cursor, from == 0, pasted); });
        }

        /// <summary>The line above a paste or an answer: now it is known what follows it, so it may be a heading.</summary>
        public void Above(int from)
        {
            if (from == 0) return;
            W line = doc.Obj("Range", from - 1, from).Obj("Paragraphs").Obj("First"), next = line.Obj("Next");
            if (next == null || next.Int("OutlineLevel") < 10) return;          // what came has a heading of its own
            W a = line.Obj("Range"), b = next.Obj("Range");
            if (!a.Yes("Information", 12) && b.Str("Text").Trim() != "") Paragraphs(a.Int("Start"), b.Int("End"), -1, a.Int("Start") == 0, false);
        }

        /// <summary>Only margins and page numbers, after the user changed them.</summary>
        public void Pages() { Together(true, Page); }

        // ---------- one step for Ctrl+Z ----------
        public delegate void Work();

        /// <summary>
        /// Does something as one step that Ctrl+Z takes back. The step begins at the first real change: where all is
        /// right already, nothing comes into Word's list of steps.
        /// </summary>
        /// <param name="still">Word does not draw in between.</param>
        public void Together(bool still, Work work)
        {
            if (Open) { work(); return; }                                       // part of something larger
            Open = true;
            try
            {
                if (still) app.Set("ScreenUpdating", false);
                Begin();
                work();
            }
            finally { try { Close(app); } catch (WordBusy) { } }                // a dialog has just opened: the next look does it
        }

        /// <summary>The next change begins a step, unless one is going on.</summary>
        public void Begin()
        {
            W.First = delegate
            {
                W all = doc.Obj("Content");
                if (before.Count > 3) before.RemoveAt(0);
                before.Add(new KeyValuePair<int, string>(all.Int("End"), all.Str("Text")));
                Step(app, doc);
            };
        }

        static readonly List<KeyValuePair<int, string>> before = new List<KeyValuePair<int, string>>();         // length and text right before our last steps

        /// <summary>Whether the text is again as it was before one of our last steps: the user has taken that back, with Ctrl+Z or with the arrow in Word's window, or has written the same once more.</summary>
        public static bool Back(W doc, int end) { return before.Exists(delegate(KeyValuePair<int, string> b) { return b.Key == end && b.Value == doc.Obj("Content").Str("Text"); }); }

        /// <summary>Whether the style of the text is still as Whole has left it.</summary>
        public bool Stands() { return Math.Abs(doc.Obj("Styles").Obj("Item", -1).Obj("ParagraphFormat").Num("LineSpacing") - 12 * s.Lines) < 0.06; }

        /// <summary>A step has begun. True until it has ended in Word too, even when a dialog came in between.</summary>
        public static bool Open;

        /// <summary>Ends it. Also for what may be left over when this program was stopped half-way.</summary>
        public static void Close(W app)
        {
            W.First = null;
            if (!app.Yes("ScreenUpdating")) app.Set("ScreenUpdating", true);
            Step(app, null);
            Open = false;
        }

        /// <summary>Lets Word begin to put everything in one step, or, without a document, end that. When it cannot, as Word 2007, Ctrl+Z goes back in smaller steps.</summary>
        static void Step(W app, W doc)
        {
            if (!app.Has("UndoRecord")) return;
            try
            {
                W undo = app.Obj("UndoRecord");
                bool on = undo.Yes("IsRecordingCustomRecord");
                if (doc == null) { if (on && undo.Str("CustomRecordName") == Name) undo.Do("EndCustomRecord"); }         // a plugin in Word may have one of its own: that is not ours to end
                else if (!on && app.Obj("ActiveDocument").Str("FullName") == doc.Str("FullName")) undo.Do("StartCustomRecord", Name);       // each document has its own steps, and only those of the one in front can be put together
            }
            catch (WordError e) { Engine.Log(e.ToString()); }
        }

        /// <summary>Word can show a file as a book, in Read Mode, and then refuses every change.</summary>
        public static void Editable(W doc) { W view = doc.Obj("ActiveWindow").Obj("View"); if (view.Yes("ReadingLayout")) view.Set("ReadingLayout", false); }

        // ---------- pages ----------
        void Page()
        {
            bool begin = true;
            foreach (W sec in doc.Obj("Sections").Each())
            {
                W p = sec.Obj("PageSetup");
                bool land = p.Int("Orientation") == 1 || Wide(sec);
                p.Want("Orientation", land ? 1 : 0);
                p.Want("PageWidth", land ? A4H : A4W);
                p.Want("PageHeight", land ? A4W : A4H);
                p.Try("MirrorMargins", 0);                                      // else left and right swap on every second page
                p.Want("Gutter", 0);
                string[] sides = { "TopMargin", "BottomMargin", "LeftMargin", "RightMargin" };
                double[] cm = { s.Top, s.Bottom, s.Left, s.Right };
                for (int k = 0; k < 8; k++)                                     // smaller ones first: Word refuses two that together leave no room
                    if (k > 3 || cm[k] * Standard.Cm < p.Num(sides[k])) p.Want(sides[k % 4], cm[k % 4] * Standard.Cm);
                p.Want("HeaderDistance", s.Top * Standard.Cm / 2);
                p.Want("FooterDistance", s.Bottom * Standard.Cm / 2);
                p.Try("LayoutMode", 0);                                         // no line grid
                Number(sec, begin, s.Numbers);
                begin = false;
            }
        }

        /// <summary>A table of seven or more columns needs a page on its side.</summary>
        static bool Wide(W sec)
        {
            foreach (W t in sec.Obj("Range").Obj("Tables").Each()) if (Columns(t) > 6) return true;
            return false;
        }

        static int Columns(W table) { try { return table.Obj("Columns").Int("Count"); } catch (WordError) { return 0; } }

        /// <summary>"Page 1 of 3", only where the footer is empty. When it is not wanted, only our own is taken away.</summary>
        static void Number(W sec, bool first, bool on)
        {
            W foot = sec.Obj("Footers").Obj("Item", 1);
            if (!first && foot.Yes("LinkToPrevious")) return;
            string text = foot.Obj("Range").Str("Text").Trim();
            int fields = foot.Obj("Range").Obj("Fields").Int("Count");
            if (!on) { if (fields == 2 && Regex.IsMatch(text, @"^Page \d+ of \d+$")) foot.Obj("Range").Do("Delete"); return; }
            if (text != "" || fields > 0) return;
            foot.Obj("Range").Obj("ParagraphFormat").Set("Alignment", 1);
            foreach (object part in new object[] { "Page ", 33, " of ", 26 })   // 33 = PAGE, 26 = NUMPAGES
            {
                W r = foot.Obj("Range");
                r.Do("MoveEnd", 1, -1); r.Do("Collapse", 0);                    // before the last paragraph mark
                if (part is string) r.Do("InsertAfter", part); else r.Obj("Fields").Do("Add", r, part);
            }
        }

        // ---------- styles, so that new typing follows the same standard ----------
        void Styles()
        {
            Style(-1, "body"); Style(-63, "title"); Style(-2, "h1"); Style(-3, "h2"); Style(-4, "h3");
            Style(-180, "list");                                                // what the bullet and number buttons use
        }

        void Style(int id, string role)
        {
            W st;
            try { st = doc.Obj("Styles").Obj("Item", id); } catch (WordError) { return; }
            W f = st.Obj("Font"), p = st.Obj("ParagraphFormat");
            bool head = Head(role);
            if (!Fonts.OldHindi(f.Str("Name")))
            {
                f.Want("Name", s.Font);
                if (Fonts.Hindi != "") f.Try("NameBi", Fonts.Hindi);
                f.Want("Size", s.Points(role)); f.Try("SizeBi", s.Points(role));
            }
            if (head) { f.Want("Bold", -1); f.Try("BoldBi", -1); f.Want("Italic", 0); f.Want("Spacing", 0); Black(f); p.Want("KeepWithNext", -1); }      // Word's own title has its letters closer together
            Space(p, 0, s.Gap);
            if (role == "title") { p.Want("Alignment", 1); try { st.Obj("Borders").Want("Enable", 0); } catch (WordError) { } }     // in a file made with Word 2007 or 2010 it has a blue line below
            else if (role != "list") p.Want("Alignment", s.Justify && !head ? 3 : 0);
            if (role == "list") Apart(st);
        }

        static bool Head(string role) { return role == "title" || role[0] == 'h'; }

        /// <summary>No background, neither of the paragraphs nor of the letters.</summary>
        static void Bare(W paragraphs, W font) { foreach (W x in new W[] { paragraphs, font }) x.Obj("Shading").Want("BackgroundPatternColor", Auto); }

        static void Black(W font) { int c = font.Int("Color"); if (c != 0 && c != Auto) font.Set("Color", Auto); }

        /// <summary>Switches off "Don't add space between paragraphs of the same style".</summary>
        static void Apart(W style) { try { if (style.Yes("NoSpaceBetweenParagraphsOfSameStyle")) style.Set("NoSpaceBetweenParagraphsOfSameStyle", false); } catch (WordError) { } }

        void Space(W p, double before, double after)
        {
            p.Want("SpaceBeforeAuto", 0); p.Want("SpaceAfterAuto", 0);
            p.Want("SpaceBefore", before); p.Want("SpaceAfter", after);
            int rule = p.Int("LineSpacingRule");                                // Word calls 1.5 lines "1", though it was set as "5 = multiple"
            if (rule > 2 && rule != 5 || Math.Abs(p.Num("LineSpacing") - 12 * s.Lines) > 0.06) { p.Set("LineSpacingRule", 5); p.Set("LineSpacing", 12 * s.Lines); }
        }

        // ---------- paragraphs ----------
        List<Para> Read(int from, int to)
        {
            List<Para> ps = new List<Para>();
            List<int> toc = new List<int>();
            foreach (W t in doc.Obj("TablesOfContents").Each()) { W r = t.Obj("Range"); toc.Add(r.Int("Start")); toc.Add(r.Int("End")); }
            for (W p = doc.Obj("Range", from, to).Obj("Paragraphs").Obj("First"); p != null; p = p.Obj("Next"))
            {
                W r = p.Obj("Range"), f = r.Obj("Font");
                Para x = new Para();
                x.Start = r.Int("Start"); x.End = r.Int("End");
                if (ps.Count > 0 && x.Start >= to) break;
                string raw = r.Str("Text");
                x.P = p;
                x.Text = raw.TrimEnd('\r', '\a').Replace('\v', '\n');
                x.Table = r.Yes("Information", 12);
                for (int i = 0; i < toc.Count; i += 2) x.Toc |= x.Start >= toc[i] && x.Start < toc[i + 1];
                if (!x.Table)
                {
                    int level = p.Int("OutlineLevel");
                    x.Role = level < 10 ? "h" + Math.Min(3, level) : "";
                    x.List = r.Obj("ListFormat").Int("ListType") != 0;
                    x.Align = p.Obj("Format").Int("Alignment");
                    x.Bold = f.Int("Bold") == -1;
                    x.Font = f.Str("Name");
                    Fonts.Count(x.Text, Written(x.Font));
                    if (x.Text.Trim() == "") x.Keep = raw != "\r" || r.Obj("ShapeRange").Int("Count") + r.Obj("Fields").Int("Count") + r.Obj("Bookmarks").Int("Count") > 0;
                }
                ps.Add(x);
            }
            return ps;
        }

        void Paragraphs(int from, int to, int cursor, bool top, bool pasted)
        {
            int size = Watch(from, ref to);
            List<Para> ps = Read(from, to);
            string title = null;
            for (int i = 0; top && i < ps.Count && i < 15; i++)                 // a logo or an empty line may stand above the title
                try
                {
                    if (ps[i].Table || ps[i].Text.Trim() == "") continue;
                    if (title == null) title = doc.Obj("Styles").Obj("Item", -63).Str("NameLocal");
                    if (ps[i].P.Obj("Style").Str("NameLocal") == title) ps[i].Role = "title";
                }
                catch (WordError) { }
            string[] roles = Roles(ps, size, cursor, s.Headings, top, top || pasted);
            for (int i = 0; i < ps.Count; i++)
            {
                Para x = ps[i];
                if (roles[i] == "drop") Dropped++;
                if (!Head(roles[i])) continue;
                Headings++;
                if (x.Role == "") { Same(); x.P.Set("Style", roles[i] == "title" ? -63 : -1 - (roles[i][1] - '0')); }
            }

            for (int i = 0; i < ps.Count; )                                     // neighbours that need the same are set together
            {
                string key = Key(ps, roles, i);
                int j = i + 1;
                while (j < ps.Count && Key(ps, roles, j) == key) j++;
                if (key != "") { Same(); Group(ps, roles, i, j, pasted); }
                i = j;
            }

            Same();
            foreach (W t in area.Obj("Tables").Each()) { Same(); Table(t, pasted); }
            Pictures(area);
            Drop(ps, roles);
        }

        /// <summary>What each paragraph is. An empty one stays at the end of the document, where the user is about to write, and between two tables: with nothing between them, Word makes them one.</summary>
        string[] Roles(List<Para> ps, int size, int cursor, bool find, bool top, bool level)
        {
            string[] roles = Plan.Roles(ps, find, top, level);
            int end = ps[ps.Count - 1].End;
            below = first > 0 && doc.Obj("Range", first - 1, first).Yes("Information", 12);
            bool over = end < size && doc.Obj("Range", end, end).Yes("Information", 12);        // right behind this text is a table
            for (int i = 0; i < ps.Count; i++)
                if (roles[i] == "drop" && (ps[i].End >= size || Writing(ps, i, cursor) || (i + 1 < ps.Count ? ps[i + 1].Table : over) && AfterTable(ps, roles, i))) roles[i] = "body";
            return roles;
        }

        /// <summary>Whether the user is about to write in this empty paragraph (or, while typing, in an empty one right below it).</summary>
        bool Writing(List<Para> ps, int i, int cursor)
        {
            for (; i < ps.Count && ps[i].Text.Trim() == "" && !ps[i].Table; i++)
            {
                if (cursor >= ps[i].Start && cursor < ps[i].End || Typing && cursor == ps[i].End) return true;
                if (!Typing) return false;
            }
            return false;
        }

        /// <summary>Takes away the empty paragraphs here, and leaves everything else as it is.</summary>
        public void Tidy(int from, int to, int cursor)
        {
            int size = Watch(from, ref to);
            List<Para> ps = Read(from, to);
            Drop(ps, Roles(ps, size, cursor, false, false, false));
        }

        // Positions read before are right only while the text there has not changed. Word moves this range along with every
        // change in it or above it, so it tells. What the user goes on typing below it does no harm.
        W area;
        int first, last;

        int Watch(int from, ref int to)
        {
            int size = doc.Obj("Content").Int("End");
            to = Math.Min(to, size);
            area = doc.Obj("Range", from, to); first = from; last = to;
            return size;
        }

        void Same() { if (area.Int("Start") != first || area.Int("End") != last) throw new Moved(); }

        /// <summary>Letters taken away by our own work: all other changes in length are the user's.</summary>
        public int Removed;

        void Drop(List<Para> ps, string[] roles)
        {
            for (int i = ps.Count - 1; i >= 0; i--)
            {
                if (roles[i] != "drop") continue;
                Same();
                ps[i].P.Obj("Range").Do("Delete");
                int now = area.Int("End");
                Removed += last - now;
                last = now;
            }
        }

        /// <summary>Whether this comes right after a table, once the empty lines between are gone.</summary>
        bool AfterTable(List<Para> ps, string[] roles, int i) { do i--; while (i >= 0 && roles[i] == "drop"); return i < 0 ? below : ps[i].Table; }

        string Key(List<Para> ps, string[] roles, int i)
        {
            if (roles[i] == "drop" || roles[i] == "table") return "";
            Para x = ps[i];
            return roles[i] + "|" + x.Align + "|" + AfterTable(ps, roles, i) + "|" + Fonts.OldHindi(x.Font) + "|" + (x.Text.IndexOf('\n') >= 0) + "|" + (x.Text.Trim() == "") + "|" + (x.List ? i : 0);
        }

        void Group(List<Para> ps, string[] roles, int i, int j, bool pasted)
        {
            Para x = ps[i];
            string role = roles[i];
            W r = doc.Obj("Range", x.Start, ps[j - 1].End), f = r.Obj("Font"), p = r.Obj("ParagraphFormat");
            bool head = Head(role);
            if (!Fonts.OldHindi(x.Font)) Font(x.Start, ps[j - 1].End, s.Points(role));
            if (head) { f.Want("Bold", -1); Black(f); p.Want("KeepWithNext", -1); }
            if (pasted && !head) Black(f);
            if (pasted)                                                         // a web page in dark mode brings white text on black
                try { Bare(r, f); } catch (WordError) { }
            Space(p, AfterTable(ps, roles, i) ? s.Gap : 0, s.Gap);
            if (role == "toc") { if (x.Align == 3) p.Want("Alignment", 0); return; }
            if (role != "list") { p.Want("LeftIndent", 0); p.Want("RightIndent", 0); p.Want("FirstLineIndent", 0); }
            else Apart(x.P.Obj("Style"));
            bool lines = x.Text.IndexOf('\n') >= 0;                             // justify stretches lines that end in Shift+Enter
            if (role == "title") { if (x.Align == 0 || x.Align == 3) p.Want("Alignment", 1); }
            else if (!head && s.Justify && x.Align == (lines ? 3 : 0) && x.Text.Trim() != "") p.Want("Alignment", lines ? 0 : 3);
        }

        // What is written here in each font. A dot or a number alone does not tell whether its font is an old Hindi one.
        readonly Dictionary<string, int[]> written = new Dictionary<string, int[]>();

        int[] Written(string font)
        {
            int[] n;
            if (!written.TryGetValue(font, out n)) written[font] = n = new int[2];
            return n;
        }

        /// <summary>Gives text the standard size, and the standard font where the letters allow it.</summary>
        void Font(int a, int b, double size)
        {
            List<KeyValuePair<string, W>> pieces = new List<KeyValuePair<string, W>>();
            Pieces(a, b, pieces);
            foreach (KeyValuePair<string, W> x in pieces)
            {
                if (Fonts.OldHindi(x.Key)) continue;
                W f = x.Value.Obj("Font");
                if (x.Key != s.Font && Fonts.Replaceable(x.Key, Written(x.Key))) f.Set("Name", s.Font);
                if (Fonts.Hindi != "") f.Try("NameBi", Fonts.Hindi);
                f.Want("Size", size); f.Try("SizeBi", size);
            }
        }

        /// <summary>A range of several fonts is halved until each piece has one.</summary>
        void Pieces(int a, int b, List<KeyValuePair<string, W>> all)
        {
            W r = doc.Obj("Range", a, b);
            string name = r.Obj("Font").Str("Name");
            if (name == "" && b - a > 1) { int m = (a + b) / 2; Pieces(a, m, all); Pieces(m, b, all); return; }
            if (name != s.Font) Fonts.Count(r.Str("Text"), Written(name));
            all.Add(new KeyValuePair<string, W>(name, r));
        }

        void Table(W t, bool pasted)
        {
            W r = t.Obj("Range"), p = r.Obj("ParagraphFormat");
            Space(p, 0, 0);
            if (p.Int("Alignment") == 3) p.Set("Alignment", 0);
            Lead(t);
            Font(r.Int("Start"), r.Int("End"), Math.Round(s.Size * (Columns(t) > 6 ? 0.8 : 1) * 2) / 2);
            if (pasted)
                try
                {
                    W f = r.Obj("Font"), cells = t.Obj("Shading");
                    Black(f);
                    Bare(p, f);
                    if (Dark(cells.Int("BackgroundPatternColor"))) cells.Set("BackgroundPatternColor", Auto);      // a light header row stays
                }
                catch (WordError) { }
            if (t.Int("PreferredWidthType") != 2 || t.Int("PreferredWidth") != 100) t.Do("AutoFitBehavior", 2);        // as wide as the text
        }

        /// <summary>The heading row is never left alone at the end of a page. A long first row is text: it may begin there.</summary>
        static void Lead(W t)
        {
            try
            {
                W rows = t.Obj("Rows"), first = rows.Obj("Item", 1).Obj("Range");
                if (rows.Int("Count") > 1 && first.Int("End") - first.Int("Start") < 500) first.Obj("ParagraphFormat").Want("KeepWithNext", -1);
            }
            catch (WordError) { }                                               // cells of several rows are joined into one: Word gives no single row
        }

        static bool Dark(int c) { return c >= 0 && c != Undefined && (c & 255) * 3 + (c >> 8 & 255) * 6 + (c >> 16 & 255) < 1280; }

        /// <summary>For a table the user has just drawn, or pasted something into.</summary>
        public void TableAt(W selection, bool pasted)
        {
            W t = selection.Obj("Tables").Obj("Item", 1), p = t.Obj("Range").Obj("ParagraphFormat");
            if (pasted || p.Num("SpaceAfter") == s.Gap || p.Int("Alignment") == 3) Together(pasted, delegate { Table(t, pasted); });
        }

        void Pictures(W range)
        {
            foreach (W pic in range.Obj("InlineShapes").Each())
            {
                try
                {
                    W page = pic.Obj("Range").Obj("Sections").Obj("Item", 1).Obj("PageSetup");
                    double room = page.Num("PageWidth") - (s.Left + s.Right) * Standard.Cm, wide = pic.Num("Width"), high = pic.Num("Height");
                    if (wide <= room + 0.5) continue;
                    pic.Set("Height", high * room / wide);
                    pic.Set("Width", room);
                }
                catch (WordError) { }                                           // a line or object that has no size of its own
            }
        }

        // ---------- the copy kept before a whole document is changed ----------
        /// <summary>Writes the document as it is now to a file Word can open. Returns its path.</summary>
        public string Backup()
        {
            string dir = Path.Combine(Standard.Home, "backup");
            Directory.CreateDirectory(dir);
            FileInfo[] old = new DirectoryInfo(dir).GetFiles("*.xml");
            Array.Sort(old, delegate(FileInfo a, FileInfo b) { return b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc); });
            for (int i = 19; i < old.Length; i++) old[i].Delete();
            string name = Path.GetFileNameWithoutExtension(doc.Str("Name"));
            foreach (char c in Path.GetInvalidFileNameChars()) name = name.Replace(c, ' ');
            string path = Path.Combine(dir, name + " " + DateTime.Now.ToString("yyyy-MM-dd HH-mm-ss") + ".xml");
            File.WriteAllText(path, doc.Obj("Content").Str("WordOpenXML"), new UTF8Encoding(false));
            return path;
        }
    }
}
