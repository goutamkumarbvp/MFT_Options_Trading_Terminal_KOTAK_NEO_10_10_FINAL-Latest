// The files of Google Drive on this computer. Google's own app, "Google Drive for desktop", shows all of them there, on a drive of its own or in a folder.
// Here they are listed, and their text is kept at hand, so that a question finds its data in a moment. They are only read: nothing in them is ever changed.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace PageSetter
{
    /// <summary>A file, with its text.</summary>
    sealed class Paper
    {
        public readonly string Place, Name;                                     // Place: the whole path
        public readonly long Size, Time, Brought;                               // Brought: when the data of a Google Sheet came, 0 for one without
        public volatile Page[] Pages;                                           // null as long as it has not been read; none when it has no text

        public Paper(string place, long size, long time, long brought) { Place = place; Name = Path.GetFileName(place); Size = size; Time = time; Brought = brought; }
        public Paper(string place) : this(new FileInfo(place)) { }
        public Paper(FileInfo f) : this(f.FullName, f.Length, f.LastWriteTimeUtc.Ticks, Cloud.Is(f.Name) && File.Exists(Cloud.Copy(f.FullName)) ? File.GetLastWriteTimeUtc(Cloud.Copy(f.FullName)).Ticks : 0) { }

        /// <summary>The file with the data: this one itself, or what was brought of a Google Sheet.</summary>
        public string Data { get { return Brought > 0 ? Cloud.Copy(Place) : Place; } }

        /// <summary>Its name for the user, with the time of the data where that is not the newest by itself.</summary>
        public string Told { get { return Brought > 0 ? Name + " (" + new DateTime(Brought, DateTimeKind.Utc).ToLocalTime().ToString("dd-MM HH:mm") + " ka)" : Name; } }

        /// <summary>Whether nothing has changed since then.</summary>
        public bool Like(Paper old) { return old.Size == Size && old.Time == Time && old.Brought == Brought; }

        /// <summary>This file as it is now: the same when nothing has changed, else read again. Null when it is gone.</summary>
        public Paper Now()
        {
            try
            {
                if (!File.Exists(Place)) return null;
                Paper p = new Paper(Place);
                if (p.Like(this) && Pages != null) return this;
                p.Read();
                return p;
            }
            catch (Exception e) { if (!Disk.Wrong(e)) throw; Disk.Log(e); return Pages == null ? null : this; }
        }

        public void Read() { Pages = Office.Can(Data) && Size <= Drive.Large ? Office.Read(Data, false).ToArray() : new Page[0]; }
    }

    static class Drive
    {
        public const string App = "https://www.google.com/drive/download/";
        public const long Large = 30 << 20;                                     // larger files are known by their name only
        const int Files = 100000, Letters = 40000000;                           // as many as are kept
        const long Daily = 500 << 20;                                           // what is read in a day from a drive that brings each file over the internet

        static readonly Regex junk = new Regex(@"^(?:~\$.*|\.(?!shortcut-targets-by-id$).*|\$RECYCLE\.BIN|System Volume Information|desktop\.ini|thumbs\.db|node_modules|.*\.(?:tmp|lnk|crdownload|partial))$", RegexOptions.IgnoreCase);
        static readonly Regex mine = new Regex(@"^(?:My Drive|मेरी ड्राइव|Shared drives|\.shortcut-targets-by-id)$", RegexOptions.IgnoreCase);
        static readonly Regex sheets = new Regex(@"\.(?:xls\w?|xlt\w?|csv|tsv)$", RegexOptions.IgnoreCase), others = new Regex(@"\.(?:pdf|rtf|pptx?|od[ts])$", RegexOptions.IgnoreCase);
        static readonly string cache = Path.Combine(Disk.Home, "drive.dat");
        const string mark = "Page Setter Drive 2";

        static volatile Paper[] all = new Paper[0];
        static volatile string folder = "";                                     // the one the user has chosen
        static volatile int turn;                                               // counts the wishes to begin anew
        static readonly AutoResetEvent wake = new AutoResetEvent(false);
        static readonly ManualResetEvent done = new ManualResetEvent(false);
        static volatile int ended;                                              // when it was last done, in Windows' own milliseconds
        static long brought;                                                    // over the internet today
        static int gone;                                                        // how often in a row it was not there
        static DateTime today;

        /// <summary>All files, the newest first.</summary>
        public static Paper[] All { get { return all; } }

        /// <summary>Where they are; none when there is no Google Drive on this computer.</summary>
        public static volatile string[] Places = new string[0];

        /// <summary>What it is doing, for the window. Left: files that are still to be read; Late: those that wait for tomorrow.</summary>
        public static volatile bool Looked;
        public static volatile int Left, Late;
        public static event ThreadStart Changed;

        public static void Start(string chosen)
        {
            folder = chosen;
            Thread t = new Thread(Stay);
            t.IsBackground = true; t.Priority = ThreadPriority.BelowNormal;
            t.Start();
        }

        /// <summary>Another folder, "" for the one of Google Drive.</summary>
        public static void Choose(string chosen) { folder = chosen; all = new Paper[0]; Places = new string[0]; Looked = false; Look(); }

        /// <summary>Looks for what is new.</summary>
        public static void Look() { done.Reset(); turn++; wake.Set(); }

        /// <summary>Looks for what is new, and waits for it, but not longer than this many milliseconds. False when that is of no use: it was done just now, or is being done.</summary>
        public static bool Fresh(int wait)
        {
            if (Left > 0 || Places.Length == 0 || Environment.TickCount - ended < 5000) return false;
            Look();
            return done.WaitOne(wait, false);
        }

        public static void Raise() { ThreadStart c = Changed; if (c != null) c(); }

        static void Stay()
        {
            try { SetThreadPriority(GetCurrentThread(), 0x10000); } catch (EntryPointNotFoundException) { }      // the disk is for the others first, too
            Load();
            for (; ; )
            {
                Stopwatch watch = Stopwatch.StartNew();
                int now = turn;
                try { Round(now); }
                catch (Exception e) { Disk.Log(e); }
                if (now != turn) continue;
                Left = 0; Looked = true; ended = Environment.TickCount;
                done.Set(); Raise();
                gone = Places.Length > 0 ? 0 : gone + 1;                        // Google's app may start later than we do
                wake.WaitOne(gone > 0 && gone < 20 ? 15000 : (int)Math.Min(3600000, Math.Max(300000, 20 * watch.ElapsedMilliseconds)), false);
            }
        }

        static void Round(int now)
        {
            string[] places = folder == "" ? Find().ToArray() : Directory.Exists(folder) ? new string[] { folder } : new string[0];
            bool far = false;                                                   // a drive that brings the files over the internet
            foreach (string p in places) far |= Virtual(p);
            Dictionary<string, Paper> known = new Dictionary<string, Paper>(StringComparer.OrdinalIgnoreCase);
            foreach (Paper p in all) known[p.Place] = p;
            List<Paper> found = List(places, now), todo = new List<Paper>();
            List<Paper>[] kinds = new List<Paper>[] { new List<Paper>(), new List<Paper>(), new List<Paper>(), new List<Paper>() };
            if (now != turn) return;
            if (found.Count == 0 && known.Count > 0) { Places = new string[0]; return; }        // not there just now: what we know of it stays
            bool other = found.Count != known.Count;
            for (int i = 0; i < found.Count; i++)
            {
                Paper old;
                if (known.TryGetValue(found[i].Place, out old) && found[i].Like(old)) found[i] = old; else other = true;
                if (found[i].Pages == null) kinds[Kind(found[i])].Add(found[i]);
            }
            Places = places; all = found.ToArray();
            foreach (List<Paper> k in kinds) todo.AddRange(k);
            Left = todo.Count; Looked = true;
            Raise();

            if (today != DateTime.Today) { today = DateTime.Today; brought = 0; }
            long letters = 0;
            int late = 0;
            foreach (Paper p in found) if (p.Pages != null) foreach (Page x in p.Pages) letters += x.Size;
            Stopwatch told = Stopwatch.StartNew(), saved = Stopwatch.StartNew();
            foreach (Paper p in todo)
            {
                if (now != turn) break;
                bool can = Office.Can(p.Data) && p.Size <= Large && letters < Letters;
                if (can && far && brought > Daily) late++;
                else
                {
                    if (can && far) brought += p.Size;
                    try { if (can) p.Read(); else p.Pages = new Page[0]; }
                    catch (Exception e) { Disk.Log(p.Name + ": " + e.Message); p.Pages = new Page[0]; }       // until the file changes
                    foreach (Page x in p.Pages) letters += x.Size;
                    other = true;
                }
                Left--;
                if (told.ElapsedMilliseconds > 1000) { Raise(); told = Stopwatch.StartNew(); }
                if (saved.ElapsedMilliseconds > 60000) { Save(found); saved = Stopwatch.StartNew(); }
            }
            Late = late;
            if (other) Save(found);
        }

        /// <summary>What is read first: lists, then documents, then the rest.</summary>
        static int Kind(Paper p) { return !Office.Can(p.Data) ? 3 : sheets.IsMatch(p.Data) ? 0 : others.IsMatch(p.Name) ? 2 : 1; }

        // ---------- where it is ----------
        static List<string> Find()
        {
            List<string> found = new List<string>();
            foreach (DriveInfo d in DriveInfo.GetDrives())
                try { if (d.DriveType != DriveType.CDRom && d.IsReady && (Virtual(d.Name) || Array.Exists(Directory.GetDirectories(d.Name), delegate(string x) { return mine.IsMatch(Path.GetFileName(x)); }))) found.Add(d.Name); }
                catch (Exception e) { if (!Disk.Wrong(e)) throw; }
            string home = Environment.GetEnvironmentVariable("USERPROFILE");
            if (!string.IsNullOrEmpty(home) && Directory.Exists(home))
                foreach (string x in Directory.GetDirectories(home)) if (Regex.IsMatch(Path.GetFileName(x), @"^(?:My Drive|मेरी ड्राइव|Google ?Drive)(?: \(.*\))?$", RegexOptions.IgnoreCase)) found.Add(x);
            try                                                                 // a folder of its own choice may be noted here
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Google\DriveFS"))
                    foreach (Match m in Regex.Matches(k == null ? "" : k.GetValue("PerAccountPreferences") as string ?? "", "\"mount_point_path\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)+)\""))
                    {
                        string p = Regex.Unescape(m.Groups[1].Value);
                        if (p.Length == 1) p += ":\\";
                        if (Directory.Exists(p) && !found.Exists(delegate(string x) { return x.TrimEnd('\\').Equals(p.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase); })) found.Add(p);
                    }
            }
            catch (Exception e) { if (!Disk.Wrong(e) && !(e is ArgumentException)) throw; }
            return found;
        }

        static bool Virtual(string place)
        {
            try { return place.Length > 1 && place[1] == ':' && new DriveInfo(place.Substring(0, 1)).VolumeLabel.IndexOf("Google Drive", StringComparison.OrdinalIgnoreCase) >= 0; }
            catch (Exception e) { if (!Disk.Wrong(e) && !(e is ArgumentException)) throw; return false; }
        }

        /// <summary>All files below these folders, the newest first.</summary>
        static List<Paper> List(string[] places, int now)
        {
            List<Paper> found = new List<Paper>();
            Queue<DirectoryInfo> open = new Queue<DirectoryInfo>();
            Dictionary<string, bool> seen = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
            foreach (string p in places) open.Enqueue(new DirectoryInfo(p));
            while (open.Count > 0 && found.Count < Files && seen.Count < Files && now == turn)
            {
                DirectoryInfo d = open.Dequeue();
                try
                {
                    string real = (d.Attributes & FileAttributes.ReparsePoint) == 0 ? d.FullName : Real(d.FullName);       // a shortcut to a folder, which may be one around it
                    if (seen.ContainsKey(real)) continue;
                    seen[real] = true;
                    foreach (FileSystemInfo x in d.GetFileSystemInfos())
                    {
                        if (junk.IsMatch(x.Name)) continue;
                        DirectoryInfo inside = x as DirectoryInfo;
                        if (inside != null) { open.Enqueue(inside); continue; }
                        try { found.Add(new Paper((FileInfo)x)); } catch (IOException) { }      // gone just now
                    }
                }
                catch (Exception e) { if (!Disk.Wrong(e) && !(e is ArgumentException)) throw; }      // not open to us
            }
            found.Sort(delegate(Paper a, Paper b) { return b.Time.CompareTo(a.Time); });
            return found;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern SafeFileHandle CreateFile(string name, int access, int share, IntPtr security, int how, int flags, IntPtr like);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern int GetFinalPathNameByHandle(SafeFileHandle file, StringBuilder name, int size, int flags);
        [DllImport("kernel32.dll")] static extern IntPtr GetCurrentThread();
        [DllImport("kernel32.dll")] static extern bool SetThreadPriority(IntPtr thread, int priority);

        static string Real(string folder)
        {
            StringBuilder b = new StringBuilder(2000);
            using (SafeFileHandle h = CreateFile(folder, 0, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero))
                return !h.IsInvalid && GetFinalPathNameByHandle(h, b, b.Capacity, 0) > 0 ? b.ToString().Replace(@"\\?\", "") : folder;
        }

        // ---------- what was read stays for the next start ----------
        static void Save(List<Paper> papers)
        {
            Disk.Write(cache, delegate(Stream to)
            {
                using (DeflateStream packed = new DeflateStream(to, CompressionMode.Compress))
                using (BinaryWriter w = new BinaryWriter(new BufferedStream(packed, 1 << 16)))
                {
                    w.Write(mark); w.Write(papers.Count);
                    foreach (Paper p in papers)
                    {
                        Page[] pages = p.Pages;
                        w.Write(p.Place); w.Write(p.Size); w.Write(p.Time); w.Write(p.Brought); w.Write(pages == null ? -1 : pages.Length);
                        if (pages != null) foreach (Page x in pages) { w.Write(x.Name); w.Write(x.Table); w.Write(x.Text); }
                    }
                }
            });
        }

        static void Load()
        {
            try
            {
                if (!File.Exists(cache)) return;
                using (BinaryReader r = new BinaryReader(new BufferedStream(new DeflateStream(new FileStream(cache, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 16), CompressionMode.Decompress), 1 << 16)))
                {
                    string kind = r.ReadString();
                    bool first = kind == "Page Setter Drive 1";                 // from before there were Google Sheets
                    if (!first && kind != mark) return;
                    Paper[] papers = new Paper[r.ReadInt32()];
                    for (int i = 0; i < papers.Length; i++)
                    {
                        Paper p = papers[i] = new Paper(r.ReadString(), r.ReadInt64(), r.ReadInt64(), first ? 0 : r.ReadInt64());
                        int n = r.ReadInt32();
                        if (n < 0) continue;
                        Page[] pages = new Page[n];
                        for (int k = 0; k < n; k++) pages[k] = new Page(r.ReadString(), r.ReadBoolean(), r.ReadString());
                        p.Pages = pages;
                    }
                    all = papers;
                }
            }
            catch (Exception e) { Disk.Log("drive.dat: " + e.Message); }         // damaged: everything is read once more
        }
    }
}
