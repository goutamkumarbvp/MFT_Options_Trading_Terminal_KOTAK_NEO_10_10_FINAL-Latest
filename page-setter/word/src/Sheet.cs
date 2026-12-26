using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

namespace PageSetter
{
    /// <summary>What both windows share: their look, and the building blocks. Letters grow with the scale of the display by themselves, what is given in pixels does not.</summary>
    class Sheet : Form
    {
        protected static readonly Color Green = Color.FromArgb(22, 128, 61), Amber = Color.FromArgb(180, 95, 6), Gray = Color.FromArgb(100, 100, 100), Blue = Color.FromArgb(28, 78, 156);
        static readonly float scale;                                            // 1.5 when the display is set to 150%

        static Sheet() { using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) scale = g.DpiX / 96; }

        protected Sheet(string title)
        {
            Text = title;
            Font = new Font("Segoe UI", 9.75f);
            AutoScaleMode = AutoScaleMode.None;
            BackColor = Color.White;
            StartPosition = FormStartPosition.Manual;
            using (Stream s = typeof(Sheet).Assembly.GetManifestResourceStream("icon")) Icon = new Icon(s);     // the file has a drawing for each size
        }

        protected static int Px(int n) { return (int)Math.Round(n * scale); }
        protected static Padding Pad(int left, int top, int right, int bottom) { return new Padding(Px(left), Px(top), Px(right), Px(bottom)); }
        protected static TableLayoutPanel Rows() { TableLayoutPanel t = new TableLayoutPanel(); t.ColumnCount = 1; t.AutoSize = true; t.AutoSizeMode = AutoSizeMode.GrowAndShrink; t.Margin = new Padding(0); return t; }
        protected static void Put(TableLayoutPanel to, Control c) { c.AutoSize = true; to.Controls.Add(c); }
        protected static void Put(TableLayoutPanel to, Control c, int width, int height) { c.Size = new Size(Px(width), Px(height)); to.Controls.Add(c); }
        protected static FlowLayoutPanel Line(params Control[] cs) { FlowLayoutPanel f = new FlowLayoutPanel(); f.AutoSize = true; f.AutoSizeMode = AutoSizeMode.GrowAndShrink; f.WrapContents = false; f.Margin = Pad(3, 2, 0, 2); foreach (Control c in cs) f.Controls.Add(c); return f; }
        protected static Button Push(string text, EventHandler what) { Button b = new Button(); b.Text = text; b.AutoSize = true; b.Padding = Pad(6, 2, 6, 2); b.Margin = Pad(0, 0, 8, 0); b.FlatStyle = FlatStyle.System; b.Click += what; return b; }
        protected static Control Field(string text, Control c, int width)
        {
            FlowLayoutPanel f = new FlowLayoutPanel(); f.FlowDirection = FlowDirection.TopDown; f.AutoSize = true; f.Margin = Pad(0, 0, 12, 0);
            Label l = new Label(); l.Text = text; l.AutoSize = true; l.Margin = new Padding(0);
            c.Width = Px(width); c.Margin = new Padding(0); c.AccessibleName = text;
            f.Controls.Add(l); f.Controls.Add(c);
            return f;
        }
        protected Label Title(string text) { Label l = new Label(); l.Text = text; l.Font = new Font(Font, FontStyle.Bold); l.ForeColor = Blue; l.Margin = Pad(3, 12, 3, 2); return l; }
    }
}
