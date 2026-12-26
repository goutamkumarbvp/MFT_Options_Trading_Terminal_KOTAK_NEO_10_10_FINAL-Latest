# Tests

## Quick: headings, questions, answers, formulas, settings, grammar, spelling

Linux or macOS with Mono, from this folder:

```sh
mkdir -p /tmp/ps && cp answer.md /tmp/ps && mcs -langversion:3 -main:PageSetter.Tests -r:System.Drawing.dll -r:System.Windows.Forms.dll -resource:../src/words-en.txt,words-en -resource:../src/words-hi.txt,words-hi -out:/tmp/ps/tests.exe Tests.cs ../src/*.cs && mono /tmp/ps/tests.exe
```

## The whole program against a stand-in for Word 2019 and later

`fakeword.py` is a small Word in its own process: Word's window classes, its COM objects, the styles of Word 2019 and of Microsoft 365, tables, lists, fields, bookmarks, steps for Ctrl+Z, Protected View, Read Mode, documents that others have open too, dialogs that turn calls away. It refuses every name and every number of arguments that Microsoft's interop file for Word 2013 and later does not have. The tests type, paste, undo, ask and press Copy like a person, while the real `PageSetter.exe` runs next to it. `RUN-ALL.bat` builds it and opens the stand-in as `winword.exe`, which is the first test. No test goes online: `browser.py` plays the websites of ChatGPT, Claude, Gemini and the user's own AI, `OwnAi.cs` plays an AI that is a program.

```sh
PS_WORK=/path/to/work ./run.sh              # all, about 5 minutes
PS_WORK=/path/to/work ./run.sh ask paste    # some
```

It is not Word: layout, Ctrl+Z and how Word joins inserted text are only as good as the stand-in. Try changes in real Word too.

The work folder needs:

- `wp1`, `wp2`, `wp3`: 64-bit Wine prefixes with Wine Mono 8.1 (`wine-mono-8.1.0-x86.msi`), and in `C:\ps\env` a Python 3.12 venv made with uv, with pywin32 and lxml. Make one and copy it.
- `word15.json`: `python interop.py Microsoft.Office.Interop.Word.dll word15.json`, with the dll from the NuGet package Microsoft.Office.Interop.Word 15.0.4797.1004 (needs dnfile).
- Xvfb.

## The word lists

`words.py` makes `src/words-en.txt` and `src/words-hi.txt` for the spelling checker. Where to get SCOWL, wordfreq and codespell, and the order of the arguments, is written at its top.
