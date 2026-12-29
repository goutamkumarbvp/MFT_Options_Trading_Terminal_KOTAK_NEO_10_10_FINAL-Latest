// The window beside the page. It comes with every file that is opened in Word or Excel: the user chooses the AI and asks there. The answer comes into that file, where the cursor is, or stays here,
// or the AI changes the file itself. What was said is kept here, and the last answer can be changed, or taken back.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;

namespace PageSetter
{
    sealed class Box : Sheet
    {
        const int Wide = 332;

        /// <param name="model">Which one of that AI, or null: the same as before.</param>
        public delegate void Choice(string ai, string model);

        readonly Engine engine;
        readonly Choice choose;
        readonly Converter<bool, bool> sign;
        readonly TableLayoutPanel rows = Rows();
        readonly FlowLayoutPanel who = new FlowLayoutPanel();
        readonly TextBox words = new TextBox();
        readonly Label says = new Label(), ask = new Label();
        readonly TalkText talk = new TalkText();
        readonly FlowLayoutPanel join = new FlowLayoutPanel(), modes = new FlowLayoutPanel(), after = new FlowLayoutPanel(), tips = new FlowLayoutPanel();
        readonly Button chat, none, stop, work, clear;
        readonly CheckBox each = new CheckBox(), page = new CheckBox();
        readonly Dot dot;
        Mode mode = Mode.Into;
        string told = "", done, tipped, set, offered = "";                      // what stands in the talk, below it, in the tips, in the modes and in the offer to sign in
        int before;                                                             // how much the engine had told when this file came: that was about another one
        readonly List<IntPtr> shut = new List<IntPtr>();                        // the windows for which the user has closed it
        IntPtr host, wanted;                                                    // the window of Word or Excel it stands beside; the one for which the user has asked for it
        Point off;                                                              // how far the user has moved it away from its corner
        bool drive, filling, moving, held, unseen;                              // drive: the answer is to come from the files in Google Drive, without an AI; held: Enter is still down; unseen: what was said last is still to be scrolled to
        string shown, last = "";                                                // the choice of AIs as it stands there; the last question
        int asked, tall, pieces, look;                                          // when that was; how high the window beside it was when the talk got its size; how many pieces the talk has; how many times its end may still be brought back into sight; 0 when the user scrolls
        readonly Dictionary<Control, int> moved = new Dictionary<Control, int>();       // when each of these has come to where it is

