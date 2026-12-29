# Tests

## Quick: headings, parts of a letter, questions, answers, tables, formulas, settings, grammar, spelling

Linux or macOS with Mono, from this folder:

```sh
mkdir -p /tmp/ps && cp -r answer.md drive /tmp/ps && mcs -langversion:3 -main:PageSetter.Tests -r:System.Drawing.dll -r:System.Windows.Forms.dll -r:System.Xml.dll -r:System.Security.dll -resource:../src/words-en.txt,words-en -resource:../src/words-hi.txt,words-hi -out:/tmp/ps/tests.exe Tests.cs ../src/*.cs && mono /tmp/ps/tests.exe
```

The program is compiled on the user's computer by the compiler that comes with Windows, which knows C# 5 at most and refuses some things that later compilers take: a name with two meanings in one block, for example. The C# compiler of Mono 3.2.8 (`mono-mcs_3.2.8+dfsg-4ubuntu4_all.deb` from old-releases.ubuntu.com) is as strict. It runs without being installed; build with it before a release:

```sh
mono mcs.exe -langversion:3 -codepage:65001 -noconfig -nostdlib -target:winexe -out:/tmp/ps/old.exe -r:mscorlib.dll -r:System.dll -r:System.Drawing.dll -r:System.Windows.Forms.dll -r:System.Xml.dll -r:System.Security.dll ../src/*.cs      # the five from the NuGet package Microsoft.NETFramework.ReferenceAssemblies.net20
```

## The whole program against stand-ins for Word and Excel 2007 and every later version

`test_box.py` uses the small window for questions; `test_copilot.py` talks there, has answers written again and taken back, and lets the AI change the page; `test_acts.py` lets it work in a sheet, also in one with a filter; `test_sheets.py` brings the data of Google Sheets; `test_local.py` has an AI on this computer, which `fakeai.py` plays as Ollama and LM Studio talk, and has text in the page worked on; `test_account.py` signs in with ChatGPT and has it answer by itself, in Word and in Excel, and tries all that can go wrong with that: `fakegpt.py` plays OpenAI for it, with a certificate that is made and trusted only for the test; `test_beside.py` does it with the browser this Windows has (on GitHub), and a page of its own in the place of the AI.

`fakeword.py` is a small Word in its own process: Word's window classes, its COM objects, the styles of each version, tables, lists, fields, bookmarks, steps for Ctrl+Z, Protected View, Read Mode, documents that others have open too, dialogs that turn calls away. It refuses every name that the version it plays does not have, and every wrong number of arguments. `fakeexcel.py` is a small Excel of the same kind, with sheets, merged and protected cells, number formats and formulas. `drive/` is a small Google Drive with made-up files, one of each kind that Page Setter reads itself; the tests put it where Google's app would show it. The tests type, paste, undo, ask and press Copy like a person, while the real `PageSetter.exe` runs next to it. `RUN-ALL.bat` builds it and opens the stand-in as `winword.exe`, which is the first test. No test goes online: `browser.py` plays the websites of ChatGPT, Claude, Gemini and the user's own AI, and the person who pastes files and question there and presses Copy; `drag.py` drags files as Explorer does; `OwnAi.cs` plays an AI that is a program. The answers are in `answers.json`, by a word of the question; a test can bring its own. `speed` has limits for the time that things take and for the number of questions to Word, which is what makes a program like this slow. `trouble` damages and locks files, and takes the program off the computer. `long` works for a minute without a pause and looks at what the program holds on to.

```sh
PS_WORK=/path/to/work ./run.sh                      # all, about 14 minutes, as Office 2016 and later
PS_WORK=/path/to/work ./run.sh ask paste            # some
PS_WORK=/path/to/work VERSION=12.0 ./run.sh         # as Word 2007, and RUN-ALL.bat on a computer with only .NET 3.5
PS_WORK=/path/to/work ./run.sh ask@14.0 ask@15.0    # as Word 2010 and Word 2013
```

They are not Word and Excel: layout, Ctrl+Z, how Word joins inserted text and how a letterhead goes from one file to another are only as good as the stand-ins. Try changes in the real ones too.

The work folder needs:

- `wp1`, `wp2`, `wp3`: 64-bit Wine prefixes with Wine Mono 8.1 (`wine-mono-8.1.0-x86.msi`), and in `C:\ps\env` a Python 3.12 venv made with uv, with pywin32 and lxml. Make one and copy it.
- The names in Word 2007, 2010, and 2013 and later, from NuGet packages (needs dnfile):
  - `word12.json`: `python interop.py Microsoft.Office.Interop.Word.dll word12.json`, with the dll of Microsoft.Office.Interop.Word 12.0.4518.1014.
  - `word15.json`: the same with 15.0.4797.1004.
  - `word14.json`: `python interop.py Microsoft.Office.Interop.Word.dll word14.json WordApi.dll 14`, with the dll of 15.0.4797.1004, and the one of NetOfficeFw.Word 1.9.0, which says since when Word has each name.
- The names in Excel, made in the same way: `excel12.json`, `excel14.json` and `excel15.json`, with the dll of Microsoft.Office.Interop.Excel 12.0.4518.1014, 14.0.0 and 15.0.4420.1017.
- Xvfb.

## On a real Windows

`windows.py` runs on GitHub's Windows with every pull request that changes something here (`.github/workflows/page-setter.yml`): `RUN-ALL.bat` as a user starts it, or the setup in every way it can be used, the quick checks with Windows' own compiler, then the tests that need no browser, in four parts side by side. There is no Word on it, so these run against the stand-in too. The results are shown at the pull request; logs and pictures of the screen are in the artifact of the run.

## The word lists

`words.py` makes `src/words-en.txt` and `src/words-hi.txt` for the spelling checker. Where to get SCOWL, wordfreq and codespell, and the order of the arguments, is written at its top.
