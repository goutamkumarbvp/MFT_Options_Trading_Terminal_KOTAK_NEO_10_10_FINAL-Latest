# Tests

## Quick: headings, questions, answers, formulas, settings

Linux or macOS with Mono, from this folder:

```sh
mkdir -p /tmp/ps && cp answer.md /tmp/ps && mcs -langversion:3 -main:PageSetter.Tests -r:System.Drawing.dll -r:System.Windows.Forms.dll -out:/tmp/ps/tests.exe Tests.cs ../src/*.cs && mono /tmp/ps/tests.exe
```

## The whole program against a stand-in for Word 2007

`fakeword.py` is a small Word in its own process: Word's window classes, its COM objects, styles of 2007, tables, lists, fields, bookmarks, dialogs that turn calls away. It refuses every name and every number of arguments that Microsoft's Word 2007 interop file does not have. The tests type, paste, undo, ask and press Copy like a person, while the real `PageSetter.exe` runs next to it. `RUN-ALL.bat` builds it and opens the stand-in as `winword.exe`, which is the first test. No test goes online: `browser.py` plays the websites of ChatGPT, Claude, Gemini and the user's own AI, `OwnAi.cs` plays an AI that is a program.

```sh
PS_WORK=/path/to/work ./run.sh              # all, about 4 minutes
PS_WORK=/path/to/work ./run.sh ask paste    # some
```

It is not Word: layout, Ctrl+Z and how Word joins inserted text are only as good as the stand-in. Try changes in real Word too.

The work folder needs:

- `wp1`, `wp2`, `wp3`: 64-bit Wine prefixes with Wine Mono 8.1 (`wine-mono-8.1.0-x86.msi`), and in `C:\ps\env` a Python 3.12 venv made with uv, with pywin32 and lxml. Make one and copy it.
- `word12.json`: `python interop.py Microsoft.Office.Interop.Word.dll word12.json`, with the dll from the NuGet package Microsoft.Office.Interop.Word 12.0.4518.1014 (needs dnfile).
- `py`: a Linux venv with mcp, for `chatgpt_app` only.
- Xvfb.