        /// <param name="choose">Takes the AI the user has chosen here.</param>
        /// <param name="popup">Takes whether it comes with every file.</param>
        /// <param name="sign">Takes whether the user wants to sign in with ChatGPT.</param>
        public Box(Engine engine, Choice choose, Converter<bool, bool> popup, MethodInvoker attach, Converter<bool, bool> sign) : base("AI se poochho")
        {
            this.engine = engine; this.choose = choose; this.sign = sign;
            FormBorderStyle = FormBorderStyle.FixedToolWindow; ShowInTaskbar = false;
            AutoSize = true; AutoSizeMode = AutoSizeMode.GrowAndShrink;
            rows.Padding = Pad(8, 6, 8, 6);
            who.AutoSizeMode = AutoSizeMode.GrowAndShrink; who.MaximumSize = new Size(Px(Wide), 0); who.Margin = new Padding(0);
            Put(rows, who);
            foreach (FlowLayoutPanel f in new FlowLayoutPanel[] { join, modes, after, tips }) { f.AutoSizeMode = AutoSizeMode.GrowAndShrink; f.MaximumSize = new Size(Px(Wide), 0); f.Margin = new Padding(0); }
            join.Visible = false;
            Put(rows, join); Put(rows, modes);
            talk.LinkClicked += delegate(object o, LinkClickedEventArgs e) { if (e.LinkText.StartsWith("http", StringComparison.OrdinalIgnoreCase)) Ai.Open(e.LinkText); };       // an answer must not open anything else
            talk.ReadOnly = true; talk.BorderStyle = BorderStyle.FixedSingle; talk.BackColor = Color.White; talk.Visible = false; talk.AccessibleName = "Baatcheet"; talk.Margin = Pad(0, 2, 0, 4); talk.TabStop = false;
            talk.Size = new Size(Px(Wide), Px(70));
            talk.Touched += delegate { look = 0; };
            rows.Controls.Add(talk);
            Put(rows, after); Put(rows, tips);
            ask.Margin = Pad(0, 4, 0, 2);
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
            words.GotFocus += delegate { Account.Warm(); };
            rows.Controls.Add(words);
            page.Text = "Khuli hui file bhi padhe"; page.Checked = true; page.Margin = Pad(0, 4, 0, 0);
            Put(rows, page);
            FlowLayoutPanel line = Line(Push("Poochho", delegate { Ask(null); }), work = Push("Text par kaam ▼", delegate { Works(); }), Push("File jodo", delegate { attach(); }));
            line.Margin = Pad(0, 6, 0, 4);
            Put(rows, line);
            says.UseMnemonic = false; says.BackColor = Color.FromArgb(238, 243, 250); says.Padding = Pad(6, 4, 6, 4); says.Margin = Pad(0, 0, 0, 4);
            says.MinimumSize = new Size(Px(Wide), 0); says.MaximumSize = new Size(Px(Wide), 0);
            Put(rows, says);
            FlowLayoutPanel now = Line(clear = Push("Nayi baat", Meant(delegate { Talk.Clear(host); engine.Accept(); })),
                none = Push("File hatao", Meant(delegate { engine.Files = new string[0]; engine.Tell("File hata di. Ab sawal bina file ke jayega."); })),
                stop = Push("Roko", delegate { engine.Do(engine.Forget); engine.Tell("Rok diya."); }), chat = Push("Wahi chat kholo", Meant(delegate { Native.Front(Browser.Window); })));       // only what there is something to do for; what goes by itself is last, so that no other one moves
            now.Margin = new Padding(0); stop.Margin = chat.Margin = none.Margin = clear.Margin = Pad(0, 0, 8, 4);
            Put(rows, now);
            foreach (Control c in new Control[] { this, who, join, modes, after, tips, now, chat, none, clear }) Watch(c);
            each.Text = "Har file ke saath khulo"; each.Margin = new Padding(0);
            each.CheckedChanged += delegate { if (!filling) popup(each.Checked); };
            Put(rows, each);
            Controls.Add(rows);
            dot = new Dot(Open);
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
            if (Twice(text)) return;
            if (work != null && drive) { engine.Tell("Yeh kaam AI karta hai. Pehle upar ChatGPT, Claude, Gemini ya koi aur AI chunein."); return; }
            engine.Ask(text, drive ? Ai.Files : null, work, work != null || drive && mode == Mode.Change ? Mode.Into : mode, page.Checked, order ? (System.Threading.ThreadStart)delegate { } : delegate { try { BeginInvoke(new MethodInvoker(delegate { if (words.Text.Trim() == text) words.Text = ""; })); } catch (InvalidOperationException) { } });
        }

        /// <summary>Whether this was asked just now: it was a double click.</summary>
        bool Twice(string text)
        {
            if (text == last && Environment.TickCount - asked < 800) return true;
            last = text; asked = Environment.TickCount;
            return false;
        }

        /// <summary>Asks this at once, as if the user had written it.</summary>
        void Ask(string text, Mode how)
        {
            if (Twice(text)) return;
            if (drive) { engine.Tell("Yeh kaam AI karta hai. Pehle upar ChatGPT, Claude, Gemini ya koi aur AI chunein."); return; }
            engine.Ask(text, null, null, how, true, delegate { });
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
            Drop(m, work);
        }

