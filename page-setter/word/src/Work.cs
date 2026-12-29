// What the AI can do with text that stands in Word already, with one click in the small window: put it right, make it shorter, translate it...
using System.Collections.Generic;

namespace PageSetter
{
    /// <summary>One entry of that list.</summary>
    sealed class Work
    {
        public readonly string Label, Order;                                    // Order: what the AI is told, null for the user's own words
        public readonly bool Instead, Page;                                     // Instead: the answer takes the place of the text; Page: it is about the whole document, not what is selected

        Work(string label, string order, bool instead, bool page) { Label = label; Order = order; Instead = instead; Page = page; }

        const string same = " Keep its language and script, and all names, numbers and dates. One line for each paragraph, in the same order.", text = " Keep all names, numbers and dates. One line for each paragraph, in the same order.";

        public static readonly Work Better = new Work("Behtar likho", "Write the text below better: clear, correct and easy to read. Add nothing that is not there." + same, true, false),
            Shorter = new Work("Chhota karo", "Make the text below about half as long. Keep what matters." + same, true, false),
            Tabled = new Work("Text se table banao", "Put the text below into one table with fitting headings. Copy all names, numbers and dates exactly, and add nothing.", false, false);

        /// <summary>In the order of the menu; null is a line between two groups.</summary>
        public static readonly Work[] All =
        {
            new Work("Galtiyan theek karo", "Correct the spelling and grammar of the text below. Change nothing else." + same, true, false),
            Better,
            new Work("Sarkari bhasha me likho", "Write the text below in the formal language of an Indian office letter. Add nothing that is not there." + same, true, false),
            Shorter,
            new Work("Vistar se likho", "Write the text below in more detail, about twice as long. Do not make up facts, names or figures." + same, true, false),
            null,
            new Work("Hindi me badlo", "Translate the text below into simple, correct Hindi in Devanagari script." + text, true, false),
            new Work("English me badlo", "Translate the text below into simple, correct English." + text, true, false),
            null,
            new Work("Saaransh neeche likho", "Sum up the text below in a few short points, in its own language and script.", false, false),
            new Work("Poore page ka saaransh", "Sum up the document below in a few short points, in its own language and script.", false, true),
            new Work("Mera sawal, poore page ke baare me", null, false, true),
            null,
            Tabled,
            new Work("Khaas baatein aur kaam ki list", "From the document below write three short lists with headings, in its own language and script: the main points; what is to be done, by whom and until when; questions that are still open. Leave out a list that would be empty, and make nothing up.", false, true),
        };
    }
}
