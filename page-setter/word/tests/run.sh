#!/bin/bash
# run.sh [test[:joins]]...  Builds Page Setter with PAGE-SETTER.cmd, as a user does, then runs the tests against the stand-in
# for Word 2007, up to three at a time, each in its own test Windows. PS_WORK is the work folder described in README.md.
W=$(realpath "${PS_WORK:?set PS_WORK to the work folder}"); HERE=$(dirname "$(realpath "$0")"); WORD=$(realpath "$HERE/.."); export LC_ALL=C.UTF-8
[ $# -gt 0 ] || set -- new_page paste paste:joins old_file ask ask:joins typing documents answers chatgpt_app window wide_table
dos() { echo "Z:$1" | tr / '\\'; }
win() { local n=$1 e=(); shift; while [[ $1 == *=* ]]; do e+=("$1"); shift; done
  env -i HOME="$HOME" PATH=/usr/bin:/bin WINEPREFIX="$W/wp$n" WINEDEBUG=-all DISPLAY=:$((90 + n)) PYTHONUTF8=1 PYTHONDONTWRITEBYTECODE=1 "${e[@]}" /usr/lib/wine/wine64 "$@"; }
python() { sed -n 's/^home = //p' "$W/wp$1/drive_c/ps/env/pyvenv.cfg" | tr -d '\r'; }
home() { local d; for d in "$W/wp$1"/drive_c/users/*/AppData/Local; do echo "$d/PageSetter"; done; }

for n in 1 2 3; do pgrep -f "Xvfb :$((90 + n)) " >/dev/null || { setsid Xvfb :$((90 + n)) -screen 0 1366x768x24 >/dev/null 2>&1 & }; done; sleep 1
if [ -z "$NOBUILD" ]; then
  u=$(dirname "$(dirname "$(dirname "$(home 1)")")"); d="$u/Downloads/My Files/word"; rm -rf "$d"; mkdir -p "$d"; cp -r "$WORD"/{PAGE-SETTER.cmd,src} "$d/"
  sed -i 's#/platform:x86#/platform:x64#' "$d/PAGE-SETTER.cmd"                  # Ubuntu's Wine has no 32-bit part
  rm -f "$(home 1)/PageSetter.exe"
  (cd "$d"; win 1 cmd.exe /c PAGE-SETTER.cmd </dev/null >"$W/build.txt" 2>&1 &)
  for i in $(seq 80); do sleep 0.5; [ -f "$(home 1)/PageSetter.exe" ] && pgrep -f "PageSetter.exe new" >/dev/null && break; done; sleep 2
  win 1 "$(dos "$(home 1)/PageSetter.exe")" quit >/dev/null 2>&1 </dev/null
  [ -f "$(home 1)/PageSetter.exe" ] || { cat "$W/build.txt" "$(home 1)/build.txt"; exit 1; }
  for n in 2 3; do mkdir -p "$(home $n)"; cp "$(home 1)/PageSetter.exe" "$(home $n)/"; done
  for n in 1 2 3; do                                                            # links open in the browser that browser.py plays
    py=$(python $n); p="$W/wp$n/drive_c/$(echo "${py#C:\\}" | tr '\\' /)"; [ -f "$p/chrome.exe" ] || cp "$p/python.exe" "$p/chrome.exe"
    win $n reg.exe add 'HKCR\https' /v 'URL Protocol' /d '' /f >/dev/null 2>&1; win $n reg.exe add 'HKCR\https\shell\open\command' /ve /d "\"$py\\chrome.exe\" \"$(dos "$HERE/browser.py")\" \"%1\"" /f >/dev/null 2>&1
  done
fi

one() {                                                                         # one test in one test Windows; again if Wine's own X11 driver fell over
  local try; for try in 1 2 3 4; do once "$@"; grep -q "^X Error" "$W/x-${2/:/-}.txt" || break; done
}
once() {
  local n=$1 name=${2%%:*} run=${2/:/-} h; h=$(home $1); rm -rf "$h"/{log.txt,chat,backup,settings.txt,jawab.txt} "$W"/browser-$run-*.json "$W/out-$run.txt"; : >"$W/x-$run.txt"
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
! grep -lE "FAIL|Traceback" $(for t in "$@"; do echo "$W/result-${t/:/-}.txt"; done) >/dev/null
