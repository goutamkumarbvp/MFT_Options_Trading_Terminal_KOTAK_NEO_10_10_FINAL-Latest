// The AIs a question from Word can go to, and how their answer is known. The question opens in the user's own browser, with
// the user's own account, and the answer comes back through the Copy button. Two are asked directly, and their answer comes by
// itself: ChatGPT when the user has signed in (Account.cs), and an AI on this computer that answers other programs (Local.cs).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    sealed class Ai
    {
        public const string Gpt = "ChatGPT", Own = "Apna AI app", Computer = "Computer ka AI", Files = "Google Drive";       // Files: no AI at all, the answer is looked up in the user's own files
        public static readonly string[] Names = { Gpt, "Claude", "Google Gemini", "Microsoft Copilot", "Perplexity", "Grok", "DeepSeek", "Meta AI", Computer, Own };       // as they stand in the window and in the settings

        static readonly Regex place = new Regex(@"\{sawal\}|%s", RegexOptions.IgnoreCase);  // where the question goes in a link
        static readonly Regex sites = new Regex(@"(^|\.)(chatgpt\.com|openai\.com|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|perplexity\.ai|grok\.com|deepseek\.com|meta\.ai)$", RegexOptions.IgnoreCase);

        public string Name, Home;                                               // Home: its page or program, "" while the user has not given one
        public bool Fills;                                                      // its link is known to fill the question in
        public bool Direct, Near;                                               // it answers without the user pressing anything; it does so on this computer
        string link;                                                            // its page with the question in it, or null

        static Ai Make(string name, Standard s)
        {
            Ai a = new Ai();
            a.Name = name;
            switch (name)
            {
                case "Claude":                                                  // claude.ai has filled the question in at some times and not at others
                    a.Home = "https://claude.ai/new"; a.link = a.Home + "?q={sawal}";
                    break;
                case "Google Gemini":                                           // Google has no link that does it
                    a.Home = "https://gemini.google.com/app";
                    break;
                case "Microsoft Copilot":
                    a.Home = "https://copilot.microsoft.com/";
                    break;
                case "Perplexity":                                              // these two have such a link, but do not promise it
                    a.Home = "https://www.perplexity.ai/"; a.link = a.Home + "search?q={sawal}";
                    break;
                case "Grok":
                    a.Home = "https://grok.com/"; a.link = a.Home + "?q={sawal}";
                    break;
                case "DeepSeek":
                    a.Home = "https://chat.deepseek.com/";
                    break;
                case "Meta AI":
                    a.Home = "https://www.meta.ai/";
                    break;
                case Computer:
                    a.Home = Local.App; a.Near = true;
                    break;
                case Files:
                    a.Home = Files;
                    break;
                case Own:
                    if (s.AiName.Trim() != "") a.Name = s.AiName.Trim();
                    a.Home = Address(s.AiLink); a.Near = Local.Is(a.Home);
                    if (a.Home.IndexOf('\\') < 0 && place.IsMatch(a.Home)) { a.link = a.Home; a.Home = place.Replace(a.link, ""); }
                    break;
                default:
                    a.Name = Gpt; a.Home = "https://chatgpt.com/"; a.link = a.Home + "?q={sawal}"; a.Fills = true;
                    a.Direct = Account.On && s.GptModel != Account.Site;
                    break;
            }
            a.Direct |= a.Near;
            return a;
        }

        /// <summary>The same one, on its website.</summary>
        public Ai Site { get { Ai a = (Ai)MemberwiseClone(); a.Direct = false; return a; } }

        /// <summary>The same one, in the way it is asked now: the user may have signed in since then, or out.</summary>
        public Ai Now(Standard s) { return Name == Gpt ? Make(Gpt, s) : this; }

        /// <summary>The one chosen in the window.</summary>
        public static Ai Chosen(Standard s) { return Make(s.Ai, s); }

        /// <summary>The one that "/word" in Word stands for, or null.</summary>
        public static Ai Called(string word, Standard s)
        {
            word = word.ToLowerInvariant();
            switch (word)
            {
                case "ai": case "ask": case "search": return Chosen(s);
                case "gpt": case "chatgpt": return Make(Gpt, s);
                case "claude": return Make("Claude", s);
                case "gemini": return Make("Google Gemini", s);
                case "copilot": return Make("Microsoft Copilot", s);
                case "perplexity": case "grok": case "deepseek": return Make(Array.Find(Names, delegate(string n) { return n.ToLowerInvariant() == word; }), s);
                case "meta": return Make("Meta AI", s);
                case "computer": return Make(Computer, s);
                case "drive": return Make(Files, s);
            }
            return word == OwnWord(s) ? Make(Own, s) : null;
        }

        /// <summary>What to write after "/" for the user's own AI: the letters of its name. "" when it has none, or when that word stands for another one.</summary>
        public static string OwnWord(Standard s)
        {
            string word = Regex.Replace(s.AiName.ToLowerInvariant(), @"[^\p{L}\p{M}\p{N}]", "");
            return Regex.IsMatch(word, "^(ai|ask|search|gpt|chatgpt|claude|gemini|copilot|perplexity|grok|deepseek|meta|computer|drive)$") ? "" : word;
        }

        /// <summary>The address of the user's own AI when a program may ask it, else "".</summary>
        public static string Asks(Standard s) { string a = Address(s.AiLink); return Local.Is(a) ? a : ""; }

        /// <summary>What the user gave as the address, in the form Windows opens: a link, an app link or the path of a program.</summary>
        static string Address(string s)
        {
            s = s.Trim().Trim('"').Trim();
            if (s == "" || s.IndexOf('\\') >= 0 || Regex.IsMatch(s, @"^[a-z][a-z0-9+.-]*:(?!\d)|\.exe$", RegexOptions.IgnoreCase)) return s;
            return (Regex.IsMatch(s, @"^(localhost|\d+\.\d+\.\d+\.\d+)([:/]|$)", RegexOptions.IgnoreCase) ? "http://" : "https://") + s;
        }

        /// <summary>Opens a link or a program, as a double-click does: a program starts in its own folder.</summary>
        public static void Open(string what)
        {
            ProcessStartInfo i = new ProcessStartInfo(what);
            if (File.Exists(what)) i.WorkingDirectory = Path.GetDirectoryName(Path.GetFullPath(what));
            Process.Start(i);
        }

        /// <summary>Its page with the question filled in, or null when it has none or the question is too long for a link.</summary>
        public string Page(string question)
        {
            string url = link == null ? null : place.Replace(link, delegate(Match m) { return Escape(question); });
            return url == null || url.Length >= 2000 ? null : url;              // Windows passes on about 2080 letters
        }

        /// <summary>Letters of all languages stay as they are, which keeps a Hindi question nine times shorter.</summary>
        public static string Escape(string s)
        {
            StringBuilder b = new StringBuilder();
            foreach (char c in s)
                if (c > 127 && !char.IsWhiteSpace(c) && !char.IsControl(c) || c < 128 && char.IsLetterOrDigit(c) || "-_.~".IndexOf(c) >= 0) b.Append(c);
                else foreach (byte x in Encoding.UTF8.GetBytes(c.ToString())) b.Append('%').Append(x.ToString("X2"));
            return b.ToString();
        }

        public bool Web { get { return Regex.IsMatch(Home, "^https?:", RegexOptions.IgnoreCase); } }

        /// <summary>Whether this is the user's own AI program. A shortcut or app link does not tell its name: then it is any program that is not known to be another.</summary>
        public bool Runs(string program)
        {
            if (Web || Home == "" || Regex.IsMatch(program, "^(|pagesetter|winword|excel|powerpnt|outlook|explorer|notepad)$")) return false;
            string exe = Regex.Match(Home, @"([^\\/]+)\.exe$", RegexOptions.IgnoreCase).Groups[1].Value;
            return exe == "" || program == "msedgewebview2" || program.Equals(exe, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Whether the answer may have been copied from a page of this site.</summary>
        public bool Owns(string site)
        {
            if (sites.IsMatch(site)) return true;                               // the user took the question to another AI
            if (!Web) return site == "localhost" || site == "127.0.0.1";        // the user's own program, with its page in the browser
            string home = Regex.Match(Home, @"//(?:www\.)?([^/:?#]+)").Groups[1].Value;
            return ("." + site).EndsWith("." + home, StringComparison.OrdinalIgnoreCase);
        }
    }

    /// <summary>A question that waits for its answer.</summary>
    sealed class Question
    {
        public string Ticket, Text, Document, Answer, Html;                     // Answer, Html: what was copied in the AI, not yet in Word
        public List<string> Read;                                               // the paragraphs to look through for mistakes, when that is the question
        public List<string> Rows;                                               // the IDs whose data is wanted, when it is for a table
        public string Sheet, Typed, Spot;                                       // when it is from Excel: file, sheet and cell, in three lines, what stood in that cell, and the cells of the answer
        public string[] Files;                                                  // those that go to the AI with it, or null
        public string Data;                                                     // what other files of the user have for it, or null
        public readonly List<string> From = new List<string>();                 // the names of these files
        public List<Block> Blocks;                                              // the answer, when it is from the files themselves
        public string Area;                                                     // asked beside the sheet: the cells that were chosen, beside or below which the answer goes, or into them
        public bool More;                                                       // no question at all: one more answer from the chat beside Word, for where the cursor is
        public Work Work;                                                       // what is to be done with text that is in Word already, or null
        public string Old;                                                      // that text, a line for each paragraph, or for each row of cells
        public bool Cells;                                                      // it is from more than one cell of Excel
        public int Cursor;                                                      // where the user was in the document
        public Mode Mode;                                                       // what is to become of the answer
        public IntPtr Window;                                                   // the one of Word or Excel it was asked in
        public List<string> Photos = new List<string>();                        // what the files show, for an AI that is asked directly
        public Turn Turn;                                                       // as it stands in the window beside the page
        public string Order, Draft;                                             // for another version of an answer that is there: what the AI is told, and that answer
        public Made For;                                                        // where it stands, or null
        public int Version = -1;                                                // which of its versions this is, -1 for a new one
        public string Past = "", Note = "";                                     // what was said before; what the user has to know about the answer
        public Edits Edits;                                                     // the paragraphs that the AI may change
        public string Table, Frame;                                             // the table in Excel it may work on, as the AI gets to see it; where it begins, and its headings
        public string Wrong;                                                    // why there will be no answer
        public bool Given;                                                      // they are there: the question itself is what the user has to paste now
        public Ai To;
        public DateTime Since = DateTime.UtcNow;

        static readonly Regex ask = new Regex(@"^\s*/\s?([\p{L}\p{M}\p{N}]+)(?![\p{L}\p{M}\p{N}_])[\s:,-]*(\S[\s\S]*)$");

        static readonly Regex colon = new Regex(@"^\s*(?!(?:ask|search|meta|computer)\s*:)([\p{L}\p{M}\p{N}]+)\s*[:：]\s*(\S[\s\S]*)$", RegexOptions.IgnoreCase);

        const string proof = "Correct the spelling and grammar in the numbered paragraphs below.", sheet = "You work on a table in Excel for me.";

        public Question(string text, Ai to) { Text = text; To = to; }

        public Question(List<string> read, Ai to)
        {
            StringBuilder b = new StringBuilder(proof + " Change only what is wrong: keep the language, the script, the meaning and the style. Reply only with the paragraphs that you changed, each in one line that starts with its number, like this:\n[2] the whole corrected paragraph\nNo explanations and no bold text. If nothing is wrong, reply only: OK\n");
            for (int i = 0; i < read.Count; i++) b.Append("\n[").Append(i + 1).Append("] ").Append(Regex.Replace(read[i], @"\s+", " ").Trim());
            Read = read; Text = b.ToString(); To = to;
        }

        /// <summary>The question in a line like "/gemini Diwali par nibandh likho", or null.</summary>
        public static Question In(string line, Standard s) { return In(ask.Match(line.Replace('\v', '\n')), s); }

        /// <summary>The question in a cell of Excel. There "/" opens the menu in place of being written, so it may also be "gemini: Diwali par nibandh likho".</summary>
        public static Question InCell(string text, Standard s) { return In(text, s) ?? In(colon.Match(text), s); }

        static Question In(Match m, Standard s)
        {
            Ai to = m.Success ? Ai.Called(m.Groups[1].Value, s) : null;
            return to == null ? null : new Question(m.Groups[2].Value.Trim(), to);
        }

        /// <summary>The question as the AI gets it.</summary>
        public string Full { get { return Asked + (Data == null ? "" : "\n\n--- From my files ---" + Data); } }

        /// <summary>The same without the data. Without the words in brackets some put a long answer in a file or a side page, where its Copy button is another one.</summary>
        string Asked
        {
            get
            {
                if (Edits != null) return Edits.Ask(Text);
                if (Table != null) return sheet + " " + Table + "\n\nWhat I want: " + Text + "\n\n" + Act.Order;
                string order = Order ?? (Work == null ? null : Work.Order);
                if (order != null) return order + " Write only the answer itself, right here in the chat, not in a file, canvas or artifact. No explanations.\n\n" + (Draft ?? Old);
                return Read != null || Rows != null ? Text : Text + (Past == "" ? "" : "\n\nWhat we have said before:" + Past) + "\n\n(" + (Files == null ? "" : "Use the attached " + Named(Files) + " If you cannot read one of them, say so. ") +
                    (Data == null ? "" : "Below is what my own files have about this. Copy names, numbers and dates exactly as they stand there, and never guess one that is missing. ") + "Reply in the language of the question. Write only the answer itself, right here in the chat, not in a file, canvas or artifact." +
                    (Sheet == null ? "" : " It goes into an Excel sheet: give lists and figures as a table with headings, anything else in short lines.") + ")";
            }
        }

        /// <summary>The names of files, for the AI: 'file: "Bill.pdf".'</summary>
        public static string Named(string[] files) { return (files.Length == 1 ? "file: \"" : "files: \"") + string.Join("\", \"", Array.ConvertAll<string, string>(files, Path.GetFileName)) + "\"."; }

        static readonly Regex sources = new Regex("chatgpt|claude|gemini|chrom|firefox|iexplore|brave|opera|vivaldi|ucbrowser|duckduckgo|waterfox|palemoon|maxthon|^(msedge|arc|browser|zen|atlas|comet|whale)$", RegexOptions.IgnoreCase);

        /// <summary>Whether text copied in this program, while the question is open, is the answer to it.</summary>
        public bool IsAnswer(string text, string html, string owner)
        {
            bool own = To.Runs(owner);
            if (text == null || !own && !sources.IsMatch(owner) && (owner == "" || owner != Browser.Name)) return false;
            Match from = Regex.Match(html ?? "", @"^SourceURL:\s*https?://([^/\s:]+)", RegexOptions.Multiline | RegexOptions.IgnoreCase);
            if (!own && from.Success && !To.Owns(from.Groups[1].Value)) return false;       // copied from another page
            if (Read != null) return !text.Contains(proof) && Checker.IsOpinion(text);
            if (Rows != null) return text.Trim() != "" && !text.Contains(Grid.Begin);
            if (Edits != null) return Edits.Is(text);
            if (Table != null) return !text.Contains(sheet) && Act.Is(text);
            string t = Flat(text), q = Flat(Asked);
            if (Work != null && Work.Instead && t == Flat(Old)) return true;    // nothing to put right
            return t != "" && t != Flat(Text) && t != Flat(Full) && (t.Split(' ').Length < 4 || !q.Contains(t)) && !Regex.IsMatch(t, @"^https?://\S+$");       // a short answer can stand in the question: "Patna ya Delhi?"
        }

        public static string Flat(string s) { return Regex.Replace(s, @"\s+", " ").Trim(); }
    }
}
