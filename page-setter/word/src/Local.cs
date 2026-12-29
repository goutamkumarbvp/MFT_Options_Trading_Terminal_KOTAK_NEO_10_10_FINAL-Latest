// An AI that runs on this computer itself, in Ollama or LM Studio, or at an address of the user's own that ends in /v1. It needs no account, no key and
// no internet, and it may be asked by a program: so its answer comes into the page without the user pressing anything.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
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
        public const string App = "https://ollama.com/download/windows", First = "gemma3:4b", Size = "3.3 GB";      // First: the model to begin with. It knows Hindi, and a computer with 8 GB can hold it
        public const int Most = 60000;                                          // letters of one question: more than that such an AI does not keep in mind

        const string ollama = "http://127.0.0.1:11434", studio = "http://127.0.0.1:1234", json = "application/json";

        static readonly Regex other = new Regex("embed|bge-|minilm|rerank|whisper|^modelperm-", RegexOptions.IgnoreCase);       // models that do not answer
        static readonly Regex id = new Regex(@"""id""\s*:\s*""((?:[^""\\]|\\.)+)"""), content = new Regex(@"""content""\s*:\s*""((?:[^""\\]|\\.)*)"""), error = new Regex(@"""(?:error|message)""\s*:\s*""((?:[^""\\]|\\.)+)""");
        static readonly Regex thought = new Regex(@"<think>[\s\S]*?(</think>\s*|$)");      // what some write down before the answer

        static volatile string[] models = new string[0];
        static Dictionary<string, string> places = new Dictionary<string, string>();       // where each model is to be asked
        static readonly AutoResetEvent wake = new AutoResetEvent(false);
        static volatile int begun, ended;                                       // how often it has looked
        static volatile bool bare;                                              // Ollama is running, without a model
        static volatile string own = "";                                        // the address of the user's own AI, without /v1
        static volatile HttpWebRequest getting;                                 // the download of a model
        static int opened;                                                      // when Ollama was opened

        /// <summary>The names of the models that are there, none when no such AI is running.</summary>
        public static string[] Models { get { return models; } }

        /// <summary>Whether Ollama is running, but has no model yet.</summary>
        public static bool Bare { get { return bare && models.Length == 0; } }

        /// <summary>Whether a model is being downloaded.</summary>
        public static bool Getting { get { return getting != null; } }

        public static event ThreadStart Changed;

        /// <summary>Whether this address of the user's own AI is one that a program may ask.</summary>
        public static bool Is(string address) { return Regex.IsMatch(address, @"^https?://[^/]+(/[^?#]*)?/v1/?$", RegexOptions.IgnoreCase); }

        /// <summary>Begins to look for such an AI, now and then again: the user may start it at any time.</summary>
        public static void Start()
        {
            Thread t = new Thread(delegate() { for (; ; ) { begun++; Look(); ended = begun; wake.WaitOne(20000, false); } });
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
            if (Model(a, chosen) == "") Again(wait);
            return Model(a, chosen);
        }

        /// <summary>Looks now.</summary>
        static void Again(int wait)
        {
            int next = begun + 1, from = Environment.TickCount;                 // one that has begun already may have missed it
            wake.Set();
            while (ended < next && Environment.TickCount - from < wait) Thread.Sleep(20);
        }

        /// <summary>Sees to it that one is running: Ollama is opened when it is on this computer and only closed. False when there is none.</summary>
        public static bool Runs()
        {
            if (models.Length == 0) Again(5000);
            if (models.Length > 0 || bare) return true;
            string app = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\Ollama\ollama app.exe");      // where its setup puts it
            if (!File.Exists(app)) return false;
            if (opened == 0 || Environment.TickCount - opened > 60000)
                try { using (Process.Start(app)) opened = Environment.TickCount; }
                catch (Win32Exception e) { Disk.Log(e); return false; }
            for (int from = Environment.TickCount; models.Length == 0 && !bare && Environment.TickCount - from < 25000; Thread.Sleep(250)) Again(5000);
            return models.Length > 0 || bare;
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
            bool empty = false;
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
                            string name = Json.Plain(m.Groups[1].Value);
                            if (other.IsMatch(name) || at.ContainsKey(name)) continue;
                            at[name] = place; all.Add(name);
                        }
                    empty |= place == ollama && !at.ContainsValue(place);
                }
                catch (WebException) { }                                        // it is just starting, or is something else
                catch (IOException) { }
                catch (UriFormatException) { }
            }
            string[] now = all.ToArray();
            bool same = string.Join("\n", now) == string.Join("\n", models);
            places = at; models = now; bare = empty;
            ThreadStart changed = Changed;
            if (!same && changed != null) changed();
        }

        static HttpWebRequest Request(string address)
        {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create(address);
            r.Proxy = null; r.KeepAlive = false; r.ServicePoint.Expect100Continue = false;                               // an office's proxy has no way to this computer
            r.Timeout = r.ReadWriteTimeout = 15 * 60000;                        // the first word can take minutes: the model is read from the disk
            return r;
        }

        /// <summary>Asks a model. When there is no answer, the reason comes in the words of that program.</summary>
        public static void Ask(string model, string question, Reply.Progress so, Action<string> failed)
        {
            Reply.Begin(delegate(Reply to)
            {
                string place, line, wrong = null;
                if (!places.TryGetValue(model, out place)) throw new Refused("Woh ab band hai.");
                HttpWebRequest r = Request(place + (place == ollama ? "/api/chat" : "/v1/chat/completions"));
                to.Now = r;
                StringBuilder all = new StringBuilder();
                try
                {
                    using (StreamReader s = Reply.Post(r, json, Body(model, question, place == ollama)))
                        while ((line = s.ReadLine()) != null)
                        {
                            Match m = content.Match(line);
                            if (m.Success) { all.Append(Json.Plain(m.Groups[1].Value)); if (all.Length > 0 && to.Due) to.So(Clean(all)); }
                            else if (line.Contains("\"error\"")) wrong = Why(line);
                        }
                }
                catch (Exception e)
                {
                    if (!to.Wanted) throw;
                    wake.Set();
                    throw new Refused(Reason(e));
                }
                if (wrong != null) throw new Refused(wrong);
                return Clean(all);
            }, so, failed);
        }

        // ---------- a model for Ollama ----------
        /// <summary>Has Ollama download the first model. The news for the user comes again and again, on another thread.</summary>
        public static void Get(Action<string> so)
        {
            HttpWebRequest r = Request(ollama + "/api/pull");
            getting = r;
            Reply.Run(delegate
            {
                string line, wrong = "Ollama ne beech me chhod diya.";
                int told = -1;
                try
                {
                    using (StreamReader s = Reply.Post(r, json, "{\"model\":" + Json.Quoted(First) + ",\"stream\":true}"))
                        while ((line = s.ReadLine()) != null)
                        {
                            if (line.Contains("\"error\"")) wrong = Why(line);
                            else if (line.Contains("\"success\"")) wrong = null;
                            double all = Number(line, "total"), have = Number(line, "completed");
                            if (all < 100e6 || told == (int)(100 * have / all)) continue;                                 // the small parts beside the model
                            told = (int)(100 * have / all);
                            so(First + " download ho raha hai: " + told + "% (" + Gb(have) + " / " + Gb(all) + " GB). Page Setter aur Ollama khule rakhein, apna kaam karte rahein.");
                        }
                }
                catch (Exception e) { if (getting == r) wrong = Reason(e); }
                if (getting != r) return;                                       // stopped by the user
                getting = null;
                if (wrong == null) Again(5000);
                so(wrong == null ? Ai.Computer + " taiyar hai. Word ya Excel me sawal likhein, jawab bina Copy dabaye aayega." : "Model download nahi hua: " + wrong + " 'AI kholo' phir se dabayein: jahan ruka tha wahin se aage chalega.");
            });
        }

        /// <summary>Stops that. Ollama keeps what it has.</summary>
        public static void Drop()
        {
            HttpWebRequest r = getting;
            getting = null;
            if (r != null) r.Abort();
        }

        static double Number(string line, string name) { Match m = Regex.Match(line, "\"" + name + "\"\\s*:\\s*(\\d+)"); return m.Success ? double.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : 0; }
        static string Gb(double n) { return (n / 1e9).ToString("0.0", CultureInfo.InvariantCulture); }

        // ---------- what comes back ----------
        static string Clean(StringBuilder all) { return thought.Replace(all.ToString(), ""); }

        /// <summary>What went wrong: in the words of that program, when it has said something.</summary>
        static string Reason(Exception e)
        {
            WebException w = e as WebException;
            if (w == null || w.Response == null) { Disk.Log(e); return e.Message; }
            try { using (StreamReader s = new StreamReader(w.Response.GetResponseStream(), Encoding.UTF8)) return Why(s.ReadToEnd()); }
            catch (IOException x) { return x.Message; }
        }

        static string Why(string answer)
        {
            Match m = error.Match(answer);
            string why = m.Success ? Json.Plain(m.Groups[1].Value) : "Jawab samajh nahi aaya.";
            return why.Contains("memory") ? "Is model ke liye computer me RAM kam hai. Doosre program band karein, ya chhota model lagayein. (" + why + ")" : why;
        }

        /// <param name="room">Ollama keeps only a part of a long question in mind, unless it is told how much there is.</param>
        static string Body(string model, string question, bool room)
        {
            int need = 4096;
            while (room && need < 32768 && need < question.Length / 2 + 2048) need *= 2;
            return "{\"model\":" + Json.Quoted(model) + ",\"stream\":true," + (room ? "\"options\":{\"num_ctx\":" + need + "}," : "") + "\"messages\":[{\"role\":\"user\",\"content\":" + Json.Quoted(question) + "}]}";
        }
    }
}
