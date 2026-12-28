// The automatic check of the open document. The engine hands over the text when the user has stopped writing; grammar and spelling
// are looked through on a thread of their own, so that nothing has to wait, and the list of mistakes goes to the window.
// Nothing changes in the document, and nothing leaves the computer, before the user says so. When the user asks for it, the
// paragraphs go to the AI as well, the way a question does, and what it would write differently comes into the same list.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace PageSetter
{
    /// <summary>One mistake in the document.</summary>
    sealed class Mistake
    {
        public readonly Slip Slip;
        public readonly int Start;                                              // where its paragraph starts in the text of the document
        public readonly string Paragraph;

        public int At { get { return Start + Slip.At; } }
        public int End { get { return Start + Slip.End; } }

        public Mistake(Slip slip, int start, string paragraph) { Slip = slip; Start = start; Paragraph = paragraph; }
    }

    sealed class Checker
    {
        sealed class Result { public string Text; public Mistake[] Found; }

        static readonly Mistake[] none = new Mistake[0];
        static readonly string file = Path.Combine(Disk.Home, "chhode.txt");        // what the user does not want to see again, one in a line
        static readonly Regex contents = new Regex(@"\t\d+$|\S{800}"),          // a line of the table of contents, whose heading is checked, or something without spaces, such as code
            old = new Regex(@"(?<![A-Za-z])(?:gS|gSa|esa|vkSj|dks|dk|ds|dh|ugha|fd|Fkk|Fkh|jgk|jgs|Hkh)(?![A-Za-z])");        // Hindi in Kruti Dev, which is stored as English letters

        public volatile Mistake[] Found = none;                                 // for the window; never changed, only replaced
        volatile string why = "";                                               // why there is no list

        readonly ThreadStart done;
        readonly AutoResetEvent work = new AutoResetEvent(false);
        volatile string text;                                                   // of the document, as it was given last
        Result ready, stale;                                                    // stale: the document had another text already when this was to be taken

        /// <param name="done">Called on the checking thread when a list is ready to be taken.</param>
        public Checker(ThreadStart done)
        {
            this.done = done;
            foreach (string s in Disk.Read(file)) skipped[Key(s)] = true;
            Thread t = new Thread(Run); t.IsBackground = true; t.Priority = ThreadPriority.BelowNormal; t.Start();
        }

        /// <summary>Whether there is a list to take.</summary>
        public bool Ready { get { Result now = ready; return now != null && now != stale; } }

        /// <summary>One line for the window.</summary>
        public string State { get { int n = Found.Length; return why != "" ? why : n == 0 ? "Koi galti nahi mili." : n + (n == 1 ? " galti mili." : " galtiyan mili."); } }

        // ---------- the checking thread ----------
        void Run()
        {
            Dictionary<string, List<Slip>> known = new Dictionary<string, List<Slip>>();         // paragraphs that were checked before: only the changed ones are looked at again
            for (; ; )
            {
                work.WaitOne();
                Result now = new Result();
                now.Text = text;
                if (now.Text == null) continue;
                List<Mistake> found = new List<Mistake>();
                string[] all = now.Text.Split('\r');
                int start = 0;
                if (known.Count > 3 * all.Length + 3000) known.Clear();
                foreach (string p in all)
                {
                    List<Slip> slips;
                    if (!known.TryGetValue(p, out slips)) known[p] = slips = Check(p);
                    foreach (Slip s in slips) found.Add(new Mistake(s, start, p));
                    start += p.Length + 1;
                    if (text != now.Text) break;                                // there is a newer one already
                }
                if (text != now.Text) continue;
                now.Found = found.ToArray();
                Interlocked.Exchange(ref ready, now);
                done();
            }
        }

        static List<Slip> Check(string paragraph)
        {
            try { if (!contents.IsMatch(paragraph)) return Grammar.Check(paragraph); }
            catch (Exception e) { Disk.Log(e); }                   // one strange paragraph must not end the check
            return new List<Slip>();
        }

        // ---------- the Word thread, from here on ----------
        string document;
        Mistake[] all = none;                                                   // what the check has found
        int typing = -1;                                                        // where the user is writing: that word is not finished
        readonly Dictionary<string, bool> skipped = new Dictionary<string, bool>(), foreign = new Dictionary<string, bool>();
        readonly Dictionary<string, List<Slip>> advice = new Dictionary<string, List<Slip>>();       // the paragraphs that the AI has read, and what it would change there

        static string Key(string s) { return s.Trim().ToLowerInvariant(); }

        /// <summary>The text of a part of the document. The mark at the end of a table cell is one character, as it is in the document.</summary>
        public static string Text(W range) { return range.Str("Text").Replace("\a", ""); }

        /// <summary>A text to check. False when it is the one that was given last.</summary>
        public bool Give(string document, string text)
        {
            stale = null;
            if (document == this.document && text == this.text)
            {
                if (typing >= 0) { typing = -1; Sift(); }
                return false;
            }
            typing = -1;
            if (document != this.document) { Found = all = none; foreign.Clear(); why = "Jaanch chal rahi hai..."; }
            else
            {
                string old = this.text;
                int least = Math.Min(text.Length, old.Length), same = 0, after = 0;
                while (same < least && text[same] == old[same]) same++;
                while (after < least - same && text[text.Length - 1 - after] == old[old.Length - 1 - after]) after++;
                typing = text.Length - after;
            }
            this.document = document; this.text = text;
            work.Set();
            return true;
        }

        /// <summary>These mistakes in the text as it is at this moment. Those whose paragraph has changed meanwhile are left out.</summary>
        public List<Mistake> Now(string document, string text, IList<Mistake> mistakes)
        {
            Give(document, text);
            Dictionary<string, List<int>> starts = new Dictionary<string, List<int>>();
            foreach (Mistake m in mistakes) starts[m.Paragraph] = new List<int>();
            int at = 0, moved = 0;
            foreach (string p in text.Split('\r')) { if (starts.ContainsKey(p)) starts[p].Add(at); at += p.Length + 1; }
            List<Mistake> now = new List<Mistake>();
            foreach (Mistake m in mistakes)
            {
                int best = -1;                                                  // the same text can be there more than once
                foreach (int s in starts[m.Paragraph]) if (best < 0 || Math.Abs(s - m.Start - moved) < Math.Abs(best - m.Start - moved)) best = s;
                if (best < 0) continue;
                moved = best - m.Start;
                now.Add(new Mistake(m.Slip, best, m.Paragraph));
            }
            return now;
        }

        /// <summary>There is nothing to check, or this document cannot be checked. False when that is known already.</summary>
        public bool Rest(string why)
        {
            if (this.why == why && text == null) return false;
            document = text = null; Found = all = none; this.why = why;
            return true;
        }

        /// <summary>Takes the list from the checking thread. False when there is no new one, or the text has changed meanwhile. When Word is busy, it stays there for the next time.</summary>
        public bool Take(W doc)
        {
            Result now = ready;
            if (now == null || now == stale || now.Text != text) return false;
            string font = doc.Obj("Content").Obj("Font").Str("Name");           // "" when there are several
            string rest = Fonts.OldHindi(font) ? "Kruti Dev jaise purane font me jaanch nahi hoti." : "";
            Mistake[] list = font == "" ? Readable(doc, now.Found) : Fonts.Foreign(font) ? none : now.Found;
            if (list == null) { stale = now; return false; }
            all = list;
            Interlocked.CompareExchange(ref ready, null, now);                  // unless there is a newer one already
            why = rest;
            Sift();
            return true;
        }

        /// <summary>Without what is written in Kruti Dev, a symbol font or a font for computer code: there the letters are not words. Null when the places are not those of this text any more.</summary>
        Mistake[] Readable(W doc, Mistake[] found)
        {
            if (foreign.Count > 5000) foreign.Clear();
            List<Mistake> ask = new List<Mistake>();                            // one in each new paragraph
            Dictionary<string, bool> once = new Dictionary<string, bool>();
            foreach (Mistake m in found) if (m.Slip.Old[0] < 128 && !foreign.ContainsKey(m.Paragraph) && !once.ContainsKey(m.Paragraph)) { ask.Add(m); once[m.Paragraph] = true; }
            if (ask.Count > 0 && Text(doc.Obj("Content")) != text) return null;
            W[] places = Places(doc, ask);
            for (int i = 0; i < places.Length; i++) foreign[ask[i].Paragraph] = places[i] != null && Fonts.Foreign(places[i].Obj("Font").Str("Name"));
            return Array.FindAll(found, delegate(Mistake m) { return m.Slip.Old[0] > 127 || !foreign[m.Paragraph]; });
        }

        /// <summary>
        /// Makes the list for the window: what the check has found and what the AI has said, without the word that is just being
        /// written, what the user has skipped, and the words that the user has added to Word's own dictionary.
        /// </summary>
        void Sift()
        {
            List<Mistake> list = new List<Mistake>(all);
            int start = 0;
            if (advice.Count > 0) foreach (string p in text.Split('\r'))
            {
                List<Slip> slips;
                if (advice.TryGetValue(p, out slips) && slips.Count > 0)
                {
                    list.RemoveAll(delegate(Mistake m) { return m.Start == start && slips.Exists(delegate(Slip s) { return s.At < m.Slip.End && m.Slip.At < s.End; }); });       // the AI knows the whole sentence
                    foreach (Slip s in slips) list.Add(new Mistake(s, start, p));
                }
                start += p.Length + 1;
            }
            Dictionary<string, bool> own = new Dictionary<string, bool>();
            try { if (list.Count > 0) foreach (string f in Added()) foreach (string w in File.ReadAllLines(f)) own[Key(w)] = true; }
            catch (SystemException) { }                                         // Word is writing it: next time
            list.RemoveAll(delegate(Mistake m) { string k = Key(m.Slip.Wrong); return m.End == typing || skipped.ContainsKey(k) || own.ContainsKey(k); });
            list.Sort(delegate(Mistake a, Mistake b) { return a.At - b.At; });
            Found = list.ToArray();
        }

        /// <summary>Where Word keeps the words that the user has added to its dictionary. When Word is signed in to a Microsoft account, there is one more place.</summary>
        static List<string> Added()
        {
            string microsoft = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Microsoft"), office = Path.Combine(microsoft, "Office");
            List<string> folders = new List<string>(), files = new List<string>();
            folders.Add(Path.Combine(microsoft, "UProof"));
            if (Directory.Exists(office)) foreach (string version in Directory.GetDirectories(office)) foreach (string account in Directory.GetDirectories(version)) folders.Add(Path.Combine(account, "Proofing"));
            foreach (string f in folders) if (Directory.Exists(f)) files.AddRange(Directory.GetFiles(f, "*.dic"));
            return files;
        }

        /// <summary>Something was skipped, so it can be brought back.</summary>
        public bool Skipped { get { return skipped.Count > 0; } }

        /// <summary>This is right, here and everywhere.</summary>
        public void Skip(Mistake right)
        {
            skipped[Key(right.Slip.Wrong)] = true;
            Disk.Write(file, string.Join("\r\n", new List<string>(skipped.Keys).ToArray()));
            if (text != null) Sift();
        }

        public void Unskip() { skipped.Clear(); Disk.Delete(file); if (text != null) Sift(); }

        /// <summary>
        /// Where mistakes are in the document, in their order; null for one that is not found. Links and other fields hide a part
        /// of the document, so a place in the text is not always the same place there.
        /// </summary>
        public W[] Places(W doc, IList<Mistake> mistakes)
        {
            W[] places = new W[mistakes.Count];
            int from = 0, seen = 0, end = doc.Obj("Content").Int("End");        // this place in the document is that one in its text
            for (int i = 0; i < places.Length; i++)
            {
                string old = mistakes[i].Slip.Old;
                int at = mistakes[i].At, to = from + at - seen + old.Length;
                string part = Text(doc.Obj("Range", from, Math.Min(to, end)));
                W r;
                if (part.Length == to - from && part.EndsWith(old, StringComparison.Ordinal)) r = doc.Obj("Range", to - old.Length, to);
                else if (old.Length > 200) continue;                            // too long for Word's search
                else
                {
                    int n = 0;                                                  // something is hidden in between: Word itself looks for the words
                    for (int k = text.IndexOf(old, seen, StringComparison.Ordinal); k >= 0 && k <= at; k = text.IndexOf(old, k + old.Length, StringComparison.Ordinal)) n++;
                    r = doc.Obj("Range", from, end);
                    while (n > 0 && r.Obj("Find").Yes("Execute", old.Replace("^", "^^"), true, false, false, false, false, true, 0, false)) if (r.Str("Text") == old) n--;
                    if (n > 0) continue;
                }
                places[i] = r; from = r.Int("Start"); seen = at;
            }
            return places;
        }

        // ---------- the AI's opinion ----------
        static readonly Regex line = new Regex(@"^[\s>*•-]*\\?\[(\d{1,3})\\?\][\s:*]*(\S.*?)[\s*]*$", RegexOptions.Multiline), pieces = new Regex(@"[\p{L}\p{M}\p{N}'’\u200C\u200D]+|\s+|.");

        /// <summary>The next paragraphs of a text that the AI has not read yet, about as many as it takes at once.</summary>
        public List<string> Unread(string text)
        {
            List<string> next = new List<string>();
            int size = 0;
            foreach (string p in text.Split('\r'))
                if (size < 8000 && p.Length > 10 && p.Length < 5000 && !advice.ContainsKey(p) && !next.Contains(p) && !contents.IsMatch(p) && old.Matches(p).Count < 2 && Regex.IsMatch(p, @"\p{L}{2}|[\u0900-\u097F]{2}")) { next.Add(p); size += p.Length; }
            return next;
        }

        /// <summary>Is this what the AI was asked for: "[2] the better paragraph", or OK?</summary>
        public static bool IsOpinion(string answer) { return line.IsMatch(answer) || Regex.IsMatch(answer, @"^\W*OK\b", RegexOptions.IgnoreCase); }

        /// <summary>Takes the AI's opinion on these paragraphs. Returns the number of changes it would make.</summary>
        public int Advise(List<string> read, string answer)
        {
            int n = 0;
            if (advice.Count > 5000) advice.Clear();
            foreach (string p in read) advice[p] = new List<Slip>();
            foreach (Match m in line.Matches(answer))
            {
                int i = Answer.Number(m.Groups[1].Value) - 1;
                if (i < 0 || i >= read.Count) continue;
                List<Slip> slips = advice[read[i]] = Compare(read[i], m.Groups[2].Value);
                n += slips.Count;
            }
            if (text != null) Sift();
            return n;
        }

        /// <summary>These were put right. What the AI has said about the rest of their paragraphs still holds for the new text.</summary>
        public void Corrected(List<Mistake> done)
        {
            for (int i = done.Count - 1; i >= 0; )
            {
                Mistake last = done[i];
                string now = last.Paragraph;
                List<Slip> rest;
                bool read = advice.TryGetValue(now, out rest);
                for (; i >= 0 && done[i].Start == last.Start; i--)
                {
                    Slip s = done[i].Slip;
                    now = now.Substring(0, s.At) + s.New + now.Substring(s.End);
                    if (read) rest = rest.FindAll(delegate(Slip o) { return o.End <= s.At || o.At >= s.End; }).ConvertAll<Slip>(delegate(Slip o) { return o.At < s.At ? o : o.Moved(s.New.Length - s.Old.Length); });
                }
                if (read) advice[now] = rest;
            }
        }

        /// <summary>A sign, space or word that says the same. AIs like to write other quotation marks and dashes.</summary>
        static string Plain(string s) { return s.Trim() == "" ? " " : s.Replace('’', '\'').Replace('‘', '\'').Replace('“', '"').Replace('”', '"').Replace('–', '-').Replace('—', '-'); }

        static List<string> Pieces(string s) { List<string> all = new List<string>(); foreach (Match m in pieces.Matches(s)) all.Add(m.Value); return all; }

        /// <summary>What is different in the better text, word by word.</summary>
        public static List<Slip> Compare(string text, string better)
        {
            List<Slip> found = new List<Slip>();
            List<string> a = Pieces(text), b = Pieces(better), p = a.ConvertAll<string>(Plain), q = b.ConvertAll<string>(Plain);
            int[,] same = new int[a.Count + 1, b.Count + 1];                    // how much is alike from here to the end
            for (int i = a.Count - 1; i >= 0; i--) for (int j = b.Count - 1; j >= 0; j--) same[i, j] = p[i] == q[j] ? same[i + 1, j + 1] + 1 : Math.Max(same[i + 1, j], same[i, j + 1]);
            if (same[0, 0] * 2 < a.Count) return found;                         // another text altogether
            int at = 0;
            for (int i = 0, j = 0; i < a.Count || j < b.Count; )
            {
                if (i < a.Count && j < b.Count && p[i] == q[j]) { at += a[i].Length; i++; j++; continue; }
                int from = i, there = j, z = i, y = j;                          // [from, z) in the text is [there, y) in the better one
                while (i < a.Count || j < b.Count)
                {
                    if (i < a.Count && j < b.Count && p[i] == q[j]) { if (p[i] != " ") break; i++; j++; continue; }      // changes with only a space between them are one
                    if (j == b.Count || i < a.Count && same[i + 1, j] >= same[i, j + 1]) i++; else j++;
                    z = i; y = j;
                }
                i = z; j = y;
                if (from == z || there == y || string.Concat(a.GetRange(from, z - from).ToArray()).Trim() == "" || string.Concat(b.GetRange(there, y - there).ToArray()).Trim() == "")          // put in or taken out: shown with the word beside it
                {
                    int more = Math.Min(2, Math.Min(from, there));
                    if (more == 0) { more = Math.Min(2, Math.Min(a.Count - z, b.Count - y)); z += more; y += more; i = z; j = y; }
                    else { from -= more; there -= more; for (int k = 0; k < more; k++) at -= a[from + k].Length; }
                }
                string wrong = string.Concat(a.GetRange(from, z - from).ToArray()), right = string.Concat(b.GetRange(there, y - there).ToArray());
                if (wrong.Trim() != "" && wrong != right) found.Add(new Slip(at, wrong, right, "AI ka sujhaav", true));
                at += wrong.Length;
            }
            return found;
        }
    }
}
