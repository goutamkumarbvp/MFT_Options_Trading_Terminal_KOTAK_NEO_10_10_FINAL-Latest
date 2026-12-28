// The small window beside the page. It comes with every file that is opened in Word or Excel: the user chooses the AI and asks there, and the answer comes into that file, where the cursor is.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;

namespace PageSetter
{
    sealed class Box : Sheet
    {
        const int Wide = 262;

        readonly Engine engine;
        readonly Converter<string, bool> choose, pick;
        readonly FlowLayoutPanel who = new FlowLayoutPanel();
        readonly TextBox words = new TextBox();
        readonly Label says = new Label();
        readonly Button chat, none, stop, work;
        readonly CheckBox each = new CheckBox();
        readonly List<IntPtr> shut = new List<IntPtr>();                        // the windows for which the user has closed it
        IntPtr host, wanted;                                                    // the window of Word or Excel it stands beside; the one for which the user has asked for it
        Point off;                                                              // how far the user has moved it away from its corner
        bool drive, filling, moving, held;                                      // drive: the answer is to come from the files in Google Drive, without an AI; held: Enter is still down
        string shown, last = "";                                                // the choice of AIs as it stands there; the last question
        int asked;                                                              // when that was

        /// <param name="choose">Takes the name of the AI the user has chosen here.</param>
        /// <param name="pick">Takes the model of the AI on this computer that he has chosen.</param>
        /// <param name="popup">Takes whether it comes with every file.</param>
        public Box(Engine engine, Converter<string, bool> choose, Converter<string, bool> pick, Converter<bool, bool> popup, MethodInvoker attach) : base("AI se poochho")
        {
            this.engine = engine; this.choose = choose; this.pick = pick;
            FormBorderStyle = FormBorderStyle.FixedToolWindow; ShowInTaskbar = false;
            AutoSize = true; AutoSizeMode = AutoSizeMode.GrowAndShrink;
            TableLayoutPanel rows = Rows();
            rows.Padding = Pad(8, 6, 8, 6);
            who.AutoSizeMode = AutoSizeMode.GrowAndShrink; who.MaximumSize = new Size(Px(Wide), 0); who.Margin = new Padding(0);
            Put(rows, who);
            Label ask = new Label();
            ask.Text = "Sawal likhein, phir Enter:"; ask.Margin = Pad(0, 4, 0, 2);
            Put(rows, ask);
            words.Multiline = true; words.AcceptsReturn = true; words.ScrollBars = ScrollBars.Vertical; words.AccessibleName = "Sawal"; words.Margin = new Padding(0);
            words.MinimumSize = words.MaximumSize = new Size(Px(Wide), Px(66));
            words.KeyDown += delegate(object o, KeyEventArgs e)
            {
                if (e.KeyCode == Keys.Escape) { e.SuppressKeyPress = true; Native.Front(host); }
                if (e.KeyCode == Keys.Up && words.Text == "") { e.SuppressKeyPress = true; words.Text = last; words.Select(last.Length, 0); }
                if (e.KeyCode == Keys.A && e.Control) { e.SuppressKeyPress = true; words.SelectAll(); }
                if (e.KeyCode != Keys.Enter || e.Shift) return;
                e.SuppressKeyPress = true;
                if (!held) { held = true; Ask(null); }
            };
            words.KeyUp += delegate(object o, KeyEventArgs e) { if (e.KeyCode == Keys.Enter) held = false; };
            words.LostFocus += delegate { held = false; };
            rows.Controls.Add(words);
            FlowLayoutPanel line = Line(Push("Poochho", delegate { Ask(null); }), work = Push("Text par kaam ▼", delegate { Works(); }), Push("File jodo", delegate { attach(); }));
            line.Margin = Pad(0, 6, 0, 4);
            Put(rows, line);
            says.UseMnemonic = false; says.BackColor = Color.FromArgb(238, 243, 250); says.Padding = Pad(6, 4, 6, 4); says.Margin = Pad(0, 0, 0, 4);
            says.MinimumSize = new Size(Px(Wide), 0); says.MaximumSize = new Size(Px(Wide), 0);
            Put(rows, says);
            FlowLayoutPanel now = Line(stop = Push("Roko", delegate { engine.Do(engine.Forget); engine.Tell("Rok diya."); }), chat = Push("Wahi chat kholo", delegate { Native.Front(Browser.Window); }),
                none = Push("File hatao", delegate { engine.Files = new string[0]; engine.Tell("File hata di. Ab sawal bina file ke jayega."); }));       // only what there is something to do for
            now.Margin = new Padding(0); stop.Margin = chat.Margin = none.Margin = Pad(0, 0, 8, 4);
            Put(rows, now);
            each.Text = "Har file ke saath khulo"; each.Margin = new Padding(0);
            each.CheckedChanged += delegate { if (!filling) popup(each.Checked); };
            Put(rows, each);
            Controls.Add(rows);
        }