        /// <summary>The AIs there is no button for, and how ChatGPT is to be asked.</summary>
        void Others(Control below)
        {
            ContextMenu m = new ContextMenu();
            string now = engine.S.Ai, way = engine.S.GptModel;
            if (Account.On)
            {
                List<KeyValuePair<string, string>> all = new List<KeyValuePair<string, string>>(Account.Models);
                all.Insert(0, new KeyValuePair<string, string>("", ": seedha jawab"));
                all.Add(new KeyValuePair<string, string>(Account.Site, " ki website (Copy wala)"));
                foreach (KeyValuePair<string, string> x in all)
                {
                    string its = x.Key;
                    Add(m, Ai.Gpt + (its == "" || its == Account.Site ? "" : ": ") + x.Value, now == Ai.Gpt && way == its, delegate { Take(Ai.Gpt, its); });
                }
                m.MenuItems.Add("-");
            }
            foreach (string name in Ai.Names)
            {
                if (Array.IndexOf(main, name) >= 0) continue;
                string one = name;
                string[] models = name == Ai.Computer ? Local.Models : new string[0];
                if (models.Length > 1)
                    foreach (string model in models)
                    {
                        string its = model;
                        Add(m, name + ": " + model, now == name && engine.Model == model, delegate { Take(one, its); });
                    }
                else Add(m, name == Ai.Own && engine.S.AiName != "" ? engine.S.AiName : name + (models.Length > 0 ? ": " + models[0] : ""), now == name, delegate { Take(one, null); });
            }
            Drop(m, below);
        }

        /// <summary>Opens a list under a button. It belongs to the row of the button: that one stays when the button itself is made anew meanwhile, and the choice arrives.</summary>
        static void Drop(ContextMenu m, Control below) { m.Show(below.Parent, new Point(below.Left, below.Bottom)); }

        static void Add(ContextMenu m, string text, bool on, EventHandler click)
        {
            MenuItem i = new MenuItem(text.Replace("&", "&&"), click);
            i.RadioCheck = true; i.Checked = on;
            m.MenuItems.Add(i);
        }

        /// <summary>The user has chosen who is to answer.</summary>
        void Take(string name, string model)
        {
            drive = name == Ai.Files;
            if (!drive) choose(name, model);
            BeginInvoke(new MethodInvoker(delegate { Fresh(); words.Focus(); }));       // not here: the button that was pressed goes with it
        }

        // ---------- what it shows ----------
        static readonly string[] main = { Ai.Gpt, "Claude", "Google Gemini" };

        /// <summary>Shows the AIs, the settings and the news as they are now.</summary>
        public void Fresh()
        {
            SuspendLayout(); rows.SuspendLayout();                              // all of it in one go, so that nothing jumps
            Standard s = engine.S;
            string own = s.AiName == "" ? Ai.Own : s.AiName, on = drive ? Ai.Files : s.Ai, now = own + "\n" + on + "\n" + s.AiLink + "\n" + Local.Models.Length;
            if (now != shown)
            {
                shown = now;
                while (who.Controls.Count > 0) who.Controls[0].Dispose();
                List<string> all = new List<string>(main);
                all.Add(Ai.Files);
                if (Local.Models.Length > 0) all.Add(Ai.Computer);
                if (s.AiLink != "") all.Add(Ai.Own);
                if (!all.Contains(s.Ai)) all.Add(s.Ai);
                foreach (string name in all) { string one = name; Add(name == Ai.Own ? own : name == Ai.Files ? "Drive" : name.Replace("Google ", "").Replace("Microsoft ", ""), name == on, delegate { Take(one, null); }); }
                Button more = Add("Aur AI ▼", false, null);
                more.Click += delegate { Others(more); };
            }
            filling = true; each.Checked = s.Popup; filling = false;
            Say();
            Join(); Modes(); After(); Tips();
            page.Visible = mode == Mode.Chat && !drive;
            clear.Visible = told != "";
            string[] f = engine.Files;
            none.Visible = f.Length > 0;
            Question q = engine.Open;
            stop.Visible = q != null && q.To.Direct;
            says.Text = (f.Length == 0 ? "" : "File judi hai: " + System.IO.Path.GetFileName(f[0]) + (f.Length > 1 ? " aur " + (f.Length - 1) : "") + "\n") +
                (engine.Count != before || q != null ? engine.News : "Jawab isi file me aayega, jahan cursor hai.");
            chat.Visible = Native.There(Browser.Window);
            rows.ResumeLayout(true);
            Grow();                                                             // not only when there is something new: what stands around the talk may have come or gone
            ResumeLayout(true);
            Down();
        }

        bool Sheets { get { return Native.IsExcel(host); } }

