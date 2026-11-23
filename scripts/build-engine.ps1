# Builds the native engine (rs-engine.exe) on Windows with Visual Studio and the FFmpeg libraries (BtbN's shared GPL build: NVENC, QSV,
# AMF, x264, x265, SRT, Media Foundation AAC), runs its tests, and puts it with its DLLs in the given folder (default: app\engine).
param([string]$Out = "app\engine", [switch]$SkipTests)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$deps = Join-Path $root "native\deps"
New-Item -ItemType Directory -Force $deps | Out-Null
$ff = Join-Path $deps "ffmpeg"
if (-not (Test-Path "$ff\include\libavcodec\avcodec.h")) {
  $url = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n7.1-latest-win64-gpl-shared-7.1.zip"
  Write-Host "Downloading FFmpeg libraries: $url"
  Invoke-WebRequest $url -OutFile "$deps\ff.zip"
  Expand-Archive "$deps\ff.zip" -DestinationPath $deps -Force
  $dir = Get-ChildItem $deps -Directory | Where-Object { $_.Name -like "ffmpeg-n7.1*" } | Select-Object -First 1
  if (Test-Path $ff) { Remove-Item $ff -Recurse -Force }
  Move-Item $dir.FullName $ff
}
$build = Join-Path $root "native\engine\build"
cmake -S (Join-Path $root "native\engine") -B $build -A x64 -DFFMPEG_DIR="$ff"
cmake --build $build --config Release --parallel
$bin = Join-Path $build "Release"
Copy-Item "$ff\bin\*.dll" $bin -Force
if (-not $SkipTests) { & "$bin\rs-engine-tests.exe"; if ($LASTEXITCODE -ne 0) { throw "engine tests failed" } }
$dest = if ([IO.Path]::IsPathRooted($Out)) { $Out } else { Join-Path $root $Out }
New-Item -ItemType Directory -Force $dest | Out-Null
Copy-Item "$bin\rs-engine.exe" $dest -Force
Copy-Item "$ff\bin\*.dll" $dest -Force
Write-Host "Native engine ready in $dest"
