; Хуки установщика NSIS (tauri.conf.json → bundle.windows.nsis.installerHooks).
; После установки — сбросить кэш значков Windows: иначе панель задач и закреплённый ярлык показывают старую иконку.
!macro NSIS_HOOK_POSTINSTALL
  ExecWait '"$SYSDIR\ie4uinit.exe" -show'
!macroend
