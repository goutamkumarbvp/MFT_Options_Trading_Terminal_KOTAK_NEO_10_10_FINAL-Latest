// Plays the user's own AI program for test_own_ai.py: the person in front of it pastes the question, sends it, and copies the answer.
using System;
using System.IO;
using System.Windows.Forms;

static class OwnAi
{
    [STAThread]
    static void Main()
    {
        Form f = new Form(); f.Text = "Meri AI";
        Timer t = new Timer(); t.Interval = 700;
        int n = 0;
        t.Tick += delegate
        {
            n++;
            if (n == 1) File.WriteAllText(Path.Combine(Environment.GetEnvironmentVariable("PS_OUT"), "own-" + Environment.GetEnvironmentVariable("PS_TEST") + ".txt"), Environment.CurrentDirectory + "\n" + Clipboard.GetText().Replace("\r\n", "\n"));
            if (n == 2) Clipboard.SetText("## Suraj\n\nSuraj ek **tara** hai.\n\n- Garam\n- Bada");
            if (n == 5) f.Close();
        };
        f.Shown += delegate { t.Start(); };
        Application.Run(f);
    }
}
