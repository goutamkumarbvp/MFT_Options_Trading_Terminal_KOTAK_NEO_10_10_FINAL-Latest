# Tests

## Quick: headings, questions, answers, formulas, settings, grammar, spelling

Linux or macOS with Mono, from this folder:

```sh
mkdir -p /tmp/ps && cp answer.md /tmp/ps && mcs -langversion:3 -main:PageSetter.Tests -r:System.Drawing.dll -r:System.Windows.Forms.dll -resource:../src/words-en.txt,words-en -resource:../src/words-hi.txt,words-hi -out:/tmp/ps/tests.exe Tests.cs ../src/*.cs && mono /tmp/ps/tests.exe
```

## The whole program against a stand-in for Word 2007 and every later version

`fakeword.py` is a small Word in its own process: Word's window classes, its COM objects, the styles of each version, tables, lists, fields, bookmarks, steps for Ctrl+Z, Protected View, Read Mode, documents that others have open too, dialogs that turn calls away. It refuses every name that the version it plays does not have, and every wrong number of arguments. The tests type, paste, undo, ask and press Copy like a person, while the real `PageSetter.exe` runs next to it. `RUN-ALL.bat` builds it and opens the stand-in as `winword.exe`, which is the first test. No test goes online: `browser.py` plays the websites of ChatGPT, Claude, Gemini and the user's own AI, `OwnAi.cs` plays an AI that is a program.

```sh
PS_WORK=/path/to/work ./run.sh                      # all, about 6 minutes, as Word 2016 and later
PS_WORK=/path/to/work ./run.sh ask paste            # some
PS_WORK=/path/to/work VERSION=12.0 ./run.sh         # as Word 2007, and RUN-ALL.bat on a computer with only .NET 3.5
PS_WORK=/path/to/work ./run.sh ask@14.0 ask@15.0    # as Word 2010 and Word 2013
```

It is not Word: layout, Ctrl+Z and how Word joins inserted text are only as good as the stand-in. Try changes in real Word too.

The work folder needs:

- `wp1`, `wp2`, `wp3`: 64-bit Wine prefixes with Wine Mono 8.1 (`wine-mono-8.1.0-x86.msi`), and in `C:\ps\env` a Python 3.12 venv made with uv, with pywin32 and lxml. Make one and copy it.
- The names in Word 2007, 2010, and 2013 and later, from NuGet packages (needs dnfile):
  - `word12.json`: `python interop.py Microsoft.Office.Interop.Word.dll word12.json`, with the dll of Microsoft.Office.Interop.Word 12.0.4518.1014.
  - `word15.json`: the same with 15.0.4797.1004.
  - `word14.json`: `python interop.py Microsoft.Office.Interop.Word.dll word14.json WordApi.dll 14`, with the dll of 15.0.4797.1004, and the one of NetOfficeFw.Word 1.9.0, which says since when Word has each name.
- Xvfb.

## The word lists

`words.py` makes `src/words-en.txt` and `src/words-hi.txt` for the spelling checker. Where to get SCOWL, wordfreq and codespell, and the order of the arguments, is written at its top.