        /// <summary>Writes what was said beside this file, unless it stands there already.</summary>
        void Say()
        {
            List<string> all = new List<string>();                              // who is speaking, and what is said
            foreach (Turn t in Talk.Of(host))
            {
                bool stays = t.Question.Mode == Mode.Chat || t.Question.Table != null;
                string text = t.Shown;
                if (text == null && (stays || !t.Ended)) text = Plain(t.Answer);
                if (t.Ended && stays) t.Shown = text;
                all.Add("Aap: "); all.Add(Talk.Cut(t.Asked, 300));
                all.Add(t.Question.To.Name + ": "); all.Add(!t.Ended ? text == "" ? "..." : text : !stays ? t.Note : text + (t.Note == "" ? "" : "\n" + t.Note));
            }
            string now = string.Join("\n", all.ToArray());
            if (now == told) return;
            string more = all.Count == pieces && now.StartsWith(told, StringComparison.Ordinal) ? now.Substring(told.Length) : "";       // an answer that is just being written: only what is new
            told = now; pieces = all.Count;
            if (more != "")
            {
                unseen |= AtEnd || look > 0;
                Write(more, Color.Black);
                return;
            }
            unseen = true;
            talk.Clear();
            for (int i = 0; i < all.Count; i += 2)
            {
                Write((i % 4 == 0 && i > 0 ? "\n" : "") + all[i], i % 4 == 0 ? Blue : Green);
                Write(all[i + 1] + (i + 2 < all.Count ? "\n" : ""), Color.Black);
            }
            talk.Visible = now != "";
        }

        /// <summary>Goes to what was said last. A window that is not there does not scroll, so then it is done when it comes.</summary>
        void Down() { if (unseen && talk.Visible) { unseen = false; look = 10; Native.Bottom(talk.Handle); } }

        /// <summary>Whether the end of the talk is in sight. When the user reads further up, that stays.</summary>
        bool AtEnd { get { return Native.Below(talk.Handle, talk.ClientSize.Height) < talk.Font.Height; } }

        void Write(string text, Color colour) { talk.SelectionStart = talk.TextLength; talk.SelectionColor = colour; talk.AppendText(text); }

        /// <summary>An answer without the signs for headings and bold letters. Where its facts are from stands below it.</summary>
        static string Plain(string answer)
        {
            System.Text.StringBuilder b = new System.Text.StringBuilder();
            List<string> from = new List<string>();
            Action<Run> source = delegate(Run r) { if (r.Link != null && r.Text != r.Link && !from.Contains(r.Link)) from.Add(r.Link); };
            foreach (Block x in Answer.Markdown(answer))
            {
                x.Runs.ForEach(source);
                if (x.Rows == null) b.Append(x.Kind != "li" ? "" : new string(' ', 3 * x.Level) + (x.Number > 0 ? x.Count : "• ")).Append(x.Text.Trim()).Append('\n');
                else foreach (List<List<Run>> r in x.Rows) { b.Append(string.Join(" | ", r.ConvertAll<string>(Grid.Plain).ToArray())).Append('\n'); foreach (List<Run> c in r) c.ForEach(source); }
            }
            return b.ToString().TrimEnd('\n') + (from.Count == 0 ? "" : "\n\n" + string.Join("\n", from.ToArray()));
        }

        /// <summary>The talk gets as high as there is room beside the page.</summary>
        void Grow()
        {
            if (told == "" || told == "-") return;
            Rectangle r = Native.Bounds(host);
            tall = r.Height;
            r.Intersect(Screen.FromHandle(host).WorkingArea);
            int one = talk.Font.Height, need = Math.Max(talk.GetLineFromCharIndex(talk.TextLength) * one, talk.GetPositionFromCharIndex(talk.TextLength).Y - talk.GetPositionFromCharIndex(0).Y) + 2 * one;       // not every Windows tells the position while the window is not there
            if (engine.Open != null) need += 5 * one - need % (5 * one);        // by some lines at once while an answer is being written: what is above it moves each time
            int room = r.Height - Px(110) - (rows.PreferredSize.Height - talk.Height) - (Height - ClientSize.Height);
            Size to = new Size(Px(Wide), Math.Max(Px(70), Math.Min(need, Math.Min(Px(420), room))));
            if (talk.Size == to) return;
            unseen |= AtEnd || look > 0;                                        // with less room the end would go out of sight
            talk.Size = to;
        }

