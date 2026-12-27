// Quick checks of everything that needs no Word. How to run them: README.md
using System;
using System.Collections.Generic;
using System.IO;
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

        static string Roles(params string[] lines)
        {
            List<Para> ps = new List<Para>();
            foreach (string l in lines) { Para p = new Para(); p.Text = l; ps.Add(p); }
            return string.Join(" ", Plan.Roles(ps, true, true, true));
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
            g.Ask(g.Open(asked), null, "", asked);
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

        static int Main()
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
            string ask = Table(staff).Ask(Table(staff).Open(asked), null, "Staff Data", asked);
            Is("table: question", ask.Substring(ask.IndexOf('|')), "| HRMS ID | Name | PF No |\n|---|---|---|\n| 1234567 |  |  |\n| 7654321 |  |  |");
            Is("table: file, key", ask.StartsWith(Grid.Begin + "Excel and Word files in my Google Drive. The data is in the file \"Staff Data\". Find") && ask.Contains("by its \"HRMS ID\":") && Table(staff).Ask(Table(staff).Open(new List<string>()), null, "", asked).Contains("in my Google Drive. Find"), true);
            Is("table: from an attached file", Table(staff).Ask(Table(staff).Open(new List<string>()), new string[] { "/a b/Staff.xlsx", "/c/Leave.pdf" }, "Staff Data", asked).StartsWith(Grid.Begin + "attached files: \"Staff.xlsx\", \"Leave.pdf\". Find"), true);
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
            Is("table: the better ID first", Table("Mobile No|HRMS ID|Name;98|12|").Ask(Table("Mobile No|HRMS ID|Name;98|12|").Open(new List<string>()), null, "", new List<string>()).Contains("by its \"HRMS ID\":"), true);
            Is("table: nothing to do", (Table("HRMS ID|Name;12|Ram").Problem ?? "").Contains("khali nahi") && (Table("HRMS ID|Name;|").Problem ?? "").Contains("heading likhein") && (Table("|;|").Problem ?? "").Contains("heading likhein"), true);
            StringBuilder long_ = new StringBuilder("HRMS ID|Name"); for (int i = 1; i <= 45; i++) long_.Append(";" + (1000 + i) + "|");
            asked.Clear(); Grid big = Table(long_.ToString()); ask = big.Ask(big.Open(asked), null, "", asked);
            Is("table: 40 rows at a time", asked.Count + " " + big.Open(asked).Count + " " + ask.Contains("| 1040 |") + " " + ask.Contains("| 1041 |"), "40 5 True False");
            Is("table: copied with the mouse", Filled(staff, "HRMS ID\tName\tPF No\n1234567\tRam\t9", null), "2.2=Ram 2.3=9 -7654321");
            Is("table: copied as a page, with a source", Filled(staff, "x", "<table><tr><th>HRMS ID</th><th>Name</th><th>PF No</th></tr><tr><td>1234567</td><td>Ram <a href=\"https://drive.google.com/x\">Staff Data</a></td><td>9</td></tr></table>"), "2.2=Ram 2.3=9 -7654321");
            const string code = "| HRMS ID | Name | PF No |\n|---|---|---|\n| 1234567 | Ram | 9 |";
            Is("table: shown as computer code", Filled(staff, "Yeh lijiye:\n\n```markdown\n" + code + "\n```", null) + ", " + Filled(staff, code, "<pre><code>" + code + "</code></pre>"), "2.2=Ram 2.3=9 -7654321, 2.2=Ram 2.3=9 -7654321");
            Is("table: none in the answer", Grid.Tables("Google Drive me yeh file nahi mili.", null).Count, 0);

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
            s.AiName = "Meta AI"; Is("own name", Asks("/metaai x", s) + ", " + Asks("/meta x", s) + ", " + Asks(Question.InCell("metaai: x", s)), "Meta AI: x, , Meta AI: x");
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
