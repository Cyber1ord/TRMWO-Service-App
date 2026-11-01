; the older (Edge-based) app started its helper with Windows; the desktop app starts itself, so that is removed
!macro customInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "TRMWO Service App helper"
!macroend
