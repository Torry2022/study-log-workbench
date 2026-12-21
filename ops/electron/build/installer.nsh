# electron-builder removes the entire old directory, including files it did not install.
# Run before invoking an older uninstaller as well as before a normal uninstall.
!ifdef BUILD_UNINSTALLER
  !define GUARD_PREFIX "un."
!else
  !define GUARD_PREFIX ""
!endif

!macro customHeader
  Function ${GUARD_PREFIX}CheckStudyLogDirectory
    # $0 is the directory. Only a registered installation may already contain files.
    System::Call 'kernel32::GetFileAttributesW(w r0) i.r3'
    IntOp $3 $3 & 0x400
    IntCmp $3 0 0 unsafe unsafe
    # A missing install registry key can leave the NSIS error flag set.
    ClearErrors
    FindFirst $1 $2 "$0\*"
    IfErrors unsafe
    next:
      StrCmp $2 "" done
      StrCmp $2 "." skip
      StrCmp $2 ".." skip
      StrCmp $4 "new" unsafe
      StrCmp $2 ".instance.json" unsafe
      StrCpy $3 $2 10 -10
      StrCmp $3 ".slarchive" unsafe
      StrCpy $3 $2 5 -5
      StrCmp $3 ".slwb" unsafe
      System::Call 'kernel32::GetFileAttributesW(w "$0\$2") i.r3'
      IntOp $3 $3 & 0x410
      StrCmp $3 0 skip
      IntCmp $3 16 0 unsafe unsafe
      Push $0
      Push $1
      StrCpy $0 "$0\$2"
      Call ${GUARD_PREFIX}CheckStudyLogDirectory
      Pop $1
      Pop $0
    skip:
      FindNext $1 $2
      Goto next
    done:
      FindClose $1
      ClearErrors
      Return
    unsafe:
      MessageBox MB_OK|MB_ICONSTOP "无法安全处理以下目录。$\r$\n$0$\r$\n安装时请选择专用空文件夹。升级或卸载前，请将学习记录和备份移出程序目录，检查是否存在目录链接或无法读取的文件。" /SD IDOK
      SetErrorLevel 23
      Quit
  FunctionEnd
  !ifndef BUILD_UNINSTALLER
    !include "getProcessInfo.nsh"
    Var pid
  !endif
!macroend

!ifdef BUILD_UNINSTALLER
  !macro customUnInit
    StrCpy $0 "$INSTDIR"
    StrCpy $4 "installed"
    Call un.CheckStudyLogDirectory
  !macroend
!else
  # This hook runs after both the wizard and /D have resolved the final directory.
  !macro customCheckAppRunning
    ReadRegStr $0 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
    StrCpy $4 "installed"
    ${If} $0 != ""
    ${AndIf} ${FileExists} "$0\*.*"
      Call CheckStudyLogDirectory
    ${EndIf}
    ${If} $0 != "$INSTDIR"
    ${AndIf} ${FileExists} "$INSTDIR\*.*"
      StrCpy $0 "$INSTDIR"
      StrCpy $4 "new"
      Call CheckStudyLogDirectory
    ${EndIf}
    !insertmacro IS_POWERSHELL_AVAILABLE
    !insertmacro _CHECK_APP_RUNNING
  !macroend
!endif