        protected override bool ShowWithoutActivation { get { return true; } }      // the user may be writing

        protected override CreateParams CreateParams { get { CreateParams p = base.CreateParams; p.ExStyle |= 8; return p; } }       // always on top; it is only there while Word or Excel is in front

        /// <summary>Asks the chosen AI. The answer comes into the file by itself.</summary>
        /// <param name="work">What it is to do with text that is there already, or null.</param>
        void Ask(Work work)
        {
            string text = words.Text.Trim();
            bool order = work != null && work.Order != null;
            if (order) text = work.Label;
            else if (text == "") { if (engine.Open == null) engine.Tell("Pehle yahan sawal likhein."); words.Focus(); return; }
            else if (text == last && Environment.TickCount - asked < 800) return;       // a double click
            else { last = text; asked = Environment.TickCount; }
            if (work != null && drive) { engine.Tell("Yeh kaam AI karta hai. Pehle upar ChatGPT, Claude, Gemini ya koi aur AI chunein."); return; }
            engine.Ask(text, drive ? Ai.Files : null, work, order ? (System.Threading.ThreadStart)delegate { } : delegate { try { BeginInvoke(new MethodInvoker(delegate { if (words.Text.Trim() == text) words.Text = ""; })); } catch (InvalidOperationException) { } });
        }

        /// <summary>What can be done with the text in the page.</summary>
        void Works()
        {
            ContextMenu m = new ContextMenu();
            foreach (Work x in Work.All)
            {
                Work one = x;
                m.MenuItems.Add(one == null ? new MenuItem("-") : new MenuItem(one.Label, delegate { Ask(one); }));
            }
            m.Show(work, new Point(0, work.Height));
        }

        /// <summary>The AIs there is no button for.</summary>
        void Others(Control below)
        {
            ContextMenu m = new ContextMenu();
            string now = engine.S.Ai;
            foreach (string name in Ai.Names)
            {
                if (Array.IndexOf(main, name) >= 0) continue;
                string one = name;
                string[] models = name == Ai.Computer ? Local.Models : new string[0];
                if (models.Length > 1)
                    foreach (string model in models)
                    {
                        string its = model;
                        Add(m, name + ": " + model, now == name && engine.Model == model, delegate { pick(its); Take(one); });
                    }
                else Add(m, name == Ai.Own && engine.S.AiName != "" ? engine.S.AiName : name + (models.Length > 0 ? ": " + models[0] : ""), now == name, delegate { Take(one); });
            }
            m.Show(below, new Point(0, below.Height));
        }

        static void Add(ContextMenu m, string text, bool on, EventHandler click)
        {
            MenuItem i = new MenuItem(text.Replace("&", "&&"), click);
            i.RadioCheck = true; i.Checked = on;
            m.MenuItems.Add(i);
        }

        /// <summary>The user has chosen who is to answer.</summary>
        void Take(string name)
        {
            drive = name == Ai.Files;
            if (!drive) choose(name);
            BeginInvoke(new MethodInvoker(delegate { Fresh(); words.Focus(); }));       // not here: the button that was pressed goes with it
        }

        // ---------- what it shows ----------
        static readonly string[] main = { Ai.Gpt, "Claude", "Google Gemini" };

        /// <summary>Shows the AIs, the settings and the news as they are now.</summary>
        public void Fresh()
        {
            Standard s = engine.S;
            string own = s.AiName == "" ? Ai.Own : s.AiName, on = drive ? Ai.Files : s.Ai, now = own + "\n" + on + "\n" + s.AiLink + "\n" + Local.Models.Length;
            if (now != shown)
            {
                shown = now;
                SuspendLayout();
                while (who.Controls.Count > 0) who.Controls[0].Dispose();
                List<string> all = new List<string>(main);
                all.Add(Ai.Files);
                if (Local.Models.Length > 0) all.Add(Ai.Computer);
                if (s.AiLink != "") all.Add(Ai.Own);
                if (!all.Contains(s.Ai)) all.Add(s.Ai);
                foreach (string name in all) { string one = name; Add(name == Ai.Own ? own : name == Ai.Files ? "Drive" : name.Replace("Google ", "").Replace("Microsoft ", ""), name == on, delegate { Take(one); }); }
                Button more = Add("Aur AI ▼", false, null);
                more.Click += delegate { Others(more); };
                ResumeLayout(true);
            }
            filling = true; each.Checked = s.Popup; filling = false;
            string[] f = engine.Files;
            none.Visible = f.Length > 0;
            Question q = engine.Open;
            stop.Visible = q != null && q.To.Direct;
            says.Text = (f.Length == 0 ? "" : "File judi hai: " + System.IO.Path.GetFileName(f[0]) + (f.Length > 1 ? " aur " + (f.Length - 1) : "") + "\n") +
                (engine.News != "" ? engine.News : "Jawab isi file me aayega, jahan cursor hai.");
            chat.Visible = Native.There(Browser.Window);
        }

