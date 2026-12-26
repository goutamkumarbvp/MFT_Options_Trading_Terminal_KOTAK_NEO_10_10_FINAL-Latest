@echo off
rem Starts everything together: Page Setter, the AI chosen there (ChatGPT, Claude, Gemini or the user's own), and Microsoft Word.
rem Page Setter is built from the src folder by the C# compiler that is part of Windows, the first time and whenever src has changed.
rem Nothing is downloaded. The program goes to %LOCALAPPDATA%\PageSetter.
setlocal
title Page Setter
echo.
if not exist "%~dp0src\Program.cs" (
  echo  Pehle ZIP file par right-click karke "Extract All" karein, phir extract kiye hue folder me RUN-ALL.bat chalayein.
  goto wait
)
set "place=%LOCALAPPDATA%\PageSetter"
set "new=%place%\new"
if not exist "%new%" mkdir "%new%"

copy /y /b "%~dp0src\*.*" "%new%\source.txt" >nul
if not exist "%place%\PageSetter.exe" goto build
if not exist "%place%\source.txt" goto build
fc /b "%new%\source.txt" "%place%\source.txt" >nul 2>&1
if not errorlevel 1 goto run

:build
set "net=%WINDIR%\Microsoft.NET"
set "csc="
for %%d in ("%net%\Framework\v4.0.30319" "%net%\Framework\v3.5" "%net%\Framework64\v4.0.30319") do if not defined csc if exist "%%~d\csc.exe" set "csc=%%~d\csc.exe"
if not defined csc (
  echo  Is computer par Microsoft .NET Framework nahi mila. Yahan se .NET Framework 4.8 install karein, phir RUN-ALL.bat dobara chalayein:
  echo  https://dotnet.microsoft.com/download/dotnet-framework/net48
  goto wait
)
echo  Page Setter taiyar ho raha hai. Yeh sirf pehli baar hota hai...
"%csc%" /nologo /codepage:65001 /target:winexe /platform:x86 /optimize+ /out:"%new%\PageSetter.exe" /win32icon:"%~dp0src\page-setter.ico" /resource:"%~dp0src\page-setter.ico",icon /resource:"%~dp0src\words-en.txt",words-en /resource:"%~dp0src\words-hi.txt",words-hi /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll "%~dp0src\*.cs" > "%place%\build.txt" 2>&1
if errorlevel 1 (
  type "%place%\build.txt"
  echo.
  echo  Page Setter nahi ban paya. Is window ka screenshot bhej dein.
  goto wait
)
rem an older one that is still running is closed first; Windows lets its file be renamed even when it is slow to close
if exist "%place%\PageSetter.exe" start "" /wait "%place%\PageSetter.exe" quit
del "%place%\old-*.exe" >nul 2>&1
if exist "%place%\PageSetter.exe" ren "%place%\PageSetter.exe" "old-%RANDOM%.exe"
move /y "%new%\PageSetter.exe" "%place%\PageSetter.exe" >nul 2>&1
if exist "%new%\PageSetter.exe" (
  echo  Purana Page Setter abhi chalu hai. Ghadi ke paas uske icon par right-click karke "Band karo" chunein, phir RUN-ALL.bat dobara chalayein.
  goto wait
)
copy /y "%new%\source.txt" "%place%\source.txt" >nul

:run
echo  1. Page Setter chalu ho raha hai...
start "" "%place%\PageSetter.exe" new
echo  2. Aapka AI khul raha hai (ChatGPT, Claude, Gemini ya apna)...
start "" "%place%\PageSetter.exe" ai
ping -n 4 127.0.0.1 >nul
tasklist /fi "imagename eq PageSetter.exe" 2>nul | findstr /i "PageSetter.exe" >nul
if errorlevel 1 (
  echo.
  echo  Page Setter chalu nahi hua. Antivirus ne roka ho to use allow karein, phir RUN-ALL.bat dobara chalayein.
  goto wait
)

rem Word last, so that it is in front. When it is open already, it stays as it is.
tasklist /fi "imagename eq winword.exe" 2>nul | findstr /i "WINWORD.EXE" >nul
if not errorlevel 1 goto done
set "word="
for %%k in (HKLM\SOFTWARE HKLM\SOFTWARE\Wow6432Node HKCU\SOFTWARE) do (
  reg query "%%k\Microsoft\Windows\CurrentVersion\App Paths\winword.exe" >nul 2>&1
  if not errorlevel 1 set "word=yes"
)
if not defined word (
  echo.
  echo  Microsoft Word nahi mila. Word khud kholein, Page Setter apne aap jud jayega.
  goto wait
)
echo  3. Microsoft Word khul raha hai...
start "" winword.exe

:done
echo.
echo  Sab chalu hai. Word me likhna shuru karein.
ping -n 6 127.0.0.1 >nul
exit /b 0

:wait
echo.
pause
exit /b 1
