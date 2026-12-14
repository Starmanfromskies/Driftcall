; Preserve launch preferences across upgrades. Only a real uninstall removes the entry.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.driftcall.desktop"
  ${endif}
!macroend