        /// <summary>Offers to sign in with ChatGPT while that is the chosen one, until the user has done so or does not want to.</summary>
        void Join()
        {
            Standard s = engine.S;
            string now = Account.Busy ? "busy" : !drive && s.Ai == Ai.Gpt && s.Offer && !Account.On && !Account.Barred ? "offer" : "";
            if (now == offered) return;
            offered = now;
            Fill(join, delegate
            {
                if (now == "") return;
                Label l = new Label();
                l.AutoSize = true; l.MaximumSize = new Size(Px(Wide), 0); l.Margin = Pad(0, 2, 0, 4);
                l.Text = now == "busy" ? "Browser me ChatGPT me login karke ijazat dein. Jud jane par yahan khud dikhega." : "Jawab bina Copy dabaye seedha file me aaye: ek baar sign in karein (ChatGPT ka Plus ya Pro plan chahiye).";
                join.Controls.Add(l);
                join.SetFlowBreak(l, true);
                if (now == "busy") { Add(join, "Rehne do", false, delegate { Account.Cancel(); }); return; }
                Add(join, "Sign in with ChatGPT", true, delegate { sign(true); });
                Add(join, "Baad me", false, delegate { sign(false); });
            });
        }

        void Modes()
        {
            string now = mode + "\n" + Sheets;
            if (now == set) return;
            set = now;
            ask.Text = mode != Mode.Change ? "Sawal likhein, phir Enter:" : Sheets ? "Table me kya karna hai? Likhkar Enter:" : "Page me kya badalna hai? Likhkar Enter:";
            Fill(modes, delegate
            {
                Add(modes, Sheets ? "Sheet me likho" : "Page me likho", mode == Mode.Into, delegate { Turned(Mode.Into); });
                Add(modes, "Baat karo", mode == Mode.Chat, delegate { Turned(Mode.Chat); });
                Add(modes, Sheets ? "Sheet par kaam" : "Page badlo", mode == Mode.Change, delegate { Turned(Mode.Change); });
            });
        }

        void Turned(Mode to)
        {
            mode = to;
            engine.Tell(to == Mode.Into ? "Jawab isi file me aayega, jahan cursor hai." : to == Mode.Chat ? "Jawab yahin box me aayega. File me kuch nahi badlega." :
                Sheets ? "Table me click karein, phir likhein kya karna hai: naya column, chart, kram, filter, rang ya hisaab." : "Likhein ki page me kya badalna hai. AI khud badlega. Sirf ek hissa badalna ho to use chun lein.");
            BeginInvoke(new MethodInvoker(delegate { Fresh(); words.Focus(); }));
        }

        /// <summary>What the user can do with the last answer.</summary>
        void After()
        {
            Made m = engine.Last(host);
            Question ready = engine.Ready(host);
            Turn[] all = Talk.Of(host);
            Turn last = all.Length == 0 ? null : all[all.Length - 1];
            bool said = last != null && last.Ended && last.Answer != "" && last.Question.Mode == Mode.Chat, acted = engine.Acted && Sheets && ready == null;
            if (engine.Open != null) { m = null; said = acted = false; ready = null; }
            string now = (m == null ? "" : m.At + "/" + m.Versions.Count) + "\n" + (ready != null) + "\n" + said + "\n" + acted + "\n" + Sheets;
            if (now == done) return;
            done = now;
            Fill(after, delegate
            {
                if (ready != null)
                {
                    Add(after, Sheets ? "Sheet me karo" : "Badlaav karo", true, delegate { engine.Do(engine.Apply); });
                    Add(after, "Rehne do", false, delegate { engine.Accept(); engine.Tell("Theek hai, kuch nahi badla."); });
                }
                else if (said && m == null)
                {
                    Add(after, Sheets ? "Sheet me daalo" : "Page me daalo", false, delegate { engine.Take(last); });
                    Add(after, "Copy", false, delegate { engine.Tell(Native.Copy(last.Answer.Replace("\r\n", "\n").Replace("\n", "\r\n")) ? "Copy ho gaya." : "Copy nahi hua, dobara dabayein."); });
                }
                else if (m != null || acted)
                {
                    Add(after, "Rakho", false, delegate { engine.Accept(); engine.Tell("Theek hai, jawab rakh liya."); });
                    if (m != null && m.Versions.Count > 0)
                    {
                        Add(after, "Dobara likho", false, delegate { engine.Improve(null, "Dobara likho"); });
                        Button other = Add(after, "Aise badlo ▼", false, null);
                        other.Click += delegate { Changes(other); };
                    }
                    Button away = Add(after, "Hatao", false, delegate { engine.Do(engine.Drop); });
                    if (m != null && m.Versions.Count > 1)
                    {
                        after.SetFlowBreak(away, true);                         // the versions in a row of their own
                        Add(after, "<", false, delegate { engine.Flip(-1); }).Enabled = m.At > 0;
                        Label which = new Label(); which.Text = (m.At + 1) + " / " + m.Versions.Count; which.AutoSize = true; which.Margin = Pad(0, 6, 4, 0); after.Controls.Add(which);
                        Add(after, ">", false, delegate { engine.Flip(1); }).Enabled = m.At + 1 < m.Versions.Count;
                    }
                }
            });
        }

