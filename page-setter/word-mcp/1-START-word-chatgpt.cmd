@echo off
rem Opens Word and sets its pages whenever the ChatGPT add-in writes or something is pasted.
call "%~dp0_uv.cmd" || (pause & exit /b 1)
"%UVEXE%" run "%~dp0page_setter_word.py" start
pause
