using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

namespace PageSetter
{
    /// <summary>The window with the files of Google Drive: all of them, what was read in each, and a search through their names and what stands in them.</summary>
    sealed class Shelf : Sheet
    {
        readonly Engine engine;
        readonly TextBox words = new TextBox();
        readonly ListView list = new ListView();
        readonly Label head = new Label(), about = new Label();
        readonly Button join, open, folder, bring;
        readonly System.Windows.Forms.Timer typed = new System.Windows.Forms.Timer();
        Paper[] all, shown = new Paper[0];

        /// <param name="attach">Takes files for the AI.</param>
        public Shelf(Engine engine, Converter<string[], bool> attach) : base("Google Drive ki files - Page Setter")
        {
            this.engine = engine;
            Rectangle r = Screen.PrimaryScreen.WorkingArea;
            Size = new Size(Math.Min(Px(760), r.Width), Math.Min(Px(500), r.Height));
            Location = new Point(r.Left + (r.Width - Width) / 2, r.Top + (r.Height - Height) / 2);
            MinimumSize = new Size(Math.Min(Px(560), r.Width), Math.Min(Px(340), r.Height));

            TableLayoutPanel rows = Rows();
            rows.AutoSize = false; rows.Dock = DockStyle.Fill; rows.Padding = Pad(12, 8, 12, 10);
            head.Font = new Font(Font, FontStyle.Bold); head.UseMnemonic = false; head.Margin = Pad(0, 0, 0, 6);
            Put(rows, head);
            Control search = Field("Naam, HRMS ID ya koi shabd likhein", words, 300);
            search.Margin = Pad(0, 0, 0, 8);
            Put(rows, search);
            list.View = View.Details; list.FullRowSelect = true; list.HideSelection = false; list.HeaderStyle = ColumnHeaderStyle.Nonclickable; list.VirtualMode = true;       // there can be many thousands
            foreach (string s in new string[] { "File", "Folder", "Kab badli", "Andar" }) list.Columns.Add(s);
            list.SizeChanged += delegate { int w = list.Width - SystemInformation.VerticalScrollBarWidth - 4, date = Px(90), inside = Px(130); list.Columns[2].Width = date; list.Columns[3].Width = inside; list.Columns[0].Width = (w - date - inside) * 55 / 100; list.Columns[1].Width = w - date - inside - list.Columns[0].Width; };
            list.Dock = DockStyle.Fill; list.Margin = new Padding(0); list.AccessibleName = "Files";
            rows.Controls.Add(list);
            about.Dock = DockStyle.Fill; about.Height = Px(72); about.AutoEllipsis = true; about.UseMnemonic = false; about.ForeColor = Gray; about.Margin = Pad(0, 6, 0, 6);
            rows.Controls.Add(about);
            join = Push("AI ke liye jodo", delegate { if (attach(Chosen())) Hide(); });
            bring = Push("Google Sheet ka data lao", delegate { Cloud.Bring(Array.ConvertAll<int, Paper>(Picked(), delegate(int i) { return shown[i]; })); });
            open = Push("Kholo", delegate { Open(Chosen()[0]); });
            folder = Push("Folder kholo", delegate { Open("explorer.exe", "/select,\"" + Chosen()[0] + "\""); });
            Put(rows, Line(join, open, folder, bring));
            rows.RowStyles.Add(new RowStyle()); rows.RowStyles.Add(new RowStyle()); rows.RowStyles.Add(new RowStyle(SizeType.Percent, 100)); rows.RowStyles.Add(new RowStyle()); rows.RowStyles.Add(new RowStyle());
            Controls.Add(rows);

            list.RetrieveVirtualItem += delegate(object o, RetrieveVirtualItemEventArgs e) { Paper p = shown[e.ItemIndex]; e.Item = new ListViewItem(new string[] { p.Name, Folder(p), new DateTime(p.Time, DateTimeKind.Utc).ToLocalTime().ToString("dd-MM-yyyy"), Inside(p) }); };
            list.SelectedIndexChanged += delegate { Look(); };
            list.VirtualItemsSelectionRangeChanged += delegate { Look(); };
            list.ItemActivate += delegate { Open(Chosen()[0]); };
            typed.Interval = 250; typed.Tick += delegate { typed.Stop(); Sift(); };
            words.TextChanged += delegate { typed.Stop(); typed.Start(); };
        }

        int[] Picked() { int[] all = new int[list.SelectedIndices.Count]; list.SelectedIndices.CopyTo(all, 0); return all; }

