#!/bin/bash
# build.sh <new folder>  makes Page-Setter-Setup.exe there. Needs the .NET SDK 8 or later, NSIS 3 and Python 3; Linux, macOS, or Git Bash on Windows.
set -e
mkdir "$1"; OUT=$(cd "$1" && pwd); cd "$(dirname "$0")"
VERSION=$(sed -n 's/.*AssemblyVersion("\([0-9]*\.[0-9]*\).*/\1/p' ../src/Program.cs)
dotnet build PageSetter.csproj -c Release -nologo -v quiet -o "$OUT/files" "-p:BaseIntermediateOutputPath=$OUT/obj/"
python3 readme.py "$OUT/files/README.txt"
makensis -V2 -INPUTCHARSET UTF8 "-DVERSION=$VERSION" "-DFILES=$OUT/files" "-DOUT=$OUT/Page-Setter-Setup.exe" page-setter.nsi