        /// <summary>In which way the last answer is to be different.</summary>
        void Changes(Control below)
        {
            ContextMenu m = new ContextMenu();
            string own = words.Text.Trim();
            string[,] all = { { "Chhota karo", "Make it about half as long." }, { "Vistar se likho", "Write it in more detail, about twice as long, without made-up facts." }, { "Aasan bhasha me likho", "Use simple everyday words." },
                { "Sarkari bhasha me likho", "Use the formal language of an Indian office letter." }, { "Hindi me badlo", "Translate it into simple Hindi in Devanagari script." }, { "English me badlo", "Translate it into simple English." }, { "Table bana do", "Put it into a table with headings." } };
            if (own != "") m.MenuItems.Add(new MenuItem("Jaisa box me likha hai: " + Talk.Cut(own, 40).Replace("&", "&&"), delegate { words.Text = ""; engine.Improve(own, own); }));
            for (int i = 0; i < all.GetLength(0); i++) { string label = all[i, 0], wish = all[i, 1]; m.MenuItems.Add(new MenuItem(label, delegate { engine.Improve(wish, label); })); }
            Drop(m, below);
        }

        /// <summary>What could be asked now, for where the user is.</summary>
        void Tips()
        {
            string scene = drive || engine.Open != null || engine.Guide ? "" : Sheets ? "sheet" : engine.Scene;
            if (scene == tipped) return;
            tipped = scene;
            Fill(tips, delegate
            {
                switch (scene)
                {
                    case "empty":
                        Tip("Application", "Chhutti ke liye application likho. Kaaran aur tareekh: ", Mode.Into); Tip("Letter", "Office letter likho. Kise aur kis baare me: ", Mode.Into); Tip("Nibandh", "Nibandh likho. Vishay: ", Mode.Into);
                        break;
                    case "chosen":
                        Tip("Behtar likho", Work.Better); Tip("Chhota karo", Work.Shorter); Tip("Table banao", Work.Tabled);
                        break;
                    case "table":
                        Tip("Data bharo", delegate { engine.Do(engine.Table); }); Tip("Table samjhao", "Is page ki table me kya hai aur usme khaas kya dikhta hai, kuch points me batao.", Mode.Chat);
                        break;
                    case "text":
                        Tip("Saaransh", "Is page ka saaransh kuch chhote points me batao.", Mode.Chat); Tip("Khaas baatein", "Is page ki khaas baatein, kaam ki list (kaun, kab tak) aur khule sawal batao.", Mode.Chat);
                        Tip("Page sudhaaro", "Correct all spelling and grammar mistakes, and make unclear sentences clear.", Mode.Change);
                        break;
                    case "sheet":
                        Tip("Khaas baatein", "Is sheet ke data me khaas kya dikhta hai: sabse bada, sabse chhota, badhat, aur jo ajeeb lage. Kuch points me batao.", Mode.Chat); Tip("Chart", "Make the one chart that shows this data best.", Mode.Change);
                        Tip("Naya column", "Naya column jodo: ", Mode.Change); Tip("Hisaab", "Har ____ ka jod nayi sheet me banao", Mode.Change);
                        break;
                }
            });
        }

