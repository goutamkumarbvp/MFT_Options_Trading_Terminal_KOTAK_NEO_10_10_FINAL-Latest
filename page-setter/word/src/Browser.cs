// The browser that Windows opens links with. The AI opens in a small window of its own beside Word or Excel, where that browser has such windows, else in a tab as any link does.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;

namespace PageSetter
{
    static class Browser
    {
        static string command;

        /// <summary>How Windows starts it, "" when that is not to be found.</summary>
        static string Command
        {
            get
            {
                if (command != null) return command;
                command = "";
                try
                {
                    using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice"))
                    using (RegistryKey c = Registry.ClassesRoot.OpenSubKey((k == null ? "https" : k.GetValue("ProgId") as string) + @"\shell\open\command"))
                        command = c.GetValue("") as string ?? "";
                }
                catch (Exception) { }                                           // only a help: links open without it too
                return command;
            }
        }

        /// <summary>Its program name, as "chrome".</summary>
        public static string Name { get { return Regex.Match(Command, @"([^\\""]+)\.exe", RegexOptions.IgnoreCase).Groups[1].Value.ToLowerInvariant(); } }

        static List<IntPtr> before;                                             // the windows it had when a page was opened
        static long since;

        /// <summary>The window beside Word or Excel, while it is there.</summary>
        public static IntPtr Window;

        /// <summary>Where it stands, or nothing when the page has opened in a tab.</summary>
        public static Rectangle Place;

        /// <summary>Opens a page beside this window. False when the browser cannot do that.</summary>
        public static bool Beside(IntPtr host, string page)
        {
            Match m = Regex.Match(Command, @"^\s*(?:""([^""]+\.exe)""|(\S+\.exe))(.*)$", RegexOptions.IgnoreCase);
            if (!m.Success || !Regex.IsMatch(Name, "^(chrome|msedge|brave|vivaldi|chromium)$") || !Regex.IsMatch(page, "^https?:", RegexOptions.IgnoreCase)) return false;
            string with = m.Groups[3].Value.Replace("--single-argument", ""), app = "--app=" + page.Replace("\"", "%22");
            with = with.Contains("%1") ? with.Replace("\"%1\"", "%1").Replace("%1", "\"" + app + "\"") : with + " \"" + app + "\"";
            List<IntPtr> old = Native.BrowserWindows();
            try { using (Process p = Process.Start(new ProcessStartInfo(m.Groups[1].Value + m.Groups[2].Value, with.Trim()))) { } }
            catch (Exception e) { Disk.Log(e); return false; }
            if (Native.There(Window) && old.Contains(Window)) Native.Shut(Window);        // the one with the question before: that chat is in the AI's own list
            Window = IntPtr.Zero;
            Screen on = Screen.FromHandle(host);
            Rectangle r = on.WorkingArea;
            int wide = Math.Min(r.Width, Math.Max(Sheet.Px(480), Math.Min(Sheet.Px(620), r.Width * 2 / 5)));
            Place = new Rectangle(r.Right - wide, r.Top, wide, r.Height);
            before = old; since = Engine.Time;
            return true;
        }

        /// <summary>Puts the window to its place as soon as it is there. That can take some seconds when the browser was not running.</summary>
        public static void Settle()
        {
            if (before == null) return;
            if (Engine.Time - since > 20000) { before = null; return; }
            foreach (IntPtr h in Native.BrowserWindows())
                if (!before.Contains(h) && Native.Owner(h) == Name) { Window = h; before = null; Native.Move(h, Place); return; }
        }
    }
}
