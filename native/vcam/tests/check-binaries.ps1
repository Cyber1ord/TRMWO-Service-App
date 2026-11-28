# Checks the built binaries:
#  - rsvcam.dll exports the 4 COM entry points
#  - rsvcam.dll and rsvcam-ctl.exe do not need the Visual C++ redistributable (static CRT)
#  - rsvcam-ctl.exe asks for administrator rights (manifest)
param(
  [Parameter(Mandatory = $true)][string]$Dll,
  [Parameter(Mandatory = $true)][string]$Exe
)
$ErrorActionPreference = 'Stop'
$failed = 0
function Fail($msg) { Write-Host "FAIL: $msg"; $script:failed++ }

$dumpbin = Get-Command dumpbin.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
if (-not $dumpbin) {
  $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
  $dumpbin = & $vswhere -latest -products * -find 'VC\Tools\MSVC\**\bin\Hostx64\x64\dumpbin.exe' | Select-Object -First 1
}
if (-not $dumpbin) { throw 'dumpbin.exe not found' }
Write-Host "dumpbin: $dumpbin"

$exports = & $dumpbin /nologo /exports $Dll | Out-String
Write-Host $exports
foreach ($name in 'DllCanUnloadNow', 'DllGetClassObject', 'DllRegisterServer', 'DllUnregisterServer') {
  if ($exports -notmatch "\b$name\b") { Fail "rsvcam.dll does not export $name" } else { Write-Host "ok: export $name" }
}

foreach ($bin in $Dll, $Exe) {
  $deps = & $dumpbin /nologo /dependents $bin | Out-String
  Write-Host $deps
  if ($deps -match '(?i)vcruntime|msvcp|ucrtbase|api-ms-win-crt') { Fail "$bin depends on the Visual C++ runtime (static CRT not applied)" }
  else { Write-Host "ok: $([IO.Path]::GetFileName($bin)) has no VC++ runtime dependency" }
}

$text = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($Exe))
if ($text -match "requireAdministrator") { Write-Host 'ok: rsvcam-ctl.exe manifest requests administrator' }
else { Fail 'rsvcam-ctl.exe manifest does not request administrator' }
if ($text -match "asInvoker") { Fail 'rsvcam-ctl.exe manifest also contains asInvoker' }

if ($failed) { Write-Host "check-binaries: $failed check(s) FAILED"; exit 1 }
Write-Host 'check-binaries: all checks passed'
