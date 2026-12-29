// The AI changes a Word document itself: it gets the paragraphs with numbers, and gives back only those that are to be different, new, or gone.
using System;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    sealed class Edits
    {
        sealed class Piece
        {
            public int At;
            public string Text;
            public bool Cell, Last;
            public int End { get { return At + Text.Length + 1; } }

            /// <summary>The same paragraph where it stands now that the document is longer or shorter by this much: the user has written above it, or below.</summary>
            public Piece Now(W doc, int by)
            {
                if (by == 0 || At + by < 0 || doc.Obj("Range", At + by, At + by + Text.Length).Str("Text") != Text) return this;
                Piece p = (Piece)MemberwiseClone();
                p.At += by;
                return p;
            }
        }

        /// <summary>What the AI wants for one paragraph: other words, that it goes, or something new below it, in Markdown.</summary>
        sealed class Wish { public string Now; public bool Gone; public readonly List<string> More = new List<string>(); }

        static readonly Regex line = new Regex(@"^[ \t>`•-]*(?:\*[ \t]+)?(\*\*)?\\?\[(\d{1,4})[ \t]*([+x×-]?)\\?\](?(1):?\*\*)[ \t:]*(.*?)[ \t]*$", RegexOptions.IgnoreCase), end = new Regex(@"^[ \t>*`]*\\?\[\s*/?end\s*\\?\][ \t*`]*$", RegexOptions.IgnoreCase);
        static readonly Regex number = new Regex(@"^\s*(?:[-*+•]|\d{1,4}[.)])\s+"), special = new Regex(@"[\x00-\x08\x0B\x0C\x0E-\x1F]");

        /// <summary>What some AIs say to the user at the end, though they are told not to.</summary>
        static readonly Regex remark = new Regex(@"^\W*(?:I(?:['’]ve|['’]m| have)|(?:these|this|the above|the changes)|let me|note:|if you|would you|do you|hope|feel free|main ?ne|agar aap|kya aap|yeh? badla|मैंने|अगर आप|यदि आप|क्या आप)(?![\p{L}\p{M}])", RegexOptions.IgnoreCase);

        const string who = "You change a Word document for me.";

        readonly List<Piece> pieces = new List<Piece>();
        readonly int size;                                                      // of the document when they were read

        /// <summary>What was done, a line for each change.</summary>
        public readonly List<string> Done = new List<string>();

        /// <summary>How many could not be made: that paragraph is another one by now, or Word does not let it be changed. Then where the changes begin, and how far they end from the end of the document.</summary>
        public int Left, Low, Tail;

        /// <summary>Reads the paragraphs that touch this part of the document. Pictures, links and the like stay as they are, so those with one in them have no number.</summary>
        /// <param name="to">Less than from for the whole document.</param>
        public Edits(W doc, int from, int to)
        {
            W all = doc.Obj("Content");
            size = all.Int("End");
            int a = 0, z = size;
            if (to >= from)
            {
                W part = doc.Obj("Range", from, to).Obj("Paragraphs");
                a = part.Obj("First").Obj("Range").Int("Start"); z = part.Obj("Last").Obj("Range").Int("End");
                all = doc.Obj("Range", a, z);
            }
            List<Piece> found = Split(all.Str("Text"), a, z);
            if (found == null)                                                  // with a table of contents or other fields: there is more in the document than its text shows
            {
                found = new List<Piece>();
                for (W p = all.Obj("Paragraphs").Obj("First"); p != null; p = p.Obj("Next"))
                {
                    W r = p.Obj("Range");
                    int at = r.Int("Start"), stop = r.Int("End");
                    if (at >= z) break;
                    string text = r.Str("Text");
                    Piece x = new Piece();
                    x.At = at; x.Cell = text.EndsWith("\a"); x.Text = text.TrimEnd('\r', '\a');
                    if (stop == x.End) found.Add(x);
                }
            }
            foreach (Piece x in found) { x.Last = x.End >= size; if (x.Text.Trim() != "" && !special.IsMatch(x.Text)) pieces.Add(x); }
        }

        /// <summary>The paragraphs of a text that stands from here to there. Null when it is not as long as that.</summary>
        static List<Piece> Split(string text, int from, int to)
        {
            List<Piece> all = new List<Piece>();
            int at = from;
            for (int i = 0; i < text.Length; )
            {
                int stop = text.IndexOf('\r', i);
                if (stop < 0) stop = text.Length;
                Piece x = new Piece();
                x.At = at; x.Text = text.Substring(i, stop - i); x.Cell = stop + 1 < text.Length && text[stop + 1] == '\a';
                at = x.End; i = stop + (x.Cell ? 2 : 1);
                all.Add(x);
            }
            return at == to ? all : null;
        }

        public int Count { get { return pieces.Count; } }

        /// <summary>What the AI is told.</summary>
        /// <param name="wish">What the user wants, in their own words.</param>
        public string Ask(string wish)
        {
            StringBuilder b = new StringBuilder(who + " Its paragraphs stand below, each with a number. Reply only with what changes, in this form:\n[2] the whole new text of paragraph 2, in one line\n[5x] when paragraph 5 is to go\n" +
                "[5+] what is new below paragraph 5, or [0+] at the very top: Markdown with # for headings, lists and tables where they fit, in as many lines as it needs, and after it a line with only [end]\n" +
                "Leave out every paragraph that stays as it is. Keep the language and script, and all names, numbers and dates, unless I ask for something else. Use **bold** only when I ask for it. No explanations. If nothing is to change, reply only: OK\n\nWhat I want: ").Append(wish).Append('\n');
            for (int i = 0; i < pieces.Count; i++) b.Append("\n[").Append(i + 1).Append("] ").Append(Question.Flat(pieces[i].Text));
            return b.ToString();
        }

        /// <summary>Whether this is what the AI was asked for, and not what it was told.</summary>
        public static bool Is(string answer)
        {
            return !answer.Contains(who) && (Array.Exists(answer.Replace("\r", "").Split('\n'), line.IsMatch) || Regex.IsMatch(answer, @"^\W*OK\W*$", RegexOptions.IgnoreCase));
        }

        /// <summary>What the answer says about each paragraph, by its number; 0 is the top of the document.</summary>
        Wish[] Read(string answer)
        {
            Wish[] all = new Wish[pieces.Count + 1];
            Wish now = null;
            StringBuilder more = null;                                          // the lines that belong to something new
            string[] lines = (answer.Replace("\r", "") + "\n[end]").Split('\n');
            bool fenced = answer.TrimStart().StartsWith("```");
            for (int i = 0; i < lines.Length; i++)
            {
                Match m = line.Match(lines[i]);
                bool stop = end.IsMatch(lines[i]) || fenced && lines[i].Trim() == "```";
                if (more != null && (m.Success || stop))
                {
                    string text = more.ToString().Trim('\n');
                    int last = i == lines.Length - 1 ? text.LastIndexOf("\n\n") : -1;       // the AI has not said where it ends
                    if (last > 0 && remark.IsMatch(text.Substring(last))) text = text.Substring(0, last);
                    if (text.Trim() != "") now.More.Add(text);
                    more = null;
                }
                if (stop) now = null;
                else if (m.Success)
                {
                    int n = Answer.Number(m.Groups[2].Value);
                    string how = m.Groups[3].Value, text = m.Groups[4].Value;
                    now = null;
                    if (n > pieces.Count || n == 0 && how != "+") { Left++; continue; }
                    now = all[n] = all[n] ?? new Wish();
                    if (how == "+") more = new StringBuilder(text);
                    else if (how != "") { now.Gone = true; now = null; }
                    else if (text != "") now.Now = text;
                }
                else if (more != null) more.Append('\n').Append(lines[i]);
                else if (now != null) { if (lines[i].Trim() == "") now = null; else now.More.Add(lines[i].Trim()); }       // a paragraph that has become two
            }
            return all;
        }

        /// <summary>Makes the changes, from the last to the first, so that each place still is where it was.</summary>
        /// <param name="s">Null to tell only what they are.</param>
        /// <param name="look">For what comes as a list or table.</param>
        /// <param name="set">All that is changed gets set afterwards.</param>
        public void Do(W doc, string answer, Setter s, Standard look, bool set)
        {
            Done.Clear(); Left = 0; Low = 0; Tail = int.MaxValue;
            Wish[] all = Read(answer);
            int by = doc.Obj("Content").Int("End") - size;                      // the user may have gone on writing since then
            for (int n = pieces.Count; n >= 0; n--)
            {
                if (all[n] == null) continue;
                Piece p = n == 0 ? null : pieces[n - 1];
                List<string> says = new List<string>();
                int last = s == null ? 0 : doc.Obj("Content").Int("End"), to = 0;
                try
                {
                    if (p != null) { p = p.Now(doc, by); to = p.End; }
                    One(doc, p, all[n], says, s, look, set, ref to);
                }
                catch (WordError e) { Disk.Log(e); Left++; }                    // a part of the page that Word does not let anyone change
                if (says.Count == 0) continue;
                Done.InsertRange(0, says);
                Low = p == null ? 0 : p.At; Tail = Math.Min(Tail, last - to);
            }
        }

        /// <summary>What is to become of one paragraph.</summary>
        /// <param name="p">Null for the top of the document.</param>
        /// <param name="to">Where that change ends, counted before it.</param>
        void One(W doc, Piece p, Wish w, List<string> says, Setter s, Standard look, bool set, ref int to)
        {
            W r = p == null ? null : doc.Obj("Range", p.At, p.At + p.Text.Length);
            if (r != null && r.Str("Text") != p.Text) { Left++; return; }
            List<Block> more = Answer.Markdown(string.Join("\n\n", w.More.ToArray()));
            if (w.More.Count > 0 && (more.Count == 0 || p == null && Table(doc, 0))) { Left++; more.Clear(); }        // there is no place above a table at the very top
            if (more.Count > 0)
            {
                if (p != null && p.Cell && s != null) to = doc.Obj("Range", p.At, p.At).Obj("Tables").Obj("Item", 1).Obj("Range").Int("End");       // what is new below a cell goes below its table
                if (s != null) Below(doc, to, p != null && !p.Cell, more, s, look, set);
                says.Add("Joda: " + Talk.Cut(more[0].Rows == null ? more[0].Text : "table: " + string.Join(", ", more[0].Rows[0].ConvertAll<string>(Grid.Plain).ToArray()), 70) + (more.Count > 1 ? " (+" + (more.Count - 1) + ")" : ""));
            }
            if (w.Gone)
            {
                says.Insert(0, "Hataya: " + Talk.Cut(p.Text, 70));
                if (s == null) return;
                if (p.Cell || p.Last && more.Count == 0 || p.At > 0 && Table(doc, p.At - 1) && Table(doc, p.End)) r.Set("Text", "");       // between two tables an empty line has to stay, else they become one
                else doc.Obj("Range", p.At, p.End).Do("Delete");
                return;
            }
            if (w.Now == null) return;
            Block now = Words(w.Now, p.Text, r);
            bool stress = now.Runs.Exists(Strong), head = Head(now) && !p.Cell && r.Obj("ParagraphFormat").Int("OutlineLevel") == 10;
            if (!stress && !head && Question.Flat(now.Text) == Question.Flat(p.Text)) return;
            says.Insert(0, "Badla: " + Talk.Cut(now.Text, 70));
            if (s == null) return;
            Reword(doc, r, now.Text);
            if (head) Style(doc, p.At, now);
            if (stress) Stress(doc, p.At, now.Runs);
        }

        static bool Table(W doc, int at) { return doc.Obj("Range", at, at).Yes("Information", 12); }
        static bool Head(Block b) { return b.Kind == "title" || b.Kind[0] == 'h'; }
        static bool Strong(Run r) { return r.Bold || r.Italic; }

        /// <summary>The style goes to the paragraph, not to its text: Word would give that only the letters of it.</summary>
        static void Style(W doc, int at, Block b) { doc.Obj("Range", at, at).Obj("Paragraphs").Obj("First").Set("Style", b.Kind == "h2" ? -3 : b.Kind == "h3" ? -4 : -2); }

        /// <summary>Makes the words bold or slanted that are to be so. The places are found by the letters before them, as there may be other blanks in the page.</summary>
        static void Stress(W doc, int at, List<Run> runs)
        {
            string there = doc.Obj("Range", at, at).Obj("Paragraphs").Obj("First").Obj("Range").Str("Text").TrimEnd('\r', '\a');
            if (Bare(there) != Bare(string.Join("", runs.ConvertAll<string>(delegate(Run r) { return r.Text; }).ToArray()))) return;       // with Track Changes the old words are still there
            int i = 0;
            foreach (Run r in runs)
            {
                int from = -1, to = 0;
                foreach (char c in r.Text)
                {
                    if (char.IsWhiteSpace(c)) continue;
                    while (i < there.Length && char.IsWhiteSpace(there[i])) i++;
                    if (from < 0) from = i;
                    to = ++i;
                }
                if (from < 0 || !Strong(r)) continue;
                W font = doc.Obj("Range", at + from, at + to).Obj("Font");
                if (r.Bold) font.Set("Bold", -1);
                if (r.Italic) font.Set("Italic", -1);
            }
        }

        static string Bare(string s) { return Regex.Replace(s, @"\s+", ""); }

        /// <summary>Puts something new between two paragraphs.</summary>
        /// <param name="to">Where the lower one begins.</param>
        /// <param name="under">It goes on from the upper one, as when Enter is pressed at its end. Else it comes before the lower one: at the top of the document, or below a table.</param>
        static void Below(W doc, int to, bool under, List<Block> all, Setter s, Standard look, bool set)
        {
            if (all.TrueForAll(delegate(Block b) { return b.Kind == "p" || Head(b); }))        // it looks like the text around it
            {
                string text = string.Join("\r", all.ConvertAll<string>(delegate(Block b) { return b.Text.Replace('\n', ' '); }).ToArray());
                if (under) doc.Obj("Range", to - 1, to - 1).Do("InsertAfter", "\r" + text); else doc.Obj("Range", to, to).Do("InsertBefore", text + "\r");
                foreach (Block b in all)
                {
                    W r = doc.Obj("Range", to, to + b.Text.Length), p = r.Obj("Paragraphs").Obj("First");
                    r.Obj("Font").Do("Reset");
                    if (Head(b)) Style(doc, to, b);
                    else
                    {
                        W next = p.Obj("Style").Obj("NextParagraphStyle");      // as when Enter is pressed below a heading
                        if (next.Str("NameLocal") != p.Obj("Style").Str("NameLocal")) { p.Set("Style", next.Str("NameLocal")); r.Obj("ParagraphFormat").Do("Reset"); }
                    }
                    if (b.Runs.Exists(Strong)) Stress(doc, to, b.Runs);
                    to += b.Text.Length + 1;
                }
                return;
            }
            string file = Disk.Temp(".docx");
            try
            {
                Answer.Docx(all, file, look, false, !under && to > 0);
                if (under) doc.Obj("Range", to - 1, to - 1).Do("InsertAfter", "\r"); else doc.Obj("Range", to, to).Do("InsertBefore", "\r");
                int size = doc.Obj("Content").Int("End");
                doc.Obj("Range", to, to).Do("InsertFile", file);
                s.Begin(0);                                                     // Word has opened that file, which may have ended the step
                if (!set) s.Tidy(to, to + 1 + doc.Obj("Content").Int("End") - size, -1);
            }
            finally { Disk.Delete(file); }
        }

        /// <summary>The new text, without the signs that some AIs put around it.</summary>
        static Block Words(string text, string old, W r)
        {
            List<Block> b = text == Question.Flat(old) ? new List<Block>() : Answer.Markdown(text);
            Run first = new Run();
            if (b.Count == 1 && b[0].Rows == null)
            {
                if (b[0].Kind != "li" || !number.IsMatch(old) && r.Obj("ListFormat").Int("ListType") != 0) return b[0];       // Word counts that one itself
                first.Text = b[0].Number > 0 ? number.Match(text).Value : "• ";
                b[0].Runs.Insert(0, first); b[0].Kind = "p";
                return b[0];
            }
            Block all = new Block("p");
            first.Text = text; all.Runs.Add(first);
            return all;
        }

        // ---------- other words in the place of those that are there ----------
        /// <summary>One place where two texts differ: where it is in the old one, how long, and what comes there.</summary>
        public struct Part { public int At, Length; public string Text; }

        static readonly Regex token = new Regex(@"\s+|[\p{L}\p{M}\p{N}\u200C\u200D]+|[\uD800-\uDBFF][\uDC00-\uDFFF]|.", RegexOptions.Singleline);

        /// <summary>Gives a text other words. Only those that differ are changed, so all others keep their look; but not when hardly any stays.</summary>
        public static void Reword(W doc, W r, string words)
        {
            string old = r.Str("Text");
            if (old == words) return;
            List<Part> parts = Parts(old, words);
            if (parts == null) { Reword(r, words); return; }
            int at = r.Int("Start");
            foreach (Part p in parts) Reword(doc.Obj("Range", at + p.At, at + p.At + p.Length), p.Text);
        }

        /// <summary>All of it. Where only some of the old words were bold, the new ones are not: Word would take that from the first letter for all of them.</summary>
        static void Reword(W r, string words)
        {
            W font = r.Obj("Font");
            List<string> mixed = new List<string>(new string[] { "Bold", "Italic", "Underline" }).FindAll(delegate(string x) { return font.Int(x) == Look.Any; });
            r.Set("Text", words);
            foreach (string x in mixed) r.Obj("Font").Set(x, 0);
        }

        static string[] Tokens(string s) { MatchCollection m = token.Matches(s); string[] all = new string[m.Count]; for (int i = 0; i < all.Length; i++) all[i] = m[i].Value; return all; }

        static bool Same(string a, string b) { return a == b || a.Trim() == "" && b.Trim() == ""; }        // a tab stays a tab, though the AI has seen a blank

        /// <summary>Where the texts differ, from the last place to the first. No part is empty, before or after: Word takes away more than a word when it is only deleted, and a new one at the edge of bold text may become bold. Null when most of it is another one.</summary>
        public static List<Part> Parts(string old, string now)
        {
            string[] a = Tokens(old), b = Tokens(now);
            int top = 0, end = 0;                                               // what is the same at the beginning, and at the end
            while (top < a.Length && top < b.Length && Same(a[top], b[top])) top++;
            while (end < a.Length - top && end < b.Length - top && Same(a[a.Length - 1 - end], b[b.Length - 1 - end])) end++;
            int n = a.Length - top - end, m = b.Length - top - end;
            if ((long)n * m > 4000000) return null;
            int[,] most = new int[n + 1, m + 1];                                // how much of the rest is the same
            for (int i = n - 1; i >= 0; i--) for (int k = m - 1; k >= 0; k--) most[i, k] = Same(a[top + i], b[top + k]) ? most[i + 1, k + 1] + 1 : Math.Max(most[i + 1, k], most[i, k + 1]);
            int[] starts = new int[a.Length + 1];                               // where each word of the old one begins
            for (int i = 0; i < a.Length; i++) starts[i + 1] = starts[i] + a[i].Length;
            List<Part> all = new List<Part>();
            int changed = 0;
            for (int i = 0, k = 0; i < n || k < m; )
            {
                if (i < n && k < m && Same(a[top + i], b[top + k])) { i++; k++; continue; }
                int from = top + i, first = top + k;
                while (i < n || k < m)
                {
                    if (i < n && k < m && Same(a[top + i], b[top + k]))
                    {
                        if (a[top + i].Trim() != "" || a[top + i] != b[top + k] || i + 1 >= n || k + 1 >= m || Same(a[top + i + 1], b[top + k + 1])) break;       // else it is a blank between two words that both change
                        i++; k++;
                    }
                    else if (k >= m || i < n && most[i + 1, k] >= most[i, k + 1]) i++;
                    else k++;
                }
                int to = top + i;
                Part p = new Part();
                p.Text = string.Join("", b, first, top + k - first);
                if (from == to || p.Text == "")                                 // with the word beside it
                {
                    if (from > 0) p.Text = a[--from] + p.Text;
                    else if (to < a.Length) p.Text += a[to++];
                    else return null;
                }
                p.At = starts[from]; p.Length = starts[to] - p.At;
                if (all.Count > 0 && all[0].At + all[0].Length > p.At) return null;        // both want the same word beside them
                all.Insert(0, p); changed += p.Length;
            }
            return all.Count > 60 || old.Length > 40 && changed * 10 > old.Length * 6 ? null : all;
        }
    }
}
