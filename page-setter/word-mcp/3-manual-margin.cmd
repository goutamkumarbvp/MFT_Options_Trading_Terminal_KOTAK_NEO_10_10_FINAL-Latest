@echo off
rem Asks for the margin of each side in cm and saves it.
call "%~dp0_uv.cmd" || (pause & exit /b 1)
"%UVEXE%" run "%~dp0page_setter_word.py" margin
pause
