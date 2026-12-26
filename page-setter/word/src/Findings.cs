using System;
using System.Collections.Generic;
using System.Drawing;
using System.Text.RegularExpressions;
using System.Windows.Forms;

namespace PageSetter
{
    /// <summary>The window with the list of mistakes. It stays above Word; a click on a mistake shows it there, and only the ticked ones are put right.</summary>
    sealed class Findings : Sheet
    {
        const int Most = 500;                                                   // rows at once; the others come when these are done

        readonly Engine engine;
        readonly ListView list = new ListView();
        readonly Label head = new Label(), about = new Label();
        readonly Button fix, skip, back;
        readonly Dictionary<string, bool> ticks = new Dictionary<string, bool>();       // what the user has ticked or cleared
        Mistake[] shown;
        Mistake last;                                                           // the one the user looks at
        bool filling;

        public Findings(Engine engine) : base("Grammar aur spelling - Page Setter")
        {
            this.engine = engine;
            Rectangle r = Screen.PrimaryScreen.WorkingArea;
            Size = new Size(Math.Min(Px(640), r.Width), Math.Min(Px(430), r.Height));
            Location = new Point(r.Right - Width - Px(24), r.Bottom - Height - Px(12));
            MinimumSize = new Size(Math.Min(Px(560), r.Width), Math.Min(Px(300), r.Height));
            MinimizeBox = MaximizeBox = false; TopMost = true;

            TableLayoutPanel all = Rows();
            all.AutoSize = false; all.Dock = DockStyle.Fill; all.Padding = Pad(12, 8, 12, 10);
            head.Font = new Font(Font, FontStyle.Bold); head.Margin = Pad(0, 0, 0, 4);
            Put(all, head);
            list.View = View.Details; list.CheckBoxes = true; list.FullRowSelect = true; list.MultiSelect = false; list.HideSelection = false; list.HeaderStyle = ColumnHeaderStyle.Nonclickable;
            list.Columns.Add("Galat"); list.Columns.Add("Sahi"); list.Columns.Add("Kyon");
            list.SizeChanged += delegate { int w = list.Width - SystemInformation.VerticalScrollBarWidth - 4, part = w * 31 / 100; list.Columns[0].Width = list.Columns[1].Width = part; list.Columns[2].Width = w - 2 * part; };
            list.Dock = DockStyle.Fill; list.Margin = new Padding(0); list.AccessibleName = "Galtiyan";
            all.Controls.Add(list);
            about.Dock = DockStyle.Fill; about.Height = Px(54); about.AutoEllipsis = true; about.UseMnemonic = false; about.ForeColor = Gray; about.Margin = Pad(0, 6, 0, 6);
            all.Controls.Add(about);
            fix = Push("Tick wali theek karo", delegate { Fix(); });
            skip = Push("Yeh sahi hai, chhodo", delegate { Skip(); });
            back = Push("Chhode hue wapas lao", delegate { engine.Do(delegate(Here w) { engine.Checker.Unskip(); engine.Tell("Chhode hue shabd phir se jaanche jayenge."); }); });
            Put(all, Line(fix, skip, back));
            Put(all, Line(Push("AI se bhi jaanch karao", delegate { engine.Do(engine.Review); })));
            all.RowStyles.Add(new RowStyle()); all.RowStyles.Add(new RowStyle(SizeType.Percent, 100)); for (int i = 0; i < 3; i++) all.RowStyles.Add(new RowStyle());
            Controls.Add(all);

            list.ItemChecked += delegate(object o, ItemCheckedEventArgs e) { if (filling) return; ticks[Key((Mistake)e.Item.Tag)] = e.Item.Checked; Count(); };
            list.SelectedIndexChanged += delegate { if (!filling && list.SelectedItems.Count > 0) Look((Mistake)list.SelectedItems[0].Tag); };
        }

        static string Key(Mistake m) { return m.Slip.Wrong + "\n" + m.Slip.Right; }

        /// <summary>Shows the list as it is now, with the user's ticks and at the same place.</summary>
        public void Fresh()
        {
            Mistake[] now = engine.Checker.Found;
            head.Text = engine.Checker.State + (now.Length > Most ? " Pehli " + Most + " yahan hain." : "");
            back.Visible = engine.Checker.Skipped;
            if (now == shown) return;
            shown = now; filling = true;
            int top = list.TopItem == null ? 0 : list.TopItem.Index, at = -1;
            ListViewItem[] rows = new ListViewItem[Math.Min(now.Length, Most)];
            for (int i = 0; i < rows.Length; i++)
            {
                Slip s = now[i].Slip;
                ListViewItem r = rows[i] = new ListViewItem(new string[] { s.Short(s.Wrong), s.Short(s.Right), s.Why });
                bool tick;
                r.Tag = now[i]; r.Checked = ticks.TryGetValue(Key(now[i]), out tick) ? tick : s.Sure;
                if (last != null && now[i].Paragraph == last.Paragraph && s.At == last.Slip.At && s.Wrong == last.Slip.Wrong) at = i;
            }
            list.BeginUpdate();
            list.Items.Clear(); list.Items.AddRange(rows);
            if (rows.Length > 0) list.EnsureVisible(rows.Length - 1);           // so that the next one comes to the top
            if (rows.Length > 0) list.EnsureVisible(Math.Min(top, rows.Length - 1));
            if (at >= 0) rows[at].Selected = true; else { last = null; about.Text = "Kisi galti par click karein: woh Word me dikhegi. Jo theek karni hain, unhe tick karein."; }
            list.EndUpdate();
            filling = false;
            Count();
        }

        void Count()
        {
            int n = list.CheckedItems.Count;
            fix.Text = "Tick wali theek karo (" + n + ")"; fix.Enabled = n > 0;
            skip.Enabled = last != null;
        }

        /// <summary>Shows one mistake here in its sentence, and in Word.</summary>
        void Look(Mistake m)
        {
            last = m;
            string p = m.Paragraph;
            int a = Math.Max(0, m.Slip.At - 70), z = Math.Min(p.Length, m.Slip.End + 70);
            while (a > 0 && Grammar.Letter(p[a - 1])) a--;
            while (z < p.Length && Grammar.Letter(p[z])) z++;
            about.Text = (a > 0 ? "..." : "") + Regex.Replace(p.Substring(a, m.Slip.At - a) + "[ " + m.Slip.Old + " ]" + p.Substring(m.Slip.End, z - m.Slip.End), @"[\s\x00-\x1F]+", " ").Trim() + (z < p.Length ? "..." : "") + "\nKyon: " + m.Slip.Why;
            Count();
            engine.Do(delegate(Here w) { if (last == m) engine.Point(w, m); });
        }

        void Fix()
        {
            List<Mistake> ticked = new List<Mistake>();
            foreach (ListViewItem r in list.CheckedItems) ticked.Add((Mistake)r.Tag);
            engine.Do(delegate(Here w) { engine.Correct(w, ticked); });
        }

        void Skip()
        {
            Mistake m = last;
            if (m != null) engine.Do(delegate(Here w) { engine.Checker.Skip(m); engine.Tell("'" + m.Slip.Wrong + "' ab galti nahi mana jayega."); });
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); }
            base.OnFormClosing(e);
        }
    }
}
