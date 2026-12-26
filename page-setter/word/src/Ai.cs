// The AIs a question from Word can go to. Each opens in the user's own browser, with the user's own account;
// the user's own AI may also be a program on this computer.
using System;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;

namespace PageSetter
{
    sealed class Ai
    {
        public const string Gpt = "ChatGPT", Own = "Apna AI app";
        public static readonly string[] Names = { Gpt, "Claude", "Google Gemini", Own };    // as they stand in the window and in the settings

        static readonly Regex place = new Regex(@"\{sawal\}|%s", RegexOptions.IgnoreCase);  // where the question goes in a link
        static readonly Regex sites = new Regex(@"(^|\.)(chatgpt\.com|openai\.com|claude\.ai|gemini\.google\.com)$", RegexOptions.IgnoreCase);

        public string Name, Home;                                               // Home: its page or program, "" while the user has not given one
        public bool IsGpt;                                                      // its link is known to fill the question in, and its Windows app can be joined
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
                case Own:
                    if (s.AiName.Trim() != "") a.Name = s.AiName.Trim();
                    a.Home = Address(s.AiLink);
                    if (a.Home.IndexOf('\\') < 0 && place.IsMatch(a.Home)) { a.link = a.Home; a.Home = place.Replace(a.link, ""); }
                    break;
                default:
                    a.Name = Gpt; a.Home = "https://chatgpt.com/"; a.link = a.Home + "?q={sawal}"; a.IsGpt = true;
                    break;
            }
            return a;
        }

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
            }
            return word == OwnWord(s) ? Make(Own, s) : null;
        }

        /// <summary>What to write after "/" for the user's own AI: the letters of its name. "" when it has none, or when that word stands for another one.</summary>
        public static string OwnWord(Standard s)
        {
            string word = Regex.Replace(s.AiName.ToLowerInvariant(), @"[^\p{L}\p{M}\p{N}]", "");
            return Regex.IsMatch(word, "^(ai|ask|search|gpt|chatgpt|claude|gemini)$") ? "" : word;
        }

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
        public string Page(string question) { return link == null ? null : Chat.Fit(place.Replace(link, delegate(Match m) { return Chat.Escape(question); })); }

        bool Web { get { return Regex.IsMatch(Home, "^https?:", RegexOptions.IgnoreCase); } }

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
        public Ai To;
        public bool Browser;                                                    // the answer comes through Copy
        public DateTime Since = DateTime.UtcNow;

        static readonly Regex ask = new Regex(@"^\s*/\s?([\p{L}\p{M}\p{N}]+)(?![\p{L}\p{M}\p{N}_])[\s:,-]*(\S[\s\S]*)$");

        public Question(string text, Ai to) { Text = text; To = to; }

        /// <summary>The question in a line like "/gemini Diwali par nibandh likho", or null.</summary>
        public static Question In(string line, Standard s)
        {
            Match m = ask.Match(line.Replace('\v', '\n'));
            Ai to = m.Success ? Ai.Called(m.Groups[1].Value, s) : null;
            return to == null ? null : new Question(m.Groups[2].Value.Trim(), to);
        }
    }
}
