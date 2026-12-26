// The small window, and the ways to start the program:
//   PageSetter.exe         the window; it stays joined to Word ("quiet": only the small icon next to the clock, "new": also puts a shortcut on the desktop)
//   PageSetter.exe mcp     what the ChatGPT app starts, to get questions from Word and send answers there
//   PageSetter.exe quit    closes the running one, so that RUN-ALL.bat can replace it
using System;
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
[assembly: AssemblyVersion("2.0.0.0")]

namespace PageSetter
{
    static class Program
    {
        public static readonly string Exe = Assembly.GetExecutingAssembly().Location;

        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

        static bool Signal(string name) { try { EventWaitHandle.OpenExisting("PageSetter." + name).Set(); return true; } catch (WaitHandleCannotBeOpenedException) { return false; } }

        /// <summary>Opens the window if it is not open.</summary>
        public static void Window()
        {
            try { EventWaitHandle.OpenExisting("PageSetter.Show").Close(); }
            catch (WaitHandleCannotBeOpenedException) { Process.Start(Exe, "quiet"); }
        }

        static void Shortcut()
        {
            string link = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Page Setter.lnk");
            if (File.Exists(link)) return;
            try
            {
                W made = new W(Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")), null).Obj("CreateShortcut", link);
                made.Set("TargetPath", Exe);
                made.Do("Save");
            }
            catch (Exception e) { Engine.Log(e.ToString()); }                   // only a convenience
            finally { W.ReleaseAll(); }
        }

        [STAThread]
        static void Main(string[] args)
        {
            string how = args.Length > 0 ? args[0] : "";
            if (how == "new") Shortcut();
            if (how == "mcp") { Mcp.Serve(Console.OpenStandardInput(), Console.OpenStandardOutput()); return; }
            if (how == "quit")
            {
                for (int i = 0; i < 50 && Signal("Quit"); i++) Thread.Sleep(100);
                return;
            }
            bool first;
            using (EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, "PageSetter.Show", out first))
            using (EventWaitHandle quit = new EventWaitHandle(false, EventResetMode.AutoReset, "PageSetter.Quit"))
            {
                if (!first) { show.Set(); return; }
                SetProcessDPIAware();
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.ThreadException += delegate(object o, ThreadExceptionEventArgs e) { Engine.Log(e.Exception.ToString()); };
                using (Panel w = new Panel(show, quit, how == "quiet")) { Application.Run(w); }
            }
        }
    }

