// The small window, and the ways to start the program:
//   PageSetter.exe         the window; it stays joined to Word and Excel ("quiet": only the small icon next to the clock, "again": the same once the one that fell is gone)
//   PageSetter.exe remove  takes the program off the computer, after asking the user
// and for the setup and RUN-ALL.bat:
//   PageSetter.exe quit    closes the running one, so that it can be replaced
//   PageSetter.exe new     puts it on the desktop, into the start menu and on Windows' list of apps
//   PageSetter.exe always  lets it start together with the computer; "always off": no longer
//   PageSetter.exe ai      opens the page of the AI chosen in the window
//   PageSetter.exe read    gives the text of a file, for Page Setter itself (Filter.cs)
//   PageSetter.exe word    opens Word with an empty page, or brings the open one to the front; the exit code is 1 when there is no Word, 2 when Page Setter does not run
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Page Setter")]
[assembly: AssemblyProduct("Page Setter")]
[assembly: AssemblyVersion("8.0.0.0")]

namespace PageSetter
{
    static class Program
    {
        public static readonly string Exe = Assembly.GetExecutingAssembly().Location, Version = Assembly.GetExecutingAssembly().GetName().Version.ToString(2), Name = "Page Setter " + Version;

        static readonly string[] links = { Link(Environment.SpecialFolder.DesktopDirectory), Link(Environment.SpecialFolder.Programs) };
        const string Windows = @"Software\Microsoft\Windows\CurrentVersion\", Run = Windows + "Run", Apps = Windows + @"Uninstall\PageSetter";

        delegate bool Known();

        static string Link(Environment.SpecialFolder place) { return Path.Combine(Environment.GetFolderPath(place), "Page Setter.lnk"); }

        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

        /// <summary>Tells the running one something, or only asks whether there is one. False when there is none that we may talk to.</summary>
        public static bool Signal(string name, bool tell)
        {
            try { using (EventWaitHandle e = EventWaitHandle.OpenExisting("PageSetter." + name)) { if (tell) e.Set(); return true; } }
            catch (WaitHandleCannotBeOpenedException) { return false; }
            catch (UnauthorizedAccessException) { return false; }               // it was started as administrator, and we were not
        }

        /// <summary>Waits until something is so, 15 seconds at most.</summary>
        static bool Wait(Known known) { for (int i = 0; i < 300; i++) { if (known()) return true; Thread.Sleep(50); } return false; }

        /// <summary>Opens the page of the chosen AI, as it is, to log in or look around. False when there is none or it does not open.</summary>
        public static bool OpenAi()
        {
            string home = Ai.Chosen(Standard.Load()).Home;
            try { if (home != "") Ai.Open(home); return home != ""; }
            catch (Exception e) { Disk.Log(e); return false; }
        }

        /// <summary>Whether Word is running does not tell: Microsoft 365 loads it in advance, without a window. "/w" is a new page, also where Word would show its start screen.</summary>
        static int OpenWord()
        {
            if (!Wait(delegate { return Signal("Show", false); })) return 2;    // something on this computer keeps Page Setter from running
            if (Native.WordWindow() != IntPtr.Zero) Thread.Sleep(1500);         // the browser with the AI is just opening, and Word is to be before it
            else try { Process.Start("winword.exe", "/w"); } catch (Win32Exception) { return 1; }
            if (Wait(delegate { return Native.WordWindow() != IntPtr.Zero; })) Native.Front(Native.WordWindow());
            return 0;
        }

        // ---------- its place on the computer ----------
        /// <summary>Whether it starts together with the computer. With a value, that is changed first; Windows may refuse it where an office rules the computer.</summary>
        public static bool Always(bool? on)
        {
            try
            {
                using (RegistryKey k = on == null ? Registry.CurrentUser.OpenSubKey(Run) : Registry.CurrentUser.CreateSubKey(Run))
                {
                    if (on == true) k.SetValue("PageSetter", "\"" + Exe + "\" quiet");
                    if (on == false) k.DeleteValue("PageSetter", false);
                    return k != null && k.GetValue("PageSetter") != null;
                }
            }
            catch (Exception e)
            {
                if (!Disk.Wrong(e)) throw;
                Disk.Log(e);
                return on == false;
            }
        }