        Button Add(string text, bool on, EventHandler click)
        {
            Button b = new Button();
            b.Text = text; b.AccessibleName = text + (on ? " (chuna hua)" : ""); b.AutoSize = true; b.AutoSizeMode = AutoSizeMode.GrowAndShrink; b.UseMnemonic = false;
            b.FlatStyle = FlatStyle.Flat; b.FlatAppearance.BorderColor = on ? Blue : Color.Silver; b.BackColor = on ? Blue : Color.White; b.ForeColor = on ? Color.White : Color.Black;
            b.Margin = Pad(0, 0, 4, 4);
            b.Click += click;
            who.Controls.Add(b);
            return b;
        }

        // ---------- where it is ----------
        /// <summary>Asked for by the user: it comes, whatever the setting, and he can write at once.</summary>
        public void Open()
        {
            IntPtr h = Native.OfficeWindow();
            if (h == IntPtr.Zero) { engine.Tell("Pehle Word ya Excel kholein."); return; }
            shut.Remove(h); wanted = h;
            if (Native.FrontWindow != h) Native.Front(h);
            Stand(h);
            BeginInvoke(new MethodInvoker(delegate { Native.Front(Handle); Activate(); words.Focus(); }));       // when the other window has come to rest
        }

        /// <summary>Comes with a file and goes when the user is somewhere else.</summary>
        public void Follow()
        {
            IntPtr f = Native.FrontWindow;
            if (Visible && f == Handle) return;
            if (Native.InFront && !engine.Guide && !shut.Contains(f) && (f == wanted || engine.S.Popup && (Visible && f == host || Native.Paper(f)))) Stand(f);
            else if (Visible) Hide();
        }

        /// <summary>Stands in the lower right corner of that window, beside the page, or where the user has moved it. Without room beside our own windows it stays away, unless the user has asked for it.</summary>
        void Stand(IntPtr h)
        {
            if (h != host) { host = h; off = Point.Empty; shut.RemoveAll(delegate(IntPtr x) { return !Native.There(x); }); }
            if (!Visible) Fresh();
            Rectangle r = Native.Bounds(h), all = Screen.FromHandle(h).WorkingArea;
            r.Intersect(all);
            Point p = new Point(r.Right - Width - Px(24) + off.X, r.Bottom - Height - Px(52) + off.Y);
            p = new Point(Math.Max(all.Left, Math.Min(p.X, all.Right - Width)), Math.Max(all.Top, Math.Min(p.Y, all.Bottom - Height)));
            if (moving) return;
            Rectangle at = Beside(new Rectangle(p, Size));
            if (at.Left < all.Left)                                             // no room beside them
            {
                if (h != wanted) { if (Visible) Hide(); return; }
                at.Location = p;
            }
            if (Location != at.Location) Location = at.Location;
            if (!Visible) Show();
        }

        /// <summary>This place, or the next one to the left where it does not cover another window of Page Setter.</summary>
        Rectangle Beside(Rectangle at)
        {
            for (int i = 0; i < Application.OpenForms.Count; i++)
            {
                Form f = Application.OpenForms[i];
                if (f == this || !f.Visible || f.WindowState == FormWindowState.Minimized || !f.Bounds.IntersectsWith(at)) continue;
                at.X = f.Left - at.Width - Px(8); i = -1;                       // it can meet another one there
            }
            return at;
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x231) moving = true;                                  // WM_ENTERSIZEMOVE, WM_EXITSIZEMOVE: the user drags it
            base.WndProc(ref m);
            if (m.Msg != 0x232) return;
            moving = false;
            Rectangle r = Native.Bounds(host);
            r.Intersect(Screen.FromHandle(host).WorkingArea);
            off = new Point(Left - (r.Right - Width - Px(24)), Top - (r.Bottom - Height - Px(52)));
        }

        /// <summary>It gets higher with what it says: then upwards, so that all of it stays to be seen.</summary>
        protected override void OnSizeChanged(EventArgs e) { base.OnSizeChanged(e); if (Visible && host != IntPtr.Zero) Stand(host); }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            bool here = Native.FrontWindow == Handle;                           // else the user has gone on to another file already
            if (Keep(e)) { shut.Add(host); wanted = IntPtr.Zero; if (here) Native.Front(host); }
            base.OnFormClosing(e);
        }
    }
}
