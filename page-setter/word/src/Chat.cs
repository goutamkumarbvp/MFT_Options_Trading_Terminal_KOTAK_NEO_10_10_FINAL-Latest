// The way to ChatGPT and back. Page Setter itself never goes online: the question is opened in the user's own browser
// or ChatGPT app, and the answer comes back through the Copy button, or through MCP when the ChatGPT app is connected.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;

namespace PageSetter
{
    static class Chat
    {
        const string only = "\n\n(Reply in the language of the question. Write only the answer itself: it goes straight into a Word document.)";
        static readonly Regex ask = new Regex(@"^\s*/\s?(?:gpt|chatgpt|ask|search)\b[\s:,-]*(\S[\s\S]*)$", RegexOptions.IgnoreCase);

        /// <summary>The question in a line like "/gpt Diwali par nibandh likho", or null.</summary>
        public static string Question(string line) { Match m = ask.Match(line.Replace('\v', '\n')); return m.Success ? m.Groups[1].Value.Trim() : null; }

        // ---------- browser ----------
        /// <summary>A link that opens ChatGPT with the question filled in, or null when it is too long for a link.</summary>
        public static string Link(string question) { return Fit("https://chatgpt.com/?q=" + Escape(question + only)); }

        public static string Full(string question) { return question + only; }

        static string Fit(string url) { return url.Length < 2000 ? url : null; }         // Windows passes on about 2080 letters

        /// <summary>Letters of all languages stay as they are, which keeps a Hindi question nine times shorter.</summary>
        static string Escape(string s)
        {
            StringBuilder b = new StringBuilder();
            foreach (char c in s)
                if (c > 127 && !char.IsWhiteSpace(c) && !char.IsControl(c) || c < 128 && char.IsLetterOrDigit(c) || "-_.~".IndexOf(c) >= 0) b.Append(c);
                else foreach (byte x in Encoding.UTF8.GetBytes(c.ToString())) b.Append('%').Append(x.ToString("X2"));
            return b.ToString();
        }

        static readonly Regex sources = new Regex("chatgpt|codex|chrom|firefox|iexplore|brave|opera|vivaldi|ucbrowser|duckduckgo|waterfox|palemoon|maxthon|^(msedge|arc|browser|zen|atlas|comet|whale)$", RegexOptions.IgnoreCase);
        static string usual;

        /// <summary>The program name of the default browser, in case it is one we do not know.</summary>
        static string Browser()
        {
            if (usual != null) return usual;
            usual = "";
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice"))
                using (RegistryKey c = Registry.ClassesRoot.OpenSubKey((k == null ? "https" : k.GetValue("ProgId") as string) + @"\shell\open\command"))
                {
                    Match m = Regex.Match(c.GetValue("") as string, @"([^\\""]+)\.exe", RegexOptions.IgnoreCase);
                    if (m.Success) usual = m.Groups[1].Value.ToLowerInvariant();
                }
            }
            catch (Exception) { }                                               // only a help: the list above has the usual ones
            return usual;
        }

        /// <summary>Whether text copied while a question is open is ChatGPT's answer to it.</summary>
        public static bool IsAnswer(string text, string html, string owner, string question)
        {
            if (text == null || !sources.IsMatch(owner) && (owner == "" || owner != Browser())) return false;
            Match from = Regex.Match(html ?? "", @"^SourceURL:\s*https?://([^/\s:]+)", RegexOptions.Multiline | RegexOptions.IgnoreCase);
            if (from.Success && !Regex.IsMatch(from.Groups[1].Value, @"(^|\.)(chatgpt|openai)\.com$", RegexOptions.IgnoreCase)) return false;      // copied from another page
            string t = Flat(text), q = Flat(Full(question));
            return t != "" && !q.Contains(t) && !Regex.IsMatch(t, @"^https?://\S+$");
        }

        static string Flat(string s) { return Regex.Replace(s, @"\s+", " ").Trim(); }

        // ---------- ChatGPT app: the program that waits in the app (Mcp) and the one next to Word pass each other notes ----------
        static readonly string box = Path.Combine(Standard.Home, "chat"), waiting = Path.Combine(box, "waiting.txt"), working = Path.Combine(box, "working.txt");

        static double Age(string file) { return File.Exists(file) ? Math.Abs((DateTime.UtcNow - File.GetLastWriteTimeUtc(file)).TotalSeconds) : 1e9; }

        /// <summary>ChatGPT waits for a question from Word, or is answering one and then waits for the next.</summary>
        public static bool Listening { get { return Age(waiting) < 6 || Age(working) < 240; } }

        public static void Wait(bool on)
        {
            Directory.CreateDirectory(box);
            try { if (on) { File.WriteAllText(waiting, ""); File.Delete(working); } else File.Delete(waiting); } catch (IOException) { }
        }

