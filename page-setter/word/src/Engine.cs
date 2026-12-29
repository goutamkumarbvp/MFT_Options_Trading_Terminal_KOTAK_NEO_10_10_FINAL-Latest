// Stays joined to Word: looks at the open document as soon as the user has pressed Enter or pasted something, sets what is new,
// passes questions to the AI and puts the answers in, and gives the text to the checker. Everything that touches Word or Excel happens on this one thread.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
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

        /// <summary>The one with this name, or, when it was saved under another one since then, the one in this window.</summary>
        public static Here Named(string name, IntPtr window) { List<Here> all = All(); return all.Find(delegate(Here w) { return w.Name == name; }) ?? all.Find(delegate(Here w) { return w.Window == window && !w.behind; }); }

        /// <summary>The one with this bookmark.</summary>
        public static Here With(string mark) { return All().Find(delegate(Here w) { return w.Doc.Obj("Bookmarks").Yes("Exists", mark); }); }

        /// <summary>Brings it before the user.</summary>
        public void Front() { if (behind) Doc.Do("Activate"); Native.Front(Window); }
    }

    /// <summary>Where the user is in it.</summary>
    struct Spot { public long Time; public int End, Start, Stop, Cursor, Picked; public bool Table; public string Near, Held; }     // when that was; length of the text, the cursor's paragraph, the cursor (-1: in a header, footnote or text box), length of the selection, the text right before the cursor, the first letters of the selection

    /// <summary>What is known about one open document.</summary>
    sealed class Seen
    {
        public string Name, Copy;                                               // Copy: how it was before the change of the whole document that is still going on
        public IntPtr Window;
        public int End, Start, Stop, Cursor, Picked, Count;                     // at the last look: length, the cursor's paragraph, the cursor, length of the selection, number of paragraphs
        public string Near = "", Held;                                          // and the text right before the cursor, and what the selection began with
        public int From = -1, To;                                               // text that changed and is not set yet
        public int Settle = Engine.Bits;                                        // how long it has to be quiet before new text is set
        public long Read, Next;                                                 // when to look at the text again for mistakes, but not before Next, as that takes some time in a long document
        public int Input;                                                       // when the user had last touched anything at that time
        public string Title;                                                    // its name without the folder
        public bool Ours, Pasted, Drawn;                                        // Ours: this document is already in standard; Drawn: something changed in the table the cursor is in
        public bool All, Typing;                                                // All: the whole document is to be set; Typing: because of a new line, so the user may go on in the empty one
        public bool Whole, Off;                                                 // Whole: that has been done, and still stands; Off: the user has taken it back, so it is not done again without being asked
        public bool Headless;                                                   // it had no headings before those of the AI came
        public string Style = "";                                               // how the text looked then, so that it is seen when the user takes it back
        public string Form = "", Gone;                                          // Form: the name of the template it follows, "" for the standard; Gone: the one it was made with, when that is not here any more
        public readonly List<string> Asked = new List<string>();                // the rows of its tables that the AI has been asked for
        public long Noted;                                                      // when its length was asked last
        long changed = Engine.Time, begin;                                      // when its text changed last; since when text has been coming without a pause
        int came;                                                               // the letters of that

        /// <summary>When its text is to be looked at for mistakes.</summary>
        public long Due { get { return Math.Max(Read, Next); } }

        /// <summary>For how many milliseconds its text has not changed.</summary>
        public long Quiet { get { return Engine.Time - changed; } set { changed = Engine.Time - value; } }

        /// <summary>The text has changed. True when more letters are coming than anyone types, or than a key gives that is held down.</summary>
        /// <param name="last">When it was looked at before.</param>
        public bool Change(int letters, long last)
        {
            if (Quiet > 700) { begin = last; came = 0; }
            came += Math.Max(0, letters);
            Quiet = 0; Read = 0;
            return came >= Math.Max(30, 35 * (Engine.Time - begin) / 1000);
        }
    }

    sealed class Engine
    {
        public delegate void Order(Here w);

        public const int Bits = 400, Once = 80;                                 // how long new text has to be quiet: a plugin in Word may write bit by bit, a paste is there at once
        const int Rest = 700;                                                   // a pause in writing

        static readonly Stopwatch clock = Stopwatch.StartNew();
        /// <summary>Milliseconds, whatever happens to the clock of the computer.</summary>
        public static long Time { get { return clock.ElapsedMilliseconds; } }

        volatile Standard standard = Standard.Load();
        Standard used;                                                          // the one of the last look
        public Standard S { get { return standard; } set { standard = value; wake.Set(); } }
        public volatile string Light = "off", State = "Word dhoondh raha hoon...", Name = "", News = "";    // for the window
        public volatile string Form;                                            // the template of the document in front
        public event ThreadStart Changed;
        public readonly Checker Checker;

        readonly List<Seen> seen = new List<Seen>();
        Seen front;                                                             // the one of the last look
        readonly Queue<Order> orders = new Queue<Order>();
        readonly AutoResetEvent wake = new AutoResetEvent(false);
        volatile bool stopped;
        Order now;                                                              // the one that is to be done at this look
        readonly List<string> rows = new List<string>(), cells = new List<string>();       // rows of a table in Excel, and cells with a question, that the AI has been asked for
        string sheet;                                                           // where that table is
        bool typed;                                                             // Enter was pressed in Excel
        volatile Question open;
        long pasted;                                                            // when the user has pasted the files in the AI, or 0
        IntPtr joined, chat;                                                    // the window of Word that lets us in; the one in which the AI has answered a question with files
        Ai talk;                                                                // the one in the window beside Word, once it has answered: what the user copies there from then on comes too
        string about;                                                           // which AI, and which files
        string model, found = "";                                               // the document that has just become a template; what was found in the file of a new one
        uint clip;
        int failed, tries;
        int since, held, input;                                                 // what the user has pressed since the last look, and still holds down; when anything had been touched at that look
        readonly long[] until = new long[4];                                    // how long the effect of that may still show in the text: for each bit of Native.Keys
        long began, soon, next;                                                 // when this look began; until when something is about to happen in Word; how long to wait after this look
        string wrong;
        volatile Made last;                                                     // the last answer that has come into a document
        volatile Question ready;                                                // what the AI wants to change, when the user is to see that first
        readonly List<Act> acts = new List<Act>();                              // what was done in Excel by the last answer

        /// <summary>The answer that the user can still change or take back, null when there is none for this window.</summary>
        public Made Last(IntPtr window) { Made m = last; return m != null && m.Window == window && Native.There(window) ? m : null; }

        /// <summary>The changes that wait for the user's yes there.</summary>
        public Question Ready(IntPtr window) { Question q = ready; return q != null && q.Window == window ? q : null; }

        /// <summary>What was done in Excel and can be taken back.</summary>
        public volatile bool Acted;

        /// <summary>Where the user is: "empty", "text", "chosen" or "table".</summary>
        public volatile string Scene = "text";

        public Engine() { Checker = new Checker(delegate { wake.Set(); }); Form = Chosen(); }

        // ---------- the template of a document ----------
        /// <summary>The template for new documents, "" for the standard.</summary>
        string Chosen() { return Template.Exists(S.Template) ? S.Template : ""; }

        /// <summary>What its pages follow. Read anew each time: the user may have changed the margins of the template, or taken it away.</summary>
        Design Page(Seen d) { return (Design)Template.Load(d.Form) ?? S; }

        Setter By(Here w) { return new Setter(w.App, w.Doc, Page(w.Seen)); }

        /// <summary>A document keeps the template it was made with, whatever is chosen for new ones. True when it has one.</summary>
        bool Follow(W doc, Seen d)
        {
            string note = Setter.Note(doc, Setter.Mark);
            bool here = Template.Exists(note);
            d.Form = here ? note : note == "" ? Chosen() : "";
            d.Gone = here || note == "" || note == Setter.Usual ? null : note;
            return here;
        }

        /// <summary>The user has chosen this template. Its name and the order at once, so that a look which is under way does not bring the old name back.</summary>
        public void Choose(string form) { lock (orders) { Form = form; Do(Choose); } }

        /// <summary>The open document follows the template that was chosen just now. A file that was written without Page Setter is not changed before the user says so.</summary>
        void Choose(Here w)
        {
            Seen d = w.Seen;
            bool itself = model == d.Name;
            model = null;
            if (itself) return;                                                 // it looks like that already
            d.Form = Chosen(); d.Gone = null;
            if (w.Doc.Obj("Content").Int("End") < 2) { Empty(w); Remember(w, d, w.Doc.Obj("Content").Int("End")); }
            else if (d.Ours || w.Doc.Str("Path") == "") Whole(w);
            else Tell(Called(d) + " chun liya. Is file par lagane ke liye 'Abhi set karo' dabayein.");
            if (found != "") Tell(found + News);
            found = "";
        }

        static string Called(Seen d) { return d.Form == "" ? "Default format" : "Template '" + d.Form + "'"; }

        /// <summary>Sets the page of an empty document.</summary>
        void Empty(Here w)
        {
            Seen d = w.Seen;
            W.Patience = 5000;
            Setter s = By(w);
            s.Prepare();
            d.Ours = true; d.Off = false;
            Tell((d.Form == "" ? "Naya page set hai." : Called(d) + " lag gaya.") + " Likhna shuru karein." + Missing(s));
        }

        static string Missing(Setter s)
        {
            return (s.Kept ? " Is document me aapka apna header ya footer hai, isliye wahan template ka nahi lagaya." : "") + (s.Lost ? " Letterhead ki photo nahi aa payi: 'Is template ka naya letter' dabayein, usme woh hoga." : "");
        }

        /// <summary>Makes a template of a Word file, or of the open document when there is no path. Returns its name, or null when that did not work.</summary>
        public string Add(Here w, string path)
        {
            W.Patience = 10000;
            string copy = Disk.Temp(path == null ? ".xml" : Path.GetExtension(path)), name = Path.GetFileNameWithoutExtension(path ?? w.Doc.Str("Name"));
            try
            {
                if (path != null)
                    using (FileStream from = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete), to = File.Create(copy))       // it may be open in Word
                    {
                        byte[] b = new byte[65536];
                        for (int n; (n = from.Read(b, 0, b.Length)) > 0; ) to.Write(b, 0, n);
                    }
                else
                {
                    File.WriteAllText(copy, w.Doc.Str("WordOpenXML"), new UTF8Encoding(false));
                    if (w.Doc.Str("Path") == "") name = Array.Find((w.Doc.Obj("Content").Str("Text") + "\rTemplate").Split('\r'), delegate(string line) { return line.Trim(' ', '\t', '\a', '\v', '\f') != ""; });
                }
                name = Template.Named(name);
                bool had = Template.Exists(name);
                Template t = Template.Make(w.App, copy, name);
                if (w.App.Obj("ActiveDocument").Str("FullName") != w.Name) w.Doc.Do("Activate");
                found = "Template '" + name + "' " + (had ? "pehle se tha, ab is file jaisa ho gaya" : "jud gaya") + ". Isme mila: " + t.Found + ". ";
                if (path != null) return t.Name;
                Tell(found); found = "";
                model = w.Name; w.Seen.Form = t.Name; w.Seen.Gone = null; w.Seen.Ours = true; w.Seen.Off = w.Seen.All = false;
                Setter.Note(w.Doc, Setter.Mark, t.Name);
                return t.Name;
            }
            catch (WordError e) { Disk.Log(e); Tell("Word yeh file nahi khol paya. File par password ho to pehle hatayein."); }
            catch (Exception e)
            {
                if (!Disk.Wrong(e)) throw;
                Disk.Log(e); Tell("Template nahi bana: " + e.Message);
            }
            finally { Disk.Delete(copy); }
            return null;
        }

        /// <summary>A new letter with all that is in the file of the template, also its sample text.</summary>
        public void Letter(Here w)
        {
            Template t = Template.Load(Form);
            if (t == null) return;
            string copy = Disk.Temp(".docx");                                   // Word may hold on to the file it is made of
            try
            {
                File.Copy(t.Paper, copy);
                W made = w.App.Obj("Documents").Obj("Add", copy), window = made.Obj("ActiveWindow");
                Setter.Note(made, Setter.Mark, t.Name);
                made.Do("Activate");
                Native.Front(window.Has("Hwnd") ? new IntPtr(window.Int("Hwnd")) : w.Window);
                Tell("Template '" + t.Name + "' ka naya letter khul gaya. Isme apna text likhein.");
            }
            finally { Disk.Delete(copy); }
        }

        /// <summary>Only the margins and page numbers, after the user has changed them.</summary>
        public void Pages(Here w) { By(w).Pages(); Tell("Nayi margin lag gayi."); }

        /// <summary>The question that has no answer yet, or null.</summary>
        public Question Open { get { return open; } }

        /// <summary>The files that go with every question, until the user takes them away.</summary>
        public volatile string[] Files = new string[0];

        /// <summary>The user has something to press in the AI, so our window should stay in sight.</summary>
        public volatile bool Guide;

        /// <summary>Whatever goes wrong, it goes on.</summary>
        void Stay() { while (!stopped) try { Run(); } catch (Exception e) { Disk.Log(e); Thread.Sleep(1000); } }

        public void Start() { Thread t = new Thread(Stay); t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start(); }
        public void Stop() { stopped = true; wake.Set(); }

        /// <summary>Something the user asked for in the window. Done at the next look, when Word is ready.</summary>
        public void Do(Order o) { lock (orders) orders.Enqueue(o); wake.Set(); }

        void Run()
        {
            while (!stopped)
            {
                try { W.Patience = 0; Look(); failed = 0; wrong = null; }
                catch (WordBusy) { next = 200; }                                // a menu or dialog is open in Word: next time
                catch (Moved) { next = 100; }                                   // the user went on typing: next time
                catch (WordGone) { next = 500; Close(IntPtr.Zero); }
                catch (WordShut) { next = 500; Wait("busy", "File sirf padhne ke liye khuli hai", "Word me upar peeli patti par 'Enable Editing' dabayein. Page Setter tabhi kaam kar payega."); }
                catch (Exception e)
                {
                    next = 500;
                    if (e.Message != wrong) Disk.Log(e);
                    wrong = e.Message;
                    if (++failed == 4) Show("busy", "Word jawab nahi de raha", "Word me koi dialog khula ho to band karein, upar peeli patti par 'Enable Editing' dikhe to dabayein. Phir bhi na jude to Word ko 'Run as administrator' ke bina kholein.");
                }
                finally { W.ReleaseAll(); }
                Pause();
            }
        }

        /// <summary>Waits for the next look: it comes at once when the user has pressed Enter, pasted or copied something, or opened another document, else when something is due. While nobody does anything, Word is hardly asked.</summary>
        void Pause()
        {
            long from = Time;
            uint copied = clip;
            IntPtr front = Native.FrontWindow;
            for (; ; )
            {
                Browser.Settle();
                bool idle = next >= 500 && Environment.TickCount - Native.Input > 3000;
                if (wake.WaitOne(idle ? 100 : 15, false) || stopped) return;
                long passed = Time - from;
                bool press = Watch(), other = front != Native.FrontWindow;
                if (passed >= next || Time < soon && !press && passed > 30) return;
                if (other && Native.InFront) return;
                uint n = Native.ClipboardNumber;
                if ((open != null || talk != null) && n != clip && n == copied) return;           // the browser has finished writing it
                copied = n;
                if (passed >= 500 && Native.Input != input && Native.InFront) return;
            }
        }

        /// <summary>Whether this document has been quiet for so long. If not, the next look comes when that can be.</summary>
        bool Still(Seen d, long time)
        {
            if (d.Quiet >= time) return true;
            next = Math.Min(next, time - d.Quiet);
            return false;
        }

        /// <summary>What the user has pressed that may just have come into the text. Word shows it a little later, and much later when the step is large: then this look has waited for it.</summary>
        /// <param name="grown">The text has changed: that was it.</param>
        int Pressed(bool grown)
        {
            int all = since;
            for (int i = 0; i < until.Length; i++)
            {
                if ((since & 1 << i) != 0) until[i] = Time + 500; else if (until[i] > began) all |= 1 << i;
                if (grown) until[i] = Math.Min(until[i], Time + 100);           // or that was only the letter typed right before it
            }
            since = 0;
            return all;
        }

        /// <summary>The model of the AI on this computer that answers, "" when there is none.</summary>
        public string Model { get { return Local.Model(Ai.Chosen(S), S.Model); } }

        public void Tell(string news) { News = news; Count++; Raise(); }

        /// <summary>How many times something was told.</summary>
        public volatile int Count;

        void Show(string light, string state, string name) { if (Light == light && State == state && Name == name) return; Light = light; State = state; Name = name; Raise(); }

        void Raise() { ThreadStart c = Changed; if (c != null) c(); }

        /// <summary>Nothing can be done in Word now. Says why.</summary>
        void Wait(string light, string state, string what) { Idle("Jaanch ruki hai."); Show(light, state, what); Refuse(what); }

        /// <summary>Tells someone who has just asked for something in the window why it is not done.</summary>
        void Refuse(string why) { if (now == null) return; Tell(why); Done(); }

        // ---------- one look ----------
        void Look()
        {
            long last = began;
            int touch = Native.Input;
            bool touched = touch != input && Native.Elsewhere() == IntPtr.Zero;     // in Word, or in our window
            began = Time; input = touch; next = Environment.TickCount - touch > 30000 ? 1000 : 500;        // a plugin may still be at work on what the user has asked it for
            Standard given = S;                                                 // the user may change it meanwhile
            Watch();
            lock (orders) now = orders.Count > 0 ? orders.Peek() : null;        // one that comes meanwhile waits for the next look: the user may have gone from Word to Excel for it
            Copied();
            if (now == new Order(Turn)) { Turn(null); Done(); return; }
            if (Cells() || Sheets()) return;
            Here w = new Here();
            w.Window = Native.WordWindow();
            if (w.Window == IntPtr.Zero)
            {
                Close(IntPtr.Zero);
                if (Native.ExcelWindow() == IntPtr.Zero) Wait("off", "Word band hai", "Word kholein. Page Setter apne aap jud jayega.");
                else Wait("on", "Excel khula hai", "Kisi khane me 'ai: aapka sawal' likhkar Enter dabayein, ya table me click karke 'Table me data bharo'. Page set karne ke liye Word kholein.");
                return;
            }
            W win = Native.Word(w.Window);
            if (win == null) { next = 300; Close(w.Window); Wait("busy", "Word khula hai, document nahi", "Word me 'Blank document' chunein, ya Ctrl+N dabayein, ya koi file kholein."); return; }
            if (!touched && used == given && Calm(win, w.Window)) return;
            w.App = win.Obj("Application");
            if (w.Window != joined)
            {
                string version = w.App.Str("Version");
                Disk.With = ", Word " + version;
                if (int.Parse(version.Split('.')[0]) < 12) { Wait("busy", "Yeh Word purana hai", "Page Setter Word 2007 aur usse naye Word ke saath chalta hai."); return; }
                if (w.App.Has("IsSandboxed") && w.App.Yes("IsSandboxed")) throw new WordShut();
                joined = w.Window;
            }
            w.Doc = win.Obj("Document"); w.Sel = win.Obj("Selection");
            if (Setter.Open) Setter.Close(w.App);
            if (now != null) Setter.Editable(w.Doc);
            Seen d = w.Seen = Find(w);
            if (d.Form != "" && !Template.Exists(d.Form)) { d.Gone = d.Form; d.Form = ""; }        // the user has taken it away: what was written with it stays as it is
            lock (orders) if (orders.Count == 0 && Form != d.Form) { Form = d.Form; Raise(); }     // else the user may have chosen another one just now
            Spot at = Where(w);
            w.Cursor = at.Cursor;
            string scene = at.End < 2 ? "empty" : at.Table ? "table" : at.Picked > 0 ? "chosen" : "text";
            if (scene != Scene) { Scene = scene; Raise(); }
            bool locked = w.Doc.Int("ProtectionType") != -1;                    // after Where: what is written once the protection has gone must not be missed
            if (d.Title == null) d.Title = w.Doc.Str("Name");
            Show(locked ? "busy" : "on", locked ? "Document protected hai" : "Word se juda hai", d.Title);

            int grown = at.End - d.End;
            Watch();                                                            // a key pressed since this look began: what it did may be in the text already
            int pressed = Pressed(grown != 0);
            if ((d.Whole || d.Off) && (grown != 0 || (pressed & 1) != 0))       // the user may take back our setting of the whole document, at once or bit by bit, and bring it again
            {
                d.Ours = Setter.Normal(w.Doc) == d.Style;
                d.Off = !d.Ours;
                if (d.Whole && d.Off) Tell("Setting wapas li gayi. Ab is document me apne aap kuch nahi badlega. Set karna ho to 'Abhi set karo' dabayein.");
                d.Whole = d.Ours;
            }
            if (grown != 0)
            {
                int fresh = grown + d.Picked, letters = Left(w.Doc, d, at.End) ? grown : fresh;       // new letters
                bool key = fresh > 0 && (pressed & 2) != 0, pasted = d.Change(letters, Math.Max(last, d.Noted)) || key || !touched && letters >= 30;       // without a key nobody types so much
                d.Settle = (pressed & 10) != 0 ? Once : Bits;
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

            if (locked && (now == new Order(Written) ? written.Mode == Mode.Chat : open != null && open.Mode == Mode.Chat && (now == null || now == new Order(Forget)))) { d.From = -1; if (!Orders(w)) Answers(w); return; }       // nothing in it changes
            if (locked) { d.From = -1; Idle("Protected document ki jaanch nahi hoti."); Refuse("Yeh document protected hai. Word me Review > Restrict Editing (Word 2007 me Protect Document) > Stop Protection dabayein."); return; }
            if (Orders(w)) return;
            if (Answers(w)) return;
            if (d.Gone != null && d.Ours && S.Auto && at.End < 2) { d.Gone = null; Empty(w); Remember(w, d, w.Doc.Obj("Content").Int("End")); return; }       // nothing was written with that template yet
            try { Live(w, at.Table); }
            catch (NotNow) { throw; }
            catch (Exception) { d.From = -1; d.Pasted = d.All = d.Typing = d.Drawn = false; throw; }        // Word refused something here: do not try the same for ever
            try { Proof(w); }
            catch (NotNow) { throw; }
            catch (Exception e) { Disk.Log(e); Idle("Is document ki jaanch nahi ho payi."); d.Read = Time + 60000; }
            if (d.From < 0) soon = 0;                                           // what the user has pressed is done
            used = given;
        }

        /// <summary>Whether nothing is to be done, as the user has not touched anything since the last look: nothing is due, and the text is as it was. An AI plugin in Word can write at any time, so that is asked.</summary>
        bool Calm(W window, IntPtr handle)
        {
            Seen d = front;
            if (d == null || d.Window != handle || now != null || Light != "on" || Setter.Open || d.From >= 0 || d.All || d.Drawn || open != null && (open.Answer != null || open.Wrong != null)) return false;
            if (S.Proof && (Checker.Ready || Time >= d.Due)) return false;
            W doc = window.Obj("Document"), at = window.Obj("Selection");
            if (doc.Str("FullName") != d.Name || doc.Obj("Content").Int("End") != d.End || d.Cursor >= 0 && (at.Int("Start") != d.Cursor || at.Int("End") != d.Cursor + d.Picked)) return false;
            if (S.Proof) next = Math.Min(next, d.Due - Time);
            return true;
        }

        static Spot Where(Here w)
        {
            for (int wrong = 0; ; )
            {
                Spot s = new Spot();
                s.Time = Time; s.End = w.Doc.Obj("Content").Int("End"); s.Cursor = -1; s.Near = "";
                try
                {
                    if (w.Sel.Int("StoryType") == 1)
                    {
                        s.Cursor = w.Sel.Int("Start"); s.Picked = w.Sel.Int("End") - s.Cursor;
                        W p = w.Sel.Obj("Paragraphs").Obj("First").Obj("Range");
                        s.Start = p.Int("Start"); s.Stop = p.Int("End"); s.Table = w.Sel.Yes("Information", 12);
                        s.Near = Text(w.Doc, s.Cursor, s.Cursor);
                        if (s.Picked > 0) s.Held = Held(w.Doc, s.Cursor, s.Picked);
                    }
                    if (w.Doc.Obj("Content").Int("End") == s.End) return s;     // else something was written, pasted or taken out just now, and these do not belong together
                }
                catch (WordError) { if (++wrong > 3) throw; }                   // the same: what was asked about is gone
            }
        }

        /// <summary>From a little before this place to there.</summary>
        static string Text(W doc, int place, int to) { return to < 1 ? "" : doc.Obj("Range", Math.Max(0, place - 99), to).Str("Text"); }

        static string Held(W doc, int place, int size) { return doc.Obj("Range", place, place + Math.Min(99, size)).Str("Text"); }

        /// <summary>Whether what was selected still stands there: the user did not write over it, but writes somewhere else now.</summary>
        static bool Left(W doc, Seen d, int end) { return d.Picked > 0 && d.Cursor + d.Picked < end && d.Held == Held(doc, d.Cursor, d.Picked); }

        /// <summary>Whether what is new stands right behind what was before the cursor. Then the user has written or pasted it, even if the text was the same once before, and has not brought it back.</summary>
        static bool Written(W doc, Seen d, Spot at, int fresh)
        {
            if (fresh < 1 || at.Cursor != d.Cursor + fresh) return false;
            string text = Text(doc, d.Cursor, at.Cursor), near = Regex.Replace(d.Near, @"\S+\z", "");       // without the last word: Word may have corrected it when Enter was pressed
            return text.StartsWith(near, StringComparison.Ordinal) && (d.Cursor > d.Start || text.Substring(near.Length).Trim('\r') != "");       // empty lines alone: we may have taken them out
        }

        static void Note(Seen d, Spot at) { d.Noted = at.Time; d.End = at.End; d.Cursor = at.Cursor; d.Picked = at.Picked; d.Near = at.Near; d.Held = at.Held; if (at.Cursor >= 0) { d.Start = at.Start; d.Stop = at.Stop; } }

        /// <summary>This window has no document any more, or, without one, Word is closed.</summary>
        void Close(IntPtr window)
        {
            seen.RemoveAll(delegate(Seen s) { return window == IntPtr.Zero || s.Window == window; });
            front = null; joined = IntPtr.Zero;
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
            if (d != null) { d.Name = w.Name; d.Title = null; }
            return d;
        }

        /// <summary>One that was not open before. When it is empty, its page is set at once.</summary>
        Seen New(Here w)
        {
            int end = w.Doc.Obj("Content").Int("End");
            Seen d = w.Seen = new Seen();
            d.Name = w.Name; d.Window = w.Window;
            Setter.Close(w.App);
            bool file = w.Doc.Str("Path") != "";
            if (Follow(w.Doc, d)) d.Ours = true;                                // made from the template, or set by it before
            else if (S.Auto && end < (file ? 2 : 120) && w.Doc.Int("ProtectionType") == -1 && w.Doc.Obj("Paragraphs").Int("Count") == 1 && !(file && Letterhead(w.Doc)))
            {
                Empty(w);
                if (end > 1) { d.From = 0; d.To = end; }                        // typed before we came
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

        /// <summary>After the text was set while the user writes. When it is as long as before, nothing has moved, and the next look sees what is new.</summary>
        void Later(Here w, Seen d, int size) { if (d.Ours && size == d.End) d.Read = 0; else Remember(w, d, size); }

        /// <summary>After work of our own: where things are now. The document should be this long; if not, the user has gone on writing meanwhile, and that is still to do.</summary>
        void Remember(Here w, Seen d, int size)
        {
            int start = Math.Min(d.Start, d.Start + size - d.End);
            Spot at = Where(w);
            Note(d, at);
            w.Cursor = at.Cursor;
            d.Count = d.Ours ? 0 : w.Doc.Obj("Paragraphs").Int("Count");
            d.Read = 0;
            if (d.End == size) return;
            d.From = Math.Max(0, Math.Min(start, d.Start)); d.To = d.Stop;
            d.Pasted = d.End - size >= 30;
            d.Quiet = 0;
        }

        bool Orders(Here w)
        {
            if (now == null) return false;
            W.Patience = 3000;
            try { now(w); }
            catch (WordBusy) { next = 200; if (++tries < 8) return true; Tell("Word busy hai. Khula hua dialog band karke dobara dabayein."); }
            catch (Moved) { next = 200; if (++tries < 8) return true; Tell("Word me abhi likha ja raha hai. Thoda rukkar dobara dabayein."); }
            catch (NotNow) { throw; }
            catch (Exception e) { Disk.Log(e); Tell((e is WordError ? "Word ne mana kiya: " : "Yeh nahi ho paya: ") + e.Message); }
            return Done();
        }

        /// <summary>Takes the order away that was just done.</summary>
        bool Done() { tries = 0; now = null; lock (orders) { orders.Dequeue(); if (orders.Count > 0) wake.Set(); } return true; }

        // ---------- Excel ----------
        /// <summary>Asks the question in a cell when the user has finished it with Enter or Tab. Before that Excel is not looked at.</summary>
        bool Cells()
        {
            if (!typed) return false;
            typed = false;
            try
            {
                Excel x = Excel.Finished(S, cells);
                if (x != null) Ask(x, Question.InCell(x.Text, S));
                return x != null;
            }
            catch (WordBusy) { typed = true; next = 200; }                      // the user is writing in the next cell already
            catch (WordGone) { }
            catch (WordShut) { }
            catch (Exception e) { Disk.Log(e); }
            return false;
        }

        /// <summary>What else has to do with Excel, whether Word is open or not: a wish while Excel was used last, and the answer to a question from there. False when there is nothing.</summary>
        bool Sheets()
        {
            bool asked = open != null && open.Sheet != null, order = Array.IndexOf(new Order[] { Table, AskHere, Written, Place, Apply, Drop }, now) >= 0 && Native.ExcelWindow() != IntPtr.Zero || asked && now == new Order(Forget);
            if (!order && !asked) return false;
            W.Patience = 1000;
            try
            {
                if (!order) return Answers(null);
                now(null);
            }
            catch (WordBusy)
            {
                next = 200;
                Tell((order ? "" : "Jawab aa gaya hai. ") + "Excel busy hai: khane me likhna Enter se poora karein, ya khula hua dialog band karein." + (tries > 9 ? " Phir dobara dabayein." : ""));
                if (!order || ++tries < 11) return order;                       // it goes on by itself then
            }
            catch (WordGone) { if (!order) return false; Tell("Excel band ho gaya."); }
            catch (WordShut) { Tell("Excel me upar peeli patti par 'Enable Editing' dabayein, phir dobara koshish karein."); }
            catch (Exception e)
            {
                Disk.Log(e); next = 300;
                if (!order && ++tries < 3) return true;
                Tell("Excel ne mana kiya: " + e.Message + (order ? "" : ". Jawab AI me hai, wahan se copy karke Excel me Ctrl+V dabayein."));
                if (!order) { tries = 0; Forget(null); }
            }
            finally { W.Patience = 0; }
            return !order || Done();
        }

        /// <summary>Asks for the data that is missing in the table around the chosen cell, or, when that has text, what stands in it.</summary>
        /// <param name="table">Only for the data.</param>
        void Cell(bool table)
        {
            Excel x = Excel.Here();
            if (x == null) { Tell("Excel me koi sheet khuli nahi dikhi. File kholein aur khane par click karein."); return; }
            Question q = table || x.Shut != null ? null : Question.InCell(x.Text, S);
            if (q == null && x.Shut == null)
            {
                Excel t = x.Table();
                if (!table && x.Text.Trim() != "" && (t.Grid.Problem != null || !t.Grid.Ids)) q = new Question(x.Text.Trim(), Ai.Chosen(S));
                else if (t.Grid.Problem != null) { if (table) Tell(t.Grid.Problem); else Popup(); return; }
                else
                {
                    if (Direct(t)) return;
                    if (sheet != t.Sheet) { sheet = t.Sheet; rows.Clear(); }
                    x = t; q = Missing(t.Grid, rows);
                }
            }
            Ask(x, q);
        }

        /// <summary>Fills a table in Excel from the user's own files. False when they have nothing for it.</summary>
        bool Direct(Excel x)
        {
            bool read = false;
            Lookup l = Found(delegate { if (read) x = x.Table(); read = true; return x.Grid; }, true);
            if (l.Values.Count == 0) return false;
            W.Patience = 10000;                                                 // not only a part of it
            x.Write(l.Values, true);
            Told(l, " Bhare hue khane chune hue hain: file se milaan karein, galat hon to Delete dabayein.");
            return true;
        }

        void Ask(Excel x, Question q)
        {
            cells.Add(x.Key);
            if (x.Shut != null) { Tell(x.Shut); return; }
            q.Sheet = x.Place; q.Typed = x.Text;
            if (!Ready(q.To)) return;
            Forget(null);
            Send(q);
        }

        /// <summary>Puts the answer into the sheet. False when it has to wait: its file is not open now, or there is no room for it.</summary>
        bool Fill()
        {
            List<List<string[]>> data = open.Rows == null ? null : Tables();
            if (data == null && open.Rows != null) return true;
            Excel x = open.Sheet == "" ? Excel.Marked() : Excel.At(open.Sheet);
            if (open.Sheet == "")
            {
                if (x == null) { Forget(null); Tell("Excel me koi sheet khuli nahi hai. Jawab abhi copy kiya hua hai: jahan chahiye wahan Ctrl+V dabayein."); return true; }
                open.Sheet = x.Place; open.Typed = x.Text; open.Area = x.Area;
            }
            string[] at = open.Sheet.Split('\n');
            string why = x == null ? "Excel me file '" + Path.GetFileName(at[0]) + "' ki sheet '" + at[1] + "' kholein, " + (data == null ? "jawab usme apne aap aa" : "data usme apne aap bhar") + " jayega." : x.Shut;
            if (why == null)
            {
                W.Patience = 10000;                                             // not only a part of it
                if (data == null) why = x.Answer(open, Blocks(), Beside(), S);
                else
                {
                    x = x.Table();
                    List<KeyValuePair<Cell, string>> all = x.Grid.Fill(data, open.Rows);
                    x.Write(all, !open.To.Direct);
                    rows.AddRange(open.Rows);
                    Filled(x.Grid, all.Count, x.Grid.Open(rows).Count, open.To.Direct ? " File se milaan zaroor karein." : " Bhare hue khane chune hue hain: file se milaan karein, galat hon to Delete dabayein.");
                }
            }
            if (why != null) { Tell("Jawab aa gaya hai. " + why); return false; }
            End(open, "Sheet me aa gaya", open.Answer);
            if (data == null) { cells.Remove(open.Sheet + "\n" + open.Typed); Tell(open.To.Name + " ka jawab Excel me aa gaya" + (open.Spot == null ? "." : ": " + open.Spot.Replace("$", "") + ".") + Source(open) + (open.To.Direct ? "" : " Naye khane chune hue hain, na chahiye to Delete dabayein.")); }
            if (!open.To.Direct) talk = open.To;
            open = null; Guide = false; tries = 0;
            Raise();
            return true;
        }

        // ---------- while the user writes ----------
        void Live(Here w, bool table)
        {
            Seen d = w.Seen;
            if (table)
            {
                d.From = -1;
                if (d.Drawn && Still(d, d.Pasted ? d.Settle : Bits))
                {
                    W.Patience = 1000;
                    if (S.Auto && d.Ours && Free(w)) By(w).TableAt(w.Sel.Obj("Tables").Obj("Item", 1), d.Pasted);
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
                    if (!Still(d, d.Settle)) return;                            // more may be coming
                    int size = d.End;
                    if (!d.Ours) d.All = true;
                    else if (S.Auto && !d.All && Free(w)) { Setter s = Part(w, d.From, Math.Min(d.To, d.End), true); size -= s.Removed; Tell("Naya text set ho gaya" + (s.Headings > 0 ? ", " + s.Headings + " heading ke saath." : ".")); }
                    d.From = -1; d.Pasted = false;
                    Later(w, d, size);
                }
                else if (done > d.From)
                {
                    W line = Asked(w, d.From, done);
                    int size = d.End;
                    if (line != null) Ask(w, line, Question.In(Line(line), S), true);
                    else if (d.Ours && S.Auto && Free(w)) size -= Part(w, d.From, done, false).Removed;
                    else if (!d.Ours && w.Doc.Obj("Paragraphs").Int("Count") > d.Count) d.All = d.Typing = true;       // a new line, not just a corrected word
                    d.From = -1;
                    Later(w, d, size);
                    if (line != null) return;
                }
            }
            if (d.All && Still(d, d.Typing ? Rest : d.Settle))
            {
                if (S.Auto && Free(w)) Whole(w, false);                         // if the user goes on typing meanwhile, it is tried again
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
            if (d != null && d.Gone != null) return "Is letter ka template '" + d.Gone + "' ab nahi hai";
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
            from = Up(w.Doc, from, !pasted);
            Setter s = By(w);
            s.Typing = !pasted && w.Seen.Stop - w.Seen.Start == 1;
            s.Together(pasted, delegate { s.Part(from, to, w.Cursor, pasted); if (pasted) s.Above(from); });
            return s;
        }

        /// <summary>Where the work begins: the empty lines right above this place go too.</summary>
        /// <param name="line">And with the line above them: now it is known what follows it, so it may be a heading.</param>
        static int Up(W doc, int place, bool line)
        {
            for (bool empty = true; place > 0 && empty; )
            {
                W above = doc.Obj("Range", place - 1, place).Obj("Paragraphs").Obj("First").Obj("Range");
                empty = above.Str("Text") == "\r";
                if (empty || line) place = above.Int("Start");
            }
            return place;
        }

        /// <summary>The whole document, because the user has asked for it.</summary>
        public void Whole(Here w) { Whole(w, true); }

        /// <summary>The whole document, after keeping a copy of it as it was.</summary>
        void Whole(Here w, bool asked)
        {
            W.Patience = 10000;
            Seen d = w.Seen;
            int size = d.End;
            Setter s = By(w);
            s.Typing = d.Typing && d.Stop - d.Start == 1; s.Headless = d.Headless;
            if (size > 60000) Tell("Lamba document hai, set ho raha hai...");
            bool track = w.Doc.Yes("TrackRevisions");
            if (d.Copy == null)
                try { d.Copy = s.Backup(); }
                catch (WordError e) { Disk.Log(e); d.Copy = ""; }
                catch (OutOfMemoryException e) { Disk.Log(e); d.Copy = ""; }    // a great many photos, on an old computer
            if (track) w.Doc.Set("TrackRevisions", false);
            try { s.Whole(w.Cursor, asked); }
            finally { if (track) w.Doc.Set("TrackRevisions", true); }
            LastCopy = d.Copy; d.Copy = null;
            d.Ours = d.Whole = true; d.Style = Setter.Normal(w.Doc); d.Gone = null; d.Off = d.All = d.Typing = d.Pasted = d.Headless = false; d.From = -1;
            Remember(w, d, size - s.Removed);
            Tell((d.Form == "" ? "Poora document set ho gaya: " : "Poora document template '" + d.Form + "' se set ho gaya: ") + w.Doc.Int("ComputeStatistics", 2) + " page" + (s.Headings > 0 ? ", " + s.Headings + " heading" : "") + (s.Dropped > 0 ? ", " + s.Dropped + " khali line hati" : "") + "." +
                (LastCopy == "" ? " Pehle jaisa chahiye to Ctrl+Z dabayein." : "") + Missing(s));
        }

        /// <summary>Whether Word knows of no heading in it.</summary>
        static bool Headless(W doc) { return !new Reader(doc).Read(0, doc.Obj("Content").Int("End")).Exists(delegate(Para p) { return p.Role != ""; }); }

        /// <summary>The document as it was before the last time all of it was set.</summary>
        public volatile string LastCopy;

        public void OpenCopy(Here w) { if (!string.IsNullOrEmpty(LastCopy) && File.Exists(LastCopy)) w.App.Obj("Documents").Do("Open", LastCopy); else Tell("Abhi koi purani copy nahi hai."); }

        // ---------- mistakes ----------
        /// <summary>Gives the text to the checker when the user has stopped writing, and takes its list.</summary>
        void Proof(Here w)
        {
            Seen d = w.Seen;
            if (!S.Proof) Idle("Jaanch band hai.");
            else if (Still(d, Rest))
            {
                if (d.Input != input) d.Read = Math.Min(d.Read, d.Next + 2000); // a letter that was put in the place of another is seen then
                if (Time >= d.Due)
                {
                    long from = Time, most = 20;
                    bool more = false;
                    if (w.Doc.Yes("TrackRevisions") || w.Doc.Obj("Revisions").Int("Count") > 0) Idle("Track Changes chalu hai, isliye jaanch ruki hai.");      // what is deleted is still in the text
                    else { string text = Checker.Text(w.Doc.Obj("Content")); most += text.Length / 1000; more = Checker.Give(d.Name, text); Raise(); }
                    d.Input = input;
                    d.Next = Time + 20 * Math.Min(Time - from, most);           // it does not take longer than that, unless Word was busy with something else
                    d.Read = more ? d.Next + 2000 : Time + 30000;               // once more after a new text: then the last word is finished too
                }
                next = Math.Min(next, d.Due - Time);
            }
            if (Checker.Take(w.Doc)) Raise();
        }

        /// <summary>The text is not checked now.</summary>
        void Idle(string why) { if (Checker.Rest(why)) Raise(); }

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
            By(w).Together(true, delegate
            {
                List<Mistake> now = Now(w, ticked);
                W[] places = Checker.Places(w.Doc, now);
                for (int i = places.Length - 1; i >= 0; i--)
                {
                    if (places[i] == null) continue;
                    try { places[i].Set("Text", now[i].Slip.New); }
                    catch (WordError e) { Disk.Log(e); continue; }        // a part of the page that Word does not let anyone change
                    size += now[i].Slip.New.Length - now[i].Slip.Old.Length; left--;
                    done.Insert(0, now[i]);
                }
            });
            Checker.Corrected(done);
            Remember(w, w.Seen, size);
            w.Seen.Quiet = Rest; w.Seen.Next = next = 0;                        // the new list at once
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
            else Ask(w, part, new Question(next, Ai.Chosen(S)), true);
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
        /// <param name="w">Null for a cell in Excel.</param>
        public void AskHere(Here w)
        {
            if (w == null) { Cell(false); return; }
            if (w.Cursor < 0) { Tell("Sawal page ke text me likhein, header ya text box me nahi."); return; }
            bool chosen = w.Sel.Int("End") > w.Sel.Int("Start");
            W r = chosen ? w.Sel.Obj("Range") : w.Sel.Obj("Paragraphs").Obj("First").Obj("Range");
            string text = r.Str("Text").Replace('\r', '\n').Replace('\v', '\n').Replace("\a", "").Trim();
            Question q = Question.In(text, S);
            if (q == null && !chosen && w.Sel.Yes("Information", 12) && Data(w, w.Sel.Obj("Tables").Obj("Item", 1), true) == null) return;
            if (text == "") { Popup(); return; }
            Ask(w, r, q ?? new Question(text, Ai.Chosen(S)), true);
            w.Seen.From = -1; Remember(w, w.Seen, w.Seen.End);
        }

        // ---------- the small window beside the page ----------
        /// <summary>There is nothing to ask at the cursor: the user is to write the question in the small window.</summary>
        public volatile bool Wanted;
        void Popup() { Tell("Apna sawal chhote box me likhein, phir Enter dabayein."); Wanted = true; Raise(); }

        Question written;                                                       // what the user has written there
        bool whole;                                                             // the file is to go along with it
        ThreadStart taken;                                                      // to be called when it is on its way

        /// <summary>Asks what the user has written in the small window. The answer goes to where the cursor is.</summary>
        /// <param name="ai">Null for the chosen one.</param>
        /// <param name="work">What is to be done with text that stands in Word already, or null.</param>
        /// <param name="mode">What is to become of the answer.</param>
        /// <param name="page">The document, or the table, goes along with it.</param>
        public void Ask(string text, string ai, Work work, Mode mode, bool page, ThreadStart done)
        {
            Question q = new Question(text, ai == null ? Ai.Chosen(S) : Ai.Called("drive", S));
            q.Work = work; q.Mode = mode;
            lock (orders) { written = q; whole = page; taken = done; Do(Written); }
        }

        /// <param name="w">Null when Excel was used last.</param>
        void Written(Here w)
        {
            Question q = written, old = open;
            if (w == null)
            {
                Excel x = Excel.Marked();
                if (x == null) { Tell("Excel me koi sheet khuli nahi dikhi. File kholein aur khane par click karein."); return; }
                if (x.Shut != null && q.Mode != Mode.Chat) { Tell(x.Shut); return; }
                q.Window = Native.ExcelWindow();
                Excel t = q.Mode == Mode.Change || q.Mode == Mode.Chat && whole && x.Chose == "" ? x.Rowed() : null;
                if (q.Mode == Mode.Change)
                {
                    if (t.Bare != null) { Tell(t.Bare); return; }
                    int some;
                    q.Table = t.Sample(20, 8000, out some); q.Frame = t.Frame; x = t;
                }
                else if (t != null && t.Bare == null)
                {
                    int rows = t.Rows, some;
                    q.Data = "\n\nThe Excel sheet that is open:\n" + t.Sample(q.To.Near ? 300 : 2000, Long(q.To), out some);
                    if (some < rows) q.Note = "Table ki " + rows + " me se pehli " + some + " row hi " + q.To.Name + " ko gayi hain.";
                }
                if (q.Work != null)
                {
                    q.Cells = x.Chose != "";
                    q.Old = q.Cells ? x.Chose : x.Shows;
                    if (q.Work.Page || q.Old == "") { Tell("Excel me pehle wo khane chunein jinke text par kaam karna hai, phir dobara dabayein."); return; }
                }
                else if (x.Chose != "") q.Text += "\n\n" + Regex.Replace(x.Chose, "\n{2,}", "\n").Trim('\n');
                if (!Ready(q.To)) return;
                q.Sheet = x.Place; q.Typed = x.Text; q.Area = x.Area;
                Forget(null);
                Send(q);
            }
            else
            {
                if (w.Cursor < 0 && (q.Mode != Mode.Chat || q.Work != null)) { Tell("Pehle page ke text me click karein, header ya text box me nahi: jawab wahin aayega."); return; }
                W r = w.Sel.Obj("Range");
                if (q.Mode == Mode.Change)
                {
                    bool part = r.Int("End") > r.Int("Start");
                    if (Unread(part ? r : w.Doc.Obj("Content"), q)) return;
                    q.Edits = new Edits(w.Doc, part ? r.Int("Start") : 0, part ? r.Int("End") - 1 : -1);
                    if (q.Edits.Count == 0) { Tell("Is page me abhi aisa text nahi hai jise badla ja sake. Naya likhwana ho to 'Page me likho' chunein."); return; }
                }
                else if (q.Mode == Mode.Chat && whole && r.Int("End") == r.Int("Start"))
                {
                    W page = w.Doc.Obj("Content");
                    string text = Plain(page);
                    int most = Long(q.To);
                    if (text != "" && Unread(page, q)) { Tell(News + " Sirf sawal poochhna ho to 'Khuli hui file bhi padhe' se tick hata dein."); return; }
                    if (text.Length > most) { text = text.Substring(0, most) + "\n(and so on: it is longer than this)"; q.Note = "Page bahut lamba hai: " + q.To.Name + " ko sirf pehla hissa gaya hai."; }
                    if (text != "") q.Data = "\n\nThe document that is open:\n" + text;
                }
                if (q.Work != null && !q.Work.Page && (r = Piece(w)) == null) return;
                if (q.Work != null)
                {
                    W part = q.Work.Page ? w.Doc.Obj("Content") : r;
                    q.Old = Plain(part);
                    if (q.Old == "") { Tell(q.Work.Page ? "Is page me abhi koi text nahi hai." : "Pehle Word me text chunein, ya us paragraph me click karein jis par kaam karna hai."); return; }
                    if (Unread(part, q)) return;
                    if (q.Work.Order == null) q.Data = "\n\nThe document that is open:\n" + q.Old;
                }
                string chose = q.Work != null || q.Edits != null ? "" : r.Int("End") > r.Int("Start") ? r.Str("Text").Replace('\r', '\n').Replace('\v', '\n').Replace("\a", "\t").Trim() : "";
                if (chose != "") q.Text += "\n\n" + chose;                      // what is selected in the page belongs to the question
                Ask(w, r, q, chose != "");
                w.Seen.From = -1; Remember(w, w.Seen, w.Seen.End);
            }
            if (open != old && open != null) taken();
        }

        /// <summary>Whether a text has an old Hindi font, whose letters mean nothing to an AI. Tells the user so.</summary>
        bool Unread(W text, Question q)
        {
            if (!Fonts.OldHindi(text.Obj("Font").Str("Name"))) return false;
            Tell("Yahan Kruti Dev jaisa purana font hai, " + q.To.Name + " ise nahi padh sakta. Mangal (Unicode) Hindi ya English letters me likhein.");
            return true;
        }

        /// <summary>How many letters of the open file go to the AI with a question about it. More than that no website takes in one piece.</summary>
        static int Long(Ai to) { return to.Near ? Local.Most / 2 : 150000; }

        /// <summary>The text of a part of the page, for the AI: a line for each paragraph.</summary>
        static string Plain(W part) { return part.Str("Text").Replace("\r\a", "\t").Replace("\a", "").Replace('\r', '\n').Replace('\v', ' ').Trim(); }

        /// <summary>The text that is to be worked on: what is selected, whole paragraphs when it is more than one, else the paragraph the cursor is in. Null when that cannot be.</summary>
        W Piece(Here w)
        {
            W r = w.Sel.Obj("Range"), all = r.Obj("Paragraphs"), first = all.Obj("First").Obj("Range"), last = all.Obj("Last").Obj("Range");
            int a = r.Int("Start"), z = r.Int("End");
            bool several = first.Int("Start") != last.Int("Start");
            if (several && r.Obj("Tables").Int("Count") > 0) { Tell("Table me ek baar me ek hi khane ka text chunein."); return null; }
            if (several || a == z) { a = first.Int("Start"); z = last.Int("End"); }
            return w.Doc.Obj("Range", a, Math.Max(a, Math.Min(z, last.Int("End") - 1)));
        }

        /// <summary>Asks for the data that is missing in the table the cursor is in, or in the only one there is.</summary>
        /// <param name="w">Null for a table in Excel.</param>
        public void Table(Here w)
        {
            if (w == null) { Cell(true); return; }
            W all = w.Cursor < 0 ? w.Doc.Obj("Tables") : w.Sel.Obj("Tables");
            if (all.Int("Count") == 0) all = w.Doc.Obj("Tables");
            string why = all.Int("Count") == 1 ? Data(w, all.Obj("Item", 1), false) : "Word me us table ke andar click karein jisme data bharna hai, phir dabayein.";
            if (why != null) Tell(why);
        }

        /// <summary>Returns why there is nothing to ask for in this table, or null when the question is on its way.</summary>
        /// <param name="id">Only when its rows have an ID or number. A table of names, or of questions, may be meant in another way.</param>
        string Data(Here w, W table, bool id)
        {
            Grid g = new Grid(Grid.Read(table));
            if (g.Problem != null || id && !g.Ids) return g.Problem ?? "";
            bool read = false;
            Lookup l = Found(delegate { if (read) g = new Grid(Grid.Read(table)); read = true; return g; }, false);
            if (g.Problem != null) return g.Problem;
            if (l.Values.Count > 0)
            {
                Write(w, table, l.Values);
                Told(l, " Ek baar asli file se milaan kar lein.");
                return null;
            }
            Ask(w, table.Obj("Range"), Missing(g, w.Seen.Asked), true);
            w.Seen.From = -1; Remember(w, w.Seen, w.Seen.End);
            return null;
        }

        /// <summary>The question about the next rows of a table.</summary>
        Question Missing(Grid g, List<string> asked)
        {
            List<int> rows = g.Next(asked);
            Question q = new Question("", Ai.Chosen(S));
            q.Rows = new List<string>();
            if (Files.Length > 0) q.Files = Files;
            else if (S.Share)                                                   // the rows are known, but not what their headings mean
            {
                string whole;
                q.Data = Search.About(g.Keys(rows), Papers(), q.From, out whole);
                if (whole != null) q.Files = new string[] { whole };
            }
            q.Text = g.Ask(rows, q.Files, S.DriveFile, q.Data != null, q.Rows);
            return q;
        }

        // ---------- the user's own files ----------
        readonly Dictionary<string, Paper> attached = new Dictionary<string, Paper>();

        /// <summary>The files in which data for a table is looked for: those that the user has attached, else the one in Google Drive whose name was given, else all there.</summary>
        Paper[] Papers()
        {
            if (Files.Length > 0)
            {
                List<Paper> all = new List<Paper>();
                foreach (string f in Files)
                {
                    Paper p;
                    if (!Office.Can(f) || !File.Exists(f)) continue;
                    p = (attached.TryGetValue(f, out p) ? p : new Paper(f)).Now();
                    if (p != null) all.Add(attached[f] = p);
                }
                return all.ToArray();
            }
            List<string> words = Token.Words(Regex.Replace(S.DriveFile, @"\.\w{3,4}$", ""));
            return words.Count == 0 ? Drive.All : Array.FindAll<Paper>(Drive.All, delegate(Paper p) { return words.TrueForAll(Token.Words(p.Name).Contains); });
        }

        delegate Grid Reading();

        /// <summary>What the user's own files have for a table. When something is not there, it is looked for what has come into Google Drive just now.</summary>
        Lookup Found(Reading table, bool exact)
        {
            Lookup l = new Lookup(table(), Papers(), exact);
            return l.Missing.Count == 0 || Files.Length > 0 || !Drive.Fresh(3000) ? l : new Lookup(table(), Papers(), exact);
        }

        /// <summary>Tells what the user's own files had for a table.</summary>
        void Told(Lookup l, string last)
        {
            Tell(l.Values.Count + " khane bhar gaye. Data " + Named(l.From) + " se." + List(" Yeh nahi mile", l.Missing) + List(" Inke do alag data mile, isliye khali chhode", l.Doubt) + List(" Dhyan dein, alag bhi likha hai", l.Other) +
                (l.Grid.Left(l.Values) > 0 ? " Khali khane AI se bharwane ke liye phir 'Table me data bharo' dabayein." : "") + (l.Missing.Count > 0 ? Cloud.Hint : "") + last);
        }

        static string Named(List<string> files) { return "'" + string.Join("', '", files.GetRange(0, Math.Min(3, files.Count)).ToArray()) + "'" + (files.Count > 3 ? " aur " + (files.Count - 3) + " file" : ""); }

        /// <summary>Where the data in an answer is from.</summary>
        static string Source(Question q) { return q.From.Count == 0 ? "" : " Data " + Named(q.From) + " se."; }

        /// <summary>Answers a question from the files in Google Drive themselves. False when they have nothing about it.</summary>
        bool Look(Question q)
        {
            for (int i = 0; ; i++)
            {
                q.Blocks = Search.Answer(q.Text, q.From);
                if (q.Blocks.Count > 0 || i > 0 || !Drive.Fresh(3000)) break;
            }
            if (q.Blocks.Count == 0)
            {
                Tell(Drive.Places.Length == 0 ? "Is computer par Google Drive nahi mila. Is window me 'Drive lagao' dabayein." : "Google Drive ki files me iske baare me kuch nahi mila." + (Drive.Left > 0 ? " " + Drive.Left + " file padhna abhi baaki hai, thodi der baad dobara poochhein." : " Naam ya number jaisa file me hai waisa likhein.") + Cloud.Hint);
                return false;
            }
            StringBuilder text = new StringBuilder();
            foreach (Block b in q.Blocks)
                if (b.Rows == null) text.Append(b.Text).Append('\n');
                else foreach (List<List<Run>> r in b.Rows) text.Append(string.Join("\t", r.ConvertAll<string>(Grid.Plain).ToArray())).Append('\n');
            q.Answer = text.ToString();
            open = q; next = 0;                                                 // it goes into the page at the next look
            return true;
        }

        /// <summary>Whether this AI can be asked. The user's own one needs its address first.</summary>
        bool Ready(Ai to)
        {
            if (to.Near)
            {
                if (to.Name == Ai.Computer && Local.Models.Length == 0) { Tell("Computer ka AI khol raha hoon..."); Local.Runs(); }
                if (Local.Model(to, S.Model, 5000) != "") return true;
                Tell(to.Name != Ai.Computer ? to.Name + " abhi chalu nahi hai, ya uska address galat hai." : Local.Getting ? "Model abhi download ho raha hai. Poora hone par dobara poochein." :
                    Local.Bare ? "Ollama chalu hai, par usme abhi koi model nahi hai. Page Setter me 'AI kholo' dabayein: ek model download ho jayega." : "Is computer par chalta hua AI nahi mila. Ollama ya LM Studio kholein. Abhi lagaya nahi hai to Page Setter me 'AI kholo' dabayein: Ollama (muft) ka page khulega. Tab tak ChatGPT, Claude ya Gemini chunein.");
                return false;
            }
            if (to.Home != "") return true;
            Tell("Pehle is window me apne AI app ka address likhein, phir dobara Ctrl+Alt+G dabayein."); Program.Signal("Show", true);
            return false;
        }

        /// <param name="read">The question stands in the page there.</param>
        void Ask(Here w, W place, Question q, bool read)
        {
            if (!Ready(q.To)) return;
            if (read && Unread(place, q)) return;
            Forget(w);
            q.Window = w.Window; q.Document = w.Doc.Str("FullName"); q.Cursor = w.Cursor;
            if (q.Mode == Mode.Chat) { Send(q); return; }                       // it stays in the small window: the page is left alone
            q.Ticket = DateTime.Now.ToString("HHmmssff");
            w.Doc.Obj("Bookmarks").Do("Add", Mark(q.Ticket), place);
            if (!Send(q)) Unmark(w.Doc, q.Ticket);
        }

        /// <summary>Opens the AI with the question. False when that did not work.</summary>
        bool Send(Question q)
        {
            Ai to = q.To;
            if (q.Read == null && q.Rows == null)
            {
                if (Ready(q.Window) != null) Not("Nahi kiya gaya.");
                q.Turn = new Turn(); q.Turn.Question = q; q.Turn.Asked = q.Order != null ? q.Text : q.Work != null && q.Work.Order != null ? q.Work.Label : q.Text;
                if (q.Mode == Mode.Chat) q.Past = Talk.Past(q.Window, to.Near ? 2000 : to.Direct ? 8000 : 250);
            }
            if (to.Name == Ai.Files ? !Look(q) : !Sent(q)) return false;
            if (q.Turn != null) { Talk.Add(q.Window, q.Turn); Raise(); }
            return true;
        }

        bool Sent(Question q)
        {
            Ai to = q.To;
            string because = "";                                                // why the website opens although the AI is asked directly else
            bool order = q.Read != null || q.Work != null && q.Work.Order != null || q.Order != null || q.Edits != null || q.Table != null;        // about text that is there already: no file has anything to do with it
            if (!order && Files.Length > 0) q.Files = Files;
            else if (!order && q.Rows == null && q.Work == null && S.Share)
            {
                string whole, mine = q.Data;
                q.Data = Search.For(q.Text, q.From, out whole);
                if (mine != null) q.Data = mine + q.Data;
                if (whole != null) q.Files = new string[] { whole };            // too much for a text: the file itself goes along
            }
            if (q.Files != null)
            {
                string gone = Array.Find(q.Files, delegate(string f) { return !File.Exists(f); });
                if (gone != null)
                {
                    Files = Array.FindAll<string>(q.Files, File.Exists);
                    Tell("File '" + Path.GetFileName(gone) + "' ab apni jagah par nahi hai, isliye hata di. Use phir se jodein, phir dobara Ctrl+Alt+G dabayein.");
                    return false;
                }
            }
            if (to.Direct)
            {
                because = (q.Files == null ? null : Opened(q)) ?? Beyond(q, order);
                if (because == null) return Straight(q);
                if (to.Near) { Tell(because); return false; }
                q.To = to = to.Site; because += " Isliye ChatGPT ki website khuli hai.\n";
            }
            bool same = q.Files != null && about == About(q) && Native.There(chat);       // that chat has these files already
            string link = q.Files == null && q.Data == null ? to.Page(q.Full) : null;       // with a link the question might go off before the files are there; and what stands in the user's files has no place in an address
            q.Given = same; pasted = 0;
            if ((link == null || !to.Fills) && !(q.Files == null || same ? Native.Copy(q.Full) : Native.Copy(q.Files))) { Tell("Sawal copy nahi hua, clipboard kisi aur program ke paas hai. Dobara Ctrl+Alt+G dabayein."); return false; }
            if (same) Native.Front(chat); else { about = null; if (!Start(to, link ?? to.Home)) return false; }
            clip = Native.ClipboardNumber;
            open = q; Guide = true;
            if (q.Files != null) Tell(because + (same ? "1. " + to.Name + " ki usi chat me Ctrl+V, phir Enter dabayein. File wahan pehle se hai.\n2. Jawab poora hone par uske neeche Copy dabayein." : Steps(q)));
            else if (q.Data != null) Tell(because + "1. " + to.Name + " me Ctrl+V, phir Enter dabayein. Sawal ke saath " + (q.From.Count == 0 ? q.Sheet == null ? "poora page" : "sheet ka data" : Named(q.From) + " ka data") + " jayega.\n2. Jawab poora hone par uske neeche Copy dabayein.");
            else Tell(because + "1. " + to.Name + " me " + (link == null ? "Ctrl+V, phir Enter dabayein." : to.Fills ? "Enter dabayein (agar sawal apne aap na jaye)." : "Enter dabayein. Sawal na dikhe to pehle Ctrl+V.") +
                "\n2. Jawab poora hone par uske neeche Copy dabayein.\n3. " + (q.Rows != null ? "Data table ke khali khano me apne aap bhar jayega." + Cloud.Hint : q.Read == null ? q.Mode == Mode.Chat ? "Jawab AI ke box me aa jayega." : q.Table != null ? "Kaam ki list AI ke box me aa jayegi." : "Jawab apne aap " + (q.Sheet == null ? "Word" : "Excel") + " me aa jayega." : "AI ke sujhaav galtiyon ki list me aa jayenge."));
            return true;
        }

        // ---------- an AI that is asked directly ----------
        /// <summary>Reads the files for it: their text, and the pictures of photos and scans when it can look at them. Returns why it cannot be asked about them, or null.</summary>
        string Opened(Question q)
        {
            bool near = q.To.Near;
            StringBuilder all = new StringBuilder(q.Data);
            List<string> names = new List<string>();
            int room = Photo.Room;
            foreach (string f in q.Files)
            {
                string name = Path.GetFileName(f), text = "";
                try
                {
                    if (Office.Can(f)) foreach (Page p in Office.Read(f, false)) text += (p.Name == "" ? "" : "\nSheet \"" + p.Name + "\":") + "\n" + p.Text;
                    if (text.Trim() == "" && !near)
                    {
                        Tell("'" + name + "' padh raha hoon...");
                        List<string> shown = Photo.Read(f);
                        int first = q.Photos.Count + 1, last = q.Photos.Count + shown.Count;
                        foreach (string s in shown) room -= s.Length;
                        text = shown.Count == 0 || last > Photo.Most || room < 0 ? "" : first == last ? "\n(It is picture " + last + ".)" : "\n(Its pages are pictures " + first + " to " + last + ".)";
                        if (text != "") q.Photos.AddRange(shown);
                    }
                }
                catch (Exception e) { Disk.Log(e); text = ""; }
                bool much = all.Length + text.Length > (near ? Local.Most : Account.Most);
                if (much || text.Trim() == "") return "'" + name + "' " + (!near ? "website par hi khul sakti hai." : much ? q.To.Name + " ke liye bahut badi hai. Sawal me naam ya ID likhein, ya ChatGPT, Claude ya Gemini chunein." :
                    "me aisa text nahi mila jo " + q.To.Name + " padh sake. Photo ya scan ke liye ChatGPT, Claude ya Gemini chunein.");
                all.Append("\n\nFile \"").Append(name).Append("\":").Append(text);
                names.Add(name);
            }
            foreach (string name in names) if (!q.From.Contains(name)) q.From.Add(name);
            q.Files = null; q.Data = all.ToString();
            return null;
        }

        // "in my Drive", but not a pen drive or a vaccination drive
        static readonly Regex cloud = new Regex(@"google\s*drive|गूगल\s*ड्राइव|(?<!\p{L})(?:my|our|the|meri|mere|mera|apni|apne|apna|hamari|hamare|मेरी|मेरे|अपनी|अपने|हमारी)\s+(?:drive(?!\p{L})|ड्राइव)|^\s*(?:drive\s+(?:se|me|mein|main|par|pe|ki|ke|ka)(?!\p{L})|ड्राइव\s)", RegexOptions.IgnoreCase);

        /// <summary>Why an AI that is asked directly cannot answer this, or null. ChatGPT can on its website: there it sees the user's Google Drive.</summary>
        static string Beyond(Question q, bool order)
        {
            bool near = q.To.Near;
            if (q.Full.Length > (near ? Local.Most : Account.Most)) return near ? "Itna lamba text " + q.To.Name + " ek baar me nahi padh sakta. Thoda hissa chunein, ya ChatGPT, Claude ya Gemini chunein." : "Itna lamba text website par hi jata hai.";
            if (near && q.Rows != null && q.Data == null) return q.To.Name + " Google Drive me nahi dekh sakta. 'File jodo' se wo Excel ya Word file jodein jisme yeh data hai, phir dobara dabayein." + Cloud.Hint;
            return !near && (q.Rows != null ? q.Data == null : !order && q.From.Count == 0 && cloud.IsMatch(q.Text)) ? "ChatGPT ko Google Drive website par hi dikhta hai." : null;
        }

        /// <summary>Asks it. The answer comes by itself, while the user goes on working.</summary>
        bool Straight(Question q)
        {
            string name = q.To.Name;
            bool free = q.Read == null && q.Rows == null && q.Edits == null && q.Table == null && q.Order == null && (q.Work == null || q.Work.Order == null);
            open = q; Guide = false;
            Tell(name + " soch raha hai. " + (q.To.Near ? "Pehla jawab der se aa sakta hai. " : "") + "Aap apna kaam karte rahein.");
            Reply.Progress so = delegate(string answer, bool ended)
            {
                if (open != q) return;
                if (!ended)
                {
                    if (q.Turn != null && q.Edits == null && q.Table == null) q.Turn.Answer = answer;
                    Tell(name + (answer == "" ? " web par dekh raha hai..." : " likh raha hai: " + answer.Split((char[])null, StringSplitOptions.RemoveEmptyEntries).Length + " shabd. Poora hote hi jawab apne aap aa jayega."));
                    return;
                }
                if (q.Read != null && !Checker.IsOpinion(answer) || q.Rows != null && Grid.Tables(answer, null).Count == 0 || q.Edits != null && !Edits.Is(answer) || q.Table != null && !Act.Is(answer)) q.Wrong = name + " ka jawab is kaam ka nahi nikla. Dobara koshish karein" + (q.To.Near ? ", ya bada model ya ChatGPT chunein." : ".");
                else q.Answer = answer;
                wake.Set();
            };
            Action<string> failed = delegate(string why) { q.Wrong = name + " ne jawab nahi diya: " + why; wake.Set(); };
            if (q.To.Near) Local.Ask(Local.Model(q.To, S.Model), q.Full, so, failed); else Account.Ask(S.GptModel, q.Full, q.Photos, free, so, failed);
            return true;
        }

        bool Start(Ai to, string address)
        {
            talk = null; Browser.Place = Rectangle.Empty;
            try { if (!to.Web || !Browser.Beside(Native.OfficeWindow(), address)) Ai.Open(address); return true; }
            catch (Exception e) { Disk.Log(e); Tell(to.Name + " nahi khula. Browser ya uska address dekh lein."); return false; }
        }

        // ---------- files ----------
        static string About(Question q) { return q.To.Name + "\n" + string.Join("\n", q.Files); }

        /// <summary>What the user has to do with the files, and then with the question.</summary>
        static string Steps(Question q)
        {
            return q.Given ? "1. File jud gayi? Ab Ctrl+V dabayein: sawal aayega.\n2. File chadhne par Enter dabayein.\n3. Jawab poora hone par uske neeche Copy dabayein." :
                "1. " + q.To.Name + " me Ctrl+V dabayein: file jud jayegi.\n2. Phir se Ctrl+V dabayein: ab sawal aayega.\n3. File chadhne par Enter dabayein.\n4. Jawab poora hone par uske neeche Copy dabayein.";
        }

        /// <summary>Sees what the user presses. When the files have been pasted in the AI, the question takes their place on the clipboard; the browser gets a second to read them.</summary>
        /// <returns>Whether something was pressed that Word or Excel is about to show.</returns>
        bool Watch()
        {
            int pressed = Native.Keys();
            bool here = (pressed & ~held) != 0 && Native.InFront;
            since |= pressed; held = pressed;
            if (here) soon = Time + 400;
            typed |= (pressed & 4) != 0 && Native.ExcelInFront;
            if (open == null || open.Files == null || open.Given) return here;
            if ((pressed & 2) != 0 && Native.Elsewhere() != IntPtr.Zero) pasted = Time;
            else if (pasted != 0 && Time - pasted > 1000) Turn(null);
            return here;
        }

        /// <summary>Puts the other one on the clipboard: the question after the files, or the files once more.</summary>
        public void Turn(Here w)
        {
            if (open == null || open.Files == null) return;
            if (!(open.Given ? Native.Copy(open.Files) : Native.Copy(open.Full))) { Tell("Copy nahi hua, clipboard kisi aur program ke paas hai. Neeche wala button dobara dabayein."); return; }
            if (open.Given && about != null) { about = null; Start(open.To, open.To.Home); }       // the old chat is not there any more
            open.Given = !open.Given; pasted = 0; clip = Native.ClipboardNumber;
            Tell(Steps(open));
        }

        static string Mark(string ticket) { return "PageSetter" + ticket; }

        static void Unmark(W doc, string ticket) { W all = doc.Obj("Bookmarks"); if (all.Yes("Exists", Mark(ticket))) all.Obj("Item", Mark(ticket)).Do("Delete"); }

        /// <summary>Stops waiting for the open question.</summary>
        public void Forget(Here w)
        {
            if (open == null) return;
            string ticket = open.Ticket;
            if (open.To.Direct) Reply.Stop();
            End(open, "Ruk gaya", "");
            open = null; Guide = false;
            Here there = ticket == null ? null : Here.With(Mark(ticket));       // one from Excel has none
            if (there != null) Unmark(there.Doc, ticket);
            Raise();
        }

        /// <summary>The user signs out of ChatGPT: what it was to answer directly does not come any more. An AI on this computer goes on.</summary>
        public void SignedOut(Here w) { if (open != null && open.To.Direct && !open.To.Near && open.Answer == null) Forget(w); }

        // ---------- answers ----------
        /// <summary>Takes the answer when the user presses Copy in the AI, also while Word is busy.</summary>
        void Copied()
        {
            uint n = Native.ClipboardNumber;
            if (n == clip) return;
            if (open != null && open.To.Direct) { clip = n; return; }           // what the user copies meanwhile has nothing to do with it
            string text = null, html = null;
            bool more = open == null && talk != null && Native.There(Browser.Window) && Native.Elsewhere() == Browser.Window;
            if ((open != null || more) && !Native.Clipboard(out text, out html)) return;       // another program holds it: next time
            clip = n;
            if (more && !(html ?? "").Contains("SourceURL:"))                   // with that it is a part of the page the user has selected; the Copy button gives none
            {
                Question q = new Question("", talk);
                if (!q.IsAnswer(text, html, Native.ClipboardOwner())) return;
                q.More = true; q.Answer = text; q.Html = html;
                if (Native.ExcelWindow() != IntPtr.Zero) q.Sheet = "";
                open = q;
                return;
            }
            if (open == null || !open.IsAnswer(text, html, Native.ClipboardOwner())) return;
            open.Answer = text; open.Html = html;
            if (open.Files != null) { chat = Native.Elsewhere(); about = About(open); }
        }

        /// <param name="w">Null when the open question is from Excel.</param>
        bool Answers(Here w)
        {
            if (open == null || w != null && open.Sheet != null) return false;
            if (open.Wrong != null) { string why = open.Wrong; End(open, why, ""); Forget(w); Tell(why); return true; }
            if (open.Answer != null && open.To.Direct && Environment.TickCount - Native.Input < 700) { next = 200; return false; }       // not between two letters of what the user is writing
            if (open.Answer != null && open.Mode == Mode.Chat) return Said(w);
            if (open.Answer != null) return w == null ? open.Table != null ? Planned() : Fill() : Put(w);
            if ((DateTime.UtcNow - open.Since).TotalMinutes > 20) { Forget(w); Tell("20 minute tak jawab nahi aaya. Sawal dobara poochhein."); }
            return false;
        }

        /// <summary>Puts the answer in its place, sets the page there and brings it to the front. When Word is not ready, the next look tries again.</summary>
        bool Put(Here w)
        {
            W.Patience = 30000;                                                 // an answer must not get lost
            string text = open.Answer, file = Disk.Temp(".docx"), problem = null;
            bool direct = open.To.Direct;                                       // then the user may be somewhere else by now, and is left there
            Here there = null;
            try
            {
                if (open.Read != null)
                {
                    int n = Checker.Advise(open.Read, text);
                    string name = open.To.Name;
                    Forget(w);
                    Tell(n == 0 ? name + " ko koi galti nahi mili." : name + " ke " + n + " sujhaav galtiyon ki list me aa gaye.");
                    if (!direct) w.Front();
                    return true;
                }
                List<List<string[]>> data = open.Rows == null ? null : Tables();
                if (data == null && open.Rows != null) return true;
                List<Block> blocks = Blocks();
                there = Here.With(Mark(open.Ticket));
                if (there == null && open.For != null && (there = Again(open)) == null) { open.Mode = Mode.Chat; return Said(w); }
                if (there != null && open.Edits != null) { Changes(there, false); Raise(); return true; }
                if (there == null && !open.More && !Here.Is(open.Document)) problem = "Sawal wala document band ho gaya";
                else if (blocks.Count > 0 && (data == null || there == null || !Fill(there, data))) Insert(there ?? w, there != null, blocks, file);
            }
            catch (NotNow) { throw; }
            catch (Exception e)                                                 // whatever it is, this answer must not stand in the way of all that comes after it
            {
                Disk.Log(e); next = 300;
                if (++tries < 3) return true;
                problem = "Word ne jawab nahi liya";
            }
            finally { Disk.Delete(file); }
            End(open, problem ?? "Page me aa gaya", text);
            tries = 0; if (problem == null && !direct) talk = open.To; open = null; Guide = false;
            if (problem != null)
            {
                string note = Path.Combine(Disk.Home, "jawab.txt");
                bool shown = Disk.Write(note, text.Replace("\r\n", "\n").Replace("\n", "\r\n"));
                try { if (shown) Process.Start(note); } catch (Win32Exception e) { Disk.Log(e); shown = false; }
                Tell(problem + (shown ? ", isliye jawab Notepad me khol diya. Wahan se copy karke Word me paste karein." : ". Jawab abhi copy kiya hua hai: Word me jahan chahiye wahan Ctrl+V dabayein."));
            }
            Raise();
            if (!direct) (there ?? w).Front();
            return true;
        }

        List<Block> Blocks() { return open.Blocks != null ? open.Blocks : open.Html == null || Answer.IsMarkdown(open.Answer) ? Answer.Markdown(open.Answer) : Answer.Html(open.Html); }

        /// <summary>The tables in the answer. Null when it has none: then the question goes on waiting.</summary>
        List<List<string[]>> Tables()
        {
            List<List<string[]>> all = Grid.Tables(open.Answer, open.Html);
            if (all.Count > 0) return all;
            open.Answer = null;
            Tell(open.To.Name + " ke is jawab me table nahi hai. Usse kahein ki file dekhkar wahi table bhar kar de, phir us jawab ke neeche Copy dabayein.");
            return null;
        }

        /// <summary>Puts data from an answer into the empty cells of the table it was asked for. False when there is no table any more.</summary>
        bool Fill(Here w, List<List<string[]>> data)
        {
            W tables = w.Doc.Obj("Bookmarks").Obj("Item", Mark(open.Ticket)).Obj("Range").Obj("Tables");
            if (tables.Int("Count") == 0) return false;
            W table = tables.Obj("Item", 1);
            Grid g = new Grid(Grid.Read(table));
            List<KeyValuePair<Cell, string>> all = g.Fill(data, open.Rows);
            Write(w, table, all);
            Unmark(w.Doc, open.Ticket);
            w.Seen.Asked.AddRange(open.Rows);
            Filled(g, all.Count, g.Open(w.Seen.Asked).Count, " Ek baar asli file se milaan kar lein.");
            return true;
        }

        /// <summary>Puts values into the empty cells of a table, and sets it.</summary>
        void Write(Here w, W table, List<KeyValuePair<Cell, string>> all)
        {
            Setter.Editable(w.Doc);
            Seen d = Known(w);
            Setter s = By(w);
            int size = d.End;
            s.Together(true, delegate
            {
                foreach (KeyValuePair<Cell, string> x in all)
                {
                    size += x.Value.Length - x.Key.Size;                        // blanks may have stood there
                    (x.Key.At ?? table.Obj("Cell", x.Key.Row, x.Key.Column)).Obj("Range").Set("Text", x.Value);
                }
                if (all.Count > 0 && S.Auto && d.Ours && Barred(w.Doc, d) == null) s.TableAt(table, false);
            });
            Cursor(w);
            Remember(w, d, size);
        }

        /// <summary>Tells what has come of the answer for a table.</summary>
        /// <param name="left">The rows that have not been asked for yet.</param>
        void Filled(Grid g, int n, int left, string last)
        {
            Tell(open.To.Name + (n == 0 ? " ke jawab me in khano ka data nahi mila." : " ke jawab se table me " + n + " khane bhar gaye.") + List(" Yeh nahi mile", g.Missing) + List(" Inke do alag data mile, isliye khali chhode", g.Doubt) +
                (left > 0 ? " Baaki " + left + " row ke liye phir 'Table me data bharo' dabayein." : "") + (n > 0 ? last : ""));
        }

        static string List(string before, List<string> what)
        {
            bool many = what.Count > 4;
            return what.Count == 0 ? "" : before + (many ? " (kul " + what.Count + "): " : ": ") + string.Join(", ", what.GetRange(0, many ? 4 : what.Count).ToArray()) + (many ? "..." : ".");
        }

        /// <summary>What is known about the document of an answer. It need not be the one in front.</summary>
        Seen Known(Here w)
        {
            string name = w.Doc.Str("FullName");
            Seen d = seen.Find(delegate(Seen x) { return x.Name == name; });
            if (d == null) { d = new Seen(); d.Name = name; d.Window = w.Window; d.End = w.Doc.Obj("Content").Int("End"); Follow(w.Doc, d); seen.Add(d); }
            return w.Seen = d;
        }

        /// <summary>Where the user is in that document.</summary>
        static void Cursor(Here w) { w.Sel = w.Doc.Obj("ActiveWindow").Obj("Selection"); w.Cursor = w.Sel.Int("StoryType") == 1 ? w.Sel.Int("Start") : -1; }

        static readonly Regex number = new Regex(@"^\s*(?:[-*+•]|\d{1,4}[.)])\s+");

        /// <summary>The answer as other words for a text: a line for each of its lines that is not empty, without what some AIs put around them. Null when they are not as many, or something else.</summary>
        List<string> Lines(string text)
        {
            string[] was = Array.FindAll(text.Split('\r', '\n'), delegate(string x) { return x.Trim() != ""; });
            List<string> lines = Reader.Lines(open.Answer.Replace("\r\n", "\r").Replace('\n', '\r'));
            lines.RemoveAll(delegate(string x) { return x.Trim() == ""; });
            if (lines.Count == was.Length + 1 && lines[0].TrimEnd().EndsWith(":")) lines.RemoveAt(0);       // "Here is the corrected text:"
            if (lines.Count != was.Length) return null;
            for (int i = 0; i < was.Length; i++)
            {
                string line = lines[i] = lines[i].Trim();
                if (line == was[i].Trim()) continue;                            // left as it is: no star or bracket in it means anything
                if (Regex.IsMatch(line, "^[\"“].*[\"”]$") && !Regex.IsMatch(was[i], "^\\s*[\"“]")) line = line.Substring(1, line.Length - 2);
                string[] parts = line.Split('\t');
                for (int p = 0; p < parts.Length; p++)
                {
                    if (parts[p].Trim() == "") continue;
                    List<Block> b = Answer.Markdown(parts[p]);
                    if (b.Count != 1 || b[0].Rows != null) return null;
                    parts[p] = (b[0].Kind == "li" && number.IsMatch(was[i]) ? number.Match(parts[p]).Value : "") + b[0].Text;
                }
                lines[i] = string.Join("\t", parts);
            }
            return lines;
        }

        /// <summary>That for the cells of Excel, by rows: each comes beside its own. Null when the answer is not of that kind.</summary>
        List<string[]> Beside()
        {
            List<string> lines = open.Work != null && open.Work.Instead ? Lines(open.Old) : null;
            if (lines == null) return null;
            List<string[]> all = new List<string[]>();
            if (!open.Cells) { all.Add(new string[] { string.Join("\n", lines.ToArray()) }); return all; }
            int i = 0;
            foreach (string old in open.Old.Split('\n'))
            {
                string[] now = old == "" ? new string[] { "" } : (old.Substring(0, old.Length - old.TrimStart('\t').Length) + lines[i++]).Split('\t');       // with the empty cells at its beginning
                if (now.Length != old.Split('\t').Length) return null;
                all.Add(now);
            }
            return all;
        }

        /// <summary>The paragraphs of a text that the answer is to take the place of, from the last to the first, each with its new words. Null when that is not to be, or not that simple: then the answer goes below, and nothing of the user's gets lost.</summary>
        List<KeyValuePair<W, string>> Over(W doc, W r)
        {
            if (open.Work == null || !open.Work.Instead) return null;
            string now = r.Str("Text");
            if (Plain(r) != open.Old || Regex.IsMatch(now, @"[\x00-\x08\x0B\x0C\x0E-\x1F]") || Setter.Drawn(r) + r.Obj("Fields").Int("Count") > 0) return null;       // changed meanwhile, or with a picture, a link or a line break in it
            List<string> lines = Lines(now);
            if (lines == null) return null;
            List<KeyValuePair<W, string>> all = new List<KeyValuePair<W, string>>();
            int at = r.Int("Start"), i = 0;
            foreach (string old in now.Split('\r'))
            {
                if (old.Trim() != "") all.Insert(0, new KeyValuePair<W, string>(doc.Obj("Range", at, at + old.Length), lines[i++]));
                at += old.Length + 1;
            }
            return all;
        }

        /// <param name="marked">Whether the place for this answer is still there. If not, it goes to the cursor.</param>
        void Insert(Here w, bool marked, List<Block> blocks, string file)
        {
            W doc = w.Doc, r = marked ? doc.Obj("Bookmarks").Obj("Item", Mark(open.Ticket)).Obj("Range") : w.Cursor >= 0 ? w.Sel.Obj("Range") : doc.Obj("Content");
            Setter.Editable(doc);
            Made made = Before(w, open, r);                                     // first of all: whatever the user writes from here on shows in the length of the text
            W p = r.Obj("Paragraphs").Obj("First").Obj("Range");
            bool asked = Question.In(Line(p), S) != null;
            if (!asked) p = r.Obj("Paragraphs").Obj("Last").Obj("Range");
            int a = p.Int("Start"), z = p.Int("End");
            string line = Line(p), all = made.Before.Trim();
            bool instead = asked || line == "";                                 // the line with the question makes room for the answer; any other text stays, with the answer below it
            List<KeyValuePair<W, string>> over = marked ? Over(doc, r) : null;  // text that gets others words in its place
            bool cell = over != null && r.Yes("Information", 12);                // text in a table is set with its table
            if (over != null) { a = r.Int("Start"); z = r.Int("End"); instead = false; }
            else Answer.Docx(blocks, file, S, all == "" || asked && all == line, instead && a > 0 && doc.Obj("Range", a - 1, a).Yes("Information", 12));

            Seen d = Known(w);
            string why = S.Auto ? Barred(doc, d) : null, now = null;
            bool set = S.Auto && why == null, came = false;
            if (set && !d.Ours) d.Headless = Headless(doc);
            Cursor(w);
            int to = 0, top = a;
            bool stay = open.To.Direct && !instead && w.Cursor >= 0 && w.Sel.Int("Start") != open.Cursor && w.Sel.Int("End") < z;       // the user has gone on writing in that very line, or above it
            Setter s = By(w);
            try
            {
                Setter.Work put = delegate
                {
                    int before = made.Size;
                    s.Begin(before);
                    if (over != null)
                    {
                        foreach (KeyValuePair<W, string> x in over) { Edits.Reword(doc, x.Key, x.Value); came = true; }
                        to = z + 1;
                    }
                    else
                    {
                        W at = doc.Obj("Range", instead ? a : z - 1, z - 1);    // Word takes it along with whatever is written above it from now on
                        if (!instead)
                        {
                            at.Do("InsertAfter", "\r"); at.Do("Collapse", 0);
                            a = at.Int("Start");
                            if (at.Obj("Paragraphs").Obj("First").Obj("Range").Str("Text").Trim('\r', '\a') != "") { doc.Obj("Range", a - 1, a).Do("Delete"); throw new Moved(); }       // a letter was typed at that very moment, and is behind the new mark: once more
                            if (stay && w.Sel.Int("End") >= a) w.Sel.Do("SetRange", Math.Min(w.Sel.Int("Start"), a - 1), a - 1);       // the cursor stays in the line of the user, not behind the answer
                        }
                        else if (z - 1 > a) at.Do("Delete");
                        before = doc.Obj("Content").Int("End"); a = at.Int("Start"); to = a + 1;       // in this order: a letter that comes in between must not leave the end of the answer out
                        at.Do("InsertFile", file);
                    }
                    came = true;                                                // whatever goes wrong from here on, it must not come in a second time
                    s.Begin(0);                                                 // Word has opened that file, which may have ended the step
                    int size = doc.Obj("Content").Int("End");
                    to += size - before;
                    Unmark(doc, open.Ticket);
                    Cursor(w);
                    d.End = size;
                    if (set && !d.Ours) { Whole(w, false); return; }
                    if (over != null && (cell || !set)) { d.From = -1; Remember(w, d, size); return; }
                    top = Up(doc, top, false);
                    if (!set) s.Tidy(a, to, w.Cursor);
                    else { s.Part(top, to, w.Cursor, false); if (instead) s.Above(top); }
                    if (doc.Obj("Content").Int("End") != size - s.Removed) throw new Moved();       // the user has written above it meanwhile, so a line at its end may have been missed: again at the next quiet moment
                    d.From = -1; d.Pasted = false;
                    Remember(w, d, size - s.Removed);
                };
                s.Together(true, delegate { put(); now = doc.Obj("Content").Str("Text"); });        // one Ctrl+Z takes back the answer and the setting of it, and brings the question back
            }
            catch (Exception e)
            {
                if (!came || e is WordGone || e is WordShut) throw;
                if (!(e is NotNow)) Disk.Log(e);                                // else the user went on typing, or opened a dialog. The page is set at the next quiet moment
                if (set) { d.All = !d.Ours; d.From = a; d.To = to; d.Pasted = true; d.Quiet = 0; }
            }
            Keep(made, open, now);
            if (over != null) { Tell(open.To.Name + " ka likha hua us text ki jagah aa gaya. Pasand na aaye to Word me Ctrl+Z dabayein."); return; }
            if (marked && open.Work != null && open.Work.Instead) { Tell(open.To.Name + " ka likha hua aapke text ke neeche aa gaya. Paragraph alag bane hain, isliye purana text nahi badla: dekhkar khud hata dein."); return; }
            Tell(open.To.Name + " ka jawab Word me aa gaya" + (set ? " aur page set ho gaya." : why == null ? "." : ". " + why + ", isliye page apne aap set nahi hua.") + Source(open));
        }

        // ---------- the window beside the page ----------
        static void End(Question q, string note, string answer) { if (q.Turn == null || q.Turn.Ended) return; q.Turn.Answer = answer; q.Turn.Note = note; q.Turn.Ended = true; }

        /// <summary>The answer stays in that window.</summary>
        bool Said(Here w)
        {
            Question q = open;
            End(q, q.Note, q.Answer);
            last = null;
            if (w != null && q.Ticket != null) { Here there = Here.With(Mark(q.Ticket)); if (there != null) Unmark(there.Doc, q.Ticket); }
            bool direct = q.To.Direct;
            if (!direct) talk = null;                                           // nothing more from this chat goes into the page
            open = null; Guide = false; tries = 0;
            Tell(q.For != null ? "Aap page me uske baad likh chuke hain, isliye naya jawab yahan hai. 'Page me daalo' dabayein." : q.To.Name + " ka jawab yahan aa gaya. File me kuch nahi badla.");
            if (!direct) Native.Front(q.Window);
            return true;
        }

        /// <summary>Notes how the document is, right before an answer comes into it.</summary>
        /// <param name="at">The place for it, or null when that is the whole document.</param>
        static Made Before(Here w, Question q, W at)
        {
            Made m = q.For ?? new Made();
            W all = w.Doc.Obj("Content");
            if (q.Document == null) q.Document = w.Doc.Str("FullName");         // one more answer from the same chat
            m.Question = m.Question ?? q; m.Window = w.Window; m.Size = all.Int("End"); m.Before = all.Str("Text"); m.Start = at == null ? 0 : at.Int("Start"); m.End = at == null ? 0 : at.Int("End"); m.Ticket = q.Ticket;
            return m;
        }

        /// <summary>Remembers an answer that has just come into the page, so that the user can still change it or take it back.</summary>
        /// <param name="now">The text of the document right after it. Null when the user went on writing meanwhile: what they write must not be taken back with it.</param>
        void Keep(Made m, Question q, string now)
        {
            if (q.For == null || q.Version < 0) { m.Versions.Add(new KeyValuePair<string, string>(q.Answer, q.Html)); m.At = m.Versions.Count - 1; } else m.At = q.Version;
            m.After = now;
            last = now == null ? null : m;
        }

        /// <summary>Makes the document what it was before that answer. Null when the user has written there since then, or has closed it: then nothing is changed.</summary>
        Here Undone(Made m)
        {
            Here w = Here.Named(m.Question.Document, m.Window);
            if (w == null) return null;
            W doc = w.Doc;
            string now = doc.Obj("Content").Str("Text");
            if (now != m.Before)                                                // else it was done already, with Ctrl+Z
            {
                if (now != m.After) return null;
                Setter.Editable(doc);
                int n = 0, most = w.App.Has("UndoRecord") ? 12 : 900;           // Word 2007 has a step for every single change
                bool back = false;
                for (; !back && n < most && doc.Yes("Undo", 1); n++) { W all = doc.Obj("Content"); back = all.Int("End") == m.Size && all.Str("Text") == m.Before; }
                if (!back) { if (n > 0) doc.Do("Redo", n); return null; }
            }
            if (m.Ticket != null) Unmark(doc, m.Ticket);                        // it has come back with the text
            Seen d = Known(w);
            Cursor(w);
            d.Ours &= Setter.Normal(doc) == d.Style;
            d.Whole = d.All = d.Pasted = d.Typing = d.Drawn = false; d.From = -1;
            d.End = doc.Obj("Content").Int("End");
            Remember(w, d, d.End);
            return w;
        }

        /// <summary>Makes room for another version of an answer: the old one goes, and its place is marked for the new one.</summary>
        Here Again(Question q)
        {
            Here w = Undone(q.For);
            if (w != null) w.Doc.Obj("Bookmarks").Do("Add", Mark(q.Ticket), w.Doc.Obj("Range", q.For.Start, q.For.End));
            return w;
        }

        /// <summary>Takes the last answer back.</summary>
        public void Drop(Here w)
        {
            if (w == null)
            {
                W.Patience = 10000;
                int n = acts.Count, done = 0;
                for (int i = acts.Count - 1; i >= 0; i--) if (Excel.Undo(acts[i])) done++;
                acts.Clear(); Acted = false;
                Tell(done + " kaam wapas le liya." + (done < n ? " " + (n - done) + " nahi: wahan aap uske baad kuch badal chuke hain. Na chahiye to Excel me khud hata dein." : ""));
                return;
            }
            Made m = last;
            if (m == null) return;
            last = null;
            Tell(Undone(m) != null ? "Jawab hata diya. Page pehle jaisa hai." : "Aap uske baad likh chuke hain, isliye apne aap nahi hataya. Word me Ctrl+Z dabayein, ya text khud hata dein.");
        }

        /// <summary>The user is content with the last answer, or does not want what is planned.</summary>
        public void Accept() { last = null; Not("Nahi kiya gaya."); Acted = false; Raise(); }

        /// <summary>The changes that wait for a yes are not made. What stands about them beside the page says so.</summary>
        void Not(string why)
        {
            Question q = ready;
            ready = null;
            if (q != null) q.Turn.Note = q.Turn.Note.Substring(0, q.Turn.Note.LastIndexOf('\n') + 1) + why;
        }

        /// <summary>Asks for another version of the last answer.</summary>
        /// <param name="wish">What is to be different, in the user's words or an order from here; null for just another one.</param>
        public void Improve(string wish, string label)
        {
            Made m = last;
            if (m == null || m.Versions.Count == 0) return;
            Question q = new Question(label, m.Question.To.Now(S));
            q.Draft = m.Versions[m.At].Key; q.Work = m.Question.Work != null && m.Question.Work.Instead ? m.Question.Work : null; q.Old = m.Question.Old;
            q.Order = wish == null ? "Below is a text you wrote. Write another version of it: the same facts, but other words and another structure." : "Below is a text you wrote. Change it as I ask: " + wish;
            q.Order += q.Work != null ? " One line for each paragraph, as many as there are now." : "";
            q.For = m; q.Window = m.Window; q.Document = m.Question.Document;
            Do(delegate(Here w) { if (!Ready(q.To)) return; Forget(w); q.Ticket = DateTime.Now.ToString("HHmmssff"); Send(q); });
        }

        /// <summary>Shows the version before or after the one in the page.</summary>
        public void Flip(int by)
        {
            Do(delegate(Here w)
            {
                Made m = last;
                if (m == null || w == null || m.At + by < 0 || m.At + by >= m.Versions.Count) return;
                Question q = new Question(m.Question.Text, m.Question.To);
                q.For = m; q.Version = m.At + by; q.Work = m.Question.Work; q.Old = m.Question.Old; q.Document = m.Question.Document; q.Window = m.Window; q.Ticket = DateTime.Now.ToString("HHmmssff");
                q.Answer = m.Versions[q.Version].Key; q.Html = m.Versions[q.Version].Value;
                Here there = Again(q);
                if (there == null) { Tell("Aap page me uske baad likh chuke hain, isliye version nahi badla."); return; }
                In(there, q, true);
                Tell("Version " + (m.At + 1) + " / " + m.Versions.Count + " page me hai.");
            });
        }

        /// <summary>Puts an answer that is here already into the page.</summary>
        void In(Here w, Question q, bool marked)
        {
            Question old = open;
            string file = Disk.Temp(".docx");
            open = q;
            try { Insert(w, marked, Blocks(), file); }
            finally { open = old; Disk.Delete(file); }
        }

        volatile Turn chosen;                                                   // the answer that is to go into the page

        /// <summary>Puts an answer from the window beside the page to where the cursor is.</summary>
        public void Take(Turn t) { chosen = t; Do(Place); }

        void Place(Here w)
        {
            Question said = chosen.Question, q = new Question(said.Text, said.To);
            q.Answer = chosen.Answer; q.Html = said.Html; q.Blocks = said.Blocks;
            if (w == null)
            {
                Excel x = Excel.Marked();
                if (x == null) { Tell("Excel me us khane par click karein jahan jawab chahiye."); return; }
                q.Sheet = x.Place; q.Typed = x.Text; q.Area = x.Area;
                Question old = open;
                string why = x.Shut;
                open = q;
                try { if (why == null) why = x.Answer(q, Blocks(), null, S); } finally { open = old; }
                Tell(why ?? "Jawab sheet me aa gaya: " + q.Spot.Replace("$", "") + ". Naye khane chune hue hain, na chahiye to Delete dabayein.");
                return;
            }
            if (w.Cursor < 0) { Tell("Pehle page ke text me click karein, header ya text box me nahi: jawab wahin aayega."); return; }
            q.Document = w.Name; q.Window = w.Window;
            In(w, q, false);
            Tell("Jawab page me aa gaya.");
        }

        // ---------- the AI changes the file itself ----------
        /// <summary>Makes the changes in the answer to the open question. With others in the document only when the user has seen them.</summary>
        /// <param name="agreed">The user has agreed.</param>
        void Changes(Here w, bool agreed)
        {
            Question q = open;
            W doc = w.Doc;
            Setter.Editable(doc);
            bool shared = false;
            try
            {
                W together = doc.Obj("CoAuthoring"), authors = together == null ? null : together.Obj("Authors");
                if (authors != null) foreach (W a in authors.Each()) shared |= !a.Yes("IsMe");
            }
            catch (WordError) { }                                               // a file on this computer only
            if (!q.To.Direct) talk = null;
            if (shared && !agreed)
            {
                q.Edits.Do(doc, q.Answer, null, S, false);
                Unmark(doc, q.Ticket);
                End(q, List(q.Edits) + "\nIs file me aur log bhi hain. 'Badlaav karo' dabane par hi page badlega.", q.Answer);
                ready = q.Edits.Done.Count > 0 ? q : null; open = null; Guide = false;
                Tell(q.To.Name + " ne badlaav bataye hain. Dekhkar 'Badlaav karo' dabayein.");
                w.Front();
                return;
            }
            Seen d = Known(w);
            string why = S.Auto ? Barred(doc, d) : null, now = null;
            Made made = Before(w, q, null);
            Setter s = By(w);
            bool came = false, set = S.Auto && why == null;
            if (set && !d.Ours) d.Headless = Headless(doc);
            try
            {
                Setter.Work put = delegate
                {
                    Unmark(doc, q.Ticket);
                    came = true;                                                // whatever goes wrong from here on: it must not be done twice
                    q.Edits.Do(doc, q.Answer, s, S, set);
                    int size = doc.Obj("Content").Int("End");
                    Cursor(w);
                    d.End = size; d.From = -1; d.Pasted = false;
                    if (q.Edits.Done.Count > 0 && set)
                    {
                        if (!d.Ours) { Whole(w, false); return; }
                        s.Part(Up(doc, q.Edits.Low, false), size - q.Edits.Tail, w.Cursor, false);
                        size -= s.Removed;
                    }
                    Remember(w, d, size);
                };
                s.Together(true, delegate { put(); now = doc.Obj("Content").Str("Text"); });
            }
            catch (Exception e) { if (!came || e is WordGone || e is WordShut) throw; if (!(e is NotNow)) Disk.Log(e); }
            open = null; Guide = false; tries = 0;
            int n = q.Edits.Done.Count;
            End(q, n == 0 ? "Kuch badalne ki zaroorat nahi mili." : List(q.Edits), q.Answer);
            if (n > 0) { Keep(made, q, now); made.Versions.Clear(); }           // it can be taken back, but there is only this one
            Tell(q.To.Name + (n == 0 ? " ko kuch badalne layak nahi mila." : " ne page me " + n + " badlaav kiye. Pasand na aaye to " + (last != null ? "'Hatao'" : "Word me Ctrl+Z") + " dabayein.") + (q.Edits.Left > 0 ? " " + q.Edits.Left + " badlaav nahi hue: wahan ka text badal chuka hai ya Word use badalne nahi deta." : ""));
            if (!q.To.Direct && !(agreed && Native.InFront && Native.FrontWindow != w.Window)) w.Front();       // after "Badlaav karo" the user may have gone on to another file
        }

        static string List(Edits e) { return string.Join("\n", e.Done.GetRange(0, Math.Min(30, e.Done.Count)).ToArray()) + (e.Done.Count > 30 ? "\naur " + (e.Done.Count - 30) : ""); }

        /// <summary>Shows what the AI would do in the sheet, or its answer when there is nothing to do.</summary>
        bool Planned()
        {
            Question q = open;
            List<Act> all = Act.Read(q.Answer);
            bool work = all.Exists(delegate(Act a) { return a.Kind != "TEXT"; });
            if (work) all.RemoveAll(delegate(Act a) { return a.Kind == "TEXT"; });
            string text = string.Join("\n", all.ConvertAll<string>(delegate(Act a) { return a.Says; }).ToArray());
            End(q, work ? "'Sheet me karo' dabane par hoga." : q.Note, text);
            ready = work ? q : null; open = null; Guide = false; tries = 0;
            Tell(work ? "Yeh kaam taiyar hai. Dekhkar 'Sheet me karo' dabayein." : q.To.Name + " ka jawab yahan aa gaya.");
            if (!q.To.Direct) { talk = null; Native.Front(q.Window); }
            return true;
        }

        /// <summary>The user has said yes to what the AI wants to change.</summary>
        public void Apply(Here w)
        {
            Question q = ready;
            if (q == null) return;
            if (q.Table == null)
            {
                Here there = Here.Named(q.Document, q.Window);
                if (there == null) { Not("Nahi hua: document band ho gaya."); Tell("Wo document band ho gaya."); return; }
                Question old = open;
                open = q; q.Turn.Ended = false;
                try { Changes(there, true); } finally { if (open == q) open = null; open = open ?? old; }
                ready = null;
                return;
            }
            Excel x = Excel.At(q.Sheet);
            if (x == null) { Not("Nahi hua: file band ho gayi."); Tell("Wo Excel file ab khuli nahi hai."); return; }
            if (x.Shut != null) { Tell(x.Shut); return; }
            x = x.Rowed();
            if (x.Frame != q.Frame) { Not("Nahi hua: table badal gayi thi."); Tell("Table is beech badal gayi hai, isliye kuch nahi kiya. Dobara poochhein."); return; }        // the formulas would look at other cells
            W.Patience = 10000;                                                 // from here on it is not done again: not only a part of it
            ready = null; acts.Clear();
            int done = 0;
            string not = "";
            List<Act> all = Act.Read(q.Answer), after = all.FindAll(delegate(Act a) { return a.Kind == "FILTER"; });
            all.RemoveAll(delegate(Act a) { return a.Kind == "TEXT" || a.Kind == "FILTER"; });
            all.AddRange(after);                                                // rows that are hidden would not be sorted, or not get a formula
            foreach (Act a in all)
            {
                string why;
                try { why = x.Do(a); }
                catch (WordBusy) { why = "Excel busy tha"; }
                catch (WordError e) { Disk.Log(e); why = "Excel ne mana kiya"; }
                if (why != null) { not += "\nNahi hua: " + a.Says + ": " + why; continue; }
                done++;
                if (a.Back != null) acts.Add(a); else not += "\n" + a.Says + ": ho gaya, par 'Hatao' se wapas nahi hoga";
            }
            Acted = acts.Count > 0;
            q.Turn.Note = done + " kaam ho gaya." + not;
            Tell(q.Turn.Note + (Acted ? "\nNa chahiye to 'Hatao' dabayein." : ""));
        }
    }
}
