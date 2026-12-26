// Stays joined to Word: looks at the open document twice a second, sets what was just written or pasted,
// passes questions to the AI and puts the answers in, and gives the text to the checker. Everything that touches Word happens on this one thread.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace PageSetter
{
    /// <summary>What is open in Word at this moment.</summary>
    sealed class Here { public IntPtr Window; public W App, Doc, Sel; public Seen Seen; public int Cursor; }

    /// <summary>Where the user is in it.</summary>
    struct Spot { public int End, Start, Stop, Cursor, Picked; public bool Table; }     // length of the text, the cursor's paragraph, the cursor (-1: in a header, footnote or text box), length of the selection

    /// <summary>What is known about one open document.</summary>
    sealed class Seen
    {
        public string Name, Copy;                                               // Copy: how it was before the change of the whole document that is still going on
        public IntPtr Window;
        public int End, Start, Stop, Count, Picked;                             // at the last look: length, the cursor's paragraph, number of paragraphs, length of the selection
        public int From = -1, To;                                               // text that changed and is not set yet
        public int Quiet;                                                       // looks without a change
        public DateTime Read;                                                   // when to look at the text again for mistakes
        public bool Ours, Pasted, All, Drawn;                                   // Ours: this document is already in standard; Drawn: something changed in the table the cursor is in
    }

    sealed class Engine
    {
        public delegate void Order(Here w);

        public Standard S = Standard.Load();
        public volatile string Light = "off", State = "Word dhoondh raha hoon...", Name = "", News = "";    // for the window
        public event ThreadStart Changed;
        public readonly Checker Checker;

        readonly List<Seen> seen = new List<Seen>();
        readonly Queue<Order> orders = new Queue<Order>();
        readonly AutoResetEvent wake = new AutoResetEvent(false);
        volatile bool stopped;
        Question open;
        uint clip;
        int failed, tries, keys;
        DateTime last = DateTime.UtcNow;                                        // the look before this one
        string wrong;

        public Engine() { Checker = new Checker(delegate { wake.Set(); }); }

        public bool Asking { get { return open != null; } }

        /// <summary>The user has something to press in the AI, so our window should stay in sight.</summary>
        public volatile bool Guide;

        public void Start() { Thread t = new Thread(Run); t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start(); }
        public void Stop() { stopped = true; wake.Set(); }

        /// <summary>Something the user asked for in the window. Done at the next look, when Word is ready.</summary>
        public void Do(Order o) { lock (orders) orders.Enqueue(o); wake.Set(); }

        void Run()
        {
            while (!stopped)
            {
                try { W.Patience = 0; Look(); failed = 0; wrong = null; }
                catch (WordBusy) { }                                            // a menu or dialog is open in Word: next time
                catch (Moved) { }                                               // the user went on typing: next time
                catch (WordGone) { seen.Clear(); W.Closed(); }
                catch (Exception e)
                {
                    if (e.Message != wrong) Log(e.ToString());
                    wrong = e.Message;
                    if (++failed == 4) Show("busy", "Word jawab nahi de raha", "Word me koi dialog khula ho to band karein, 'Enable Editing' dikhe to dabayein. Phir bhi na jude to Word ko 'Run as administrator' ke bina kholein.");
                }
                finally { W.ReleaseAll(); }
                wake.WaitOne(500, false);
            }
        }

        public void Tell(string news) { News = news; Raise(); }

        void Show(string light, string state, string name) { if (Light == light && State == state && Name == name) return; Light = light; State = state; Name = name; Raise(); }

        void Raise() { ThreadStart c = Changed; if (c != null) c(); }

        public static void Log(string text)
        {
            try
            {
                string file = Path.Combine(Standard.Home, "log.txt");
                Directory.CreateDirectory(Standard.Home);
                if (File.Exists(file) && new FileInfo(file).Length > 200000) File.Delete(file);
                File.AppendAllText(file, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + text + "\r\n", Encoding.UTF8);
            }
            catch (IOException) { }
        }

        // ---------- one look ----------
        void Look()
        {
            double seconds = Math.Max(0.5, (DateTime.UtcNow - last).TotalSeconds);
            last = DateTime.UtcNow;
            Copied();
            Here w = new Here();
            w.Window = Native.WordWindow();
            W win = w.Window == IntPtr.Zero ? null : Native.Word(w.Window);
            if (win == null)
            {
                Rest("Word me document kholein.");
                if (w.Window == IntPtr.Zero) { seen.Clear(); W.Closed(); Show("off", "Word band hai", "Word kholein. Page Setter apne aap jud jayega."); }
                else Show("busy", "Word khula hai, document nahi", "Word me koi document kholein.");
                lock (orders) if (orders.Count > 0) { orders.Clear(); Tell("Pehle Word me document kholein."); }
                return;
            }
            w.App = win.Obj("Application"); w.Doc = win.Obj("Document"); w.Sel = win.Obj("Selection");
            if (Setter.Frozen) Setter.Thaw(w.App);
            Seen d = w.Seen = Find(w);
            Spot at = Where(w);
            w.Cursor = at.Cursor;
            bool locked = w.Doc.Int("ProtectionType") != -1;                    // after Where: what is written once the protection has gone must not be missed
            Show(locked ? "busy" : "on", locked ? "Document protected hai" : "Word se juda hai", w.Doc.Str("Name"));

            int grown = at.End - d.End, now = Native.Keys(), pressed = now | keys;      // Word may show the effect of a key only at the next look
            keys = now;
            if (grown == 0) d.Quiet++;
            else
            {
                int fresh = grown + d.Picked;                                   // new letters: more than anyone types in the time, or Ctrl+V was pressed
                bool pasted = fresh >= Math.Max(30, 25 * seconds) || fresh > 0 && (pressed & 2) != 0;
                d.Quiet = 0; d.Read = DateTime.MinValue;
                if ((pressed & 1) != 0 && !pasted) { d.From = -1; d.Pasted = d.Drawn = false; }      // the user takes something back: leave it so
                else if (at.Table) { d.Drawn = true; d.Pasted |= pasted; }
                else if (at.Cursor >= 0)
                {
                    int low = Math.Max(0, Math.Min(at.Start, d.Start));
                    if (d.From < 0) { d.From = low; d.To = Math.Max(at.Stop, d.Stop + grown); }
                    else { d.From = Math.Min(d.From, low); d.To = Math.Max(at.Stop, d.To + grown); }
                    d.Pasted |= pasted;
                }
            }
            Note(d, at);

            if (locked) { d.From = -1; Rest("Protected document ki jaanch nahi hoti."); lock (orders) if (orders.Count > 0) { orders.Clear(); Tell("Yeh document protected hai. Word me Review > Protect Document se protection hatayein."); } return; }
            if (Orders(w)) return;
            if (Answers(w)) return;
            try { Live(w, at.Table); }
            catch (WordError) { d.From = -1; d.Pasted = d.All = d.Drawn = false; throw; }        // Word refused something here: do not try the same for ever
            try { Proof(w); }
            catch (WordError e) { Log(e.ToString()); Rest("Is document ki jaanch nahi ho payi."); d.Read = DateTime.UtcNow.AddMinutes(1); }
        }

        static Spot Where(Here w)
        {
            for (; ; )
            {
                Spot s = new Spot();
                s.End = w.Doc.Obj("Content").Int("End"); s.Cursor = -1;
                if (w.Sel.Int("StoryType") == 1)
                {
                    s.Cursor = w.Sel.Int("Start"); s.Picked = w.Sel.Int("End") - s.Cursor;
                    W p = w.Sel.Obj("Paragraphs").Obj("First").Obj("Range");
                    s.Start = p.Int("Start"); s.Stop = p.Int("End"); s.Table = w.Sel.Yes("Information", 12);
                }
                if (w.Doc.Obj("Content").Int("End") == s.End) return s;         // else something was written or pasted just now, and these do not belong together
            }
        }

        static void Note(Seen d, Spot at) { d.End = at.End; d.Picked = at.Picked; if (at.Cursor >= 0) { d.Start = at.Start; d.Stop = at.Stop; } }

        /// <summary>What is known about this document. A new, empty one is set at once.</summary>
        Seen Find(Here w)
        {
            string name = w.Doc.Str("FullName");
            foreach (Seen s in seen) if (s.Name == name) { s.Window = w.Window; return s; }
            foreach (Seen s in seen)
                if (s.Window == w.Window && Math.Abs(w.Doc.Obj("Content").Int("End") - s.End) < 30 && !IsOpen(w, s.Name)) { s.Name = name; return s; }      // saved under a new name
            seen.RemoveAll(delegate(Seen s) { return !IsOpen(w, s.Name); });

            Seen d = new Seen();
            d.Name = name; d.Window = w.Window;
            if (w.App.Int("ScreenUpdating") == 0) w.App.Set("ScreenUpdating", true);    // left off if this program was ever stopped half-way
            int end = w.Doc.Obj("Content").Int("End");
            if (S.Auto && w.Doc.Str("Path") == "" && end < 120 && w.Doc.Int("ProtectionType") == -1 && w.Doc.Obj("Paragraphs").Int("Count") == 1)
            {
                W.Patience = 5000;
                new Setter(w.App, w.Doc, S).Prepare();
                d.Ours = true;
                if (end > 1) { d.From = 0; d.To = end; }                        // typed before we came
                Tell("Naya page set hai. Likhna shuru karein.");
            }
            else d.All = w.Doc.Str("Path") == "" && end > 1;                    // written or pasted before we came, and never saved: new text, so it is set too
            Remember(w, d, end);
            seen.Add(d);
            return d;
        }

        static bool IsOpen(Here w, string name)
        {
            foreach (W d in w.App.Obj("Documents").Each()) if (d.Str("FullName") == name) return true;
            return false;
        }

        /// <summary>After work of our own: where things are now. The document should be this long; if not, the user has gone on writing meanwhile, and that is still to do.</summary>
        void Remember(Here w, Seen d, int size)
        {
            int start = Math.Min(d.Start, d.Start + size - d.End);
            Spot at = Where(w);
            Note(d, at);
            w.Cursor = at.Cursor;
            d.Count = d.Ours ? 0 : w.Doc.Obj("Paragraphs").Int("Count");
            d.Read = DateTime.MinValue;
            if (d.End == size) return;
            d.From = Math.Max(0, Math.Min(start, d.Start)); d.To = d.Stop;
            d.Pasted = d.End - size >= 30;
            d.Quiet = 0;
        }

        bool Orders(Here w)
        {
            Order o;
            lock (orders) { if (orders.Count == 0) return false; o = orders.Peek(); }
            W.Patience = 3000;
            try { o(w); }
            catch (WordBusy) { if (++tries < 8) return true; Tell("Word busy hai. Khula hua dialog band karke dobara dabayein."); }
            catch (Moved) { if (++tries < 8) return true; }
            catch (WordError e) { Log(e.ToString()); Tell("Word ne mana kiya: " + e.Message); }
            tries = 0;
            lock (orders) { orders.Dequeue(); if (orders.Count > 0) wake.Set(); }
            return true;
        }

        // ---------- while the user writes ----------
        void Live(Here w, bool table)
        {
            Seen d = w.Seen;
            if (table)
            {
                d.From = -1;
                if (d.Drawn && d.Quiet > 0)
                {
                    W.Patience = 1000;
                    if (S.Auto && d.Ours && Tracking(w)) new Setter(w.App, w.Doc, S).TableAt(w.Sel, d.Pasted);
                    d.Drawn = d.Pasted = false;
                }
                return;
            }
            if (d.From >= 0)
            {
                bool inside = d.Start >= d.From && d.Start < d.To;
                int done = inside ? d.Start : Math.Min(d.To, d.End);            // the text before this is finished
                if (d.Pasted)
                {
                    if (d.Quiet < 2) return;                                    // more may be coming
                    int size = d.End;
                    if (!d.Ours) d.All = true;
                    else if (S.Auto && Tracking(w)) { Setter s = Part(w, d.From, Math.Min(d.To, d.End), true); size -= s.Removed; Tell("Naya text set ho gaya" + (s.Headings > 0 ? ", " + s.Headings + " heading ke saath." : ".")); }
                    d.From = -1; d.Pasted = false;
                    Remember(w, d, size);
                }
                else if (done > d.From)
                {
                    W line = Asked(w, d.From, done);
                    int size = d.End;
                    if (line != null) Ask(w, line, Question.In(Line(line), S));
                    else if (d.Ours && S.Auto && Tracking(w)) size -= Part(w, d.From, done, false).Removed;
                    else if (!d.Ours && w.Doc.Obj("Paragraphs").Int("Count") > d.Count) d.All = true;        // a new line, not just a corrected word
                    d.From = -1;
                    Remember(w, d, size);
                    if (line != null) return;
                }
            }
            if (d.All && d.Quiet >= 2)
            {
                if (S.Auto && Tracking(w)) Whole(w);                            // if the user goes on typing meanwhile, it is tried again
                d.All = false;
            }
        }

        /// <summary>With Track Changes on, every change of ours would be marked as the user's.</summary>
        bool Tracking(Here w)
        {
            if (!w.Doc.Yes("TrackRevisions")) return true;
            Tell("Track Changes chalu hai, isliye apne aap kuch nahi badla. 'Abhi set karo' dabayein.");
            return false;
        }

        Setter Part(Here w, int from, int to, bool pasted)
        {
            W.Patience = 5000;
            while (from > 0)                                                    // now it is known what follows the line before: is it a heading? Empty lines between go too.
            {
                W p = w.Doc.Obj("Range", from - 1, from).Obj("Paragraphs").Obj("First").Obj("Range");
                if (pasted && p.Str("Text") != "\r") break;
                from = p.Int("Start");
                if (p.Str("Text") != "\r") break;
            }
            Setter s = new Setter(w.App, w.Doc, S);
            s.Typing = !pasted && w.Seen.Stop - w.Seen.Start == 1;
            s.Part(from, to, w.Cursor, pasted);
            return s;
        }

        /// <summary>The whole document, after keeping a copy of it as it was.</summary>
        public void Whole(Here w)
        {
            W.Patience = 10000;
            Seen d = w.Seen;
            int size = d.End;
            Setter s = new Setter(w.App, w.Doc, S);
            s.Typing = d.All && d.Stop - d.Start == 1;
            bool track = w.Doc.Yes("TrackRevisions");
            if (d.Copy == null) try { d.Copy = s.Backup(); } catch (WordError e) { Log(e.ToString()); d.Copy = ""; }
            if (track) w.Doc.Set("TrackRevisions", false);
            try { s.Whole(w.Cursor); }
            finally { if (track) w.Doc.Set("TrackRevisions", true); }
            LastCopy = d.Copy; d.Copy = null;
            d.Ours = true; d.All = false; d.From = -1; d.Pasted = false;
            Remember(w, d, size - s.Removed);
            Tell("Poora document set ho gaya: " + w.Doc.Int("ComputeStatistics", 2) + " page" + (s.Headings > 0 ? ", " + s.Headings + " heading" : "") + (s.Dropped > 0 ? ", " + s.Dropped + " khali line hati" : "") + "." +
                (LastCopy == "" ? " Pehle jaisa chahiye to Ctrl+Z dabayein." : ""));
        }

        /// <summary>The document as it was before the last time all of it was set.</summary>
        public volatile string LastCopy;

        public void OpenCopy(Here w) { if (!string.IsNullOrEmpty(LastCopy) && File.Exists(LastCopy)) w.App.Obj("Documents").Do("Open", LastCopy); else Tell("Abhi koi purani copy nahi hai."); }

        // ---------- mistakes ----------
        /// <summary>Gives the text to the checker when the user has stopped writing, and takes its list.</summary>
        void Proof(Here w)
        {
            Seen d = w.Seen;
            DateTime now = DateTime.UtcNow;
            if (!S.Proof) Rest("Jaanch band hai.");
            else if (d.Quiet >= 3 && now >= d.Read)                             // a letter that was put in the place of another is seen at the next time
            {
                if (w.Doc.Yes("TrackRevisions") || w.Doc.Obj("Revisions").Int("Count") > 0) Rest("Track Changes chalu hai, isliye jaanch ruki hai.");       // what is deleted is still in the text
                else { Checker.Give(d.Name, Checker.Text(w.Doc.Obj("Content"))); Raise(); }
                d.Read = DateTime.UtcNow.AddSeconds(Math.Max(5, 50 * (DateTime.UtcNow - now).TotalSeconds));
            }
            if (Checker.Take(w.Doc)) Raise();
        }

        void Rest(string why) { if (Checker.Rest(why)) Raise(); }

        /// <summary>Shows a mistake in Word.</summary>
        public void Point(Here w, Mistake m)
        {
            foreach (W place in Checker.Places(w.Doc, Now(w, new Mistake[] { m }))) if (place != null) place.Do("Select");
        }

        List<Mistake> Now(Here w, IList<Mistake> mistakes) { return Checker.Now(w.Seen.Name, Checker.Text(w.Doc.Obj("Content")), mistakes); }

        /// <summary>Puts right what the user has ticked in the list.</summary>
        public void Correct(Here w, List<Mistake> ticked)
        {
            W.Patience = 10000;
            int size = w.Seen.End, left = ticked.Count;
            List<Mistake> done = new List<Mistake>();
            new Setter(w.App, w.Doc, S).Together(delegate
            {
                List<Mistake> now = Now(w, ticked);
                W[] places = Checker.Places(w.Doc, now);
                for (int i = places.Length - 1; i >= 0; i--)
                {
                    if (places[i] == null) continue;
                    try { places[i].Set("Text", now[i].Slip.New); }
                    catch (WordError e) { Log(e.ToString()); continue; }        // a part of the page that Word does not let anyone change
                    size += now[i].Slip.New.Length - now[i].Slip.Old.Length; left--;
                    done.Insert(0, now[i]);
                }
            });
            Checker.Corrected(done);
            Remember(w, w.Seen, size);
            w.Seen.Quiet = 3;                                                   // the new list at once
            Tell(done.Count + (done.Count == 1 ? " galti theek ho gayi." : " galtiyan theek ho gayi.") + (left > 0 ? " " + left + " nahi badli ja saki, shayad unka vaakya badal gaya hai." : "") + (done.Count > 0 ? " Wapas chahiye to Word me Ctrl+Z dabayein." : ""));
        }

        /// <summary>Gives the text to the AI too: the paragraphs that are selected, else the next part of the document.</summary>
        public void Review(Here w)
        {
            W part = w.Doc.Obj("Content");
            if (w.Cursor >= 0 && w.Sel.Int("End") - w.Cursor > 60)
            {
                W chosen = w.Sel.Obj("Paragraphs");
                part = w.Doc.Obj("Range", chosen.Obj("First").Obj("Range").Int("Start"), chosen.Obj("Last").Obj("Range").Int("End"));
            }
            List<string> next = Checker.Unread(Checker.Text(part));
            if (next.Count == 0) Tell("AI yeh sab jaanch chuka hai.");
            else Ask(w, part, new Question(next, Ai.Chosen(S)));
        }

        // ---------- questions ----------
        static string Line(W paragraph) { return paragraph.Str("Text").Trim('\r', '\a', '\f', ' '); }

        /// <summary>A finished line that starts with /ai, /gpt, /claude...</summary>
        W Asked(Here w, int from, int to)
        {
            W part = w.Doc.Obj("Range", from, to);
            if (part.Str("Text").IndexOf('/') < 0) return null;
            for (W p = part.Obj("Paragraphs").Obj("First"); p != null; p = p.Obj("Next"))
            {
                W r = p.Obj("Range");
                if (r.Int("Start") >= to) break;
                if (Question.In(Line(r), S) != null) return r;
            }
            return null;
        }

        /// <summary>Asks what is selected, or the line the cursor is in.</summary>
        public void AskHere(Here w)
        {
            if (w.Cursor < 0) { Tell("Sawal page ke text me likhein, header ya text box me nahi."); return; }
            W r = w.Sel.Int("End") > w.Sel.Int("Start") ? w.Sel.Obj("Range") : w.Sel.Obj("Paragraphs").Obj("First").Obj("Range");
            string text = r.Str("Text").Replace('\r', '\n').Replace('\v', '\n').Replace("\a", "").Trim();
            if (text == "") { Tell("Pehle Word me sawal likhein, phir usi line par rehkar poochhein."); return; }
            Ask(w, r, Question.In(text, S) ?? new Question(text, Ai.Chosen(S)));
            w.Seen.From = -1; Remember(w, w.Seen, w.Seen.End);
        }

        void Ask(Here w, W place, Question q)
        {
            Ai to = q.To;
            if (to.Home == "") { Tell("Pehle is window me apne AI app ka address likhein. Phir Word me usi line par Ctrl+Alt+G dabayein."); Program.Signal("Show"); return; }
            if (Fonts.OldHindi(place.Obj("Font").Str("Name"))) { Tell("Yeh line Kruti Dev jaise purane font me hai, " + to.Name + " ise nahi padh sakta. Sawal Mangal (Unicode) Hindi ya English letters me likhein."); return; }
            Forget(w);
            q.Ticket = DateTime.Now.ToString("HHmmssff"); q.Document = w.Doc.Str("FullName");
            w.Doc.Obj("Bookmarks").Do("Add", Mark(q.Ticket), place);
            string link = to.Page(q.Full);
            if ((link == null || !to.Fills) && !Copy(q.Full)) { Unmark(w.Doc, q.Ticket); Tell("Sawal copy nahi hua, clipboard kisi aur program ke paas hai. Usi line par Ctrl+Alt+G dabayein."); return; }
            try { Ai.Open(link ?? to.Home); }
            catch (Exception e)
            {
                Log(e.ToString());
                Unmark(w.Doc, q.Ticket);
                Tell(to.Name + " nahi khula. Browser ya uska address dekh lein.");
                return;
            }
            clip = Native.ClipboardNumber;
            open = q; Guide = true;
            Tell("1. " + to.Name + " me " + (link == null ? "Ctrl+V, phir Enter dabayein." : to.Fills ? "Enter dabayein (agar sawal apne aap na jaye)." : "Enter dabayein. Sawal na dikhe to pehle Ctrl+V.") +
                "\n2. Jawab poora hone par uske neeche Copy dabayein.\n3. " + (q.Read == null ? "Jawab apne aap Word me aa jayega." : "AI ke sujhaav galtiyon ki list me aa jayenge."));
        }

        static bool Copy(string text)
        {
            try { System.Windows.Forms.Clipboard.SetDataObject(text, true, 10, 100); return true; }
            catch (ExternalException e) { Log(e.ToString()); return false; }
        }

        static string Mark(string ticket) { return "PageSetter" + ticket; }

        static void Unmark(W doc, string ticket) { W all = doc.Obj("Bookmarks"); if (all.Yes("Exists", Mark(ticket))) all.Obj("Item", Mark(ticket)).Do("Delete"); }

        /// <summary>Stops waiting for the open question.</summary>
        public void Forget(Here w)
        {
            if (open == null) return;
            string ticket = open.Ticket;
            open = null; Guide = false;
            W doc = Holder(w, ticket);
            if (doc != null) Unmark(doc, ticket);
            Raise();
        }

        /// <summary>The open document with the place for this answer.</summary>
        static W Holder(Here w, string ticket)
        {
            foreach (W d in w.App.Obj("Documents").Each()) if (d.Obj("Bookmarks").Yes("Exists", Mark(ticket))) return d;
            return null;
        }

        // ---------- answers ----------
        /// <summary>Takes the answer when the user presses Copy in the AI, also while Word is busy.</summary>
        void Copied()
        {
            uint n = Native.ClipboardNumber;
            if (n == clip) return;
            if (open != null)
            {
                string text, html;
                if (!Native.Clipboard(out text, out html)) return;              // another program holds it: next time
                if (open.IsAnswer(text, html, Native.ClipboardOwner())) { open.Answer = text; open.Html = html; }
            }
            clip = n;
        }

        bool Answers(Here w)
        {
            if (open == null) return false;
            if (open.Answer != null) { if (Put(w)) Native.Front(w.Window); return true; }
            if ((DateTime.UtcNow - open.Since).TotalMinutes > 20) { Forget(w); Tell("20 minute tak jawab nahi aaya. Sawal dobara poochhein."); }
            return false;
        }

        /// <summary>Puts the answer in its place and sets the page there. False: Word is not ready, try again.</summary>
        bool Put(Here w)
        {
            W.Patience = 30000;                                                 // an answer must not get lost
            string text = open.Answer, problem = null;
            if (open.Read != null)
            {
                int n = Checker.Advise(open.Read, text);
                string name = open.To.Name;
                Forget(w);
                Tell(n == 0 ? name + " ko koi galti nahi mili." : name + " ke " + n + " sujhaav galtiyon ki list me aa gaye.");
                return true;
            }
            List<Block> blocks = open.Html == null || Answer.IsMarkdown(text) ? Answer.Markdown(text) : Answer.Html(open.Html);
            W doc = Holder(w, open.Ticket);
            if (doc == null && !IsOpen(w, open.Document)) problem = "Sawal wala document band ho gaya";
            else if (blocks.Count > 0)
            {
                string file = Path.Combine(Path.GetTempPath(), "PageSetter-" + Guid.NewGuid().ToString("N") + ".docx");
                try { Insert(w, doc, blocks, file); }
                catch (WordError e)
                {
                    Log(e.ToString());
                    if (++tries < 3) return false;
                    problem = "Word ne jawab nahi liya";
                }
                finally { try { File.Delete(file); } catch (IOException) { } }
            }
            tries = 0; open = null; Guide = false;
            if (problem != null)
            {
                string note = Path.Combine(Standard.Home, "jawab.txt");
                File.WriteAllText(note, text.Replace("\r\n", "\n").Replace("\n", "\r\n"), Encoding.UTF8);
                Process.Start(note);
                Tell(problem + ", isliye jawab Notepad me khol diya. Wahan se copy karke Word me paste karein.");
            }
            Raise();
            return true;
        }

        /// <param name="doc">The document with the place for this answer, or null for the cursor.</param>
        void Insert(Here w, W doc, List<Block> blocks, string file)
        {
            W r;
            if (doc != null) r = doc.Obj("Bookmarks").Obj("Item", Mark(open.Ticket)).Obj("Range");
            else { doc = w.Doc; r = w.Cursor >= 0 ? w.Sel.Obj("Range") : doc.Obj("Content"); }
            W p = r.Obj("Paragraphs").Obj("First").Obj("Range");
            bool asked = Question.In(Line(p), S) != null;
            if (!asked) p = r.Obj("Paragraphs").Obj("Last").Obj("Range");
            int a = p.Int("Start"), z = p.Int("End");
            string line = Line(p), all = doc.Obj("Content").Str("Text").Trim();
            Answer.Docx(blocks, file, S, all == "" || asked && all == line);

            if (asked || line == "") { if (z - 1 > a) doc.Obj("Range", a, z - 1).Do("Delete"); }       // the line with the question makes room for the answer
            else { doc.Obj("Range", z - 1, z - 1).Do("InsertAfter", "\r"); a = z; }                    // any other text stays, with the answer below it
            int before = doc.Obj("Content").Int("End");
            doc.Obj("Range", a, a).Do("InsertFile", file);

            // The answer is in. Whatever goes wrong from here on, it must not come in a second time.
            Here there = new Here();
            there.Window = w.Window; there.App = w.App; there.Doc = doc;
            Seen d = null;
            int to = a + 1;
            try
            {
                int size = doc.Obj("Content").Int("End");
                to += size - before;
                Unmark(doc, open.Ticket);
                string name = doc.Str("FullName");
                foreach (Seen s in seen) if (s.Name == name) d = s;
                if (d == null) { d = new Seen(); d.Name = name; seen.Add(d); }
                there.Seen = d; there.Sel = doc.Obj("ActiveWindow").Obj("Selection");
                there.Cursor = there.Sel.Int("StoryType") == 1 ? there.Sel.Int("Start") : -1;
                d.End = size;
                if (S.Auto && !d.Ours) Whole(there);
                else
                {
                    Setter s = new Setter(w.App, doc, S);
                    if (S.Auto) s.Part(a, to, there.Cursor, false); else s.Tidy(a, to, there.Cursor);
                    d.From = -1; d.Pasted = false;
                    Remember(there, d, size - s.Removed);
                }
            }
            catch (Exception e)
            {
                if (!(e is Moved || e is WordBusy || e is WordError)) throw;    // the user went on typing, or opened a dialog: the page is set at the next quiet moment
                if (e is WordError) Log(e.ToString());
                if (d != null && S.Auto) { d.All = !d.Ours; d.From = a; d.To = to; d.Pasted = true; d.Quiet = 0; }
            }
            Tell(open.To.Name + " ka jawab Word me aa gaya" + (S.Auto ? " aur page set ho gaya." : "."));
        }
    }
}
