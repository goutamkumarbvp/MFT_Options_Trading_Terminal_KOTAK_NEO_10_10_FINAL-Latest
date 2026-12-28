// Reads .xls and .doc, the files of Office before 2007: a small file system in one file, with the sheets or the text in one of its streams.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    static class Old
    {
        public static List<Page> Read(byte[] file, bool exact)
        {
            Compound c = new Compound(file);
            byte[] main = c.Stream("Workbook") ?? c.Stream("Book");
            List<Page> all = new List<Page>();
            if (main != null) new Sheets(main, exact, all);
            else if ((main = c.Stream("WordDocument")) != null) Text(main, c, all);
            return all;                                                         // nothing for one with a password, which is another kind of stream
        }

        /// <summary>The file system: sectors of one size, small streams together in a large one.</summary>
        sealed class Compound
        {
            readonly byte[] b;
            readonly int size, least;
            readonly int[] next, nextSmall;
            readonly byte[] small, list;
            readonly Dictionary<string, int> names = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);       // the streams that stand at the top: a picture in the text may be a workbook of its own

            public Compound(byte[] file)
            {
                b = file;
                size = 1 << Short(30); least = Int(56);
                List<int> fat = new List<int>(), where = new List<int>();
                for (int i = 0; i < 109; i++) where.Add(Int(76 + 4 * i));
                for (int s = Int(68), n = 0; s >= 0 && n < 10000; n++) { int at = At(s); for (int i = 0; i < size / 4 - 1; i++) where.Add(Int(at + 4 * i)); s = Int(at + size - 4); }
                foreach (int s in where) if (s >= 0) { int at = At(s); for (int i = 0; i < size; i += 4) fat.Add(at + i + 4 <= b.Length ? Int(at + i) : -1); }
                next = fat.ToArray();
                byte[] f = Chain(Int(60), next);
                nextSmall = new int[f.Length / 4];
                for (int i = 0; i < nextSmall.Length; i++) nextSmall[i] = BitConverter.ToInt32(f, 4 * i);
                list = Chain(Int(48), next);
                small = Chain(BitConverter.ToInt32(list, 116), next);
                Walk(BitConverter.ToInt32(list, 76), 0);
            }

            int Short(int at) { return BitConverter.ToUInt16(b, at); }
            int Int(int at) { return BitConverter.ToInt32(b, at); }
            int At(int sector) { return (sector + 1) * size; }

            byte[] Chain(int s, int[] next)
            {
                MemoryStream to = new MemoryStream();
                for (int n = 0; s >= 0 && s < next.Length && n <= next.Length; n++) { int at = At(s); if (at >= b.Length) break; to.Write(b, at, Math.Min(size, b.Length - at)); s = next[s]; }
                return to.ToArray();
            }

            void Walk(int i, int deep)
            {
                if (i < 0 || 128 * i + 128 > list.Length || deep > 1000) return;
                int n = BitConverter.ToUInt16(list, 128 * i + 64);
                if (list[128 * i + 66] == 2 && n > 2 && n <= 64) names[Encoding.Unicode.GetString(list, 128 * i, n - 2)] = i;
                Walk(BitConverter.ToInt32(list, 128 * i + 68), deep + 1); Walk(BitConverter.ToInt32(list, 128 * i + 72), deep + 1);
            }

            /// <summary>Null when there is none of this name.</summary>
            public byte[] Stream(string name)
            {
                int i;
                if (!names.TryGetValue(name, out i)) return null;
                int s = BitConverter.ToInt32(list, 128 * i + 116), length = BitConverter.ToInt32(list, 128 * i + 120);
                byte[] all;
                if (length >= least) all = Chain(s, next);
                else
                {
                    MemoryStream to = new MemoryStream();
                    for (int n = 0; s >= 0 && s < nextSmall.Length && 64 * s < small.Length && n <= nextSmall.Length; n++) { to.Write(small, 64 * s, Math.Min(64, small.Length - 64 * s)); s = nextSmall[s]; }
                    all = to.ToArray();
                }
                if (length >= 0 && length < all.Length) Array.Resize(ref all, length);
                return all;
            }
        }

        // ---------- Excel 97 to 2003 ----------
        sealed class Sheets
        {
            readonly byte[] b;
            readonly bool exact;
            readonly List<string> texts = new List<string>(), formats = new List<string>();
            readonly Dictionary<int, string> own = new Dictionary<int, string>();
            readonly Encoding letters;                                          // before Excel 97 a letter was one byte
            readonly bool wide, days;

            int Short(int at) { return BitConverter.ToUInt16(b, at); }

            public Sheets(byte[] main, bool exact, List<Page> all)
            {
                b = main; this.exact = exact; letters = Encoding.Default;
                List<KeyValuePair<string, int>> sheets = new List<KeyValuePair<string, int>>();
                List<int> styles = new List<int>();
                for (int at = 0; at + 4 <= b.Length; )
                {
                    int id = Short(at), n = Short(at + 2), d = at + 4;
                    at = d + n;
                    if (id == 0x809 && d < 8) wide = Short(d) == 0x600;
                    else if (id == 0x2F) return;                                // a password
                    else if (id == 0x42) try { int page = Short(d); if (page != 1200) letters = Encoding.GetEncoding(page); } catch (Exception e) { if (!(e is ArgumentException || e is NotSupportedException)) throw; }
                    else if (id == 0x22) days = Short(d) == 1;
                    else if (id == 0x85 && (b[d + 4] & 3) == 0 && b[d + 5] == 0) sheets.Add(new KeyValuePair<string, int>(wide ? Letters(d + 8, b[d + 6], b[d + 7]) : letters.GetString(b, d + 7, b[d + 6]), BitConverter.ToInt32(b, d)));
                    else if (id == 0x41E) own[Short(d)] = wide ? Letters(d + 5, Short(d + 2), b[d + 4]) : letters.GetString(b, d + 3, b[d + 2]);
                    else if (id == 0xE0) styles.Add(Short(d + 2));
                    else if (id == 0xFC) at = Shared(d, n);
                    else if (id == 0x0A) break;
                }
                foreach (int s in styles) { string f; formats.Add(own.TryGetValue(s, out f) ? f : Figure.Built(s)); }
                foreach (KeyValuePair<string, int> s in sheets) { Page p = new Page(s.Key, Cells(s.Value)); if (p.Size > 0) all.Add(p); }
            }

            string Letters(int at, int count, int how) { return (how & 1) != 0 ? Encoding.Unicode.GetString(b, at, 2 * count) : Narrow(at, count); }
            string Narrow(int at, int count) { char[] c = new char[count]; for (int i = 0; i < count; i++) c[i] = (char)b[at + i]; return new string(c); }

            /// <summary>The texts of all sheets. They go on in the next record wherever one is full, and there each says anew how wide its letters are.</summary>
            int Shared(int d, int n)
            {
                int count = BitConverter.ToInt32(b, d + 4), at = d + 8, end = d + n;
                for (int k = 0; k < count; k++)
                {
                    if (at >= end && !On(ref at, ref end)) break;
                    int left = Short(at), how = b[at + 2], runs = 0, more = 0;
                    at += 3;
                    if ((how & 8) != 0) { runs = Short(at); at += 2; }
                    if ((how & 4) != 0) { more = BitConverter.ToInt32(b, at); at += 4; }
                    StringBuilder t = new StringBuilder(left);
                    while (left > 0)
                    {
                        if (at >= end) { if (!On(ref at, ref end)) break; how = b[at++]; }
                        int step = (how & 1) + 1, take = Math.Min(left, (end - at) / step);
                        if (take == 0) break;
                        t.Append(Letters(at, take, how)); at += take * step; left -= take;
                    }
                    for (int skip = 4 * runs + more; skip > 0; ) { if (at >= end && !On(ref at, ref end)) break; int s = Math.Min(skip, end - at); at += s; skip -= s; }
                    texts.Add(t.ToString());
                }
                return end;
            }

            bool On(ref int at, ref int end) { if (end + 4 > b.Length || Short(end) != 0x3C) return false; at = end + 4; end = at + Short(end + 2); return at < end; }

            List<string[]> Cells(int from)
            {
                Rows rows = new Rows();
                int row = 0, column = 0, style = 0, deep = 0;
                bool on = true;
                for (int at = from; at + 4 <= b.Length && on; )
                {
                    int id = Short(at), n = Short(at + 2), d = at + 4;
                    at = d + n;
                    if (id == 0x809) { deep++; continue; }
                    if (id == 0x0A) { if (--deep == 0) break; continue; }
                    if (deep > 1) continue;                                     // a chart that stands in the sheet
                    if (id == 0xE5) { rows.End(); for (int i = 0; i < Short(d); i++) rows.Merge(Short(d + 2 + 8 * i), Short(d + 6 + 8 * i), Short(d + 4 + 8 * i), Short(d + 8 + 8 * i)); continue; }
                    if (id == 0x207) { on = rows.Put(row, column, wide ? Letters(d + 3, Short(d), b[d + 2]) : letters.GetString(b, d + 2, Short(d))); continue; }        // what the formula before it shows
                    if (id != 0xFD && id != 0x204 && id != 0xD6 && id != 0x203 && id != 0x27E && id != 0xBD && id != 0x06 && id != 0x205) continue;
                    row = Short(d); column = Short(d + 2); style = Short(d + 4);
                    switch (id)
                    {
                        case 0xFD: int t = BitConverter.ToInt32(b, d + 6); on = rows.Put(row, column, t >= 0 && t < texts.Count ? texts[t] : ""); break;
                        case 0x204: case 0xD6: on = rows.Put(row, column, wide ? Letters(d + 9, Short(d + 6), b[d + 8]) : letters.GetString(b, d + 8, Short(d + 6))); break;
                        case 0x203: on = rows.Put(row, column, Number(BitConverter.ToDouble(b, d + 6), style)); break;
                        case 0x27E: on = rows.Put(row, column, Number(Short4(d + 6), style)); break;
                        case 0xBD: for (int i = 0; 6 * i + 6 < n; i++) on = rows.Put(row, column + i, Number(Short4(d + 6 + 6 * i), Short(d + 4 + 6 * i))); break;
                        case 0x205: if (b[d + 7] == 0) on = rows.Put(row, column, b[d + 6] == 1 ? "TRUE" : "FALSE"); break;
                        case 0x06:
                            if (Short(d + 12) != 0xFFFF) on = rows.Put(row, column, Number(BitConverter.ToDouble(b, d + 6), style));
                            else if (b[d + 6] == 1) on = rows.Put(row, column, b[d + 8] == 1 ? "TRUE" : "FALSE");
                            break;
                    }
                }
                rows.End();
                return rows.All;
            }

            string Number(double v, int style) { return Office.Number(v, style < formats.Count ? formats[style] : "General", days, exact); }

            /// <summary>A number in four bytes: a whole one, or the upper half of a long one, maybe a hundred times too large.</summary>
            double Short4(int at)
            {
                int k = BitConverter.ToInt32(b, at);
                double v = (k & 2) != 0 ? k >> 2 : BitConverter.ToDouble(BitConverter.GetBytes((long)(k & ~3) << 32), 0);
                return (k & 1) != 0 ? v / 100 : v;
            }
        }

        // ---------- Word 97 to 2003 ----------
        static void Text(byte[] main, Compound c, List<Page> all)
        {
            if (BitConverter.ToUInt16(main, 2) < 0xC1 || (main[11] & 1) != 0) return;       // older still, or with a password
            byte[] other = c.Stream((main[11] & 2) != 0 ? "1Table" : "0Table");
            int left = BitConverter.ToInt32(main, 0x4C), at = BitConverter.ToInt32(main, 0x1A2), end = at + BitConverter.ToInt32(main, 0x1A6);       // the length of the text, and where the list of its pieces is
            if (other == null) return;
            while (at < end && other[at] == 1) at += 3 + BitConverter.ToUInt16(other, at + 1);
            if (at >= end || other[at] != 2) return;
            int pieces = (BitConverter.ToInt32(other, at + 1) - 4) / 12;
            at += 5;
            Encoding narrow = Encoding.GetEncoding(1252);
            StringBuilder text = new StringBuilder();
            for (int i = 0; i < pieces && left > 0; i++)
            {
                int n = Math.Min(left, BitConverter.ToInt32(other, at + 4 * i + 4) - BitConverter.ToInt32(other, at + 4 * i)), from = BitConverter.ToInt32(other, at + 4 * (pieces + 1) + 8 * i + 2);
                bool one = (from & 0x40000000) != 0;
                text.Append(one ? narrow.GetString(main, (from & 0x3FFFFFFF) / 2, n) : Encoding.Unicode.GetString(main, from, 2 * n));
                left -= n;
            }
            string s = Regex.Replace(text.ToString(), "\x13[^\x13\x14\x15]*(?:\x13[^\x15]*\x15[^\x13\x14\x15]*)*\x14|\x13[^\x14\x15]*\x15|[\x01\x02\x05\x08\x14\x15\x1F]", "").Replace('\x1E', '-').Replace('\f', '\r');        // the codes of fields, and marks for pictures
            StringBuilder rest = new StringBuilder();
            List<string> cells = new List<string>();                            // of the table that is being read: a mark stands after each cell, and one more after each row
            string[] parts = s.Split('\a');
            for (int i = 0; i < parts.Length; i++)
            {
                string x = parts[i];
                int cut = i == parts.Length - 1 ? x.Length - 1 : cells.Count == 0 || parts[i - 1] == "" ? x.LastIndexOf('\r') : -1;
                if (cut >= 0 || i == parts.Length - 1) { Table(cells, all); cells.Clear(); rest.Append(x, 0, cut + 1).Append('\r'); }       // the table ended with the row before
                cells.Add(x.Substring(cut + 1).Trim('\r').Replace('\r', '\v'));
            }
            Office.Add(all, 0, rest.ToString());
        }

        static void Table(List<string> t, List<Page> all)
        {
            List<string[]> rows = new List<string[]>();
            for (int w = 1; w < 64 && rows.Count == 0; w++)                     // how many cells a row has
            {
                bool fits = t.Count % (w + 1) == 0;
                for (int i = w; i < t.Count && fits; i += w + 1) fits = t[i] == "";
                for (int i = 0; i < t.Count && fits; i += w + 1) rows.Add(t.GetRange(i, w).ToArray());
            }
            if (rows.Count == 0) for (int i = 0, z; i < t.Count; i = z + 1) { z = t.IndexOf("", i); if (z < 0) z = t.Count; rows.Add(t.GetRange(i, z - i).ToArray()); }       // not the same in all rows
            Page p = new Page("", rows);
            if (p.Size > 0) all.Add(p);
        }
    }
}
