// An answer of an AI that is asked directly, by Local.cs or Account.cs, while the user goes on working.
using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;

namespace PageSetter
{
    /// <summary>Something that was not done. The message is for the user.</summary>
    sealed class Refused : Exception
    {
        public readonly string Code;                                            // what the other side calls it, "" when it has said nothing
        public readonly int Status;                                             // of the web, 0 when there was no connection

        public Refused(string why) : this(why, "", -1) { }
        public Refused(string why, string code, int status) : base(why) { Code = code; Status = status; }
    }

    /// <summary>An answer that is on its way. There is one at most: the next question ends it.</summary>
    sealed class Reply
    {
        public delegate void Progress(string text, bool ended);

        static readonly object one = new object();
        static Reply going;

        readonly Progress so;
        HttpWebRequest request;
        int told = Environment.TickCount - 1000;

        Reply(Progress so) { this.so = so; }

        /// <param name="ask">Asks, on a thread of its own, and returns the whole answer.</param>
        /// <param name="so">Gets what there is so far, now and then, and in the end the whole answer.</param>
        /// <param name="failed">Gets the reason when there will be none. Neither is called any more once nobody waits.</param>
        public static void Begin(Converter<Reply, string> ask, Progress so, Action<string> failed)
        {
            Reply r = new Reply(so);
            Take(r);
            Run(delegate
            {
                string text = "", why = null;
                try { text = ask(r).Trim(); if (text == "") why = "Usne khali jawab diya."; }
                catch (Exception e) { if (r.Wanted && !(e is Refused)) Disk.Log(e); why = e.Message; }
                lock (one) { if (going != r) return; going = null; }
                if (why == null) so(text, true); else failed(why);
            });
        }

        /// <summary>Puts this in the place of the one that is on its way.</summary>
        static void Take(Reply r)
        {
            HttpWebRequest old;
            lock (one) { old = going == null ? null : going.request; going = r; }
            if (old != null) old.Abort();
        }

        /// <summary>Nobody waits for the answer any more. The AI stops too: it sees that the line is dead.</summary>
        public static void Stop() { Take(null); }

        /// <summary>Whether somebody still waits for it.</summary>
        public bool Wanted { get { lock (one) return going == this; } }

        /// <summary>What it is busy with, to be ended with it.</summary>
        public HttpWebRequest Now { set { bool wanted; lock (one) { request = value; wanted = going == this; } if (!wanted) value.Abort(); } }

        /// <summary>Whether it is time to tell what there is so far: not with every word.</summary>
        public bool Due { get { return Environment.TickCount - told >= 300 && Wanted; } }

        public void So(string text) { told = Environment.TickCount; so(text, false); }

        public static Thread Run(ThreadStart what) { Thread t = new Thread(what); t.IsBackground = true; t.Start(); return t; }

        /// <summary>Sends that, and gives what comes back, to be read while it comes.</summary>
        public static StreamReader Post(HttpWebRequest r, string type, string text)
        {
            byte[] body = Encoding.UTF8.GetBytes(text);
            r.Method = "POST"; r.ContentType = type; r.ContentLength = body.Length;
            using (Stream s = r.GetRequestStream()) s.Write(body, 0, body.Length);
            return Get(r);
        }

        public static StreamReader Get(HttpWebRequest r)
        {
            HttpWebResponse a = (HttpWebResponse)r.GetResponse();
            if ((int)a.StatusCode > 299) { a.Close(); throw new IOException("Not here: " + a.StatusCode); }        // it would send us somewhere else
            return new StreamReader(a.GetResponseStream(), Encoding.UTF8);
        }
    }
}
