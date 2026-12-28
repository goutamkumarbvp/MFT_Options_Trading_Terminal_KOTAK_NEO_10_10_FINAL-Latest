// Finds in the user's files what a question or a table is about.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    /// <summary>Words as they are compared: in small letters, with our digits for the Hindi ones, without the dot below a letter and without zeros in front. Letters and digits that stand together are two words.</summary>
    static class Token
    {
        static readonly char[] fold = Fold();                                   // for each letter the one it counts as; 0 ends a word, 1 is as if it were not there

        static char[] Fold()
        {
            char[] all = new char[65536];
            for (int i = 0; i < all.Length; i++)
            {
                char c = (char)i;
                UnicodeCategory k = char.GetUnicodeCategory(c);
                if (k == UnicodeCategory.DecimalDigitNumber) all[i] = (char)('0' + CharUnicodeInfo.GetDecimalDigitValue(c));
                else if (char.IsLetter(c) || k == UnicodeCategory.NonSpacingMark || k == UnicodeCategory.SpacingCombiningMark) all[i] = char.ToLowerInvariant(c);
            }
            foreach (char c in "\u093C\u200B\u200C\u200D\u00AD\uFEFF") all[c] = '\x01';
            for (int i = 0; i < 8; i++) all[0x958 + i] = "कखगजडढफय"[i];         // those that have the dot built in
            all['ँ'] = 'ं';
            return all;
        }

        /// <summary>The next word from this place on. False when there is none.</summary>
        /// <param name="from">Where it begins; it ends where the place is then.</param>
        /// <param name="word">Its number: two words that are the same have the same one.</param>
        public static bool Next(string s, ref int at, out int from, out uint word)
        {
            int i = at;
            char c = '\0';
            while (i < s.Length && (c = fold[s[i]]) < 2) i++;
            from = i; word = 2166136261;
            bool number = c <= '9', zero = number;
            for (; i < s.Length; i++)
            {
                c = fold[s[i]];
                if (c == 1) continue;
                if (c == 0 || c <= '9' != number) break;
                if (zero &= c == '0') continue;
                word = (word ^ c) * 16777619;
            }
            at = i;
            return i > from;
        }

        /// <summary>All words of a text, as they are compared.</summary>
        public static List<string> Words(string s)
        {
            List<string> all = new List<string>();
            int at = 0, from;
            uint word;
            while (Next(s, ref at, out from, out word))
            {
                StringBuilder b = new StringBuilder();
                for (int i = from; i < at; i++) if (fold[s[i]] > 1) b.Append(fold[s[i]]);
                all.Add(b.ToString());
            }
            return all;
        }

        /// <summary>Only the letters and digits, without zeros in front: "BR/PAT/00123" and "br pat 00123" are the same, and so are "00123" and "123.0".</summary>
        public static string Bare(string s)
        {
            int end = s.Length, dot = s.LastIndexOf('.');
            if (dot > 0 && s.TrimEnd('0', ' ').Length == dot + 1 && s.Substring(0, dot).Trim().TrimStart("0123456789".ToCharArray()) == "") end = dot;
            StringBuilder b = new StringBuilder(end);
            for (int i = 0; i < end; i++) { char c = fold[s[i]]; if (c > 1 && (c != '0' || b.Length > 0)) b.Append(c); }
            return b.ToString();
        }

        static readonly Regex amount = new Regex(@"^\s*(?:(?:rs|inr)\.?|₹)?\s*(-?[\d,]*\d(?:\.\d+)?)\s*(?:/-)?\s*$", RegexOptions.IgnoreCase), day = new Regex(@"^\s*(\d{1,2}|\d{4})[-/. ]+(\d{1,2}|[a-z]{3,9})[-/., ]+(\d{2}|\d{4})\s*$", RegexOptions.IgnoreCase);

        /// <summary>Whether two values say the same, as "45,200.00" and "45200" do, or "5-Mar-85" and "05/03/1985".</summary>
        public static bool Same(string a, string b)
        {
            if (Bare(a) == Bare(b)) return true;
            Match x = amount.Match(a), y = amount.Match(b);
            decimal m, n;
            if (x.Success && y.Success) return decimal.TryParse(x.Groups[1].Value.Replace(",", ""), NumberStyles.Float, CultureInfo.InvariantCulture, out m) && decimal.TryParse(y.Groups[1].Value.Replace(",", ""), NumberStyles.Float, CultureInfo.InvariantCulture, out n) && m == n;
            string d = Day(a);
            return d != null && d == Day(b);
        }

        /// <summary>Day, month and year of a date, null for anything else.</summary>
        static string Day(string s)
        {
            Match m = day.Match(s);
            if (!m.Success) return null;
            string d = m.Groups[1].Value, month = m.Groups[2].Value, y = m.Groups[3].Value;
            if (d.Length == 4) { d = y; y = m.Groups[1].Value; }
            int n;
            if (!int.TryParse(month, NumberStyles.None, CultureInfo.InvariantCulture, out n)) { n = "janfebmaraprmayjunjulaugsepoctnovdec".IndexOf(month.Substring(0, 3).ToLowerInvariant()); if (n < 0 || n % 3 != 0) return null; n = n / 3 + 1; }
            return d.TrimStart('0') + "-" + n + "-" + y.Substring(y.Length - 2);
        }
    }

    /// <summary>What a heading means: "P.F. Number" and "PF No.", or "DOB" and "जन्म तिथि", are the same. Only what is certain counts: a wrong value would be worse than an empty cell.</summary>
    static class Heading
    {
        const RegexOptions I = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
        static readonly Regex note = new Regex(@"\((?:[dmy\s/.\-]+|(?:in\s+)?(?:rs|inr|₹)\.?|as per [^)]*)\)", I);
        static readonly Regex single = new Regex(@"(?<![\p{L}\p{M}\p{N}])(\p{L})[\s./]+(?=\p{L}(?![\p{L}\p{M}\p{N}]))");       // P. F., A/C
        static readonly Regex own = new Regex("^(hrms|uan|pran|ppo|mobile|aadhaar|pan|ifsc|email|token|ticket)$"), person = new Regex("^(father|mother|husband|wife|spouse|nominee|guardian|son|daughter|child|holder|no|id|code)$");

        static readonly Regex joined = new Regex("^(hrms|emp|employee|staff|pf|uan|pran|ppo|mobile|mob|phone|account|acc|bank|station|dept|email|father|mother)(no|id|name|code|number)$");       // EmpNo

        /// <summary>For each word the one it is compared as, with the words that short forms stand for.</summary>
        static readonly Dictionary<string, string> same = Same(
            "no number num nos nambar numbar sankhya kramank संख्या सं नंबर नम्बर नं क्रमांक", "id आईडी", "code कोड", "date dt dated tithi tithee dinank tarikh taarikh तिथि दिनांक तारीख",
            "emp employee employees staff official karmchari karmachari कर्मचारी कार्मिक", "name naam nam names नाम", "father fathers pita पिता", "mother mothers mata माता", "husband pati पति", "wife patni पत्नी",
            "birth janm janam जन्म", "designation desig desg design post pad padnam padnaam पद पदनाम", "mobile mob phone ph tel telephone contact cell मोबाइल फोन संपर्क सम्पर्क", "email mail ईमेल", "aadhaar aadhar adhar adhaar uid आधार",
            "account acct ac khata खाता", "bank बैंक", "branch शाखा", "address addr pata पता", "station stn स्टेशन", "department dept deptt vibhag विभाग", "division div mandal मंडल मण्डल", "office karyalay कार्यालय",
            "basic mool मूल", "pay vetan वेतन", "retirement retire superannuation sevanivritti सेवानिवृत्ति", "appointment appt niyukti नियुक्ति", "joining join", "quarter qtr qrtr क्वार्टर आवास", "level lvl लेवल", "gender sex ling लिंग",
            "caste jati जाति", "amount amt rashi राशि", "total kul कुल", "remarks remark टिप्पणी", "hrms एचआरएमएस", "pf पीएफ", "uan यूएएन", "leave chhutti chutti avkash अवकाश छुट्टी", "balance bal शेष",
            " of the in as on for and rs inr s mr mrs sh shri smt ka ki ke का की के");

        static Dictionary<string, string> Same(params string[] lines)
        {
            Dictionary<string, string> all = new Dictionary<string, string>();
            foreach (string line in lines)
            {
                string first = null;
                foreach (string w in line.Split(' ')) { string x = string.Join("", Token.Words(w).ToArray()); if (first == null) first = x; if (x != "") all[x] = first; }
            }
            all["pfac"] = "pf no"; all["gp"] = "grade pay"; all["dob"] = "birth date"; all["doj"] = "date joining"; all["doa"] = "appointment date"; all["dor"] = "date retirement";
            return all;
        }

        /// <summary>The words of a text as they are compared; small words are left out.</summary>
        public static List<string> Words(string text)
        {
            List<string> all = new List<string>();
            foreach (string t in Token.Words(single.Replace(text, "$1")))
                foreach (string w in joined.Replace(t, "$1 $2").Split(' '))
                {
                    string x;
                    foreach (string y in (same.TryGetValue(w, out x) ? x : w).Split(' ')) if (y != "" && !all.Contains(y)) all.Add(y);
                }
            return all;
        }

        /// <summary>What it means, "" for nothing.</summary>
        public static string Of(string heading)
        {
            List<string> all = Words(note.Replace(heading, " "));
            if (all.Contains("pf") && all.Remove("account") && !all.Contains("no")) all.Add("no");
            if (all.Exists(own.IsMatch)) all.RemoveAll(delegate(string x) { return x == "no" || x == "id" || x == "code" || x == "card" || x == "address"; });
            if (all.Contains("account")) all.Remove("bank");
            if (all.Contains("basic") || all.Contains("level")) all.RemoveAll(delegate(string x) { return x == "pay" || x == "salary"; });
            if (all.Remove("emp") && all.TrueForAll(delegate(string x) { return x == "no" || x == "id" || x == "code"; })) all.Add(all.Count == 0 ? "name" : "emp");       // "Employee" alone is his name
            if (all.Count > 1 && !all.Exists(person.IsMatch)) all.Remove("name");       // "Station Name" is the station
            all.Sort(StringComparer.Ordinal);
            return string.Join(" ", all.ToArray());
        }

        /// <summary>For each heading of ours the place of the one there that means the same, or -1. One that is written the same comes first; when two could be meant, it is none.</summary>
        public static int[] Match(string[] ours, string[] there)
        {
            string[] bare = Array.ConvertAll<string, string>(there, Token.Bare), means = null;
            int[] at = new int[ours.Length];
            for (int i = 0; i < ours.Length; i++)
            {
                string x = Token.Bare(ours[i] ?? "");
                at[i] = x == "" ? -1 : Array.IndexOf(bare, x);
                if (x == "" || at[i] >= 0) continue;
                if (means == null) means = Array.ConvertAll<string, string>(there, Of);
                x = Of(ours[i]);
                if (x != "" && Array.IndexOf(means, x) == Array.LastIndexOf(means, x)) at[i] = Array.IndexOf(means, x);
            }
            return at;
        }
    }

    /// <summary>A table in a file, with its headings.</summary>
    sealed class Register
    {
        static readonly Regex number = new Regex(@"^[\d\s.,/:%()₹\-]+$"), count = new Regex(@"^\(?\s*\d{1,2}\s*\)?$");

        readonly string[] lines;
        readonly List<string[]> turned;                                         // the rows of a form, where the headings stand in the first column
        public readonly string[] Heads = new string[0];
        public readonly int First;                                              // the first row below the headings
        public readonly string Title = "";                                      // what stands above them

        public Register(Page p)
        {
            lines = p.Text.Split('\n');
            List<string[]> top = new List<string[]>();
            int wide = 0, most = 0, head = 0;
            for (int i = 0; i < Math.Min(30, lines.Length); i++) { string[] r = lines[i].Split('\t'); top.Add(r); wide = Math.Max(wide, r.Length); most = Math.Max(most, Different(r)); }
            if (wide < 2) return;
            if (lines.Length < 30 && wide < 4 && Grid.Form(top.ConvertAll<string[]>(delegate(string[] r) { return new string[] { Figure.Shown(r[0]), r.Length > 1 ? Figure.Shown(r[1]) : "" }; })))
            {
                turned = Grid.Turn(top);
                Heads = turned[0]; First = 1;
                return;
            }
            while (head < top.Count && (Different(top[head]) < Math.Max(2, most * 0.6) || Numbers(top[head]) * 2 >= Full(top[head]))) head++;
            if (head == top.Count) return;                                      // none
            StringBuilder title = new StringBuilder();
            for (int i = 0; i < head; i++) foreach (string x in top[i]) if (x != "" && title.Length < 200) title.Append(title.Length > 0 ? " " : "").Append(Figure.Shown(x).Replace('\v', ' '));
            Title = title.ToString();
            Heads = new string[wide];
            for (int c = 0; c < wide; c++) Heads[c] = At(top[head], c);
            for (First = head + 1; First < top.Count; First++)
            {
                string[] r = top[First];
                if (Array.TrueForAll<string>(r, delegate(string x) { return x == "" || count.IsMatch(x); }) && Different(r) > 2 && At(r, 0).Trim('(', ')', ' ') == "1" && Different(r) == Full(r) && Next(r)) continue;       // the columns are counted: 1, 2, 3
                bool joined = false;                                            // headings in two rows: "Pay", and below it "Basic" and "DA"
                for (int c = 0; c < r.Length; c++) joined |= r[c] != "" && (r[c] == At(top[First - 1], c) || c > 0 && At(top[First - 1], c) != "" && At(top[First - 1], c) == At(top[First - 1], c - 1));
                if (!joined || Numbers(r) > 0) break;
                for (int c = 0; c < wide; c++) if (At(r, c) != "" && At(r, c) != Heads[c]) Heads[c] = (Heads[c] + " " + At(r, c)).Trim();
            }
        }

        static string At(string[] row, int column) { return column < row.Length ? Figure.Shown(row[column]).Replace('\v', ' ').Trim() : ""; }
        static int Full(string[] row) { return Array.FindAll<string>(row, delegate(string x) { return x != ""; }).Length; }
        static int Numbers(string[] row) { return Array.FindAll<string>(row, delegate(string x) { return x != "" && number.IsMatch(Figure.Shown(x)); }).Length; }
        static int Different(string[] row) { List<string> all = new List<string>(); foreach (string x in row) if (x != "" && !all.Contains(x)) all.Add(x); return all.Count; }
        static bool Next(string[] row) { for (int c = 1; c < row.Length; c++) if (row[c] != "" && row[c].Trim('(', ')', ' ') != (c + 1).ToString()) return false; return true; }

        public int Count { get { return turned == null ? lines.Length : turned.Count; } }

        /// <summary>The cells of a row. There can be fewer than headings.</summary>
        public string[] this[int row] { get { return turned == null ? lines[row].Split('\t') : turned[row]; } }
    }

    /// <summary>What a question looks for.</summary>
    sealed class Query
    {
        const RegexOptions I = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
        static readonly Regex number = new Regex(@"[\p{L}\p{M}\p{Nd}]+(?:[/\\_.\-][\p{L}\p{M}\p{Nd}]+)*", I);
        static readonly Regex time = new Regex(@"^(?:(?:19|20)\d\d(?:[-/](?:19|20)?\d\d)?|\d{1,2}[-/.]\d{1,2}[-/.](?:19|20)?\d\d|(?:19|20)\d\d[-/.]\d{1,2}[-/.]\d{1,2})$");
        static readonly Regex strong = new Regex(@"(?<![\p{L}\p{M}])(?:drive|excel|sheets?|files?|pdf|documents?|records?|registers?|ड्राइव|एक्सेल|शीट|फ़ाइल|फाइल|फ़ाइल|रिकॉर्ड|रजिस्टर|दस्तावेज़?)(?![\p{L}\p{M}])", I);
        static readonly Regex weak = new Regex(@"(?<![\p{L}\p{M}])(?:kitn[aei]|kul|total|sum|average|how many|how much|count|list|data|suchi|soochi|details?|vivran|kaun|kis|kisk[aei]|who|whose|which|कितन[ाीे]|कुल|सूची|विवरण|डेटा|कौन|किस|किसक[ाीे])(?![\p{L}\p{M}])", I);
        static readonly Regex paper = new Regex(@"(?<![\p{L}\p{M}])(?:applications?|letters?|notices?|certificates?|orders?|memos?|noc|nominations?|charge ?sheets?|appeals?|reply|forms?|reports?|relieving|joining|transfers?|promotions?|leave|pensions?|retirement|salary|patra|praman|aa?desh|aa?vedan|prarthana|chh?utti|avkash|vetan|tabadla|पत्र|प्रार्थना|आवेदन|नोटिस|सूचना|प्रमाण|आदेश|ज्ञापन|जवाब|उत्तर|रिपोर्ट|फॉर्म|छुट्टी|अवकाश|वेतन|पेंशन|सेवानिवृत्ति|तबादला|स्थानांतरण|पदोन्नति)(?![\p{L}\p{M}])", I);
        static readonly Dictionary<uint, bool> small = Small("a an the of is are was were be am i me my we our you your he she it its this that these those and or not no yes in on at to by with from for as per if than then so do does did can will would should could what who whom whose which when where why how much many give show tell find get let please all any some about into " +
            "ka ki ke ko se me mein men mai par pe hai hain he h tha the thi thay ho hoga hogi honge hua hui hue aur ya kya kaun kaunsa kis kiska kiski kiske kisko kitna kitni kitne kab kaha kahan kahaan kaise kyon kyun kyu jo jiska jiski jiske jinka jinki jinke jab wo woh vah wah yah ye yeh is us in un isko usko inka unka inki unki inke unke iska uska iski uski iske uske mera meri mere mujhe aap aapka apna apni apne hum ham hamara tum sab sabhi saare sara sari bhi hi to toh na nahi nahin mat bina tak liye lie lekar wala wali wale waale dono ek do teen de den dein dena dijiye dijie batao bataye batayen batayein bataiye bata likho likhe likhen likhein likhiye likh likhna dikhao dikhaye nikalo nikale nikaal nikal banao banaye banaiye banana karo kare karen karein kijiye kar karna chahiye sakta sakte sakti raha rahe rahi baare bare jaise jaankari jankari hisab hisaab anusar sath saath kripya plz pls ji shri smt " +
            "का की के को से में मे पर है हैं था थी थे हो होगा होगी और या क्या कौन किस किसका किसकी किसके कितना कितनी कितने कब कहाँ कहां कैसे क्यों जो जिसका जिसकी जिसके वह वो यह ये इस उस इन उन इसका उसका इनका उनका मेरा मेरी मेरे मुझे आप आपका अपना अपनी अपने हम सब सभी भी ही तो न नहीं तक लिए वाला वाली वाले दोनों एक दो दें दीजिए दे बताओ बताएं बताइए लिखो लिखें लिखिए दिखाओ दिखाएं निकालो बनाओ बनाएं करो करें कीजिए चाहिए कृपया जी श्री");

        public readonly string Text;
        public readonly List<uint> Words = new List<uint>();                    // all, in their order
        public readonly List<bool> Counts = new List<bool>();                   // for each, whether it says something
        public readonly List<string> Ids = new List<string>();                  // the numbers in it that can be an ID
        public readonly List<string> Asked;                                     // its words as headings have them
        public readonly bool Strong, Weak, Paper;                               // it speaks of files, asks for data, or for a letter such as offices write

        static Dictionary<uint, bool> Small(string words)
        {
            Dictionary<uint, bool> all = new Dictionary<uint, bool>();
            int at = 0, from;
            uint word;
            while (Token.Next(words, ref at, out from, out word)) all[word] = true;
            return all;
        }

        public static bool Little(uint word) { return small.ContainsKey(word); }

        public Query(string text)
        {
            Text = text;
            int at = 0, from;
            uint word;
            while (Token.Next(text, ref at, out from, out word) && Words.Count < 200) { Counts.Add(!small.ContainsKey(word) && !Words.Contains(word)); Words.Add(word); }
            foreach (Match m in number.Matches(text))
            {
                string id = Token.Bare(m.Value);
                int digits = 0;
                foreach (char c in m.Value) if (char.IsDigit(c)) digits++;
                if (digits > 3 && !time.IsMatch(m.Value) && !Ids.Contains(id)) Ids.Add(id);
            }
            Asked = Heading.Words(text);
            Strong = strong.IsMatch(text); Weak = weak.IsMatch(text); Paper = paper.IsMatch(text);
        }
    }

    /// <summary>What a part of a file has to say about a question: some rows of a table, or some lines of a text.</summary>
    sealed class Hit
    {
        public Paper File;
        public Page Page;
        public Register Table;                                                  // null for a text
        public List<int> Lines = new List<int>();
        public double Score;
        public bool Sure;                                                       // the question is about this, and does not only have words in common with it
        public int Person;                                                      // when the full name of somebody in a list is in the question: how much the list tells about them, for a letter
    }

    static class Search
    {
        /// <summary>The best places first.</summary>
        public static List<Hit> Find(Query q, Paper[] papers)
        {
            // how rare each word is
            List<int> words = new List<int>();                                  // the places of those that count
            for (int i = 0; i < q.Words.Count && words.Count < 60; i++) if (q.Counts[i]) words.Add(i);
            int[] pages = new int[words.Count];
            int all = 0;
            foreach (Paper p in papers) if (p.Pages != null) foreach (Page x in p.Pages) { all++; for (int i = 0; i < pages.Length; i++) if (x.Has(q.Words[words[i]])) pages[i]++; }
            double[] rare = new double[pages.Length];
            for (int i = 0; i < rare.Length; i++) rare[i] = pages[i] == 0 ? 0 : Math.Log((all + 1.0) / pages[i]) + 0.5;

            // where many of them can be
            List<Hit> open = new List<Hit>();
            foreach (Paper p in papers)
            {
                int named = Named(q, p.Name);
                foreach (Page x in p.Pages ?? new Page[0])
                {
                    Hit h = new Hit();
                    h.File = p; h.Page = x; h.Score = 3 * named;
                    for (int i = 0; i < rare.Length; i++) if (rare[i] > 0 && x.Has(q.Words[words[i]])) h.Score += rare[i];
                    if (h.Score > 0) open.Add(h);
                }
            }
            open.Sort(Better);
            if (open.Count > 80) open.RemoveRange(80, open.Count - 80);
            List<Hit> hits = new List<Hit>();
            foreach (Hit h in open) if (Look(q, h, words, rare, Named(q, h.File.Name))) hits.Add(h);
            hits.Sort(Better);
            return hits;
        }

        /// <summary>The same in Google Drive, with the best files as they are now: one may have been changed a moment ago.</summary>
        static List<Hit> Find(Query q)
        {
            Paper[] papers = Drive.Looked && Drive.Places.Length == 0 ? new Paper[0] : Drive.All;       // the Drive is not there just now: what we know of it may not hold any more
            List<Hit> hits = Find(q, papers);
            List<Paper> seen = new List<Paper>();
            bool other = false;
            foreach (Hit h in hits)
            {
                if (seen.Contains(h.File)) continue;
                seen.Add(h.File);
                Paper now = h.File.Now();
                if (now != h.File) { Paper old = h.File; other = true; papers = Array.FindAll<Paper>(Array.ConvertAll<Paper, Paper>(papers, delegate(Paper p) { return p == old ? now : p; }), delegate(Paper p) { return p != null; }); }
                if (seen.Count == 5) break;
            }
            return other ? Find(q, papers) : hits;
        }

        static readonly Regex facts = new Regex("^(?:name|designation|department|office|station|division|address|hrms|pf no|emp (?:no|id)|mobile|level|father(?: name)?|(?:appointment|birth) date|date (?:joining|retirement))$");

        static int Better(Hit a, Hit b) { int x = b.Score.CompareTo(a.Score); return x != 0 ? x : b.File.Time.CompareTo(a.File.Time); }

        /// <summary>How many words the name of a file has, when the question has them all, one after the other; else 0.</summary>
        static int Named(Query q, string name)
        {
            int dot = name.LastIndexOf('.'), at = 0, from;
            string bare = dot > 0 ? name.Substring(0, dot) : name;
            List<uint> words = new List<uint>();
            uint word;
            while (Token.Next(bare, ref at, out from, out word)) if (!char.IsDigit(bare[from]) && !Query.Little(word)) words.Add(word);
            if (words.Count == 0) return 0;
            for (int i = 0; i + words.Count <= q.Words.Count; i++)
            {
                int n = 0;
                while (n < words.Count && q.Words[i + n] == words[n]) n++;
                if (n == words.Count) return n;
            }
            return 0;
        }

        /// <summary>Looks for the lines that fit best. False when there is none.</summary>
        static bool Look(Query q, Hit h, List<int> words, double[] rare, int named)
        {
            Dictionary<uint, int> place = new Dictionary<uint, int>();          // of a word among those that count
            for (int i = 0; i < words.Count; i++) if (rare[i] > 0) place[q.Words[words[i]]] = i;
            string text = h.Page.Text;
            if (h.Page.Table) h.Table = new Register(h.Page);
            bool turned = h.Table != null && h.Table.Count != Lines(text);      // a form: one person
            int first = h.Table == null || turned ? 0 : h.Table.First;

            List<Line> lines = new List<Line>();
            double best = 0;
            for (int at = 0, n = 0; at < text.Length; n++)
            {
                int end = text.IndexOf('\n', at);
                if (end < 0) end = text.Length;
                if (n >= first)
                {
                    Line l = Read(q, text, at, end, place, words, rare, h.Table != null);
                    if (l != null && l.Score > 0) { l.Number = n; lines.Add(l); best = Math.Max(best, l.Score); }
                }
                at = end + 1;
            }
            // whether a number is one that names somebody: it stands under a heading for that, or is too long for anything else
            foreach (Line l in lines) if (l.Id && l.Column >= 0 && h.Table != null && !turned && l.Digits < 8 && !(l.Column < h.Table.Heads.Length && Grid.Names(h.Table.Heads[l.Column]))) { l.Id = false; l.Score -= 20; }

            // the lines that have the most of it, and those that have what is still missing: two names in one question
            lines.Sort(delegate(Line a, Line b) { int x = b.Score.CompareTo(a.Score); return x != 0 ? x : a.Number - b.Number; });
            if (lines.Count == 0 && named == 0) return false;
            best = lines.Count == 0 ? 0 : lines[0].Score;
            List<ulong> taken = new List<ulong>();
            ulong covered = 0;
            Line top = lines.Count > 0 ? lines[0] : null;
            foreach (Line l in lines)
            {
                if (l.Score < best * 0.5) break;
                bool has = taken.Exists(delegate(ulong x) { return (l.Words & x) == x; });
                if (!has && ((l.Words & ~covered) == 0 || covered != 0 && !l.Id && l.Chain < 2 && l.Whole == 0)) continue;
                if (!has) { taken.Add(l.Words); covered |= l.Words; }
                h.Lines.Add(l.Number);
            }
            h.Lines.Sort();

            // whether the question is about this
            int asked = 0, about = 0;
            if (h.Table != null) foreach (string x in h.Table.Heads) { string m = Heading.Of(x); if (m != "" && m != "name" && m != "no" && Array.TrueForAll<string>(m.Split(' '), q.Asked.Contains)) asked++; }
            string around = Path(h);
            int a2 = 0, from;
            uint word;
            List<uint> seen = new List<uint>();
            while (Token.Next(around, ref a2, out from, out word)) if (place.ContainsKey(word) && !seen.Contains(word)) { seen.Add(word); about++; }
            if (top == null) h.Sure = named > 1 || q.Strong;
            else if (top.Id) h.Sure = true;
            else if (h.Table != null)
                h.Sure = (top.Chain > 1 || top.Full > 1) && (asked > 0 || q.Weak || q.Strong || about > 0) || q.Weak && top.Whole > 0 && top.Whole + about > 1 || q.Strong && (top.Whole > 0 || top.Count > 1) ||
                    asked > 0 && h.Lines.Count < 6 && top.Whole + top.Chain > 0 || named > 1 || named > 0 && q.Strong;
            else h.Sure = q.Strong && (top.Count > 1 || top.Count > 0 && named > 0) || q.Weak && top.Count > 2 || named > 1;
            if (top != null && top.Full > 1 && h.Lines.Count < 6 && h.Table != null && !turned && top.Where < h.Table.Heads.Length && Heading.Of(h.Table.Heads[top.Where]) == "name")
                foreach (string x in h.Table.Heads) if (facts.IsMatch(Heading.Of(x))) h.Person++;
            h.Score = best + 3 * named + 2 * asked + about;
            return true;
        }

        // ---------- what goes to the AI, or into the page ----------
        const int Most = 4000;                                                  // letters of data with one question: some AIs turn a longer text into a file

        /// <summary>The columns that have something in these rows. When only some are asked for, those, and who it is about.</summary>
        static List<int> Columns(Hit h, Query q, bool few)
        {
            List<int> all = new List<int>(), asked = new List<int>(), who = new List<int>();
            for (int c = 0; c < h.Table.Heads.Length; c++)
            {
                if (!h.Lines.Exists(delegate(int i) { string[] r = h.Table[i]; return c < r.Length && r[c] != ""; })) continue;
                all.Add(c);
                string m = Heading.Of(h.Table.Heads[c]);
                bool name = m == "name" || m == "hrms" || m == "emp no" || m == "emp id";
                if (name) who.Add(c);
                if (m != "" && !name && Array.TrueForAll<string>(m.Split(' '), q.Asked.Contains)) asked.Add(c);
            }
            if (!few || asked.Count == 0) return all;
            return all.FindAll(delegate(int c) { return asked.Contains(c) || who.Contains(c); });
        }

        static string Cell(string[] row, int c) { return c < row.Length ? Figure.Shown(row[c]) : ""; }

        /// <summary>All rows, or lines, when the question is about the file as a whole.</summary>
        static void Whole(Hit h)
        {
            if (h.Lines.Count > 0) return;
            int n = h.Table == null ? Lines(h.Page.Text) : h.Table.Count;
            for (int i = h.Table == null ? 0 : h.Table.First; i < n; i++) h.Lines.Add(i);
        }

        /// <summary>For a text: also what stands around the lines that were found, up to this many letters.</summary>
        static void Around(Hit h, string[] lines, int most)
        {
            int size = 0;
            foreach (int i in h.Lines) size += lines[i].Length;
            List<int> found = new List<int>(h.Lines);
            for (int far = 1; far < lines.Length && size < most; far++)
                foreach (int i in found)
                    foreach (int k in new int[] { i + far, i - far })
                        if (k >= 0 && k < lines.Length && !h.Lines.Contains(k) && size + lines[k].Length < most) { h.Lines.Add(k); size += lines[k].Length; }
            h.Lines.Sort();
        }

        /// <summary>This part of a file as text for the AI, up to this many letters. Null when there is more of it.</summary>
        static string Say(Hit h, Query q, int most)
        {
            if (most < 200) return null;
            StringBuilder b = new StringBuilder("\n\nFile \"" + h.File.Name + "\"" + (h.Page.Name == "" ? "" : ", sheet \"" + h.Page.Name + "\"") + (h.Table == null || h.Table.Title == "" ? "" : " (" + h.Table.Title + ")") + ":");
            Whole(h);
            if (h.Table == null)
            {
                string[] lines = h.Page.Text.Split('\n');
                Around(h, lines, Math.Min(most, 1500));
                int before = -1;
                foreach (int i in h.Lines) { b.Append(i > before + 1 && before >= 0 ? "\n..." : "").Append('\n').Append(lines[i]); before = i; if (b.Length > most) break; }
                return b.Length > most ? b.ToString(0, most) + "..." : b.ToString();
            }
            foreach (bool few in new bool[] { false, true })                    // all columns when there is room for them
            {
                int start = b.Length;
                List<int> columns = Columns(h, q, few);
                b.Append('\n').Append(string.Join(" | ", columns.ConvertAll<string>(delegate(int c) { return h.Table.Heads[c]; }).ToArray()));
                foreach (int i in h.Lines)
                {
                    string[] r = h.Table[i];
                    b.Append('\n').Append(string.Join(" | ", columns.ConvertAll<string>(delegate(int c) { return Cell(r, c).Replace('\v', ' '); }).ToArray()));
                    if (b.Length > most) break;
                }
                if (b.Length <= most) return b.ToString();
                b.Length = start;
            }
            return null;
        }

        /// <summary>What the files have for a question to an AI: the text that goes with it, and the names of the files it is from. When there is too much of it, the file itself has to go along.</summary>
        public static string For(string question, List<string> from, out string whole)
        {
            whole = null;
            Query q = new Query(question);
            List<Hit> hits = Find(q);
            Hit one = null;                                                     // a letter for somebody: the list that tells the most about them is enough
            if (q.Paper && !hits.Exists(delegate(Hit h) { return h.Sure && h.Person > 0; })) foreach (Hit h in hits) if (h.Person > (one == null ? 0 : one.Person)) one = h;
            hits.RemoveAll(delegate(Hit h) { return !h.Sure && h != one; });
            StringBuilder b = new StringBuilder();
            foreach (Hit h in hits)
            {
                if (from.Count > 4) break;
                if (h != one && h.Score < hits[0].Score * 0.5) continue;
                if (h.File.Place == whole) continue;
                string part = Say(h, q, Most - b.Length);
                if (part == null && whole == null && b.Length == 0) whole = h.File.Place;
                if (part == null && h.File.Place != whole) continue;
                b.Append(part);
                if (!from.Contains(h.File.Name)) from.Add(h.File.Name);
            }
            return b.Length == 0 ? null : b.ToString();
        }

        /// <summary>A little of a file for the user: the lines about these words, else how it begins.</summary>
        public static string Glance(string words, Paper p)
        {
            const int most = 400;
            if (p.Pages == null) return "Yeh file abhi padhi nahi gayi hai.";
            if (p.Pages.Length == 0) return "Is file me padhne layak text nahi mila (photo, scan ya Google Docs). AI ke liye jod sakte hain, woh ise padh lega.";
            List<Hit> hits = Find(new Query(words), new Paper[] { p });
            StringBuilder b = new StringBuilder();
            Page page = hits.Count > 0 ? hits[0].Page : p.Pages[0];
            string[] lines = page.Text.Split('\n');
            if (page.Name != "") b.Append(page.Name).Append(": ");
            for (int i = 0; i < lines.Length && b.Length < most; i++)
                if (hits.Count == 0 || hits[0].Lines.Count == 0 || hits[0].Table != null && i == hits[0].Table.First - 1 || hits[0].Lines.Contains(i)) b.Append(lines[i].Replace("\t", " | ").Replace('\v', ' ')).Append('\n');
            return b.Length > most ? b.ToString(0, most) + "..." : b.ToString();
        }

        /// <summary>The answer from the files themselves: tables and lines for the page. None when nothing was found.</summary>
        public static List<Block> Answer(string question, List<string> from)
        {
            Query q = new Query(question);
            List<Hit> hits = Find(q);
            if (hits.Exists(delegate(Hit h) { return h.Sure; })) hits.RemoveAll(delegate(Hit h) { return !h.Sure; });
            hits.RemoveAll(delegate(Hit h) { return h.Score < hits[0].Score * 0.7; });
            if (hits.Count > 3) hits.RemoveRange(3, hits.Count - 3);
            List<Block> all = new List<Block>();
            foreach (Hit h in hits)
            {
                Whole(h);
                if (h.Lines.Count > 1000) h.Lines.RemoveRange(1000, h.Lines.Count - 1000);
                if (hits.Count > 1) all.Add(Text(h.File.Name + (h.Page.Name == "" ? "" : ", " + h.Page.Name) + ":"));
                if (!from.Contains(h.File.Name)) from.Add(h.File.Name);
                if (h.Table == null)
                {
                    string[] lines = h.Page.Text.Split('\n');
                    Around(h, lines, 800);
                    foreach (int i in h.Lines) all.Add(Text(lines[i]));
                    continue;
                }
                List<int> columns = Columns(h, q, true);
                List<string[]> rows = new List<string[]>();
                rows.Add(columns.ConvertAll<string>(delegate(int c) { return h.Table.Heads[c]; }).ToArray());
                foreach (int i in h.Lines) { string[] r = h.Table[i]; rows.Add(columns.ConvertAll<string>(delegate(int c) { return Cell(r, c); }).ToArray()); }
                Block table = new Block("table");
                table.Rows = (rows.Count == 2 && columns.Count > 5 ? Grid.Turn(rows) : rows).ConvertAll<List<List<Run>>>(delegate(string[] r) { return new List<string>(r).ConvertAll<List<Run>>(One); });       // one person stands better below each other
                all.Add(table);
            }
            return all;
        }

        static List<Run> One(string text) { Run r = new Run(); r.Text = text.Replace('\v', '\n'); return new List<Run>(new Run[] { r }); }
        static Block Text(string text) { Block b = new Block("p"); b.Runs = One(text); return b; }

        static string Path(Hit h) { return h.File.Name + " " + h.Page.Name + (h.Table == null ? "" : " " + h.Table.Title + " " + string.Join(" ", h.Table.Heads)); }

        static int Lines(string text) { int n = 1; foreach (char c in text) if (c == '\n') n++; return n; }

        sealed class Line
        {
            public int Number, Count, Chain, Full, Whole, Column = -1, Digits;  // Count: words of the question in it; Chain: how many in a row; Full: words of the longest cell that is all in the question; Whole: how many such cells
            public int Where;                                                   // the column of that longest cell
            public ulong Words;
            public double Score;
            public bool Id;
        }

        /// <summary>What a line has of the question, or null for nothing.</summary>
        static Line Read(Query q, string text, int at, int end, Dictionary<uint, int> place, List<int> words, double[] rare, bool table)
        {
            Line l = null;
            int column = 0, last = -9, chain = 0, inside = 0, others = 0, from, p = at, begin = at;
            uint word;
            while (true)
            {
                int before = p;
                bool more = Token.Next(text, ref p, out from, out word) && from < end;
                int stop = more ? from : end;
                if (table)
                    for (int i = before; i <= stop && i <= end; i++)
                        if (i == end || text[i] == '\t')                        // a cell has ended
                        {
                            if (inside > 0 && others == 0) { l.Whole++; if (inside > l.Full) { l.Full = inside; l.Where = column; } }
                            if (inside > 0 && q.Ids.Count > 0) Check(q, l, text.Substring(begin, i - begin), column);
                            inside = others = chain = 0; last = -9; column++; begin = i + 1;
                        }
                        else if (i < stop && text[i] == '\n') break;
                if (!more) break;
                int k;
                if (!place.TryGetValue(word, out k)) { if (!Query.Little(word)) others++; last = -9; chain = 0; continue; }
                if (l == null) l = new Line();
                inside++;
                if ((l.Words & 1UL << k) == 0) { l.Words |= 1UL << k; l.Count++; l.Score += rare[k]; }
                chain = words[k] == last + 1 ? chain + 1 : 1;
                last = words[k];
                if (chain > l.Chain) l.Chain = chain;
            }
            if (l == null) return null;
            if (!table && q.Ids.Count > 0) Check(q, l, text.Substring(at, end - at), -1);
            if (l.Chain > 1) l.Score += 2 * l.Chain;
            if (l.Whole > 0) l.Score += l.Whole;
            if (l.Id) l.Score += 20;
            return l;
        }

        /// <summary>The rows of the files that have one of these IDs or names, as text for the AI, which can tell what a heading means that we do not know. The rest as in For.</summary>
        public static string About(List<string> keys, Paper[] papers, List<string> from, out string whole)
        {
            whole = null;
            List<Hit> hits = new List<Hit>();
            Dictionary<string, bool> bare = new Dictionary<string, bool>();
            foreach (string k in keys) if (Token.Bare(k).Length > 3) bare[Token.Bare(k)] = true;
            List<List<uint>> words = Lookup.Words(keys);
            foreach (Paper p in papers)
                foreach (Page x in p.Pages ?? new Page[0])
                {
                    if (!x.Table || !Lookup.May(x, words)) continue;
                    Hit h = new Hit();
                    h.File = p; h.Page = x; h.Table = new Register(x);
                    for (int i = h.Table.First; i < h.Table.Count; i++) if (Array.Exists(h.Table[i], delegate(string c) { return c != "" && bare.ContainsKey(Token.Bare(c)); })) h.Lines.Add(i);
                    h.Score = Math.Min(h.Lines.Count, keys.Count) * h.Table.Heads.Length;
                    if (h.Lines.Count > 0) hits.Add(h);
                }
            hits.Sort(Better);
            Query none = new Query("");
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < hits.Count && from.Count < 3; i++)
            {
                Paper file = hits[i].File;
                string part = file.Place == whole ? "" : Say(hits[i], none, Most - b.Length);
                if (part == null && whole == null && b.Length == 0) { whole = file.Place; part = ""; }
                if (part == null) continue;
                b.Append(part);
                if (!from.Contains(file.Name)) from.Add(file.Name);
            }
            return b.Length == 0 ? null : b.ToString();
        }

        /// <summary>Whether this cell, or this line of a text, has one of the numbers.</summary>
        static void Check(Query q, Line l, string text, int column)
        {
            string bare = Token.Bare(text);
            foreach (string id in q.Ids)
                if (column < 0 ? id.Length > 5 && bare.Contains(id) : bare == id) { l.Id = true; l.Column = column; l.Digits = id.Length; }
        }
    }

    /// <summary>Finds the data for a table in the files themselves, without an AI.</summary>
    sealed class Lookup
    {
        public readonly Grid Grid;
        public readonly List<KeyValuePair<Cell, string>> Values = new List<KeyValuePair<Cell, string>>();
        public readonly List<string> From = new List<string>(), Other = new List<string>();       // the files it is from; what another file says otherwise
        public readonly List<string> Missing = new List<string>(), Doubt = new List<string>();       // the keys that are in no file, and those for which a file has two different values

        sealed class Source { public Paper File; public int Page; public List<KeyValuePair<Cell, string>> Got; }

        /// <param name="exact">For Excel: numbers and dates as they are, not only as they are shown.</param>
        public Lookup(Grid g, Paper[] papers, bool exact)
        {
            Grid = g;
            List<int> open = g.Open(new List<string>());
            List<List<uint>> words = Words(g.Keys(open));
            List<Source> all = new List<Source>();
            int most = 0;
            foreach (Paper p in papers)
                for (int i = 0; p.Pages != null && i < p.Pages.Length; i++)
                {
                    if (!p.Pages[i].Table || !May(p.Pages[i], words)) continue;
                    Source s = new Source();
                    s.File = p; s.Page = i; s.Got = Get(g, p.Pages[i]);
                    if (s.Got.Count == 0) continue;
                    s.File = p.Now();                                           // it may have been changed a moment ago
                    if (s.File == null || s.File != p && s.File.Pages.Length <= i) continue;
                    if (s.File != p) s.Got = Get(g, s.File.Pages[i]);
                    if (s.Got.Count == 0) continue;
                    all.Add(s);
                    most = Math.Max(most, s.Got.Count);
                }
            // the one that has the most comes first, and of those that have about as much the newest
            all.Sort(delegate(Source a, Source b) { int x = 5 * b.Got.Count / most - 5 * a.Got.Count / most; return x != 0 ? x : b.File.Time.CompareTo(a.File.Time); });

            Dictionary<Cell, string> taken = new Dictionary<Cell, string>();
            foreach (Source s in all)
            {
                bool some = s.Got.Exists(delegate(KeyValuePair<Cell, string> x) { return !taken.ContainsKey(x.Key); });
                if (some && exact) { List<Page> pages = Office.Read(s.File.Place, true); if (s.Page < pages.Count) s.Got = Get(g, pages[s.Page]); }
                foreach (KeyValuePair<Cell, string> x in s.Got)
                {
                    string old;
                    if (taken.TryGetValue(x.Key, out old))
                    {
                        if (!Token.Same(old, Figure.Shown(x.Value)) && Other.Count < 50) Other.Add("'" + s.File.Name + "' me " + Figure.Shown(x.Value) + " ('" + old + "' ki jagah)");
                        continue;
                    }
                    taken[x.Key] = Figure.Shown(x.Value);
                    Values.Add(x);
                    if (!From.Contains(s.File.Name)) From.Add(s.File.Name);
                }
            }
            Dictionary<string, bool> found = new Dictionary<string, bool>();
            foreach (KeyValuePair<Cell, string> x in Values) found[g.Whose(x.Key)] = true;
            Doubt.RemoveAll(found.ContainsKey);
            foreach (int r in open) { string key = g.Key(r); if (!found.ContainsKey(key) && !Doubt.Contains(key) && !Missing.Contains(key)) Missing.Add(key); }
        }

        List<KeyValuePair<Cell, string>> Get(Grid g, Page page)
        {
            List<string[]> rows = g.Of(new Register(page));
            if (rows == null) return new List<KeyValuePair<Cell, string>>();
            List<List<string[]>> one = new List<List<string[]>>();
            one.Add(rows);
            List<KeyValuePair<Cell, string>> got = g.Fill(one, null);
            foreach (string key in g.Doubt) if (!Doubt.Contains(key)) Doubt.Add(key);
            return got;
        }

        public static List<List<uint>> Words(List<string> keys)
        {
            return keys.ConvertAll<List<uint>>(delegate(string key)
            {
                List<uint> all = new List<uint>();
                int at = 0, from;
                uint word;
                while (Token.Next(key, ref at, out from, out word)) all.Add(word);
                return all;
            });
        }

        /// <summary>Whether one of the keys can be in it.</summary>
        public static bool May(Page x, List<List<uint>> words) { return words.Exists(delegate(List<uint> key) { return key.Count > 0 && key.TrueForAll(x.Has); }); }
    }
}
