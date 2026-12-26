@echo off
rem Finds uv, or installs it with winget. Sets UVEXE for the other files here.
set "UVEXE="
for /f "delims=" %%i in ('where uv 2^>nul') do if not defined UVEXE set "UVEXE=%%i"
if not defined UVEXE if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\uv.exe" set "UVEXE=%LOCALAPPDATA%\Microsoft\WinGet\Links\uv.exe"
if not defined UVEXE if exist "%USERPROFILE%\.local\bin\uv.exe" set "UVEXE=%USERPROFILE%\.local\bin\uv.exe"
if defined UVEXE exit /b 0
echo uv install ho raha hai (Python chalane ka tool)...
winget install --id=astral-sh.uv -e --accept-source-agreements --accept-package-agreements
if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\uv.exe" set "UVEXE=%LOCALAPPDATA%\Microsoft\WinGet\Links\uv.exe"
if not defined UVEXE for /f "delims=" %%i in ('where uv 2^>nul') do if not defined UVEXE set "UVEXE=%%i"
if defined UVEXE exit /b 0
echo uv nahi mila. Yeh window band karke file dobara chalayein.
exit /b 1
