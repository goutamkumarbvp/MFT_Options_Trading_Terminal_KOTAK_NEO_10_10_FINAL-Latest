// What a page looks like: the standard, with the same values as the Page Setter app, or a template of the user's own (Template.cs).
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
    /// <summary>How a paragraph looks, in the numbers of Word. Any: leave it as it is.</summary>
    sealed class Look
    {
        public const int Any = 9999999, Auto = -16777216;                       // Word's own numbers for "mixed" and for "automatic colour"
        public string Font = "", Hindi = "", Tabs = "";                         // Hindi: the font for Unicode Hindi, "" when Word should choose; Tabs: "place:alignment:leader ..."
        public double Size = 12, SizeBi = 12, Left, Right, First, Lines = 12, Above = Any, Inner = Any;        // Above: the space above the first line of a part of a letter, Inner: between its lines
        public int Rule = 5, Align = Any, Bold = Any, Italic = Any, Under = Any, Color = Any, LabelBold = Any, LabelUnder = Any;       // Label: the word "Subject:" in front

        public Look Copy() { return (Look)MemberwiseClone(); }
    }

    /// <summary>A page: its margins, and how each kind of text on it looks.</summary>
    abstract class Design
    {
        public double Top = 2.54, Bottom = 2.54, Left = 2.54, Right = 2.54;     // margins in cm
        public double Gap = 8;                                                  // after every paragraph, in pt
        public bool Headings = true, Numbers = true;                            // numbers: "Page 1 of 3", only where the footer is empty

        public const double Cm = 72 / 2.54;

        /// <summary>The paper upright, in pt; how far header and footer are from its edge, in cm.</summary>
        public virtual double Wide { get { return 595.3; } }
        public virtual double High { get { return 841.9; } }
        public virtual double Head { get { return Top / 2; } }
        public virtual double Foot { get { return Bottom / 2; } }

        /// <summary>The look of a title, h1, h2, h3, body, list, table, or of a part of a letter.</summary>
        public abstract Look Of(string role);

        /// <summary>The space between a paragraph and the next one.</summary>
        public virtual double Between(string role, string next) { return Gap; }

        /// <summary>A title or heading is larger than the text. Word keeps half points.</summary>
        protected static double Points(double size, string role)
        {
            double k = role == "title" ? 1.667 : role == "h1" ? 1.333 : role == "h2" ? 1.167 : 1;
            return Math.Round(size * k * 2) / 2;
        }

        // ---------- the file it is kept in: "name = value" ----------
        const BindingFlags fields = BindingFlags.Public | BindingFlags.Instance;

        protected static void Take(object o, string name, string value)
        {
            FieldInfo f = o.GetType().GetField(name, fields);
            if (f != null) try { f.SetValue(o, Convert.ChangeType(value, f.FieldType, CultureInfo.InvariantCulture)); } catch (FormatException) { } catch (OverflowException) { }
        }

        /// <summary>Takes all that these lines have for the fields of this.</summary>
        public static void Take(object o, string[] lines) { Each(lines, delegate(string name, string value) { Take(o, name, value); }); }

        public static void Write(StringBuilder b, string before, object o)
        {
            foreach (FieldInfo f in o.GetType().GetFields(fields)) if (!f.IsInitOnly) b.Append(before).Append(f.Name).Append(" = ").Append(Convert.ToString(f.GetValue(o), CultureInfo.InvariantCulture)).Append("\r\n");
        }

        protected delegate void Pair(string name, string value);

        protected static void Each(string[] lines, Pair each)
        {
            foreach (string line in lines) { int i = line.IndexOf('='); if (i > 0) each(line.Substring(0, i).Trim(), line.Substring(i + 1).Trim()); }
        }

        /// <summary>Margins that Word can use, and that the window can show.</summary>
        protected void Check(Design usual) { Check(ref Top, 0.5, 10, usual.Top); Check(ref Bottom, 0.5, 10, usual.Bottom); Check(ref Left, 0.5, 10, usual.Left); Check(ref Right, 0.5, 10, usual.Right); }

        protected static void Check(ref double v, double low, double high, double usual) { if (!(v >= low && v <= high)) v = usual; }     // also when it is not a number
    }

    /// <summary>The standard page, and all settings of the program: %LOCALAPPDATA%\PageSetter\settings.txt</summary>
    sealed class Standard : Design
    {
        public double Lines = 1.5, Size = 12;                                   // line spacing, text size
        public string Font = "Times New Roman";
        public bool Justify = true;
        public bool Auto = true, Proof = true;                                  // set by itself; look for mistakes by itself
        public string Ai = PageSetter.Ai.Gpt, AiName = "", AiLink = "";         // who answers /ai; the name and address of the user's own AI
        public string Model = "", GptModel = "";                                // the one of the AI on this computer, and of the user's ChatGPT account: "" for any
        public bool Offer = true;                                               // the small window offers to sign in with ChatGPT
        public string Template = "";                                            // the one chosen for new documents; "": this standard
        public string DriveFile = "";                                           // the name of the file in Google Drive with the data for tables, "" for any
        public string DriveFolder = "";                                         // where the files are that are looked through, "" for Google Drive, wherever that is on this computer
        public bool Popup = true;                                               // the small window for questions comes with every file
        public bool Share = true;                                               // what they have for a question goes to the AI with it

        static readonly string file = Path.Combine(Disk.Home, "settings.txt");

        public static Standard Load()
        {
            Standard s = new Standard(), d = new Standard();
            Take(s, Disk.Read(file));
            s.Check(d);
            Check(ref s.Gap, 0, 72, d.Gap); Check(ref s.Lines, 0.8, 4, d.Lines); Check(ref s.Size, 6, 40, d.Size);
            return s;
        }

        public bool Save()
        {
            StringBuilder b = new StringBuilder();
            Write(b, "", this);
            return Disk.Write(file, b.ToString());
        }

        /// <summary>To change one: another thread may be using this.</summary>
        public Standard Copy() { return (Standard)MemberwiseClone(); }

        /// <summary>The text size for a title, h1, h2, or anything else.</summary>
        public double Points(string role) { return Points(Size, role); }

        /// <summary>A letter is text like any other here. Its parts are asked for only when the document had a template before: what that made special goes.</summary>
        public override Look Of(string role)
        {
            Look k = new Look();
            bool head = Plan.Head(role), part = Letter.Is(role);
            k.Font = Font; k.Hindi = Fonts.Hindi; k.Size = k.SizeBi = Points(role); k.Lines = 12 * Lines;
            k.Align = role == "title" ? 1 : Justify && !head ? 3 : 0;
            if (head) { k.Bold = -1; k.Color = Look.Auto; }
            if (part) { k.Bold = k.Italic = k.Under = k.LabelBold = k.LabelUnder = 0; k.Color = Look.Auto; }
            return k;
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

        /// <summary>In the place of a name: there are several fonts, all of them ordinary ones.</summary>
        public const string Several = "*";

        public static bool Common(string name) { return name != "" && common.Contains("|" + name.ToLowerInvariant() + "|"); }

        public static bool OldHindi(string name) { return Regex.IsMatch(name, "kruti|devlys|chanakya|shusha|shivaji|krishna|aps-|agra|amar ujala|bhaskar", RegexOptions.IgnoreCase); }

        /// <summary>"kruti" for Kruti Dev 010 and its like: fonts of one family draw the same letters.</summary>
        public static string Family(string name) { return Regex.Match(name, "^[A-Za-z]*").Value.ToLowerInvariant(); }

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
            return name == Several || Common(name) || name != "" && !Foreign(name) && n[0] > 0 && n[0] * 25 >= n[1];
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

    /// <summary>What each paragraph is: title, h1-h3, body, list, table, toc, or drop for an empty one used as spacing.</summary>
    static class Plan
    {
        const RegexOptions I = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
        static readonly Regex num = new Regex(@"^(\d{1,2})[.)]\s+\S"), dec = new Regex(@"^(\d{1,2}(?:\.\d{1,2}){1,3})\.?\s+\S"), end = new Regex(@"[.!?;,:।]$");
        static readonly Regex chapter = new Regex(@"^(chapter|section|part|unit|module|appendix|annexure)\s*[-–:]?\s*(\d+|[ivxlc]+|[a-z])\b|^(अध्याय|भाग|खंड|परिशिष्ट)\s*[-–:]?\s*\d+", I);
        static readonly Regex letter = new Regex(@"^(to|from|dear|date|ref|subject|sub|respected|yours|regards|thank|sir|madam)\b|^(सेवा में|दिनांक|विषय|महोदय|प्रिय)", I);
        static readonly Regex capital = new Regex("[A-Z]{3}");

        public static bool Head(string role) { return role == "title" || role[0] == 'h'; }

        /// <summary>The same roles, with the parts of a letter in the place of plain text.</summary>
        /// <param name="parts">Of these paragraphs and of what stands above and below them.</param>
        /// <param name="above">How many of them are above.</param>
        public static string[] Letter(string[] roles, string[] parts, int above)
        {
            for (int i = 0; i < roles.Length; i++) if (parts[above + i] != "" && roles[i] != "table" && roles[i] != "toc" && roles[i] != "drop") roles[i] = parts[above + i];
            return roles;
        }

        /// <summary>Whether a plain line is a heading, judged by itself and the text after it.</summary>
        public static string Guess(Para p, string next, bool intoTable, bool first)
        {
            string t = p.Text.Trim();
            next = next.Trim();
            bool small = t.Length <= 80 && t.Split((char[])null, StringSplitOptions.RemoveEmptyEntries).Length <= 12 && t.IndexOf('\n') < 0 && !end.IsMatch(t);
            if (t == "" || !small || letter.IsMatch(t) || next == "" && !intoTable) return "body";
            Match d = dec.Match(t);
            if (d.Success) return d.Groups[1].Value.Split('.').Length > 2 ? "h3" : "h2";
            if (num.IsMatch(t)) return next.Length > 80 && !num.IsMatch(next) || dec.IsMatch(next) ? "h1" : "body";
            if (chapter.IsMatch(t)) return "h1";
            if (first && (next.Length > 80 || num.IsMatch(next) || chapter.IsMatch(next))) return "title";
            if (capital.IsMatch(t) && t == t.ToUpperInvariant()) return "h1";
            return p.Bold ? "h2" : "body";
        }

        /// <param name="top">The first paragraph is the first of the document, so it can be the title.</param>
        /// <param name="level">These paragraphs stand on their own, so their highest heading is level 1.</param>
        /// <param name="bare">The headings in it have just come from the AI: before, it had none. So its own are looked for as well.</param>
        public static string[] Roles(List<Para> ps, bool find, bool top, bool level, bool bare)
        {
            string[] roles = new string[ps.Count];
            foreach (Para p in ps) if (!bare && p.Role.StartsWith("h")) find = false;      // the document has headings of its own
            string next = "";
            string[] after = new string[ps.Count];
            int first = -1;
            for (int i = ps.Count - 1; i >= 0; i--) { after[i] = next; if (!ps[i].Table && ps[i].Text.Trim() != "") { next = ps[i].Text; first = i; } }
            bool one = false;
            for (int i = 0; i < ps.Count; i++)
            {
                Para p = ps[i];
                bool behind = i + 1 < ps.Count && ps[i + 1].Table;
                if (p.Table) roles[i] = "table";
                else if (p.Toc) roles[i] = "toc";
                else if (p.Text.Trim() == "") roles[i] = p.Keep || ps.Count == 1 ? "body" : "drop";      // alone: made above the first line, to write there
                else if (p.Role != "") roles[i] = p.Role;
                else if (p.List) roles[i] = "list";
                else roles[i] = find && !Fonts.OldHindi(p.Font) ? Guess(p, after[i], behind, top && i == first) : "body";
                one |= roles[i] == "h1";
            }
            if (find && !one && level)
                for (int i = 0; i < roles.Length; i++) roles[i] = roles[i] == "h2" ? "h1" : roles[i] == "h3" ? "h2" : roles[i];
            return roles;
        }
    }
}
