// A thin late-bound layer over the object models of Word and Excel. Names are looked up while the program runs, so one program works
// with Office 2007 and every later version, in 32 and 64 bit, without Microsoft's interop files.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using DISPPARAMS = System.Runtime.InteropServices.ComTypes.DISPPARAMS;

namespace PageSetter
{
    /// <summary>Nothing went wrong, but Word or the user is not ready for us: a later look goes on from here.</summary>
    class NotNow : Exception { public NotNow() { } public NotNow(string m) : base(m) { } }
    class WordBusy : NotNow { public WordBusy() : base("Word abhi busy hai (koi menu ya dialog khula hai).") { } }
    class WordGone : NotNow { public WordGone() : base("Word band ho gaya.") { } }
    class WordShut : NotNow { }                                                 // a file in Protected View: nobody can change it before "Enable Editing" is pressed
    class WordError : Exception { public WordError(string m) : base(m) { } }

    [ComImport, Guid("00020400-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDispatchRaw
    {
        [PreserveSig] int GetTypeInfoCount(out int count);
        [PreserveSig] int GetTypeInfo(int index, int lcid, out IntPtr info);
        [PreserveSig] int GetIDsOfNames(ref Guid iid, ref IntPtr name, int count, int lcid, out int id);
        [PreserveSig] int Invoke(int id, ref Guid iid, int lcid, short flags, ref DISPPARAMS args, IntPtr result, IntPtr error, IntPtr badArg);
    }

    /// <summary>One object of Word, or, with the type "", of Excel. Used on the Word thread only.</summary>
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

        /// <summary>Whether this Word has it at all: Word 2007 and 2010 lack some of what later ones have. Asked each time, as an old and a new Word can run side by side.</summary>
        public bool Has(string name) { int id; return Ask(name, out id) >= 0; }

        /// <summary>What all cells of a range in Excel have, one column after the other.</summary>
        public object[] All(string name) { object r = Call(name, Get); return r as object[] ?? new object[] { r }; }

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
            if (parent == "") return "";                                        // Excel has other numbers for the same names: they are asked each time
            switch (member)
            {
                case "Content": case "Range": case "FormattedText": return "Range";
                case "Document": case "ActiveDocument": return "Document";
                case "Open": case "Add": return parent == "Documents" ? "Document" : null;
                case "ActiveWindow": return "Window";
                case "Format": case "ParagraphFormat": return "ParagraphFormat";
                case "Headers": case "Footers": return "HeadersFooters";
                case "Authors": return "CoAuthors";
                case "Next": case "First": case "Last": return parent == "Cell" ? "Cell" : parent == "Paragraph" || parent == "Paragraphs" ? "Paragraph" : null;
                case "Item":
                    if (parent == "HeadersFooters") return "HeaderFooter";
                    if (parent == "TablesOfContents") return "TableOfContents";
                    if (parent == "Words") return "Range";
                    return parent != null && parent.EndsWith("s") ? parent.Substring(0, parent.Length - 1) : null;
                case "Application": case "Selection": case "Documents": case "Paragraphs": case "Sections": case "Styles": case "Tables": case "Bookmarks":
                case "InlineShapes": case "ShapeRange": case "Fields": case "TablesOfContents": case "Font": case "ListFormat": case "PageSetup": case "Columns":
                case "Borders": case "Shading": case "Shapes": case "Style": case "UndoRecord": case "Revisions": case "Find": case "Rows": case "View":
                case "CoAuthoring": case "Variables": case "TabStops": case "Words": case "Cells": case "ListParagraphs": return member;
            }
            return null;
        }

        int Id(string name)
        {
            string key = type + "." + name;
            bool known = !string.IsNullOrEmpty(type);
            int id;
            if (known && ids.TryGetValue(key, out id)) return id;
            Check(Ask(name, out id), IntPtr.Zero, key);
            if (known) ids[key] = id;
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
                if (hr != unchecked((int)0x80010001) && hr != unchecked((int)0x8001010A) && hr != unchecked((int)0x800AC472)) return hr;       // rejected, "try again later", or someone is writing in a cell of Excel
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
            else if (a is object[,]) { Marshal.WriteInt16(v, 0x200C); Marshal.WriteIntPtr(v, 8, Cells((object[,])a)); }
            else if (a == null) { Marshal.WriteInt16(v, 10); Marshal.WriteInt32(v, 8, unchecked((int)0x80020004)); }        // left out
            else throw new ArgumentException("argument");
        }

        /// <summary>Values for the cells of a range, by rows and columns.</summary>
        static IntPtr Cells(object[,] a)
        {
            int high = a.GetLength(0), wide = a.GetLength(1), i = 0;
            IntPtr array = SafeArrayCreate(12, 2, new int[] { high, 1, wide, 1 }), data;
            Marshal.ThrowExceptionForHR(SafeArrayAccessData(array, out data));
            for (int c = 0; c < wide; c++) for (int r = 0; r < high; r++, i++) Variant(At(data, i * (8 + 2 * IntPtr.Size)), a[r, c]);       // one column after the other
            SafeArrayUnaccessData(array);
            return array;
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
                case 0x200C: return Values(Marshal.ReadIntPtr(v, 8));
            }
            return null;
        }

