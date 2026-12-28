// How Excel shows a number or a date: by the format that the file has for the cell.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    static class Figure
    {
        /// <summary>A piece of a format. Kind: t text, y m d h s a part of a date, n minutes, a AM or PM, # a digit, u General, @ the value itself, E the power of ten, else the sign itself.</summary>
        struct Piece
        {
            public char Kind; public string Text; public int Size; public bool Long;       // Long: [h], all hours and not only those of the day
            public Piece(char kind, string text) { Kind = kind; Text = text; Size = text.Length; Long = false; }
        }

        /// <summary>What a format has for numbers above 0, below 0, for 0 and for text.</summary>
        sealed class Part { public readonly List<Piece> All = new List<Piece>(); public char Kind; public string Sign; public double Than; }

        static readonly Regex pieces = new Regex("\"([^\"]*)\"|\\\\([\\s\\S])|_[\\s\\S]|\\*[\\s\\S]|\\[(<=|>=|<>|<|>|=)(-?[\\d.]+)\\]|\\[\\$([^\\]-]*)(?:-[^\\]]*)?\\]|\\[(h+|m+|s+)\\]|\\[[^\\]]*\\]|(General)|(AM/PM|A/P)|(E[+-])|(y+|m+|d+|h+|s+)|([0#?])|([.,%/@])|([\\s\\S])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        static readonly Dictionary<string, List<Part>> known = new Dictionary<string, List<Part>>();
        static readonly string[] months = CultureInfo.InvariantCulture.DateTimeFormat.MonthNames, days = CultureInfo.InvariantCulture.DateTimeFormat.DayNames;

        /// <summary>The formats that a file names by their number only. Where Excel follows Windows, so does this.</summary>
        public static string Built(int id)
        {
            string date = DateTimeFormatInfo.CurrentInfo.ShortDatePattern.ToLowerInvariant(), money = "\"" + NumberFormatInfo.CurrentInfo.CurrencySymbol + "\" ";
            switch (id)
            {
                case 1: return "0"; case 2: return "0.00"; case 3: return "#,##0"; case 4: return "#,##0.00";
                case 5: case 6: case 42: return money + "#,##0;-" + money + "#,##0"; case 7: case 8: case 44: return money + "#,##0.00;-" + money + "#,##0.00";
                case 9: return "0%"; case 10: return "0.00%"; case 11: return "0.00E+00";
                case 14: return date; case 15: return "d-mmm-yy"; case 16: return "d-mmm"; case 17: return "mmm-yy";
                case 18: return "h:mm AM/PM"; case 19: return "h:mm:ss AM/PM"; case 20: return "h:mm"; case 21: return "h:mm:ss"; case 22: return date + " h:mm";
                case 37: case 38: return "#,##0;(#,##0)"; case 39: case 40: return "#,##0.00;(#,##0.00)"; case 41: return "#,##0;-#,##0;\"-\""; case 43: return "#,##0.00;-#,##0.00;\"-\"";
                case 45: return "mm:ss"; case 46: return "[h]:mm:ss"; case 47: return "mm:ss"; case 48: return "##0.0E+0"; case 49: return "@";
            }
            return "General";
        }

        static List<Part> Parts(string format)
        {
            List<Part> all;
            lock (known) if (known.TryGetValue(format, out all)) return all;
            all = new List<Part>();
            Part part = new Part();
            foreach (Match m in pieces.Matches(format))
            {
                GroupCollection g = m.Groups;
                if (g[13].Value == ";") { all.Add(part); part = new Part(); continue; }
                Piece p = new Piece('t', g[1].Success ? g[1].Value : g[2].Success ? g[2].Value : g[5].Success ? g[5].Value : g[13].Success ? g[13].Value : m.Value[0] == '_' ? " " : "");
                if (g[3].Success) { part.Sign = g[3].Value; double.TryParse(g[4].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out part.Than); }
                else if (g[6].Success) { p = new Piece(char.ToLowerInvariant(g[6].Value[0]), g[6].Value); p.Long = true; part.Kind = 'd'; }
                else if (g[7].Success) { p = new Piece('u', ""); if (part.Kind == 0) part.Kind = 'u'; }
                else if (g[8].Success) { p = new Piece('a', g[8].Value); part.Kind = 'd'; }
                else if (g[9].Success) p = new Piece('E', g[9].Value);
                else if (g[10].Success) { p = new Piece(char.ToLowerInvariant(g[10].Value[0]), g[10].Value); part.Kind = 'd'; }
                else if (g[11].Success) { p = new Piece('#', g[11].Value); if (part.Kind == 0) part.Kind = '#'; }
                else if (g[12].Success) { p = new Piece(g[12].Value[0], g[12].Value); if (part.Kind == 0 && p.Kind == '@') part.Kind = '@'; }
                part.All.Add(p);
            }
            all.Add(part);
            foreach (Part x in all)
                for (int i = 0; i < x.All.Count && x.Kind == 'd'; i++)          // m: minutes beside hours or seconds, else a month
                    if (x.All[i].Kind == 'm' && !x.All[i].Long && (Near(x.All, i, -1) == 'h' || Near(x.All, i, 1) == 's')) { Piece p = x.All[i]; p.Kind = 'n'; x.All[i] = p; }
            lock (known) { if (known.Count > 500) known.Clear(); known[format] = all; }
            return all;
        }

        static char Near(List<Piece> all, int i, int by) { for (i += by; i >= 0 && i < all.Count; i += by) if ("ymdhsn".IndexOf(all[i].Kind) >= 0) return all[i].Kind; return ' '; }

        /// <summary>A number with all its digits: an ID must not become 1.1E+11.</summary>
        public static string Plain(double v) { return Math.Abs(v) < 1e28 ? ((decimal)v).ToString("0.###############", CultureInfo.InvariantCulture) : v.ToString("R", CultureInfo.InvariantCulture); }

        /// <summary>The number as this format shows it.</summary>
        /// <param name="old">Days are counted from 1904, as once on the Mac.</param>
        public static string Show(double v, string format, bool old)
        {
            List<Part> all = Parts(format);
            Part p = null;
            bool minus = v < 0;
            if (all.Exists(delegate(Part x) { return x.Sign != null; })) p = all.Find(delegate(Part x) { return Is(v, x); }) ?? all[all.Count - 1];
            else if (v < 0 && all.Count > 1) { p = all[1]; minus = false; }
            else p = v == 0 && all.Count > 2 ? all[2] : all[0];
            double a = Math.Abs(v);
            if (p.Kind == 'd') return v < 0 || v > 2958465 ? Plain(v) : Moment(old ? v + 1462 : v, p.All);
            StringBuilder b = new StringBuilder();
            if (p.Kind == '#') { string s = p.All.Exists(delegate(Piece x) { return x.Kind == '/'; }) ? General(a) : Number(a, p.All); return (minus && s.IndexOfAny("123456789".ToCharArray()) >= 0 ? "-" : "") + s; }
            foreach (Piece x in p.All) b.Append(x.Kind == 'u' ? General(a) : x.Kind == '@' ? Plain(a) : x.Kind == 't' ? x.Text : "");
            return (minus && p.Kind != 0 ? "-" : "") + b;
        }

        static bool Is(double v, Part x)
        {
            switch (x.Sign) { case null: return true; case "<": return v < x.Than; case ">": return v > x.Than; case "=": return v == x.Than; case "<=": return v <= x.Than; case ">=": return v >= x.Than; default: return v != x.Than; }
        }

        /// <summary>Without a format: a whole number in full, any other with ten digits.</summary>
        static string General(double a)
        {
            if (a >= 1e15 || a == Math.Floor(a)) return Plain(a);
            decimal d = (decimal)a;
            return decimal.Round(d, Math.Max(0, 10 - Math.Floor(d).ToString(CultureInfo.InvariantCulture).Length), MidpointRounding.AwayFromZero).ToString("0.##########", CultureInfo.InvariantCulture);
        }

        static string Number(double v, List<Piece> all)
        {
            if (v >= 1e20) return Plain(v);
            int dot = all.FindIndex(delegate(Piece x) { return x.Kind == '.'; }), power = all.FindIndex(delegate(Piece x) { return x.Kind == 'E'; }), end = power < 0 ? all.Count : power, last = -1, first = -1, before = 0, after = 0;
            for (int i = 0; i < end; i++) if (all[i].Kind == '#') { last = i; if (dot >= 0 && i > dot) after++; else { before++; if (first < 0) first = i; } }
            bool group = false;
            decimal n = (decimal)v;
            for (int i = 0; i < all.Count; i++)
                if (all[i].Kind == '%') n *= 100;
                else if (all[i].Kind == ',') { if (i > last) n /= 1000; else if (i > first && first >= 0 && (dot < 0 || i < dot)) group = true; }
            int e = 0;
            if (power >= 0 && n != 0)
            {
                int step = Math.Max(1, before);
                e = (int)Math.Floor(Math.Log10((double)n)); e = (int)Math.Floor((double)e / step) * step;
                n /= (decimal)Math.Pow(10, e);
                if (decimal.Round(n, after, MidpointRounding.AwayFromZero) >= (decimal)Math.Pow(10, step)) { n /= (decimal)Math.Pow(10, step); e += step; }
            }
            string[] s = decimal.Round(n, after, MidpointRounding.AwayFromZero).ToString("F" + after, CultureInfo.InvariantCulture).Split('.');
            string whole = s[0] == "0" ? "" : s[0], rest = s.Length > 1 ? s[1] : "";

            Dictionary<int, string> at = new Dictionary<int, string>();         // what stands at each place for a digit; the first one takes all that are left
            for (int i = (dot < 0 ? end : Math.Min(dot, end)) - 1; i >= 0; i--)
            {
                if (all[i].Kind != '#') continue;
                string d = i == first ? whole : whole == "" ? "" : whole.Substring(whole.Length - 1);
                whole = i == first || whole == "" ? "" : whole.Substring(0, whole.Length - 1);
                at[i] = d != "" ? d : all[i].Text == "0" ? "0" : "";
            }
            for (int i = end - 1, k = rest.Length - 1; i > dot && dot >= 0; i--)
            {
                if (all[i].Kind != '#') continue;
                if (rest[k] == '0' && all[i].Text != "0" && k == rest.Length - 1) rest = rest.Substring(0, k); else at[i] = rest[k].ToString();
                k--;
            }
            StringBuilder b = new StringBuilder(), digits = new StringBuilder();
            for (int i = 0; i < all.Count; i++)
            {
                string d;
                char kind = all[i].Kind;
                if (kind == '#' && i < end) { if (!at.TryGetValue(i, out d)) d = ""; if (group && (dot < 0 || i < dot)) { digits.Append(d); if (Next(all, i, end, dot) < 0) b.Append(Grouped(digits.ToString())); } else b.Append(d); }
                else if (kind == '#') { if (all[i - 1].Kind == 'E') b.Append(Math.Abs(e).ToString("D" + (all.Count - i), CultureInfo.InvariantCulture)); }
                else if (kind == 'E') b.Append('E').Append(e < 0 ? "-" : all[i].Text[1] == '+' ? "+" : "");
                else if (kind == 't' || kind == '.' || kind == '%') b.Append(all[i].Text);
            }
            return b.ToString();
        }

        static int Next(List<Piece> all, int i, int end, int dot) { for (i++; i < end && (dot < 0 || i < dot); i++) if (all[i].Kind == '#') return i; return -1; }

        /// <summary>1,35,400 or 135,400: as it is set in Windows.</summary>
        static string Grouped(string digits)
        {
            int[] sizes = NumberFormatInfo.CurrentInfo.NumberGroupSizes;
            StringBuilder b = new StringBuilder(digits);
            for (int at = digits.Length, i = 0; sizes.Length > 0; i++) { int n = sizes[Math.Min(i, sizes.Length - 1)]; at -= n; if (n == 0 || at <= 0) break; b.Insert(at, ','); }
            return b.ToString();
        }

        static string Moment(double v, List<Piece> all)
        {
            long seconds = (long)Math.Round(v * 86400);
            int day = (int)(seconds / 86400), sec = (int)(seconds % 86400), h = sec / 3600;
            bool noon = all.Exists(delegate(Piece x) { return x.Kind == 'a'; });
            DateTime t = new DateTime(1899, 12, 30).AddDays(day < 60 ? day + 1 : day);        // Excel counts a 29th of February in 1900
            StringBuilder b = new StringBuilder();
            foreach (Piece p in all)
            {
                string two = p.Size > 1 ? "00" : "0";
                if (p.Long) { b.Append((seconds / (p.Kind == 'h' ? 3600 : p.Kind == 'm' ? 60 : 1)).ToString(two)); continue; }
                switch (p.Kind)
                {
                    case 'y': b.Append(p.Size > 2 ? t.Year.ToString("0000") : (t.Year % 100).ToString("00")); break;
                    case 'm': b.Append(p.Size > 4 ? months[t.Month - 1].Substring(0, 1) : p.Size == 4 ? months[t.Month - 1] : p.Size == 3 ? months[t.Month - 1].Substring(0, 3) : t.Month.ToString(two)); break;
                    case 'd': b.Append(p.Size > 3 ? days[(int)t.DayOfWeek] : p.Size == 3 ? days[(int)t.DayOfWeek].Substring(0, 3) : t.Day.ToString(two)); break;
                    case 'h': b.Append((noon ? (h + 11) % 12 + 1 : h).ToString(two)); break;
                    case 'n': b.Append((sec / 60 % 60).ToString(two)); break;
                    case 's': b.Append((sec % 60).ToString(two)); break;
                    case 'a': b.Append(p.Size > 3 ? h < 12 ? "AM" : "PM" : h < 12 ? "A" : "P"); break;
                    case 't': case '/': case ',': b.Append(p.Text); break;
                }
            }
            return b.ToString().TrimEnd();
        }

        // ---------- for a cell of Excel that gets the number itself ----------
        const char mark = '\x01';

        /// <summary>The number, its format and how it is shown, in one text.</summary>
        public static string Pack(double v, string format, string shown) { return mark + v.ToString("R", CultureInfo.InvariantCulture) + mark + format + mark + shown; }

        /// <summary>Null when it is only a text.</summary>
        public static string[] Open(string s) { return s != "" && s[0] == mark ? s.Substring(1).Split(new char[] { mark }, 3) : null; }

        /// <summary>What the user sees of it.</summary>
        public static string Shown(string s) { string[] p = Open(s); return p == null ? s : p[2]; }
    }
}
