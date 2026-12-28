// The program's own files, in %LOCALAPPDATA%\PageSetter. One that is locked, damaged or not to be written never stops the program,
// and none is left half written: a computer can be switched off at any moment.
using System;
using System.IO;
using System.Security;
using System.Text;
using System.Threading;

namespace PageSetter
{
    static class Disk
    {
        public static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PageSetter");

        static readonly object one = new object(), large = new object();        // the window, the thread at Word and the checker can have something to write at the same time; nobody has to wait for the large file
        static bool noted;                                                      // the log has something from this run
        public static volatile string With = "";                                // the version of Word that is joined, for the log

        delegate void Work();
        public delegate void Filler(Stream to);

        /// <summary>Whether this can go wrong with any file: it is locked, not allowed, gone, or the disk is full.</summary>
        public static bool Wrong(Exception e) { return e is IOException || e is UnauthorizedAccessException || e is SecurityException; }

        /// <summary>Tries for a third of a second: a virus scanner or a backup can hold on to a file for a moment. False when it is not possible.</summary>
        static bool Try(Work work) { return Try(work, one); }

        static bool Try(Work work, object hold)
        {
            for (int i = 0; ; i++)
                try { lock (hold) work(); return true; }
                catch (Exception e)
                {
                    if (!Wrong(e)) throw;
                    if (i == 6) { Log(e); return false; }
                    Thread.Sleep(50);
                }
        }

        /// <summary>The lines of a file, none when there is no such file.</summary>
        public static string[] Read(string file)
        {
            string[] lines = new string[0];
            if (File.Exists(file)) Try(delegate { lines = File.ReadAllLines(file); });
            return lines;
        }

        public static bool Write(string file, string text)
        {
            return Write(file, one, delegate(Stream to) { using (StreamWriter w = new StreamWriter(to, new UTF8Encoding(!file.EndsWith(".xml")))) w.Write(text); });         // the mark in front is for Notepad
        }

        /// <summary>For a file that takes long.</summary>
        public static bool Write(string file, Filler fill) { return Write(file, large, fill); }

        /// <summary>The new file is written beside the old one, down to the disk, and then takes its place.</summary>
        static bool Write(string file, object hold, Filler fill)
        {
            string half = file + ".new";
            return Try(delegate
            {
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                using (FileStream f = new FileStream(half, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20, FileOptions.WriteThrough)) fill(f);         // large pieces: the disk is waited for after each
                if (File.Exists(file)) File.Replace(half, file, null); else File.Move(half, file);
            }, hold);
        }

        public static bool Delete(string file) { return Try(delegate { if (File.Exists(file)) File.Delete(file); }); }

        /// <summary>A new name in the folder for temporary files.</summary>
        public static string Temp(string end) { return Path.Combine(Path.GetTempPath(), "PageSetter-" + Guid.NewGuid().ToString("N") + end); }

        /// <summary>Notes an error for whoever has to find its cause, before the first one of a run also what the program runs on.</summary>
        public static void Log(object error)
        {
            lock (one)
                try
                {
                    string file = Path.Combine(Home, "log.txt"), old = Path.Combine(Home, "log-old.txt"), time = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ");
                    Directory.CreateDirectory(Home);
                    if (File.Exists(file) && new FileInfo(file).Length > 200000) { File.Delete(old); File.Move(file, old); }
                    File.AppendAllText(file, (noted ? "" : time + Program.Name + ", " + Environment.OSVersion + ", .NET " + Environment.Version + With + "\r\n") + time + error + "\r\n", Encoding.UTF8);
                    noted = true;
                }
                catch (Exception) { }                                           // a note is not worth more than the program
        }
    }
}
