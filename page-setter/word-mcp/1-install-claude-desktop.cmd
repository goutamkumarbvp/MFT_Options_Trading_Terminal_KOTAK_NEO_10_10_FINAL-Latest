@echo off
rem Connects Page Setter for Word to Claude Desktop (MCP).
call "%~dp0_uv.cmd" || (pause & exit /b 1)
"%UVEXE%" run "%~dp0page_setter_word.py" install
pause
