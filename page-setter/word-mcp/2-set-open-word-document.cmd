@echo off
rem Sets the document that is open in Word now.
call "%~dp0_uv.cmd" || (pause & exit /b 1)
"%UVEXE%" run "%~dp0page_setter_word.py" now
pause
