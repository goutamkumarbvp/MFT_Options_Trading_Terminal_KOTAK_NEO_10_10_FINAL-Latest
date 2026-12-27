// The AI's answer, as Markdown or as copied web page text, turned into a small .docx that Word inserts.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace PageSetter
{
    sealed class Run
    {
        public string Text = "", Link;
        public bool Bold, Italic, Strike, Code, Hidden;
        public int Up;                                                          // 1 raised, as in x², -1 lowered
        public Run Same(string text) { Run r = (Run)MemberwiseClone(); r.Text = text; return r; }
        public bool Like(Run r) { return Link == r.Link && Bold == r.Bold && Italic == r.Italic && Strike == r.Strike && Code == r.Code && Up == r.Up; }
    }

    sealed class Block
    {
        public string Kind;                                                     // title, h1, h2, h3, p, li, code, table
        public int Level, Number;                                               // of a list item; number 0 is a bullet
        public bool Hindi;                                                      // the number is written in Hindi digits
        public List<Run> Runs = new List<Run>();
        public List<List<List<Run>>> Rows;
        public Block(string kind) { Kind = kind; }
        public string Text { get { StringBuilder b = new StringBuilder(); foreach (Run r in Runs) b.Append(r.Text); return b.ToString(); } }

        /// <summary>What stands before a list item with a number.</summary>
        public string Count { get { string n = Number + ". "; if (Hindi) for (char c = '0'; c <= '9'; c++) n = n.Replace(c, (char)(c - '0' + '०')); return n; } }
    }

    static class Answer
    {
        // ---------- Markdown ----------
        static readonly Regex item = new Regex(@"^([ \t]*)(?:([-*+•])|(\d{1,4})[.)])[ \t]+(.*)$"), head = new Regex(@"^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*$");
        static readonly Regex rule = new Regex(@"^ {0,3}([-*_])[ \t]*(\1[ \t]*){2,}$"), under = new Regex(@"^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$"), fence = new Regex(@"^\s*(```|~~~)");
        static readonly Regex target = new Regex(@"^ {0,3}\[([^\]]+)\]:\s+<?(\S+?)>?(\s+[""'(].*)?$");
        static readonly Regex marks = new Regex(@"^ {0,3}#{1,6} |\*\*\S|^[ \t]*([-*+]|\d+[.)]) |^[ \t]*\|.*\|[ \t]*\r?$|^[ \t]*```|\]\(https?:|`[^`\n]+`|\\[(\[]", RegexOptions.Multiline);
        static readonly Regex math = new Regex(@"^\s*(\\\[|\$\$)");

        public static bool IsMarkdown(string text) { return marks.IsMatch(text); }

        public static List<Block> Markdown(string text)
        {
            // marks for sources that ChatGPT and Gemini leave for their own pages
            text = Regex.Replace(text, @"【[^】]*†[^】]*】|:contentReference\[[^\]]*\](\{[^}]*\})?|\uE200[^\uE201]*\uE201|\[cite_(start|end)\]| ?\[cite:[^\]\n]*\]|\[span_\d+\]\((start|end)_span\)", "");
            List<string> lines = new List<string>();
            Dictionary<string, string> links = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            bool code = false;
            foreach (string l in text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
            {
                if (fence.IsMatch(l)) code = !code;
                Match m = code ? Match.Empty : target.Match(l);
                if (m.Success) links[m.Groups[1].Value] = m.Groups[2].Value; else lines.Add(l);
            }

            List<Block> all = new List<Block>();
            List<int> indents = new List<int>();                                // of the open list items
            for (int i = 0; i < lines.Count; )
            {
                string line = lines[i];
                Match m;
                if (line.Trim() == "") { i++; continue; }
                if (fence.IsMatch(line))
                {
                    Block b = new Block("code"); StringBuilder t = new StringBuilder();
                    for (i++; i < lines.Count && !fence.IsMatch(lines[i]); i++) t.Append(t.Length > 0 ? "\n" : "").Append(lines[i]);
                    i++;
                    Run r = new Run(); r.Text = t.ToString(); r.Code = true; b.Runs.Add(r); all.Add(b); continue;
                }
                if ((m = math.Match(line)).Success)                             // a formula on lines of its own
                {
                    string close = m.Groups[1].Value == "$$" ? "$$" : "\\]", t = line.Substring(m.Length);
                    int z = i;
                    while (t.IndexOf(close) < 0 && ++z < lines.Count) t += "\n" + lines[z];
                    if (z < lines.Count)
                    {
                        Block b = new Block("p");
                        Formula(t.Substring(0, t.IndexOf(close)).Trim(), new Run(), b.Runs);
                        b.Runs.AddRange(Inline(t.Substring(t.IndexOf(close) + 2), links));
                        if (b.Text.Trim() != "") all.Add(b);
                        i = z + 1; continue;
                    }
                }
                if (rule.IsMatch(line)) { i++; indents.Clear(); continue; }
                if ((m = head.Match(line)).Success)
                {
                    Block b = new Block("h" + Math.Min(6, m.Groups[1].Length));
                    foreach (Run r in Inline(m.Groups[2].Value, links)) { r.Bold = false; b.Runs.Add(r); }
                    all.Add(b); indents.Clear(); i++; continue;
                }
                if (line.IndexOf('|') >= 0 && i + 1 < lines.Count && lines[i + 1].IndexOf('-') >= 0 && lines[i + 1].IndexOf('|') >= 0 && under.IsMatch(lines[i + 1]))
                {
                    Block b = new Block("table"); b.Rows = new List<List<List<Run>>>();
                    b.Rows.Add(Cells(line, links));
                    for (i += 2; i < lines.Count && lines[i].IndexOf('|') >= 0; i++) b.Rows.Add(Cells(lines[i], links));
                    all.Add(b); indents.Clear(); continue;
                }
                if ((m = item.Match(line)).Success)
                {
                    int indent = m.Groups[1].Value.Replace("\t", "    ").Length;
                    while (indents.Count > 0 && indent < indents[indents.Count - 1]) indents.RemoveAt(indents.Count - 1);
                    if (indents.Count == 0 || indent > indents[indents.Count - 1] + 1) indents.Add(indent);
                    Block b = new Block("li"); b.Level = Math.Min(8, indents.Count - 1);
                    string n = m.Groups[3].Value;
                    if (n != "") { b.Number = Math.Max(1, Number(n)); b.Hindi = n[0] >= '०' && n[0] <= '९'; }
                    StringBuilder t = new StringBuilder(m.Groups[4].Value.Replace("[ ] ", "☐ ").Replace("[x] ", "☑ "));
                    for (i++; i < lines.Count && Plain(lines, i); i++) Join(t, lines[i]);
                    b.Runs = Inline(t.ToString(), links); all.Add(b); continue;
                }
                else
                {
                    Block b = new Block("p"); StringBuilder t = new StringBuilder(Quote(line));
                    for (i++; i < lines.Count && Plain(lines, i); i++) Join(t, Quote(lines[i]));
                    if (!char.IsWhiteSpace(line[0])) indents.Clear();
                    b.Runs = Inline(t.ToString(), links);
                    if (b.Text.Trim() != "") all.Add(b);
                }
            }
            return Levels(all);
        }

        static bool Plain(List<string> lines, int i)
        {
            string l = lines[i];
            return l.Trim() != "" && !item.IsMatch(l) && !head.IsMatch(l) && !rule.IsMatch(l) && !fence.IsMatch(l) && !math.IsMatch(l) && !(l.IndexOf('|') >= 0 && i + 1 < lines.Count && lines[i + 1].IndexOf('|') >= 0 && under.IsMatch(lines[i + 1]));
        }

        /// <summary>The value of digits, also of Hindi ones.</summary>
        public static int Number(string digits) { int n = 0; foreach (char c in digits) n = 10 * n + CharUnicodeInfo.GetDecimalDigitValue(c); return n; }

        static string Quote(string line) { return Regex.Replace(line, @"^\s*(>\s?)+", ""); }

        // ChatGPT shows every line end inside a paragraph as a line end
        static void Join(StringBuilder t, string line) { while (t.Length > 0 && (t[t.Length - 1] == ' ' || t[t.Length - 1] == '\\')) t.Length--; t.Append('\n').Append(line.Trim()); }

        static List<List<Run>> Cells(string line, Dictionary<string, string> links)
        {
            line = line.Trim();
            if (line.StartsWith("|")) line = line.Substring(1);
            if (line.EndsWith("|") && !line.EndsWith("\\|")) line = line.Substring(0, line.Length - 1);
            List<List<Run>> row = new List<List<Run>>();
            foreach (string c in Regex.Split(line, @"(?<!\\)\|")) row.Add(Inline(c.Trim().Replace("\\|", "|"), links));
            return row;
        }

        static readonly Regex inline = new Regex(
            @"\\\((?<math>.{1,1500}?)\\\)|\\\[(?<math>[\s\S]{1,1500}?)\\\]|\$\$(?<math>[^$]+)\$\$|(?<![\w$\\])\$(?=[^\s$])(?<math>[^$\n]*[\\^_=][^$\n]*)(?<=\S)\$(?![\w$])|" +
            @"(?<esc>\\[\\`*_{}\[\]()#+\-.!|~>$<])|(?<br><br\s*/?>)|`+(?<code>[^`]+)`+|" +
            @"!\[(?<img>[^\]]*)\]\([^)\s]+[^)]*\)|\[(?<text>(?:[^\[\]]|\[[^\]]*\])+)\]\(<?(?<url>[^)\s>]+)>?(?:\s+[""'][^)]*)?\)|\[(?<text>[^\[\]]+)\]\[(?<ref>[^\]]*)\]|<(?<auto>https?://[^>\s]+)>|(?<bare>https?://[^\s<>()\[\]""]*[^\s<>()\[\]"".,;:!?।*])|" +
            @"\*\*\*(?<both>\S(?:[\s\S]{0,1500}?\S)?)\*\*\*|\*\*(?<bold>\S(?:[\s\S]{0,1500}?\S)?)\*\*(?!\*)|(?<![\w_])__(?<bold>\S(?:[\s\S]{0,1500}?\S)?)__(?![\w_])|~~(?<strike>\S(?:[\s\S]{0,1500}?\S)?)~~|" +
            @"(?<![\w*])\*(?<it>[^\s*](?:[^*]*[^\s*])?)\*(?![\w*])|(?<![\w_])_(?<it>[^\s_](?:[^_]*[^\s_])?)_(?![\w_])");

        static List<Run> Inline(string text, Dictionary<string, string> links) { List<Run> to = new List<Run>(); Inline(text, new Run(), links, to); return to; }

        static void Inline(string text, Run like, Dictionary<string, string> links, List<Run> to)
        {
            int at = 0;
            for (Match m = inline.Match(text); m.Success; m = m.NextMatch())
            {
                Add(to, like, Decode(text.Substring(at, m.Index - at)));
                at = m.Index + m.Length;
                Run r = like.Same("");
                if (m.Groups["esc"].Success) Add(to, like, m.Value.Substring(1));
                else if (m.Groups["br"].Success) Add(to, like, "\n");
                else if (m.Groups["code"].Success) { r.Code = true; Add(to, r, m.Groups["code"].Value); }
                else if (m.Groups["math"].Success) Formula(m.Groups["math"].Value.Trim(), like, to);
                else if (m.Groups["img"].Success) Add(to, like, m.Groups["img"].Value);
                else if (m.Groups["auto"].Success || m.Groups["bare"].Success) { r.Link = (m.Groups["auto"].Success ? m.Groups["auto"] : m.Groups["bare"]).Value; Add(to, r, r.Link); }
                else if (m.Groups["text"].Success)
                {
                    string url = m.Groups["url"].Value, name = m.Groups["ref"].Value == "" ? m.Groups["text"].Value : m.Groups["ref"].Value;
                    if (m.Groups["ref"].Success && !links.TryGetValue(name, out url)) { Add(to, like, Decode(m.Value)); continue; }
                    if (url.StartsWith("http", StringComparison.OrdinalIgnoreCase) || url.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase)) r.Link = url;
                    Inline(m.Groups["text"].Value, r, links, to);
                }
                else
                {
                    Group g = m.Groups["both"];
                    if (g.Success) r.Bold = r.Italic = true;
                    else if ((g = m.Groups["bold"]).Success) r.Bold = true;
                    else if ((g = m.Groups["strike"]).Success) r.Strike = true;
                    else { g = m.Groups["it"]; r.Italic = true; }
                    Inline(g.Value, r, links, to);
                }
            }
            Add(to, like, Decode(text.Substring(at)));
        }

        static void Add(List<Run> to, Run like, string text)
        {
            if (text == "") return;
            if (to.Count > 0 && to[to.Count - 1].Like(like)) to[to.Count - 1].Text += text; else to.Add(like.Same(text));
        }

        // ---------- formulas: the AI writes them in LaTeX, here they become ordinary text ----------
        static readonly Dictionary<string, string> signs = Signs("times × cdot · div ÷ pm ± mp ∓ le ≤ leq ≤ leqslant ≤ ge ≥ geq ≥ geqslant ≥ lt < gt > ne ≠ neq ≠ approx ≈ equiv ≡ sim ~ simeq ≃ cong ≅ propto ∝ infty ∞ " +
            "sum ∑ prod ∏ int ∫ iint ∬ oint ∮ partial ∂ nabla ∇ to → rightarrow → longrightarrow → Rightarrow ⇒ implies ⇒ Longrightarrow ⇒ leftarrow ← gets ← leftrightarrow ↔ Leftrightarrow ⇔ iff ⇔ uparrow ↑ downarrow ↓ rightleftharpoons ⇌ " +
            "in ∈ notin ∉ ni ∋ subset ⊂ subseteq ⊆ supset ⊃ supseteq ⊇ cup ∪ cap ∩ setminus \\ emptyset ∅ varnothing ∅ forall ∀ exists ∃ neg ¬ land ∧ wedge ∧ lor ∨ vee ∨ oplus ⊕ otimes ⊗ angle ∠ triangle △ perp ⊥ parallel ∥ mid | " +
            "circ ∘ degree ° prime ′ ldots … dots … cdots … vdots ⋮ therefore ∴ because ∵ ast * star ⋆ bullet • langle ⟨ rangle ⟩ lfloor ⌊ rfloor ⌋ lceil ⌈ rceil ⌉ hbar ℏ ell ℓ Re ℜ Im ℑ aleph ℵ " +
            "alpha α beta β gamma γ delta δ epsilon ε varepsilon ε zeta ζ eta η theta θ vartheta θ iota ι kappa κ lambda λ mu μ nu ν xi ξ pi π rho ρ sigma σ varsigma ς tau τ upsilon υ phi φ varphi φ chi χ psi ψ omega ω " +
            "Gamma Γ Delta Δ Theta Θ Lambda Λ Xi Ξ Pi Π Sigma Σ Upsilon Υ Phi Φ Psi Ψ Omega Ω hat \u0302 bar \u0304 overline \u0304 tilde \u0303 dot \u0307 ddot \u0308 vec \u20D7 quad \u2003 qquad \u2003");
        static readonly Regex silent = new Regex("^(text\\w*|math\\w*|operatorname|mbox|boxed|boldsymbol|bm|ce|displaystyle|limits|nolimits|[bB]igg?[lrm]?|left|right|middle|underline|underbrace|overbrace|nonumber|notag|hline)$");
        static readonly Regex single = new Regex(@"^\s*(\d+([.,]\d+)*|[^\W\d_]|d[a-zA-Z]|\\partial ?[a-zA-Z]|\\[a-zA-Z]+(\{[^{}]*\})?)([\^_](\w|\{\w+\}))*\s*$");

        static Dictionary<string, string> Signs(string all)
        {
            Dictionary<string, string> d = new Dictionary<string, string>();
            string[] a = all.Split(' ');
            for (int i = 0; i < a.Length; i += 2) d[a[i]] = a[i + 1];
            return d;
        }

        static void Formula(string s, Run like, List<Run> to)
        {
            for (int i = 0; i < s.Length; )
            {
                char c = s[i];
                if (c == '^' || c == '_')
                {
                    i++;
                    string a = Argument(s, ref i).Trim();
                    if (a == "\\circ") Add(to, like, "°");
                    else if (a == "\\prime") Add(to, like, "′");
                    else Formula(a, Raised(like, c == '^' ? 1 : -1), to);
                }
                else if (c == '\\' && i + 1 < s.Length)
                {
                    string name = Argument(s, ref i).Substring(1), sign;
                    if (name == "\\") { if (to.Count > 0) to[to.Count - 1].Text = to[to.Count - 1].Text.TrimEnd(' '); Add(to, like, "\n"); if (i < s.Length && s[i] == '[' && s.IndexOf(']', i) > 0) i = s.IndexOf(']', i) + 1; while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }
                    else if (name.EndsWith("frac"))
                    {
                        string a = Argument(s, ref i).Trim(), b = Argument(s, ref i).Trim();
                        bool all = like.Up == 0 && Regex.IsMatch(s.Substring(i), @"^\s*([\w({]|\\(?!times|cdot|div|pm|mp|[lg]e|ne|approx|equiv|sim|R|r|to|in|q|text|end|\W))");       // (4/3)πr³, not 4/3πr³
                        if (all) Add(to, like, "(");
                        Bracket(a, !single.IsMatch(a) && !Regex.IsMatch(a, @"^[\w.^{}]+$"), like, to); Add(to, like, "/"); Bracket(b, !single.IsMatch(b), like, to);
                        if (all) Add(to, like, ")");
                    }
                    else if (name.EndsWith("binom")) { Formula(Argument(s, ref i), Raised(like, 1), to); Add(to, like, "C"); Formula(Argument(s, ref i), Raised(like, -1), to); }
                    else if (name == "sqrt")
                    {
                        int z = i < s.Length && s[i] == '[' ? s.IndexOf(']', i) : -1;
                        if (z > 0) { Formula(s.Substring(i + 1, z - i - 1), Raised(like, 1), to); i = z + 1; }
                        string a = Argument(s, ref i);
                        Add(to, like, "√"); Bracket(a, !single.IsMatch(a), like, to);
                    }
                    else if (name == "begin" || name == "end") Argument(s, ref i);
                    else if (silent.IsMatch(name)) { if ((name == "left" || name == "right") && i < s.Length && s[i] == '.') i++; }
                    else if (signs.TryGetValue(name, out sign))
                    {
                        if (char.GetUnicodeCategory(sign[0]) == UnicodeCategory.NonSpacingMark) Formula(Argument(s, ref i), like, to);       // x̄: the mark comes after its letter
                        Add(to, like, sign);
                        if ((char.IsLetter(sign[0]) || sign == "∂" || sign == "∇") && i + 1 < s.Length && s[i] == ' ' && (char.IsLetterOrDigit(s[i + 1]) || s[i + 1] == '\\' && !signs.ContainsKey(Next(s, i + 1)))) i++;     // \pi r is πr
                    }
                    else if (char.IsLetter(name[0])) Add(to, like, name);       // \sin, \log
                    else if (",;:> ".IndexOf(name) >= 0) Blank(like, to);
                    else if (name != "!") Add(to, like, name);
                }
                else
                {
                    if (char.IsWhiteSpace(c) || c == '~' || c == '&') Blank(like, to);
                    else if (c != '{' && c != '}') Add(to, like, c.ToString());
                    i++;
                }
            }
        }

        static void Blank(Run like, List<Run> to) { string t = to.Count == 0 ? "" : to[to.Count - 1].Text; if (t != "" && !char.IsWhiteSpace(t[t.Length - 1])) Add(to, like, " "); }

        static Run Raised(Run like, int up) { Run r = like.Same(""); r.Up = up; return r; }

        static void Bracket(string s, bool on, Run like, List<Run> to) { if (on) Add(to, like, "("); Formula(s.Trim(), like, to); if (on) Add(to, like, ")"); }

        static string Next(string s, int i) { return Argument(s, ref i).Substring(1); }

        /// <summary>What a command or a ^ applies to: a group in braces, a command, or one letter.</summary>
        static string Argument(string s, ref int i)
        {
            while (i < s.Length && s[i] == ' ') i++;
            int a = i;
            if (i >= s.Length) return "";
            if (s[i] == '\\')
            {
                for (i = Math.Min(i + 2, s.Length); i < s.Length && s[i - 1] < 128 && char.IsLetter(s[i - 1]) && s[i] < 128 && char.IsLetter(s[i]); i++) { }
                return s.Substring(a, i - a);
            }
            if (s[i] != '{') return s[i++].ToString();
            for (int deep = 0; i < s.Length; i++)
                if (s[i] == '\\') i++;
                else if (s[i] == '{') deep++;
                else if (s[i] == '}' && --deep == 0) return s.Substring(a + 1, i++ - a - 1);
            i = s.Length;
            return s.Substring(a + 1);
        }

        /// <summary>"&amp;nbsp;" and the like.</summary>
        static string Decode(string s)
        {
            if (s.IndexOf('&') < 0) return s;
            return Regex.Replace(s, @"&(#x?[0-9a-fA-F]+|\w+);", delegate(Match m)
            {
                string n = m.Groups[1].Value;
                int c;
                if (n[0] == '#') return (n[1] == 'x' || n[1] == 'X' ? int.TryParse(n.Substring(2), NumberStyles.HexNumber, null, out c) : int.TryParse(n.Substring(1), out c)) && c >= 32 && c < 0x110000 && (c < 0xD800 || c > 0xDFFF) ? char.ConvertFromUtf32(c) : "";
                switch (n)
                {
                    case "amp": return "&"; case "lt": return "<"; case "gt": return ">"; case "quot": return "\""; case "apos": return "'"; case "nbsp": return " ";
                    case "ndash": return "–"; case "mdash": return "—"; case "hellip": return "…"; case "rsquo": return "’"; case "lsquo": return "‘"; case "ldquo": return "“"; case "rdquo": return "”";
                    case "bull": return "•"; case "times": return "×"; case "deg": return "°"; case "rarr": return "→"; case "copy": return "©";
                }
                return m.Value;
            });
        }

        /// <summary>The highest heading becomes level 1, whatever the AI started with.</summary>
        static List<Block> Levels(List<Block> all)
        {
            int top = 9;
            foreach (Block b in all) if (b.Kind[0] == 'h') top = Math.Min(top, b.Kind[1] - '0');
            foreach (Block b in all) if (b.Kind[0] == 'h') b.Kind = "h" + Math.Min(3, b.Kind[1] - '0' - top + 1);
            return all;
        }

        // ---------- web page text, as the clipboard has it when the user selects and copies ----------
        public static List<Block> Html(string html)
        {
            int a = html.IndexOf("<!--StartFragment-->", StringComparison.OrdinalIgnoreCase), z = html.IndexOf("<!--EndFragment-->", StringComparison.OrdinalIgnoreCase);
            if (a >= 0) html = html.Substring(a + 20, (z > a ? z : html.Length) - a - 20);
            html = Regex.Replace(html, @"<!--[\s\S]*?-->|<(script|style|svg|button)\b[\s\S]*?</\1\s*>", "", RegexOptions.IgnoreCase);
            html = Regex.Replace(html, @"<math\b[\s\S]*?</math\s*>", delegate(Match f)                           // a formula: its LaTeX is inside
            {
                Match t = Regex.Match(f.Value, @"<annotation\b[^>]*>([\s\S]*?)</annotation", RegexOptions.IgnoreCase);
                return t.Success ? "<tex>" + t.Groups[1].Value + "</tex>" : Regex.Replace(f.Value, "<[^>]*>", "");
            }, RegexOptions.IgnoreCase);
            bool tex = false;
            List<Block> all = new List<Block>();
            Stack<Run> look = new Stack<Run>(); look.Push(new Run());
            Stack<int> lists = new Stack<int>();                                // the next number of each open list, 0 for bullets
            Block now = null, table = null;
            int pre = 0;
            foreach (Match m in Regex.Matches(html, @"<(/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>""']|""[^""]*""|'[^']*')*)>|[^<]+|<"))
            {
                string tag = m.Groups[2].Value.ToLowerInvariant();
                bool close = m.Groups[1].Value == "/";
                List<List<Run>> row = table == null || table.Rows.Count == 0 ? null : table.Rows[table.Rows.Count - 1];
                if (tag == "")
                {
                    if (look.Peek().Hidden) continue;
                    string t = Decode(m.Value);
                    if (tex)
                    {
                        if (row == null && now == null) all.Add(now = new Block("p"));
                        if (row == null) Formula(t.Trim(), look.Peek(), now.Runs); else if (row.Count > 0) Formula(t.Trim(), look.Peek(), row[row.Count - 1]);
                        continue;
                    }
                    if (pre == 0) t = Regex.Replace(t, @"\s+", " ");
                    if (row != null) { if (row.Count > 0) Append(row[row.Count - 1], look.Peek(), t); continue; }
                    if (table != null || now == null && t.Trim() == "") continue;
                    if (now == null) all.Add(now = new Block("p"));
                    Append(now.Runs, look.Peek(), t);
                    continue;
                }
                switch (tag)
                {
                    case "b": case "strong": case "i": case "em": case "s": case "del": case "code": case "a": case "span": case "u": case "sup": case "sub":
                        if (close) { if (look.Count > 1) look.Pop(); break; }
                        Run r = look.Peek().Same("");
                        string css = m.Groups[3].Value;
                        if (tag == "b" || tag == "strong") r.Bold = !Regex.IsMatch(css, @"font-weight:\s*(normal|400)");
                        if (tag == "i" || tag == "em") r.Italic = true;
                        if (tag == "s" || tag == "del") r.Strike = true;
                        if (tag == "code") r.Code = true;
                        if (tag == "sup" || tag == "sub") r.Up = tag == "sup" ? 1 : -1;
                        if (tag == "span" && css.IndexOf("katex-html") >= 0) r.Hidden = true;          // the same formula again, drawn letter by letter
                        if (tag == "a") { Match u = Regex.Match(css, @"href\s*=\s*[""']?(https?:[^""'\s>]+)", RegexOptions.IgnoreCase); if (u.Success) r.Link = Decode(u.Groups[1].Value); }
                        look.Push(r); break;
                    case "br": if (row != null && row.Count > 0) Append(row[row.Count - 1], look.Peek(), "\n"); else if (now != null) Append(now.Runs, look.Peek(), "\n"); break;
                    case "tex": tex = !close; break;
                    case "ul": case "ol":
                        if (close) { if (lists.Count > 0) lists.Pop(); }
                        else
                        {
                            Match start = Regex.Match(m.Groups[3].Value, @"\bstart\s*=\s*[""']?([0-9]{1,6})\b");
                            lists.Push(tag == "ul" ? 0 : start.Success ? int.Parse(start.Groups[1].Value) : 1);
                        }
                        now = null; break;
                    case "li":
                        now = null;
                        if (close || row != null) break;
                        if (lists.Count == 0) lists.Push(0);
                        all.Add(now = new Block("li")); now.Level = Math.Min(8, lists.Count - 1); now.Number = lists.Peek();
                        if (now.Number > 0) lists.Push(lists.Pop() + 1);
                        break;
                    case "table": now = null; table = null; if (!close) { all.Add(table = new Block("table")); table.Rows = new List<List<List<Run>>>(); } break;
                    case "tr": if (!close && table != null) table.Rows.Add(new List<List<Run>>()); break;
                    case "td": case "th": if (!close && row != null) row.Add(new List<Run>()); break;
                    case "pre": pre += close ? -1 : 1; now = null; if (!close && row == null) all.Add(now = new Block("code")); break;
                    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": now = null; if (!close && row == null) all.Add(now = new Block(tag)); break;
                    case "p": case "div": case "section": case "article": case "blockquote": case "header":
                        if (now != null && now.Kind == "code" || now != null && now.Text.Trim() == "") break;   // <li><p>text</p></li> is one item
                        now = null; break;
                }
            }
            List<Block> good = new List<Block>();
            foreach (Block b in all)
            {
                if (b.Rows != null) b.Rows.RemoveAll(delegate(List<List<Run>> x) { return x.Count == 0; });
                if (b.Rows != null ? b.Rows.Count > 0 : b.Text.Trim() != "") good.Add(b);
            }
            return Levels(good);
        }

        static void Append(List<Run> to, Run like, string text)
        {
            bool open = to.Count == 0 || to[to.Count - 1].Text.EndsWith(" ") || to[to.Count - 1].Text.EndsWith("\n");
            if (open && !like.Code) text = text.TrimStart(' ');
            Add(to, like, text);
        }

        // ---------- .docx ----------
        const string W = "xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"", Top = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
        const string Rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", Type = "application/vnd.openxmlformats-officedocument.wordprocessingml.";

        /// <param name="first">The document is empty, so a heading at the start is its title.</param>
        /// <param name="table">It comes right below a table.</param>
        public static void Docx(List<Block> all, string path, Standard s, bool first, bool table)
        {
            if (first && all.Count > 1 && all[0].Kind == "h1")
            {
                all[0].Kind = "title";
                bool more = false;
                foreach (Block b in all) more |= b.Kind == "h1";
                if (!more) foreach (Block b in all) if (b.Kind == "h2" || b.Kind == "h3") b.Kind = "h" + (char)(b.Kind[1] - 1);       // the title took level 1, so the rest moves up
            }
            StringBuilder body = new StringBuilder(), nums = new StringBuilder(), rels = new StringBuilder();
            List<string> links = new List<string>();
            int[] open = null, last = null;                                     // the list being written: the kind (1 number, 2 bullet) and last number of each level
            int lists = 0;
            foreach (Block b in all)
            {
                if (b.Rows != null) { if (table) body.Append("<w:p/>"); Table(b, body, links); table = true; continue; }       // with nothing between them, Word makes two tables one
                string p = "";
                if (b.Kind == "li")
                {
                    int kind = b.Number > 0 ? 1 : 2, l = b.Level;
                    if (open == null || open[l] != 0 && open[l] != kind || l == 0 && kind == 1 && b.Number != last[0] + 1)
                    {
                        nums.Append(List(++lists, all, all.IndexOf(b)));
                        open = new int[9]; last = new int[9];
                    }
                    open[l] = kind; last[l] = b.Number;
                    p = "<w:pStyle w:val=\"ListParagraph\"/><w:numPr><w:ilvl w:val=\"" + l + "\"/><w:numId w:val=\"" + lists + "\"/></w:numPr>";
                }
                else if (b.Kind == "title") p = "<w:pStyle w:val=\"Title\"/>";
                else if (b.Kind[0] == 'h') { p = "<w:pStyle w:val=\"Heading" + b.Kind[1] + "\"/>"; open = null; }
                if (table) p += "<w:spacing w:before=\"" + (int)Math.Round(s.Gap * 20) + "\"/>";
                table = false;
                bool plain = b.Kind == "p" || b.Kind == "li";
                if (s.Justify && (b.Kind == "code" || plain && b.Text.IndexOf('\n') >= 0)) p += "<w:jc w:val=\"left\"/>";
                else if (s.Justify && b.Kind == "li") p += "<w:jc w:val=\"both\"/>";
                body.Append("<w:p>").Append(p == "" ? "" : "<w:pPr>" + p + "</w:pPr>");
                Runs(b.Runs, body, links, false);
                body.Append("</w:p>");
            }
            body.Append("<w:p/>");                                              // so the last one keeps its look when Word joins it to the text behind it
            for (int i = 0; i < links.Count; i++) rels.Append("<Relationship Id=\"rId" + (i + 10) + "\" Type=\"" + Rel + "/hyperlink\" Target=\"" + Xml(links[i]) + "\" TargetMode=\"External\"/>");

            Zip zip = new Zip();
            zip.Add("[Content_Types].xml", Top + "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/>" +
                "<Override PartName=\"/word/document.xml\" ContentType=\"" + Type + "document.main+xml\"/><Override PartName=\"/word/styles.xml\" ContentType=\"" + Type + "styles+xml\"/><Override PartName=\"/word/numbering.xml\" ContentType=\"" + Type + "numbering+xml\"/></Types>");
            zip.Add("_rels/.rels", Top + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"" + Rel + "/officeDocument\" Target=\"word/document.xml\"/></Relationships>");
            zip.Add("word/_rels/document.xml.rels", Top + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"" + Rel + "/styles\" Target=\"styles.xml\"/><Relationship Id=\"rId2\" Type=\"" + Rel + "/numbering\" Target=\"numbering.xml\"/>" + rels + "</Relationships>");
            zip.Add("word/document.xml", Top + "<w:document " + W + " xmlns:r=\"" + Rel + "\"><w:body>" + body + "<w:sectPr><w:pgSz w:w=\"11906\" w:h=\"16838\"/><w:pgMar w:top=\"" + Twips(s.Top) + "\" w:right=\"" + Twips(s.Right) + "\" w:bottom=\"" + Twips(s.Bottom) + "\" w:left=\"" + Twips(s.Left) + "\" w:header=\"" + Twips(s.Top / 2) + "\" w:footer=\"" + Twips(s.Bottom / 2) + "\" w:gutter=\"0\"/></w:sectPr></w:body></w:document>");
            zip.Add("word/styles.xml", Styles(s));
            // all abstractNum elements come before all num elements
            StringBuilder num = new StringBuilder();
            for (int i = 1; i <= lists; i++) num.Append("<w:num w:numId=\"" + i + "\"><w:abstractNumId w:val=\"" + i + "\"/></w:num>");
            zip.Add("word/numbering.xml", Top + "<w:numbering " + W + ">" + nums + num + "</w:numbering>");
            zip.Save(path);
        }

        static int Twips(double cm) { return (int)Math.Round(cm * Standard.Cm * 20); }

        /// <summary>The numbering of the list that starts at this block.</summary>
        static string List(int id, List<Block> all, int at)
        {
            int[] kind = new int[9]; int start = Math.Max(1, all[at].Number), level = all[at].Level;
            for (int i = at; i < all.Count && all[i].Kind[0] != 'h'; i++) if (all[i].Kind == "li" && kind[all[i].Level] == 0) kind[all[i].Level] = all[i].Number > 0 ? 1 : 2;
            StringBuilder b = new StringBuilder("<w:abstractNum w:abstractNumId=\"" + id + "\"><w:nsid w:val=\"" + Guid.NewGuid().ToString("N").Substring(0, 8).ToUpperInvariant() + "\"/><w:multiLevelType w:val=\"hybridMultilevel\"/>");
            for (int l = 0; l < 9; l++)
            {
                bool number = kind[l] == 1;
                b.Append("<w:lvl w:ilvl=\"" + l + "\"><w:start w:val=\"" + (l == level ? start : 1) + "\"/><w:numFmt w:val=\"" + (number ? l % 3 == 0 ? all[at].Hindi ? "hindiNumbers" : "decimal" : l % 3 == 1 ? "lowerLetter" : "lowerRoman" : "bullet") + "\"/><w:lvlText w:val=\"" +
                    (number ? "%" + (l + 1) + "." : l % 3 == 0 ? "\uF0B7" : l % 3 == 1 ? "o" : "\uF0A7") + "\"/><w:lvlJc w:val=\"left\"/><w:pPr><w:ind w:left=\"" + 720 * (l + 1) + "\" w:hanging=\"360\"/></w:pPr>");
                string font = number ? null : l % 3 == 0 ? "Symbol" : l % 3 == 1 ? "Courier New" : "Wingdings";
                if (font != null) b.Append("<w:rPr><w:rFonts w:ascii=\"" + font + "\" w:hAnsi=\"" + font + "\" w:hint=\"default\"/></w:rPr>");
                b.Append("</w:lvl>");
            }
            return b.Append("</w:abstractNum>").ToString();
        }

        static void Table(Block t, StringBuilder body, List<string> links)
        {
            int n = 1;
            foreach (List<List<Run>> row in t.Rows) n = Math.Max(n, row.Count);
            body.Append("<w:tbl><w:tblPr><w:tblStyle w:val=\"TableGrid\"/><w:tblW w:w=\"5000\" w:type=\"pct\"/></w:tblPr><w:tblGrid>");
            for (int i = 0; i < n; i++) body.Append("<w:gridCol w:w=\"" + 9026 / n + "\"/>");
            body.Append("</w:tblGrid>");
            for (int y = 0; y < t.Rows.Count; y++)
            {
                body.Append("<w:tr><w:trPr><w:cantSplit/>" + (y == 0 ? "<w:tblHeader/>" : "") + "</w:trPr>");
                for (int x = 0; x < n; x++)
                {
                    body.Append("<w:tc><w:tcPr><w:tcW w:w=\"" + 5000 / n + "\" w:type=\"pct\"/></w:tcPr><w:p><w:pPr>" + (y == 0 && t.Rows.Count > 1 ? "<w:keepNext/>" : "") + "<w:spacing w:after=\"0\"/><w:jc w:val=\"left\"/></w:pPr>");
                    if (x < t.Rows[y].Count) Runs(t.Rows[y][x], body, links, y == 0);
                    body.Append("</w:p></w:tc>");
                }
                body.Append("</w:tr>");
            }
            body.Append("</w:tbl>");
        }

        static void Runs(List<Run> runs, StringBuilder body, List<string> links, bool bold)
        {
            foreach (Run r in runs)
            {
                string p = (r.Link != null ? "<w:rStyle w:val=\"Hyperlink\"/>" : "") + (r.Code ? "<w:rFonts w:ascii=\"Consolas\" w:hAnsi=\"Consolas\" w:cs=\"Consolas\"/>" : "") +
                    (r.Bold || bold ? "<w:b/><w:bCs/>" : "") + (r.Italic ? "<w:i/><w:iCs/>" : "") + (r.Strike ? "<w:strike/>" : "") + (r.Up == 0 ? "" : "<w:vertAlign w:val=\"" + (r.Up > 0 ? "super" : "sub") + "script\"/>");
                if (r.Link != null)
                {
                    if (!links.Contains(r.Link)) links.Add(r.Link);
                    body.Append("<w:hyperlink r:id=\"rId" + (links.IndexOf(r.Link) + 10) + "\" w:history=\"1\">");
                }
                body.Append("<w:r>").Append(p == "" ? "" : "<w:rPr>" + p + "</w:rPr>");
                string[] lines = r.Text.Split('\n');
                for (int i = 0; i < lines.Length; i++) body.Append(i > 0 ? "<w:br/>" : "").Append(lines[i] == "" ? "" : "<w:t xml:space=\"preserve\">" + Xml(lines[i]) + "</w:t>");
                body.Append("</w:r>").Append(r.Link != null ? "</w:hyperlink>" : "");
            }
        }

        static string Xml(string s)
        {
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                if (c == '&') b.Append("&amp;"); else if (c == '<') b.Append("&lt;"); else if (c == '>') b.Append("&gt;"); else if (c == '"') b.Append("&quot;");
                else if (char.IsHighSurrogate(c) && i + 1 < s.Length && char.IsLowSurrogate(s[i + 1])) b.Append(c).Append(s[++i]);
                else if (c == '\t' || c >= ' ' && !char.IsSurrogate(c) && c < '\uFFFE') b.Append(c);
            }
            return b.ToString();
        }

        static string Styles(Standard s)
        {
            string font = Xml(s.Font), hindi = Fonts.Hindi == "" ? font : Xml(Fonts.Hindi);
            string fonts = "<w:rFonts w:ascii=\"" + font + "\" w:hAnsi=\"" + font + "\" w:cs=\"" + hindi + "\"/>";
            string space = "<w:spacing w:before=\"0\" w:after=\"" + (int)Math.Round(s.Gap * 20) + "\" w:line=\"" + (int)Math.Round(s.Lines * 240) + "\" w:lineRule=\"auto\"/>";
            StringBuilder b = new StringBuilder(Top + "<w:styles " + W + "><w:docDefaults><w:rPrDefault><w:rPr>" + fonts + Points(s.Size) + "</w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/><w:qFormat/><w:pPr>" + space + (s.Justify ? "<w:jc w:val=\"both\"/>" : "") + "</w:pPr><w:rPr>" + fonts + Points(s.Size) + "</w:rPr></w:style>" +
                "<w:style w:type=\"character\" w:default=\"1\" w:styleId=\"DefaultParagraphFont\"><w:name w:val=\"Default Paragraph Font\"/><w:uiPriority w:val=\"1\"/><w:semiHidden/></w:style>" +
                "<w:style w:type=\"table\" w:default=\"1\" w:styleId=\"TableNormal\"><w:name w:val=\"Normal Table\"/><w:uiPriority w:val=\"99\"/><w:semiHidden/><w:tblPr><w:tblInd w:w=\"0\" w:type=\"dxa\"/><w:tblCellMar><w:top w:w=\"0\" w:type=\"dxa\"/><w:left w:w=\"108\" w:type=\"dxa\"/><w:bottom w:w=\"0\" w:type=\"dxa\"/><w:right w:w=\"108\" w:type=\"dxa\"/></w:tblCellMar></w:tblPr></w:style>" +
                "<w:style w:type=\"paragraph\" w:styleId=\"ListParagraph\"><w:name w:val=\"List Paragraph\"/><w:basedOn w:val=\"Normal\"/><w:uiPriority w:val=\"34\"/><w:qFormat/><w:pPr><w:ind w:left=\"720\"/></w:pPr></w:style>" +
                "<w:style w:type=\"character\" w:styleId=\"Hyperlink\"><w:name w:val=\"Hyperlink\"/><w:basedOn w:val=\"DefaultParagraphFont\"/><w:uiPriority w:val=\"99\"/><w:rPr><w:color w:val=\"0000FF\"/><w:u w:val=\"single\"/></w:rPr></w:style>" +
                "<w:style w:type=\"table\" w:styleId=\"TableGrid\"><w:name w:val=\"Table Grid\"/><w:basedOn w:val=\"TableNormal\"/><w:uiPriority w:val=\"59\"/><w:tblPr><w:tblBorders>");
            foreach (string side in new string[] { "top", "left", "bottom", "right", "insideH", "insideV" }) b.Append("<w:" + side + " w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"auto\"/>");
            b.Append("</w:tblBorders></w:tblPr></w:style>");
            string[] ids = { "Title", "Heading1", "Heading2", "Heading3" }, names = { "Title", "heading 1", "heading 2", "heading 3" }, roles = { "title", "h1", "h2", "h3" };
            for (int i = 0; i < 4; i++)
                b.Append("<w:style w:type=\"paragraph\" w:styleId=\"" + ids[i] + "\"><w:name w:val=\"" + names[i] + "\"/><w:basedOn w:val=\"Normal\"/><w:next w:val=\"Normal\"/><w:uiPriority w:val=\"" + (i == 0 ? 10 : 9) + "\"/><w:qFormat/><w:pPr><w:keepNext/>" + space + "<w:jc w:val=\"" + (i == 0 ? "center" : "left") + "\"/>" +
                    (i > 0 ? "<w:outlineLvl w:val=\"" + (i - 1) + "\"/>" : "") + "</w:pPr><w:rPr>" + fonts + "<w:b/><w:bCs/><w:color w:val=\"auto\"/>" + Points(s.Points(roles[i])) + "</w:rPr></w:style>");
            return b.Append("</w:styles>").ToString();
        }

        static string Points(double size) { int n = (int)Math.Round(size * 2); return "<w:sz w:val=\"" + n + "\"/><w:szCs w:val=\"" + n + "\"/>"; }
    }

    /// <summary>A zip file without compression: all that a small .docx needs.</summary>
    sealed class Zip
    {
        readonly MemoryStream files = new MemoryStream(), index = new MemoryStream();
        int count;
        static uint[] table;

        static uint Crc(byte[] data)
        {
            if (table == null)
            {
                uint[] t = new uint[256];
                for (uint i = 0; i < 256; i++) { uint c = i; for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320 ^ c >> 1 : c >> 1; t[i] = c; }
                table = t;
            }
            uint crc = 0xFFFFFFFF;
            foreach (byte b in data) crc = table[(crc ^ b) & 0xFF] ^ crc >> 8;
            return ~crc;
        }

        public void Add(string name, string text)
        {
            byte[] n = Encoding.ASCII.GetBytes(name), data = new UTF8Encoding(false).GetBytes(text);
            uint at = (uint)files.Length, crc = Crc(data);
            BinaryWriter f = new BinaryWriter(files), x = new BinaryWriter(index);
            f.Write(0x04034B50); x.Write(0x02014B50); x.Write((ushort)20);
            foreach (BinaryWriter w in new BinaryWriter[] { f, x })
            {
                w.Write((ushort)20); w.Write((ushort)0); w.Write((ushort)0); w.Write((ushort)0); w.Write((ushort)0x21);       // stored, 1 January 1980
                w.Write(crc); w.Write((uint)data.Length); w.Write((uint)data.Length); w.Write((ushort)n.Length); w.Write((ushort)0);
            }
            x.Write((ushort)0); x.Write((ushort)0); x.Write((ushort)0); x.Write((uint)0); x.Write(at); x.Write(n);
            f.Write(n); f.Write(data);
            count++;
        }

        public void Save(string path)
        {
            using (FileStream o = File.Create(path))
            {
                files.WriteTo(o); index.WriteTo(o);
                BinaryWriter w = new BinaryWriter(o);
                w.Write(0x06054B50); w.Write(0); w.Write((ushort)count); w.Write((ushort)count); w.Write((uint)index.Length); w.Write((uint)files.Length); w.Write((ushort)0);
                w.Flush();
            }
        }
    }
}
