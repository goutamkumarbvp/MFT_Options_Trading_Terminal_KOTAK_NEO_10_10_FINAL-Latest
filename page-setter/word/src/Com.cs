// A thin late-bound layer over Word's object model. Names are looked up while the program runs, so one program works
// with Word 2007 and every later version, in 32 and 64 bit, without Microsoft's interop files.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using DISPPARAMS = System.Runtime.InteropServices.ComTypes.DISPPARAMS;

namespace PageSetter
{
    class WordBusy : Exception { public WordBusy() : base("Word abhi busy hai (koi menu ya dialog khula hai).") { } }
    class WordGone : Exception { public WordGone() : base("Word band ho gaya.") { } }
    class WordShut : Exception { }                                              // a file in Protected View: nobody can change it before "Enable Editing" is pressed
    class WordError : Exception { public WordError(string m) : base(m) { } }

    [ComImport, Guid("00020400-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDispatchRaw
    {
        [PreserveSig] int GetTypeInfoCount(out int count);
        [PreserveSig] int GetTypeInfo(int index, int lcid, out IntPtr info);
        [PreserveSig] int GetIDsOfNames(ref Guid iid, ref IntPtr name, int count, int lcid, out int id);
        [PreserveSig] int Invoke(int id, ref Guid iid, int lcid, short flags, ref DISPPARAMS args, IntPtr result, IntPtr error, IntPtr badArg);
    }

    /// <summary>One Word object. Used on the Word thread only.</summary>
    sealed class W
    {
        const int Lcid = 1033, Get = 3, Put = 4;
        static readonly Dictionary<string, int> ids = new Dictionary<string, int>();    // "Range.Text" -> Word's number for it
        static readonly List<object> open = new List<object>();
        public static int Patience;                                                     // milliseconds to keep trying while Word is busy
        public static ThreadStart First;                                                // called once, right before the next change

        readonly object raw;
        readonly string type;

        public W(object raw, string type) { this.raw = raw; this.type = type; open.Add(raw); }

        /// <summary>Lets go of every Word object, so that Word can close whenever the user wants.</summary>
        public static void ReleaseAll()
        {
            foreach (object o in open) try { Marshal.ReleaseComObject(o); } catch (Exception) { }
            open.Clear();
        }

        /// <summary>Word was closed. The next one can be another version, so its numbers are asked anew.</summary>
        public static void Closed() { ids.Clear(); }

        public W Obj(string name, params object[] a) { object r = Call(name, Get, a); return r == null ? null : new W(r, TypeOf(type, name)); }
        public string Str(string name, params object[] a) { object r = Call(name, Get, a); return r == null ? "" : r.ToString(); }
        public int Int(string name, params object[] a) { return (int)Math.Round(Num(name, a)); }
        public double Num(string name, params object[] a) { return Num(Call(name, Get, a)); }
        static double Num(object r) { return r is bool ? ((bool)r ? -1 : 0) : r is int ? (int)r : r is double ? (double)r : 0; }
        public bool Yes(string name, params object[] a) { return Num(name, a) != 0; }

        /// <summary>Whether this Word has it at all: Word 2007 and 2010 lack some of what later ones have.</summary>
        public bool Has(string name) { int id; return Ask(name, out id) >= 0; }

        /// <summary>The members of a collection.</summary>
        public IEnumerable<W> Each() { for (int i = 1, n = Int("Count"); i <= n; i++) yield return Obj("Item", i); }

        public void Do(string name, params object[] a) { Begin(); Call(name, Get, a); }
        public void Set(string name, object v) { Begin(); Call(name, Put, v); }
        static void Begin() { ThreadStart f = First; First = null; if (f != null) f(); }

        /// <summary>Sets a number only when it differs: no needless entry in Word's undo list.</summary>
        public void Want(string name, double v)
        {
            object now = Call(name, Get);
            if (now is double) { if (Math.Abs((double)now - v) > 0.06) Set(name, v); }
            else if (Num(now) != v) Set(name, (int)v);
        }
        public void Want(string name, string v) { if (Str(name) != v) Set(name, v); }

        /// <summary>For the settings some versions or languages of Word do not have.</summary>
        public void Try(string name, double v) { try { Want(name, v); } catch (WordError) { } }
        public void Try(string name, string v) { try { Want(name, v); } catch (WordError) { } }

        // The type each member returns. Word's number for a name is fixed per type, so it is asked only once.
        static string TypeOf(string parent, string member)
        {
            switch (member)
            {
                case "Content": case "Range": return "Range";
                case "Document": case "ActiveDocument": return "Document";
                case "ActiveWindow": return "Window";
                case "Format": case "ParagraphFormat": return "ParagraphFormat";
                case "Headers": case "Footers": return "HeadersFooters";
                case "Authors": return "CoAuthors";
                case "Next": case "First": case "Last": return parent == "Paragraph" || parent == "Paragraphs" ? "Paragraph" : null;
                case "Item":
                    if (parent == "HeadersFooters") return "HeaderFooter";
                    if (parent == "TablesOfContents") return "TableOfContents";
                    return parent != null && parent.EndsWith("s") && parent != "Words" ? parent.Substring(0, parent.Length - 1) : null;
                case "Application": case "Selection": case "Documents": case "Paragraphs": case "Sections": case "Styles": case "Tables": case "Bookmarks":
                case "InlineShapes": case "ShapeRange": case "Fields": case "TablesOfContents": case "Font": case "ListFormat": case "PageSetup": case "Columns":
                case "Borders": case "Shading": case "Shapes": case "Style": case "UndoRecord": case "Revisions": case "Find": case "Rows": case "View":
                case "CoAuthoring": return member;
            }
            return null;
        }

        int Id(string name)
        {
            string key = type + "." + name;
            int id;
            if (type != null && ids.TryGetValue(key, out id)) return id;
            Check(Ask(name, out id), IntPtr.Zero, key);
            if (type != null) ids[key] = id;
            return id;
        }

        int Ask(string name, out int id)
        {
            Guid none = Guid.Empty;
            int n = 0;
            IntPtr s = Marshal.StringToCoTaskMemUni(name);
            try { return Keep(delegate { return ((IDispatchRaw)raw).GetIDsOfNames(ref none, ref s, 1, Lcid, out n); }); }
            finally { Marshal.FreeCoTaskMem(s); id = n; }
        }

        delegate int Work();

        static int Keep(Work work)
        {
            for (int waited = 0; ; waited += 100)
            {
                int hr = work();
                if (hr != unchecked((int)0x80010001) && hr != unchecked((int)0x8001010A)) return hr;    // rejected, or "try again later"
                if (waited >= Patience) throw new WordBusy();
                Thread.Sleep(100);
            }
        }

        static void Check(int hr, IntPtr info, string what)
        {
            if (hr >= 0) return;
            uint u = (uint)hr;
            if (u == 0x800706BA || u == 0x800706BE || u == 0x80010108 || u == 0x80010007 || u == 0x80010012 || u == 0x800401FD) throw new WordGone();
            string text = null;
            if (u == 0x80020009 && info != IntPtr.Zero)
            {
                IntPtr s = Marshal.ReadIntPtr(info, 2 * IntPtr.Size);
                if (s != IntPtr.Zero) text = Marshal.PtrToStringBSTR(s);
            }
            throw new WordError(what + ": " + (text ?? "0x" + u.ToString("X8")));
        }

        object Call(string name, int flags, params object[] a)
        {
            int id = Id(name), size = 8 + 2 * IntPtr.Size, made = 0;
            IntPtr args = Marshal.AllocCoTaskMem(size * (a.Length + 1)), result = Marshal.AllocCoTaskMem(size), info = Marshal.AllocCoTaskMem(8 * IntPtr.Size), named = Marshal.AllocCoTaskMem(4);
            Clear(args, size * (a.Length + 1)); Clear(result, size); Clear(info, 8 * IntPtr.Size);
            try
            {
                for (; made < a.Length; made++) Variant(At(args, size * (a.Length - 1 - made)), a[made]);       // last argument first
                DISPPARAMS p = new DISPPARAMS();
                p.rgvarg = args; p.cArgs = a.Length;
                if (flags == Put) { Marshal.WriteInt32(named, -3); p.rgdispidNamedArgs = named; p.cNamedArgs = 1; }
                Guid none = Guid.Empty;
                Check(Keep(delegate { return ((IDispatchRaw)raw).Invoke(id, ref none, Lcid, (short)flags, ref p, result, info, IntPtr.Zero); }), info, type + "." + name);
                return Value(result);
            }
            finally
            {
                for (int i = 0; i < a.Length; i++) VariantClear(At(args, size * i));
                VariantClear(result);
                for (int i = 1; i <= 3; i++) { IntPtr s = Marshal.ReadIntPtr(info, i * IntPtr.Size); if (s != IntPtr.Zero) Marshal.FreeBSTR(s); }
                Marshal.FreeCoTaskMem(args); Marshal.FreeCoTaskMem(result); Marshal.FreeCoTaskMem(info); Marshal.FreeCoTaskMem(named);
            }
        }

        static IntPtr At(IntPtr p, int offset) { return new IntPtr(p.ToInt64() + offset); }
        static void Clear(IntPtr p, int size) { for (int i = 0; i < size; i++) Marshal.WriteByte(p, i, 0); }

        static void Variant(IntPtr v, object a)
        {
            if (a is W) { Marshal.WriteInt16(v, 9); Marshal.WriteIntPtr(v, 8, Marshal.GetComInterfaceForObject(((W)a).raw, typeof(IDispatchRaw))); }
            else if (a is string) { Marshal.WriteInt16(v, 8); Marshal.WriteIntPtr(v, 8, Marshal.StringToBSTR((string)a)); }
            else if (a is int) { Marshal.WriteInt16(v, 3); Marshal.WriteInt32(v, 8, (int)a); }
            else if (a is bool) { Marshal.WriteInt16(v, 11); Marshal.WriteInt16(v, 8, (short)((bool)a ? -1 : 0)); }
            else if (a is double) { Marshal.WriteInt16(v, 5); Marshal.WriteInt64(v, 8, BitConverter.DoubleToInt64Bits((double)a)); }
            else throw new ArgumentException("argument");
        }

        static object Value(IntPtr v)
        {
            switch (Marshal.ReadInt16(v))
            {
                case 2: return (int)Marshal.ReadInt16(v, 8);
                case 3: case 19: case 22: case 23: return Marshal.ReadInt32(v, 8);
                case 4: byte[] b = new byte[4]; Marshal.Copy(At(v, 8), b, 0, 4); return (double)BitConverter.ToSingle(b, 0);
                case 5: return BitConverter.Int64BitsToDouble(Marshal.ReadInt64(v, 8));
                case 8: IntPtr s = Marshal.ReadIntPtr(v, 8); return s == IntPtr.Zero ? "" : Marshal.PtrToStringBSTR(s);
                case 9: case 13: IntPtr o = Marshal.ReadIntPtr(v, 8); return o == IntPtr.Zero ? null : Marshal.GetObjectForIUnknown(o);
                case 11: return Marshal.ReadInt16(v, 8) != 0;
                case 17: return (int)Marshal.ReadByte(v, 8);
                case 18: return (int)(ushort)Marshal.ReadInt16(v, 8);
            }
            return null;
        }

        [DllImport("oleaut32.dll")] static extern int VariantClear(IntPtr v);
    }

    /// <summary>Windows itself: finding Word, the front window, the clipboard.</summary>
    static class Native
    {
        delegate bool EnumProc(IntPtr h, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, EnumProc f, IntPtr l);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int how);
        [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
        [DllImport("user32.dll")] static extern bool AttachThreadInput(int a, int b, bool on);
        [DllImport("kernel32.dll")] static extern int GetCurrentThreadId();
        [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h, uint id, ref Guid iid, out IntPtr o);
        [DllImport("oleaut32.dll")] static extern int GetActiveObject(ref Guid id, IntPtr none, out IntPtr ob);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
        [DllImport("user32.dll")] static extern IntPtr GetClipboardOwner();
        [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr h);
        [DllImport("user32.dll")] static extern bool CloseClipboard();
        [DllImport("user32.dll")] static extern IntPtr GetClipboardData(int format);
        [DllImport("user32.dll")] static extern bool IsClipboardFormatAvailable(int format);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterClipboardFormat(string name);
        [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr h);
        [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr h);
        [DllImport("kernel32.dll")] static extern UIntPtr GlobalSize(IntPtr h);

        static string Class(IntPtr h) { StringBuilder s = new StringBuilder(64); GetClassName(h, s, 64); return s.ToString(); }
        static string Title(IntPtr h) { StringBuilder s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }

        public static bool WordInFront { get { return Class(GetForegroundWindow()) == "OpusApp"; } }

        /// <summary>All Word windows, the one used last first.</summary>
        public static List<IntPtr> WordWindows()
        {
            List<IntPtr> all = new List<IntPtr>();
            EnumWindows(delegate(IntPtr h, IntPtr l) { if (IsWindowVisible(h) && Class(h) == "OpusApp") all.Add(h); return true; }, IntPtr.Zero);
            return all;
        }

        /// <summary>The Word window the user works in: the front one, else the one used last.</summary>
        public static IntPtr WordWindow()
        {
            if (WordInFront) return GetForegroundWindow();
            List<IntPtr> all = WordWindows();
            return all.Count > 0 ? all[0] : IntPtr.Zero;
        }

        /// <summary>
        /// Word's Window object for a Word window, asked from the page in it. The usual way, GetActiveObject, fails until
        /// Word has lost the focus once, so it would miss a user who opens Word and starts to type; and it may give another
        /// window. It is only for a page that does not answer, or is not found: Word may draw it in another way, as in Read Mode.
        /// </summary>
        public static W Word(IntPtr h)
        {
            IntPtr page = IntPtr.Zero;
            EnumChildWindows(h, delegate(IntPtr c, IntPtr l) { if (Class(c) != "_WwG") return true; page = c; return false; }, IntPtr.Zero);
            int word, inside;
            GetWindowThreadProcessId(h, out word); GetWindowThreadProcessId(page, out inside);
            if (page != IntPtr.Zero && inside != word) throw new WordShut();    // the page is drawn by a second Word, which is locked in
            Guid dispatch = new Guid("00020400-0000-0000-C000-000000000046"), application = new Guid("000209FF-0000-0000-C000-000000000046");
            IntPtr p;
            if (page != IntPtr.Zero && AccessibleObjectFromWindow(page, 0xFFFFFFF0, ref dispatch, out p) >= 0 && p != IntPtr.Zero) return Take(p, "Window");
            if (Title(h).Contains("Protected View")) throw new WordShut();      // so in English; the advice for "no access" says the same
            if (GetActiveObject(ref application, IntPtr.Zero, out p) >= 0 && p != IntPtr.Zero)
                try
                {
                    W active = Take(p, "Application").Obj("ActiveWindow");
                    if (active.Has("Hwnd") ? active.Int("Hwnd") == (int)h.ToInt64() : Title(h).StartsWith(active.Str("Caption"))) return active;
                }
                catch (WordError) { }                                           // it has no document
            if (page == IntPtr.Zero) return null;                               // Word is open without a document
            throw new WordError("Window: no access");                           // Word runs as administrator, or shows a dialog
        }

        static W Take(IntPtr p, string type) { try { return new W(Marshal.GetObjectForIUnknown(p), type); } finally { Marshal.Release(p); } }

        public static void Front(IntPtr h)
        {
            if (IsIconic(h)) ShowWindow(h, 9);
            int pid, other = GetWindowThreadProcessId(GetForegroundWindow(), out pid), me = GetCurrentThreadId();
            if (other != me) AttachThreadInput(me, other, true);                // Windows lets only the front program pass the focus on
            BringWindowToTop(h); SetForegroundWindow(h);
            if (other != me) AttachThreadInput(me, other, false);
        }

        /// <summary>What was pressed since the last time this was asked: 1 = Ctrl+Z, 2 = Ctrl+V or Shift+Insert.</summary>
        public static int Keys()
        {
            bool ctrl = Pressed(0x11) | Pressed(0xA2) | Pressed(0xA3), shift = Pressed(0x10) | Pressed(0xA0) | Pressed(0xA1);        // every key is asked, so that each starts anew
            bool z = Pressed('Z'), v = Pressed('V'), insert = Pressed(0x2D);
            return (ctrl && z ? 1 : 0) + (ctrl && v || shift && insert ? 2 : 0);
        }

        static bool Pressed(int key) { return GetAsyncKeyState(key) != 0; }

        public static uint ClipboardNumber { get { return GetClipboardSequenceNumber(); } }

        /// <summary>The program that copied: the owner of the clipboard, or the front one when Windows does not know.</summary>
        public static string ClipboardOwner()
        {
            int pid; GetWindowThreadProcessId(GetClipboardOwner(), out pid);
            if (pid == 0) GetWindowThreadProcessId(GetForegroundWindow(), out pid);
            if (pid == Process.GetCurrentProcess().Id) return "pagesetter";
            try { return pid == 0 ? "" : Process.GetProcessById(pid).ProcessName.ToLowerInvariant(); } catch (Exception) { return ""; }
        }

        /// <summary>The copied text, and the copied web page part when there is one. False when another program does not let go of it.</summary>
        public static bool Clipboard(out string text, out string html)
        {
            text = html = null;
            for (int i = 0; !OpenClipboard(IntPtr.Zero); i++) { if (i > 10) return false; Thread.Sleep(50); }
            try
            {
                byte[] t = Data(13), h = Data(RegisterClipboardFormat("HTML Format"));
                if (t != null) text = Encoding.Unicode.GetString(t).Split('\0')[0];
                if (h != null) html = Encoding.UTF8.GetString(h).Split('\0')[0];
                return true;
            }
            finally { CloseClipboard(); }
        }

        static byte[] Data(int format)
        {
            if (!IsClipboardFormatAvailable(format)) return null;
            IntPtr h = GetClipboardData(format), p = h == IntPtr.Zero ? h : GlobalLock(h);
            if (p == IntPtr.Zero) return null;
            try { byte[] b = new byte[(int)GlobalSize(h).ToUInt32()]; Marshal.Copy(p, b, 0, b.Length); return b; }
            finally { GlobalUnlock(h); }
        }
    }
}