    sealed class Panel : Form
    {
        [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, int keys, int key);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, int flags);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int how);

        const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run";
        static readonly Color Green = Color.FromArgb(22, 128, 61), Amber = Color.FromArgb(180, 95, 6), Gray = Color.FromArgb(100, 100, 100), Blue = Color.FromArgb(28, 78, 156);

        readonly Engine engine = new Engine();
        readonly Label state = new Label(), name = new Label(), news = new Label(), app = new Label();
        readonly CheckBox auto = new CheckBox(), numbers = new CheckBox(), always = new CheckBox();
        readonly NumericUpDown[] sides = new NumericUpDown[4];
        readonly RadioButton browser = new RadioButton(), inApp = new RadioButton();
        readonly TableLayoutPanel more = Rows();
        readonly FlowLayoutPanel appLine;
        readonly Button cancel;
        readonly NotifyIcon tray = new NotifyIcon();
        readonly System.Windows.Forms.Timer clock = new System.Windows.Forms.Timer();
        readonly EventWaitHandle show, quit;
        static float scale = 1;                                                 // 1.5 when the display is set to 150%: letters grow by themselves, what is given in pixels does not
        bool ready, leaving, told, quiet, key, guiding, wasHidden;
        int later;

        public Panel(EventWaitHandle show, EventWaitHandle quit, bool quiet)
        {
            this.show = show; this.quit = quit; this.quiet = quiet;
            using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) scale = g.DpiX / 96;
            Text = "Page Setter";
            Font = new Font("Segoe UI", 9.75f);
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false;
            BackColor = Color.White;
            AutoSize = true; AutoSizeMode = AutoSizeMode.GrowAndShrink;
            StartPosition = FormStartPosition.Manual;
            using (Stream s = typeof(Panel).Assembly.GetManifestResourceStream("icon")) Icon = new Icon(s);     // the file has a drawing for each size

            // always in sight: is Word joined, what happened last, what to do next
            TableLayoutPanel all = Rows();
            all.Padding = Pad(14, 10, 14, 12);
            state.Font = new Font(Font.FontFamily, 13f, FontStyle.Bold);
            name.AutoEllipsis = true; name.ForeColor = Gray; name.UseMnemonic = false;
            news.BackColor = Color.FromArgb(238, 243, 250); news.Padding = Pad(8, 6, 8, 6); news.UseMnemonic = false;
            Put(all, state); Put(all, name, 350, 38); Put(all, news, 350, 84);
            cancel = Push("Intezaar band karo", delegate { engine.Do(engine.Forget); });
            all.Controls.Add(cancel);

            auto.Text = "Likhte aur paste karte hi apne aap set karo";
            Put(more, auto);
            Put(more, Line(Push("Abhi set karo", delegate { engine.Do(engine.Whole); }), Push("Purani copy kholo", delegate { engine.Do(engine.OpenCopy); })));

            Put(more, Title("Margin (cm)"));
            FlowLayoutPanel margins = Line();
            string[] names = { "Upar", "Neeche", "Baayein", "Daayein" };
            for (int i = 0; i < 4; i++)
            {
                FlowLayoutPanel one = new FlowLayoutPanel(); one.FlowDirection = FlowDirection.TopDown; one.AutoSize = true; one.Margin = Pad(0, 0, 12, 0);
                Label l = new Label(); l.Text = names[i]; l.AutoSize = true; l.Margin = new Padding(0);
                NumericUpDown n = sides[i] = new NumericUpDown(); n.Minimum = 0.5m; n.Maximum = 10; n.DecimalPlaces = 2; n.Increment = 0.25m; n.Width = Px(70); n.Margin = new Padding(0); n.AccessibleName = names[i] + " margin, cm";
                one.Controls.Add(l); one.Controls.Add(n); margins.Controls.Add(one);
            }
            Put(more, margins);
            numbers.Text = "Neeche page number lagao";
            Put(more, numbers);

            Put(more, Title("ChatGPT"));
            Label how = new Label(); how.Text = "Word me likhein:  /gpt aapka sawal   aur Enter dabayein.\nKisi bhi line par Ctrl+Alt+G bhi chalta hai."; how.UseMnemonic = false;
            Put(more, how);
            Put(more, Line(Push("Cursor wali line ChatGPT se poochho", delegate { engine.Do(engine.AskHere); })));
            browser.Text = "Browser me"; inApp.Text = "ChatGPT ke Windows app me";
            browser.AutoSize = inApp.AutoSize = true;
            Put(more, Line(browser, inApp));
            Put(more, appLine = Line(Push("App se jodo", Connect), Push("Sunna shuru karo", Listen)));
            app.UseMnemonic = false;
            Put(more, app, 350, 38);

            always.Text = "Computer ke saath chalu ho"; always.Margin = Pad(3, 10, 3, 0);
            Put(more, always);
            Put(all, more);
            Controls.Add(all);

            Fill();
            auto.CheckedChanged += Changed; numbers.CheckedChanged += Changed; inApp.CheckedChanged += Changed;
            foreach (NumericUpDown n in sides)
            {
                NumericUpDown side = n;
                side.ValueChanged += Changed;
                side.Enter += delegate { BeginInvoke(new MethodInvoker(delegate { side.Select(0, side.Text.Length); })); };         // so that typing replaces the old number
            }
            Deactivate += delegate { foreach (NumericUpDown n in sides) n.Value = Math.Round(n.Value, 2); };       // typed, and then straight back to Word
            always.CheckedChanged += delegate { using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Run)) if (always.Checked) k.SetValue("PageSetter", "\"" + Program.Exe + "\" quiet"); else k.DeleteValue("PageSetter", false); };

            tray.Icon = new Icon(Icon, SystemInformation.SmallIconSize); tray.Text = "Page Setter"; tray.Visible = true;
            tray.ContextMenu = new ContextMenu(new MenuItem[] { new MenuItem("Kholo", delegate { Open(); }), new MenuItem("Band karo", delegate { Exit(); }) });
            tray.MouseClick += delegate(object o, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Open(); };

            engine.Changed += delegate { try { BeginInvoke(new MethodInvoker(Fresh)); } catch (InvalidOperationException) { } };
            clock.Interval = 300; clock.Tick += delegate { Tick(); };
        }

        // ---------- building blocks ----------
        static int Px(int n) { return (int)Math.Round(n * scale); }
        static Padding Pad(int left, int top, int right, int bottom) { return new Padding(Px(left), Px(top), Px(right), Px(bottom)); }
        static TableLayoutPanel Rows() { TableLayoutPanel t = new TableLayoutPanel(); t.ColumnCount = 1; t.AutoSize = true; t.AutoSizeMode = AutoSizeMode.GrowAndShrink; t.Margin = new Padding(0); return t; }
        static void Put(TableLayoutPanel to, Control c) { c.AutoSize = true; to.Controls.Add(c); }
        static void Put(TableLayoutPanel to, Control c, int width, int height) { c.Size = new Size(Px(width), Px(height)); to.Controls.Add(c); }
        static FlowLayoutPanel Line(params Control[] cs) { FlowLayoutPanel f = new FlowLayoutPanel(); f.AutoSize = true; f.AutoSizeMode = AutoSizeMode.GrowAndShrink; f.WrapContents = false; f.Margin = Pad(3, 2, 0, 2); foreach (Control c in cs) f.Controls.Add(c); return f; }
        static Button Push(string text, EventHandler what) { Button b = new Button(); b.Text = text; b.AutoSize = true; b.Padding = Pad(6, 2, 6, 2); b.Margin = Pad(0, 0, 8, 0); b.FlatStyle = FlatStyle.System; b.Click += what; return b; }
        Label Title(string text) { Label l = new Label(); l.Text = text; l.Font = new Font(Font, FontStyle.Bold); l.ForeColor = Blue; l.Margin = Pad(3, 12, 3, 2); return l; }

        // ---------- settings ----------
        void Fill()
        {
            Standard s = engine.S;
            auto.Checked = s.Auto; numbers.Checked = s.Numbers; inApp.Checked = s.App; browser.Checked = !s.App;
            double[] v = { s.Top, s.Bottom, s.Left, s.Right };
            for (int i = 0; i < 4; i++) sides[i].Value = (decimal)v[i];
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Run)) always.Checked = k != null && k.GetValue("PageSetter") != null;
            ready = true;
        }

        void Changed(object sender, EventArgs e)
        {
            if (!ready) return;
            Standard s = Standard.Load();
            s.Auto = auto.Checked; s.Numbers = numbers.Checked; s.App = inApp.Checked;
            s.Top = (double)sides[0].Value; s.Bottom = (double)sides[1].Value; s.Left = (double)sides[2].Value; s.Right = (double)sides[3].Value;
            s.Save();
            engine.S = s;
            if (sender is NumericUpDown || sender == numbers) later = 3;        // the page follows when the user has stopped clicking
            Fresh();
        }

        // ---------- the ChatGPT app ----------
        static bool HasApp { get { using (RegistryKey k = Registry.ClassesRoot.OpenSubKey("codex")) return k != null; } }

        void Connect(object sender, EventArgs e)
        {
            if (!HasApp)
            {
                if (MessageBox.Show(this, "ChatGPT ka Windows app is computer par nahi mila (Windows 10 ya 11 chahiye). Download page kholein?\n\nInstall aur login karne ke baad yahan phir 'App se jodo' dabayein.", Text, MessageBoxButtons.YesNo) == DialogResult.Yes) Process.Start("https://chatgpt.com/download");
                return;
            }
            try { Chat.Connect(Program.Exe); }
            catch (Exception x) { Engine.Log(x.ToString()); MessageBox.Show(this, "Setting nahi likh paya:\n" + x.Message, Text); return; }
            engine.Tell("Jud gaya. Ab ChatGPT app ko poora band karke dobara kholein, phir 'Sunna shuru karo' dabayein.");
        }

        void Listen(object sender, EventArgs e)
        {
            try { Process.Start(Chat.AppLink(Chat.Prompt)); engine.Tell("ChatGPT app me ek baar Enter dabayein. Uske baad Word me likhe sawal ka jawab apne aap aayega."); }
            catch (Exception x) { Engine.Log(x.ToString()); engine.Tell("ChatGPT app nahi khula. Pehle 'App se jodo' dabayein."); }
        }

        // ---------- the window ----------
        void Fresh()
        {
            state.Text = "● " + engine.State;
            state.ForeColor = engine.Light == "on" ? Green : engine.Light == "busy" ? Amber : Gray;
            name.Text = engine.Name;
            news.Text = engine.News == "" ? "Word kholkar likhna shuru karein." : engine.News;
            cancel.Visible = engine.Asking;
            appLine.Visible = app.Visible = inApp.Checked;
            bool on = Chat.Listening;
            app.ForeColor = on ? Green : Gray;
            app.Text = on ? "● ChatGPT Word ko sun raha hai." : "'App se jodo' sirf ek baar dabana hai. 'Sunna shuru karo' har baar, app khulne ke baad.";
            if (engine.Guide != guiding) Guide(!guiding);
        }

        /// <summary>While the user has to press something in ChatGPT, a small window with the steps stays above the browser.</summary>
        void Guide(bool on)
        {
            guiding = on;
            more.Visible = !on;
            if (on)
            {
                wasHidden = !Visible;
                if (!Visible) Show();
                if (WindowState == FormWindowState.Minimized) ShowWindow(Handle, 4);        // without taking the keyboard from the browser
            }
            SetWindowPos(Handle, new IntPtr(on ? -1 : -2), 0, 0, 0, 0, 0x13);
            if (!on && wasHidden) Hide();
        }

        protected override bool ShowWithoutActivation { get { return guiding; } }

        void Tick()
        {
            if (quit.WaitOne(0, false)) { Exit(); return; }
            if (show.WaitOne(0, false)) Open();
            bool front = Native.WordInFront;                                    // Ctrl+Alt+G is ours only while the user is in Word
            if (front != key) { if (front) RegisterHotKey(Handle, 1, 3, 'G'); else UnregisterHotKey(Handle, 1); key = front; }
            if (later > 0 && --later == 0) engine.Do(delegate(Here w) { new Setter(w.App, w.Doc, engine.S).Pages(); engine.Tell("Nayi margin lag gayi."); });
            if (inApp.Checked && Visible && (app.ForeColor == Green) != Chat.Listening) Fresh();
        }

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
                Fresh();
                Rectangle r = Screen.PrimaryScreen.WorkingArea;
                Location = new Point(r.Right - PreferredSize.Width - Px(24), r.Top + Px(60));
                clock.Start(); engine.Start();
            }
            if (quiet) { quiet = false; on = false; }
            base.SetVisibleCore(on);
        }

        void Open() { Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); wasHidden = false; }

        void Exit() { leaving = true; Close(); }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!leaving && e.CloseReason == CloseReason.UserClosing)           // closing the window must not cut the connection to Word
            {
                e.Cancel = true; Hide();
                if (!told) tray.ShowBalloonTip(6000, "Page Setter chalu hai", "Word se juda rahega. Poora band karne ke liye yahan right-click karke 'Band karo' chunein.", ToolTipIcon.Info);
                told = true;
                return;
            }
            clock.Stop(); engine.Stop(); tray.Visible = false;
            if (key) UnregisterHotKey(Handle, 1);
            base.OnFormClosing(e);
        }
    }
}
