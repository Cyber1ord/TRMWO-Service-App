; Installer for Revival Studio Timer (built in CI with Inno Setup). The version comes from CMakeLists.txt: iscc /DTimerVersion=1.2.0
#ifndef TimerVersion
  #error Give the version: iscc /DTimerVersion=1.2.0 installer\timer.iss
#endif
[Setup]
AppId={{B6E0C4A2-5D3F-4F1B-9A77-3C2E8D1F6A10}
AppName=Revival Studio Timer
AppVersion={#TimerVersion}
AppPublisher=The Revivalists Media
DefaultDirName={autopf}\Revival Studio Timer
DefaultGroupName=Revival Studio Timer
OutputDir=..\out
OutputBaseFilename=RevivalStudioTimer-Setup
SetupIconFile=..\res\app.ico
UninstallDisplayIcon={app}\RevivalStudioTimer.exe
Compression=lzma2
SolidCompression=yes
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
CloseApplications=yes
RestartApplications=no
DisableProgramGroupPage=yes
WizardStyle=modern

[Tasks]
Name: "desktopicon"; Description: "Put a Revival Studio Timer shortcut on the desktop"; Flags: checkedonce

[Files]
Source: "..\dist\RevivalStudioTimer\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{group}\Revival Studio Timer"; Filename: "{app}\RevivalStudioTimer.exe"
Name: "{autodesktop}\Revival Studio Timer"; Filename: "{app}\RevivalStudioTimer.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\RevivalStudioTimer.exe"; Description: "Open Revival Studio Timer"; Flags: nowait postinstall skipifsilent
