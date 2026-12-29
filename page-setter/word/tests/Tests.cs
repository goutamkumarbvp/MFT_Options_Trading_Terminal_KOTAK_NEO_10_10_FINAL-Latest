// Quick checks of everything that needs no Word. How to run them: README.md
using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.Serialization;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    static class Tests
    {
        static int good, bad;

        static void Is(string what, object got, object want)
        {
            if (Equals(got, want)) { good++; return; }
            bad++; Console.WriteLine("FAIL " + what + "\n   got  " + got + "\n   want " + want);
        }

        /// <summary>What an answer wants of a document with three paragraphs: "1=other words", "1+something new", "1x" when it goes, and how much of it could not be used.</summary>
        static string Wishes(string answer)
        {
            const BindingFlags all = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;
            object e = FormatterServices.GetUninitializedObject(typeof(Edits));   // without Word
            FieldInfo pieces = typeof(Edits).GetField("pieces", all);
            IList three = (IList)Activator.CreateInstance(pieces.FieldType);
            for (int i = 0; i < 3; i++) three.Add(Activator.CreateInstance(pieces.FieldType.GetGenericArguments()[0]));
            pieces.SetValue(e, three);
            StringBuilder b = new StringBuilder();
            int n = 0;
            foreach (object w in (Array)typeof(Edits).GetMethod("Read", all).Invoke(e, new object[] { answer }))
            {
                if (w != null)
                {
                    object now = w.GetType().GetField("Now").GetValue(w);
                    if (now != null) b.Append(' ').Append(n).Append('=').Append(now);
                    foreach (string more in (List<string>)w.GetType().GetField("More").GetValue(w)) b.Append(' ').Append(n).Append('+').Append(more.Replace('\n', '/'));
                    if ((bool)w.GetType().GetField("Gone").GetValue(w)) b.Append(' ').Append(n).Append('x');
                }
                n++;
            }
            if (((Edits)e).Left > 0) b.Append(" (").Append(((Edits)e).Left).Append(')');
            return b.ToString().Trim();
        }

        /// <summary>Blocks in one line: kind(text), with *bold*, /italic/, ^raised^ and _lowered_.</summary>
        static string Show(List<Block> all)
        {
            StringBuilder b = new StringBuilder();
            foreach (Block x in all)
            {
                b.Append(b.Length > 0 ? " " : "").Append(x.Kind).Append(x.Kind == "li" ? x.Level + (x.Number > 0 ? "#" + x.Number : "") : "").Append("(");
                if (x.Rows == null) b.Append(Show(x.Runs));
                else foreach (List<List<Run>> row in x.Rows) { foreach (List<Run> cell in row) b.Append(Show(cell)).Append("|"); b.Append(";"); }
                b.Append(")");
            }
            return b.ToString();
        }

        static string Show(List<Run> runs)
        {
            string s = "";
            foreach (Run r in runs)
            {
                string m = (r.Bold ? "*" : "") + (r.Italic ? "/" : "") + (r.Code ? "`" : "") + (r.Up > 0 ? "^" : r.Up < 0 ? "_" : "");
                s += m + r.Text + (r.Link != null ? "<" + r.Link + ">" : "") + m;
            }
            return s.Replace("\n", "\\n");
        }

        static string Md(string s) { return Show(Answer.Markdown(s)); }

        static string Roles(params string[] lines) { return Roles(false, lines); }

        /// <summary>A line with ## has the style of a heading.</summary>
        static string Roles(bool bare, params string[] lines)
        {
            List<Para> ps = new List<Para>();
            foreach (string l in lines) { Para p = new Para(); p.Text = l.Replace("## ", ""); if (p.Text != l) p.Role = "h2"; ps.Add(p); }
            return string.Join(" ", Plan.Roles(ps, true, true, true, bare));
        }

        /// <summary>The part of a letter each line belongs to, "." for none.</summary>
        static string Parts(params string[] lines)
        {
            string[] p = Letter.Parts(lines);
            for (int i = 0; i < p.Length; i++) if (p[i] == "") p[i] = ".";
            return string.Join(" ", p);
        }

        /// <summary>A table: its rows with a ; between them, and | between the cells. "^" is a cell that is not there, because it belongs to the one above.</summary>
        static Grid Table(string rows)
        {
            List<Cell> all = new List<Cell>();
            string[] r = rows.Split(';');
            for (int i = 0; i < r.Length; i++) { string[] c = r[i].Split('|'); for (int k = 0; k < c.Length; k++) if (c[k] != "^") all.Add(new Cell(i + 1, k + 1, c[k] + "\r\a", null)); }
            return new Grid(all);
        }

        /// <summary>What an answer (rows as above) brings into which cells of a table, then what is missing (-) and what is in doubt (?).</summary>
        static string Filled(string rows, string answer)
        {
            string[] r = answer.Split(';');
            StringBuilder m = new StringBuilder("Yeh lijiye:\n\n");
            for (int i = 0; i < r.Length; i++) m.Append("| " + r[i].Replace("|", " | ") + " |\n" + (i > 0 ? "" : "|" + Regex.Replace(r[0] + "|", @"[^|]*\|", "---|") + "\n"));
            return Filled(rows, m.ToString(), null);
        }

        static string Filled(string rows, string text, string html)
        {
            Grid g = Table(rows);
            List<string> asked = new List<string>(), all = new List<string>();
            g.Ask(g.Next(asked), null, "", false, asked);
            foreach (KeyValuePair<Cell, string> x in g.Fill(Grid.Tables(text, html), asked)) all.Add(x.Key.Row + "." + x.Key.Column + "=" + x.Value);
            foreach (string x in g.Missing) all.Add("-" + x);
            foreach (string x in g.Doubt) all.Add("?" + x);
            return string.Join(" ", all.ToArray());
        }

        /// <summary>Which AI a line asks, and what; or null.</summary>
        static string Asks(string line, Standard s) { return Asks(Question.In(line, s)); }
        static string Asks(Question q) { return q == null ? null : q.To.Name + ": " + q.Text; }

        /// <summary>A paragraph with every mistake that is found put right; the ones that are not sure are marked with ?.</summary>
        static string Right(string text) { return Right(text, Grammar.Check(text)); }

        static string Right(string text, List<Slip> slips)
        {
            for (int i = slips.Count - 1; i >= 0; i--) text = text.Substring(0, slips[i].At) + slips[i].New + (slips[i].Sure ? "" : "?") + text.Substring(slips[i].End);
            return text;
        }

        static string Compare(string text, string better) { return Right(text, Checker.Compare(text, better)); }

        static bool Readable(string font, string text) { int[] n = new int[2]; Fonts.Count(text, n); return Fonts.Replaceable(font, n); }

        /// <summary>What the files in "drive" have for a table: the values as above, then what is missing (-), in doubt (?), and what another file says otherwise.</summary>
        static string Found(string rows, bool exact)
        {
            List<string> all = new List<string>();
            Lookup l = new Lookup(Table(rows), Drive.All, exact);
            foreach (KeyValuePair<Cell, string> x in l.Values) all.Add(x.Key.Row + "." + x.Key.Column + "=" + x.Value.Replace('\x01', '~'));
            all.Sort(string.CompareOrdinal);
            foreach (string x in l.Missing) all.Add("-" + x);
            foreach (string x in l.Doubt) all.Add("?" + x);
            foreach (string x in l.Other) all.Add("!" + x);
            return string.Join(" ", all.ToArray());
        }

        /// <summary>The files whose data goes to the AI with a question, "" for none; (whole) when the file itself has to go along.</summary>
        static string Sent(string question)
        {
            string whole;
            List<string> from = new List<string>();
            string data = Search.For(question, from, out whole);
            return string.Join(", ", from.ToArray()) + (whole == null ? "" : " (whole)") + (data == null && whole == null && from.Count > 0 ? " but nothing" : "");
        }

        /// <summary>Waits until all files are read.</summary>
        static void Looked() { for (int i = 0; i < 600 && !(Drive.Looked && Drive.Left == 0 && Drive.Places.Length > 0); i++) System.Threading.Thread.Sleep(50); }

        /// <summary>Text at a place of a PDF.</summary>
        static string At(int x, int y, string text) { return At(x, y, text, false); }

        static string At(int x, int y, string text, bool apart)
        {
            if (!apart) return "BT /F 10 Tf " + x + " " + y + " Td (" + text + ") Tj ET ";
            string all = "";
            for (int i = 0; i < text.Length; i++) if (text[i] != ' ') all += At(x + 6 * i, y, text.Substring(i, 1));
            return all;
        }

        /// <summary>What is read out of a PDF that has one page with this on it; null: only its beginning.</summary>
        static string Sheet(string on)
        {
            string s = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 800 800]/Resources<</Font<</F 5 0 R>>>>/Contents 4 0 R>>endobj "
                + "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Courier>>endobj 4 0 obj<</Length " + (on ?? "").Length + ">>stream\n" + on;
            if (on != null) s += "\nendstream endobj trailer<</Root 1 0 R>>";
            return string.Join(" ", Layout.Read(Encoding.ASCII.GetBytes(s), "x.pdf").ConvertAll<string>(delegate(Page p) { return p.Table ? "[" + p.Text.Replace('\n', ';').Replace('\t', '|') + "]" : p.Text; }).ToArray());
        }

        /// <summary>The pictures that an AI gets of a file: how large, and how light (0 to 9) at a place of the dark square, and next to it.</summary>
        static string Seen(string name, byte[] file, int x, int y)
        {
            string path = Path.Combine(Path.GetTempPath(), "page-setter-test" + name), all = "";
            File.WriteAllBytes(path, file);
            foreach (string s in Photo.Read(path))
                using (Bitmap b = new Bitmap(new MemoryStream(Convert.FromBase64String(s.Substring(s.IndexOf(',') + 1)))))
                    all += " " + b.Width + "x" + b.Height + ":" + (int)(b.GetPixel(x, y).GetBrightness() * 9.9) + (int)(b.GetPixel(b.Width - 3, 1).GetBrightness() * 9.9);
            File.Delete(path);
            return all.Trim();
        }

        /// <summary>A PDF whose pages are pictures, as a scanner makes it: for each page, what is said of the page, of the picture, and the picture itself.</summary>
        static byte[] Scanned(params object[] pages)
        {
            MemoryStream to = new MemoryStream();
            string kids = "";
            for (int i = 0; i < pages.Length; i += 3) kids += 10 + i + " 0 R ";
            Put(to, "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[" + kids + "]/Count " + pages.Length / 3 + ">>endobj ");
            for (int i = 0; i < pages.Length; i += 3)
            {
                byte[] b = (byte[])pages[i + 2];
                Put(to, 10 + i + " 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 480 320]" + pages[i] + "/Resources<</XObject<</I " + (11 + i) + " 0 R>>>>>>endobj " + (11 + i) + " 0 obj<</Type/XObject/Subtype/Image" + pages[i + 1] + "/Length " + b.Length + ">>stream\n");
                to.Write(b, 0, b.Length);
                Put(to, "\nendstream endobj ");
            }
            Put(to, "trailer<</Root 1 0 R>>");
            return to.ToArray();
        }

        static void Put(Stream to, string s) { byte[] b = Encoding.ASCII.GetBytes(s); to.Write(b, 0, b.Length); }

        static int Main(string[] args)
        {
            const string text = "Yeh ek lamba paragraph hai jo kisi heading ke neeche aata hai, isliye uske upar wali line heading hai.";

            // which fonts may be replaced
            Is("a common font, only a number", Readable("Comic Sans MS", "1,200"), true);
            Is("an unknown font, words", Readable("Baloo 2", "Diwali ka tyohar aa gaya hai"), true);
            Is("an unknown font, Hindi", Readable("Baloo 2", "\u0926\u0940\u092a\u093e\u0935\u0932\u0940"), true);
            Is("an unknown font, only a number", Readable("Baloo 2", "1,200"), false);
            Is("an unknown old Hindi font", Readable("Mera Font", "dfhVy vkSj fgUnh Hkk\"kk ds fy, ;g iqjkuk QkWUV gS ftlesa v{kj vaxzsth ds gksrs gSa ij fn[krs fgUnh ds gSa in vkSj bls cnyus ls lc fcxM+ tkrk gS blfy, ugha cnyuk"), false);
            Is("Kruti Dev", Readable("Kruti Dev 010", "the and of to in is"), false);
            Is("a symbol font", Readable("Wingdings", "the and of to in is"), false);

            // headings in plain text
            Is("title, h1", Roles("Mera Lekh", text, "1. Parichay", text, "1.1 Itihas", text), "title body h1 body h2 body");
            Is("empty lines go", Roles("Mera Lekh", "", "", text, "", "CHAPTER 2", text, ""), "title drop drop body drop h1 body drop");
            Is("a letter has no headings", Roles("To,", "The Manager", "Subject: Leave", "Dear Sir,", text, "Yours faithfully"), "body body body body body body");
            Is("headings of its own", Roles("Mera Lekh", text, "1. Parichay", text, "## Agla kadam", text), "body body body body h2 body");
            Is("a heading of the AI among plain ones", Roles(true, "Mera Lekh", text, "1. Parichay", text, "## Agla kadam", text), "title body h1 body h2 body");
            Is("a numbered list is no heading", Roles(text, "1. doodh", "2. chini", "3. chai"), "body body body body");

            // the parts of a letter
            Is("letter", Parts("Ref No: 12/A", "Date: 5 March 2026", "To,", "The Manager,", "ABC Bank, Patna", "", "Subject: Leave", "Dear Sir,", text, "Thanking you,", "Yours faithfully,", "Ram Kumar", "Clerk", "Copy to:", "1. Head office"),
                "ref date to to1 to2 . subject greeting . closing closing sign sign1 copy copy1");
            Is("letter in Hindi", Parts("सेवा में,", "प्रधानाचार्य महोदय,", "विषय: अवकाश हेतु आवेदन", "महोदय,", text, "धन्यवाद", "भवदीय", "राम कुमार", "दिनांक: 5/3/2026"), "to to1 subject greeting . closing closing sign place");
            Is("letter without To and From", Parts("Ram Kumar", "12 Gandhi Nagar, Patna", "5 March 2026", "The Manager", "ABC Bank", "Dear Sir,", text, "Yours sincerely,", "Ram"), "from from1 date to to1 greeting . closing sign");
            Is("title above a letter", Parts("OFFICE ORDER", "Date: 1/2/2026", "To", "All staff", text), "title date to to1 .");
            Is("title above a date", Parts("Certificate", "", "Date: 5 March 2026", text) + "|" + Parts("प्रमाण पत्र", "दिनांक: 5 मार्च 2026", text) + "|" + Parts("Certificate", "Ram Kumar", "Date: 5 March 2026", text) + "|" + Parts("Ram Kumar", "Date: 5 March 2026", text) + "|" + Parts("Certificate"), "title . date .|title date .|. . date .|. date .|.");
            foreach (string line in new string[] { "Ref. No.: 5", "Our Ref: A/5", "Letter No. 5/2026", "F. No. 11/2/2026-Estt", "D.O. No. 7", "D.O. Letter No. 7", "No. 12", "पत्रांक: 5", "पत्र संख्या 5" }) Is("ref: " + line, Parts(line, "Subject: x", "Sir,"), "ref subject greeting");
            foreach (string line in new string[] { "Referee ka faisla", "No problem", "File khol do", "Notice board" }) Is("no ref: " + line, Parts(line, "Subject: x", "Sir,").Split(' ')[0] == "ref", false);
            Is("no letter", Parts("Diwali", text, "Thank you for your time.", "Dinak ek shabd hai", "Ram aur Shyam", text), ". . . . . .");
            Is("a table ends a part", Parts("To,", "Ram", "HRMS ID\a", "Name\a", "Shyam"), "to to1 . . .");
            Is("the words in front", Letter.Label("Subject:  Leave") + " " + Letter.Label("Sub - Leave") + " " + Letter.Label("विषय: अवकाश") + " " + Letter.Label("Dear Sir,"), "10 5 6 0");

            // a template is a file next to a copy of the Word file
            string home = Path.Combine(Disk.Home, "templates"), one = Path.Combine(home, "Mera letter ~test~");
            Directory.CreateDirectory(home);
            File.WriteAllText(one + ".docx", ""); File.WriteAllText(one + ".txt", "Left = 3.5\r\nTop = 99\r\nGap = 6\r\nApart = 14\r\nNumbers = True\r\nBlock = abc school|patna\r\nBlanks = 1\r\nbody.Font = Cambria\r\nbody.Size = 11\r\nbody.Align = 3\r\nsubject.Font = Cambria\r\nsubject.Align = 1\r\nsubject.Bold = -1\r\nsubject.Above = 20\r\nkuch = 5\r\n.x = 1\r\nbody.Rule = abc");
            Template mine = Template.Load("Mera letter ~test~"); mine.Right = 4.25; mine.Save(); mine = Template.Load(mine.Name);
            Is("template: page", mine.Left + " " + mine.Right + " " + mine.Top + " " + mine.Gap + " " + mine.Numbers, "3.5 4.25 2.54 6 True");
            Is("template: looks", mine.Of("body").Font + mine.Of("subject").Align + mine.Of("to2").Align + mine.Of("to2").Font + mine.Of("title").Size + mine.Of("h1").Bold + mine.Of("table").Font, "Cambria10Cambria18.5-1Cambria");
            Is("template: spaces", mine.Between("body", "body") + " " + mine.Between("to", "to1") + " " + mine.Between("greeting", "body") + " " + mine.Between("greeting", "subject") + " " + mine.Between("list", "h1"), "6 0 14 20 6");
            Is("template: its letterhead in a text", mine.Typed(new string[] { "ABC  School", "PATNA\r", "", "", "Date" }) + " " + mine.Typed(new string[] { "Patna", "ABC School" }), "3 0");
            Is("template: found", mine.Found, "subject, Cambria 11");
            Is("template: names", Array.IndexOf(Template.Names(), mine.Name) >= 0 && Template.Exists(mine.Name) && !Template.Exists("") && !Template.Exists("*") && !Template.Exists(".." + Path.DirectorySeparatorChar + "settings"), true);
            Template.Remove(mine.Name);
            Is("template: taken away", Template.Exists(mine.Name) || Template.Load(mine.Name) != null || File.Exists(one + ".txt") || File.Exists(one + ".docx"), false);
            Is("template: a name for it", Template.Named(" a/b  c. ") + "|" + Template.Named("..") + "|" + Template.Named(new string('x', 80)).Length, "a b c|Template|50");

            // a table that gets its data from Google Drive
            const string staff = "HRMS ID|Name|PF No;1234567||;7654321||";
            List<string> asked = new List<string>();
            string ask = Table(staff).Ask(Table(staff).Next(asked), null, "Staff Data", false, asked);
            Is("table: question", ask.Substring(ask.IndexOf('|')), "| HRMS ID | Name | PF No |\n|---|---|---|\n| 1234567 |  |  |\n| 7654321 |  |  |");
            Is("table: file, key", ask.StartsWith(Grid.Begin + "Excel and Word files in my Google Drive. The data is in the file \"Staff Data\". Find") && ask.Contains("by its \"HRMS ID\":") && Table(staff).Ask(Table(staff).Next(new List<string>()), null, "", false, asked).Contains("in my Google Drive. Find"), true);
            Is("table: from an attached file", Table(staff).Ask(Table(staff).Next(new List<string>()), new string[] { "/a b/Staff.xlsx", "/c/Leave.pdf" }, "Staff Data", false, asked).StartsWith(Grid.Begin + "attached files: \"Staff.xlsx\", \"Leave.pdf\". Find"), true);
            Is("table: asked once", Table(staff).Open(asked).Count, 0);
            Is("table: filled", Filled(staff, "HRMS ID|Name|PF No;1234567|Ram Kumar|PF/9;7654321|Sita Devi|0012"), "2.2=Ram Kumar 2.3=PF/9 3.2=Sita Devi 3.3=0012");
            Is("table: other order", Filled(staff, "PF No|HRMS ID|Name;0012|7654321|Sita;9|1234567|Ram"), "2.2=Ram 2.3=9 3.2=Sita 3.3=0012");
            Is("table: headings in other words", Filled(staff, "Employee ID|Employee Name|Provident Fund;1234567|Ram|9"), "2.2=Ram 2.3=9 -7654321");
            Is("table: not there", Filled(staff, "HRMS ID|Name|PF No;1234567|Ram|-;7654321|Not found|N/A"), "2.2=Ram -7654321");
            Is("table: another person", Filled(staff, "HRMS ID|Name|PF No;12345678|Ram|9"), "-1234567 -7654321");
            Is("table: two answers", Filled(staff, "HRMS ID|Name|PF No;1234567|Ram|9;1234567|Ram|8"), "2.2=Ram -7654321 ?1234567");
            Is("table: the same twice", Filled(staff, "HRMS ID|Name|PF No;1234567|Ram|;1234567|Ram|8"), "2.2=Ram 2.3=8 -7654321");
            Is("table: zeros in front, blanks, Hindi digits", Filled("PF No|Name;00123|;BR/PAT/045|;७८|", "PF No|Name;123|Ram;br pat 045|Sita;78|Gita"), "2.2=Ram 3.2=Sita 4.2=Gita");
            Is("table: two of ours are alike", Filled("PF No|Name;00123|;123|", "PF No|Name;123|Ram"), "3.2=Ram -00123");
            Is("table: what is there stays", Filled("HRMS ID|Name|PF No;1234567|Ram Kumar|", "HRMS ID|Name|PF No;1234567|Shyam|9"), "2.3=9");
            Is("table: serial numbers", Filled("S.No.|HRMS ID|Name;|1234567|;|7654321|", "HRMS ID|Name;1234567|Ram;7654321|Sita"), "2.3=Ram 2.1=1 3.3=Sita 3.1=2");
            Is("table: serial numbers of the user's own", Filled("Sl No|HRMS ID|Name;5|1234567|;|7654321|", "HRMS ID|Name;1234567|Ram;7654321|Sita"), "2.3=Ram 3.3=Sita");
            Is("table: a title above, headings in two rows", Filled("Staff list;HRMS ID|Pay|^;^|Basic|DA;1234567||", "HRMS ID|Pay Basic|DA;1234567|50000|5000"), "4.2=50000 4.3=5000");
            Is("table: a form", Filled("Name|;HRMS ID|1234567;PF No|", "HRMS ID|Name|PF No;1234567|Ram|9"), "1.2=Ram 3.2=9");
            Is("table: a form in the answer", Filled("Name|;HRMS ID|1234567;PF No|", "Field|Value;Name|Ram;HRMS ID|1234567;PF No|9"), "1.2=Ram 3.2=9");
            Is("table: a form in the answer, the ID first", Filled("Name|;HRMS ID|1234567;PF No|", "HRMS ID|1234567;Name|Ram;PF No|9"), "1.2=Ram 3.2=9");
            Is("table: a form for each person in the answer", Filled(staff, "|Field|Value|\n|---|---|\n|HRMS ID|1234567|\n|Name|Ram|\n|PF No|9|\n\nAur:\n\n|Field|Value|\n|---|---|\n|HRMS ID|7654321|\n|Name|Sita|\n|PF No|8|", null), "2.2=Ram 2.3=9 3.2=Sita 3.3=8");
            Is("table: Hindi headings", Filled("क्र.सं.|एचआरएमएस आईडी|नाम|पीएफ नं.;1|1234567||", "एचआरएमएस आईडी|नाम|पीएफ नं.;1234567|राम|9"), "2.3=राम 2.4=9");
            Is("table: by name", Filled("Name|Designation;Ram Kumar|;|", "Name|Designation;Ram Kumar|Clerk;Sita|Teacher"), "2.2=Clerk");
            Is("table: IDs or names", Table(staff).Ids + " " + Table("Name|Designation;Ram|").Ids + " " + Table("School|No. of students;ABC|").Ids, "True False False");
            Is("table: the better ID first", Table("Mobile No|HRMS ID|Name;98|12|").Ask(Table("Mobile No|HRMS ID|Name;98|12|").Next(new List<string>()), null, "", false, new List<string>()).Contains("by its \"HRMS ID\":"), true);
            Is("table: nothing to do", (Table("HRMS ID|Name;12|Ram").Problem ?? "").Contains("khali nahi") && (Table("HRMS ID|Name;|").Problem ?? "").Contains("heading likhein") && (Table("|;|").Problem ?? "").Contains("heading likhein"), true);
            StringBuilder long_ = new StringBuilder("HRMS ID|Name"); for (int i = 1; i <= 45; i++) long_.Append(";" + (1000 + i) + "|");
            asked.Clear(); Grid big = Table(long_.ToString()); ask = big.Ask(big.Next(asked), null, "", false, asked);
            Is("table: 40 rows at a time", asked.Count + " " + big.Open(asked).Count + " " + ask.Contains("| 1040 |") + " " + ask.Contains("| 1041 |"), "40 5 True False");
            Is("table: copied with the mouse", Filled(staff, "HRMS ID\tName\tPF No\n1234567\tRam\t9", null), "2.2=Ram 2.3=9 -7654321");
            Is("table: copied as a page, with a source", Filled(staff, "x", "<table><tr><th>HRMS ID</th><th>Name</th><th>PF No</th></tr><tr><td>1234567</td><td>Ram <a href=\"https://drive.google.com/x\">Staff Data</a></td><td>9</td></tr></table>"), "2.2=Ram 2.3=9 -7654321");
            const string code = "| HRMS ID | Name | PF No |\n|---|---|---|\n| 1234567 | Ram | 9 |";
            Is("table: shown as computer code", Filled(staff, "Yeh lijiye:\n\n```markdown\n" + code + "\n```", null) + ", " + Filled(staff, code, "<pre><code>" + code + "</code></pre>"), "2.2=Ram 2.3=9 -7654321, 2.2=Ram 2.3=9 -7654321");
            Is("table: none in the answer", Grid.Tables("Google Drive me yeh file nahi mili.", null).Count, 0);

            // numbers and dates as Excel shows them
            foreach (string x in new string[] { "45200|#,##0.00|45,200.00", "1234567.5|#,##0|1,234,568", "0.0525|0.0%|5.3%", "12345|0000000|0012345", "31138|dd/mm/yyyy|01/04/1985", "40374|dd-mmm-yy|15-Jul-10", "20230011|General|20230011", "62300.5|General|62300.5", "0.75|h:mm AM/PM|6:00 PM", "-5|0;(0)|(5)", "45200|\"Rs\" #,##0|Rs 45,200" })
                Is("shown: " + x, Figure.Show(double.Parse(x.Split('|')[0], System.Globalization.CultureInfo.InvariantCulture), x.Split('|')[1], false), x.Split('|')[2]);
            foreach (string x in new string[] { "45,200.00|45200", "Rs. 45,200/-|45200", "5-Mar-85|05/03/1985", "0012345|0012345", "Ram  Kumar|RAM KUMAR", "T-12/A|T 12 A" }) Is("the same: " + x, Token.Same(x.Split('|')[0], x.Split('|')[1]), true);
            foreach (string x in new string[] { "45,200.00|45201", "5-Mar-85|05/04/1985", "Ram Kumar|Ram", "12/A|12/B" }) Is("not the same: " + x, Token.Same(x.Split('|')[0], x.Split('|')[1]), false);

            // PDF: letters somewhere on a page, out of which lines and tables are made
            string rows = At(50, 700, "HRMS ID") + At(150, 700, "Name") + At(300, 700, "PF No.") + At(50, 680, "20230011") + At(150, 680, "Ram Kumar") + At(300, 680, "0012345") + At(50, 660, "20230012") + At(150, 660, "Sita Devi") + At(300, 660, "0012346");
            const string lines = "45 715 m 400 715 l S 45 695 m 400 695 l S 45 675 m 400 675 l S 45 640 m 400 640 l S 45 715 m 45 640 l S 145 715 m 145 640 l S 295 715 m 295 640 l S 400 715 m 400 640 l S ";
            Is("PDF: lines", Sheet(At(50, 700, "Vishay: chutti") + At(50, 688, "Mahoday,") + At(62, 688 - 24, "Mujhe do din ki chutti chahiye.")), "Vishay: chutti\nMahoday,\nMujhe do din ki chutti chahiye.");
            Is("PDF: a table without lines", Sheet(At(50, 730, "Staff list") + rows), "Staff list [HRMS ID|Name|PF No.;20230011|Ram Kumar|0012345;20230012|Sita Devi|0012346]");
            Is("PDF: a table with lines, a cell of two lines", Sheet(lines + rows + At(150, 648, "Sharma")), "[HRMS ID|Name|PF No.;20230011|Ram Kumar|0012345;20230012|Sita Devi Sharma|0012346]");
            Is("PDF: each letter on its own, the last row first", Sheet(At(150, 680, "Ram Kumar", true) + At(300, 680, "0012345", true) + At(150, 700, "Name", true) + At(300, 700, "PF No.", true) + At(150, 720, "Karmchari", true) + At(300, 720, "Sankhya", true)), "[Karmchari|Sankhya;Name|PF No.;Ram Kumar|0012345]");
            Is("PDF: on its side", Sheet("0 1 -1 0 800 0 cm " + At(50, 700, "Ek") + At(50, 680, "Do")), "Ek\nDo");
            Is("PDF: only the mark of a scanner app", Sheet(At(50, 20, "Scanned with CamScanner")) + Sheet(At(50, 20, "CamScanner", true)) + "|" + Sheet(At(50, 700, "Vishay: chutti") + At(50, 20, "Scanned by CamScanner")), "|Vishay: chutti");
            Is("PDF: cut off, or none at all", Sheet(null) + Sheet("BT /F 10 Tf (") + Sheet("q q Q Q Q [ << /X"), "");

            // the user's own files, which Google Drive has on the computer
            string there = Path.Combine(Path.GetDirectoryName(typeof(Tests).Assembly.Location), "drive");
            string[] files = Directory.GetFiles(there);
            Array.Sort(files, string.CompareOrdinal);
            for (int i = 0; i < files.Length; i++) File.SetLastWriteTime(files[i], new DateTime(2026, 12, 1 + i));       // of two that fit as well, the newer one comes first
            Drive.Start(there); Looked();
            List<string> known = new List<string>();
            foreach (Paper p in Drive.All)
            {
                string s1 = p.Name + ":";
                foreach (Page x in p.Pages ?? new Page[0]) s1 += " " + (x.Table ? x.Name + "[" + x.Text.Split('\n').Length + "]" : x.Name + x.Text.Length);
                known.Add(s1);
            }
            known.Sort(string.CompareOrdinal);
            Is("files", string.Join("; ", known.ToArray()), "Leave Rules.docx: 184 [4]; Notes.txt: 74; Pensioners.doc: 18 [3]; Portal export.xls: [3]; Quarters.csv: [3]; Salary Nov 2026.xls: Salary[7]; Seniority List.pdf: 130 [4]; Staff Data.xlsx: Staff[7] Leave[6]");
            Is("a PDF", Sent("Imran Ali ka PF number batao"), "Seniority List.pdf");
            Is("filled from the files", Found("HRMS ID|Name|PF No.|DOB|Leave;20230011||||;20230013||||;20239999||||", false), "2.2=Ram Kumar 2.3=0012345 2.4=01/04/1985 3.2=Mohan Lal Singh 3.3=0012347 3.4=20/08/1990 -20239999");
            Is("filled: for Excel", Found("PF No|Name|Date of Birth|Basic Pay;12345|||", true), "2.2=Ram Kumar 2.3=~31138~dd/mm/yyyy~01/04/1985 2.4=~45200~#,##0.00~45,200.00");
            Is("filled: from other files", Found("HRMS ID|Quarter No|UAN|Net;20230011|||", false), "2.2=T-12/A 2.3=100900000011 2.4=69156");
            Is("filled: by the name, a form", Found("Name|Mobile No.;Sunita Devi|", false) + ", " + Found("HRMS ID|20230011;Name|;Mobile|", false), "2.2=9000000012, 2.2=Ram Kumar 3.2=9000000011");
            Is("filled: from a Word file", Found("PPO No|Name|DOR;PAT/2019/00457||", false), "2.2=Shyam Bihari Prasad 2.3=31-01-2019");
            foreach (string x in new string[] { "20230011 ka PF No. aur Date of Birth batao>Staff Data.xlsx, Salary Nov 2026.xls, Quarters.csv, Portal export.xls", "Ram Kumar ka PF number kya hai>Staff Data.xlsx", "अनीता कुमारी का मोबाइल नंबर>Staff Data.xlsx", "PAT/2019/00457 ka naam>Pensioners.doc", "maternity leave kitne din ki hoti hai>Leave Rules.docx",
                "Ram Kumar ke liye casual leave ki application likho>Leave Rules.docx, Staff Data.xlsx", "Write a relieving letter for Sunita Devi>Staff Data.xlsx", "अनीता कुमारी के लिए छुट्टी का आवेदन लिखो>Staff Data.xlsx", "Ram Kumar par nibandh likho>", "Kumar ke liye application likho>",
                "Diwali par nibandh likho>", "India ke sabhi PM ki list banao>", "Bihar ki rajdhani Patna me kitne log rehte hain>", "Patna ke mausam ki jaankari do>", "chutti ke liye application likho>", "50000 rupaye ka loan application likho>", "2026 me budget kitna hai>" })
                Is("goes along: " + x.Split('>')[0], Sent(x.Split('>')[0]), x.Split('>')[1]);
            foreach (string x in new string[] { "Ram Kumar ka PF No>table(S.No.|HRMS ID|Name of Employee|P.F. Number|;1|20230011|Ram Kumar|0012345|;) Staff Data.xlsx", "casual leave ke niyam>table(Type of leave|Days|Who sanctions|;Casual leave|8|Supervisor|;) Leave Rules.docx", "Qwerty Zxcvb> ",
                "Patna ke sabhi clerk>table(S.No.|1|;HRMS ID|20230011|;Name of Employee|Ram Kumar|;P.F. Number|0012345|;Desig.|Clerk|;Date of Birth|01/04/1985|;D.O.J.|15-Jul-10|;Basic Pay|45,200.00|;Station|Patna|;Mobile No.|9000000011|;) Staff Data.xlsx" })
            {
                List<string> from = new List<string>();
                Is("/drive " + x.Split('>')[0], Show(Search.Answer(x.Split('>')[0], from)) + " " + string.Join(", ", from.ToArray()), x.Split('>')[1]);
            }

            there = Path.Combine(there, "Niyam");                               // more than goes along with one question
            Directory.CreateDirectory(there);
            for (int i = 1; i < 6; i++)
            {
                string f = Path.Combine(there, "Niyam " + i + ".txt");
                File.WriteAllText(f, new StringBuilder().Insert(0, "Casual leave ke niyam me yeh likha hai ki chutti pehle se maangni chahiye.\n", 100).ToString());
                File.SetLastWriteTime(f, new DateTime(2026, 12, i));
            }
            Drive.Choose(there); Looked();
            Is("goes along: only so much", Sent("Google Drive ki files me casual leave ke niyam kya hain"), "Niyam 5.txt");

            // the question in Word, and which AI it goes to
            Standard s = new Standard();
            Is("/gpt", Asks("/gpt Diwali par likho", s), "ChatGPT: Diwali par likho");
            Is("/Gpt:", Asks(" /Gpt: Diwali\vaur Holi", s), "ChatGPT: Diwali\naur Holi");
            Is("/claude, /gemini", Asks("/claude x", s) + ", " + Asks("/ Gemini - y", s), "Claude: x, Google Gemini: y");
            Is("ChatGPT when nothing is chosen", Asks("/ai x", s), "ChatGPT: x");
            s.Ai = "Claude";
            Is("the chosen one", Asks("/ai x", s) + ", " + Asks("/ask x", s) + ", " + Asks("/search Delhi ka mausam", s) + ", " + Asks("/gpt x", s), "Claude: x, Claude: x, Claude: Delhi ka mausam, ChatGPT: x");
            foreach (string line in new string[] { "/gpt", "/ai", "/aim", "/ai_x y", "likho /gpt x", "/gptx y", "and/or", "/home par jao", "/ x" }) Is("no question: " + line, Asks(line, s), null);
            foreach (string cell in new string[] { "gemini: x", " Gemini : x", "/gemini x", "/gemini: x" }) Is("in a cell: " + cell, Asks(Question.InCell(cell, s)), "Google Gemini: x");
            Is("in a cell: the chosen one, two lines", Asks(Question.InCell("ai: Diwali\naur Holi", s)), "Claude: Diwali\naur Holi");
            foreach (string cell in new string[] { "", "ai", "ai:", "ai x", "Name: Ram", "ask: x", "Search: x", "12:30", "https://claude.ai", "=A1", "Total ai: x" }) Is("no question in a cell: " + cell, Asks(Question.InCell(cell, s)), null);
            s.AiName = "Jio AI"; Is("own name", Asks("/jioai x", s) + ", " + Asks("/jio x", s) + ", " + Asks(Question.InCell("jioai: x", s)), "Jio AI: x, , Jio AI: x");
            s.AiName = "मेरा साथी"; Is("own name in Hindi", Asks("/मेरासाथी x", s), "मेरा साथी: x");
            s.AiName = "Claude"; Is("own name that is taken", Asks("/claude x", s) + Ai.OwnWord(s) + Ai.Called("claude", s).Home, "Claude: xhttps://claude.ai/new");

            // the link
            Is("link", Ai.Called("gpt", s).Page("A & B?\n"), "https://chatgpt.com/?q=A%20%26%20B%3F%0A");
            Is("link of Claude, none of Gemini", Ai.Called("claude", s).Page("A B") + Ai.Called("gemini", s).Page("A B"), "https://claude.ai/new?q=A%20B");
            Is("Hindi stays short", Ai.Called("gpt", s).Page("दिवाली पर निबंध").Contains("दिवाली%20पर"), true);
            Is("too long for a link", Ai.Called("gpt", s).Page(new string('a', 2500)), null);
            s.Ai = Ai.Own; s.AiName = "";
            Is("own, no address yet", Ai.Chosen(s).Name + Ai.Chosen(s).Home, Ai.Own);
            s.AiLink = "www.perplexity.ai/search?q={sawal}&m=1";
            Is("own link with the question", Ai.Chosen(s).Page("5 & 6") + " " + Ai.Chosen(s).Home, "https://www.perplexity.ai/search?q=5%20%26%206&m=1 https://www.perplexity.ai/search?q=&m=1");
            foreach (string a in new string[] { "ai.example.org/chat>https://ai.example.org/chat", "http://ai.example.org>http://ai.example.org", "ai.example.org:8080>https://ai.example.org:8080", "localhost:5000>http://localhost:5000", "192.168.1.5:80/x>http://192.168.1.5:80/x",
                " \"C:\\Meri AI\\ai.exe\" >C:\\Meri AI\\ai.exe", "C:/ai/ai.exe>C:/ai/ai.exe", "ai.exe>ai.exe", "ms-copilot:>ms-copilot:" })
            {
                s.AiLink = a.Split('>')[0]; Is("own address " + s.AiLink, Ai.Chosen(s).Home + Ai.Chosen(s).Page("x"), a.Split('>')[1]);
            }

            // which copy is the answer
            const string page = "Version:0.9\r\nSourceURL:https://chatgpt.com/c/1\r\n<html>", other = "Version:0.9\r\nSourceURL:https://example.com/\r\n<html>";
            Question q = new Question("rajdhani?", Ai.Called("gemini", s));
            foreach (string site in new string[] { "chatgpt.com/c/1", "claude.ai/chat/1", "gemini.google.com/app/1" }) Is("answer from " + site, q.IsAnswer("Nayi Dilli.", page.Replace("chatgpt.com/c/1", site), "chrome"), true);
            Is("answer without a page", q.IsAnswer("Nayi Dilli.", null, "msedge"), true);
            Is("another page", q.IsAnswer("Nayi Dilli.", other, "chrome") || q.IsAnswer("Nayi Dilli.", page.Replace("chatgpt.com/c", "docs.google.com/d"), "chrome"), false);
            Is("copied in Word, in another program", q.IsAnswer("Nayi Dilli.", null, "winword") || q.IsAnswer("Nayi Dilli.", null, "meri-ai"), false);
            Is("the question itself", q.IsAnswer("rajdhani?", page, "chrome") || q.IsAnswer(q.Full, page, "chrome"), false);
            Is("a link", q.IsAnswer("https://chatgpt.com/share/1", null, "firefox"), false);
            Question two = new Question("Patna ya Delhi, in dono me se kaun sa shahar bada hai?", Ai.Called("gemini", s));
            Is("an answer that stands in the question", two.IsAnswer("Delhi", page, "chrome") && !two.IsAnswer("in dono me se", page, "chrome"), true);
            two.Data = "\n\nFile \"Staff.xlsx\":\nName | PF No\nRam | 0012345";
            Is("with data", two.Full.StartsWith("Patna ya Delhi, in dono me se kaun sa shahar bada hai?\n\n(Below is what my own files have about this.") && two.Full.EndsWith("\n\n--- From my files ---\n\nFile \"Staff.xlsx\":\nName | PF No\nRam | 0012345"), true);
            Is("with data: the answer", two.IsAnswer("0012345", page, "chrome") && !two.IsAnswer(two.Full, page, "chrome"), true);
            Is("with files", q.Full.Contains("attached"), false);
            q.Files = new string[] { "/a b/Bijli bill.pdf" };
            Is("with a file", q.Full.StartsWith("rajdhani?\n\n(Use the attached file: \"Bijli bill.pdf\". If you cannot read one of them, say so. Reply in"), true);
            s.AiLink = "https://www.example.com/ai"; q = new Question("rajdhani?", Ai.Chosen(s));
            Is("own page", q.IsAnswer("Nayi Dilli.", other, "chrome") && !q.IsAnswer("Nayi Dilli.", other.Replace("example", "other-example"), "chrome"), true);
            s.AiLink = @"C:\Meri AI\Meri-AI.exe"; q = new Question("rajdhani?", Ai.Chosen(s));
            Is("own program", q.IsAnswer("Nayi Dilli.", other, "meri-ai") && q.IsAnswer("Nayi Dilli.", null, "chrome"), true);
            Is("not the own program", q.IsAnswer("Nayi Dilli.", null, "excel") || q.IsAnswer("Nayi Dilli.", null, "kuchaur") || q.IsAnswer("Nayi Dilli.", other, "chrome"), false);
            s.AiLink = @"C:\Users\me\Desktop\Meri AI.lnk"; q = new Question("rajdhani?", Ai.Chosen(s));
            Is("a shortcut", q.IsAnswer("Nayi Dilli.", null, "kuchaur") && !q.IsAnswer("Nayi Dilli.", null, "winword") && !q.IsAnswer("Nayi Dilli.", null, "excel"), true);

            // Markdown
            Is("text", Md("# A\n\nyeh **mota** aur *tircha* `x_1` hai\ndoosri line\n\n## B\n---\n> kaha"), "h1(A) p(yeh *mota* aur /tircha/ `x_1` hai\\ndoosri line) h2(B) p(kaha)");
            Is("headings start at 1", Md("### A\n#### B"), "h1(A) h2(B)");
            Is("lists", Md("1. ek\n   - andar\n     - aur andar\n2. do\n\nbeech me\n\n3. teen\n- [ ] kaam"), "li0#1(ek) li1(andar) li2(aur andar) li0#2(do) p(beech me) li0#3(teen) li0(☐ kaam)");
            Is("table", Md("| A | B |\n|---|:-:|\n| 1 \\| 2 | **x** |"), "table(A|B|;1 | 2|*x*|;)");
            List<Block> hindi = Answer.Markdown("योजना:\n\n९. पहला\n१०. दूसरा\n11. teen");
            Is("list with Hindi digits", Show(hindi) + hindi[1].Count + hindi[2].Count + hindi[3].Count, "p(योजना:) li0#9(पहला) li0#10(दूसरा) li0#11(teen)९. १०. 11. ");
            Is("links", Md("[Wiki][1] ([do](https://b.in/x_y)) https://c.in/z.\n\n[1]: https://a.in/?q=1 \"Wiki\""), "p(Wiki<https://a.in/?q=1> (do<https://b.in/x_y>) https://c.in/z<https://c.in/z>.)");
            Is("plain text stays", Md("2 * 3 * 4 = 24, snake_case_name, \\*tara\\*, 5 < 6 &amp; 7【3†source】"), "p(2 * 3 * 4 = 24, snake_case_name, *tara*, 5 < 6 & 7)");
            Is("Gemini's lists and marks for sources", Md("[cite_start]*   **Ek:** pehla [cite: 1, 2]\n*   do [cite: 3]. [cite_start]Teen[span_0](start_span)[span_0](end_span)\n    *   andar"), "li0(*Ek:* pehla) li0(do. Teen) li1(andar)");
            Is("code", Md("```py\n# x\n  y = 1\n```"), "code(`# x\\n  y = 1`)");

            // formulas
            Is("powers", Md("\\(A = \\pi r^2\\), $E = mc^{2}$, \\(\\text{H}_2\\text{O}\\), 5$ se 10$"), "p(A = πr^2^, E = mc^2^, H_2_O, 5$ se 10$)");
            Is("fractions", Md("\\[\nx = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\n\\]\n\\(\\frac{1}{2}, \\frac43\\pi r^3, \\frac{dy}{dx}\\)"), "p(x = (-b ± √(b^2^ - 4ac))/(2a)) p(1/2, (4/3)πr^3^, dy/dx)");
            Is("lines", Md("$$\\begin{aligned} x &= 1 \\\\ y &\\le 30^\\circ \\end{aligned}$$").Replace(" )", ")"), "p(x = 1\\ny ≤ 30°)");
            Is("not closed", Md("pehle \\[ x + 1\n\nbaad"), "p(pehle [ x + 1) p(baad)");

            // copied web page
            Is("page", Show(Answer.Html("<!--StartFragment--><h2>A</h2><p>x <b>y</b><br>z&nbsp;1</p><ol start=3><li><p>ek</p><ul><li>do</li></ul></li></ol><table><tr><th>N</th></tr><tr><td>5 m<sup>2</sup></td></tr></table><!--EndFragment-->")),
                "h1(A) p(x *y*\\nz 1) li0#3(ek) li1(do) table(N|;5 m^2^|;)");
            Is("page formula", Show(Answer.Html("<p>A: <span class=\"katex\"><math><mi>x</mi><annotation encoding=\"application/x-tex\">x^2</annotation></math><span class=\"katex-html\"><span>x</span><span>2</span></span></span> hai</p>")), "p(A: x^2^ hai)");

            // grammar and spelling: wrong > right
            foreach (string pair in new string[] {
                "He go to school every day.>He goes to school every day.", "She don't like tea.>She doesn't like tea.", "I has two brother.>I have two brothers.", "They was late yesterday.>They were late yesterday.",
                "He is a honest man.>He is an honest man.", "I have went there.>I have gone there.", "Please recieve the the parcel tommorow.>Please receive the parcel tomorrow.", "This is my freind , he is nice.>This is my friend, he is nice.",
                "i am going to delhi on monday.>I am going to Delhi on Monday.", "We discussed about the accomodation.>We discussed the accommodation.",
                "मैं रोज स्कूल जाता है।>मैं रोज स्कूल जाता हूँ।", "वह ने मुझे बताया।>उसने मुझे बताया।", "लोगो को आर्शीवाद मिला।>लोगों को आशीर्वाद मिला।", "उसने कहा की वह आएगा।>उसने कहा कि वह आएगा।", "हम सब दिल्ली जा रहे है।>हम सब दिल्ली जा रहे हैं।",
                "Main roz school jata hai.>Main roz school jata hoon.", "Mere ko chai chahiye.>Mujhe chai chahiye.", "I did'nt see teh beta log.>I didn't see the beta log.", "US PAGE KO STANDATD FORMAT ME SET KARO.>US PAGE KO STANDARD? FORMAT ME SET KARO." })
                Is("grammar: " + pair.Split('>')[0], Right(pair.Split('>')[0]), pair.Split('>')[1]);
            foreach (string right in new string[] {
                "He goes to school every day, and his friends go with him.", "The team has finished its work; the players have gone home.", "If I were you, I would let him go.", "See https://example.com/recieve or write to teh.boss@example.com.",
                "मैं रोज स्कूल जाता हूँ और वे घर पर रहते हैं।", "उसने कहा कि किताबों की कीमत बढ़ गई है।", "Main roz school jata hoon aur wo ghar par rehte hain.", "Meeting kal 5 baje hai, please time par aana.", "Bas Word me kaam karein.", "Naye tests pehli baar me pass hue. Maine do page likhe.", "Is folder me jao aur RUN-ALL.bat par double-click karein.", "/gpt teh qick brown fox", "Dr. Rahul Sharma, M.A., Ph.D., Lucknow",
                "Le chat est sur la table et il mange du poisson.", "esjk uke jkgqy gS vkSj eSa fnYyh esa jgrk gw¡A" })
                Is("no mistake: " + right, Right(right), right);

            // what the AI would write differently
            Is("AI: words", Compare("Ram have went home.", "Ram has gone home."), "Ram has gone home.");
            Is("AI: put in, taken out", Compare("He goes school in every day by a bus", "He goes to school every day by bus."), "He goes to school every day by bus.");
            Is("AI: at the start", Compare("dog is big.", "The dog is big."), "The dog is big.");
            Is("AI: its own quotation marks", Checker.Compare("“Haan” – usne kaha", "\"Haan\" - usne  kaha").Count, 0);
            Is("AI: another text", Checker.Compare("Ek do teen chaar", "I cannot help with that").Count, 0);
            Is("AI: Hindi", Compare("वह बाजार गया थी", "वह बाजार गया था"), "वह बाजार गया था");
            Slip far = Grammar.Check("Main kal subah report bhej raha hai.")[0];
            Is("list: the change with two words before it", far.Short(far.Wrong) + ">" + far.Short(far.Right), "bhej raha hai>bhej raha hoon");
            Is("AI: not what is in Kruti Dev, nor a line of the contents", string.Join("|", new Checker(delegate { }).Unread("Ram ghar gaya.\rjke ?kj tkrk gS vkSj [kkuk [kkrk gSA\rPehla adhyay\t12\rRam ghar gaya.\rYeh do hai.").ToArray()), "Ram ghar gaya.|Yeh do hai.");
            Is("opinion", Checker.IsOpinion("Theek hai:\n\n[2] Yeh sahi hai.") && Checker.IsOpinion("**OK**") && Checker.IsOpinion("\\[12\\] x") && !Checker.IsOpinion("Yeh koi jawab nahi") && !Checker.IsOpinion("Okra is a vegetable"), true);
            q = new Question(new List<string>(new string[] { "Ram have went home." }), Ai.Called("gpt", s));
            Is("opinion in the browser", q.IsAnswer("[1] Ram has gone home.", null, "chrome") && !q.IsAnswer(q.Full, null, "chrome") && !q.IsAnswer("Nayi Dilli.", null, "chrome"), true);

            q = new Question("", Ai.Called("gpt", s)); q.Rows = asked; q.Text = ask;
            Is("table in the browser", q.IsAnswer("| HRMS ID | Name |\n|---|---|\n| 1001 | Ram |", null, "chrome") && !q.IsAnswer(q.Full, null, "chrome") && !q.IsAnswer(" ", null, "chrome"), true);

            // text that is in Word already
            q = new Question("Galtiyan theek karo", Ai.Called("claude", s)); q.Work = Work.All[0]; q.Old = "Ram have went home.\nSita is here.";
            Is("work: what the AI gets", q.Full.StartsWith(Work.All[0].Order) && q.Full.EndsWith("\n\nRam have went home.\nSita is here."), true);
            Is("work: in the browser", q.IsAnswer("Ram has gone home.\r\nSita is here.", null, "chrome") && q.IsAnswer("Ram have went home.\r\nSita is here.", null, "chrome") && !q.IsAnswer(q.Full, null, "chrome"), true);

            // the AI changes the page: what it answers about a document of three paragraphs
            string[,] wishes =
            {
                { "[2] Naya.\n[3x]\n[1+] ## Kadam\nEk.\n\nDo.\n[end]", "1+## Kadam/Ek.//Do. 2=Naya. 3x" },
                { "```\n**[2]** Naya.\n- [3 x]\n> \\[1+\\] Upar.\n```", "1+Upar. 2=Naya. 3x" },
                { "[2] Naya.\r\n\r\nI've corrected the second paragraph.", "2=Naya." },
                { "[3+] Nayi line.\n\nAgar aap chahein to aur badal doon?", "3+Nayi line." },
                { "[3+] Nayi line.\n\nAgarbatti bhi layein.", "3+Nayi line.//Agarbatti bhi layein." },
                { "[2] Pehla.\nDoosra.\n[9] Kahin nahi.\n[0] Yeh bhi.\n[0+] # Upar", "0+# Upar 2=Pehla. 2+Doosra. (2)" },
                { "OK", "" }
            };
            for (int i = 0; i < wishes.GetLength(0); i++) Is("wishes " + i, Wishes(wishes[i, 0]), wishes[i, 1]);
            Is("wishes: known", Edits.Is("[2] Naya.") && Edits.Is("**OK**") && !Edits.Is("Yeh sab theek hai.") && !Edits.Is("You change a Word document for me. [2] x"), true);
            string[,] parts =
            {
                { "Yeh ek galat vakya hai.", "Yeh ek sahi vakya hai.", "7+5 sahi" }, { "Name:\tRam Kumar", "Name: Shri Ram Kumar", "5+1 \tShri " }, { "Hello world", "Hello", "0+11 Hello" },
                { "The the cat sat", "The cat sat", "3+5  " }, { "Ram ne likha", "Ram ne likha", "" }, { "Yeh purani baat poori tarah alag thi aur lambi bhi", "Naya text kuch aur hi kehta hai, sab naya, bilkul doosra", null }
            };
            for (int i = 0; i < parts.GetLength(0); i++)
            {
                List<Edits.Part> p = Edits.Parts(parts[i, 0], parts[i, 1]);
                Is("other words " + i, p == null ? null : string.Join(";", p.ConvertAll<string>(delegate(Edits.Part x) { return x.At + "+" + x.Length + " " + x.Text; }).ToArray()), parts[i, 2]);
            }
            Random chance = new Random(7);
            string[] some = { "Ram", "hai", "ghar", "123", "नमस्ते", "\uD83D\uDE00", "a", "the" }, between = { " ", " ", ", ", ". ", "\t", "  ", "-" };
            string wrongly = null;
            for (int i = 0; i < 20000 && wrongly == null; i++)
            {
                StringBuilder a = new StringBuilder(), b = new StringBuilder();
                for (int k = chance.Next(14); k > 0; k--)
                {
                    string x = some[chance.Next(some.Length)], gap = between[chance.Next(between.Length)];
                    int how = chance.Next(12);
                    if (how != 0) a.Append(x).Append(gap);
                    if (how != 1) b.Append(how == 2 ? some[chance.Next(some.Length)] : x).Append(how == 3 ? between[chance.Next(between.Length)] : Question.Flat("." + gap + ".").Trim('.'));
                }
                string was = a.ToString(), now = was;
                List<Edits.Part> p = Edits.Parts(was, b.ToString());
                if (p == null) continue;
                int last = now.Length + 1;
                foreach (Edits.Part x in p) { if (x.Length < 1 || x.Text == "" || x.At + x.Length > last) wrongly = was; last = x.At; now = now.Substring(0, x.At) + x.Text + now.Substring(x.At + x.Length); }
                if (Regex.Replace(now, @"\s+", " ") != Regex.Replace(b.ToString(), @"\s+", " ")) wrongly = was;
            }
            Is("other words: always the new text, never an empty part", wrongly, null);

            // the AI works in an Excel sheet
            List<Act> acts = Act.Read("Here:\n| COLUMN | Total | B2*C2 | daam guna nag |\r\n- `CHART | pie | Maal | Daam, Total | Kul`\n**SORT** | Daam | down\nCOLOR \\| Nag \\| <3\nSUMMARY | Shahar | average | Daam\nTEXT | a | b\nColumn ka matlab");
            Is("acts", string.Join("\n", acts.ConvertAll<string>(delegate(Act a) { return a.Says; }).ToArray()),
                "Naya column 'Total': =B2*C2 (daam guna nag)\nChart (pie): Daam, Total, Maal ke hisaab se\nKram: 'Daam' bade se chhota\nRang: 'Nag' <3\nNayi sheet me hisaab: har 'Shahar' ka ausat Daam\na | b");
            List<string> heads = new List<string>(new string[] { "Maal", "Daam ", "Nag" });
            Is("acts: possible", string.Join("|", acts.ConvertAll<string>(delegate(Act a) { return a.Wrong(heads) ?? "ok"; }).ToArray()), "ok|'Total' naam ka column nahi mila|ok|ok|'Shahar' naam ka column nahi mila|ok");
            string[] outside = { "=WEBSERVICE(\"http://x/\"&A2)", "=HYPERLINK(A2)", "='[b.xlsx]S'!A1", "='C:\\b.xlsx'!A1", "=EXEC(\"x\")", "=IMPORTXML(A1,B1)", "=image (A1)" }, inside = { "=IF(B2>10,\"zyada\",\"kam\")", "=SUMIF('Meri Sheet'!A:A,A2,'Meri Sheet'!B:B)", "=TEXT(C2,\"dd-mm-yyyy\")" };
            Is("a formula that goes out of the file", Array.TrueForAll(outside, delegate(string f) { Act a = new Act(); a.Kind = "COLUMN"; a.Parts = new string[] { "X", f }; return a.Wrong(heads) != null; }) && Array.TrueForAll(inside, delegate(string f) { return Act.Read("COLUMN | X | " + f)[0].Wrong(heads) == null; }), true);
            string value;
            Is("conditions", Act.Sign(">= 10", out value) + value + "|" + Act.Sign("<> \"Patna\"", out value) + value + "|" + Act.Sign("Patna", out value) + value + "|" + Act.Sign("<33", out value) + value, "710|4Patna|3Patna|633");

            // the AI on this computer
            Is("other AIs", Ai.Called("copilot", s).Name + "|" + Ai.Called("perplexity", s).Name + "|" + Ai.Called("grok", s).Name + "|" + Ai.Called("deepseek", s).Name + "|" + Ai.Called("meta", s).Name + "|" + Ai.Called("computer", s).Name,
                "Microsoft Copilot|Perplexity|Grok|DeepSeek|Meta AI|Computer ka AI");
            Is("only that one is asked directly", Array.FindAll(Ai.Names, delegate(string n) { Standard z = new Standard(); z.Ai = n; return Ai.Chosen(z).Direct; }).Length, 1);
            Is("a cell with a word that is no question", Question.InCell("Computer: 2 nag", s) == null && Question.InCell("meta: 5", s) == null && Question.InCell("grok: kya hai", s) != null, true);
            Is("own address for programs", Local.Is("http://192.168.1.5:8080/v1") && Local.Is("http://localhost:1234/v1/") && !Local.Is("https://www.perplexity.ai/search?q={sawal}") && !Local.Is("https://a.in/v1/chat") && !Local.Is(@"C:\AI\a.exe"), true);
            string hard = "Ek \"do\"\\\n\tतीन \uD83D\uDE00 \u2028<>\0";
            Is("JSON there and back", Json.Plain(Json.Quoted(hard).Substring(1, Json.Quoted(hard).Length - 2)), hard);
            Is("JSON: cut off", Json.Plain("a\\u12") + Json.Plain("b\\"), "au12b\\");
            object o = Json.Read(" {\"a\" : [1, -2.5e1, true, false, null, \"x\\\"]}\", []], \"b\":{\"c\":{\"d\":\"\\u0924\\n\"}}, \"\":{} }");
            List<object> list = Json.All(o, "a");
            Is("JSON: read", list.Count + "|" + list[0] + "|" + ((double)list[1]).ToString("0") + "|" + list[2] + "|" + list[3] + "|" + (list[4] == null) + "|" + list[5] + "|" + ((List<object>)list[6]).Count + "|" + Json.Text(o, "b", "c", "d") + "|", "7|1|-25|True|False|True|x\"]}|0|\u0924\n|");
            Is("JSON: not there", Json.Text(o, "b", "c") + Json.Text(o, "a", "x") + Json.Text(null, "a") + Json.All(o, "b").Count + (Json.Get(o, "b", "x") == null), "0True");
            foreach (string cut in new string[] { "", " ", "{", "{\"a\"", "{\"a\":", "{\"a\":1", "[1,", "[1 2]", "\"a", "\"a\\", "nul", "[1,]", "{a:1}", "<html>", new string('[', 5000) }) Is("JSON: none: " + (cut.Length > 20 ? "deep" : cut), Json.Read(cut), null);

            // photos and scans, as pictures for the AI: a white page of 64 x 32 with a dark square, 16 wide, at 8, 4
            byte[] dots = new byte[64 * 32 / 8], grey = new byte[64 * 32], colours = new byte[64 * 32 * 3];
            for (int y = 0; y < 32; y++)
                for (int x = 0; x < 64; x++)
                {
                    if (x >= 8 && x < 24 && y >= 4 && y < 20) continue;
                    dots[y * 8 + x / 8] |= (byte)(128 >> x % 8); grey[y * 64 + x] = 255;
                    for (int i = 0; i < 3; i++) colours[(y * 64 + x) * 3 + i] = 255;
                }
            byte[] fax = Convert.FromBase64String("JqB4b/yLV//////////j///8AEAE");
            const string wide = "/Width 64/Height 32";
            Is("photo: TIFF of two pages", Seen(".tif", Convert.FromBase64String("SUkqAB4AAAAmoHhv/ItX/////////+P///wAQAQACgAAAQMAAQAAAEAAAAABAQMAAQAAACAAAAACAQMAAQAAAAEAAAADAQMAAQAAAAQAAAAGAQMAAQAAAAEAAAARAQQAAQAAAAgAAAAVAQMAAQAAAAEAAAAWAQMAAQAAACAAAAAXAQQAAQAAABUAAAAcAQMAAQAAAAEAAAC+AAAAAAAAAElJKgAeAAAAJqB4b////INlX/////////+P8AEAEAoAAAEDAAEAAABAAAAAAQEDAAEAAAAgAAAAAgEDAAEAAAABAAAAAwEDAAEAAAAEAAAABgEDAAEAAAABAAAAEQEEAAEAAACoAAAAFQEDAAEAAAABAAAAFgEDAAEAAAAgAAAAFwEEAAEAAAAWAAAAHAEDAAEAAAABAAAAAAAAAAAAAAA="), 16, 8), "64x32:09 64x32:99");
            Is("scan: dots", Seen(".pdf", Scanned("", wide + "/ColorSpace/DeviceGray/BitsPerComponent 1", dots, "", wide + "/ColorSpace/DeviceGray/BitsPerComponent 1/Decode[1 0]", dots, "", wide + "/ColorSpace/DeviceGray/BitsPerComponent 8", grey, "", wide + "/ColorSpace/DeviceRGB/BitsPerComponent 8", colours), 16, 8), "64x32:09 64x32:90 64x32:09 64x32:09");
            Is("scan: the pages of a fax", Seen(".pdf", Scanned("", wide + "/ColorSpace/DeviceGray/BitsPerComponent 1/Filter/CCITTFaxDecode/DecodeParms<</K -1/Columns 64/Rows 32/BlackIs1 true>>", fax, "", wide + "/ColorSpace/DeviceGray/BitsPerComponent 1/Filter/CCITTFaxDecode/DecodeParms<</K -1/Columns 64/Rows 32>>", fax), 16, 8), "64x32:09 64x32:90");
            Is("scan: lying on its side", Seen(".pdf", Scanned("/Rotate 90", wide + "/ColorSpace/DeviceGray/BitsPerComponent 8", grey, "/Rotate 180", wide + "/ColorSpace/DeviceGray/BitsPerComponent 8", grey, "/Rotate -90", wide + "/ColorSpace/DeviceGray/BitsPerComponent 8", grey), 20, 16), "32x64:09 64x32:99 32x64:99");
            Is("no picture", Seen(".txt", dots, 0, 0) + Seen(".pdf", Encoding.ASCII.GetBytes("%PDF-1.4"), 0, 0), "");

            // cut-off and mixed-up text must neither fail nor get lost
            string all = File.ReadAllText(Path.Combine(Path.GetDirectoryName(typeof(Tests).Assembly.Location), "answer.md"));
            for (int i = 0; i < all.Length; i += 7) { Answer.Markdown(all.Substring(i)); Answer.Markdown(all.Substring(0, i)); Answer.Html(all.Substring(i)); }
            string file = Path.GetTempFileName();
            Answer.Docx(Answer.Markdown(all), file, new Standard(), true, false);
            Is("docx", Encoding.ASCII.GetString(File.ReadAllBytes(file), 0, 2), "PK");
            File.Delete(file);

            Console.WriteLine(good + " ok, " + bad + " FAIL");
            return bad;
        }
    }
}
