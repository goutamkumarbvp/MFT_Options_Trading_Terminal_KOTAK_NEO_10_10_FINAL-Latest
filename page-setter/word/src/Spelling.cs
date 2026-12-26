using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    /// <summary>The spelling of one language, from a word list that is inside the program: words-en.txt, words-hi.txt.</summary>
    sealed class Spelling
    {
        static Spelling english, hindi;
        public static Spelling English { get { return english ?? (english = new Spelling("words-en", "aeiou ckq gj", englishSlips)); } }
        public static Spelling Hindi { get { return hindi ?? (hindi = new Spelling("words-hi", "इई उऊ एऐ ओऔ शसष बव", hindiSlips)); } }

        // How easily one letter is written for another, or left out or put in (-): 1 very easily ... 9 hardly
        const string englishSlips = "ae5 ai6 ao6 au7 ei4 eo6 eu7 ey6 io6 iu7 iy4 ou5 ck4 cs6 kq5 sz4 gj4 fv5 mn6 td7 vw6 xz7 lr8 pb8 xs7 as8 sd8 df8 fg8 gh8 hj8 jk8 kl8 we8 er8 rt8 ty8 yu8 op8 xc8 cv8 vb8 bn8 '-2 a-6 e-5 i-6 o-6 u-6 h-6 c-7 s-7 y-7";
        const string hindiSlips = "िी2 ुू2 ेै3 ोौ3 इई2 उऊ2 एऐ3 ओऔ3 शष2 शस3 सष3 नण3 बव3 कख6 गघ6 चछ6 जझ6 टठ5 डढ5 तथ6 दध5 पफ6 बभ6 टत7 डद7 ठथ7 ढध7 यए3 यई3 यइ3 यि5 ाॉ3 ृि5 रड7 ऋर4 ं-3 ः-3 ़-2 ्-4 ा-6 ि-6 ी-6 ु-6 ू-6 े-6 ै-6 ो-6 ौ-6 य-7";

        readonly Dictionary<string, int> words = new Dictionary<string, int>();                      // each word with how common it is: 9 very, 1 rare, 0 right but never a suggestion
        readonly Dictionary<string, string> shown = new Dictionary<string, string>();                // how a word is written that is kept in another form
        readonly Dictionary<int, List<string>> shelves = new Dictionary<int, List<string>>();        // the words that can be suggested, by first letter and length
        readonly Dictionary<string, Guess> guesses = new Dictionary<string, Guess>();                // the answers so far
        const int Rare = 3, Gap = 8;                                            // what a rare word counts against a common one; how far the second best must be behind
        readonly int[,] slips = new int[128, 128];                              // by the last seven bits of the letters; 0 is no letter
        readonly string[] same;                                                 // first letters that are mixed up
        readonly bool latin;

        /// <summary>The right word for a wrong one.</summary>
        public sealed class Guess { public string Word; public int Far; public bool Sure; }

        Spelling(string list, string same, string pairs)
        {
            this.same = same.Split(' '); latin = same[0] < 128;
            for (int a = 0; a < 128; a++) for (int b = 0; b < 128; b++) slips[a, b] = a > 0 && b > 0 ? 9 : latin ? 8 : 9;
            foreach (string s in pairs.Split(' ')) { int a = s[0] & 127, b = s[1] == '-' ? 0 : s[1] & 127; slips[a, b] = slips[b, a] = s[2] - '0'; }
            using (StreamReader r = new StreamReader(typeof(Spelling).Assembly.GetManifestResourceStream(list), Encoding.UTF8))
                for (string line = r.ReadLine(); line != null; line = r.ReadLine())
                    if (line != "" && line[0] != '#')
                        foreach (string w in line.Substring(2).Split(' ')) Add(w, line[0] - '0');
        }

        void Add(string w, int common)
        {
            string p = Plain(w);
            if (words.ContainsKey(p)) return;                                   // the most common ones come first
            words[p] = common;
            if (p != w) shown[p] = w;
            if (common < 2) return;
            List<string> shelf;
            int k = Shelf(p[0], p.Length);
            if (!shelves.TryGetValue(k, out shelf)) shelves[k] = shelf = new List<string>();
            shelf.Add(p);
        }

        int Shelf(char c, int length)
        {
            c = char.ToLowerInvariant(c);
            foreach (string s in same) if (s.IndexOf(c) >= 0) { c = s[0]; break; }
            return c << 8 | length;
        }

        static readonly Regex nasal = new Regex("[ङञणनम]्(?=[क-घच-झट-ढत-धप-भ])");

        /// <summary>One form for spellings that are all right: हिन्दी and हिंदी, गये and गए, ज़रूर and जरूर.</summary>
        static string Plain(string w)
        {
            w = w.Replace('’', '\'');
            if (w[0] < 128) return w;
            StringBuilder s = new StringBuilder(nasal.Replace(w.Replace("\u200C", "").Replace("\u200D", ""), "ं"));
            s.Replace('ँ', 'ं').Replace('\u0958', 'क').Replace('\u0959', 'ख').Replace('\u095A', 'ग').Replace('\u095B', 'ज').Replace('\u095E', 'फ').Replace("\u095C", "ड़").Replace("\u095D", "ढ़");
            foreach (char c in "कखगजफ") s.Replace(c + "\u093C", c.ToString());
            for (int i = s.Length - 1; i > 1; i--)
                if (s[i - 1] == 'य' && s[i - 2] != '्' && (s[i] == 'े' || s[i] == 'ी')) { s[i - 1] = s[i] == 'े' ? 'ए' : 'ई'; s.Remove(i, 1); }
            return s.ToString();
        }

        // Words that are not in the list but made from one that is: un + happy, बता + ओगे
        static readonly string[] before = "un non pre anti sub super over under semi multi inter self".Split(' '), after = "s ness less like wise ish ship hood".Split(' '),
            verb = "ता ते ती तीं ना ने नी कर करके ो िए िएगा ूं ूंगा ूंगी ोगे ोगी ेगा ेगी ेंगे ेंगी ें े ा ी ीं ऊं ऊंगा ऊंगी ओ ओगे ओगी ए एगा एगी एं एंगे एंगी इए इएगा या ई ईं".Split(' '),
            noun = "ों ों-ा े-ा ें ियां-ी ियों-ी ओं एं वाला वाले वाली".Split(' ');          // ियां-ी: नदियां comes from नदी

        bool Has(string p, int least) { int n; return words.TryGetValue(p, out n) && n >= least; }

        /// <summary>Is just this word in the list?</summary>
        public bool Lists(string w) { return Has(Plain(w), 0); }

        /// <summary>How common a word is, as in the list; -1 when it is not there.</summary>
        public int Common(string w) { int n; return words.TryGetValue(Plain(w), out n) ? n : -1; }

        /// <summary>A word that is met often.</summary>
        public bool Usual(string w) { return Has(w, 3) || Has(w.ToLowerInvariant(), 3); }

        /// <summary>Is this word right? In any case: capital letters do not count.</summary>
        public bool Knows(string w, bool anyCase)
        {
            string p = Plain(w);
            if (!latin)
            {
                if (words.ContainsKey(p)) return true;
                foreach (string e in verb) if (p.Length > e.Length + 1 && p.EndsWith(e, StringComparison.Ordinal) && Has(p.Substring(0, p.Length - e.Length) + "ना", 3)) return true;
                foreach (string e in noun)
                {
                    string[] f = e.Split('-');
                    if (p.Length > f[0].Length + 2 && p.EndsWith(f[0], StringComparison.Ordinal) && Has(p.Substring(0, p.Length - f[0].Length) + (f.Length > 1 ? f[1] : ""), 4)) return true;
                }
                return false;
            }
            int cut = p.IndexOf('\'');
            if (cut > 1 && !words.ContainsKey(p.ToLowerInvariant())) p = p.Substring(0, cut);          // Ravi's, there'd
            string low = p.ToLowerInvariant();
            if (words.ContainsKey(p) || words.ContainsKey(low) || words.ContainsKey(p.ToUpperInvariant()) || anyCase && words.ContainsKey(Capital(low))) return true;
            foreach (string b in before) if (low.Length > b.Length + 3 && low.StartsWith(b, StringComparison.Ordinal) && Has(low.Substring(b.Length), 3)) return true;
            foreach (string a in after)
                if (low.Length > a.Length + 3 && low.EndsWith(a, StringComparison.Ordinal) && Has(low.Substring(0, low.Length - a.Length), 3) && !(a == "s" && "syxzho".IndexOf(low[low.Length - 2]) >= 0)) return true;
            return false;
        }

        static string Capital(string w) { return char.ToUpperInvariant(w[0]) + w.Substring(1); }

        Dictionary<string, bool> sounds;

        /// <summary>For the Hindi list: is this word in English letters perhaps one of its words? Only the consonants are compared: chahiye and चाहिए are both ch.</summary>
        public bool Sounds(string w)
        {
            if (sounds == null)
            {
                sounds = new Dictionary<string, bool>();
                foreach (string p in words.Keys) { sounds[Consonants(p.Replace("ं", ""))] = true; sounds[Consonants(p)] = true; }
            }
            string c = Consonants(w.ToLowerInvariant());
            return c.Length < 3 || sounds.ContainsKey(c) || c.EndsWith("n") && sounds.ContainsKey(c.Substring(0, c.Length - 1));
        }

        const string hindiConsonants = "कखगघङचछजझञटठडढणतथदधनपफबभमरलवशषसहंृऋ", latinConsonants = "kkggncc" + "jjnttddnttddnppbbnrlvssshnrr";

        static string Consonants(string w)
        {
            StringBuilder s = new StringBuilder();
            w = w.Replace("ज्ञ", "g").Replace("x", "ks").Replace("ch", "\u0001").Replace("ck", "k").Replace("c", "k").Replace('\u0001', 'c').Replace('f', 'p').Replace('w', 'v').Replace('q', 'k').Replace('z', 'j').Replace('m', 'n');
            for (int i = 0; i < w.Length; i++)
            {
                int k = hindiConsonants.IndexOf(w[i]);
                char c = k >= 0 ? latinConsonants[k] : w[i];
                if (c > 127 || "aeiouy'".IndexOf(c) >= 0 || c == 'h' && i > 0 && w[i] == 'h' && "kgcjtdpbs".IndexOf(w[i - 1]) >= 0) continue;                             // kh, gh: one sound
                if (s.Length == 0 || s[s.Length - 1] != c) s.Append(c);
            }
            return s.ToString();
        }

        /// <summary>What was meant by a word that is not known; null when nothing is close, as with most names.</summary>
        public Guess Meant(string w)
        {
            Guess g;
            if (guesses.TryGetValue(w, out g)) return g;
            if (guesses.Count > 20000) guesses.Clear();
            return guesses[w] = Find(Plain(w).ToLowerInvariant());
        }

        Guess Find(string w)
        {
            Guess g = new Guess();
            if (latin && Has(Capital(w), 0)) { g.Word = Capital(w); g.Sure = true; return Has(g.Word, 4) ? g : null; }                                          // india
            int size = w.Length, limit = latin ? size < 5 ? 9 : size < 7 ? 11 : size < 9 ? 15 : 18 : size < 4 ? 3 : size < 6 ? 6 : 7, least = latin ? size < 5 ? 27 : size < 7 ? 38 : 52 : 1000, next = least;
            string best = null;
            for (int k = 0; k < (latin ? 2 : 1) && k < size; k++)                             // k = 1: the first two letters are exchanged
                for (int n = size - 2; n <= size + 2; n++)
                {
                    List<string> shelf;
                    if (k == 1 && Shelf(w[0], 0) == Shelf(w[1], 0) || !shelves.TryGetValue(Shelf(w[k], n), out shelf)) continue;
                    foreach (string c in shelf) { int d = Distance(w, c.ToLowerInvariant(), limit); if (d <= limit && (latin || d < 6 || words[c] > 4)) Better(c, d * 2 + (9 - words[c]) * Rare + (c[0] == w[0] ? 0 : 4), ref best, ref least, ref next); }
                }
            for (char c = 'a'; latin && size > 3 && c <= 'z'; c++)               // the first letter is wrong or missing
            {
                if (Has(c + w.Substring(1), 4)) Better(c + w.Substring(1), 4 + 2 * slips[c, w[0] & 127] + (9 - words[c + w.Substring(1)]) * Rare, ref best, ref least, ref next);
                if (Has(c + w, 4)) Better(c + w, 20 + (9 - words[c + w]) * Rare, ref best, ref least, ref next);
            }
            for (int i = 3; latin && i < size - 2; i++)                         // two words without the space
            {
                string a = w.Substring(0, i), b = w.Substring(i);
                if (Has(a, 7) && Has(b, 7) && b != "able") Better(a + " " + b, 20 + (9 - Math.Min(words[a], words[b])) * Rare, ref best, ref least, ref next);
            }
            if (best == null) return null;
            if (!shown.TryGetValue(best, out g.Word)) g.Word = best;
            g.Far = least;
            g.Sure = next - least > Gap && size > 3 && (best.IndexOf(' ') > 0 || words[best] > 3) && (latin || Distance(w, best, 9) <= (size < 6 ? 3 : size < 8 ? 5 : 7));
            return g;
        }

        static void Better(string word, int score, ref string best, ref int least, ref int next)
        {
            if (word == best) return;
            if (score < least) { next = least; least = score; best = word; }
            else if (score < next) next = score;
        }

        readonly int[][] rows = { new int[80], new int[80], new int[80] };

        /// <summary>How many slips lie between two words, weighed; more than the limit when there are too many.</summary>
        int Distance(string a, string b, int limit)
        {
            int[] old = rows[0], last = rows[1], row = rows[2];
            if (b.Length > 78) return limit + 1;
            last[0] = 0;
            for (int j = 1; j <= b.Length; j++) last[j] = last[j - 1] + Out(b, j - 1);
            for (int i = 1; i <= a.Length; i++)
            {
                int low = row[0] = last[0] + Out(a, i - 1);
                for (int j = 1; j <= b.Length; j++)
                {
                    int d = last[j - 1] + (a[i - 1] == b[j - 1] ? 0 : slips[a[i - 1] & 127, b[j - 1] & 127]);
                    d = Math.Min(d, Math.Min(last[j] + Out(a, i - 1), row[j - 1] + Out(b, j - 1)));
                    if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) d = Math.Min(d, old[j - 2] + 5);        // two letters exchanged
                    row[j] = d;
                    if (d < low) low = d;
                }
                if (low > limit) return limit + 1;
                int[] t = old; old = last; last = row; row = t;
            }
            return last[b.Length];
        }

        /// <summary>One letter too many or too few: easy when it stands beside the same letter. A vowel sign at the end of a Hindi word makes another form of it: no slip.</summary>
        int Out(string s, int i)
        {
            if (i > 0 && s[i - 1] == s[i] || !latin && i > 1 && s[i - 1] == '्' && s[i - 2] == s[i]) return 3;
            int n = slips[s[i] & 127, 0];
            return !latin && n == 6 && i == s.Length - 1 ? 9 : n;
        }
    }
}
