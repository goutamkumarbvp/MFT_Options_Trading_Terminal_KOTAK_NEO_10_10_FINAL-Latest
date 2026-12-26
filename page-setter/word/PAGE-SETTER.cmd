@echo off
rem Builds Page Setter for Word with the C# compiler that is part of Windows, then starts it.
rem Nothing is downloaded. The program goes to %LOCALAPPDATA%\PageSetter.
setlocal
title Page Setter
if not exist "%~dp0src\Program.cs" (
  echo.
  echo  Pehle ZIP file par right-click karke "Extract All" karein, phir PAGE-SETTER ko extract kiye hue folder se chalayein.
  goto wait
)
set "net=%WINDIR%\Microsoft.NET"
set "csc="
for %%d in ("%net%\Framework\v4.0.30319" "%net%\Framework\v3.5" "%net%\Framework64\v4.0.30319") do if not defined csc if exist "%%~d\csc.exe" set "csc=%%~d\csc.exe"
if not defined csc (
  echo.
  echo  Is computer par Microsoft .NET Framework nahi mila. Yahan se .NET Framework 4.8 install karein, phir PAGE-SETTER dobara chalayein:
  echo  https://dotnet.microsoft.com/download/dotnet-framework/net48
  goto wait
)
set "home=%LOCALAPPDATA%\PageSetter"
set "new=%home%\new"
if not exist "%new%" mkdir "%new%"
echo.
echo  Page Setter taiyar ho raha hai...
"%csc%" /nologo /codepage:65001 /target:winexe /platform:x86 /optimize+ /out:"%new%\PageSetter.exe" /win32icon:"%~dp0src\page-setter.ico" /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll "%~dp0src\*.cs" > "%home%\build.txt" 2>&1
if errorlevel 1 (
  type "%home%\build.txt"
  echo.
  echo  Page Setter nahi ban paya. Is window ka screenshot bhej dein.
  goto wait
)
rem an older one that is still running is closed first; one that ChatGPT uses can only be renamed
if exist "%home%\PageSetter.exe" start "" /wait "%home%\PageSetter.exe" quit
del "%home%\old-*.exe" >nul 2>&1
if exist "%home%\PageSetter.exe" ren "%home%\PageSetter.exe" "old-%RANDOM%.exe"
move /y "%new%\PageSetter.exe" "%home%\PageSetter.exe" >nul
if errorlevel 1 (
  echo.
  echo  Purana Page Setter abhi chalu hai. Ghadi ke paas uske icon par right-click karke "Band karo" chunein, phir PAGE-SETTER dobara chalayein.
  goto wait
)
start "" "%home%\PageSetter.exe" new
exit /b 0

:wait
echo.
pause
exit /b 1
