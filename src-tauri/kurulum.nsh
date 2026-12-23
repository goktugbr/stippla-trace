; 0.1.0 kısayolu klasörün dışına koyuyordu: güncellemede içeri taşınır.
!macro NSIS_HOOK_POSTINSTALL
  IfFileExists "$SMPROGRAMS\Stippla Trace.lnk" 0 stippla_menu_ok
    CreateDirectory "$SMPROGRAMS\Stippla Studio"
    CreateShortcut "$SMPROGRAMS\Stippla Studio\Stippla Trace.lnk" "$INSTDIR\Stippla Trace.exe"
    Delete "$SMPROGRAMS\Stippla Trace.lnk"
  stippla_menu_ok:
!macroend
