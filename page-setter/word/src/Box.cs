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
        readonly Converter<string, bool> choose;
        readonly FlowLayoutPanel who = new FlowLayoutPanel();
        readonly TextBox words = new TextBox();
        readonly Label says = new Label();
        readonly Button chat, none;
        readonly CheckBox each = new CheckBox();
        readonly List<IntPtr> shut = new List<IntPtr>();                        // the windows for which the user has closed it
        IntPtr host, wanted;                                                    // the window of Word or Excel it stands beside; the one for which the user has asked for it
        Point off;                                                              // how far the user has moved it away from its corner
        bool drive, filling, moving;                                            // drive: the answer is to come from the files in Google Drive, without an AI
        string shown;                                                           // the choice of AIs as it stands there

        /// <param name="choose">Takes the name of the AI the user has chosen here.</param>
        /// <param name="popup">Takes whether it comes with every file.</param>
        public Box(Engine engine, Converter<string, bool> choose, Converter<bool, bool> popup, MethodInvoker attach) : base("AI se poochho")
        {
            this.engine = engine; this.choose = choose;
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
                if (e.KeyCode == Keys.A && e.Control) { e.SuppressKeyPress = true; words.SelectAll(); }
                if (e.KeyCode != Keys.Enter || e.Shift) return;
                e.SuppressKeyPress = true;
                Ask();
            };
            rows.Controls.Add(words);
            FlowLayoutPanel line = Line(Push("Poochho", delegate { Ask(); }), Push("File jodo", delegate { attach(); }), none = Push("Hatao", delegate { engine.Files = new string[0]; engine.Tell("File hata di. Ab sawal bina file ke jayega."); }));
            line.Margin = Pad(0, 6, 0, 4);
            Put(rows, line);
            says.UseMnemonic = false; says.BackColor = Color.FromArgb(238, 243, 250); says.Padding = Pad(6, 4, 6, 4); says.Margin = Pad(0, 0, 0, 4);
            says.MinimumSize = new Size(Px(Wide), 0); says.MaximumSize = new Size(Px(Wide), 0);
            Put(rows, says);
            chat = Push("Wahi chat kholo", delegate { Native.Front(Browser.Window); });
            chat.Margin = Pad(0, 0, 0, 4);
            Put(rows, chat);
            each.Text = "Har file ke saath khulo"; each.Margin = new Padding(0);
            each.CheckedChanged += delegate { if (!filling) popup(each.Checked); };
            Put(rows, each);
            Controls.Add(rows);
        }

        protected override bool ShowWithoutActivation { get { return true; } }      // the user may be writing

        protected override CreateParams CreateParams { get { CreateParams p = base.CreateParams; p.ExStyle |= 8; return p; } }       // always on top; it is only there while Word or Excel is in front

        /// <summary>Asks the chosen AI. The answer comes into the file by itself.</summary>
        void Ask()
        {
            string text = words.Text.Trim();
            if (text == "") { engine.Tell("Pehle yahan sawal likhein."); return; }
            engine.Ask(text, drive ? Ai.Files : null, delegate { try { BeginInvoke(new MethodInvoker(delegate { if (words.Text.Trim() == text) words.Text = ""; })); } catch (InvalidOperationException) { } });
        }

        // ---------- what it shows ----------
        /// <summary>Shows the AIs, the settings and the news as they are now.</summary>
        public void Fresh()
        {
            Standard s = engine.S;
            string own = s.AiName == "" ? Ai.Own : s.AiName, now = own + "\n" + (drive ? Ai.Files : s.Ai);
            if (now != shown)
            {
                shown = now;
                SuspendLayout();
                while (who.Controls.Count > 0) who.Controls[0].Dispose();
                foreach (string name in new string[] { Ai.Gpt, "Claude", "Google Gemini", Ai.Files, Ai.Own }) Add(name, name == Ai.Own ? own : name == Ai.Files ? "Drive" : name.Replace("Google ", ""), name == (drive ? Ai.Files : s.Ai));
                ResumeLayout(true);
            }
            filling = true; each.Checked = s.Popup; filling = false;
            string[] f = engine.Files;
            none.Visible = f.Length > 0;
            says.Text = (f.Length == 0 ? "" : "File judi hai: " + System.IO.Path.GetFileName(f[0]) + (f.Length > 1 ? " aur " + (f.Length - 1) : "") + "\n") +
                (engine.News != "" ? engine.News : "Jawab isi file me aayega, jahan cursor hai.");
            chat.Visible = Native.There(Browser.Window);
        }

        void Add(string name, string text, bool on)
        {
            Button b = new Button();
            b.Text = text; b.AccessibleName = text + (on ? " (chuna hua)" : ""); b.AutoSize = true; b.AutoSizeMode = AutoSizeMode.GrowAndShrink; b.UseMnemonic = false;
            b.FlatStyle = FlatStyle.Flat; b.FlatAppearance.BorderColor = on ? Blue : Color.Silver; b.BackColor = on ? Blue : Color.White; b.ForeColor = on ? Color.White : Color.Black;
            b.Margin = Pad(0, 0, 4, 4);
            b.Click += delegate
            {
                drive = name == Ai.Files;
                if (!drive) choose(name);
                BeginInvoke(new MethodInvoker(delegate { Fresh(); words.Focus(); }));        // not here: this button goes with it
            };
            who.Controls.Add(b);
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
            if (Keep(e)) { shut.Add(host); wanted = IntPtr.Zero; Native.Front(host); }
            base.OnFormClosing(e);
        }
    }
}
