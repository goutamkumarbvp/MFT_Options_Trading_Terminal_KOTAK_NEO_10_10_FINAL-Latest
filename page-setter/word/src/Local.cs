// An AI that runs on this computer itself, in Ollama or LM Studio, or at an address of the user's own that ends in /v1. It needs no account, no key and
// no internet, and it may be asked by a program: so its answer comes into the page without the user pressing anything.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace PageSetter
{
    static class Local
    {
        public const string App = "https://ollama.com/download/windows";
        public const int Most = 60000;                                          // letters of one question: more than that such an AI does not keep in mind

        const string ollama = "http://127.0.0.1:11434", studio = "http://127.0.0.1:1234";

        static readonly Regex other = new Regex("embed|bge-|minilm|rerank|whisper|^modelperm-", RegexOptions.IgnoreCase);       // models that do not answer
        static readonly Regex id = new Regex(@"""id""\s*:\s*""((?:[^""\\]|\\.)+)"""), content = new Regex(@"""content""\s*:\s*""((?:[^""\\]|\\.)*)"""), error = new Regex(@"""(?:error|message)""\s*:\s*""((?:[^""\\]|\\.)+)""");
        static readonly Regex thought = new Regex(@"<think>[\s\S]*?(</think>\s*|$)");      // what some write down before the answer

        static volatile string[] models = new string[0];
        static Dictionary<string, string> places = new Dictionary<string, string>();       // where each model is to be asked
        static readonly AutoResetEvent wake = new AutoResetEvent(false);
        static readonly ManualResetEvent looked = new ManualResetEvent(false);
        static volatile string own = "";                                        // the address of the user's own AI, without /v1
        static volatile HttpWebRequest going;

        public delegate void Progress(string text, bool ended);

        /// <summary>The names of the models that are there, none when no such AI is running.</summary>
        public static string[] Models { get { return models; } }

        public static event ThreadStart Changed;

        /// <summary>Whether this address of the user's own AI is one that a program may ask.</summary>
        public static bool Is(string address) { return Regex.IsMatch(address, @"^https?://[^/]+(/[^?#]*)?/v1/?$", RegexOptions.IgnoreCase); }

        /// <summary>Begins to look for such an AI, now and then again: the user may start it at any time.</summary>
        public static void Start()
        {
            Thread t = new Thread(delegate() { for (; ; ) { Look(); looked.Set(); wake.WaitOne(20000, false); } });
            t.IsBackground = true; t.Priority = ThreadPriority.BelowNormal;
            t.Start();
        }

        /// <param name="address">Of the user's own AI, when it is such a one, else "".</param>
        public static void Own(string address)
        {
            address = address == "" ? "" : address.Remove(address.LastIndexOf("/v1", StringComparison.OrdinalIgnoreCase));
            if (address != own) { own = address; wake.Set(); }
        }

        /// <summary>The model that answers for this AI: the one the user has chosen, else the first. "" when there is none.</summary>
        public static string Model(Ai a, string chosen)
        {
            string[] all = models;
            Dictionary<string, string> at = places;
            if (a.Name == Ai.Computer && Array.IndexOf(all, chosen) >= 0) return chosen;
            string place;
            return Array.Find(all, delegate(string m) { return a.Name == Ai.Computer || at.TryGetValue(m, out place) && place == own; }) ?? "";
        }

        /// <summary>The same, when it may have been started just now.</summary>
        public static string Model(Ai a, string chosen, int wait)
        {
            string m = Model(a, chosen);
            if (m != "") return m;
            looked.Reset(); wake.Set(); looked.WaitOne(wait, false);
            return Model(a, chosen);
        }

        /// <summary>Whether a program waits for calls there. For another computer that is not known. Asking costs nothing, but a call that nobody takes costs seconds.</summary>
        static bool Listens(Uri place)
        {
            if (!place.IsLoopback) return true;
            try { return Array.Exists(IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners(), delegate(IPEndPoint p) { return p.Port == place.Port; }); }
            catch (NetworkInformationException) { return true; }
        }

        static void Look()
        {
            List<string> all = new List<string>();
            Dictionary<string, string> at = new Dictionary<string, string>();
            foreach (string place in new string[] { own, ollama, studio })
            {
                if (place == "" || at.ContainsValue(place)) continue;
                try
                {
                    if (!Listens(new Uri(place))) continue;
                    HttpWebRequest r = Request(place + "/v1/models");
                    r.Timeout = r.ReadWriteTimeout = 3000;
                    using (WebResponse a = r.GetResponse())
                    using (StreamReader s = new StreamReader(a.GetResponseStream(), Encoding.UTF8))
                        foreach (Match m in id.Matches(s.ReadToEnd()))
                        {
                            string name = Plain(m.Groups[1].Value);
                            if (other.IsMatch(name) || at.ContainsKey(name)) continue;
                            at[name] = place; all.Add(name);
                        }
                }
                catch (WebException) { }                                        // it is just starting, or is something else
                catch (IOException) { }
                catch (UriFormatException) { }
            }
            string[] now = all.ToArray();
            bool same = string.Join("\n", now) == string.Join("\n", models);
            places = at; models = now;
            ThreadStart changed = Changed;
            if (!same && changed != null) changed();
        }

        static HttpWebRequest Request(string address)
        {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create(address);
            r.Proxy = null; r.KeepAlive = false; r.ServicePoint.Expect100Continue = false;                               // an office's proxy has no way to this computer
            return r;
        }

        /// <summary>Asks a model. What it has written so far comes again and again, on another thread, and then the whole answer.</summary>
        /// <param name="failed">Gets the reason, in the words of that program.</param>
        public static void Ask(string model, string question, Progress so, Action<string> failed)
        {
            string place;
            if (!places.TryGetValue(model, out place)) { failed("Woh ab band hai."); return; }
            Stop();
            HttpWebRequest r = Request(place + (place == ollama ? "/api/chat" : "/v1/chat/completions"));
            going = r;
            Thread t = new Thread(delegate()
            {
                try
                {
                    byte[] body = Encoding.UTF8.GetBytes(Body(model, question, place == ollama));
                    r.Method = "POST"; r.ContentType = "application/json"; r.ContentLength = body.Length;
                    r.Timeout = r.ReadWriteTimeout = 15 * 60000;                // the first word can take minutes: the model is read from the disk
                    using (Stream s = r.GetRequestStream()) s.Write(body, 0, body.Length);
                    StringBuilder all = new StringBuilder();
                    string line, wrong = null;
                    using (WebResponse a = r.GetResponse())
                    using (StreamReader s = new StreamReader(a.GetResponseStream(), Encoding.UTF8))
                        while ((line = s.ReadLine()) != null)
                        {
                            Match m = content.Match(line);
                            if (m.Success && m.Groups[1].Length > 0) { all.Append(Plain(m.Groups[1].Value)); if (going == r) so(Clean(all), false); }
                            else if (!m.Success && line.Contains("\"error\"")) wrong = Why(line);
                        }
                    if (going != r) return;                                     // nobody waits for it any more
                    going = null;
                    string text = Clean(all).Trim();
                    if (wrong != null || text == "") failed(wrong ?? "Usne khali jawab diya."); else so(text, true);
                }
                catch (Exception e)
                {
                    if (going != r) return;                                     // stopped by the user
                    going = null;
                    WebException w = e as WebException;
                    if (w == null || w.Response == null) Disk.Log(e);
                    failed(w != null && w.Response != null ? Said(w.Response) : e.Message);
                    wake.Set();
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        /// <summary>Nobody waits for the answer any more: the model ends, so that the computer has its strength back.</summary>
        public static void Stop()
        {
            HttpWebRequest r = going;
            going = null;
            if (r != null) r.Abort();
        }

        static string Clean(StringBuilder all) { return thought.Replace(all.ToString(), ""); }

        static string Said(WebResponse a)
        {
            try { using (StreamReader s = new StreamReader(a.GetResponseStream(), Encoding.UTF8)) return Why(s.ReadToEnd()); }
            catch (IOException e) { return e.Message; }
        }

        static string Why(string answer)
        {
            Match m = error.Match(answer);
            string why = m.Success ? Plain(m.Groups[1].Value) : "Jawab samajh nahi aaya.";
            return why.Contains("memory") ? "Is model ke liye computer me RAM kam hai. Doosre program band karein, ya chhota model lagayein. (" + why + ")" : why;
        }

        // ---------- JSON, as much as is needed ----------
        /// <param name="room">Ollama keeps only a part of a long question in mind, unless it is told how much there is.</param>
        static string Body(string model, string question, bool room)
        {
            int need = 4096;
            while (room && need < 32768 && need < question.Length / 2 + 2048) need *= 2;
            return "{\"model\":" + Quoted(model) + ",\"stream\":true," + (room ? "\"options\":{\"num_ctx\":" + need + "}," : "") + "\"messages\":[{\"role\":\"user\",\"content\":" + Quoted(question) + "}]}";
        }

        public static string Quoted(string s)
        {
            StringBuilder b = new StringBuilder("\"");
            foreach (char c in s)
                if (c == '"' || c == '\\') b.Append('\\').Append(c);
                else if (c == '\n') b.Append("\\n");
                else if (c < ' ' || c >= '\uD800' && c < '\uE000' || c == '\u2028' || c == '\u2029') b.Append("\\u").Append(((int)c).ToString("x4"));
                else b.Append(c);
            return b.Append('"').ToString();
        }

        /// <summary>The text of a JSON string, without its quotes.</summary>
        public static string Plain(string s)
        {
            if (s.IndexOf('\\') < 0) return s;
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < s.Length; i++)
            {
                if (s[i] != '\\' || i + 1 == s.Length) { b.Append(s[i]); continue; }
                char c = s[++i];
                int n;
                if (c == 'u' && i + 4 < s.Length && int.TryParse(s.Substring(i + 1, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out n)) { b.Append((char)n); i += 4; }
                else b.Append(c == 'n' ? '\n' : c == 't' ? '\t' : c == 'r' ? '\r' : c == 'b' ? '\b' : c == 'f' ? '\f' : c);
            }
            return b.ToString();
        }
    }
}