        /// <summary>Puts it on Windows' list of apps, where it can be removed, on the desktop and into the start menu.</summary>
        static void Settle()
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Apps))
                {
                    k.SetValue("DisplayName", "Page Setter"); k.SetValue("DisplayVersion", Version); k.SetValue("DisplayIcon", Exe);
                    k.SetValue("UninstallString", "\"" + Exe + "\" remove"); k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1);
                }
                foreach (string link in links)
                {
                    if (File.Exists(link)) continue;
                    W made = new W(Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")), null).Obj("CreateShortcut", link);
                    made.Set("TargetPath", Exe);
                    made.Do("Save");
                }
            }
            catch (Exception e) { Disk.Log(e); }                                // only a convenience
            finally { W.ReleaseAll(); }
        }

        /// <summary>Takes it off the computer. The user's templates and the copies of documents stay where they are.</summary>
        static void Remove()
        {
            if (MessageBox.Show("Page Setter ko is computer se hatayein?\nAapke Word document, template aur purani copies nahi hatengi.", Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            Wait(delegate { return !Signal("Quit", true); });
            Account.End();
            Always(false);
            Registry.CurrentUser.DeleteSubKey(Apps, false);
            foreach (string link in links) Disk.Delete(link);
            if (Directory.Exists(Disk.Home)) foreach (string f in Directory.GetFiles(Disk.Home)) if (!f.EndsWith("\\" + Path.GetFileName(Exe), StringComparison.OrdinalIgnoreCase)) Disk.Delete(f);
            // it cannot delete itself while it runs, so that is done as soon as it has ended; the folder goes when nothing is left in it
            ProcessStartInfo i = new ProcessStartInfo("cmd.exe", "/c (for /l %i in (1,1,20) do if exist \"" + Exe + "\" (ping -n 2 127.0.0.1 >nul & del \"" + Exe + "\")) & rd /s /q \"" + Path.Combine(Disk.Home, "new") + "\" \"" + Cloud.Home + "\" & rd \"" + Disk.Home + "\"");
            i.UseShellExecute = false; i.CreateNoWindow = true; i.WorkingDirectory = Environment.SystemDirectory;
            Process.Start(i);
        }

        // ---------- the program ----------
        [STAThread]
        static int Main(string[] args)
        {
            string how = args.Length > 0 ? args[0] : "";
            if (how == "read" && args.Length > 2) return Filter.Read(args[1], args[2]);
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (how == "word") return OpenWord();
            if (how == "ai") { if (!Ai.Chosen(Standard.Load()).Near) OpenAi(); }        // else there is no page: the window tells whether it is running
            else if (how == "remove") Remove();
            else if (how == "quit") Wait(delegate { return !Signal("Quit", true); });
            else if (how == "new") Settle();
            else if (how == "always") Always(args.Length < 2);
            else
            {
                if (how == "again") Wait(delegate { return !Signal("Quit", false); });
                Stay(how == "quiet" || how == "again");
            }
            return 0;
        }

        /// <summary>The window, until the user closes the program. When it is running already, that one shows its window; one that is just ending no longer hears of it, so this one waits and takes its place.</summary>
        static void Stay(bool quiet)
        {
            EventWaitHandle show, quit;
            for (int i = 0; ; i++)
            {
                bool first;
                try
                {
                    show = new EventWaitHandle(false, EventResetMode.AutoReset, "PageSetter.Show", out first);
                    quit = new EventWaitHandle(false, EventResetMode.AutoReset, "PageSetter.Quit");
                }
                catch (UnauthorizedAccessException)
                {
                    MessageBox.Show("Page Setter pehle se chalu hai, 'Run as administrator' se. Ghadi ke paas uske icon par right-click karke 'Band karo' chunein, phir dobara kholein.", Name);
                    return;
                }
                if (first) break;
                show.Set();
                Thread.Sleep(700);
                bool heard = !show.WaitOne(0, false);
                show.Close(); quit.Close();
                if (heard || i == 20) return;
            }
            AppDomain.CurrentDomain.UnhandledException += delegate(object o, UnhandledExceptionEventArgs e) { Fall(e.ExceptionObject); };
            using (Panel w = new Panel(show, quit, quiet)) { Application.Run(w); }
        }

        /// <summary>The program cannot go on. It starts again by itself, unless that was only a moment ago: then it would fall again at once.</summary>
        static void Fall(object error)
        {
            Disk.Log(error);
            using (Process me = Process.GetCurrentProcess())
                try
                {
                    if ((DateTime.Now - me.StartTime).TotalSeconds > 30) Process.Start(Exe, "again");
                    else MessageBox.Show("Page Setter ruk gaya. Desktop ke icon se dobara kholein. Phir bhi ruke to yeh file bhej dein:\n" + Path.Combine(Disk.Home, "log.txt"), Name);
                }
                finally { me.Kill(); }
        }
    }

    /// <summary>The small window of Page Setter. Closing it only hides it; the icon next to the clock stays.</summary>
    sealed class Panel : Sheet
    {
        [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, int keys, int key);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, int flags);

        readonly Engine engine = new Engine();
        readonly Findings findings;
        readonly Shelf shelf;
        readonly Box box;
        readonly Label state = new Label(), name = new Label(), news = new Label(), how = new Label(), mistakes = new Label(), files = new Label(), chip = new Label(), drive = new Label(), account = new Label();
        readonly ComboBox forms = new ComboBox();
        readonly Button drop, letter;                                           // take the chosen template away; a new letter with it
        readonly CheckBox auto = new CheckBox(), proof = new CheckBox(), numbers = new CheckBox(), always = new CheckBox(), share = new CheckBox(), popup = new CheckBox();
        readonly NumericUpDown[] sides = new NumericUpDown[4];
        readonly ComboBox ai = new ComboBox();
        readonly TextBox ownName = new TextBox(), ownLink = new TextBox(), file = new TextBox();
        readonly TableLayoutPanel more = Rows(), other = Rows(), own = Rows();       // more: what stands below the news, about the page; other: right of all that, about the AI
        readonly Button sign, leave;                                            // with ChatGPT, or no longer
        readonly LinkLabel usage = new LinkLabel();
        readonly Button cancel, turn, none, get, see, back, sheets;                     // get: Google's own app; see: the files; back: from a folder of the user's choice to Google Drive
        readonly NotifyIcon tray = new NotifyIcon();
        readonly System.Windows.Forms.Timer clock = new System.Windows.Forms.Timer();
        readonly EventWaitHandle show, quit;
        bool ready, leaving, told, quiet, key, guiding, wasHidden, seeking, late, joining;        // joining: the user is just signing in with ChatGPT
        int later, known;                                                       // known: the mistakes the user has been told about
        string form;                                                            // the template of the document in front, as last heard from the engine
        DateTime warned;
        Point before;                                                           // where it was before it became the guide

        public Panel(EventWaitHandle show, EventWaitHandle quit, bool quiet) : base("Page Setter")
        {
            this.show = show; this.quit = quit; this.quiet = quiet;
            FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false;
            AutoSize = true; AutoSizeMode = AutoSizeMode.GrowAndShrink;
            findings = new Findings(engine);
            shelf = new Shelf(engine, Attach);
            box = new Box(engine, Take, delegate(bool on) { return popup.Checked = on; }, Attach, Sign);

            // always in sight: is Word joined, what happened last, what to do next
            TableLayoutPanel both = Rows(), all = Rows();
            both.ColumnCount = 2; both.Padding = Pad(14, 10, 14, 12);
            state.Font = new Font(Font.FontFamily, 13f, FontStyle.Bold);
            name.AutoEllipsis = true; name.ForeColor = Gray; name.UseMnemonic = false;
            news.BackColor = Color.FromArgb(238, 243, 250); news.Padding = Pad(8, 6, 8, 6); news.UseMnemonic = false;
            name.MaximumSize = new Size(Px(350), 0);                            // one line, or as many as the advice needs
            news.MinimumSize = new Size(Px(350), Px(84)); news.MaximumSize = new Size(Px(350), 0);
            Put(all, state); Put(all, name); Put(all, news);
            chip.BorderStyle = BorderStyle.FixedSingle; chip.BackColor = Color.FromArgb(255, 249, 230); chip.Padding = Pad(8, 6, 8, 6); chip.Margin = Pad(3, 8, 3, 6); chip.MaximumSize = new Size(Px(350), 0); chip.UseMnemonic = false; chip.Cursor = Cursors.Hand;
            chip.MouseDown += delegate { Drag(); };
            Put(all, chip);
            Put(all, Line(turn = Push("", delegate { engine.Do(engine.Turn); }), cancel = Push("Intezaar band karo", delegate { if (Account.Busy) Account.Cancel(); else engine.Do(engine.Forget); })));

            auto.Text = "Likhte aur paste karte hi apne aap set karo";
            Put(more, auto);
            Put(more, Line(Push("Abhi set karo", delegate { engine.Do(engine.Whole); }), Push("Purani copy kholo", delegate { engine.Do(engine.OpenCopy); })));

            Put(more, Title("Template: letter ka format"));
            forms.DropDownStyle = ComboBoxStyle.DropDownList; forms.Width = Px(250); forms.Margin = Pad(0, 2, 8, 5); forms.AccessibleName = "Template";
            Put(more, Line(forms, drop = Push("Hatao", delegate { Drop(); })));
            Put(more, letter = Push("Is template ka naya letter", delegate { engine.Do(engine.Letter); }));
            letter.Margin = Pad(3, 0, 0, 4);
            Put(more, Line(Push("Word file se jodo", delegate { Choose(); }), Push("Khule document se jodo", delegate { Add(null); })));

            Put(more, Title("Margin (cm)"));
            FlowLayoutPanel margins = Line();
            string[] names = { "Upar", "Neeche", "Baayein", "Daayein" };
            for (int i = 0; i < 4; i++)
            {
                NumericUpDown n = sides[i] = new NumericUpDown(); n.Minimum = 0.5m; n.Maximum = 10; n.DecimalPlaces = 2; n.Increment = 0.25m;
                margins.Controls.Add(Field(names[i], n, 70)); n.AccessibleName = names[i] + " margin, cm";
            }
            Put(more, margins);
            numbers.Text = "Neeche page number lagao";
            Put(more, numbers);

            Put(more, Title("Grammar aur spelling"));
            proof.Text = "Likhte hi galtiyan jaancho";
            Put(more, proof);
            mistakes.AutoSize = true; mistakes.Margin = Pad(0, 5, 0, 0); mistakes.MaximumSize = new Size(Px(220), 0);
            Put(more, Line(Push("Galtiyan dekho", delegate { List(); }), mistakes));
            always.Text = "Computer ke saath chalu ho"; always.AutoSize = true; always.Margin = Pad(0, 8, 12, 0);
            Label version = Hint("Version " + Program.Version); version.AutoSize = true; version.Margin = Pad(0, 9, 0, 0);
            string guide = Path.Combine(Disk.Home, "README.txt");               // from the setup or the ZIP
            LinkLabel help = new LinkLabel();
            help.Text = "Madad"; help.AutoSize = true; help.Margin = Pad(12, 9, 0, 0); help.Visible = File.Exists(guide);
            help.LinkClicked += delegate { Process.Start(guide); };
            Put(more, Line(always, version, help));
            Put(all, more);

            Label first = Title("AI: jawab kaun de");
            first.Margin = Pad(3, 2, 3, 2);
            Put(other, first);
            ai.DropDownStyle = ComboBoxStyle.DropDownList; ai.Items.AddRange(Ai.Names); ai.Width = Px(170); ai.Margin = Pad(0, 2, 8, 0); ai.AccessibleName = "AI";
            Put(other, Line(ai, Push("AI kholo", delegate { OpenAi(); })));
            account.UseMnemonic = false; account.MaximumSize = new Size(Px(350), 0); account.Margin = Pad(3, 5, 3, 2);
            Put(other, account);
            usage.Text = "Kitna use hua"; usage.AutoSize = true; usage.Margin = Pad(4, 7, 0, 0); usage.LinkClicked += delegate { Ai.Open(Account.Usage); };
            Put(other, Line(sign = Push("Sign in with ChatGPT", delegate { Sign(true); }), leave = Push("Sign out", delegate { engine.Do(engine.SignedOut); Account.SignOut(engine.Tell); }), usage));
            ownName.MaxLength = 24;
            Put(own, Line(Field("Naam", ownName, 100), Field("Website link ya .exe ka path", ownLink, 226)));
            Put(own, Hint("Website link se hi sawal leti ho to link aise likhein:\nexample.com/?q={sawal}"));
            Put(other, own);
            how.UseMnemonic = false; how.MaximumSize = new Size(Px(350), 0);
            Put(other, how);
            Put(other, Line(Push("Cursor wali line AI se poochho", delegate { engine.Do(engine.AskHere); }), Push("AI ka box", delegate { box.Open(); })));
            popup.Text = "Word, Excel file khulte hi AI ka box kholo";
            Put(other, popup);

            Put(other, Title("Google Drive ki sari files"));
            drive.UseMnemonic = false; drive.MaximumSize = new Size(Px(350), 0); drive.Margin = Pad(3, 0, 3, 3);
            Put(other, drive);
            Put(other, Line(get = Push("Drive lagao", delegate { Process.Start(Drive.App); }), see = Push("Files dekho", delegate { Files(); }), Push("Folder chuno", delegate { Folder(); }), back = Push("Google Drive par wapas", delegate { Folder(""); })));
            Put(other, Line(sheets = Push("", delegate { Cloud.Press(); })));
            share.Text = "Sawal ke saath inka data AI ko do";
            Put(other, share);

            Put(other, Title("Table bharo: Google Drive ya file se"));
            Put(other, Hint("Word ya Excel ki table me upar heading likhein (HRMS ID, Name, PF No...), har row me ID. Baaki khane khali chhodein."));
            Button fill = Push("Table me data bharo", delegate { engine.Do(engine.Table); });
            fill.Margin = Pad(0, 16, 0, 0);                                     // beside the field, not beside its name
            Put(other, Line(Field("Drive ki file ka naam (zaroori nahi)", file, 200), fill));

            Put(other, Title("PDF, photo, file: AI padh kar jawab de"));
            Put(other, Line(Push("File jodo", delegate { Attach(); }), none = Push("Hatao", delegate { engine.Files = new string[0]; engine.Tell("File hata di. Ab sawal bina file ke jayega."); })));
            files.UseMnemonic = false; files.ForeColor = Gray; files.MaximumSize = new Size(Px(350), 0);
            Put(other, files);
            AllowDrop = true;
            DragEnter += delegate(object o, DragEventArgs e) { if (!guiding && e.Data.GetDataPresent(DataFormats.FileDrop)) e.Effect = DragDropEffects.Copy; };
            DragDrop += delegate(object o, DragEventArgs e) { Attach((string[])e.Data.GetData(DataFormats.FileDrop)); };

            other.Margin = Pad(24, 0, 0, 0);
            both.Controls.Add(all); both.Controls.Add(other);
            Controls.Add(both);

            Fill();
            auto.CheckedChanged += Changed; proof.CheckedChanged += Changed; numbers.CheckedChanged += Changed; share.CheckedChanged += Changed; popup.CheckedChanged += Changed;
            ai.SelectedIndexChanged += Changed; ownName.TextChanged += Changed; ownLink.TextChanged += Changed;
            forms.SelectedIndexChanged += Changed; file.TextChanged += Changed;
            NumericUpDown into = null;                                          // the one the user has clicked into
            foreach (NumericUpDown n in sides)
            {
                NumericUpDown side = n;
                MethodInvoker select = delegate { side.Select(0, side.Text.Length); };        // so that typing replaces the old number
                side.ValueChanged += Changed;
                side.Enter += delegate { into = null; BeginInvoke(select); };
                side.MouseUp += delegate { if (into != side) select(); into = side; };       // the first click puts the cursor between the digits, so once more when it has ended
            }
            Deactivate += delegate { into = null; foreach (NumericUpDown n in sides) n.Value = Math.Round(n.Value, 2); };       // typed, and then straight back to Word
            always.CheckedChanged += delegate
            {
                if (!ready || Program.Always(always.Checked) == always.Checked) return;
                engine.Tell("Windows ne yeh setting badalne nahi di.");
                ready = false; always.Checked = !always.Checked; ready = true;
            };

            tray.Icon = new Icon(Icon, SystemInformation.SmallIconSize); tray.Text = Program.Name; tray.Visible = true;
            tray.ContextMenu = new ContextMenu(new MenuItem[] { new MenuItem("Kholo", delegate { Open(); }), new MenuItem("AI se poochho", delegate { box.Open(); }), new MenuItem("Galtiyan dekho", delegate { List(); }), new MenuItem("Google Drive ki files", delegate { Files(); }), new MenuItem("Band karo", delegate { Exit(); }), new MenuItem("-"), new MenuItem("Computer se hatao...", delegate { Process.Start(Program.Exe, "remove"); }) });
            tray.BalloonTipClicked += delegate { if (engine.Checker.Found.Length > 0) List(); };
            tray.MouseClick += delegate(object o, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Open(); };

            ThreadStart changed = delegate { try { BeginInvoke(new MethodInvoker(Fresh)); } catch (InvalidOperationException) { } };
            engine.Changed += changed; Drive.Changed += changed; Local.Changed += changed; Account.Changed += changed;
            Application.ThreadException += delegate(object o, ThreadExceptionEventArgs e)
            {
                Disk.Log(e.Exception);
                string said = "Yeh nahi ho paya: " + e.Exception.Message;
                if (engine.News != said) engine.Tell(said);
            };
            clock.Interval = 300; clock.Tick += delegate { Tick(); };
        }

        // ---------- settings ----------
        const string Usual = "Default (standard page)";

        /// <summary>The template that is chosen, "" for the standard.</summary>
        string Form { get { return forms.SelectedIndex < 1 ? "" : (string)forms.SelectedItem; } }

        void Fill() { Fill(engine.Form); }

        /// <summary>Shows the settings, and this template with its margins.</summary>
        void Fill(string chosen)
        {
            ready = false;
            Standard s = engine.S;
            auto.Checked = s.Auto; proof.Checked = s.Proof; file.Text = s.DriveFile; share.Checked = s.Share; popup.Checked = s.Popup;
            ai.SelectedIndex = Math.Max(0, Array.IndexOf(Ai.Names, s.Ai)); ownName.Text = s.AiName; ownLink.Text = s.AiLink;
            string[] all = Template.Names();
            form = chosen;
            forms.Items.Clear(); forms.Items.Add(Usual); forms.Items.AddRange(all);
            forms.SelectedIndex = Array.IndexOf(all, form) + 1;
            Design d = (Design)Template.Load(Form) ?? s;
            numbers.Checked = d.Numbers;
            double[] v = { d.Top, d.Bottom, d.Left, d.Right };
            for (int i = 0; i < 4; i++) sides[i].Value = Math.Round((decimal)v[i], 2);             // as Deactivate has them
            always.Checked = Program.Always(null);
            ready = true;
        }

        /// <summary>Changes settings that have no place in this window.</summary>
        void Set(Action<Standard> change)
        {
            Standard s = engine.S.Copy();
            change(s);
            engine.S = s;
            Save(s);
        }

        bool Save(Standard s)
        {
            if (s.Save()) return true;
            engine.Tell("Yeh setting save nahi hui. Disk bhari ho to jagah banayein.");
            return false;
        }

        /// <summary>The user has chosen in the small window who is to answer.</summary>
        /// <param name="model">Which one of that AI, or null: the same as before.</param>
        void Take(string name, string model)
        {
            if (model != null) Set(delegate(Standard s) { if (name == Ai.Gpt) s.GptModel = model; else s.Model = model; });
            ai.SelectedIndex = Array.IndexOf(Ai.Names, name);
            if (name == Ai.Own && engine.S.AiLink == "") Open();
            if (name == Ai.Computer && engine.Model == "") OpenAi();
        }

        /// <summary>Has the user sign in with ChatGPT, in the browser. With false the small window does not offer it any more.</summary>
        bool Sign(bool on)
        {
            Set(delegate(Standard s) { s.Offer = on; });
            if (on) { Browser.Place = Rectangle.Empty; Account.SignIn(engine.Tell); } else Fresh();
            return on;
        }

        /// <summary>Opens the page of the chosen AI. The one on this computer has none: there this leads to one that runs.</summary>
        void OpenAi()
        {
            Ai a = Ai.Chosen(engine.S);
            if (!a.Near) { if (!Program.OpenAi()) engine.Tell("AI nahi khula. Browser ya uska address dekh lein."); return; }
            if (Local.Getting) { if (Sure("Model download ho raha hai. Rokna hai?") && Local.Getting) { Local.Drop(); engine.Tell("Download ruk gaya. 'AI kholo' se wahin se aage chalega."); } return; }
            if (seeking) return;
            seeking = true;
            engine.Tell(a.Name + " dhoondh raha hoon...");
            Thread t = new Thread(delegate()                                    // Ollama takes some seconds to open
            {
                bool runs = a.Name == Ai.Computer && Local.Runs();
                string model = Local.Model(a, engine.S.Model, 5000);
                try { BeginInvoke(new MethodInvoker(delegate { try { Sought(a, model, runs); } finally { seeking = false; } })); } catch (InvalidOperationException) { }
            });
            t.IsBackground = true; t.Start();
        }

        /// <param name="runs">Whether Ollama is running. Without a model, when there is none.</param>
        void Sought(Ai a, string model, bool runs)
        {
            double gb = Native.Memory;
            if (model != "") engine.Tell(a.Name + " chalu hai (" + model + "). Word ya Excel me sawal likhein, jawab bina Copy dabaye aayega.");
            else if (a.Name != Ai.Computer) engine.Tell(a.Name + " jawab nahi de raha. Use chalu karein, ya uska address dekh lein.");
            else if (runs)
            {
                engine.Tell("Ollama chalu hai, par usme abhi koi model nahi hai.");
                if (Sure("Ollama chalu hai. Ab use ek model chahiye.\n\n" + Local.First + " download karein? Lagbhag " + Local.Size + " data lagega. Download Ollama karta hai, ek hi baar." +
                    (gb >= 6 ? "" : "\n\nIs computer me RAM kam hai (" + Math.Ceiling(gb) + " GB): yeh AI yahan bahut dheema chalega. ChatGPT, Claude ya Gemini behtar rahenge."))) Local.Get(engine.Tell);
            }
            else
            {
                engine.Tell("Is computer par chalta hua AI nahi mila.");
                if (Sure("Is computer par abhi koi AI nahi hai.\n\nOllama lagana hai? Yeh muft hai. Yes dabane par uska page khulega: wahan se download karke install karein. Phir Page Setter me 'AI kholo' dobara dabayein.\n\nLM Studio laga hai to usme Local Server chalu karein.") &&
                    !Program.OpenAi()) engine.Tell("Page nahi khula. Browser me kholein: " + Local.App);
            }
        }

        /// <summary>Asks the user, in front of everything: our own window may be closed. Enter, meant for the page, says no.</summary>
        bool Sure(string what) { return MessageBox.Show(what, Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2, (MessageBoxOptions)0x50000) == DialogResult.Yes; }

        void Changed(object sender, EventArgs e)
        {
            if (!ready) return;
            bool kept = true;
            Standard s = engine.S.Copy();
            s.Auto = auto.Checked; s.Proof = proof.Checked; s.DriveFile = file.Text.Trim(); s.Share = share.Checked; s.Popup = popup.Checked;
            s.Ai = Ai.Names[ai.SelectedIndex]; s.AiName = ownName.Text.Trim(); s.AiLink = ownLink.Text.Trim();
            if (sender is NumericUpDown || sender == numbers)
            {
                Template t = Template.Load(Form);
                Design d = (Design)t ?? s;
                d.Top = (double)sides[0].Value; d.Bottom = (double)sides[1].Value; d.Left = (double)sides[2].Value; d.Right = (double)sides[3].Value;
                d.Numbers = numbers.Checked;
                if (t != null) kept = t.Save();
                later = 3;                                                      // the page follows when the user has stopped clicking
            }
            if (sender == forms) s.Template = Form;
            engine.S = s;
            if (Save(s) && !kept) engine.Tell("Yeh margin save nahi hua. Disk bhari ho to jagah banayein.");
            Local.Own(Ai.Asks(s));
            if (sender == forms) { engine.Choose(Form); Fill(Form); }
            Fresh();
        }

        // ---------- templates ----------
        void Choose()
        {
            using (OpenFileDialog d = new OpenFileDialog())
            {
                d.Title = "Template ke liye Word file chunein"; d.Filter = "Word file|*.docx;*.doc;*.dotx;*.dot;*.docm;*.dotm;*.rtf";
                if (d.ShowDialog(this) == DialogResult.OK) Add(d.FileName);
            }
        }

        /// <summary>Makes a template of a Word file, or without one of the open document, and chooses it.</summary>
        void Add(string path)
        {
            engine.Tell("Template ban raha hai...");
            engine.Do(delegate(Here w)
            {
                string made = engine.Add(w, path);
                if (made != null) BeginInvoke(new MethodInvoker(delegate { Fill(made); Changed(forms, EventArgs.Empty); }));
            });
        }

        void Drop()
        {
            string gone = Form;
            if (MessageBox.Show(this, "Template '" + gone + "' hatayein?\nJo letter isse bane hain, woh waise hi rahenge.", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            Template.Remove(gone);
            Set(delegate(Standard s) { if (s.Template == gone) s.Template = ""; });
            engine.Form = "";
            Fill();
            engine.Tell("Template '" + gone + "' hata diya. Usse bane letter waise hi rahenge.");
        }

        // ---------- files for the AI ----------
        void Attach()
        {
            using (OpenFileDialog d = new OpenFileDialog())
            {
                d.Title = "AI ke liye file chunein"; d.Multiselect = true;
                d.Filter = "PDF, photo, Word, Excel...|*.pdf;*.jpg;*.jpeg;*.png;*.gif;*.webp;*.bmp;*.tif;*.tiff;*.heic;*.doc;*.docx;*.odt;*.rtf;*.txt;*.xls;*.xlsx;*.csv;*.ppt;*.pptx|Sabhi files|*.*";
                if (d.ShowDialog(this) == DialogResult.OK) Attach(d.FileNames);
            }
        }

        /// <summary>These files go with every question from now on. False when there is none among them.</summary>
        bool Attach(string[] add)
        {
            const int most = 10;                                                // Gemini takes no more at once
            List<string> all = new List<string>(engine.Files);
            bool bare = false;
            add = Array.ConvertAll<string, string>(add, delegate(string f) { if (!Cloud.Is(f) || !File.Exists(f)) return f; f = new Paper(f).Data; bare |= Cloud.Is(f); return f; });
            if (bare) { engine.Tell("Is Google Sheet ka data abhi laya nahi gaya. Pehle 'Google Sheets ka data lao' dabayein, phir dobara jodein."); return false; }
            foreach (string f in add) if (File.Exists(f) && !all.Contains(f)) all.Add(f);       // not a folder
            bool many = all.Count > most;
            if (many) all.RemoveRange(most, all.Count - most);
            engine.Files = all.ToArray();
            engine.Tell(all.Count == 0 ? "Folder nahi, uske andar ki file chunein." : (many ? "Ek saath " + most + " file tak ja sakti hain, baaki nahi judi." : "File jud gayi.") + " Ab Word ya Excel me sawal likhein, jaise:\n/ai is file ka saaransh likho");
            return all.Count > 0;
        }

        // ---------- Google Drive ----------
        /// <summary>Opens the list of its files.</summary>
        void Files() { shelf.Fresh(); shelf.Show(); shelf.Activate(); }

        /// <summary>Lets the user choose another folder: one where Google Drive is not found, or any other one with their files.</summary>
        void Folder()
        {
            using (FolderBrowserDialog d = new FolderBrowserDialog())
            {
                d.Description = "Woh folder chunein jiski files me data dhoondhna hai:"; d.ShowNewFolderButton = false;
                if (engine.S.DriveFolder != "") d.SelectedPath = engine.S.DriveFolder;
                if (d.ShowDialog(this) == DialogResult.OK) Folder(d.SelectedPath);
            }
        }

        /// <param name="chosen">"" for Google Drive itself, wherever that is.</param>
        void Folder(string chosen)
        {
            Set(delegate(Standard s) { s.DriveFolder = chosen; });
            Drive.Choose(chosen);
            Fresh();
        }

        /// <summary>The names of the files, as many as there is room for.</summary>
        static string Names(string[] files)
        {
            const int most = 3;
            return string.Join(", ", Array.ConvertAll<string, string>(files, Path.GetFileName), 0, Math.Min(most, files.Length)) + (files.Length > most ? " aur " + (files.Length - most) + " file" : "");
        }

        /// <summary>Lets the user drag the files into the AI, where Ctrl+V does not take them.</summary>
        void Drag()
        {
            Question q = engine.Open;
            if (q != null && q.Files != null && DoDragDrop(new DataObject(DataFormats.FileDrop, q.Files), DragDropEffects.Copy) != DragDropEffects.None && !q.Given) engine.Do(engine.Turn);
        }

        // ---------- the window ----------
        void Fresh()
        {
            late = Pressed();
            if (late) return;                                                   // Tick does it when the button is let go
            state.Text = "● " + engine.State;
            state.ForeColor = engine.Light == "on" ? Green : engine.Light == "busy" ? Amber : Gray;
            name.Text = engine.Name;
            news.Text = engine.News == "" ? "Word kholkar likhna shuru karein." : engine.News;
            Question q = engine.Open;
            cancel.Visible = q != null || Account.Busy;
            chip.Visible = turn.Visible = q != null && q.Files != null;
            if (chip.Visible)
            {
                chip.Text = Names(q.Files) + "\nCtrl+V se file na jude to ise mouse se pakad kar AI ki chat me chhodein.";
                turn.Text = q.Given ? "File dobara copy karo" : "Sawal copy karo";
            }
            none.Visible = engine.Files.Length > 0;
            files.Text = none.Visible ? Names(engine.Files) + "\nHar sawal ke saath jayegi. Kaam ho jaye to 'Hatao' dabayein." : "Yahan mouse se kheench kar bhi chhod sakte hain. Phir Word ya Excel me sawal likhein.";
            mistakes.Text = engine.Checker.State;
            mistakes.ForeColor = engine.Checker.Found.Length > 0 ? Amber : Gray;
            if (findings.Visible) findings.Fresh();
            if (box.Visible) box.Fresh();
            if (engine.Wanted) { engine.Wanted = false; box.Open(); }
            if (shelf.Visible) shelf.Fresh();
            bool there = Drive.Places.Length > 0, elsewhere = engine.S.DriveFolder != "";
            drive.Text = Shelf.State(engine.S);
            drive.ForeColor = there ? Green : Drive.Looked ? Amber : Gray;
            get.Visible = !there && Drive.Looked && !elsewhere; see.Visible = there; back.Visible = elsewhere;
            string bring = there ? Cloud.Button : "";
            sheets.Parent.Visible = bring != ""; if (bring != "") sheets.Text = bring;
            if (engine.Form != form) Fill();                                    // the user has gone to a document with another template
            drop.Visible = letter.Visible = Form != "";
            string word = Ai.OwnWord(engine.S);
            how.Text = "Word me likhein:  /ai aapka sawal   aur Enter dabayein.\nSeedha bhi:  /gpt  /claude  /gemini  /copilot  /computer" + (word == "" ? "" : "  /" + word) + "\nExcel ke khane me:  ai: aapka sawal  (gpt: claude: gemini:)\nBina AI, seedha Drive se:  /drive Ram Kumar ka PF No.\nKisi bhi line ya khane par Ctrl+Alt+G bhi chalta hai.";
            string who = Ai.Names[ai.SelectedIndex];
            own.Visible = who == Ai.Own;
            account.Visible = sign.Parent.Visible = who == Ai.Gpt;
            account.Text = Account.On ? "ChatGPT juda hai" + (Account.Mail == "" ? "" : ": " + Account.Mail) + ". " + (engine.S.GptModel == Account.Site ? "Abhi website chuni hai." : "Jawab bina Copy dabaye seedha file me aata hai.") :
                "Jawab bina Copy dabaye seedha file me aaye: ek baar sign in karein. ChatGPT ka Plus ya Pro plan chahiye.";
            account.ForeColor = Account.On ? Green : Gray;
            sign.Visible = !Account.On; sign.Enabled = !Account.Busy; leave.Visible = usage.Visible = Account.On;
            if (joining && !Account.Busy && Account.On && Native.OfficeWindow() != IntPtr.Zero) box.Open();        // back to where the user has come from
            joining = Account.Busy;
            bool steps = engine.Guide || joining;
            if (steps != guiding) Guide(steps);
        }

        /// <summary>While the user has to press something in the AI, a small window with the steps stays above the browser.</summary>
        void Guide(bool on)
        {
            guiding = on;
            if (on) before = Location;
            more.Visible = other.Visible = !on;
            if (on)
            {
                wasHidden = !Visible;
                if (!Visible) Show();
                if (WindowState == FormWindowState.Minimized) Native.ShowWindow(Handle, 4);        // without taking the keyboard from the browser
            }
            SetWindowPos(Handle, new IntPtr(on ? -1 : -2), 0, 0, 0, 0, 0x13);
            Rectangle beside = Browser.Place;
            if (!on) Location = before;
            else if (beside.Width > 0) Location = new Point(beside.Left - Width - Px(8), beside.Top + Px(60));        // beside the AI, not over it
            if (!on && wasHidden) Hide();
        }

        protected override bool ShowWithoutActivation { get { return guiding; } }

        void Tick()
        {
            if (quit.WaitOne(0, false)) { Exit(); return; }
            if (show.WaitOne(0, false)) Open();
            bool front = Native.InFront;                                        // Ctrl+Alt+G is ours only while the user is in Word or Excel
            if (front != key) { if (front) RegisterHotKey(Handle, 1, 3, 'G'); else UnregisterHotKey(Handle, 1); key = front; }
            if (late) Fresh();
            box.Follow();
            Warn();
            if (later > 0 && --later == 0) engine.Do(engine.Pages);
        }

        /// <summary>Tells about new mistakes when neither window is open, once in five minutes at most.</summary>
        void Warn()
        {
            int n = engine.Checker.Found.Length;
            if (Visible || findings.Visible || n < known) known = n;
            if (n == known || (DateTime.UtcNow - warned).TotalMinutes < 5) return;
            known = n; warned = DateTime.UtcNow;
            tray.ShowBalloonTip(6000, "Page Setter: " + engine.Checker.State, "Dekhne ke liye yahan click karein.", ToolTipIcon.Info);
        }

        /// <summary>Opens the list of mistakes.</summary>
        void List() { findings.Fresh(); findings.Show(); findings.Activate(); }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x312) engine.Do(engine.AskHere);                      // WM_HOTKEY
            base.WndProc(ref m);
        }

        protected override void SetVisibleCore(bool on)
        {
            if (!IsHandleCreated)
            {
                CreateHandle();
                Native.Own = Handle;
                Account.Start();
                Fresh();
                Rectangle r = Screen.PrimaryScreen.WorkingArea;
                Location = new Point(r.Right - PreferredSize.Width - Px(24), r.Top + Px(60));
                clock.Start(); engine.Start(); Drive.Start(engine.S.DriveFolder); Local.Own(Ai.Asks(engine.S)); Local.Start();
            }
            if (quiet) { quiet = false; on = false; }
            base.SetVisibleCore(on);
        }

        /// <summary>The window is higher or lower, depending on what it shows; all of it stays on the screen.</summary>
        protected override void OnSizeChanged(EventArgs e)
        {
            base.OnSizeChanged(e);
            if (!IsHandleCreated || WindowState != FormWindowState.Normal) return;
            Rectangle r = Screen.FromControl(this).WorkingArea;
            Location = new Point(Math.Max(r.Left, Math.Min(Left, r.Right - Width)), Math.Max(r.Top, Math.Min(Top, r.Bottom - Height)));
        }

        void Open() { Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); wasHidden = false; }

        void Exit() { leaving = true; Close(); }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!leaving && Keep(e))                                            // closing the window must not cut the connection to Word
            {
                if (!told) tray.ShowBalloonTip(6000, "Page Setter chalu hai", "Word se juda rahega. Poora band karne ke liye yahan right-click karke 'Band karo' chunein.", ToolTipIcon.Info);
                told = true;
                return;
            }
            Native.EndMenu();                                                   // one that is open would keep the program
            clock.Stop(); engine.Stop(); tray.Visible = false;
            if (key) UnregisterHotKey(Handle, 1);
            base.OnFormClosing(e);
        }
    }
}
