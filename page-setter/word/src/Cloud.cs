// Google Sheets. On this computer Google Drive has only a small file with the link of each, "Staff.gsheet". The data is brought by the user's own browser, which is
// logged in: Google's page for a sheet as an Excel file is opened there, and what comes into "Downloads" is kept here and read like any other file.
// Page Setter itself has no key and no password, and does not go to the internet.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace PageSetter
{
    static class Cloud
    {
        public const int Most = 25;                                             // sheets at one press of the button: each one opens a page for a moment
        const int Patience = 180000, Later = 60000;                             // for the first one the user may have to log in
        public static readonly string Home = Path.Combine(Disk.Home, "sheets"); // where the data is kept

        public static volatile bool Busy;
        /// <summary>How it went, or what it waits for; "" when there is nothing to say.</summary>
        public static volatile string News = "";
        static volatile bool stop;

        /// <summary>Whether this is the link to a sheet.</summary>
        public static bool Is(string place) { return place.EndsWith(".gsheet", StringComparison.OrdinalIgnoreCase); }

        /// <summary>Where the data of a sheet is kept: under its own name, which is what an AI gets to see.</summary>
        public static string Copy(string place)
        {
            ulong n = 14695981039346656037;
            foreach (char c in place.ToLowerInvariant()) n = unchecked((n ^ c) * 1099511628211);
            return Path.Combine(Path.Combine(Home, n.ToString("x16")), Path.GetFileNameWithoutExtension(place) + ".xlsx");
        }

        static Paper[] Sheets { get { return Array.FindAll<Paper>(Drive.All, delegate(Paper p) { return Is(p.Place); }); } }

        /// <summary>Those without data, or changed since it was brought.</summary>
        static Paper[] Old { get { return Array.FindAll<Paper>(Sheets, delegate(Paper p) { return p.Brought < p.Time; }); } }

        /// <summary>What the button for all sheets says; "" when there are none.</summary>
        public static string Button { get { int n = Old.Length; return Busy ? "Roko" : n > 0 ? "Google Sheets ka data lao (" + n + ")" : Sheets.Length > 0 ? "Google Sheets dobara lao" : ""; } }

        /// <summary>For an answer that has not found something: it may be in a sheet that was not brought yet.</summary>
        public static string Hint { get { int n = Array.FindAll<Paper>(Sheets, delegate(Paper p) { return p.Brought == 0; }).Length; return n == 0 ? "" : " " + n + " Google Sheet ka data abhi laya nahi gaya: 'Google Sheets ka data lao' dabayein."; } }

        /// <summary>The button was pressed: brings what is new, else all of them once more. While it is at work, it stops.</summary>
        public static void Press() { if (Busy) stop = true; else { Paper[] old = Old; Bring(old.Length > 0 ? old : Sheets); } }

        public static void Bring(Paper[] papers)
        {
            papers = Array.FindAll<Paper>(papers, delegate(Paper p) { return Is(p.Place); });
            if (Busy || papers.Length == 0) return;
            Busy = true; stop = false;
            IntPtr back = Native.FrontWindow;
            Thread t = new Thread(delegate()
            {
                try { All(papers); }
                catch (Exception e) { Disk.Log(e); News = "Google Sheets ka data nahi aaya: " + e.Message; }
                Busy = false; Drive.Look(); Drive.Raise();
                if (Native.Owner(Native.FrontWindow) == Browser.Name) Native.Front(back);        // else the user is somewhere else by now
            });
            t.IsBackground = true; t.SetApartmentState(ApartmentState.STA);     // as Windows wants it for opening a link
            t.Start();
        }

        static void All(Paper[] papers)
        {
            int good = 0, n = Math.Min(Most, papers.Length), missed = 0;
            List<string> bad = new List<string>();
            string why = "";
            for (int i = 0; i < n && !stop; i++)
            {
                News = "Google Sheet la raha hoon, " + (i + 1) + " / " + n + ": " + papers[i].Name; Drive.Raise();
                string wrong = One(papers[i], good == 0 ? Patience : Later);
                if (wrong == null) { good++; missed = 0; Drive.Look(); continue; }
                if (stop) break;
                bad.Add(Path.GetFileNameWithoutExtension(papers[i].Name)); why = wrong;
                if (wrong == Nothing && (good == 0 || ++missed == 2)) break;      // not logged in, or no internet: the next ones would not come either
            }
            News = (good > 0 ? good + " Google Sheet ka data aa gaya." + (stop ? " Rok diya." : "") : stop ? "Rok diya." : "") + (bad.Count > 0 ? (good > 0 ? " " : "") + "Yeh nahi aayi: " + string.Join(", ", bad.GetRange(0, Math.Min(3, bad.Count)).ToArray()) + (bad.Count > 3 ? "..." : "") + ". " + why : "") +
                (papers.Length > n && !stop && bad.Count == 0 ? " Baaki ke liye phir dabayein." : "");
        }

        const string Nothing = "Browser me jo page khula hai usme usi Google account se login karein, phir dobara dabayein. Browser jagah poochhe to 'Downloads' me save karein.";

        /// <summary>Brings one sheet. Null when it is here, else why not.</summary>
        static string One(Paper p, int patience)
        {
            string link = Link(p.Place);
            if (link == null) return "Is sheet ka link nahi mila. Drive me File > Download > Microsoft Excel karke file ko 'File jodo' se jodein.";
            string down = Downloads();
            string[] places = Places(down);
            Dictionary<string, bool> before = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);       // the files that are there already, and how they are
            foreach (string f in Came(places)) { before[f] = true; before[Key(f)] = true; }
            using (Process x = Process.Start(link)) { }
            Stopwatch watch = Stopwatch.StartNew();
            for (bool told = false; watch.ElapsedMilliseconds < patience && !stop; Thread.Sleep(250))
            {
                if (!told && watch.ElapsedMilliseconds > 15000) { told = true; News = "'" + p.Name + "' ka intezaar hai. Browser me login ka page khula ho to usi Google account se login karein."; Drive.Raise(); }
                foreach (string f in Came(places))
                {
                    bool old = before.ContainsKey(f);
                    if (before.ContainsKey(Key(f)) || !Same(f, p.Place)) continue;
                    if (old && !string.Equals(Path.GetDirectoryName(f), down, StringComparison.OrdinalIgnoreCase)) continue;        // the user has just saved a file of that name
                    try
                    {
                        using (FileStream s = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.None)) if (s.Length < 100 || s.ReadByte() != 'P' || s.ReadByte() != 'K') continue;      // still on its way
                        if (new FileInfo(f).Length > Drive.Large) return "30 MB se badi sheet nahi padhi jati.";
                        if (!Keep(f, Copy(p.Place))) return "Data save nahi hua. Disk me jagah dekhein.";
                    }
                    catch (Exception e) { if (!Disk.Wrong(e)) throw; continue; }      // the browser or a virus scanner still has it
                    if (!old) Away(f);                                          // it came for us alone
                    return null;
                }
            }
            return Nothing;
        }

        static bool Keep(string from, string to)
        {
            byte[] all = File.ReadAllBytes(from);
            return Disk.Write(to, delegate(Stream s) { s.Write(all, 0, all.Length); });
        }

        /// <summary>Google's address for a sheet as an Excel file, with the account it belongs to. Null when the file does not tell it.</summary>
        static string Link(string place)
        {
            string text;
            try { text = File.ReadAllText(place); }
            catch (Exception e) { if (!Disk.Wrong(e)) throw; Disk.Log(e); return null; }
            string id = Field(text, "doc_id");
            if (id == "") id = Regex.Match(Field(text, "url"), @"(?:/d/|[?&]id=)([\w-]+)").Groups[1].Value;
            if (!Regex.IsMatch(id, @"^[\w-]{10,200}$")) return null;            // it goes to Windows as a link: nothing else may be in it
            string key = Field(text, "resource_key"), who = Field(text, "email");
            return "https://docs.google.com/spreadsheets/d/" + id + "/export?format=xlsx" + (key == "" ? "" : "&resourcekey=" + Uri.EscapeDataString(key)) + (who == "" ? "" : "&authuser=" + Uri.EscapeDataString(who));
        }

        static string Field(string text, string name) { return Regex.Match(text, "\"" + name + "\"\\s*:\\s*\"([^\"\\\\]*)\"").Groups[1].Value; }

        // ---------- what the browser has saved ----------
        [DllImport("shell32.dll")] static extern int SHGetKnownFolderPath(ref Guid id, int flags, IntPtr user, out IntPtr path);

        static string Downloads()
        {
            Guid downloads = new Guid("374DE290-123F-4565-9164-39C4925E467B");
            IntPtr p;
            if (SHGetKnownFolderPath(ref downloads, 0, IntPtr.Zero, out p) != 0) return Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE") ?? "", "Downloads");
            string place = Marshal.PtrToStringUni(p);
            Marshal.FreeCoTaskMem(p);
            return place;
        }

        static string[] Places(string down)
        {
            string[] all = { down, Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Environment.GetFolderPath(Environment.SpecialFolder.Personal) };       // the last two: where a user may save it, when the browser asks
            return Array.FindAll<string>(all, delegate(string x) { return x != "" && Directory.Exists(x); });
        }

        static List<string> Came(string[] places)
        {
            List<string> all = new List<string>();
            foreach (string d in places)
                try { all.AddRange(Directory.GetFiles(d, "*.xlsx")); }
                catch (Exception e) { if (!Disk.Wrong(e)) throw; }
            return all;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct Task { public IntPtr Window; public int What; public string From, To; public short How; public int Stopped; public IntPtr Names; public string Title; }       // the last three are not used: with 32 bits they stand elsewhere
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHFileOperation(ref Task t);

        /// <summary>Into the Recycle Bin: should it be the user's own file after all, it is not lost.</summary>
        static void Away(string file)
        {
            Task t = new Task();
            t.What = 3; t.From = file + "\0"; t.How = 0x454;                    // delete, so that it can be undone, without a question or a window
            int wrong = SHFileOperation(ref t);
            if (wrong != 0) Disk.Log("Recycle Bin: " + wrong);
        }

        /// <summary>A file as it is now: one that is written over counts as new.</summary>
        static string Key(string file)
        {
            try { FileInfo f = new FileInfo(file); return file + "|" + f.Length + "|" + f.LastWriteTimeUtc.Ticks; }
            catch (Exception e) { if (!Disk.Wrong(e)) throw; return file; }
        }

        /// <summary>Whether a saved file has the name of this sheet. Google and the browser put other signs for some, and " (1)" when there is one already.</summary>
        static bool Same(string file, string sheet)
        {
            string a = Bare(Path.GetFileNameWithoutExtension(file)), b = Bare(Path.GetFileNameWithoutExtension(sheet));
            return a == b || Bare(Regex.Replace(Path.GetFileNameWithoutExtension(file), @" ?\(\d+\)$", "")) == Bare(Regex.Replace(Path.GetFileNameWithoutExtension(sheet), @" ?\(\d+\)$", ""));
        }

        static string Bare(string name)
        {
            StringBuilder b = new StringBuilder();
            foreach (char c in name.Normalize()) if (char.IsLetterOrDigit(c)) b.Append(char.ToLowerInvariant(c));
            return b.ToString();
        }
    }
}
