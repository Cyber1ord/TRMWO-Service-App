# Builds the native engine (rs-engine.exe) on Windows with Visual Studio and the FFmpeg libraries (BtbN's shared GPL build: NVENC, QSV,
# AMF, x264, x265, SRT, Media Foundation AAC), runs its tests, and puts it with its DLLs in the given folder (default: app\engine).
param([string]$Out = "app\engine", [switch]$SkipTests)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$deps = Join-Path $root "native\deps"
New-Item -ItemType Directory -Force $deps | Out-Null
$ff = Join-Path $deps "ffmpeg"
if (-not (Test-Path "$ff\include\libavcodec\avcodec.h")) {
  # BtbN keeps only the newest few versions: the list is read, 8.1 is taken when it is there, else the newest numbered one
  $base = "https://github.com/BtbN/FFmpeg-Builds/releases/latest/download"
  Invoke-WebRequest "$base/checksums.sha256" -OutFile "$deps\checksums.sha256" -UseBasicParsing
  $names = Get-Content "$deps\checksums.sha256" | ForEach-Object { ($_ -split "\s+")[-1] } | Where-Object { $_ -match '^ffmpeg-n[0-9.]+-latest-win64-gpl-shared-[0-9.]+\.zip$' }
  $name = $names | Where-Object { $_ -like "ffmpeg-n8.1-*" } | Select-Object -First 1
  if (-not $name) { $name = $names | Sort-Object { [version](($_ -replace '^ffmpeg-n([0-9.]+)-.*','$1') + ".0") } | Select-Object -Last 1 }
  if (-not $name) { throw "No Windows FFmpeg build found in BtbN's list" }
  Write-Host "Downloading FFmpeg libraries: $name"
  Invoke-WebRequest "$base/$name" -OutFile "$deps\ff.zip" -UseBasicParsing
  Expand-Archive "$deps\ff.zip" -DestinationPath $deps -Force
  $dir = Get-ChildItem $deps -Directory | Where-Object { $_.Name -like "ffmpeg-n*" -and $_.Name -ne "ffmpeg" } | Select-Object -First 1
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