        public static void Send(string ticket, string text) { Write(Path.Combine(box, "question-" + DateTime.UtcNow.ToString("yyyyMMddHHmmssfff") + "-" + ticket + ".txt"), text); }

        static string[] Files(string pattern) { if (!Directory.Exists(box)) return new string[0]; string[] f = Directory.GetFiles(box, pattern); Array.Sort(f); return f; }

        /// <summary>True while ChatGPT has not taken this question.</summary>
        public static bool Untaken(string ticket) { return Files("question-*-" + ticket + ".txt").Length > 0; }

        public static void Cancel(string ticket) { foreach (string f in Files("question-*-" + ticket + ".txt")) try { File.Delete(f); } catch (IOException) { } }

        /// <summary>The oldest question: ticket and text. It is taken, so that no one else answers it.</summary>
        public static string[] Take()
        {
            foreach (string f in Files("question-*.txt"))
            {
                string mine = Path.Combine(box, Guid.NewGuid().ToString("N") + ".taken"), name = Path.GetFileNameWithoutExtension(f);
                bool old = Age(f) > 900;
                try { File.Move(f, mine); } catch (IOException) { continue; }
                string text = File.ReadAllText(mine, Encoding.UTF8);
                File.Delete(mine);
                if (old) continue;                                              // left from an earlier day
                File.WriteAllText(working, "");
                return new string[] { name.Substring(name.LastIndexOf('-') + 1), text };
            }
            return null;
        }

        /// <summary>Leaves the answer for the program next to Word. True when it was put in within the time.</summary>
        public static bool Answer(string ticket, string text, int seconds)
        {
            string file = Path.Combine(box, "answer-" + Regex.Replace(ticket ?? "", "[^A-Za-z0-9]", "") + ".md");
            Write(file, text);
            for (int i = 0; i < seconds * 5; i++) { if (!File.Exists(file)) return true; Thread.Sleep(200); }
            return false;
        }

        /// <summary>Files with answers. The ticket is in the name, and empty when the user wrote in ChatGPT, not in Word.</summary>
        public static string[] Answers() { return Files("answer-*.md"); }

        public static string Ticket(string file) { return Path.GetFileNameWithoutExtension(file).Substring(7); }

        static void Write(string file, string text)
        {
            Directory.CreateDirectory(box);
            string part = file + "." + System.Diagnostics.Process.GetCurrentProcess().Id + ".part";
            File.WriteAllText(part, text, new UTF8Encoding(false));
            for (int i = 0; ; i++)
                try { File.Delete(file); File.Move(part, file); return; } catch (IOException) { if (i > 20) throw; Thread.Sleep(50); }
        }

        // ---------- connecting the ChatGPT app ----------
        public const string Prompt = "Mere Microsoft Word se jude raho. page-setter ka tool next_word_question chalao aur mere sawal ka intezaar karo (ek ghanta bhi lag sakta hai). " +
            "Jo sawal aaye, uska poora jawab put_answer_in_word se Word me daalo, phir next_word_question dobara chalao. Yeh tab tak karte raho jab tak tool rukne ko na kahe.";

        public static string AppLink(string prompt) { return Fit("codex://threads/new?prompt=" + Escape(prompt)); }

        public static string AppQuestion(string ticket, string text) { return text + "\n\n(page-setter ke tool put_answer_in_word se poora jawab Word me daalo, ticket " + ticket + ". Jawab Markdown me, sawal ki bhasha me.)"; }

        public static string ConfigFile
        {
            get
            {
                string home = Environment.GetEnvironmentVariable("CODEX_HOME");
                return Path.Combine(string.IsNullOrEmpty(home) ? Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE") ?? Environment.GetFolderPath(Environment.SpecialFolder.Personal), ".codex") : home, "config.toml");
            }
        }

        /// <summary>Adds Page Setter to the list of MCP servers that the ChatGPT app starts. Everything else in the file stays.</summary>
        public static string Config(string old, string exe)
        {
            StringBuilder b = new StringBuilder();
            bool mine = false;
            foreach (string line in old.Replace("\r\n", "\n").Split('\n'))
            {
                if (Regex.IsMatch(line, @"^\s*\[")) mine = Regex.IsMatch(line, @"^\s*\[\s*mcp_servers\s*\.\s*[""']?page-setter[""']?\s*[\].]");
                if (!mine) b.Append(line).Append('\n');
            }
            string rest = b.ToString().TrimEnd('\n', ' ');
            return (rest == "" ? "" : rest + "\n\n") + "[mcp_servers.page-setter]\ncommand = \"" + exe.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"\nargs = [\"mcp\"]\n" +
                "startup_timeout_sec = 30\ntool_timeout_sec = 3600\ndefault_tools_approval_mode = \"approve\"\n";
        }

        public static void Connect(string exe)
        {
            string file = ConfigFile, old = File.Exists(file) ? File.ReadAllText(file, Encoding.UTF8) : "", now = Config(old, exe);
            if (now == old.Replace("\r\n", "\n")) return;
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            if (old != "") File.Copy(file, file + ".before-page-setter", true);
            File.WriteAllText(file, now, new UTF8Encoding(false));
        }
    }

