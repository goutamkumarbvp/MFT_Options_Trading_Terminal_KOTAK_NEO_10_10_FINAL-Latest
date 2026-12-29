; Page-Setter-Setup.exe: puts Page Setter on the computer of the user who runs it, or a newer one in the place of an older one.
; No administrator is needed, and nothing is downloaded. The program itself makes its icons and takes itself off the computer again
; (Settle and Remove in Program.cs). "/S" installs without a window. Built by build.sh.
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include MUI2.nsh
!include LogicLib.nsh

Name "Page Setter"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\PageSetter"
BrandingText "Page Setter ${VERSION}"
ShowInstDetails nevershow
AutoCloseWindow true
VIProductVersion "${VERSION}.0.0"
VIAddVersionKey ProductName "Page Setter"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey FileDescription "Page Setter Setup"
VIAddVersionKey LegalCopyright ""

!define EXE '"$INSTDIR\PageSetter.exe"'
!define MUI_ICON "..\src\page-setter.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_TEXT_INSTALLING_TITLE "Page Setter install ho raha hai"
!define MUI_TEXT_INSTALLING_SUBTITLE "Bas kuch second..."
!define MUI_TEXT_FINISH_TITLE "Ho gaya"
!define MUI_TEXT_FINISH_SUBTITLE " "
!define MUI_TEXT_ABORT_TITLE "Install nahi hua"
!define MUI_TEXT_ABORT_SUBTITLE " "

!define MUI_WELCOMEPAGE_TITLE "Page Setter ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Microsoft Word, Excel aur aapka AI ek saath.$\r$\n$\r$\n- Word me likhte ya paste karte hi page apne aap set$\r$\n- ChatGPT ka jawab bina Copy, seedha file me (Plus ya Pro plan)$\r$\n- Claude, Gemini ya koi bhi doosra AI bhi$\r$\n- Google Drive ki sari files judi: sawal aur table ka data$\r$\n- Grammar, spelling aur apne letter ka template$\r$\n$\r$\n$\r$\nShuru karne ke liye $\"Install karo$\" dabayein."
!insertmacro MUI_PAGE_WELCOME

!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "Page Setter lag gaya"
!define MUI_FINISHPAGE_TEXT "Desktop aur Start menu me icon aa gaya hai.$\r$\n$\r$\nWord ya Excel me file kholein: AI ka box saath khulega. Sawal likhein, jawab usi file me aayega.$\r$\n$\r$\nChatGPT Plus ya Pro: box me $\"Sign in with ChatGPT$\".$\r$\nGoogle Drive: Page Setter me $\"Drive lagao$\"."
!define MUI_FINISHPAGE_TEXT_LARGE
!define MUI_FINISHPAGE_BUTTON "Theek hai"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Page Setter, mera AI aur Word abhi kholo"
!define MUI_FINISHPAGE_RUN_FUNCTION Open
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Computer ke saath apne aap chalu ho"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION Nothing                              ; Leave has done it: before the program starts, which shows it
!define MUI_FINISHPAGE_LINK "Kaise chalayein (madad)"
!define MUI_FINISHPAGE_LINK_LOCATION "$INSTDIR\README.txt"
!define MUI_PAGE_CUSTOMFUNCTION_SHOW Show
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE Leave
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_LANGUAGE "English"
Caption "Page Setter ${VERSION}"
InstallButtonText "Install karo"
MiscButtonText "< Peeche" "Aage >" "Rehne do" "Band karo"
FileErrorText "Yeh file nahi likhi ja saki:$\r$\n$\r$\n$0$\r$\n$\r$\nDisk bhari ho to jagah banayein, antivirus ne roka ho to use allow karein. Phir Retry dabayein."

Var Before                                                                      ; 1 when Page Setter was on this computer already

Function .onInit
  System::Call 'kernel32::CreateMutex(p 0, i 0, t "PageSetter.Setup") p .r1 ?e'
  Pop $0
  ${If} $0 = 183                                                                ; it is open already
    Abort
  ${EndIf}
  !macro Net key
    ${If} $0 <> 1
      ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\${key}" "Install"
    ${EndIf}
  !macroend
  StrCpy $0 0
  !insertmacro Net "v4\Full"
  !insertmacro Net "v4\Client"
  !insertmacro Net "v3.5"
  !insertmacro Net "v2.0.50727"
  ${If} $0 <> 1
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "Is computer par Microsoft .NET Framework nahi mila. OK dabane par Microsoft ki website khulegi: wahan se .NET Framework 4.8 install karein, phir yeh Setup dobara chalayein." /SD IDCANCEL IDCANCEL stop
    ExecShell open "https://dotnet.microsoft.com/download/dotnet-framework/net48"
    stop:
    Abort
  ${EndIf}
FunctionEnd

Section
  SetDetailsPrint textonly
  DetailPrint "Agar purana Page Setter chalu hai to woh band ho raha hai."
  SetDetailsPrint none
  SetOutPath "$INSTDIR"
  Delete "$INSTDIR\old-*.exe"
  ${If} ${FileExists} "$INSTDIR\PageSetter.exe"
    StrCpy $Before 1
    ExecWait '${EXE} quit'
    retry:
    System::Call 'kernel32::GetTickCount() i .r0'
    ClearErrors
    Rename "$INSTDIR\PageSetter.exe" "$INSTDIR\old-$0.exe"                       ; Windows allows this even when it is slow to close
    ${If} ${Errors}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Purana Page Setter abhi chalu hai. Ghadi ke paas uske icon par right-click karke $\"Band karo$\" chunein, phir Retry dabayein." /SD IDCANCEL IDRETRY retry
      Abort
    ${EndIf}
    Delete "$INSTDIR\old-$0.exe"
  ${EndIf}
  SetDetailsPrint textonly
  DetailPrint "Program aur uske icon lag rahe hain."
  SetDetailsPrint none
  File "${FILES}\PageSetter.exe" "${FILES}\PageSetter.exe.config" "${FILES}\README.txt"
  ClearErrors
  ExecWait '${EXE} new'
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "Page Setter chalu nahi hua. Antivirus ne roka ho to use allow karein, phir yeh Setup dobara chalayein." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  ${If} ${Silent}
    Exec '${EXE} quiet'
  ${EndIf}
SectionEnd

; ---------- the last page ----------
Function Show
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "PageSetter"
  ${If} $Before = 1                                                             ; as the user has it
  ${AndIf} $0 == ""
    SendMessage $mui.FinishPage.ShowReadme ${BM_SETCHECK} ${BST_UNCHECKED} 0
  ${EndIf}
FunctionEnd

Function Leave
  SendMessage $mui.FinishPage.ShowReadme ${BM_GETCHECK} 0 0 $0
  ${If} $0 = ${BST_CHECKED}
    ExecWait '${EXE} always'
  ${Else}
    ExecWait '${EXE} always off'
  ${EndIf}
FunctionEnd

Function Nothing
FunctionEnd

Function Open
  HideWindow
  Exec '${EXE}'
  Exec '${EXE} ai'
  ExecWait '${EXE} word' $0
  ${If} $0 = 1
    MessageBox MB_OK|MB_ICONINFORMATION|MB_TOPMOST|MB_SETFOREGROUND "Microsoft Word nahi mila. Word ya Excel khud kholein, Page Setter apne aap jud jayega."
  ${ElseIf} $0 = 2
    MessageBox MB_OK|MB_ICONEXCLAMATION|MB_TOPMOST|MB_SETFOREGROUND "Page Setter chalu nahi hua. Antivirus ne roka ho to use allow karein, phir desktop ke icon se kholein."
  ${EndIf}
FunctionEnd
