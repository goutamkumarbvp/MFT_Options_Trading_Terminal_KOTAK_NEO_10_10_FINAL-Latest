// What the user and the AI have said about a document, as the window beside the page shows it, and what has come of the last answer there: so that it can be kept, changed or taken back.
using System;
using System.Collections.Generic;
using System.Text;

namespace PageSetter
{
    /// <summary>What is to become of an answer.</summary>
    enum Mode
    {
        Into,                                                                   // it goes into the page or sheet
        Chat,                                                                   // it stays in the window, and the file is left alone
        Change                                                                  // the AI changes the page, or the sheet, itself
    }

    /// <summary>One question with its answer.</summary>
    sealed class Turn
    {
        public string Asked, Note = "";                                         // Note: what has come of it, in the user's words
        public volatile string Answer = "";
        public string Shown;                                                    // the answer without the signs for headings and bold letters, once it is complete
        public Question Question;
        public bool Ended;
    }

    static class Talk
    {
        const int Most = 40;                                                    // questions for each window
        static readonly Dictionary<IntPtr, List<Turn>> all = new Dictionary<IntPtr, List<Turn>>();

        /// <summary>What was said beside this window of Word or Excel.</summary>
        public static Turn[] Of(IntPtr window) { List<Turn> t; lock (all) return all.TryGetValue(window, out t) ? t.ToArray() : new Turn[0]; }

        public static void Add(IntPtr window, Turn turn)
        {
            lock (all)
            {
                foreach (IntPtr h in new List<IntPtr>(all.Keys)) if (!Native.There(h)) all.Remove(h);
                List<Turn> t;
                if (!all.TryGetValue(window, out t)) all[window] = t = new List<Turn>();
                if (t.Count == Most) t.RemoveAt(0);
                t.Add(turn);
            }
        }

        public static void Clear(IntPtr window) { lock (all) all.Remove(window); }

        /// <summary>The last questions and answers, for an AI that has not seen them. "" when there are none.</summary>
        /// <param name="letters">How much of each answer.</param>
        public static string Past(IntPtr window, int letters)
        {
            StringBuilder b = new StringBuilder();
            Turn[] t = Array.FindAll<Turn>(Of(window), delegate(Turn x) { return x.Ended && x.Answer != ""; });
            for (int i = Math.Max(0, t.Length - 3); i < t.Length; i++) b.Append("\nI: ").Append(Cut(t[i].Asked, 200)).Append("\nYou: ").Append(Cut(t[i].Answer, letters));
            return b.ToString();
        }

        public static string Cut(string s, int most) { s = Question.Flat(s); return s.Length <= most ? s : s.Substring(0, most).TrimEnd() + "..."; }
    }

    /// <summary>An answer that stands in a Word document, with what stood there before.</summary>
    sealed class Made
    {
        public Question Question;
        public IntPtr Window;
        public string Before, After, Ticket;                                    // the text of the whole document; Ticket: the number of the mark that stood at the place that was asked about
        public int Size, Start, End;                                            // before: the length of the document, and that place
        public List<KeyValuePair<string, string>> Versions = new List<KeyValuePair<string, string>>();       // all that the AI has written for it, as text and as a page
        public int At;                                                          // the one that is there now
    }
}
