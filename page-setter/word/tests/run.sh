#!/bin/bash
# run.sh [test[:joins]]...  Runs RUN-ALL.bat as a user does, which builds Page Setter and opens Word (the stand-in for Word 2007), then the
# tests with that program, up to three at a time, each in its own test Windows. PS_WORK is the work folder described in README.md.
W=$(realpath "${PS_WORK:?set PS_WORK to the work folder}"); HERE=$(dirname "$(realpath "$0")"); WORD=$(realpath "$HERE/.."); export LC_ALL=C.UTF-8
[ $# -gt 0 ] || set -- new_page paste paste:joins old_file ask ask:joins typing documents answers ai own_ai chatgpt_app window wide_table
dos() { echo "Z:$1" | tr / '\\'; }
win() { local n=$1 e=(); shift; while [[ $1 == *=* ]]; do e+=("$1"); shift; done
  env -i HOME="$HOME" PATH=/usr/bin:/bin WINEPREFIX="$W/wp$n" WINEDEBUG=-all DISPLAY=:$((90 + n)) PYTHONUTF8=1 PYTHONDONTWRITEBYTECODE=1 "${e[@]}" /usr/lib/wine/wine64 "$@"; }
python() { sed -n 's/^home = //p' "$W/wp$1/drive_c/ps/env/pyvenv.cfg" | tr -d '\r'; }
home() { local d; for d in "$W/wp$1"/drive_c/users/*/AppData/Local; do echo "$d/PageSetter"; done; }

for n in 1 2 3; do pgrep -f "Xvfb :$((90 + n)) " >/dev/null || { setsid Xvfb :$((90 + n)) -screen 0 1366x768x24 >/dev/null 2>&1 & }; done; sleep 1
if [ -z "$NOBUILD" ]; then
  for n in 1 2 3; do                                                            # links open in the browser that browser.py plays
    py=$(python $n); p="$W/wp$n/drive_c/$(echo "${py#C:\\}" | tr '\\' /)"; [ -f "$p/chrome.exe" ] || cp "$p/python.exe" "$p/chrome.exe"
    win $n reg.exe add 'HKCR\https' /v 'URL Protocol' /d '' /f >/dev/null 2>&1; win $n reg.exe add 'HKCR\https\shell\open\command' /ve /d "\"$py\\chrome.exe\" \"$(dos "$HERE/browser.py")\" \"%1\"" /f >/dev/null 2>&1
  done
  for n in 1 2 3; do mkdir -p "$W/wp$n/drive_c/Meri AI"; mcs -target:winexe -r:System.Windows.Forms.dll -out:"$W/wp$n/drive_c/Meri AI/meri-ai.exe" "$HERE/OwnAi.cs"; done
  # winword.exe, found the way Windows finds it, opens the stand-in with test_run_all.py
  o="$W/wp1/drive_c/Program Files/Microsoft Office/Office12"; mkdir -p "$o"; echo "class P { static void Main() { System.Diagnostics.Process.Start(@\"$(python 1)\\python.exe\", @\"$(dos "$HERE/test_run_all.py")\").WaitForExit(); } }" >"$W/winword.cs"
  mcs -out:"$o/WINWORD.EXE" "$W/winword.cs"; win 1 reg.exe add 'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\winword.exe' /ve /d 'C:\Program Files\Microsoft Office\Office12\WINWORD.EXE' /f >/dev/null 2>&1
  u=$(dirname "$(dirname "$(dirname "$(home 1)")")"); d="$u/Downloads/My Files/word"; rm -rf "$d"; mkdir -p "$d"; cp -r "$WORD"/{RUN-ALL.bat,src} "$d/"
  sed -i 's#/platform:x86#/platform:x64#' "$d/RUN-ALL.bat"                        # Ubuntu's Wine has no 32-bit part, and its fc.exe is empty
  echo 'using System.IO; class P { static int Main(string[] a) { return !File.Exists(a[1]) || !File.Exists(a[2]) ? 2 : File.ReadAllText(a[1]) == File.ReadAllText(a[2]) ? 0 : 1; } }' >"$W/fc.cs"; mcs -out:"$d/fc.exe" "$W/fc.cs"
  rm -f "$(home 1)"/{PageSetter.exe,source.txt,settings.txt} "$W"/browser-run_all-*.json "$W"/{out-run_all,again}.txt
  for out in build again; do [ $out = again ] && printf 'Ai = Claude\r\n' >"$(home 1)/settings.txt"; (cd "$d"; win 1 PS_OUT="$(dos "$W")" PS_TEST=run_all cmd.exe /c RUN-ALL.bat </dev/null >"$W/$out.txt" 2>&1); done
  [ -f "$(home 1)/PageSetter.exe" ] || { cat "$W/build.txt" "$(home 1)/build.txt"; exit 1; }
  for i in $(seq 40); do grep -qaE "^[0-9]+ ok|Traceback" "$W/out-run_all.txt" 2>/dev/null && break; sleep 0.5; done
  echo "== run_all"; grep -aE "^(ok|FAIL) |^[0-9]+ ok|Traceback|Error" "$W/out-run_all.txt" || { echo "FAIL Word did not open"; cat "$W/build.txt"; }
  # Word was closed and is opened again, as a new process, while Page Setter goes on
  win 1 PS_OUT="$(dos "$W")" PS_TEST=word_again "$(python 1)\python.exe" "$(dos "$HERE/test_new_page.py")" >/dev/null 2>&1 </dev/null
  echo "== word_again"; grep -aE "^(ok|FAIL) |^[0-9]+ ok|Traceback|Error" "$W/out-word_again.txt" || echo "FAIL no result"
  # an older Page Setter is running, from before there was source.txt, and this computer has no Word
  win 1 reg.exe delete 'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\winword.exe' /f >/dev/null 2>&1; rm -f "$(home 1)"/{source.txt,old-*.exe}
  (cd "$d"; win 1 PS_OUT="$(dos "$W")" PS_TEST=upgrade cmd.exe /c RUN-ALL.bat </dev/null >"$W/upgrade.txt" 2>&1)
  { echo "== upgrade"; for t in "taiyar ho raha hai" "Word nahi mila"; do grep -q "$t" "$W/upgrade.txt" && echo "ok   $t" || echo "FAIL $t"; done
    [ "$(ls "$(home 1)"/old-*.exe 2>/dev/null | wc -l)" = 1 ] && [ -f "$(home 1)/source.txt" ] && echo "ok   purana band hua, naya laga" || echo "FAIL purana Page Setter nahi badla"
    [ "$(win 1 tasklist.exe 2>/dev/null </dev/null | grep -c "^PageSetter.exe")" = 1 ] && echo "ok   ek hi Page Setter chal raha hai" || echo "FAIL ek Page Setter chalna chahiye"; } | tee "$W/out-upgrade.txt"
  win 1 "$(dos "$(home 1)/PageSetter.exe")" quit >/dev/null 2>&1 </dev/null
  for n in 2 3; do mkdir -p "$(home $n)"; cp "$(home 1)/PageSetter.exe" "$(home $n)/"; done
fi

one() {                                                                         # one test in one test Windows; again if Wine's own X11 driver fell over
  local try; for try in 1 2 3 4; do once "$@"; grep -q "^X Error" "$W/x-${2/:/-}.txt" || break; done
}
once() {
  local n=$1 name=${2%%:*} run=${2/:/-} h; h=$(home $1); rm -rf "$h"/{log.txt,chat,backup,settings.txt,jawab.txt} "$W"/{browser-$run-[0-9]*.json,own-$run.txt,out-$run.txt}; : >"$W/x-$run.txt"
  local e=(PS_OUT="$(dos "$W")" PS_TEST=$run PS_DATA=${2#*:} PAGESETTER_TRACE="$(dos "$W/trace-$run.txt")"); rm -f "$W/trace-$run.txt"
  [ $name = chatgpt_app ] && { printf 'App = True\r\n' >"$h/settings.txt"; (sleep 5; "$W/py/bin/python" "$HERE/client.py" "$W/wp$n" :$((90 + n)) "$(dos "$h/PageSetter.exe")" >"$W/client.txt" 2>&1) & }
  win $n "${e[@]}" "$(dos "$h/PageSetter.exe")" quiet >/dev/null 2> >(cat >>"$W/x-$run.txt" 2>&1) </dev/null &
  win $n "${e[@]}" "$(python $n)\python.exe" "$(dos "$HERE/test_$name.py")" >/dev/null 2> >(cat >>"$W/x-$run.txt" 2>&1) </dev/null; local rc=$?
  win $n "$(dos "$h/PageSetter.exe")" quit >/dev/null 2>&1 </dev/null; win $n taskkill.exe /f /im notepad.exe >/dev/null 2>&1 </dev/null
  wait; [ $name = chatgpt_app ] && ! grep -q "client ok" "$W/client.txt" && { echo "FAIL client"; cat "$W/client.txt"; } >>"$W/out-$run.txt"
  { echo "== $2"; [ $rc = 0 ] || echo "FAIL the test ended with $rc"; grep -aE "^(ok|FAIL) |^[0-9]+ ok|Traceback|Error" "$W/out-$run.txt" | cut -c1-700; [ -f "$h/log.txt" ] && sed 's/^/   log: /' "$h/log.txt" | head -20; } >"$W/result-$run.txt"
}
printf '%s\n' "$@" >"$W/todo.txt"
pids=
for n in 1 2 3; do (while t=$(flock "$W/todo.txt" sh -c 'head -1 "$0"; sed -i 1d "$0"' "$W/todo.txt"); [ -n "$t" ]; do one $n "$t"; done) & pids="$pids $!"; done
wait $pids
for t in "$@"; do cat "$W/result-${t/:/-}.txt"; done
! grep -lE "FAIL [^\[]|Traceback" "$W"/out-{run_all,word_again,upgrade}.txt $(for t in "$@"; do echo "$W/result-${t/:/-}.txt"; done) >/dev/null