        void Tip(string text, EventHandler click) { Button b = Add(tips, text, false, click); b.BackColor = Color.FromArgb(238, 243, 250); }

        void Tip(string text, Work work) { Tip(text, delegate { Ask(work); }); }

        /// <summary>One with a question. When that ends with a blank or has a gap, the user has to write the rest.</summary>
        void Tip(string text, string question, Mode how)
        {
            int gap = question.IndexOf("____");
            if (gap < 0 && !question.EndsWith(" ")) { Tip(text, delegate { Ask(question, how); }); return; }
            Tip(text, delegate { mode = how; words.Text = question; BeginInvoke(new MethodInvoker(delegate { Fresh(); words.Focus(); if (gap < 0) words.Select(question.Length, 0); else words.Select(gap, 4); })); });
        }

        void Fill(FlowLayoutPanel p, MethodInvoker with)
        {
            p.SuspendLayout();
            while (p.Controls.Count > 0) p.Controls[0].Dispose();
            with();
            p.ResumeLayout(true);
            p.Visible = p.Controls.Count > 0;
        }

        Button Add(string text, bool on, EventHandler click) { return Add(who, text, on, click); }

        Button Add(FlowLayoutPanel to, string text, bool on, EventHandler click)
        {
            Button b = new Button();
            b.Text = text; b.AccessibleName = text + (on ? " (chuna hua)" : ""); b.AutoSize = true; b.AutoSizeMode = AutoSizeMode.GrowAndShrink; b.UseMnemonic = false;
            b.FlatStyle = FlatStyle.Flat; b.FlatAppearance.BorderColor = on ? Blue : Color.Silver; b.BackColor = on ? Blue : Color.White; b.ForeColor = on ? Color.White : Color.Black;
            b.Margin = Pad(0, 0, 4, 4);
            if (click != null) { b.Click += Meant(click); Watch(b); }
            to.Controls.Add(b);
            return b;
        }

        /// <summary>Does it only when the button has stood in its place for a moment. A click right after that was meant for what was there before, like the second one of a double click.</summary>
        EventHandler Meant(EventHandler click)
        {
            return delegate(object o, EventArgs e)
            {
                int came, now = Environment.TickCount;
                for (Control c = (Control)o; c != null; c = c.Parent) if (moved.TryGetValue(c, out came) && now - came >= 0 && now - came <= 400) return;
                click(o, e);
            };
        }

        /// <summary>Notes from now on when this moves or comes.</summary>
        void Watch(Control c)
        {
            EventHandler note = delegate { moved[c] = Environment.TickCount; };
            note(null, null);
            c.LocationChanged += note; c.VisibleChanged += note;
            c.Disposed += delegate { moved.Remove(c); };
        }

        // ---------- where it is ----------
        /// <summary>Asked for by the user: it comes, whatever the setting, ready to be written in at once.</summary>
        public void Open() { Open(Native.OfficeWindow()); }

        void Open(IntPtr h)
        {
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
            if (look > 0 && Visible && talk.Visible && !AtEnd) { look--; Native.Sized(talk.Handle, talk.ClientSize.Width, talk.ClientSize.Height); Native.Bottom(talk.Handle); }
            if (Visible && f == Handle) { dot.Hide(); return; }
            if (Native.InFront && !engine.Guide && !shut.Contains(f) && (f == wanted || engine.S.Popup && (Visible && f == host || Native.Paper(f)))) Stand(f);
            else if (Visible) Hide();
            if (Native.InFront && !Visible && !engine.Guide && Native.Paper(f)) dot.Stand(f); else if (dot.Visible && !dot.Capture) dot.Hide();       // not while the mouse is down on it: that takes the front from Word for a moment, and the click would be lost
        }