        /// <summary>The members of an array of any size, in the order in which they lie there.</summary>
        static object[] Values(IntPtr array)
        {
            int n = 1, low, high;
            for (int d = SafeArrayGetDim(array); d > 0; d--) { SafeArrayGetLBound(array, d, out low); SafeArrayGetUBound(array, d, out high); n *= high - low + 1; }
            object[] all = new object[n];
            IntPtr data;
            Marshal.ThrowExceptionForHR(SafeArrayAccessData(array, out data));
            for (int i = 0; i < n; i++) all[i] = Value(At(data, i * (8 + 2 * IntPtr.Size)));
            SafeArrayUnaccessData(array);
            return all;
        }

        [DllImport("oleaut32.dll")] static extern int VariantClear(IntPtr v);
        [DllImport("oleaut32.dll")] static extern IntPtr SafeArrayCreate(short type, int dimensions, int[] bounds);
        [DllImport("oleaut32.dll")] static extern int SafeArrayGetDim(IntPtr a);
        [DllImport("oleaut32.dll")] static extern int SafeArrayGetLBound(IntPtr a, int dimension, out int low);
        [DllImport("oleaut32.dll")] static extern int SafeArrayGetUBound(IntPtr a, int dimension, out int high);
        [DllImport("oleaut32.dll")] static extern int SafeArrayAccessData(IntPtr a, out IntPtr data);
        [DllImport("oleaut32.dll")] static extern int SafeArrayUnaccessData(IntPtr a);
    }

    /// <summary>Windows itself: finding Word and Excel, the front window, the clipboard.</summary>
    static class Native
    {
        delegate bool EnumProc(IntPtr h, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, EnumProc f, IntPtr l);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool EndMenu();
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
        [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput last);
        [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
        [DllImport("user32.dll")] static extern IntPtr GetClipboardOwner();
        [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr h);
        [DllImport("user32.dll")] static extern bool CloseClipboard();
        [DllImport("user32.dll")] static extern bool EmptyClipboard();
        [DllImport("user32.dll")] static extern IntPtr GetClipboardData(int format);
        [DllImport("user32.dll")] static extern IntPtr SetClipboardData(int format, IntPtr data);
        [DllImport("user32.dll")] static extern bool IsClipboardFormatAvailable(int format);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterClipboardFormat(string name);
        [DllImport("kernel32.dll")] static extern IntPtr GlobalAlloc(int flags, UIntPtr size);
        [DllImport("kernel32.dll")] static extern IntPtr GlobalFree(IntPtr h);
        [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr h);
        [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr h);
        [DllImport("kernel32.dll")] static extern UIntPtr GlobalSize(IntPtr h);

        [StructLayout(LayoutKind.Sequential)] struct LastInput { public int Size, Time; }

        [StructLayout(LayoutKind.Sequential)] struct Room { public int Size, Load; public ulong Total, Free, AllPages, FreePages, AllHere, FreeHere, More; }
        [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref Room r);

        /// <summary>The memory of this computer in GB, a little less than what it is sold with.</summary>
        public static double Memory { get { Room r = new Room(); r.Size = Marshal.SizeOf(typeof(Room)); return GlobalMemoryStatusEx(ref r) ? r.Total / (double)(1 << 30) : 0; } }

        static string Class(IntPtr h) { StringBuilder s = new StringBuilder(64); GetClassName(h, s, 64); return s.ToString(); }
        static string Title(IntPtr h) { StringBuilder s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }

        const string word = "OpusApp", excel = "XLMAIN";

        static bool WordInFront { get { return Class(FrontWindow) == word; } }
        public static bool IsExcel(IntPtr h) { return Class(h) == excel; }
        public static bool ExcelInFront { get { return Class(FrontWindow) == excel; } }
        public static IntPtr FrontWindow { get { return GetForegroundWindow(); } }

        /// <summary>Whether the user is in Word or in Excel now.</summary>
        public static bool InFront { get { return WordInFront || ExcelInFront; } }

        /// <summary>The window the user is in when that is neither Word nor Excel nor ours: the one of the AI, while it has a question. Else zero.</summary>
        public static IntPtr Elsewhere()
        {
            int pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid);
            return pid == 0 || pid == Process.GetCurrentProcess().Id || InFront ? IntPtr.Zero : GetForegroundWindow();
        }

        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Box4 r);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, int flags);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int message, IntPtr w, IntPtr l);
        struct Box4 { public int Left, Top, Right, Bottom; }

        public static System.Drawing.Rectangle Bounds(IntPtr h) { Box4 r; return GetWindowRect(h, out r) ? System.Drawing.Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom) : System.Drawing.Rectangle.Empty; }

        /// <summary>Brings a window to this place, also a maximized one, without giving it the keyboard.</summary>
        public static void Move(IntPtr h, System.Drawing.Rectangle to)
        {
            if (IsZoomed(h) || IsIconic(h)) ShowWindow(h, 4);
            SetWindowPos(h, IntPtr.Zero, to.X, to.Y, to.Width, to.Height, 0x14);
        }
        [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);

        /// <summary>Asks a window to close, as its X does.</summary>
        public static void Shut(IntPtr h) { PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); }

        /// <summary>Scrolls a text to its end.</summary>
        public static void Bottom(IntPtr h) { PostMessage(h, 0x115, new IntPtr(7), IntPtr.Zero); }

        [DllImport("user32.dll")] static extern bool GetScrollInfo(IntPtr h, int bar, int[] info);

        /// <summary>Tells a text how high it is. After it got lower Windows may go on scrolling it for the height it had before, and does not listen when it is told the size it has: so first another one.</summary>
        public static void Sized(IntPtr h, int width, int height) { for (int i = 1; i >= 0; i--) PostMessage(h, 5, IntPtr.Zero, new IntPtr(height << 16 | width - i)); }

        /// <summary>How far a text goes below what is in sight, when that is so high. 0: its end is in sight.</summary>
        public static int Below(IntPtr h, int height)
        {
            int[] all = { 28, 7, 0, 0, 0, 0, 0 };                               // SCROLLINFO: its size, what is asked for, the lowest, the highest, the page (it may be that of before), the place
            return GetScrollInfo(h, 1, all) ? Math.Max(0, all[3] - height - all[5]) : 0;
        }

        /// <summary>The program a window belongs to, as "chrome".</summary>
        public static string Owner(IntPtr h)
        {
            int pid; GetWindowThreadProcessId(h, out pid);
            try { return pid == 0 ? "" : Process.GetProcessById(pid).ProcessName.ToLowerInvariant(); } catch (Exception) { return ""; }
        }

        public static List<IntPtr> BrowserWindows() { return Windows("Chrome_WidgetWin_1"); }

        /// <summary>The window of Word or Excel that was used last, or zero.</summary>
        public static IntPtr OfficeWindow() { List<IntPtr> all = Windows(word, excel); return all.Count > 0 ? all[0] : IntPtr.Zero; }

        /// <summary>Whether a file is open in this window of Word or Excel.</summary>
        public static bool Paper(IntPtr h)
        {
            bool found = false;
            EnumChildWindows(h, delegate(IntPtr c, IntPtr l) { string s = Class(c); return !(found = (s == "_WwG" || s == "EXCEL7") && IsWindowVisible(c)); }, IntPtr.Zero);
            return found;
        }

        /// <summary>Whether a window is still open.</summary>
        public static bool There(IntPtr h) { return h != IntPtr.Zero && IsWindowVisible(h); }

        public static IntPtr Box, Beside;                                       // the window for questions to the AI, and the one of Word or Excel it stands beside

        /// <summary>All windows of these kinds, the one used last first. While the user is in the window for questions, that is the one beside it.</summary>
        static List<IntPtr> Windows(params string[] kinds)
        {
            List<IntPtr> all = new List<IntPtr>();
            EnumWindows(delegate(IntPtr h, IntPtr l) { if (IsWindowVisible(h) && Array.IndexOf(kinds, Class(h)) >= 0) all.Add(h); return true; }, IntPtr.Zero);
            if (FrontWindow == Box && all.Remove(Beside)) all.Insert(0, Beside);
            return all;
        }

        /// <summary>Whether one window stands before another.</summary>
        public static bool Before(IntPtr one, IntPtr other)
        {
            IntPtr first = IntPtr.Zero;
            EnumWindows(delegate(IntPtr h, IntPtr l) { if (h == one || h == other) first = h; return first == IntPtr.Zero; }, IntPtr.Zero);
            return first == one;
        }

        public static List<IntPtr> WordWindows() { return Windows(word); }
        public static List<IntPtr> ExcelWindows() { return Windows(excel); }

        /// <summary>The window of Excel, when that was used after Word.</summary>
        public static IntPtr ExcelWindow() { List<IntPtr> all = Windows(word, excel); return all.Count > 0 && Class(all[0]) == excel ? all[0] : IntPtr.Zero; }

        /// <summary>The Window object of Word or Excel, asked from the page or sheet in one of its windows. Null when that does not answer, or is not found.</summary>
        static W Ask(IntPtr h, string kind, string type, out IntPtr page)
        {
            IntPtr found = IntPtr.Zero, p;
            EnumChildWindows(h, delegate(IntPtr c, IntPtr l) { if (Class(c) != kind) return true; found = c; return false; }, IntPtr.Zero);
            page = found;
            if (page == IntPtr.Zero) return null;
            int program, inside;
            GetWindowThreadProcessId(h, out program); GetWindowThreadProcessId(page, out inside);
            if (inside != program) throw new WordShut();                        // the page is drawn by a second Word, which is locked in
            Guid dispatch = new Guid("00020400-0000-0000-C000-000000000046");
            return AccessibleObjectFromWindow(page, 0xFFFFFFF0, ref dispatch, out p) >= 0 && p != IntPtr.Zero ? Take(p, type) : null;
        }

        /// <summary>Excel's Window object for one of its windows. Null when no sheet is open there.</summary>
        public static W Excel(IntPtr h)
        {
            IntPtr sheet;
            W window = Ask(h, "EXCEL7", "", out sheet);
            if (window == null && sheet != IntPtr.Zero) throw new WordShut();
            return window;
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
            IntPtr page, p;
            W window = Ask(h, "_WwG", "Window", out page);
            if (window != null) return window;
            Guid application = new Guid("000209FF-0000-0000-C000-000000000046");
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

        /// <summary>When the user last touched the keyboard or the mouse, in Windows' own milliseconds.</summary>
        public static int Input { get { LastInput last = new LastInput(); last.Size = 8; GetLastInputInfo(ref last); return last.Time; } }

        static int ctrl, shift;                                                 // it was down when it was asked just before: the letter may come, and both be let go, before the next time, and the letter is sometimes seen one time later
        static bool mouse;                                                      // was down when it was last asked
        static volatile bool clicked;                                           // Down has seen it: Windows tells that a button was pressed only to the first who asks

        /// <summary>What was pressed since the last time this was asked: 1 = Ctrl+Z, 2 = Ctrl+V or Shift+Insert, 4 = Enter or Tab, 8 = a mouse button, once it is let go.</summary>
        public static int Keys()
        {
            bool z = Touched('Z') > 0, v = Touched('V') > 0, insert = Touched(0x2D) > 0, next = Touched(0x0D, 0x09) > 0;
            int c = Touched(0x11, 0xA2, 0xA3), s = Touched(0x10, 0xA0, 0xA1), m = Touched(1, 2);        // after the letters: one that is pressed between the two is found the next time
            if (m == 0 && clicked) m = 1;
            clicked = false;
            bool one = ctrl > 0 || c > 0, two = shift > 0 || s > 0, click = m == 1 || mouse && m == 0;
            ctrl = c > 1 ? 2 : Math.Max(0, ctrl - 1); shift = s > 1 ? 2 : Math.Max(0, shift - 1); mouse = m > 1;
            return (one && z ? 1 : 0) + (one && v || two && insert ? 2 : 0) + (next ? 4 : 0) + (click ? 8 : 0);
        }

        /// <summary>Whether a mouse button is down now.</summary>
        public static bool Down { get { int m = Touched(1, 2); if (m > 0) clicked = true; return m > 1; } }

        /// <summary>0, or 1 when one of these keys was pressed since it was last asked, or 3 when one is down now. All are asked, so that each starts anew.</summary>
        static int Touched(params int[] some)
        {
            int all = 0;
            foreach (int key in some) { short state = GetAsyncKeyState(key); all |= state < 0 ? 3 : state != 0 ? 1 : 0; }
            return all;
        }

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
            if (!Open(IntPtr.Zero, 10)) return false;
            try
            {
                byte[] t = Data(13), h = Data(RegisterClipboardFormat("HTML Format"));
                if (t != null) text = Encoding.Unicode.GetString(t).Split('\0')[0];
                if (h != null) html = Encoding.UTF8.GetString(h).Split('\0')[0];
                return true;
            }
            finally { CloseClipboard(); }
        }

        static bool Open(IntPtr h, int tries) { while (!OpenClipboard(h)) { if (tries-- == 0) return false; Thread.Sleep(50); } return true; }

        /// <summary>Our window: the one that copies.</summary>
        public static IntPtr Own;

        /// <summary>Copies a text. False when another program does not let go of the clipboard.</summary>
        public static bool Copy(string text) { return Copy(13, Encoding.Unicode.GetBytes(text + "\0")); }

        /// <summary>Copies files, as Ctrl+C does in Explorer.</summary>
        public static bool Copy(string[] files)
        {
            byte[] names = Encoding.Unicode.GetBytes(string.Join("\0", files) + "\0\0"), all = new byte[20 + names.Length];
            all[0] = 20; all[16] = 1;                                           // DROPFILES: where the names begin, and that they are in Unicode
            names.CopyTo(all, 20);
            return Copy(15, all);
        }

        static bool Copy(int format, byte[] data)
        {
            IntPtr h = GlobalAlloc(2, new UIntPtr((uint)data.Length)), p = h == IntPtr.Zero ? h : GlobalLock(h);
            if (p == IntPtr.Zero) return false;
            Marshal.Copy(data, 0, p, data.Length); GlobalUnlock(h);
            bool done = Open(Own, 20);
            if (done) { EmptyClipboard(); done = SetClipboardData(format, h) != IntPtr.Zero; CloseClipboard(); }
            if (!done) GlobalFree(h);
            return done;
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