    // ---------- MCP: ChatGPT starts "PageSetter.exe mcp" and talks to it over standard input and output ----------
    static class Mcp
    {
        const string about = "Connects the user's Microsoft Word to you. To serve Word: call next_word_question and wait. It returns a question the user typed in Word and its ticket. " +
            "Answer it fully with put_answer_in_word, then call next_word_question again, and go on until it says stop. The user is in Word and does not see this chat, so ask nothing here. " +
            "When the user asks here for something to be written in Word, call put_answer_in_word without a ticket. next_word_question can take up to 50 minutes, and that is normal: if your tool runner has a yield or wait time, set it to 3300000 ms.";
        const int longest = 50 * 60;                                            // seconds; tool_timeout_sec is 3600
        static int idle;

        public static void Serve(Stream input, Stream output)
        {
            StreamReader r = new StreamReader(input, new UTF8Encoding(false));
            object gate = new object();
            for (string line; (line = r.ReadLine()) != null; )
            {
                if (line.Trim() == "") continue;
                Dictionary<string, object> m;
                try { m = Json.Read(line) as Dictionary<string, object>; } catch (FormatException) { continue; }
                if (m == null || !m.ContainsKey("method")) continue;
                if ((string)m["method"] == "notifications/cancelled") lock (stopped) stopped[Json.Write(Json.Get(Json.Get(m, "params") as Dictionary<string, object>, "requestId"))] = true;
                if (!m.ContainsKey("id")) continue;                             // notes need no reply
                // each call on its own thread: waiting for Word must not hold up the rest
                Thread t = new Thread(delegate()
                {
                    string reply;
                    try { reply = "\"result\":" + Reply(Json.Write(m["id"]), (string)m["method"], Json.Get(m, "params") as Dictionary<string, object>); }
                    catch (NotSupportedException) { reply = "\"error\":{\"code\":-32601,\"message\":\"Method not found\"}"; }
                    byte[] b = new UTF8Encoding(false).GetBytes("{\"jsonrpc\":\"2.0\",\"id\":" + Json.Write(m["id"]) + "," + reply + "}\n");
                    lock (gate) { output.Write(b, 0, b.Length); output.Flush(); }
                });
                t.IsBackground = true;                                          // ends with the app
                t.Start();
            }
        }

        static readonly Dictionary<string, bool> stopped = new Dictionary<string, bool>();
        static bool Stopped(string id) { lock (stopped) return stopped.ContainsKey(id); }

        static string Reply(string id, string method, Dictionary<string, object> p)
        {
            switch (method)
            {
                case "initialize":
                    string version = Json.Get(p, "protocolVersion") as string ?? "2025-06-18";
                    return "{\"protocolVersion\":" + Json.Write(version) + ",\"capabilities\":{\"tools\":{}},\"serverInfo\":{\"name\":\"page-setter\",\"title\":\"Page Setter for Word\",\"version\":\"1.0\"},\"instructions\":" + Json.Write(about) + "}";
                case "ping": return "{}";
                case "tools/list":
                    return "{\"tools\":[" +
                        Tool("next_word_question", "Waits until the user types a question in Microsoft Word, then returns it with its ticket. Waiting up to 50 minutes is normal.", "", "", true) + "," +
                        Tool("put_answer_in_word", "Puts your complete answer in the Word document open on the user's computer and sets the page. With a ticket it goes to the place of that question, without one to the cursor. Only the answer itself, no greeting or closing question.",
                            "\"answer\":{\"type\":\"string\",\"description\":\"Markdown: # headings, lists, tables, **bold**\"},\"ticket\":{\"type\":\"string\",\"description\":\"From next_word_question\"}", "\"answer\"", false) + "]}";
                case "tools/call":
                    Dictionary<string, object> a = Json.Get(p, "arguments") as Dictionary<string, object>;
                    try { return Text(Call(id, Json.Get(p, "name") as string, a), false); }
                    catch (Exception e) { if (e is NotSupportedException) throw; return Text(e.Message, true); }
            }
            throw new NotSupportedException();
        }

        static string Tool(string name, string text, string props, string need, bool reads)
        {
            return "{\"name\":\"" + name + "\",\"description\":" + Json.Write(text) + ",\"inputSchema\":{\"type\":\"object\",\"properties\":{" + props + "},\"required\":[" + need + "]},\"annotations\":{\"readOnlyHint\":" + (reads ? "true" : "false") + ",\"destructiveHint\":false,\"openWorldHint\":false}}";
        }