        /// <summary>Stands in the lower right corner of that window, beside the page, or where the user has moved it. Without room beside our own windows it stays away, unless the user has asked for it.</summary>
        void Stand(IntPtr h)
        {
            if (h != host) { Native.Box = Handle; Native.Beside = host = h; told = "-"; before = engine.Count; off = Point.Empty; if (Visible) Fresh(); shut.RemoveAll(delegate(IntPtr x) { return !Native.There(x); }); }
            if (!Visible) Fresh();
            Rectangle r = Native.Bounds(h), all = Screen.FromHandle(h).WorkingArea;
            if (r.Height != tall) { Grow(); Down(); }
            r.Intersect(all);
            Point p = new Point(r.Right - Width - Px(24) + off.X, r.Bottom - Height - Px(52) + off.Y);
            p = new Point(Math.Max(all.Left, Math.Min(p.X, all.Right - Width)), Math.Max(all.Top, Math.Min(p.Y, all.Bottom - Height)));
            if (moving || Visible && Pressed()) return;                         // what the user presses stays under the mouse
            Rectangle at = Beside(new Rectangle(p, Size), h);
            if (at.Left < all.Left)                                             // no room beside them
            {
                if (h != wanted) { if (Visible) Hide(); return; }
                at.Location = p;
            }
            if (Location != at.Location) Location = at.Location;
            if (!Visible) { Show(); Down(); }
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

        /// <summary>It gets higher with what it says: then upwards, so that its lower edge stays where it is.</summary>
        protected override void SetBoundsCore(int x, int y, int width, int height, BoundsSpecified specified)
        {
            base.SetBoundsCore(x, Visible && !moving && y == Top ? y + Height - height : y, width, height, specified);
        }

        protected override void OnSizeChanged(EventArgs e) { base.OnSizeChanged(e); if (Visible && host != IntPtr.Zero) Stand(host); }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            bool here = Native.FrontWindow == Handle;                           // else the user has gone on to another file already
            if (Keep(e)) { shut.Add(host); wanted = IntPtr.Zero; if (here) Native.Front(host); }
            base.OnFormClosing(e);
        }
    }

    /// <summary>The small round button in the corner of Word and Excel while the window is not there: a click on it brings it.</summary>
    sealed class Dot : Sheet
    {
        readonly List<IntPtr> away = new List<IntPtr>();                        // the windows in which the user does not want it

        public Dot(Action<IntPtr> open) : base("Page Setter AI")
        {
            FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; BackColor = Blue; Cursor = Cursors.Hand; TabStop = false;
            ClientSize = new Size(Px(40), Px(40));
            using (System.Drawing.Drawing2D.GraphicsPath p = new System.Drawing.Drawing2D.GraphicsPath()) { p.AddEllipse(0, 0, Px(40), Px(40)); Region = new Region(p); }
            Paint += delegate(object o, PaintEventArgs e) { using (Font f = new Font(Font.FontFamily, 11f, FontStyle.Bold)) TextRenderer.DrawText(e.Graphics, "AI", f, ClientRectangle, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter); };
            new ToolTip().SetToolTip(this, "AI se poochho (Ctrl+Alt+G). Hatane ke liye right-click.");
            MouseUp += delegate(object o, MouseEventArgs e) { Hide(); if (e.Button == MouseButtons.Left) open(host); else away.Add(host); };
        }

        IntPtr host;

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams { get { CreateParams p = base.CreateParams; p.Style |= unchecked((int)0x80000000); p.ExStyle |= 0x08000088; return p; } }        // a popup, as others cannot be that small; always on top, never with the keyboard, not among the windows for Alt+Tab

        public void Stand(IntPtr h)
        {
            host = h;
            if (away.Contains(h)) { if (Visible) Hide(); return; }
            Rectangle r = Native.Bounds(h);
            r.Intersect(Screen.FromHandle(h).WorkingArea);
            Point p = Beside(new Rectangle(r.Right - Width - Px(30), r.Bottom - Height - Px(56), Width, Height), h).Location;
            if (p.X < r.Left) { if (Visible) Hide(); return; }
            if (Location != p) Location = p;
            if (!Visible) Show();
        }
    }

    /// <summary>The text of a talk, which tells when the user scrolls, clicks or presses a key in it.</summary>
    class TalkText : RichTextBox
    {
        public event EventHandler Touched;

        protected override void WndProc(ref Message m)
        {
            if ((m.Msg == 0x20A || m.Msg == 0xA1 || m.Msg == 0x201 || m.Msg == 0x100) && Touched != null) Touched(this, EventArgs.Empty);       // the wheel, the bar beside it, the text, a key
            base.WndProc(ref m);
        }
    }
}
