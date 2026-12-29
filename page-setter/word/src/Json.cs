// JSON, the form in which AIs and other programs speak with each other.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace PageSetter
{
    static class Json
    {
        /// <summary>What a text says: a Dictionary, a List, a string, a double, a bool, or null. Null also when it is no JSON, or not all of it.</summary>
        public static object Read(string s)
        {
            int at = 0;
            try { return Value(s, ref at, 0); }
            catch (FormatException) { return null; }
            catch (OverflowException) { return null; }
        }

        static object Value(string s, ref int at, int deep)
        {
            char c = Next(s, ref at);
            if (c == '"') return Quote(s, ref at);
            if (c == '{' || c == '[')
            {
                Dictionary<string, object> named = c == '{' ? new Dictionary<string, object>() : null;
                List<object> all = new List<object>();
                object made = named == null ? all : (object)named;
                char end = named == null ? ']' : '}';
                at++;
                if (deep > 100) throw new FormatException();
                if (Next(s, ref at) == end) { at++; return made; }
                for (; ; at++)
                {
                    string name = null;
                    if (named != null)
                    {
                        if (Next(s, ref at) != '"') throw new FormatException();
                        name = Quote(s, ref at);
                        if (Next(s, ref at) != ':') throw new FormatException();
                        at++;
                    }
                    object value = Value(s, ref at, deep + 1);
                    if (named == null) all.Add(value); else named[name] = value;
                    char then = Next(s, ref at);
                    if (then == end) { at++; return made; }
                    if (then != ',') throw new FormatException();
                }
            }
            int from = at;
            while (at < s.Length && " \t\r\n,]}".IndexOf(s[at]) < 0) at++;
            string word = s.Substring(from, at - from);
            return word == "null" ? null : word == "true" ? true : word == "false" ? (object)false : double.Parse(word, NumberStyles.Float, CultureInfo.InvariantCulture);
        }

        /// <summary>The next letter that is not a blank.</summary>
        static char Next(string s, ref int at)
        {
            while (at < s.Length && " \t\r\n".IndexOf(s[at]) >= 0) at++;
            if (at == s.Length) throw new FormatException();
            return s[at];
        }

        static string Quote(string s, ref int at)
        {
            int from = ++at;
            for (; at < s.Length; at++)
                if (s[at] == '\\') at++;
                else if (s[at] == '"') return Plain(s.Substring(from, at++ - from));
            throw new FormatException();
        }

        /// <summary>What stands there under these names, one inside the other. Null when nothing does.</summary>
        public static object Get(object o, params string[] names)
        {
            foreach (string name in names) { Dictionary<string, object> d = o as Dictionary<string, object>; if (d == null || !d.TryGetValue(name, out o)) return null; }
            return o;
        }

        public static string Text(object o, params string[] names) { return Get(o, names) as string ?? ""; }

        public static List<object> All(object o, params string[] names) { return Get(o, names) as List<object> ?? new List<object>(); }

        public static string Quoted(string s)
        {
            StringBuilder b = new StringBuilder(s.Length + s.Length / 16 + 2).Append('"');
            foreach (char c in s)
                if (c == '"' || c == '\\') b.Append('\\').Append(c);
                else if (c == '\n') b.Append("\\n");
                else if (c < ' ' || c >= '\uD800' && c < '\uE000' || c == '\u2028' || c == '\u2029') b.Append("\\u").Append(((int)c).ToString("x4"));
                else b.Append(c);
            return b.Append('"').ToString();
        }

        /// <summary>The text between two quotes.</summary>
        public static string Plain(string s)
        {
            if (s.IndexOf('\\') < 0) return s;
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < s.Length; i++)
            {
                if (s[i] != '\\' || i + 1 == s.Length) { b.Append(s[i]); continue; }
                char c = s[++i];
                int n;
                if (c == 'u' && i + 4 < s.Length && int.TryParse(s.Substring(i + 1, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out n)) { b.Append((char)n); i += 4; }
                else b.Append(c == 'n' ? '\n' : c == 't' ? '\t' : c == 'r' ? '\r' : c == 'b' ? '\b' : c == 'f' ? '\f' : c);
            }
            return b.ToString();
        }
    }
}