        string[] Chosen() { return Array.ConvertAll<int, string>(Picked(), delegate(int i) { return shown[i].Place; }); }

        void Open(string file) { Open(file, ""); }

        void Open(string what, string with)
        {
            try { Process.Start(what, with); }
            catch (Exception e) { if (!(e is Win32Exception) && !(e is FileNotFoundException)) throw; Disk.Log(e); about.Text = "Yeh file nahi khuli: " + e.Message; }
        }

        /// <summary>The folder of a file as the user knows it, without where Google Drive itself is.</summary>
        static string Folder(Paper p)
        {
            string d = Path.GetDirectoryName(p.Place);
            foreach (string x in Drive.Places) if (d.StartsWith(x.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) return d.Substring(x.TrimEnd('\\').Length).TrimStart('\\');
            return d;
        }

        /// <summary>What was found in a file.</summary>
        static string Inside(Paper p)
        {
            Page[] pages = p.Pages;
            if (pages == null) return "padhna baaki hai";
            if (Cloud.Is(p.Place) && p.Brought < p.Time) return p.Brought == 0 ? "data lana baaki hai" : "naya data lana hai";
            int tables = 0;
            foreach (Page x in pages) if (x.Table) tables++;
            return pages.Length == 0 ? "sirf naam" : tables == 0 ? "text" : tables + " table" + (tables < pages.Length ? " + text" : "");
        }

        /// <summary>Shows the files as they are known now.</summary>
        public void Fresh()
        {
            head.Text = State(engine.S);
            if (Drive.All != all) Sift(); else { list.Invalidate(); Look(); }
        }

        /// <summary>What Page Setter knows of the files, in one or two lines.</summary>
        public static string State(Standard s)
        {
            int n = Drive.All.Length, left = Drive.Left, late = Drive.Late;
            if (Drive.Places.Length == 0)
                return !Drive.Looked ? "Google Drive dhoondh raha hoon..." : s.DriveFolder != "" ? "Yeh folder abhi nahi mil raha: " + s.DriveFolder :
                    "Google Drive is computer par nahi mila. 'Drive lagao' dabayein, install karke apne Google account se sign in karein.";
            return n == 0 ? "Google Drive juda hai, par usme abhi koi file nahi dikhi." : n.ToString("#,##0") + " files judi hain" + (left > 0 ? ". " + left.ToString("#,##0") + " ko padhna baaki hai..." : late > 0 ? ". " + late.ToString("#,##0") + " kal padhi jayengi, taaki internet zyada na lage." : ", sab padh li.") + (Cloud.News == "" ? "" : "\n" + Cloud.News);
        }

        /// <summary>Only the files that have all the words: first those with them in the name, then those with them inside.</summary>
        void Sift()
        {
            string[] some = words.Text.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            List<List<uint>> inside = Lookup.Words(new List<string>(some));
            all = Drive.All;
            List<Paper> first = new List<Paper>(), then = new List<Paper>();
            foreach (Paper p in all)
            {
                if (Array.TrueForAll<string>(some, delegate(string w) { return p.Place.IndexOf(w, StringComparison.OrdinalIgnoreCase) >= 0; })) first.Add(p);
                else if (p.Pages != null && Array.Exists<Page>(p.Pages, delegate(Page x) { return inside.TrueForAll(delegate(List<uint> w) { return w.TrueForAll(x.Has); }); })) then.Add(p);
            }
            first.AddRange(then);
            list.SelectedIndices.Clear();
            shown = first.ToArray();
            list.VirtualListSize = shown.Length;
            list.Invalidate();
            if (some.Length > 0 && shown.Length > 0) list.SelectedIndices.Add(0);       // what it has is seen at once
            Look();
        }

        /// <summary>What stands in the chosen file about these words, or at its beginning.</summary>
        void Look()
        {
            int n = list.SelectedIndices.Count;
            bring.Visible = Array.Exists<int>(Picked(), delegate(int i) { return Cloud.Is(shown[i].Place); }); bring.Enabled = !Cloud.Busy;
            join.Enabled = n > 0; open.Enabled = folder.Enabled = n == 1;
            about.Text = n == 1 ? Search.Glance(words.Text, shown[list.SelectedIndices[0]]) : shown.Length == 0 && words.Text.Trim() != "" ? "In shabdon wali koi file nahi mili." : "Kisi file par click karein: uske andar ka data yahan dikhega. Dabal-click se file khulti hai.";
        }

        protected override void OnFormClosing(FormClosingEventArgs e) { Keep(e); base.OnFormClosing(e); }
    }
}
