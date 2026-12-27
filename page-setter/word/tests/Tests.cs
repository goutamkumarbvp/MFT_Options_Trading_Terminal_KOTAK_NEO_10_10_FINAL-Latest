// Quick checks of everything that needs no Word. How to run them: README.md
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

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

        /// <summary>Which AI a line asks, and what; or null.</summary>
        static string Asks(string line, Standard s) { Question q = Question.In(line, s); return q == null ? null : q.To.Name + ": " + q.Text; }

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

            // the question in Word, and which AI it goes to
            Standard s = new Standard();
            Is("/gpt", Asks("/gpt Diwali par likho", s), "ChatGPT: Diwali par likho");
            Is("/Gpt:", Asks(" /Gpt: Diwali\vaur Holi", s), "ChatGPT: Diwali\naur Holi");
            Is("/claude, /gemini", Asks("/claude x", s) + ", " + Asks("/ Gemini - y", s), "Claude: x, Google Gemini: y");
            Is("ChatGPT when nothing is chosen", Asks("/ai x", s), "ChatGPT: x");
            s.Ai = "Claude";
            Is("the chosen one", Asks("/ai x", s) + ", " + Asks("/ask x", s) + ", " + Asks("/search Delhi ka mausam", s) + ", " + Asks("/gpt x", s), "Claude: x, Claude: x, Claude: Delhi ka mausam, ChatGPT: x");
            foreach (string line in new string[] { "/gpt", "/ai", "/aim", "/ai_x y", "likho /gpt x", "/gptx y", "and/or", "/home par jao", "/ x" }) Is("no question: " + line, Asks(line, s), null);
            s.AiName = "Meta AI"; Is("own name", Asks("/metaai x", s) + ", " + Asks("/meta x", s), "Meta AI: x, ");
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
