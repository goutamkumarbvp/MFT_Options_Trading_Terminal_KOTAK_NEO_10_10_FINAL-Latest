// The user's own ChatGPT account, asked directly: "Sign in with ChatGPT", which OpenAI offers to programs that run on the user's own computer (developers.openai.com/siwc).
// The user signs in once, in the browser, and allows their plan to be used there; the password is never seen here. From then on the answer comes into the file without
// a browser and without Copy. What has to be kept for that is encrypted by Windows, for this user alone, and is never written into the log.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace PageSetter
{
    static class Account
    {
        public const string Usage = "https://chatgpt.com/settings/usage", Site = "web";       // Site: in the place of a model, when the user wants to go to the website all the same
        public const int Most = 250000;                                         // letters of one question

        const string house = "https://auth.openai.com", api = "https://api.openai.com/v1", way = "/auth/callback", stranger = "dynamic_agent_client";
        const string right = "chatgpt.tokens.use.direct", rights = "openid profile email offline_access resource.invoke " + right;
        const string gone = "ChatGPT ka sign in khatam ho gaya hai. Dobara 'Sign in with ChatGPT' dabayein.", other = "ChatGPT ki website se (Copy dabakar) kaam chalta rahega.";
        const string plan = "OpenAI ne is account par seedhe jawab ki ijazat nahi di. Iske liye ChatGPT ka Plus ya Pro plan chahiye. " + other;
        const string rules = "You answer from inside Microsoft Word or Excel: the answer goes into the user's file as it is, or is read beside it. So no greeting, no remarks about yourself, no offer at the end. Use Markdown for headings, lists, tables and bold text. Today is ";

        /// <summary>What is kept from one run to the next.</summary>
        sealed class Pass
        {
            public string Client = "", Host = "";                               // the number OpenAI has given to Page Setter here; the one this computer has for OpenAI
            public string Mail = "", Access = "", Refresh = "", Models = "";    // Access: the key, for an hour; Refresh: gets the next one
            public long Until, Asked;                                           // when the key ends; when the models were read
            internal object Stay = new object();                                // not kept: the same one until the user signs out, or in again
            public Pass Copy() { return (Pass)MemberwiseClone(); }
        }

        delegate void Change(Pass now);

        /// <summary>A model of the account. It is kept as "id|name|efforts|sees".</summary>
        sealed class Model
        {
            public readonly string Id, Name, Efforts;
            public readonly bool Sees;
            public Model(string kept) { string[] p = kept.Split('|'); Id = p[0]; Name = p[1]; Efforts = "," + p[2] + ","; Sees = p[3] != ""; }
        }

        static readonly string file = Path.Combine(Disk.Home, "chatgpt.dat");
        static readonly object one = new object(), next = new object();         // for what is known; for the next key: there is only one way to it, and it can be gone once
        static readonly Regex ended = new Regex("^(invalid_grant|invalid_client|invalid_refresh_token|token_expired|refresh_token_expired|refresh_token_invalidated|refresh_token_reused)$");
        static readonly bool old = Old();
        static volatile Pass pass = new Pass();                                 // never changed, only replaced
        static volatile bool busy, stop, again, barred, plain;                  // the user is signing in; wants it no more; has to be asked for their plan once more; has none that allows it; no extras in a question
        static object places;                                                   // the addresses that OpenAI has for signing in

        public static event ThreadStart Changed;
        static void Raise() { ThreadStart changed = Changed; if (changed != null) changed(); }

        /// <summary>Whether the user is signed in.</summary>
        public static bool On { get { return pass.Refresh != ""; } }

        /// <summary>Whether the user is just signing in.</summary>
        public static bool Busy { get { return busy; } }

        /// <summary>Whether OpenAI has said that the user's plan does not allow it.</summary>
        public static bool Barred { get { return barred; } }

        public static string Mail { get { return pass.Mail; } }

        /// <summary>The models of the account: what OpenAI calls each, and what the user gets to see.</summary>
        public static KeyValuePair<string, string>[] Models { get { return Array.ConvertAll<Model, KeyValuePair<string, string>>(All(pass), delegate(Model m) { return new KeyValuePair<string, string>(m.Id, m.Name); }); } }

        static Model[] All(Pass p) { return p.Models == "" ? new Model[0] : Array.ConvertAll<string, Model>(p.Models.Split(';'), delegate(string s) { return new Model(s); }); }

        /// <summary>The one the user has chosen, else the first: OpenAI has them in its own order.</summary>
        /// <param name="sees">It has to look at a picture.</param>
        static Model Chosen(string id, bool sees)
        {
            Model[] all = Array.FindAll<Model>(All(pass), delegate(Model m) { return m.Sees || !sees; });
            return Array.Find(all, delegate(Model m) { return m.Id == id; }) ?? (all.Length > 0 ? all[0] : null);
        }

        // ---------- what is kept ----------
        public static void Load()
        {
            Pass p = new Pass();
            try { if (File.Exists(file)) Design.Take(p, Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(file), null, DataProtectionScope.CurrentUser)).Split('\n')); }
            catch (CryptographicException e) { Disk.Log(e); }                   // from another computer: the user signs in again
            catch (Exception e) { if (!Disk.Wrong(e)) throw; Disk.Log(e); }
            pass = p;
        }

        /// <summary>Changes what is known, and keeps it. False when the user has signed out, or in again, since then.</summary>
        static bool Keep(Pass since, Change change)
        {
            lock (one)
            {
                if (pass.Stay != since.Stay) return false;
                Pass now = pass.Copy();
                change(now);
                pass = now;
                StringBuilder b = new StringBuilder();
                Design.Write(b, "", now);
                try { byte[] shut = ProtectedData.Protect(Encoding.UTF8.GetBytes(b.ToString()), null, DataProtectionScope.CurrentUser); Disk.Write(file, delegate(Stream to) { to.Write(shut, 0, shut.Length); }); }
                catch (CryptographicException e) { Disk.Log(e); }               // then it is known until the program ends
                return true;
            }
        }

        /// <summary>Forgets the account. The two numbers stay: with them OpenAI knows this program again.</summary>
        static bool Leave(Pass since) { return Keep(since, delegate(Pass n) { n.Stay = new object(); n.Mail = n.Access = n.Refresh = n.Models = ""; n.Until = n.Asked = 0; }); }

        /// <summary>Forgets the number too. OpenAI may not know it any more; then its page could not come back.</summary>
        static void Anew(Pass since) { Keep(since, delegate(Pass n) { n.Client = ""; }); }

        /// <summary>Reads what is kept, and sees to it that the first question need not wait.</summary>
        public static void Start() { Load(); Warm(); }

        /// <summary>The user is about to ask: a key that has ended is replaced now.</summary>
        public static void Warm()
        {
            Pass p = pass;
            if (p.Refresh == "" || !Late(p) && !Stale(p)) return;
            Reply.Run(delegate { try { Learn(Key(null), false); } catch (Refused) { } });       // the one who asks gets to know why
        }

        static bool Late(Pass p) { return p.Until < DateTime.UtcNow.AddMinutes(2).Ticks; }
        static bool Stale(Pass p) { return p.Asked < DateTime.UtcNow.AddDays(-1).Ticks; }

        // ---------- signing in ----------
        /// <summary>The way back from the browser: what it has to come with, and what it has come with.</summary>
        sealed class Visit
        {
            public string Host, State, Says = "";                               // Says: what the page in the browser tells the user in the end
            public volatile Dictionary<string, string> With;
            public readonly ManualResetEvent Settled = new ManualResetEvent(false);
        }

        /// <summary>Has the user sign in, in the browser.</summary>
        /// <param name="so">Gets the news for the user, also from another thread.</param>
        public static void SignIn(Action<string> so)
        {
            if (busy || On) return;
            busy = true; stop = barred = false;
            so("1. Browser me apne ChatGPT account se login karein.\n2. ChatGPT ijazat maange to dein: Page Setter aapka plan use kar sake.\n3. Jud jane par yahan khud dikhega.");
            Raise();
            Reply.Run(delegate
            {
                string why = null;
                try { Enter(); }
                catch (Refused e) { why = e.Message; }
                catch (Exception e) { Disk.Log(e); why = e.Message; }
                busy = false;
                so(why == null ? "ChatGPT jud gaya" + (Mail == "" ? "" : ": " + Mail) + ". Ab Word ya Excel me sawal likhein, jawab bina Copy dabaye seedha file me aayega." : "ChatGPT nahi juda. " + why);
                Raise();
            });
        }

        public static void Cancel() { stop = true; }

        static void Enter()
        {
            Pass p = pass;
            if (p.Host == "") { Keep(p, delegate(Pass n) { n.Host = "urn:uuid:" + Guid.NewGuid(); }); p = pass; }
            string to = Place("authorization_endpoint"), nonce = Secret(), proof = Secret();
            Visit v = new Visit();
            TcpListener door = new TcpListener(IPAddress.Loopback, 0);
            door.Start();
            try
            {
                v.Host = "127.0.0.1:" + ((IPEndPoint)door.LocalEndpoint).Port; v.State = Secret();
                string back = "http://" + v.Host + way;
                string with = Form("client_id", p.Client == "" ? stranger : p.Client, "response_type", "code", "redirect_uri", back, "scope", rights, "resource", api, "state", v.State, "nonce", nonce,
                    "code_challenge_method", "S256", "code_challenge", Short(new SHA256Managed().ComputeHash(Encoding.ASCII.GetBytes(proof))), "ext_agent_host_id", p.Host);
                if (p.Client == "") with += "&" + Form("agent_name_hint", "Page Setter");
                if (again) with += "&prompt=consent";
                try { Ai.Open(to + "?" + with); }
                catch (Exception) { throw new Refused("Browser nahi khula. Windows ki settings me ek default browser chunein, phir dobara dabayein."); }
                for (DateTime end = DateTime.UtcNow.AddMinutes(10); v.With == null; Thread.Sleep(50))
                {
                    while (door.Pending()) { TcpClient c = door.AcceptTcpClient(); Reply.Run(delegate { Serve(c, v); }); }       // a browser may open a line and say nothing on it
                    if (!stop && DateTime.UtcNow < end) continue;
                    Anew(p);
                    throw new Refused(stop ? "Aapne rok diya. " + other : "10 minute tak browser se jawab nahi aaya. Dobara koshish karein.");
                }
                try { Settle(p, v.With, nonce, proof, back); v.Says = "ChatGPT Page Setter se jud gaya. Ab yeh tab band karke Word ya Excel me wapas jaayein."; }
                catch (Refused e) { v.Says = "ChatGPT nahi juda. " + e.Message; throw; }
                finally { v.Settled.Set(); }
            }
            finally { door.Stop(); }
        }

        /// <summary>Exchanges what the browser has brought for a key.</summary>
        static void Settle(Pass p, Dictionary<string, string> with, string nonce, string proof, string back)
        {
            string error, code, client;
            if (with.TryGetValue("error", out error)) throw new Refused(error == "access_denied" ? "Browser me ijazat nahi di gayi." : "OpenAI ne mana kiya: " + Regex.Replace(error, @"[^\w. -]", ""));
            with.TryGetValue("code", out code);
            if (!with.TryGetValue("client_id", out client)) client = p.Client;
            if (string.IsNullOrEmpty(code) || !Regex.IsMatch(client, "^[A-Za-z0-9_-]{1,200}$") || client == stranger || p.Client != "" && client != p.Client) { Anew(p); throw new Refused("OpenAI ne sign in poora nahi kiya. Dobara koshish karein."); }
            Keep(p, delegate(Pass n) { n.Client = client; });                   // it is good for the next time too, whatever happens now
            object a, who;
            try { a = Call(Place("token_endpoint"), null, Form("grant_type", "authorization_code", "client_id", client, "code", code, "code_verifier", proof, "redirect_uri", back, "resource", api), 30000); }
            catch (Refused e)
            {
                if (e.Code == "invalid_client") Anew(p);
                if (e.Code == "invalid_grant") { barred = true; throw new Refused(plan); }
                throw;
            }
            who = Claims(Json.Text(a, "id_token"));
            if (Json.Text(who, "nonce") != nonce || Json.Text(who, "iss").TrimEnd('/') != house || Json.Text(who, "aud") != client && !Json.All(who, "aud").Contains(client)) throw new Refused("OpenAI ka jawab is sign in ka nahi tha. Dobara koshish karein.");
            again = Array.IndexOf(Json.Text(a, "scope").Split(' '), right) < 0;
            if (again) throw new Refused("Plan use karne ki ijazat nahi mili. Dobara 'Sign in with ChatGPT' dabayein aur us page par ijazat dein.");
            Keep(p, delegate(Pass n) { Fill(n, a); n.Stay = new object(); n.Mail = Json.Text(who, "email"); n.Models = ""; n.Asked = 0; });
            p = pass;
            try { Learn(p.Access, true); }
            catch (Refused e) { if (e.Status == 403) { barred = e.Message == plan; Leave(p); Revoke(p, 10000); throw; } }       // else they are read before the first question
        }

        /// <summary>Answers a browser at the door. Whoever comes without what only our own page knows is sent away.</summary>
        static void Serve(TcpClient c, Visit v)
        {
            try
            {
                using (c)
                {
                    c.ReceiveTimeout = c.SendTimeout = 15000;
                    NetworkStream s = c.GetStream();
                    string head = "";
                    byte[] b = new byte[8192];
                    for (int n; head.IndexOf("\r\n\r\n") < 0 && head.Length < 40000 && (n = s.Read(b, 0, b.Length)) > 0; ) head += Encoding.ASCII.GetString(b, 0, n);
                    Match m = Regex.Match(head, @"^GET ([^\s?]*)\??(\S*) HTTP/1\.[01]\r\n");
                    Dictionary<string, string> with = m.Groups[1].Value == way && Regex.IsMatch(head, "\r\nHost: *" + Regex.Escape(v.Host) + " *\r\n", RegexOptions.IgnoreCase) ? Parts(m.Groups[2].Value) : null;
                    string state = null, says = "Yahan kuch nahi hai.";
                    bool ours = false;
                    if (with != null && with.TryGetValue("state", out state)) lock (v) if (v.With == null && Same(state, v.State)) { v.With = with; ours = true; }
                    if (ours) { v.Settled.WaitOne(120000, false); says = v.Says; }
                    else if (state != null) says = "Yeh page purana hai. Page Setter me 'Sign in with ChatGPT' dobara dabayein.";
                    byte[] page = Encoding.UTF8.GetBytes("<!doctype html><html><meta charset=utf-8><meta name=viewport content=\"width=device-width\"><title>Page Setter</title><style>body{font:18px/1.6 'Segoe UI',sans-serif;max-width:34em;margin:16vh auto;padding:0 24px;color:#1f2430}h1{font-size:26px;color:#1f5fbf}</style><h1>Page Setter</h1><p>" +
                        SecurityElement.Escape(says) + "</p><script>history.replaceState(null,'','/')</script></html>");
                    head = "HTTP/1.1 " + (ours ? "200 OK" : "404 Not Found") + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + page.Length + "\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n";
                    s.Write(Encoding.ASCII.GetBytes(head), 0, head.Length); s.Write(page, 0, page.Length);
                }
            }
            catch (IOException) { }                                             // the browser has gone away
            catch (SocketException) { }
        }

        /// <summary>The names and values in an address. Null when a name stands there twice.</summary>
        static Dictionary<string, string> Parts(string s)
        {
            Dictionary<string, string> all = new Dictionary<string, string>();
            foreach (string part in s.Split('&'))
            {
                int i = part.IndexOf('=');
                string name = i < 0 ? part : part.Substring(0, i);
                if (all.ContainsKey(name)) return null;
                all[name] = i < 0 ? "" : Uri.UnescapeDataString(part.Substring(i + 1).Replace('+', ' '));
            }
            return all;
        }

        /// <summary>Compares in a time that does not tell how much of it was right.</summary>
        static bool Same(string a, string b)
        {
            int not = a.Length ^ b.Length;
            for (int i = 0; i < a.Length; i++) not |= a[i] ^ b[i % b.Length];
            return not == 0;
        }

        static string Secret() { byte[] b = new byte[32]; new RNGCryptoServiceProvider().GetBytes(b); return Short(b); }
        static string Short(byte[] b) { return Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_'); }

        /// <summary>What an ID token says. It came from OpenAI itself, over a line that is secured: so its signature need not be looked at.</summary>
        static object Claims(string token)
        {
            string[] p = token.Split('.');
            if (p.Length != 3) return null;
            string s = p[1].Replace('-', '+').Replace('_', '/');
            try { return Json.Read(Encoding.UTF8.GetString(Convert.FromBase64String(s.PadRight((s.Length + 3) / 4 * 4, '=')))); }
            catch (FormatException) { return null; }
        }

        // ---------- the key ----------
        /// <summary>The key for the next request. It is good for an hour; then OpenAI gives another one.</summary>
        /// <param name="refused">One that is not good any more, or null.</param>
        static string Key(string refused)
        {
            lock (next)
            {
                Pass p = pass;
                if (p.Refresh == "") throw new Refused(gone);
                if (p.Access != refused && !Late(p)) return p.Access;
                object a;
                try { a = Call(Place("token_endpoint"), null, Form("grant_type", "refresh_token", "client_id", p.Client, "refresh_token", p.Refresh, "resource", api), 30000); }
                catch (Refused e)
                {
                    if (!ended.IsMatch(e.Code)) throw;
                    if (Leave(p) && e.Code == "invalid_client") Anew(pass);
                    Raise();
                    throw new Refused(gone);
                }
                Pass n = p.Copy();
                Fill(n, a);
                if (Keep(p, delegate(Pass now) { now.Access = n.Access; now.Refresh = n.Refresh; now.Until = n.Until; })) return n.Access;
                Revoke(n, 10000);                                               // the user has signed out just now
                throw new Refused(gone);
            }
        }

        static void Fill(Pass p, object a)
        {
            object lasts = Json.Get(a, "expires_in");
            string more = Json.Text(a, "refresh_token");
            p.Access = Json.Text(a, "access_token"); if (more != "") p.Refresh = more;
            if (p.Access == "" || p.Refresh == "" || !(lasts is double)) throw new Refused("OpenAI ka jawab adhoora tha. Dobara koshish karein.");
            p.Until = DateTime.UtcNow.AddSeconds(Math.Min((double)lasts, 1e6)).Ticks;
        }

        /// <summary>Signs out: here at once, and at OpenAI.</summary>
        public static void SignOut(Action<string> so)
        {
            Pass p = pass;
            Reply.Stop();
            if (p.Refresh == "" || !Leave(p)) return;
            so("ChatGPT se sign out ho gaya."); Raise();
            Reply.Run(delegate { if (!Revoke(p, 15000)) so("Is computer par sign out ho gaya, par OpenAI ko khabar nahi pahunchi. ChatGPT ki Settings me 'Connections' se bhi Page Setter hata dein."); });
        }

        /// <summary>Page Setter is being taken off this computer. OpenAI gets to know it, when that does not take long.</summary>
        public static void End() { Load(); if (On) Reply.Run(delegate { Revoke(pass, 5000); }).Join(6000); }

        static bool Revoke(Pass p, int wait)
        {
            for (int i = 0; i < 2; i++)
                try { Call(Place("revocation_endpoint"), null, Form("token", p.Refresh, "token_type_hint", "refresh_token", "client_id", p.Client), wait); return true; }
                catch (Refused e) { if (e.Status > 0 && e.Status < 500) return false; }
            return false;
        }

        // ---------- asking ----------
        /// <summary>Reads which models the account has.</summary>
        static void Learn(string key, bool now)
        {
            Pass p = pass;
            if (!now && !Stale(p)) return;
            List<string> all = new List<string>();
            foreach (object m in Json.All(Call(api + "/models", key, null, 30000), "models"))
            {
                string id = Json.Text(m, "slug"), name = Json.Text(m, "display_name"), shown = Json.Text(m, "visibility");
                if (id == "" || shown != "" && shown != "list") continue;
                List<object> takes = Json.All(m, "input_modalities");
                string[] efforts = Json.All(m, "supported_reasoning_levels").ConvertAll<string>(delegate(object x) { return Json.Text(x, "effort"); }).ToArray();
                all.Add(string.Join("|", Array.ConvertAll<string, string>(new string[] { id, name == "" ? id : name, string.Join(",", efforts), takes.Count == 0 || takes.Contains("image") ? "1" : "" }, delegate(string s) { return Regex.Replace(s, @"[|;\r\n]", " "); })));
            }
            if (all.Count > 0 && Keep(p, delegate(Pass n) { n.Models = string.Join(";", all.ToArray()); n.Asked = DateTime.UtcNow.Ticks; }) && pass.Models != p.Models) Raise();
        }

        /// <param name="photos">Pictures that go along, as "data:" addresses.</param>
        /// <param name="free">An open question, not one about text that is there: it may look on the web, and need not think long.</param>
        public static void Ask(string model, string question, List<string> photos, bool free, Reply.Progress so, Action<string> failed)
        {
            Reply.Begin(delegate(Reply to)
            {
                string key = null, refused = null, asked = null;                // refused: the key that was not taken; asked: the model, when it was not there
                bool bare = plain, waited = false;
                for (; ; )
                    try
                    {
                        key = Key(refused);
                        if (pass.Models == "" || asked != null) Learn(key, true);
                        Model m = Chosen(model, photos.Count > 0);
                        if (m == null || m.Id == asked) throw new Refused("Is account me aisa koi model nahi mila" + (photos.Count > 0 ? " jo photo dekh sake." : "."));
                        asked = m.Id;
                        string answer = Hear(to, key, Body(m, question, photos, free, bare));
                        plain |= bare;
                        Warm();
                        return answer;
                    }
                    catch (Refused e)
                    {
                        if (!to.Wanted) throw;
                        if (e.Code == "model_not_found" && asked != null) continue;
                        asked = null;
                        if (e.Status == 401 && refused == null) refused = key;
                        else if (e.Status == 401) { Leave(pass); Raise(); throw; }
                        else if ((e.Status == 400 || e.Code.Contains("unsupported")) && !e.Code.Contains("context") && free && !bare) bare = true;       // something of that it does not take: the question alone
                        else if ((e.Status == 0 || e.Status >= 500) && !waited) { waited = true; Thread.Sleep(1000); }
                        else throw;
                    }
            }, so, failed);
        }

        /// <param name="bare">Without what not every account or model takes.</param>
        static string Body(Model m, string question, List<string> photos, bool free, bool bare)
        {
            StringBuilder b = new StringBuilder("{\"model\":").Append(Json.Quoted(m.Id));
            if (free) b.Append(",\"instructions\":").Append(Json.Quoted(rules + DateTime.Now.ToString("d MMMM yyyy", CultureInfo.InvariantCulture) + "."));
            b.Append(",\"input\":[{\"role\":\"user\",\"content\":[{\"type\":\"input_text\",\"text\":").Append(Json.Quoted(question)).Append('}');
            foreach (string p in photos) b.Append(",{\"type\":\"input_image\",\"detail\":\"high\",\"image_url\":\"").Append(p).Append("\"}");
            b.Append("]}],\"store\":false,\"stream\":true");
            if (free && !bare) b.Append(",\"tools\":[{\"type\":\"web_search\"}]").Append(m.Efforts.Contains(",low,") ? ",\"reasoning\":{\"effort\":\"low\"}" : "");
            return b.Append('}').ToString();
        }

        /// <summary>Asks once, and listens until the answer is complete.</summary>
        static string Hear(Reply to, string key, string body)
        {
            HttpWebRequest r = Request(api + "/responses", key);
            r.Accept = "text/event-stream"; r.Timeout = 120000; r.ReadWriteTimeout = 300000;
            to.Now = r;
            StringBuilder all = new StringBuilder();
            bool aside = false, began = false;                                  // what it says to itself; there was something of the answer
            try
            {
                StreamReader s = Reply.Post(r, "application/json", body);       // not to be closed: .NET would first wait for all that is still to come
                for (string line; (line = s.ReadLine()) != null; )
                {
                    object e = line.StartsWith("data:") ? Json.Read(line.Substring(5)) : null;
                    switch (Json.Text(e, "type"))
                    {
                        case "response.output_item.added":
                            string kind = Json.Text(e, "item", "type");
                            aside = Json.Text(e, "item", "phase") == "commentary";
                            if (kind == "message" || kind == "reasoning") break;
                            all.Length = 0; to.So("");                          // it goes and looks on the web: what it has said before was only "let me see"
                            break;
                        case "response.output_text.delta": case "response.refusal.delta":
                            if (aside) break;
                            began = true; all.Append(Json.Text(e, "delta"));
                            if (to.Due) to.So(all.ToString());
                            break;
                        case "response.completed": return all.ToString();
                        case "response.incomplete": throw new Refused("Jawab beech me ruk gaya. Dobara poochhein, ya sawal chhota karein.");
                        case "response.failed": throw Why(Json.Get(e, "response"), 200);
                        case "error": throw Why(e, 200);
                    }
                }
                throw new IOException("The answer ended too early.");
            }
            catch (Exception e)
            {
                if (e is Refused || !to.Wanted) throw;
                Refused why = Why(e);
                throw why.Status == 0 && began ? new Refused(why.Message) : why;       // not once more, when it was nearly there
            }
            finally { r.Abort(); }
        }

        // ---------- the web ----------
        /// <summary>An address that OpenAI has for signing in.</summary>
        static string Place(string name)
        {
            object all = places;
            if (all == null)
            {
                all = Call(house + "/.well-known/openid-configuration", null, null, 30000);
                if (Json.Text(all, "issuer") == house) places = all;
            }
            string s = Json.Text(all, name);
            if (places == null || !s.StartsWith(house + "/", StringComparison.Ordinal)) throw new Refused("OpenAI ka jawab samajh nahi aaya. Thodi der baad dobara koshish karein.");
            return s;
        }

        static string Form(params string[] pairs)
        {
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < pairs.Length; i += 2) b.Append(i == 0 ? "" : "&").Append(pairs[i]).Append('=').Append(Uri.EscapeDataString(pairs[i + 1]));
            return b.ToString();
        }

        /// <summary>Has .NET speak as OpenAI wants it, which the oldest ones do not do by themselves. True when this one cannot.</summary>
        static bool Old()
        {
            try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; return false; }        // TLS 1.2
            catch (NotSupportedException) { return true; }
        }

        static HttpWebRequest Request(string address, string key)
        {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create(address);
            r.UserAgent = "PageSetter/" + Program.Version; r.AllowAutoRedirect = false; r.ServicePoint.Expect100Continue = false;
            if (r.Proxy != null) r.Proxy.Credentials = CredentialCache.DefaultCredentials;       // that of an office may want to know who asks
            if (key != null) r.Headers["Authorization"] = "Bearer " + key;
            return r;
        }

        /// <summary>Asks for something short.</summary>
        /// <param name="key">Null when none is needed.</param>
        /// <param name="form">What is sent, or null.</param>
        static object Call(string address, string key, string form, int wait)
        {
            try
            {
                HttpWebRequest r = Request(address, key);
                r.Timeout = r.ReadWriteTimeout = wait;
                using (StreamReader s = form == null ? Reply.Get(r) : Reply.Post(r, "application/x-www-form-urlencoded", form)) return Json.Read(s.ReadToEnd());
            }
            catch (Exception e) { throw Why(e); }
        }

        static Refused Why(Exception e)
        {
            WebException w = e as WebException;
            HttpWebResponse a = w == null ? null : w.Response as HttpWebResponse;
            if (a == null || a.StatusCode == HttpStatusCode.ProxyAuthenticationRequired)
            {
                Disk.Log(e);
                return new Refused(old ? "Is Windows ka .NET purana hai. .NET Framework 4.8 install karein, phir dobara koshish karein." : "Internet ya OpenAI tak raasta band hai. Internet dekh lein, phir dobara koshish karein.", "", 0);
            }
            object said = null;
            try { using (StreamReader s = new StreamReader(a.GetResponseStream(), Encoding.UTF8)) said = Json.Read(s.ReadToEnd()); }
            catch (IOException) { }
            return Why(said, (int)a.StatusCode);
        }

        /// <param name="said">What OpenAI has said about it: it has more than one way to do so.</param>
        static Refused Why(object said, int status)
        {
            object error = Json.Get(said, "error") ?? Json.Get(said, "detail") ?? said;
            string code = error as string ?? Json.Text(error, "code"), text = Json.Text(error, "message");
            if (code == "" && Json.Text(error, "type") != "error") code = Json.Text(error, "type");
            Disk.Log("ChatGPT: " + status + " " + code);
            return new Refused(status == 401 ? gone :
                code.Contains("usage_limit") || code.Contains("rate_limit") || status == 429 ? "Aapke ChatGPT plan ki limit abhi poori ho gayi hai. Thodi der baad poochhein. Tab tak 'Aur AI' me ChatGPT ki website chunein." :
                code.Contains("not_eligible") ? plan :
                code.Contains("scope_not") ? "Plan use karne ki ijazat nahi hai. Page Setter me sign out karke dobara sign in karein aur ijazat dein." :
                code.Contains("context_length") ? "Itna lamba text ek baar me nahi padha ja sakta. Thoda hissa chunein." :
                status >= 500 || code.Contains("unavailable") || code.Contains("server") ? "OpenAI abhi jawab nahi de pa raha. Thodi der baad dobara poochhein." :
                "OpenAI ne mana kiya: " + (text != "" ? text : code != "" ? code : status.ToString()), code, status);
        }
    }
}
