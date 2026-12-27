// Stays joined to Word: looks at the open document twice a second, sets what was just written or pasted,
// passes questions to the AI and puts the answers in, and gives the text to the checker. Everything that touches Word happens on this one thread.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace PageSetter
{
    /// <summary>One document that is open in Word at this moment.</summary>
    sealed class Here
    {
        public IntPtr Window;
        public W App, Doc, Sel;
        public string Name;
        public Seen Seen;
        public int Cursor;
        bool behind;                                                            // its window shows another document now

        /// <summary>All that are open, the one used last first. More than one Word can be running, so each window is asked.</summary>
        static List<Here> All()
        {
            List<Here> all = new List<Here>(), more = new List<Here>();
            foreach (IntPtr h in Native.WordWindows())
                try
                {
                    W win = Native.Word(h);
                    if (win == null) continue;
                    Here w = One(h, win.Obj("Application"), win.Obj("Document"));
                    all.Add(w);
                    if (win.Has("Hwnd")) continue;
                    foreach (W doc in w.App.Obj("Documents").Each()) { Here b = One(h, w.App, doc); b.behind = true; more.Add(b); }        // Word 2007 and 2010 can keep several documents in one window
                }
                catch (WordShut) { }
                catch (WordGone) { }                                            // that Word is just closing
                catch (WordError) { }                                           // Word does not let us in there
            foreach (Here b in more) if (!Is(all, b.Name)) all.Add(b);
            return all;
        }

        static Here One(IntPtr h, W app, W doc) { Here w = new Here(); w.Window = h; w.App = app; w.Doc = doc; w.Name = doc.Str("FullName"); return w; }
        static bool Is(List<Here> all, string name) { return all.Exists(delegate(Here w) { return w.Name == name; }); }
        public static bool Is(string name) { return Is(All(), name); }

        /// <summary>Tells of a name whether its document is still open. While another Word shows a dialog, that one cannot be asked, so any may be.</summary>
        public static Predicate<string> Open()
        {
            List<Here> all;
            try { all = All(); } catch (WordBusy) { return delegate { return true; }; }
            return delegate(string name) { return Is(all, name); };
        }

        /// <summary>The one with this bookmark.</summary>
        public static Here With(string mark) { return All().Find(delegate(Here w) { return w.Doc.Obj("Bookmarks").Yes("Exists", mark); }); }

        /// <summary>Brings it before the user.</summary>
        public void Front() { if (behind) Doc.Do("Activate"); Native.Front(Window); }
    }

    /// <summary>Where the user is in it.</summary>
    struct Spot { public int End, Start, Stop, Cursor, Picked; public bool Table; public string Near; }        // length of the text, the cursor's paragraph, the cursor (-1: in a header, footnote or text box), length of the selection, the text right before the cursor

    /// <summary>What is known about one open document.</summary>
    sealed class Seen
    {
        public string Name, Copy;                                               // Copy: how it was before the change of the whole document that is still going on
        public IntPtr Window;
        public int End, Start, Stop, Cursor, Picked, Count;                     // at the last look: length, the cursor's paragraph, the cursor, length of the selection, number of paragraphs
        public string Near = "";                                                // and the text right before the cursor
        public int From = -1, To;                                               // text that changed and is not set yet
        public int Quiet;                                                       // looks without a change
        public DateTime Read;                                                   // when to look at the text again for mistakes
        public bool Ours, Pasted, Drawn;                                        // Ours: this document is already in standard; Drawn: something changed in the table the cursor is in
        public bool All, Typing;                                                // All: the whole document is to be set; Typing: because of a new line, so the user may go on in the empty one
        public bool Whole, Off;                                                 // Whole: that has been done, and still stands; Off: the user has taken it back, so it is not done again without being asked
    }

    sealed class Engine
    {
        public delegate void Order(Here w);

        public Standard S = Standard.Load();
        public volatile string Light = "off", State = "Word dhoondh raha hoon...", Name = "", News = "";    // for the window
        public event ThreadStart Changed;
        public readonly Checker Checker;

        readonly List<Seen> seen = new List<Seen>();
        Seen front;                                                             // the one of the last look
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
                catch (WordGone) { Close(IntPtr.Zero); }
                catch (WordShut) { Wait("busy", "File sirf padhne ke liye khuli hai", "Word me upar peeli patti par 'Enable Editing' dabayein. Page Setter tabhi kaam kar payega."); }
                catch (Exception e)
                {
                    if (e.Message != wrong) Log(e.ToString());
                    wrong = e.Message;
                    if (++failed == 4) Show("busy", "Word jawab nahi de raha", "Word me koi dialog khula ho to band karein, upar peeli patti par 'Enable Editing' dikhe to dabayein. Phir bhi na jude to Word ko 'Run as administrator' ke bina kholein.");
                }
                finally { W.ReleaseAll(); }
                wake.WaitOne(500, false);
            }
        }

        public void Tell(string news) { News = news; Raise(); }

        void Show(string light, string state, string name) { if (Light == light && State == state && Name == name) return; Light = light; State = state; Name = name; Raise(); }

        void Raise() { ThreadStart c = Changed; if (c != null) c(); }

        /// <summary>Nothing can be done in Word now. Says why.</summary>
        void Wait(string light, string state, string what) { Rest("Jaanch ruki hai."); Show(light, state, what); Refuse(what); }

        /// <summary>Tells someone who has just asked for something in the window why it is not done.</summary>
        void Refuse(string why) { lock (orders) { if (orders.Count == 0) return; orders.Clear(); } Tell(why); }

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
            if (w.Window == IntPtr.Zero) { Close(IntPtr.Zero); Wait("off", "Word band hai", "Word kholein. Page Setter apne aap jud jayega."); return; }
            W win = Native.Word(w.Window);
            if (win == null) { Close(w.Window); Wait("busy", "Word khula hai, document nahi", "Word me 'Blank document' chunein, ya Ctrl+N dabayein, ya koi file kholein."); return; }
            w.App = win.Obj("Application");
            if (int.Parse(w.App.Str("Version").Split('.')[0]) < 12) { Wait("busy", "Yeh Word purana hai", "Page Setter Word 2007 aur usse naye Word ke saath chalta hai."); return; }
            if (w.App.Has("IsSandboxed") && w.App.Yes("IsSandboxed")) throw new WordShut();
            w.Doc = win.Obj("Document"); w.Sel = win.Obj("Selection");
            if (Setter.Open) Setter.Close(w.App);
            bool asked;
            lock (orders) asked = orders.Count > 0;
            if (asked) Setter.Editable(w.Doc);
            Seen d = w.Seen = Find(w);
            Spot at = Where(w);
            w.Cursor = at.Cursor;
            bool locked = w.Doc.Int("ProtectionType") != -1;                    // after Where: what is written once the protection has gone must not be missed
            Show(locked ? "busy" : "on", locked ? "Document protected hai" : "Word se juda hai", w.Doc.Str("Name"));

            int grown = at.End - d.End, now = Native.Keys(), pressed = now | keys;      // Word may show the effect of a key only at the next look
            keys = now;
            if ((d.Whole || d.Off) && (grown != 0 || (pressed & 1) != 0))       // the user may take back our setting of the whole document, at once or bit by bit, and bring it again
            {
                d.Ours = new Setter(w.App, w.Doc, S).Stands();
                d.Off = !d.Ours;
                if (d.Whole && d.Off) Tell("Setting wapas li gayi. Ab is document me apne aap kuch nahi badlega. Set karna ho to 'Abhi set karo' dabayein.");
                d.Whole = d.Ours;
            }
            if (grown == 0) d.Quiet++;
            else
            {
                int fresh = grown + d.Picked;                                   // new letters: more than anyone types in the time, or Ctrl+V was pressed
                bool key = fresh > 0 && (pressed & 2) != 0, pasted = key || fresh >= Math.Max(30, 25 * seconds);
                d.Quiet = 0; d.Read = DateTime.MinValue;
                if (!key && ((pressed & 1) != 0 || Setter.Back(w.Doc, at.End) && !Written(w.Doc, d, at, fresh))) { d.From = -1; d.Pasted = d.Drawn = d.All = d.Typing = false; }       // the user takes something back: leave it so
                else if (at.Table) { d.Drawn = true; d.Pasted |= pasted; }
                else if (at.Cursor >= 0)
                {
                    int low = Math.Max(0, Math.Min(at.Start, d.Start));
                    if (d.From < 0) { d.From = low; d.To = Math.Max(at.Stop, d.Stop + grown); }
                    else { d.From = Math.Min(d.From, low); d.To = Math.Max(at.Stop, d.To + grown); }
                    d.Pasted |= pasted;
                    d.All |= pasted && (at.Start == d.Start && at.Stop == d.Stop || d.Cursor > d.Start && at.Start == d.Start + grown && at.Stop == d.Stop + grown);       // written somewhere below or above the cursor, by an AI plugin in Word
                }
            }
            Note(d, at);

            if (locked) { d.From = -1; Rest("Protected document ki jaanch nahi hoti."); Refuse("Yeh document protected hai. Word me Review > Restrict Editing (Word 2007 me Protect Document) > Stop Protection dabayein."); return; }
            if (Orders(w)) return;
            if (Answers(w)) return;
            try { Live(w, at.Table); }
            catch (WordError) { d.From = -1; d.Pasted = d.All = d.Typing = d.Drawn = false; throw; }        // Word refused something here: do not try the same for ever
            try { Proof(w); }
            catch (WordError e) { Log(e.ToString()); Rest("Is document ki jaanch nahi ho payi."); d.Read = DateTime.UtcNow.AddMinutes(1); }
        }

        static Spot Where(Here w)
        {
            for (int wrong = 0; ; )
            {
                Spot s = new Spot();
                s.End = w.Doc.Obj("Content").Int("End"); s.Cursor = -1; s.Near = "";
                try
                {
                    if (w.Sel.Int("StoryType") == 1)
                    {
                        s.Cursor = w.Sel.Int("Start"); s.Picked = w.Sel.Int("End") - s.Cursor;
                        W p = w.Sel.Obj("Paragraphs").Obj("First").Obj("Range");
                        s.Start = p.Int("Start"); s.Stop = p.Int("End"); s.Table = w.Sel.Yes("Information", 12);
                        s.Near = Text(w.Doc, s.Cursor, s.Cursor);
                    }
                    if (w.Doc.Obj("Content").Int("End") == s.End) return s;     // else something was written, pasted or taken out just now, and these do not belong together
                }
                catch (WordError) { if (++wrong > 3) throw; }                   // the same: what was asked about is gone
            }
        }

        /// <summary>From a little before this place to there.</summary>
        static string Text(W doc, int place, int to) { return to < 1 ? "" : doc.Obj("Range", Math.Max(0, place - 99), to).Str("Text"); }

        /// <summary>Whether what is new stands right behind what was before the cursor. Then the user has written or pasted it, even if the text was the same once before, and has not brought it back.</summary>
        static bool Written(W doc, Seen d, Spot at, int fresh)
        {
            if (fresh < 1 || at.Cursor != d.Cursor + fresh) return false;
            string text = Text(doc, d.Cursor, at.Cursor), near = Regex.Replace(d.Near, @"\S+\z", "");       // without the last word: Word may have corrected it when Enter was pressed
            return text.StartsWith(near, StringComparison.Ordinal) && (d.Cursor > d.Start || text.Substring(near.Length).Trim('\r') != "");       // empty lines alone: we may have taken them out
        }

        static void Note(Seen d, Spot at) { d.End = at.End; d.Cursor = at.Cursor; d.Picked = at.Picked; d.Near = at.Near; if (at.Cursor >= 0) { d.Start = at.Start; d.Stop = at.Stop; } }

        /// <summary>This window has no document any more, or, without one, Word is closed.</summary>
        void Close(IntPtr window)
        {
            seen.RemoveAll(delegate(Seen s) { return window == IntPtr.Zero || s.Window == window; });
            front = null;
            if (window == IntPtr.Zero) W.Closed();
        }

        /// <summary>What is known about this document. When it is not the one of the last look, those that were closed are forgotten: they come again as they were saved.</summary>
        Seen Find(Here w)
        {
            w.Name = w.Doc.Str("FullName");
            if (front == null || front.Name != w.Name)
            {
                Predicate<string> open = Here.Open();
                Seen d = seen.Find(delegate(Seen s) { return s.Name == w.Name; }) ?? Renamed(w, open);
                seen.RemoveAll(delegate(Seen s) { return s != d && !open(s.Name); });
                front = d ?? New(w);
            }
            front.Window = w.Window;
            return front;
        }

        /// <summary>The one that was saved under this name now, by the user or by Word itself: Microsoft 365 puts new documents into OneDrive, maybe right after a paste.</summary>
        Seen Renamed(Here w, Predicate<string> open)
        {
            int end = w.Doc.Obj("Content").Int("End"), cursor = w.Sel.Int("Start");
            if (end < 2 || w.Doc.Str("Path") == "") return null;                // a new one, maybe in the window of one that was closed
            Seen d = seen.Find(delegate(Seen s)
            {
                return s.Window == w.Window && (Math.Abs(end - s.End) < 30 || Math.Abs(cursor - s.Cursor - s.Picked - end + s.End) < 3) && !open(s.Name) &&
                    s.Cursor < end && Text(w.Doc, s.Cursor, s.Cursor) == s.Near;
            });
            if (d != null) d.Name = w.Name;
            return d;
        }

        /// <summary>One that was not open before. When it is empty, its page is set at once.</summary>
        Seen New(Here w)
        {
            int end = w.Doc.Obj("Content").Int("End");
            Seen d = new Seen();
            d.Name = w.Name; d.Window = w.Window;
            Setter.Close(w.App);
            bool file = w.Doc.Str("Path") != "";
            if (S.Auto && end < (file ? 2 : 120) && w.Doc.Int("ProtectionType") == -1 && w.Doc.Obj("Paragraphs").Int("Count") == 1 && !(file && Letterhead(w.Doc)))
            {
                W.Patience = 5000;
                new Setter(w.App, w.Doc, S).Prepare();
                d.Ours = true;
                if (end > 1) { d.From = 0; d.To = end; }                        // typed before we came
                Tell("Naya page set hai. Likhna shuru karein.");
            }
            else d.All = d.Typing = !file && end > 1;                           // written or pasted before we came, and never saved: new text, so it is set too
            Remember(w, d, end);
            seen.Add(d);
            return d;
        }

        /// <summary>Whether an empty file has something at the top of its page already.</summary>
        static bool Letterhead(W doc)
        {
            W head = doc.Obj("Sections").Obj("Item", 1).Obj("Headers").Obj("Item", 1);
            return head.Obj("Range").Str("Text").Trim() != "" || head.Obj("Shapes").Int("Count") > 0;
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
                    if (S.Auto && d.Ours && Free(w)) new Setter(w.App, w.Doc, S).TableAt(w.Sel, d.Pasted);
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
                    else if (S.Auto && !d.All && Free(w)) { Setter s = Part(w, d.From, Math.Min(d.To, d.End), true); size -= s.Removed; Tell("Naya text set ho gaya" + (s.Headings > 0 ? ", " + s.Headings + " heading ke saath." : ".")); }
                    d.From = -1; d.Pasted = false;
                    Remember(w, d, size);
                }
                else if (done > d.From)
                {
                    W line = Asked(w, d.From, done);
                    int size = d.End;
                    if (line != null) Ask(w, line, Question.In(Line(line), S));
                    else if (d.Ours && S.Auto && Free(w)) size -= Part(w, d.From, done, false).Removed;
                    else if (!d.Ours && w.Doc.Obj("Paragraphs").Int("Count") > d.Count) d.All = d.Typing = true;       // a new line, not just a corrected word
                    d.From = -1;
                    Remember(w, d, size);
                    if (line != null) return;
                }
            }
            if (d.All && d.Quiet >= 2)
            {
                if (S.Auto && Free(w)) Whole(w);                                // if the user goes on typing meanwhile, it is tried again
                d.All = d.Typing = false;
            }
        }

        /// <summary>Whether the page may be set without being asked.</summary>
        bool Free(Here w)
        {
            string why = Barred(w.Doc, w.Seen);
            if (why != null) Tell(why + ", isliye apne aap kuch nahi badla. 'Abhi set karo' dabayein.");
            return why == null;
        }

        static string Barred(W doc, Seen d)
        {
            if (d != null && d.Off) return "Aapne setting wapas li thi";
            if (doc.Yes("TrackRevisions")) return "Track Changes chalu hai";    // every change of ours would be marked as the user's
            try                                                                 // a file in OneDrive or SharePoint that others have open too: nothing may move under their hands
            {
                W shared = doc.Obj("CoAuthoring"), authors = shared == null ? null : shared.Obj("Authors");
                if (authors != null) foreach (W a in authors.Each()) if (!a.Yes("IsMe")) return "Is document me koi aur bhi likh raha hai";
            }
            catch (WordError) { }                                               // a file on this computer only
            return null;
        }

        Setter Part(Here w, int from, int to, bool pasted)
        {
            W.Patience = 5000;
            from = Up(w.Doc, from);
            if (from > 0 && !pasted) from = Before(w.Doc, from).Int("Start");   // now it is known what follows the line before: is it a heading?
            Setter s = new Setter(w.App, w.Doc, S);
            s.Typing = !pasted && w.Seen.Stop - w.Seen.Start == 1;
            s.Together(pasted, delegate { s.Part(from, to, w.Cursor, pasted); if (pasted) s.Above(from); });
            return s;
        }

        /// <summary>The line before this place.</summary>
        static W Before(W doc, int place) { return doc.Obj("Range", place - 1, place).Obj("Paragraphs").Obj("First").Obj("Range"); }

        /// <summary>This place, or where the empty lines right above it begin: they go too.</summary>
        static int Up(W doc, int place)
        {
            for (W line; place > 0 && (line = Before(doc, place)).Str("Text") == "\r"; ) place = line.Int("Start");
            return place;
        }

        /// <summary>The whole document, after keeping a copy of it as it was.</summary>
        public void Whole(Here w)
        {
            W.Patience = 10000;
            Seen d = w.Seen;
            int size = d.End;
            Setter s = new Setter(w.App, w.Doc, S);
            s.Typing = d.Typing && d.Stop - d.Start == 1;
            bool track = w.Doc.Yes("TrackRevisions");
            if (d.Copy == null) try { d.Copy = s.Backup(); } catch (WordError e) { Log(e.ToString()); d.Copy = ""; }
            if (track) w.Doc.Set("TrackRevisions", false);
            try { s.Whole(w.Cursor); }
            finally { if (track) w.Doc.Set("TrackRevisions", true); }
            LastCopy = d.Copy; d.Copy = null;
            d.Ours = d.Whole = true; d.Off = d.All = d.Typing = d.Pasted = false; d.From = -1;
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
            new Setter(w.App, w.Doc, S).Together(true, delegate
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
            Tell(done.Count + (done.Count == 1 ? " galti theek ho gayi." : " galtiyan theek ho gayi.") + (left > 0 ? " " + left + " nahi badli ja saki, shayad unka vaakya badal gaya hai." : "") + (done.Count > 0 ? " Wapas chahiye to Word me Ctrl+Z dabayein" + (done.Count == 1 || w.App.Has("UndoRecord") ? "." : ", har galti ke liye ek baar.") : ""));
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
            Here there = Here.With(Mark(ticket));
            if (there != null) Unmark(there.Doc, ticket);
            Raise();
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
            if (open.Answer != null) { Put(w); return true; }
            if ((DateTime.UtcNow - open.Since).TotalMinutes > 20) { Forget(w); Tell("20 minute tak jawab nahi aaya. Sawal dobara poochhein."); }
            return false;
        }

        /// <summary>Puts the answer in its place, sets the page there and brings it to the front. When Word is not ready, the next look tries again.</summary>
        void Put(Here w)
        {
            W.Patience = 30000;                                                 // an answer must not get lost
            string text = open.Answer, problem = null;
            if (open.Read != null)
            {
                int n = Checker.Advise(open.Read, text);
                string name = open.To.Name;
                Forget(w);
                Tell(n == 0 ? name + " ko koi galti nahi mili." : name + " ke " + n + " sujhaav galtiyon ki list me aa gaye.");
                w.Front();
                return;
            }
            List<Block> blocks = open.Html == null || Answer.IsMarkdown(text) ? Answer.Markdown(text) : Answer.Html(open.Html);
            Here there = Here.With(Mark(open.Ticket));
            if (there == null && !Here.Is(open.Document)) problem = "Sawal wala document band ho gaya";
            else if (blocks.Count > 0)
            {
                string file = Path.Combine(Path.GetTempPath(), "PageSetter-" + Guid.NewGuid().ToString("N") + ".docx");
                try { Insert(there ?? w, there != null, blocks, file); }
                catch (WordError e)
                {
                    Log(e.ToString());
                    if (++tries < 3) return;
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
            (there ?? w).Front();
        }

        /// <param name="marked">Whether the place for this answer is still there. If not, it goes to the cursor.</param>
        void Insert(Here w, bool marked, List<Block> blocks, string file)
        {
            W doc = w.Doc, r = marked ? doc.Obj("Bookmarks").Obj("Item", Mark(open.Ticket)).Obj("Range") : w.Cursor >= 0 ? w.Sel.Obj("Range") : doc.Obj("Content");
            Setter.Editable(doc);
            W p = r.Obj("Paragraphs").Obj("First").Obj("Range");
            bool asked = Question.In(Line(p), S) != null;
            if (!asked) p = r.Obj("Paragraphs").Obj("Last").Obj("Range");
            int a = p.Int("Start"), z = p.Int("End");
            string line = Line(p), all = doc.Obj("Content").Str("Text").Trim();
            bool instead = asked || line == "";                                 // the line with the question makes room for the answer; any other text stays, with the answer below it
            Answer.Docx(blocks, file, S, all == "" || asked && all == line, instead && a > 0 && doc.Obj("Range", a - 1, a).Yes("Information", 12));

            string name = doc.Str("FullName");
            Seen d = seen.Find(delegate(Seen x) { return x.Name == name; });
            string why = S.Auto ? Barred(doc, d) : null;
            bool set = S.Auto && why == null, came = false;
            int to = 0;
            Setter s = new Setter(w.App, doc, S);
            try
            {
                s.Together(true, delegate                                       // one Ctrl+Z takes back the answer and the setting of it, and brings the question back
                {
                    if (!instead) { doc.Obj("Range", z - 1, z - 1).Do("InsertAfter", "\r"); a = z; }
                    else if (z - 1 > a) doc.Obj("Range", a, z - 1).Do("Delete");
                    int before = doc.Obj("Content").Int("End");
                    doc.Obj("Range", a, a).Do("InsertFile", file);
                    came = true; to = a + 1;                                    // whatever goes wrong from here on, it must not come in a second time
                    s.Begin();                                                  // Word has opened that file, which may have ended the step
                    int size = doc.Obj("Content").Int("End");
                    to += size - before;
                    Unmark(doc, open.Ticket);
                    if (d == null) { d = new Seen(); d.Name = name; d.Window = w.Window; seen.Add(d); }
                    w.Seen = d; w.Sel = doc.Obj("ActiveWindow").Obj("Selection");
                    w.Cursor = w.Sel.Int("StoryType") == 1 ? w.Sel.Int("Start") : -1;
                    d.End = size;
                    if (set && !d.Ours) { Whole(w); return; }
                    int top = Up(doc, a);
                    if (!set) s.Tidy(a, to, w.Cursor);
                    else { s.Part(top, to, w.Cursor, false); if (instead) s.Above(top); }
                    d.From = -1; d.Pasted = false;
                    Remember(w, d, size - s.Removed);
                });
            }
            catch (Exception e)
            {
                if (!came || !(e is Moved || e is WordBusy || e is WordError)) throw;    // the user went on typing, or opened a dialog: the page is set at the next quiet moment
                if (e is WordError) Log(e.ToString());
                if (d != null && set) { d.All = !d.Ours; d.From = a; d.To = to; d.Pasted = true; d.Quiet = 0; }
            }
            Tell(open.To.Name + " ka jawab Word me aa gaya" + (set ? " aur page set ho gaya." : why == null ? "." : ". " + why + ", isliye page apne aap set nahi hua."));
        }
    }
}