        static string Text(string text, bool wrong) { return "{\"content\":[{\"type\":\"text\",\"text\":" + Json.Write(text) + "}],\"isError\":" + (wrong ? "true" : "false") + "}"; }

        static string Call(string id, string tool, Dictionary<string, object> a)
        {
            Program.Window();                                                   // the program next to Word does the work there
            if (tool == "put_answer_in_word")
            {
                string answer = Json.Get(a, "answer") as string;
                if (answer == null || answer.Trim() == "") throw new InvalidOperationException("The answer is empty.");
                idle = 0;
                return (Chat.Answer(Json.Get(a, "ticket") as string, answer, 20) ? "Page Setter has taken the answer." : "Word is closed or busy. The answer goes in as soon as Word is ready.") + " If you are serving Word, call next_word_question again now.";
            }
            if (tool != "next_word_question") throw new InvalidOperationException("Unknown tool: " + tool);
            try
            {
                for (int i = 0; i < longest * 4 && !Stopped(id); i++)
                {
                    string[] q = Chat.Take();
                    if (q != null) { idle = 0; return "Question from Word, ticket " + q[0] + ":\n\n" + q[1]; }
                    if (i % 8 == 0) Chat.Wait(true);
                    Thread.Sleep(250);
                }
            }
            finally { Chat.Wait(false); }
            return ++idle < 3 ? "No question yet. Call next_word_question again now." : "Stop: the user has not asked anything for hours. End your turn.";
        }
    }

    /// <summary>The little JSON that MCP needs.</summary>
    static class Json
    {
        public static object Get(Dictionary<string, object> o, string key) { object v; return o != null && o.TryGetValue(key, out v) ? v : null; }

        public static string Write(object v)
        {
            if (v == null) return "null";
            if (v is bool) return (bool)v ? "true" : "false";
            if (!(v is string)) return Convert.ToString(v, CultureInfo.InvariantCulture);
            StringBuilder b = new StringBuilder("\"");
            foreach (char c in (string)v)
                if (c == '"' || c == '\\') b.Append('\\').Append(c);
                else if (c < ' ' || char.IsSurrogate(c)) b.Append("\\u").Append(((int)c).ToString("x4"));
                else b.Append(c);
            return b.Append('"').ToString();
        }

        public static object Read(string s) { int i = 0; object v = Value(s, ref i); Skip(s, ref i); if (i < s.Length) throw new FormatException(); return v; }

        static void Skip(string s, ref int i) { while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }

        static char At(string s, int i) { if (i >= s.Length) throw new FormatException(); return s[i]; }

        static object Value(string s, ref int i)
        {
            Skip(s, ref i);
            char c = At(s, i);
            if (c == '{' || c == '[')
            {
                Dictionary<string, object> o = new Dictionary<string, object>(); List<object> l = new List<object>();
                char end = c == '{' ? '}' : ']';
                i++; Skip(s, ref i);
                if (At(s, i) == end) { i++; return c == '{' ? (object)o : l; }
                for (; ; i++)
                {
                    if (c == '[') l.Add(Value(s, ref i));
                    else
                    {
                        string key = Value(s, ref i) as string;
                        Skip(s, ref i);
                        if (key == null || At(s, i++) != ':') throw new FormatException();
                        o[key] = Value(s, ref i);
                    }
                    Skip(s, ref i);
                    if (At(s, i) == end) { i++; return c == '{' ? (object)o : l; }
                    if (s[i] != ',') throw new FormatException();
                }
            }
            if (c == '"')
            {
                StringBuilder b = new StringBuilder();
                for (i++; At(s, i) != '"'; i++)
                {
                    if (s[i] != '\\') { b.Append(s[i]); continue; }
                    char e = At(s, ++i);
                    if (e == 'u' && i + 4 >= s.Length) throw new FormatException();
                    if (e == 'u') { b.Append((char)int.Parse(s.Substring(i + 1, 4), NumberStyles.HexNumber)); i += 4; }
                    else b.Append(e == 'n' ? '\n' : e == 't' ? '\t' : e == 'r' ? '\r' : e == 'b' ? '\b' : e == 'f' ? '\f' : e);
                }
                i++;
                return b.ToString();
            }
            int a = i;
            while (i < s.Length && ",]} \t\r\n".IndexOf(s[i]) < 0) i++;
            string w = s.Substring(a, i - a);
            if (w == "true") return true;
            if (w == "false") return false;
            if (w == "null") return null;
            long n; double d;
            if (long.TryParse(w, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out n)) return n;
            if (double.TryParse(w, NumberStyles.Float, CultureInfo.InvariantCulture, out d)) return d;
            throw new FormatException();
        }
    }
}
