// Puts the page design on a Word document, the standard or a template: on all of it, or only on the part that was just written or pasted.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    /// <summary>The user typed while a longer change was going on. Nothing is wrong: look again and go on.</summary>
    class Moved : Exception { }

    sealed class Setter
    {
        const string Name = "Page Setter";                                      // of our step in Word's list for Ctrl+Z
        public const string Mark = "PageSetter";                                // of our notes in a document: the name of its template, and what we have put into header and footer
        public const string Usual = "*";                                        // in place of that name: the user wants the standard here. No file can have this name

        readonly W app, doc;
        readonly Design s;
        readonly Template t;                                                    // the same, when it is a template
        bool old;                                                               // the document had a template until now, and gets the standard
        bool below;                                                             // the text to set starts right after a table
        public int Headings, Dropped;
        public bool Kept, Lost;                                                 // the letterhead was not put in, because of the user's own header; a picture of it did not come
        public bool Typing;                                                     // the user has just pressed Enter: leave empty lines above the cursor until there is text below them

        public Setter(W app, W doc, Design s) { this.app = app; this.doc = doc; this.s = s; t = s as Template; }

        // ---------- a new, empty document ----------
        /// <summary>Page and styles only, so that text is in standard from its first letter.</summary>
        public void Prepare()
        {
            bool saved = doc.Yes("Saved");
            old = Leaves(Note(doc, Mark));
            Paper(true, delegate(W paper) { Page(); Styles(); Head(paper, false); Numbers(); Named(); });
            doc.Do("UndoClear");
            if (saved) doc.Set("Saved", true);                                  // closing it empty must not ask to save
        }

        // ---------- the whole document ----------
        /// <param name="asked">The user has pressed something for it. If not, a file keeps its header as it is.</param>
        public void Whole(int cursor, bool asked)
        {
            string note = Note(doc, Mark);
            old = Leaves(note);
            asked |= doc.Str("Path") == "";
            Paper(asked, delegate(W paper)
            {
                Together(true, delegate
                {
                    if (paper != null) Begin();                                 // to open it may have ended the step this is a part of
                    Page();
                    Styles();
                    if (note != "" && (t == null || t.Name != note)) Leave(Template.Load(note), ref cursor);
                    if (asked) Head(paper, t != null && t.Typed(Texts(0, Math.Min(5000, doc.Obj("Content").Int("End")))) > 0);
                    Numbers();
                    Paragraphs(0, doc.Obj("Content").Int("End"), cursor, true, false);
                    Named();
                });
            });
        }

        bool Leaves(string note) { return t == null && note != "" && note != Usual; }

        /// <summary>Notes in the document what it follows, so that it keeps that when another template is chosen.</summary>
        void Named() { Note(doc, Mark, t != null ? t.Name : Template.Names().Length > 0 ? Usual : ""); }

        /// <summary>Only the paragraphs from here to there. Pasted text also loses its colours and backgrounds.</summary>
        public void Part(int from, int to, int cursor, bool pasted)
        {
            Together(pasted, delegate { if (pasted && doc.Obj("Range", from, to).Obj("Tables").Int("Count") > 0) Page(); if (t != null) from = Around(from, ref to); Paragraphs(from, to, cursor, from == 0, pasted); });
        }

        /// <summary>The line above a paste or an answer: now it is known what follows it, so it may be a heading.</summary>
        public void Above(int from)
        {
            if (from == 0 || t != null) return;                                 // with a template, Part has looked at it
            W line = doc.Obj("Range", from - 1, from).Obj("Paragraphs").Obj("First"), next = line.Obj("Next");
            if (next == null || next.Int("OutlineLevel") < 10) return;          // what came has a heading of its own
            W a = line.Obj("Range"), b = next.Obj("Range");
            if (!a.Yes("Information", 12) && b.Str("Text").Trim() != "") Paragraphs(a.Int("Start"), b.Int("End"), -1, a.Int("Start") == 0, false);
        }

        /// <summary>Only margins and page numbers, after the user changed them.</summary>
        public void Pages() { Together(true, delegate { Page(); Numbers(); }); }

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

        /// <summary>How the style of the text looks. When this is not as Whole has left it, the user has taken that back.</summary>
        public static string Normal(W doc)
        {
            W st = doc.Obj("Styles").Obj("Item", -1), p = st.Obj("ParagraphFormat"), f = st.Obj("Font");
            return p.Num("LineSpacing").ToString("0.0") + "|" + p.Num("SpaceAfter").ToString("0.0") + "|" + f.Num("Size") + "|" + f.Str("Name");
        }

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
            double narrow = Math.Min(s.Wide, s.High), wide = Math.Max(s.Wide, s.High);
            foreach (W sec in doc.Obj("Sections").Each())
            {
                W p = sec.Obj("PageSetup");
                bool land = s.Wide > s.High || Wide(sec) || !old && p.Int("Orientation") == 1;
                p.Want("Orientation", land ? 1 : 0);
                p.Want("PageWidth", land ? wide : narrow);
                p.Want("PageHeight", land ? narrow : wide);
                p.Try("MirrorMargins", 0);                                      // else left and right swap on every second page
                p.Want("Gutter", 0);
                string[] sides = { "TopMargin", "BottomMargin", "LeftMargin", "RightMargin" };
                double[] cm = { s.Top, s.Bottom, s.Left, s.Right };
                for (int k = 0; k < 8; k++)                                     // smaller ones first: Word refuses two that together leave no room
                    if (k > 3 || cm[k] * Design.Cm < p.Num(sides[k])) p.Want(sides[k % 4], cm[k % 4] * Design.Cm);
                p.Want("HeaderDistance", s.Head * Design.Cm);
                p.Want("FooterDistance", s.Foot * Design.Cm);
                p.Try("LayoutMode", 0);                                         // no line grid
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
        void Numbers()
        {
            bool begin = true;
            if (!s.Numbers && Note(doc, Mark + "Footers") != "") return;        // the footer is the template's
            foreach (W sec in doc.Obj("Sections").Each())
            {
                Number(sec.Obj("Footers").Obj("Item", 1), begin);
                if (t != null && begin && sec.Obj("PageSetup").Yes("DifferentFirstPageHeaderFooter")) Number(sec.Obj("Footers").Obj("Item", 2), true);
                begin = false;
            }
        }

        /// <summary>Whether the page number there is ours.</summary>
        static bool Counted(W foot) { return foot.Obj("Fields").Int("Count") == 2 && Regex.IsMatch(foot.Str("Text").Trim(), @"^Page \d+ of \d+$"); }

        void Number(W foot, bool first)
        {
            if (!first && foot.Yes("LinkToPrevious")) return;
            if (!s.Numbers) { if (Counted(foot.Obj("Range"))) foot.Obj("Range").Do("Delete"); return; }
            if (foot.Obj("Range").Str("Text").Trim() != "" || foot.Obj("Range").Obj("Fields").Int("Count") > 0) return;
            foot.Obj("Range").Obj("ParagraphFormat").Set("Alignment", 1);
            foreach (object part in new object[] { "Page ", 33, " of ", 26 })   // 33 = PAGE, 26 = NUMPAGES
            {
                W r = foot.Obj("Range");
                r.Do("MoveEnd", 1, -1); r.Do("Collapse", 0);                    // before the last paragraph mark
                if (part is string) r.Do("InsertAfter", part); else r.Obj("Fields").Do("Add", r, part);
            }
        }

        // ---------- the letterhead of a template: it goes into the header and footer, so that the text below can be set freely ----------
        delegate void With(W paper);

        /// <summary>Does something while the file of the template is open, out of sight. To open or close a file ends a step for Ctrl+Z, so that is done around it.</summary>
        void Paper(bool wanted, With work)
        {
            W paper = null;
            if (wanted && t != null && t.Letterhead)
                try { paper = t.Open(app); }
                catch (WordError e) { Engine.Log(e.ToString()); Lost = true; }
            try
            {
                if (paper != null && app.Obj("ActiveDocument").Str("FullName") != doc.Str("FullName")) doc.Do("Activate");
                work(paper);
            }
            finally { if (paper != null) paper.Do("Close", 0); }
        }

        /// <summary>Gives the pages the header and footer of the template, or takes away those of the one before. The user's own stay.</summary>
        /// <param name="typed">The letterhead stands in the text of this document already.</param>
        void Head(W paper, bool typed)
        {
            const string First = "DifferentFirstPageHeaderFooter";
            W sec = doc.Obj("Sections").Obj("Item", 1), page = sec.Obj("PageSetup"), from = paper == null ? null : paper.Obj("Sections").Obj("Item", 1);
            W block = paper == null || typed || !paper.Obj("Bookmarks").Yes("Exists", Template.Place) ? null : paper.Obj("Bookmarks").Obj("Item", Template.Place).Obj("Range");
            string[] sides = { "Headers", "Footers" };
            bool[] free = { Free(sec, sides[0]), Free(sec, sides[1]) };
            if (block != null && !free[0]) { block = null; Kept = true; }
            bool first = from != null && (t.FirstPage || block != null);
            if (first && !page.Yes(First))
            {
                page.Set(First, -1); Note(doc, Mark + "First", "1");
                for (int i = 0; i < 2; i++) if (!free[i]) Carry(sec.Obj(sides[i]).Obj("Item", 1).Obj("Range"), sec.Obj(sides[i]).Obj("Item", 2), false);       // the user's own, on the first page too
            }
            else if (!first && Note(doc, Mark + "First") != "")
            {
                for (int i = 0; i < 2; i++) if (free[i]) Clear(sec.Obj(sides[i]).Obj("Item", 2).Obj("Range"));
                page.Want(First, 0); Note(doc, Mark + "First", "");
            }
            for (int i = 0; i < 2; i++)
            {
                if (!free[i]) { Kept |= from != null && Print(from, sides[i]) != ""; continue; }
                for (int kind = 1; kind < 3; kind++)                            // of all pages, of the first one
                {
                    W to = sec.Obj(sides[i]).Obj("Item", kind), source = from == null ? null : from.Obj(sides[i]).Obj("Item", t.FirstPage ? kind : 1).Obj("Range");
                    if (kind == 2 && !to.Yes("Exists")) continue;
                    bool full = source != null && Print(source) != "";
                    if (Print(to.Obj("Range")) != "") Clear(to.Obj("Range"));
                    if (full) Carry(source, to, false);
                    if (kind == 1 || i == 1 || block == null) continue;
                    double room = (t.Top - t.HeadAt) * Design.Cm;               // the header begins higher up than the text did
                    if (!full && room > 1) { Small(to.Obj("Range"), room); full = true; }
                    Carry(block, to, full);
                }
                Note(doc, Mark + sides[i], Print(sec, sides[i]));
            }
        }

        /// <summary>Whether there is no header (or footer), or only what we have put there.</summary>
        bool Free(W sec, string side)
        {
            string now = Print(sec, side);
            return now == "" || now == Note(doc, Mark + side) || side == "Footers" && Counted(sec.Obj(side).Obj("Item", 1).Obj("Range"));
        }

        /// <summary>What a header says, with # for its numbers, and how many pictures it has; "" when it is empty.</summary>
        public static string Print(W r) { int n = Drawn(r); return Regex.Replace(r.Str("Text"), @"\d+", "#").Trim() + (n > 0 ? "[" + n + "]" : ""); }

        /// <summary>The same for that of all pages and that of the first one.</summary>
        public static string Print(W sec, string side)
        {
            W all = sec.Obj(side), first = all.Obj("Item", 2);
            string a = Print(all.Obj("Item", 1).Obj("Range")), b = first.Yes("Exists") ? Print(first.Obj("Range")) : "";
            return a + b == "" ? "" : a + " | " + b;
        }

        /// <summary>The number of pictures and drawings.</summary>
        public static int Drawn(W r) { return r.Obj("InlineShapes").Int("Count") + r.Obj("ShapeRange").Int("Count"); }

        static void Clear(W r)
        {
            if (r.Obj("ShapeRange").Int("Count") > 0) r.Obj("ShapeRange").Do("Delete");         // they hang on the last paragraph too, which stays
            r.Do("Delete");
            r.Obj("ParagraphFormat").Do("Reset"); r.Obj("Font").Do("Reset");
        }

        /// <summary>An empty line of this height.</summary>
        static void Small(W r, double high)
        {
            W p = r.Obj("ParagraphFormat");
            r.Obj("Font").Want("Size", 1);
            p.Want("SpaceBefore", 0); p.Want("SpaceAfter", 0); p.Want("LineSpacingRule", 4); p.Want("LineSpacing", high);
        }

        /// <summary>Copies text with its pictures and tables into a header. The styles of this document may look different, so what differs is set.</summary>
        /// <param name="below">What is in the header stays above it.</param>
        void Carry(W from, W header, bool below)
        {
            W to = header.Obj("Range"), lines = from.Obj("Paragraphs");
            int n = lines.Int("Count"), before = below ? to.Obj("Paragraphs").Int("Count") : 0, drawn = Drawn(from) + Drawn(to);
            if (below) { to.Do("InsertParagraphAfter"); to = header.Obj("Range").Obj("Paragraphs").Obj("Last").Obj("Range"); to.Obj("ParagraphFormat").Do("Reset"); }
            bool came = false;
            try { to.Set("FormattedText", from.Obj("FormattedText")); came = Drawn(header.Obj("Range")) >= drawn; } catch (WordError e) { Engine.Log(e.ToString()); }
            if (!came) try { to.Do("InsertXML", from.Str("WordOpenXML")); } catch (WordError e) { Engine.Log(e.ToString()); }       // drawings that float over the page
            Lost |= Drawn(header.Obj("Range")) < drawn;
            for (int i = 0; i < 2 && header.Obj("Range").Obj("Paragraphs").Int("Count") > before + n; i++)       // the line that was there is still below it
            {
                W last = header.Obj("Range").Obj("Paragraphs").Obj("Last").Obj("Range");
                if (last.Str("Text") != "\r") break;
                if (i == 0) last.Do("Delete"); else Small(last, 1);
            }
            W made = header.Obj("Range").Obj("Paragraphs");
            for (int i = 1; i <= n && before + i <= made.Int("Count"); i++) Match(lines.Obj("Item", i), made.Obj("Item", before + i));
        }

        /// <summary>Gives a paragraph the look of another one.</summary>
        static void Match(W a, W b)
        {
            W f = a.Obj("Format"), g = b.Obj("Format"), from = a.Obj("Range"), to = b.Obj("Range");
            foreach (string n in new string[] { "Alignment", "LeftIndent", "RightIndent", "FirstLineIndent", "SpaceBeforeAuto", "SpaceAfterAuto", "SpaceBefore", "SpaceAfter", "LineSpacingRule", "LineSpacing" }) g.Want(n, f.Num(n));
            if (Ink(from.Obj("Font"), to.Obj("Font"))) return;
            W all = from.Obj("Words"), made = to.Obj("Words");
            for (int i = 1, n = Math.Min(all.Int("Count"), made.Int("Count")); i <= n; i++) Ink(all.Obj("Item", i).Obj("Font"), made.Obj("Item", i).Obj("Font"));
        }

        /// <summary>Gives letters the look of others. False when those do not all look the same.</summary>
        static bool Ink(W from, W to)
        {
            string name = from.Str("Name");
            bool all = name != "";
            if (all) to.Want("Name", name);
            foreach (string n in new string[] { "Size", "Bold", "Italic", "Underline", "Color" })
            {
                double v = from.Num(n);
                if (v == Look.Any) all = false; else to.Want(n, v);
            }
            return all;
        }

        /// <summary>A note of ours in a document, which is saved with it. "" when there is none.</summary>
        public static string Note(W doc, string name)
        {
            foreach (W v in doc.Obj("Variables").Each()) if (v.Str("Name") == name) return v.Str("Value");
            return "";
        }

        public static void Note(W doc, string name, string value)
        {
            W all = doc.Obj("Variables");
            foreach (W v in all.Each())
            {
                if (v.Str("Name") != name) continue;
                if (value == "") v.Do("Delete"); else v.Want("Value", value);
                return;
            }
            if (value != "") all.Do("Add", name, value);
        }

        /// <summary>Takes out the letterhead of the template before, where it was typed into the text.</summary>
        void Leave(Template was, ref int cursor)
        {
            if (was == null) return;
            int size = doc.Obj("Content").Int("End"), n = was.Typed(Texts(0, Math.Min(5000, size)));
            if (n == 0) return;
            W top = doc.Obj("Range", 0, 0);
            top.Int("MoveEnd", 4, n);
            top.Do("Delete");
            int less = size - doc.Obj("Content").Int("End");
            Removed += less; cursor = Math.Max(0, cursor - less);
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
            Look k = s.Of(role);
            W f = st.Obj("Font"), p = st.Obj("ParagraphFormat");
            bool head = Plan.Head(role);
            if (Fonts.OldHindi(k.Font) && doc.Obj("Content").Str("Text").Trim() != "") k = Plain(k, role);         // what is written already would turn into other letters
            if (!Fonts.OldHindi(f.Str("Name")) || Fonts.OldHindi(k.Font))
            {
                f.Want("Name", k.Font);
                if (k.Hindi != "") f.Try("NameBi", k.Hindi);
                f.Want("Size", k.Size); f.Try("SizeBi", k.SizeBi);
            }
            if (head) { f.Want("Bold", k.Bold); f.Try("BoldBi", k.Bold); f.Want("Italic", k.Italic == Look.Any ? 0 : k.Italic); f.Want("Spacing", 0); p.Want("KeepWithNext", -1); }      // Word's own title has its letters closer together
            if (head || t != null || old) Paint(f, k.Color == Look.Any ? Look.Auto : k.Color);
            Space(p, k, 0, s.Between(role, "body"));
            if (role != "list") p.Want("Alignment", k.Align); else Apart(st);
            if (role == "title") try { st.Obj("Borders").Want("Enable", 0); } catch (WordError) { }     // in a file made with Word 2007 or 2010 it has a blue line below
        }

        /// <summary>The same with a font for text that anyone can read, in place of an old Hindi one.</summary>
        static Look Plain(Look k, string role)
        {
            Look usual = new Standard().Of(role);
            k = k.Copy(); k.Font = usual.Font; k.Hindi = usual.Hindi; k.Size = usual.Size; k.SizeBi = usual.SizeBi;
            return k;
        }

        /// <summary>No background, neither of the paragraphs nor of the letters.</summary>
        static void Bare(W paragraphs, W font) { foreach (W x in new W[] { paragraphs, font }) x.Obj("Shading").Want("BackgroundPatternColor", Look.Auto); }

        static void Paint(W font, int color)
        {
            int c = font.Int("Color");
            if (c != color && (color != Look.Auto || c != 0)) font.Set("Color", color);         // black is as good as "automatic"
        }

        /// <summary>Switches off "Don't add space between paragraphs of the same style".</summary>
        static void Apart(W style) { try { if (style.Yes("NoSpaceBetweenParagraphsOfSameStyle")) style.Set("NoSpaceBetweenParagraphsOfSameStyle", false); } catch (WordError) { } }

        static void Space(W p, Look k, double before, double after)
        {
            p.Want("SpaceBeforeAuto", 0); p.Want("SpaceAfterAuto", 0);
            p.Want("SpaceBefore", before); p.Want("SpaceAfter", after);
            int rule = p.Int("LineSpacingRule");                                // Word calls 1.5 lines "1", though it was set as "5 = multiple"
            if ((rule < 3 ? 5 : rule) != k.Rule || Math.Abs(p.Num("LineSpacing") - k.Lines) > 0.06) { p.Set("LineSpacingRule", k.Rule); p.Set("LineSpacing", k.Lines); }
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

        // ---------- the parts of a letter, for a template ----------
        const int Far = 20000, Near = 3000;                                     // how many letters above and below are looked at

        /// <summary>The lines there, in the form that Letter wants.</summary>
        List<string> Texts(int from, int to)
        {
            List<string> all = new List<string>(doc.Obj("Range", from, to).Str("Text").Replace("\r\a", "\a\r").Split('\r'));
            if (all[all.Count - 1] == "") all.RemoveAt(all.Count - 1);          // behind the end of the last line
            return all;
        }

        /// <summary>The same for a paragraph.</summary>
        public static string Line(Para x) { return x.Table ? x.Text + "\a" : x.Text; }

        /// <summary>The paragraphs there, after the lines of an address that end in Shift+Enter have become some of their own.</summary>
        public List<Para> Letters(int from, int to) { Split(from, to); return Read(from, to); }

        void Split(int from, int to)
        {
            W text = doc.Obj("Range", from, to);
            if (text.Str("Text").IndexOf('\v') < 0) return;
            List<string> all = Texts(Math.Max(0, from - Far), from), here = Texts(from, to);
            List<int> at = new List<int>();
            foreach (string line in here) { at.Add(all.Count); all.AddRange(line.Split('\v')); }
            at.Add(all.Count);
            all.AddRange(Texts(to, Math.Min(doc.Obj("Content").Int("End"), to + Near)));
            string[] parts = Letter.Parts(all);
            List<string> split = new List<string>();
            for (int i = 0; i < here.Count; i++) if (at[i + 1] - at[i] > 1 && Array.FindIndex(parts, at[i], at[i + 1] - at[i], delegate(string x) { return x != ""; }) >= 0) split.Add(here[i]);
            for (W p = text.Obj("Paragraphs").Obj("First"); p != null && split.Count > 0; p = p.Obj("Next"))
            {
                W r = p.Obj("Range");
                string line = r.Str("Text");
                int a = r.Int("Start");
                if (a >= to) break;
                if (!split.Contains(line.TrimEnd('\r'))) continue;
                for (int i = line.Length - 1; i > 0; i--)
                {
                    if (line[i] != '\v') continue;
                    W end = doc.Obj("Range", a + i, a + i + 1);
                    if (end.Str("Text") != "\v") continue;                      // hidden letters or a field in front of it: the places do not agree
                    end.Set("Text", "\r");
                    doc.Obj("Range", a + i, a + i).Obj("ParagraphFormat").Want("SpaceAfter", 0); doc.Obj("Range", a + i + 1, a + i + 1).Obj("ParagraphFormat").Want("SpaceBefore", 0);
                }
            }
        }

        /// <summary>
        /// The lines around a line tell what it is: a name below "Yours faithfully" is the signature. Where a line above has become another part
        /// through what is new, the work begins there, else one line above, which may be a heading now. Returns that place.
        /// </summary>
        int Around(int from, ref int to)
        {
            int size = doc.Obj("Content").Int("End"), i = 0;
            to = Math.Min(to, size);
            Split(from, to);
            List<string> above = Texts(Math.Max(0, from - Far), from), all = new List<string>(above);
            all.AddRange(Texts(from, to)); all.AddRange(Texts(to, Math.Min(size, to + Near)));
            string[] before = Letter.Parts(above), now = Letter.Parts(all);
            while (i < above.Count - 1 && before[i] == now[i]) i++;
            for (int k = i; k < above.Count; k++) if (before[k] != "" && now[k] == "") Up(from, above.Count - k).Obj("Paragraphs").Obj("First").Obj("Range").Obj("Font").Do("Reset");        // no signature after all: plain letters again
            return Up(from, above.Count - i).Int("Start");
        }

        /// <summary>The text from so many paragraphs above this place to there.</summary>
        W Up(int place, int paragraphs)
        {
            W r = doc.Obj("Range", place, place);
            if (paragraphs > 0) r.Int("MoveStart", 4, -paragraphs);
            return r;
        }

        string next = "";                                                       // what stands right below the text to set, "" when that is not written yet
        int rest;                                                               // where a letterhead that is typed into the text ends

        /// <summary>Puts the parts of a letter among the roles, and gives the line above the space it needs now.</summary>
        void Parts(List<Para> ps, string[] roles, int size)
        {
            List<string> lines = Texts(Math.Max(0, first - Far), first);
            int above = lines.Count, end = above + ps.Count;
            foreach (Para x in ps) lines.Add(Line(x));
            lines.AddRange(Texts(last, Math.Min(size, last + Near)));
            string[] parts = Letter.Parts(lines);
            Plan.Letter(roles, parts, above);
            if (t == null) return;
            for (int i = Math.Min(first == 0 ? t.Typed(lines) : 0, ps.Count) - 1; i >= 0; i--) { roles[i] = "letterhead"; rest = Math.Max(rest, ps[i].End); }
            int k = end;
            while (k < lines.Count && lines[k].Trim() == "") k++;
            next = k == lines.Count ? "" : lines[k].EndsWith("\a") ? "table" : parts[k] == "" ? "body" : parts[k];
            if (above == 0) return;
            W line = doc.Obj("Range", first - 1, first).Obj("Paragraphs").Obj("First");
            string role = lines[above - 1].Trim() == "" || lines[above - 1].EndsWith("\a") ? "" : parts[above - 1] != "" ? parts[above - 1] : line.Int("OutlineLevel") < 10 ? "h" + Math.Min(3, line.Int("OutlineLevel")) : line.Obj("Range").Obj("ListFormat").Int("ListType") != 0 ? "list" : "body";
            if (role != "") line.Obj("Format").Want("SpaceAfter", After(role, ps, roles, 0));
        }

        /// <summary>The space between a paragraph and the first one that stays from here on. While nothing is written there yet, an address goes on.</summary>
        double After(string role, List<Para> ps, string[] roles, int i)
        {
            while (i < roles.Length && (roles[i] == "drop" || ps[i].Text.Trim() == "" && !ps[i].Table)) i++;
            string below = i < roles.Length ? roles[i] : next;
            return s.Between(role, below != "" ? below : Letter.Long(role) ? role : "body");
        }

        // ---------- setting them ----------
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
            if (t != null || old) Parts(ps, roles, size);
            for (int i = 0; i < ps.Count; i++)
            {
                Para x = ps[i];
                if (roles[i] == "drop") Dropped++;
                if (Letter.Is(roles[i]) && x.Role != "") { Same(); x.P.Set("Style", -1); }       // the AI likes to make a heading of the subject
                if (!Plan.Head(roles[i])) continue;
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
            foreach (W table in area.Obj("Tables").Each()) { Same(); if (table.Obj("Range").Int("Start") >= rest) Table(table, pasted); }
            Pictures(area);
            Drop(ps, roles, t != null);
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
            Drop(ps, Roles(ps, size, cursor, false, false, false), false);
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

        /// <param name="blanks">Also the blanks and tabs in front of a line: a template moves it to its place in another way.</param>
        void Drop(List<Para> ps, string[] roles, bool blanks)
        {
            for (int i = ps.Count - 1; i >= 0; i--)
            {
                Para x = ps[i];
                int lead = blanks && (roles[i] == "body" || Letter.Is(roles[i])) && x.Text.Trim() != "" ? x.Text.Length - x.Text.TrimStart(' ', '\t', '\u00a0').Length : 0;
                if (roles[i] != "drop" && lead == 0) continue;
                Same();
                W r = roles[i] == "drop" ? x.P.Obj("Range") : doc.Obj("Range", x.Start, x.Start + lead);
                if (lead > 0 && r.Str("Text").Trim() != "") continue;           // something hidden is there too
                r.Do("Delete");
                int now = area.Int("End");
                Removed += last - now;
                last = now;
            }
        }

        /// <summary>Whether this comes right after a table, once the empty lines between are gone.</summary>
        bool AfterTable(List<Para> ps, string[] roles, int i) { do i--; while (i >= 0 && roles[i] == "drop"); return i < 0 ? below : ps[i].Table; }

        string Key(List<Para> ps, string[] roles, int i)
        {
            if (roles[i] == "drop" || roles[i] == "table" || roles[i] == "letterhead") return "";
            Para x = ps[i];
            return roles[i] + "|" + x.Align + "|" + AfterTable(ps, roles, i) + "|" + Fonts.OldHindi(x.Font) + "|" + (x.Text.IndexOf('\n') >= 0) + "|" + (x.Text.Trim() == "") + "|" + (x.List || Letter.Is(roles[i]) ? i : 0) + "|" + After(roles[i], ps, roles, i + 1);
        }

        void Group(List<Para> ps, string[] roles, int i, int j, bool pasted)
        {
            Para x = ps[i];
            string role = roles[i];
            Look k = s.Of(role);
            W r = doc.Obj("Range", x.Start, ps[j - 1].End), f = r.Obj("Font"), p = r.Obj("ParagraphFormat");
            bool head = Plan.Head(role), part = Letter.Is(role), lines = x.Text.IndexOf('\n') >= 0;
            if (t != null || !Fonts.OldHindi(x.Font)) Font(x.Start, ps[j - 1].End, k, role);
            if (k.Bold != Look.Any) f.Want("Bold", k.Bold);
            if (k.Italic != Look.Any) f.Want("Italic", k.Italic);
            if (k.Under != Look.Any) f.Want("Underline", k.Under);
            if (head) p.Want("KeepWithNext", -1);
            int color = f.Int("Color");
            if (head || part || pasted || old && color != Look.Any || k.Color != Look.Any && (color == 0 || color == Look.Auto)) Paint(f, k.Color == Look.Any ? Look.Auto : k.Color);      // coloured words in the text stay
            if (pasted)                                                         // a web page in dark mode brings white text on black
                try { Bare(r, f); } catch (WordError) { }
            Space(p, k, AfterTable(ps, roles, i) ? s.Between("table", role) : 0, After(role, ps, roles, j));
            if (role == "toc") { if (x.Align == 3) p.Want("Alignment", 0); return; }
            if (role != "list") { p.Want("LeftIndent", k.Left); p.Want("RightIndent", k.Right); p.Want("FirstLineIndent", k.First); }
            else Apart(x.P.Obj("Style"));
            if (part) p.Want("Alignment", k.Align);
            else if (t != null || role == "title") { if (x.Align == 0 || x.Align == 3) p.Want("Alignment", lines && k.Align == 3 ? 0 : k.Align); }         // justify stretches lines that end in Shift+Enter
            else if (!head && k.Align == 3 && x.Align == (lines ? 3 : 0) && x.Text.Trim() != "") p.Want("Alignment", lines ? 0 : 3);
            if (!part) return;
            int label = Letter.Label(x.Text);
            if (label > 0 && (k.LabelBold != k.Bold || k.LabelUnder != k.Under))
            {
                W word = doc.Obj("Range", x.Start, x.Start + label).Obj("Font");
                if (k.LabelBold != Look.Any) word.Want("Bold", k.LabelBold);
                if (k.LabelUnder != Look.Any) word.Want("Underline", k.LabelUnder);
            }
            if (k.Tabs == "" || x.Text.Trim().IndexOf('\t') < 0) return;
            W stops = p.Obj("TabStops");                                        // "Ref. No. 12" and the date in one line
            stops.Do("ClearAll");
            foreach (string stop in k.Tabs.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries)) { string[] v = stop.Split(':'); stops.Do("Add", double.Parse(v[0], CultureInfo.InvariantCulture), int.Parse(v[1]), int.Parse(v[2])); }
        }

        // What is written here in each font. A dot or a number alone does not tell whether its font is an old Hindi one.
        readonly Dictionary<string, int[]> written = new Dictionary<string, int[]>();

        int[] Written(string font)
        {
            int[] n;
            if (!written.TryGetValue(font, out n)) written[font] = n = new int[2];
            return n;
        }

        /// <summary>Gives text the size of this look, and its font where the letters allow it.</summary>
        void Font(int a, int b, Look k, string role)
        {
            List<KeyValuePair<string, W>> pieces = new List<KeyValuePair<string, W>>();
            Pieces(a, b, k.Font, pieces);
            bool hindi = Fonts.OldHindi(k.Font);
            Look usual = hindi ? Plain(k, role) : k;
            foreach (KeyValuePair<string, W> x in pieces)
            {
                W f = x.Value.Obj("Font");
                if (Fonts.OldHindi(x.Key))
                {
                    if (!hindi) continue;
                    if (Fonts.Family(x.Key) == Fonts.Family(k.Font)) f.Want("Name", k.Font);
                    f.Want("Size", k.Size);
                    continue;
                }
                if (x.Key != usual.Font && Fonts.Replaceable(x.Key, Written(x.Key))) f.Set("Name", usual.Font);
                if (usual.Hindi != "") f.Try("NameBi", usual.Hindi);
                f.Want("Size", usual.Size); f.Try("SizeBi", usual.SizeBi);
            }
        }

        /// <summary>A range of several fonts is halved until each piece has one.</summary>
        void Pieces(int a, int b, string font, List<KeyValuePair<string, W>> all)
        {
            W r = doc.Obj("Range", a, b);
            string name = r.Obj("Font").Str("Name");
            if (name == "" && b - a > 1) { int m = (a + b) / 2; Pieces(a, m, font, all); Pieces(m, b, font, all); return; }
            if (name != font) Fonts.Count(r.Str("Text"), Written(name));
            all.Add(new KeyValuePair<string, W>(name, r));
        }

        void Table(W table, bool pasted)
        {
            W r = table.Obj("Range"), p = r.Obj("ParagraphFormat");
            Look k = s.Of("table").Copy();
            if (Columns(table) > 6) { k.Size *= 0.8; k.SizeBi *= 0.8; }
            k.Size = Math.Round(k.Size * 2) / 2; k.SizeBi = Math.Round(k.SizeBi * 2) / 2;
            Space(p, k, 0, 0);
            if (p.Int("Alignment") == 3) p.Set("Alignment", 0);
            Lead(table);
            Font(r.Int("Start"), r.Int("End"), k, "table");
            if (pasted)
                try
                {
                    W f = r.Obj("Font"), cells = table.Obj("Shading");
                    Paint(f, Look.Auto);
                    Bare(p, f);
                    if (Dark(cells.Int("BackgroundPatternColor"))) cells.Set("BackgroundPatternColor", Look.Auto);      // a light header row stays
                }
                catch (WordError) { }
            if (table.Int("PreferredWidthType") != 2 || table.Int("PreferredWidth") != 100) table.Do("AutoFitBehavior", 2);        // as wide as the text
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

        static bool Dark(int c) { return c >= 0 && c != Look.Any && (c & 255) * 3 + (c >> 8 & 255) * 6 + (c >> 16 & 255) < 1280; }

        /// <summary>For a table the user has just drawn, or pasted something into, or that got its data.</summary>
        public void TableAt(W table, bool pasted)
        {
            W p = table.Obj("Range").Obj("ParagraphFormat");
            if (pasted || p.Num("SpaceAfter") == s.Gap || p.Int("Alignment") == 3) Together(pasted, delegate { Table(table, pasted); });
        }

        void Pictures(W range)
        {
            foreach (W pic in range.Obj("InlineShapes").Each())
            {
                try
                {
                    W page = pic.Obj("Range").Obj("Sections").Obj("Item", 1).Obj("PageSetup");
                    double room = page.Num("PageWidth") - (s.Left + s.Right) * Design.Cm, wide = pic.Num("Width"), high = pic.Num("Height");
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
            string dir = Path.Combine(Design.Home, "backup");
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
