// The text of an RTF, an OpenDocument file or an old presentation, through the reader that Windows has for its own search. It runs in a
// process of its own, "PageSetter.exe read": such a reader is made by others, and one that hangs or falls must take nothing with it.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace PageSetter
{
    static class Filter
    {
        /// <summary>A piece of the file: a text or a value, with what separates it from the piece before.</summary>
        [StructLayout(LayoutKind.Sequential)]
        struct Chunk { public int Id, Break, State, Language; public Guid Set; public int Kind; public IntPtr Property; public int Source, Start, Size; }

        [ComImport, Guid("89BCB740-6119-101A-BCB7-00DD010655AF"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IFilter
        {
            [PreserveSig] int Init(int how, int count, IntPtr properties, out int more);
            [PreserveSig] int GetChunk(out Chunk chunk);
            [PreserveSig] int GetText(ref int size, IntPtr text);
        }

        [DllImport("query.dll", CharSet = CharSet.Unicode)] static extern int LoadIFilter(string file, IntPtr outer, [MarshalAs(UnmanagedType.Interface)] out IFilter filter);
        [DllImport("kernel32.dll")] static extern int SetErrorMode(int mode);

        public const int Unknown = 2;

        /// <summary>Writes the text of a file into another one. Gives 0, or Unknown when Windows has no reader for this kind.</summary>
        public static int Read(string file, string to)
        {
            SetErrorMode(3);                                                    // it falls without a message to the user
            Process.GetCurrentProcess().PriorityClass = ProcessPriorityClass.BelowNormal;
            StringBuilder text = new StringBuilder();
            int end = 0;
            Thread t = new Thread(delegate() { try { if (!Read(file, text)) end = Unknown; } catch (Exception e) { Disk.Log(Path.GetFileName(file) + ": " + e.Message); } });
            t.SetApartmentState(ApartmentState.MTA);                            // the reader for PDF gives nothing on the usual kind of thread
            t.Start(); t.Join();
            File.WriteAllText(to, text.ToString(), Encoding.UTF8);
            return end;
        }

        static bool Read(string file, StringBuilder text)
        {
            const int most = 4000;
            IFilter f;
            int more, hr = LoadIFilter(file, IntPtr.Zero, out f);
            if (hr < 0) { Disk.Log(Path.GetFileName(file) + ": 0x" + hr.ToString("X8")); return hr == unchecked((int)0x8004170B); }      // that one: it has a password
            f.Init(31, 0, IntPtr.Zero, out more);                               // line breaks, hyphens and blanks in their usual form; also title and author
            IntPtr place = Marshal.AllocCoTaskMem(2 * most + 2);
            while (text.Length < Office.Most)
            {
                Chunk c;
                hr = f.GetChunk(out c);
                if (hr == unchecked((int)0x80041703) || hr == unchecked((int)0x80041704)) continue;       // something in it that has no reader
                if (hr < 0) break;                                              // the end
                if ((c.State & 1) == 0) continue;                               // a value
                if (c.Break > 0 && text.Length > 0) text.Append(c.Break > 2 ? '\n' : ' ');
                for (hr = 0; hr == 0; )
                {
                    int n = most;
                    hr = f.GetText(ref n, place);
                    if (hr >= 0) text.Append(Marshal.PtrToStringUni(place, Math.Min(n, most)).Replace("\0", ""));
                }
            }
            Marshal.FreeCoTaskMem(place);
            return true;
        }
    }
}
