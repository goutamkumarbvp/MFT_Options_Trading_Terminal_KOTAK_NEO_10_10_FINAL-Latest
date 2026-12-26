@echo off
rem Keeps running and sets a Word document whenever something is pasted into it.
call "%~dp0_uv.cmd" || (pause & exit /b 1)
"%UVEXE%" run "%~dp0page_setter_word.py" auto
pause
