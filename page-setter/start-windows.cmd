@echo off
rem Opens Page Setter in its own window, without browser tabs. Works offline.
setlocal
set "p=%~dp0index.html"
set "p=%p:\=/%"
set "p=%p: =%%20%"
start "" msedge --app="file:///%p%" 2>nul || start "" chrome --app="file:///%p%" 2>nul || start "" "%~dp0index.html"
