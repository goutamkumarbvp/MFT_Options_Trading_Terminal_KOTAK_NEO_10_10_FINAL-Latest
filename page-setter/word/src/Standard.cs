// The page standard: the same values as the Page Setter app, kept in %LOCALAPPDATA%\PageSetter\settings.txt
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    sealed class Standard
    {
        public double Top = 2.54, Bottom = 2.54, Left = 2.54, Right = 2.54;     // margins in cm
        public double Gap = 8, Lines = 1.5, Size = 12;                          // after every paragraph (pt), line spacing, text size
        public string Font = "Times New Roman";
        public bool Justify = true, Headings = true, Numbers = true;            // numbers: "Page 1 of 3", only where the footer is empty
        public bool Auto = true, Proof = true;                                  // set by itself; look for mistakes by itself
        public string Ai = PageSetter.Ai.Gpt, AiName = "", AiLink = "";         // who answers /ai; the name and address of the user's own AI

        public const double Cm = 72 / 2.54;
        public static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PageSetter");
        static readonly string file = Path.Combine(Home, "settings.txt");

        public static Standard Load()
        {
            Standard s = new Standard();
            if (!File.Exists(file)) return s;
            foreach (string line in File.ReadAllLines(file))
            {
                int i = line.IndexOf('=');
                FieldInfo f = i < 1 ? null : typeof(Standard).GetField(line.Substring(0, i).Trim(), BindingFlags.Public | BindingFlags.Instance);
                if (f == null) continue;
                try { f.SetValue(s, Convert.ChangeType(line.Substring(i + 1).Trim(), f.FieldType, CultureInfo.InvariantCulture)); } catch (FormatException) { }
            }
            Standard d = new Standard();
            Check(ref s.Top, 0.5, 10, d.Top); Check(ref s.Bottom, 0.5, 10, d.Bottom); Check(ref s.Left, 0.5, 10, d.Left); Check(ref s.Right, 0.5, 10, d.Right);
            Check(ref s.Gap, 0, 72, d.Gap); Check(ref s.Lines, 0.8, 4, d.Lines); Check(ref s.Size, 6, 40, d.Size);
            return s;
        }

        static void Check(ref double v, double low, double high, double usual) { if (!(v >= low && v <= high)) v = usual; }     // also when it is not a number

        public void Save()
        {
            Directory.CreateDirectory(Home);
            StringBuilder b = new StringBuilder();
            foreach (FieldInfo f in typeof(Standard).GetFields(BindingFlags.Public | BindingFlags.Instance))
                b.Append(f.Name).Append(" = ").Append(Convert.ToString(f.GetValue(this), CultureInfo.InvariantCulture)).Append("\r\n");
            File.WriteAllText(file, b.ToString(), Encoding.UTF8);
        }

        /// <summary>The text size for a title, h1, h2, or anything else.</summary>
        public double Points(string role)
        {
            double k = role == "title" ? 1.667 : role == "h1" ? 1.333 : role == "h2" ? 1.167 : 1;
            return Math.Round(Size * k * 2) / 2;                                // Word keeps half points
        }
    }

    static class Fonts
    {
        // Only ordinary text fonts are replaced. Kruti Dev, DevLys, Chanakya and other old Hindi fonts draw Hindi letters
        // in place of English ones, so in another font the same text would be nonsense. Symbol fonts are alike.
        const string common = "|times new roman|times|calibri|calibri light|cambria|arial|arial narrow|arial unicode ms|helvetica|helvetica neue|verdana|tahoma|georgia|garamond|trebuchet ms|" +
            "segoe ui|segoe ui semibold|aptos|aptos display|candara|constantia|corbel|book antiqua|bookman old style|century|century gothic|century schoolbook|palatino linotype|" +
            "franklin gothic book|lucida sans|lucida sans unicode|microsoft sans serif|ms sans serif|roboto|open sans|lato|noto sans|noto serif|inter|liberation serif|liberation sans|mangal|nirmala ui|" +
            "aptos narrow|aptos light|aptos semibold|aptos extrabold|aptos black|aptos serif|bierstadt|grandview|seaford|skeena|tenorite|" +
            "comic sans ms|arial black|impact|rockwell|gill sans mt|tw cen mt|segoe ui light|poppins|montserrat|nunito|raleway|google sans|kokila|utsaah|aparajita|noto sans devanagari|";
        static string hindi;

        static bool Common(string name) { return name != "" && common.Contains("|" + name.ToLowerInvariant() + "|"); }

        public static bool OldHindi(string name) { return Regex.IsMatch(name, "kruti|devlys|chanakya|shusha|shivaji|krishna|aps-|agra|amar ujala|bhaskar", RegexOptions.IgnoreCase); }

        static readonly Regex words = new Regex(@"\b(the|and|of|to|in|is|for|with|on|are|hai|hain|ka|ki|ke|ko|se|me|aur|par|nahi|kya)\b|[\u0900-\u0DFF]", RegexOptions.IgnoreCase);

        static readonly Regex special = new Regex("symbol|dings|emoji|math|mt extra|consolas|courier|console|mono|menlo|barcode", RegexOptions.IgnoreCase);

        /// <summary>A font in which the letters are not words: old Hindi, symbols, computer code.</summary>
        public static bool Foreign(string name) { return OldHindi(name) || special.IsMatch(name); }

        /// <summary>Counts, in n, the letters that read as words in text, and the words there are.</summary>
        public static void Count(string text, int[] n)
        {
            n[0] += words.Matches(text).Count;
            n[1] += text.Split((char[])null, StringSplitOptions.RemoveEmptyEntries).Length;
        }

        /// <summary>Whether text in this font reads the same in the standard font: the letters themselves are words. In an old Hindi font only a few are, by chance.</summary>
        public static bool Replaceable(string name, int[] n)
        {
            return Common(name) || name != "" && !Foreign(name) && n[0] > 0 && n[0] * 25 >= n[1];
        }

        /// <summary>The font on this computer for Unicode Hindi, or "" when Word should choose.</summary>
        public static string Hindi
        {
            get
            {
                if (hindi != null) return hindi;
                hindi = "";
                using (InstalledFontCollection all = new InstalledFontCollection())
                    foreach (string want in new string[] { "Mangal", "Nirmala UI", "Arial Unicode MS" })
                        foreach (FontFamily f in all.Families)
                            if (hindi == "" && f.Name == want) hindi = want;
                return hindi;
            }
        }
    }

    /// <summary>A paragraph as Word has it.</summary>
    sealed class Para
    {
        public W P;
        public int Start, End, Align;
        public string Text = "", Font = "", Role = "";                          // role: title, h1, h2, h3 when Word already says so
        public bool List, Table, Toc, Bold, Keep;                               // toc: a line of the table of contents; keep: empty, but holds a picture, break or field
    }

    /// <summary>What each paragraph is: title, h1-h3, body, list, table, toc, or drop for an empty one used as spacing.</summary>
    static class Plan
    {
        const RegexOptions I = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
        static readonly Regex num = new Regex(@"^(\d{1,2})[.)]\s+\S"), dec = new Regex(@"^(\d{1,2}(?:\.\d{1,2}){1,3})\.?\s+\S"), end = new Regex(@"[.!?;,:।]$");
        static readonly Regex chapter = new Regex(@"^(chapter|section|part|unit|module|appendix|annexure)\s*[-–:]?\s*(\d+|[ivxlc]+|[a-z])\b|^(अध्याय|भाग|खंड|परिशिष्ट)\s*[-–:]?\s*\d+", I);
        static readonly Regex letter = new Regex(@"^(to|from|dear|date|ref|subject|sub|respected|yours|regards|thank|sir|madam)\b|^(सेवा में|दिनांक|विषय|महोदय|प्रिय)", I);
        static readonly Regex capital = new Regex("[A-Z]{3}");

        /// <summary>Whether a plain line is a heading, judged by itself and the text after it.</summary>
        public static string Guess(string t, string next, bool intoTable, bool first, bool bold)
        {
            t = t.Trim(); next = next.Trim();
            bool small = t.Length <= 80 && t.Split((char[])null, StringSplitOptions.RemoveEmptyEntries).Length <= 12 && t.IndexOf('\n') < 0 && !end.IsMatch(t);
            if (t == "" || !small || letter.IsMatch(t) || next == "" && !intoTable) return "body";
            Match d = dec.Match(t);
            if (d.Success) return d.Groups[1].Value.Split('.').Length > 2 ? "h3" : "h2";
            if (num.IsMatch(t)) return next.Length > 80 && !num.IsMatch(next) || dec.IsMatch(next) ? "h1" : "body";
            if (chapter.IsMatch(t)) return "h1";
            if (first && (next.Length > 80 || num.IsMatch(next) || chapter.IsMatch(next))) return "title";
            if (capital.IsMatch(t) && t == t.ToUpperInvariant()) return "h1";
            return bold ? "h2" : "body";
        }

        /// <param name="top">The first paragraph is the first of the document, so it can be the title.</param>
        /// <param name="level">These paragraphs stand on their own, so their highest heading is level 1.</param>
        public static string[] Roles(List<Para> ps, bool find, bool top, bool level)
        {
            string[] roles = new string[ps.Count];
            foreach (Para p in ps) if (p.Role.StartsWith("h")) find = false;      // the document has headings of its own
            string next = "";
            string[] after = new string[ps.Count];
            int first = -1;
            for (int i = ps.Count - 1; i >= 0; i--) { after[i] = next; if (!ps[i].Table && ps[i].Text.Trim() != "") { next = ps[i].Text; first = i; } }
            bool one = false;
            for (int i = 0; i < ps.Count; i++)
            {
                Para p = ps[i];
                bool before = i > 0 && ps[i - 1].Table, behind = i + 1 < ps.Count && ps[i + 1].Table;
                if (p.Table) roles[i] = "table";
                else if (p.Toc) roles[i] = "toc";
                else if (p.Text.Trim() == "") roles[i] = p.Keep || before && behind || i == ps.Count - 1 && (i == 0 || before) ? "body" : "drop";   // Word needs one after a table
                else if (p.Role != "") roles[i] = p.Role;
                else if (p.List) roles[i] = "list";
                else roles[i] = find && !Fonts.OldHindi(p.Font) ? Guess(p.Text, after[i], behind, top && i == first, p.Bold) : "body";
                one |= roles[i] == "h1";
            }
            if (find && !one && level)
                for (int i = 0; i < roles.Length; i++) roles[i] = roles[i] == "h2" ? "h1" : roles[i] == "h3" ? "h2" : roles[i];
            return roles;
        }
    }
}
