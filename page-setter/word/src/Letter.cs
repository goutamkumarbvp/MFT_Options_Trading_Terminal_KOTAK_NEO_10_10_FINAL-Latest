// The parts of a letter: date, address, subject, greeting, closing... Each begins with a line that is known by its first words, in English, Hindi or Hinglish.
using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace PageSetter
{
    static class Letter
    {
        const RegexOptions I = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
        const string E = @"(?![\p{L}\p{M}])", Alone = E + @"\s*(?:$|[^\p{L}\p{M}\s])";  // the word ends there; and no other word follows it
        const string Month = @"(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)";

        // The odd ones among the words are Hindi in Kruti Dev and its like, which draw Hindi letters in place of English ones: "lsok esa" is "सेवा में".
        static readonly Regex date = new Regex(@"^(?:date|dated|dt|dinaa?nk|taa?rikh|दिनांक|दिनाँक|दिनाङ्क|तिथि|तारीख|तारीख़|fnukad)" + Alone +
            @"|^(?:\d{1,2}(?:st|nd|rd|th)?[\s.,/-]*" + Month + @"[\s.,/'-]*\d{2,4}|" + Month + @"\s*\d{1,2}(?:st|nd|rd|th)?,?\s*\d{4}|\d{1,4}[./-]\d{1,2}[./-]\d{1,4})\W*$", I);
        static readonly Regex reference = new Regex(@"^(?:(?:our |your )?ref(?:erence)?(?:\.?\s?(?:no|number))?|(?:letter|memo|file|order|circular|notice|[fl]\.?|d\.?\s?o\.?(?:\s?letter)?)\s?(?:no|number)|पत्रांक|पत्र संख्या|पत्र क्रमांक|संदर्भ|सन्दर्भ|क्रमांक|patrank|i=kad|lanHkZ)" + Alone + @"|^no\.?\s*[:–-]?\s*\S*\d", I);
        static readonly Regex from = new Regex(@"^(?:from|sender|प्रेषक|प्रेषिका|preshak|izs""kd)" + Alone, I);
        static readonly Regex to = new Regex("^(?:to|सेवा में|सेवा मे|सेवामें|प्रति|se[wv]a mei?n?|prati|lsok esa|izfr)" + Alone + @"|^(?:recipient|addressee)" + E + @"|^to (?:the|shri|sri|smt|mr|mrs|ms|miss|dr|prof|m/s|all)\b.{0,50}$", I);
        static readonly Regex subject = new Regex(@"^(?:subject|विषय|vishaya?|fo""k;)" + Alone + @"|^(?:sub|subj|re)\s*(?:$|[.:]|[–—-](?:\s|$|[–—:-]))", I);
        static readonly Regex greeting = new Regex(@"^(?:(?:dear|respected|आदरणीया?|प्रिय|मान्यवर|महोदया?|महाशया?|mahoda?ya?|mahashaya?|aa?da?rniya|salutation|egksn;k?|vknj\.kh;|fiz;)" + E + @"|(?:sirs?|madam|ma'?am|gentlemen)" + E + @"\s*(?:$|[,/!.:;–-]|or\b|and\b)" +
            @"|(?:hon'?ble|honou?rable|माननीया?|श्रीमान्?)\s+(?:sir|madam|महोदया?|जी)" + E + ").{0,45}$", I);
        static readonly Regex closing = new Regex(@"^(?:yours|your'?s? (?:faithful|sincere|obedient|loving|affectionate|truly)|sincerely|faithfully|truly|cordially|respectfully|(?:(?:with|best|kind|warm|warmest|many)\s+)*(?:regards(?!\s+to\b)|wishes|thanks)|thanking you|thank you|" +
            "Hkonh;k?|vkidk|vkidh|izkFkhZ|fuosnd|भवदीया?|आपका|आपकी|आपके|प्रार्थी|प्रार्थिनी|प्रार्थीगण|निवेदक|निवेदिका|विनीता?|सधन्यवाद|धन्यवाद|bhava?diya|aa?pka|aa?pki|prarthi|nivedak|(?:sa)?dhanya[wv]aa?d)", I);
        static readonly Regex firm = new Regex(@"^(?:For|FOR|for)(?: and on behalf of)?(?: (?:[A-Z][\w.&'’/-]*,?|&|and|of|the)){1,9}\s*$|^कृते\s.{2,60}$");      // "For ABC Private Limited,"
        static readonly Regex copy = new Regex(@"^(?:encl|enclosures?|enclosed|attachments?|cc|c\.\s?c|cop(?:y|ies) to|संलग्न|संलग्नक|प्रतिलिपि|sanlagna?|pratilipi|layXud|izfrfyfi)" + Alone, I);
        static readonly Regex place = new Regex("^(?:place|station|sthan|स्थान|LFkku)" + Alone, I);
        static readonly Regex titled = new Regex("application|letter|notice|certificate|report|memo|circular|order|आवेदन|प्रार्थना|सूचना|पत्र", I);
        static readonly Regex capital = new Regex("[A-Z]{3}");
        static readonly Regex label = new Regex(@"^[^:–—-]{1,24}?\s*(?::\s*[–—-]*|[–—-]+(?=\s))");

        /// <summary>How long "Subject:" is in front of the subject, or 0.</summary>
        public static int Label(string line) { return label.Match(line).Length; }

        /// <summary>Whether this names a part of a letter.</summary>
        public static bool Is(string part) { return part != "" && "|date|ref|from|to|subject|greeting|closing|sign|copy|place|".Contains("|" + Kind(part) + "|"); }

        /// <summary>The part without the number of its line.</summary>
        public static string Kind(string part) { return part.TrimEnd('1', '2'); }

        /// <summary>Whether a part has more than one line as a rule.</summary>
        public static bool Long(string part) { part = Kind(part); return part == "from" || part == "to" || part == "sign" || part == "copy" || part == "place"; }

        static string Clean(string line) { return line.TrimStart(' ', '\t', '\u00a0', '[', '(', '<', '{', '*', '_', '"', '\'', '«', '\f', '\v').TrimEnd(); }

        static int Words(string t) { return t.Split((char[])null, StringSplitOptions.RemoveEmptyEntries).Length; }

        static bool Short(string t) { return t.Length <= 80 && Words(t) <= 14; }

        /// <summary>The part that begins with this line, or "".</summary>
        static string Begins(string t, int stage, bool text)
        {
            if (!Short(t) && !subject.IsMatch(t)) return "";
            if (date.IsMatch(t)) return stage == 0 ? "date" : "place";
            if (place.IsMatch(t)) return "place";
            if (stage != 1)
            {
                if (reference.IsMatch(t)) return "ref";
                if (from.IsMatch(t)) return "from";
                if (to.IsMatch(t)) return "to";
            }
            if (!text && subject.IsMatch(t)) return "subject";
            if (stage != 1 && greeting.IsMatch(t)) return "greeting";
            if (copy.IsMatch(t)) return "copy";
            if (firm.IsMatch(t)) return "closing";
            return closing.IsMatch(t) && t.Length <= 60 && (Words(t) < 3 || !Regex.IsMatch(t, @"[.।]\W*$")) ? "closing" : "";       // "Thank you for your time." is still text
        }

        /// <summary>Where the first part begins, or -1.</summary>
        public static int First(IList<string> lines)
        {
            for (int i = 0; i < lines.Count; i++) { string p = lines[i].EndsWith("\a") ? "" : Begins(Clean(lines[i]), 0, false); if (p != "" && p != "closing" && p != "copy") return i; }
            return -1;
        }

        /// <summary>
        /// For each line the part of a letter it belongs to: date, ref, from, to, subject, greeting, closing, sign, copy, place; or "". In a part
        /// of several lines the second one is "to1", every later one "to2". A line of a table ends in \a. Empty lines make no difference. An address
        /// may have no "To" or "From" above it, and a line alone above all parts can be the title: "OFFICE ORDER", or "Certificate" above a date.
        /// </summary>
        public static string[] Parts(IList<string> lines)
        {
            string[] parts = new string[lines.Count];
            string now = "";                                                    // the part that may go on
            int n = 0, stage = 0;                                               // its lines; 0: above the greeting, 1: in the text, 2: below the closing
            bool text = false, letter = false;                                  // the text itself has begun; one of the parts that only a letter has was there
            for (int i = 0; i < lines.Count; i++)
            {
                parts[i] = "";
                if (lines[i].EndsWith("\a")) { now = ""; continue; }
                if (lines[i].IndexOf('\f') >= 0 && stage == 2) { stage = 0; now = ""; text = letter = false; }       // the next letter, on a new page
                string t = Clean(lines[i]);
                if (t == "") continue;
                string p = Begins(t, stage, text);
                if ((p == "closing" || p == "copy") && !letter) p = "";
                if (p == "place" && stage == 2 && Next(lines, i)) { p = "date"; stage = 0; }
                if (p == "to" || p == "from" || p == "ref") { if (stage == 2) stage = 0; text = false; }
                if (p != "")
                {
                    letter |= p != "date" && p != "ref" && p != "place";
                    n = p == "place" && now == "place" ? n + 1 : 0;
                    now = p;
                    if (p == "greeting") { stage = 1; text = false; }
                    if (p == "closing") stage = 2;
                }
                else if (now == "closing" && Short(t)) { p = now = "sign"; n = 0; }
                else if (Long(now) && now != "place" && ++n < 8 && Short(t)) p = now;
                else { now = ""; if (!Short(t)) { text = true; stage = Math.Max(stage, 1); } }
                parts[i] = p == "" || n == 0 ? p : p + Math.Min(n, 2);
            }
            if (letter) Addresses(lines, parts);
            Title(lines, parts);
            return parts;
        }

        /// <summary>Whether another letter begins here, below the end of one: its date comes before its address.</summary>
        static bool Next(IList<string> lines, int i)
        {
            while (++i < lines.Count)
            {
                string p = Begins(Clean(lines[i]), 0, false);
                if (p != "") return p == "to" || p == "from" || p == "subject" || p == "greeting" || p == "ref";
            }
            return false;
        }

        static void Title(IList<string> lines, string[] parts)
        {
            int one = -1, i = 0;
            for (; i < lines.Count && parts[i] == ""; i++)
            {
                if (Clean(lines[i]) == "") continue;
                if (one >= 0 || lines[i].EndsWith("\a")) return;
                one = i;
            }
            if (one < 0 || i == lines.Count) return;
            string t = Clean(lines[one]);
            if (Short(t) && (titled.IsMatch(t) || capital.IsMatch(t) && t == t.ToUpperInvariant())) parts[one] = "title";
        }

        /// <summary>An address without a word above it: the lines at the top are the sender's, those between the date and the subject or greeting the receiver's.</summary>
        static void Addresses(IList<string> lines, string[] parts)
        {
            List<int> free = new List<int>();
            string before = "";
            for (int i = 0; i < lines.Count; i++)
            {
                string t = Clean(lines[i]);
                if (t == "") continue;
                if (parts[i] == "" && Short(t) && !lines[i].EndsWith("\a")) { if (free.Count > 0 || !titled.IsMatch(t)) free.Add(i); continue; }
                if (parts[i] == "") return;                                     // the text has begun
                string p = Kind(parts[i]), who = before == "" && p != "greeting" ? "from" : (before == "date" || before == "ref" || before == "from") && (p == "subject" || p == "greeting") ? "to" : "";
                if (who != "" && free.Count > 1 && free.Count < 9) for (int k = 0; k < free.Count; k++) parts[free[k]] = who + (k == 0 ? "" : k == 1 ? "1" : "2");
                free.Clear();
                if (p == "greeting" || p == "closing") return;
                before = p;
            }
        }
    }
}
