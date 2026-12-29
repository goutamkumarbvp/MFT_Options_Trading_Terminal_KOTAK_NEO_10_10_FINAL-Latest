#!/bin/bash
# run.sh [test[:data][@version]]...  Runs RUN-ALL.bat as a user does, which builds Page Setter and opens Word (the stand-in), then the tests
# with that program, up to three at a time, each in its own test Windows. PS_WORK is the work folder described in README.md. VERSION is the
# Word that the stand-in plays, unless a test names another: 12.0 (Word 2007, and RUN-ALL.bat on a computer with only .NET 3.5), 14.0
# (Word 2010), 15.0 (Word 2013), or 16.0 (Word 2016 and every later one).
W=$(realpath "${PS_WORK:?set PS_WORK to the work folder}"); HERE=$(dirname "$(realpath "$0")"); WORD=$(realpath "$HERE/.."); export LC_ALL=C.UTF-8
VERSION=${VERSION:-16.0}; [ $# -gt 0 ] || set -- new_page $([ $VERSION = 16.0 ] && echo new_page:365) paste letter old_file ask ask:joins again closed typing documents answers new_word two_words ai own_ai grammar review window window:ask box copilot acts acts:more sheets local local:more local:model local:table account account:excel account:trouble wide_table template template:typed template:more table excel cells files drive speed trouble trouble:temp long
dos() { echo "Z:$1" | tr / '\\'; }
win() { local n=$1 e=(); shift; while [[ $1 == *=* ]]; do e+=("$1"); shift; done
  env -i HOME="$HOME" PATH=/usr/bin:/bin LC_ALL=C.UTF-8 WINEPREFIX="$W/wp$n" WINEDEBUG=-all DISPLAY=:$((90 + n)) PS_WORD=$VERSION PYTHONUTF8=1 PYTHONDONTWRITEBYTECODE=1 "${e[@]}" /usr/lib/wine/wine64 "$@"; }
python() { sed -n 's/^home = //p' "$W/wp$1/drive_c/ps/env/pyvenv.cfg" | tr -d '\r'; }
home() { local d; for d in "$W/wp$1"/drive_c/users/*/AppData/Local; do echo "$d/PageSetter"; done; }

for n in 1 2 3; do pgrep -f "Xvfb :$((90 + n)) " >/dev/null || { setsid Xvfb :$((90 + n)) -screen 0 1366x768x24 >/dev/null 2>&1 & }; done; sleep 1
if [ -z "$NOBUILD" ]; then
  for n in 1 2 3; do                                                            # links open in the browser that browser.py plays, without a console
    py=$(python $n); p="$W/wp$n/drive_c/$(echo "${py#C:\\}" | tr '\\' /)"; cp "$p/pythonw.exe" "$p/chrome.exe"
    # a desktop of its own, as Windows has: without one, and without a window manager, Wine waits two seconds whenever a window is hidden
    win $n reg.exe add 'HKCU\Software\Wine\Explorer' /v Desktop /d Default /f >/dev/null 2>&1; win $n reg.exe add 'HKCU\Software\Wine\Explorer\Desktops' /v Default /d 1366x768 /f >/dev/null 2>&1
    win $n reg.exe add 'HKCR\https' /v 'URL Protocol' /d '' /f >/dev/null 2>&1; win $n reg.exe add 'HKCR\https\shell\open\command' /ve /d "\"$py\\chrome.exe\" \"$(dos "$HERE/browser.py")\" \"%1\"" /f >/dev/null 2>&1
  done
  for n in 1 2 3; do mkdir -p "$W/wp$n/drive_c/Meri AI"; mcs -target:winexe -r:System.Windows.Forms.dll -out:"$W/wp$n/drive_c/Meri AI/meri-ai.exe" "$HERE/OwnAi.cs"; done
  # winword.exe, found the way Windows finds it, opens the stand-in with test_run_all.py when it is asked for a new page (/w). One is
  # running already, without a window: Microsoft 365 loads itself in advance
  o="$W/wp1/drive_c/Program Files/Microsoft Office/root/Office16"; word='C:\Program Files\Microsoft Office\root\Office16\WINWORD.EXE'; mkdir -p "$o"
  echo "class P { static void Main(string[] a) { if (a.Length == 1 && a[0] == \"/w\") System.Diagnostics.Process.Start(@\"$(python 1)\\python.exe\", @\"$(dos "$HERE/test_run_all.py")\").WaitForExit(); else System.Threading.Thread.Sleep(90000); } }" >"$W/winword.cs"
  mcs -out:"$o/WINWORD.EXE" "$W/winword.cs"; win 1 reg.exe add 'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\winword.exe' /ve /d "$word" /f >/dev/null 2>&1
  win 1 "$word" -Embedding >/dev/null 2>&1 </dev/null &
  net=("$W"/wp1/drive_c/windows/Microsoft.NET/Framework*)                        # an old computer: Windows 7 comes with .NET 3.5, but not with .NET 4
  whole() { local f; for f in "${net[@]}"; do [ -f "$f/csc4.exe" ] && mv "$f/csc4.exe" "$f/v4.0.30319/csc.exe" && rm "$f/v3.5/csc.exe"; done; }; trap whole EXIT; whole
  [ $VERSION = 12.0 ] && for f in "${net[@]}"; do cp "$f/v2.0.50727/csc.exe" "$f/v3.5/csc.exe"; mv "$f/v4.0.30319/csc.exe" "$f/csc4.exe"; done
  u=$(dirname "$(dirname "$(dirname "$(home 1)")")"); d="$u/Downloads/My Files/word"; rm -rf "$d"; mkdir -p "$d"; cp -r "$WORD"/{RUN-ALL.bat,src} "$d/"
  # Wine's own fc.exe is empty
  echo 'using System.IO; class P { static int Main(string[] a) { return !File.Exists(a[1]) || !File.Exists(a[2]) ? 2 : File.ReadAllText(a[1]) == File.ReadAllText(a[2]) ? 0 : 1; } }' >"$W/fc.cs"; mcs -out:"$d/fc.exe" "$W/fc.cs"
  rm -f "$(home 1)"/{PageSetter.exe,source.txt,settings.txt} "$W"/browser-run_all-*.json "$W"/{out-run_all,again}.txt
  for out in build again; do [ $out = again ] && printf 'Ai = Claude\r\n' >"$(home 1)/settings.txt"; (cd "$d"; win 1 PS_OUT="$(dos "$W")" PS_TEST=run_all cmd.exe /c RUN-ALL.bat </dev/null >"$W/$out.txt" 2>&1); done
  [ -f "$(home 1)/PageSetter.exe" ] || { cat "$W/build.txt" "$(home 1)/build.txt"; exit 1; }
  for i in $(seq 40); do grep -qaE "^[0-9]+ ok|Traceback" "$W/out-run_all.txt" 2>/dev/null && break; sleep 0.5; done
  echo "== run_all"; grep -aE "^(ok|FAIL) |^[0-9]+ ok|Traceback|Error" "$W/out-run_all.txt" || { echo "FAIL Word did not open"; cat "$W/build.txt"; }
  win 1 taskkill.exe /f /im WINWORD.EXE >/dev/null 2>&1 </dev/null
  # Word was closed and is opened again, as a new process, while Page Setter goes on
  win 1 PS_OUT="$(dos "$W")" PS_TEST=word_again "$(python 1)\python.exe" "$(dos "$HERE/test_new_page.py")" >/dev/null 2>&1 </dev/null
  echo "== word_again"; grep -aE "^(ok|FAIL) |^[0-9]+ ok|Traceback|Error" "$W/out-word_again.txt" || echo "FAIL no result"
  # an older Page Setter is running, from before there was source.txt, and this computer has no Word
  win 1 reg.exe delete 'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\winword.exe' /f >/dev/null 2>&1; rm -f "$(home 1)"/{source.txt,old-*.exe}
  (cd "$d"; win 1 PS_OUT="$(dos "$W")" PS_TEST=upgrade cmd.exe /c RUN-ALL.bat </dev/null >"$W/upgrade.txt" 2>&1)
  { echo "== upgrade"; for t in "taiyar ho raha hai" "Word nahi mila"; do grep -q "$t" "$W/upgrade.txt" && echo "ok   $t" || echo "FAIL $t"; done
    [ "$(ls "$(home 1)"/old-*.exe 2>/dev/null | wc -l)" = 1 ] && [ -f "$(home 1)/source.txt" ] && echo "ok   purana band hua, naya laga" || echo "FAIL purana Page Setter nahi badla"
    [ $VERSION = 12.0 ] && { grep -qa "v2.0.50727" "$(home 1)/PageSetter.exe" && echo "ok   .NET 3.5 se bana" || echo "FAIL .NET 3.5 se nahi bana"; }
    [ "$(win 1 tasklist.exe 2>/dev/null </dev/null | grep -c "^PageSetter.exe")" = 1 ] && echo "ok   ek hi Page Setter chal raha hai" || echo "FAIL ek Page Setter chalna chahiye"; } | tee "$W/out-upgrade.txt"
  win 1 "$(dos "$(home 1)/PageSetter.exe")" quit >/dev/null 2>&1 </dev/null; whole
  for n in 2 3; do mkdir -p "$(home $n)"; cp "$(home 1)/PageSetter.exe" "$(home $n)/"; done
fi

one() {                                                                         # one test in one test Windows; again if Wine's own X11 driver fell over
  local lock=; [[ $2 == *local* || $2 == long ]] && lock="$W/local.lock"        # they play a server, and all the test Windows have the same ports: "long" would find it, and Page Setter would load what it needs for it
  until [ -z "$lock" ] || mkdir "$lock" 2>/dev/null; do sleep 1; done
  local try; for try in 1 2 3 4; do once "$@"; grep -q "^X Error" "$W/x-${2//[:@]/_}.txt" || break; done
  [ -z "$lock" ] || rmdir "$lock"
}
once() {
  local n=$1 t=${2%@*} run=${2//[:@]/_} v=$VERSION h; h=$(home $1); [[ $2 == *@* ]] && v=${2#*@}; local name=${t%%:*}; local data=; [[ $t == *:* ]] && data=${t#*:}; rm -rf "$h"/{log.txt,backup,templates,sheets,settings.txt,jawab.txt,chhode.txt,drive.dat,chatgpt.dat} "$W"/{browser-$run-[0-9]*.json,answers-$run.json,own-$run.txt,out-$run.txt}; : >"$W/x-$run.txt"
  local e=(PS_OUT="$(dos "$W")" PS_TEST=$run PS_DATA=$data PS_WORD=$v)
  win $n "${e[@]}" "$(dos "$h/PageSetter.exe")" quiet >/dev/null 2> >(cat >>"$W/x-$run.txt" 2>&1) </dev/null &
  win $n "${e[@]}" "$(python $n)\python.exe" "$(dos "$HERE/test_$name.py")" >/dev/null 2> >(cat >>"$W/x-$run.txt" 2>&1) </dev/null; local rc=$?
  win $n "$(dos "$h/PageSetter.exe")" quit >/dev/null 2>&1 </dev/null; win $n taskkill.exe /f /im notepad.exe >/dev/null 2>&1 </dev/null
  wait
  { echo "== $2"; [ $rc = 0 ] || echo "FAIL the test ended with $rc"; grep -aE "^(ok|FAIL) |^[0-9]+ ok|Traceback|Error" "$W/out-$run.txt" | cut -c1-700; [ -f "$h/log.txt" ] && sed 's/^/   log: /' "$h/log.txt" | head -20; } >"$W/result-$run.txt"
}
printf '%s\n' "$@" >"$W/todo.txt"; for t in "$@"; do printf '== %s\nFAIL no result\n' "$t" >"$W/result-${t//[:@]/_}.txt"; done
pids=; rmdir "$W/local.lock" 2>/dev/null
for n in 1 2 3; do (while t=$(flock "$W/todo.lock" sh -c 'head -1 "$0"; sed -i 1d "$0"' "$W/todo.txt"); [ -n "$t" ]; do one $n "$t"; done) & pids="$pids $!"; done
wait $pids
for t in "$@"; do cat "$W/result-${t//[:@]/_}.txt"; done
! grep -lE "FAIL [^\[]|Traceback" "$W"/out-{run_all,word_again,upgrade}.txt $(for t in "$@"; do echo "$W/result-${t//[:@]/_}.txt"; done) >/dev/null
