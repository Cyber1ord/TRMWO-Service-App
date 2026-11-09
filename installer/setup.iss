; TRMWO Service App – Windows installer (Inno Setup 6)
; Built by build.ps1, which first gathers everything into ..\build\app

#ifndef AppVer
  #define AppVer "1.29.0"
#endif
#define AppName "TRMWO Service App"
#define AppExe "TRMWO.exe"

[Setup]
; keep this AppId the same for every version, so new versions upgrade the old one
AppId={{114904BC-83A4-4D67-B6D8-C5E73DEDF983}
AppName={#AppName}
AppVersion={#AppVer}
AppVerName={#AppName} {#AppVer}
AppPublisher=The Revivalist Ministries World Outreach
AppComments=Live production, scripture, lyrics and streaming for church services
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
; installs for the current user without needing an administrator (an admin can choose "all users")
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
MinVersion=10.0
OutputDir=..\dist
OutputBaseFilename=TRMWO-Service-App-Setup-{#AppVer}
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\icon.ico
UninstallDisplayName={#AppName}
WizardStyle=modern
Compression=lzma2/ultra64
SolidCompression=yes
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "autostart"; Description: "Start the TRMWO helper when Windows starts (streaming, recording and the Chrome-installed app work straight away)"; GroupDescription: "Helper:"

[Files]
Source: "..\build\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#AppExe}"; Parameters: """{app}\stream-helper.js"" --desktop"; WorkingDir: "{app}"; IconFilename: "{app}\icon.ico"; Comment: "Live production, scripture and streaming for services"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Parameters: """{app}\stream-helper.js"" --desktop"; WorkingDir: "{app}"; IconFilename: "{app}\icon.ico"; Comment: "Live production, scripture and streaming for services"; Tasks: desktopicon
Name: "{autoprograms}\{#AppName} guide"; Filename: "{app}\SETUP GUIDE.txt"

[Registry]
; start the helper with Windows, in the background (no window); the app can switch this on or off later
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "TRMWO Service App helper"; ValueData: """{app}\{#AppExe}"" ""{app}\stream-helper.js"" --background"; Flags: uninsdeletevalue; Tasks: autostart
; trmwo:// links: the app installed from Chrome (or any page) can start the helper with one click
Root: HKCU; Subkey: "Software\Classes\trmwo"; ValueType: string; ValueName: ""; ValueData: "URL:TRMWO Service App"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\trmwo"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\trmwo\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\icon.ico"
Root: HKCU; Subkey: "Software\Classes\trmwo\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""{app}\stream-helper.js"" --background --url ""%1"""

[UninstallRun]
Filename: "{sys}\reg.exe"; Parameters: "delete ""HKCU\Software\Microsoft\Windows\CurrentVersion\Run"" /v ""TRMWO Service App helper"" /f"; Flags: runhidden; RunOnceId: "RemoveAutostart"

[Run]
Filename: "{app}\{#AppExe}"; Parameters: """{app}\stream-helper.js"" --desktop"; WorkingDir: "{app}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent

; Songs, templates, the Bible and settings live in %LOCALAPPDATA%\TRMWO Service App
; and are kept when the app is uninstalled or upgraded.
