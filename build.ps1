<#
  Builds the Revival Studio Windows installer.

  Three ways to run it:
    • GitHub: the "Build Windows installer" action runs it for you (see README.md)
    • Double-click "Build installer (Windows).bat"
    • PowerShell:  .\build.ps1 -Version 1.0.0

  What it does:
    1. downloads the Node.js runtime and ffmpeg (checksums verified)
    2. turns Node into TRMWO.exe, which runs without a black console window
    3. gathers the app files into build\app
    4. builds dist\Revival-Studio-Setup-<version>.exe with Inno Setup
       (Inno Setup is installed for the current user if it isn't there)
  Downloads are cached in build\downloads, so the next build is quicker.
#>
param([string]$Version = "1.30.0", [switch]$AppOnly)   # -AppOnly: stop after the sealed app folder (used by the desktop/Electron build)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"   # makes Invoke-WebRequest much faster
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

if ($Version -notmatch '^\d+(\.\d+){1,3}$') { throw "The version must look like 1.0.0 (you gave '$Version')." }

$Root  = $PSScriptRoot
$Work  = Join-Path $Root "build"
$Cache = Join-Path $Work "downloads"
$App   = Join-Path $Work "app"
$Dist  = Join-Path $Root "dist"
$UA    = @{ "User-Agent" = "trmwo-build" }

function Step($m) { Write-Host ""; Write-Host "==> $m" -ForegroundColor Cyan }
# the same file from more than one place: the first that answers is used
function Get-Any($urls, $dest) {
  foreach ($u in $urls) { try { Get-File $u $dest; return } catch { Write-Warning "$u failed ($($_.Exception.Message))" } }
  throw "Couldn't download $(Split-Path $dest -Leaf) from any of its sources."
}
function Get-File($url, $dest) {
  if (Test-Path $dest) { Write-Host "    using cached $(Split-Path $dest -Leaf)"; return }
  Write-Host "    downloading $url"
  for ($try = 1; $try -le 6; $try++) {
    try { Invoke-WebRequest -Uri $url -OutFile "$dest.part" -Headers $UA -UseBasicParsing -TimeoutSec 600; break }
    catch { if ($try -eq 6 -or "$($_.Exception.Message)" -match "404") { throw }; Write-Host "    download failed ($($_.Exception.Message)); retrying in $($try*15)s"; Start-Sleep -Seconds ($try*15) }
  }
  Move-Item "$dest.part" $dest -Force
}
function Test-Sha256($file, $expected) {
  $got = (Get-FileHash $file -Algorithm SHA256).Hash.ToLower()
  if ($got -ne $expected.Trim().ToLower()) {
    Remove-Item $file -Force
    throw "The download $(Split-Path $file -Leaf) was damaged (checksum didn't match). Run the build again."
  }
  Write-Host "    checksum OK"
}
function Find-Iscc {
  $c = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe", "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe")
  foreach ($p in $c) { if ($p -and (Test-Path $p)) { return $p } }
  $cmd = Get-Command iscc.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

Remove-Item $App -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $App, $Cache, $Dist, (Join-Path $App "ffmpeg") | Out-Null

# ---------------------------------------------------------------- Node.js
Step "Node.js runtime (runs the app's built-in server)"
$nodeVer = $null
try {
  $idx = Invoke-RestMethod "https://nodejs.org/dist/index.json" -Headers $UA -UseBasicParsing
  $nodeVer = ($idx | Where-Object { $_.lts -and $_.version -like "v22.*" } | Select-Object -First 1).version
} catch { Write-Warning "Couldn't read the Node.js release list; using a fixed version." }
if (-not $nodeVer) { $nodeVer = "v22.12.0" }
Write-Host "    Node.js $nodeVer"
$nodeZipName = "node-$nodeVer-win-x64.zip"
$nodeZip = Join-Path $Cache $nodeZipName
Get-File "https://nodejs.org/dist/$nodeVer/$nodeZipName" $nodeZip
$sumFile = Join-Path $Cache "node-$nodeVer-SHASUMS256.txt"
Get-File "https://nodejs.org/dist/$nodeVer/SHASUMS256.txt" $sumFile
$line = Get-Content $sumFile | Where-Object { $_ -match ("\s" + [regex]::Escape($nodeZipName) + "$") } | Select-Object -First 1
if ($line) { Test-Sha256 $nodeZip (($line -split '\s+')[0]) } else { Write-Warning "No checksum listed for $nodeZipName" }
$nodeDir = Join-Path $Cache "node"
Remove-Item $nodeDir -Recurse -Force -ErrorAction SilentlyContinue
Expand-Archive $nodeZip $nodeDir -Force
$nodeExe = Get-ChildItem $nodeDir -Recurse -Filter node.exe | Select-Object -First 1
if (-not $nodeExe) { throw "node.exe wasn't found in the Node.js download." }
$exe = Join-Path $App "TRMWO.exe"
Copy-Item $nodeExe.FullName $exe
$nodeLicense = Join-Path $nodeExe.DirectoryName "LICENSE"
if (Test-Path $nodeLicense) { Copy-Item $nodeLicense (Join-Path $App "LICENSE-nodejs.txt") }

# ---------------------------------------------------------------- icon + name on TRMWO.exe (optional)
Step "Logo and name on TRMWO.exe"
try {
  $rc = Join-Path $Cache "rcedit-x64.exe"
  Get-File "https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe" $rc
  & $rc $exe --set-icon (Join-Path $Root "installer\icon.ico") `
    --set-version-string "FileDescription" "Revival Studio" `
    --set-version-string "ProductName" "Revival Studio" `
    --set-version-string "CompanyName" "The Revivalist Ministries World Outreach" `
    --set-version-string "OriginalFilename" "TRMWO.exe" `
    --set-file-version $Version --set-product-version $Version
  if ($LASTEXITCODE -ne 0) { throw "rcedit exit code $LASTEXITCODE" }
  Write-Host "    done"
} catch { Write-Warning "Couldn't put the logo on TRMWO.exe ($($_.Exception.Message)). Shortcuts still show the logo." }

# ---------------------------------------------------------------- no console window
Step "Make TRMWO.exe run without a console window"
# A Windows program says in its header whether it needs a console. Node is a console program (3);
# switching it to a window program (2) stops the black window from appearing. Node handles this mode.
$b = [IO.File]::ReadAllBytes($exe)
$pe = [BitConverter]::ToInt32($b, 0x3C)
if ($b[$pe] -ne 0x50 -or $b[$pe + 1] -ne 0x45) { throw "TRMWO.exe doesn't look like a Windows program." }
$off = $pe + 24 + 68          # Optional header -> Subsystem (same place for 32- and 64-bit)
$b[$off] = 2; $b[$off + 1] = 0
[IO.File]::WriteAllBytes($exe, $b)
Write-Host "    done"

# ---------------------------------------------------------------- ffmpeg
Step "ffmpeg (streaming engine, with NVIDIA / Intel / AMD hardware encoding)"
$gh = @{ "User-Agent" = "trmwo-build" }
if ($env:GITHUB_TOKEN) { $gh["Authorization"] = "Bearer $env:GITHUB_TOKEN" }
$rel = $null; $asset = $null
function VerOf($name) { $v = $name -replace '^ffmpeg-n([\d.]+)-.*$', '$1'; if ($v -notmatch '\.') { $v += ".0" }; try { [version]$v } catch { [version]"0.0" } }
function PickAsset($r) {
  # pinned to the 7.1 series (steady options; ffmpeg 8 changed how -thread_queue_size works and stopped the streaming of 1.47.12); the helper also copes with 8 now
  $a = $r.assets | Where-Object { $_.name -match '^ffmpeg-n7\.1-latest-win64-gpl-7\.1\.zip$' } | Select-Object -First 1
  if ($a) { return $a }
  # otherwise the newest stable release build; fall back to the daily build
  $a = $r.assets | Where-Object { $_.name -match '^ffmpeg-n[\d.]+-latest-win64-gpl-[\d.]+\.zip$' } | Sort-Object { VerOf $_.name } -Descending | Select-Object -First 1
  if (-not $a) { $a = $r.assets | Where-Object { $_.name -eq "ffmpeg-master-latest-win64-gpl.zip" } | Select-Object -First 1 }
  if (-not $a) { $a = $r.assets | Where-Object { $_.name -match 'win64-gpl(-[\d.]+)?\.zip$' -and $_.name -notmatch 'shared' } | Select-Object -First 1 }
  return $a
}
# BtbN rebuilds its "latest" release every day; while that runs the files can be missing, so also look at the previous releases
$cands = @()
foreach ($u in @("https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/latest", "https://api.github.com/repos/BtbN/FFmpeg-Builds/releases?per_page=8")) {
  try { $r = Invoke-RestMethod $u -Headers $gh -UseBasicParsing; $cands += @($r) } catch { Write-Host "    ($u didn't answer: $($_.Exception.Message))" }
}
foreach ($r in $cands) { if ($r.assets) { $a = PickAsset $r; if ($a) { $rel = $r; $asset = $a; break } } }
if ($asset) {
  Write-Host "    $($asset.name) (BtbN, $($rel.tag_name))"
  $ffZip = Join-Path $Cache $asset.name
  Get-File $asset.browser_download_url $ffZip
  $sumAsset = $rel.assets | Where-Object { $_.name -eq "checksums.sha256" } | Select-Object -First 1
  if ($sumAsset) {
    $sf = Join-Path $Cache "ffmpeg-checksums.sha256"
    Remove-Item $sf -ErrorAction SilentlyContinue
    Get-File $sumAsset.browser_download_url $sf
    $l = Get-Content $sf | Where-Object { $_ -match ("\s\*?" + [regex]::Escape($asset.name) + "$") } | Select-Object -First 1
    if ($l) { Test-Sha256 $ffZip (($l -split '\s+')[0]) } else { Write-Warning "No checksum listed for $($asset.name)" }
  }
} else {
  # second source: gyan.dev release build (GPL, includes NVIDIA / Intel / AMD encoders)
  Write-Host "    BtbN builds unavailable right now; using the gyan.dev release build"
  $ffZip = Join-Path $Cache "ffmpeg-release-essentials.zip"
  Get-File "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip" $ffZip
  $sf = Join-Path $Cache "ffmpeg-release-essentials.zip.sha256"
  Remove-Item $sf -ErrorAction SilentlyContinue
  try { Get-File "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip.sha256" $sf; $want = ((Get-Content $sf -Raw).Trim() -split '\s+')[0]; Test-Sha256 $ffZip $want }
  catch { if ($_.Exception.Message -match 'damaged') { throw } ; Write-Warning "No checksum available for the gyan.dev build" }
}
$ffDir = Join-Path $Cache "ffmpeg"
Remove-Item $ffDir -Recurse -Force -ErrorAction SilentlyContinue
Expand-Archive $ffZip $ffDir -Force
$ffExe = Get-ChildItem $ffDir -Recurse -Filter ffmpeg.exe | Select-Object -First 1
if (-not $ffExe) { throw "ffmpeg.exe wasn't found in the ffmpeg download." }
Copy-Item $ffExe.FullName (Join-Path $App "ffmpeg\ffmpeg.exe")
$ffLicense = Get-ChildItem $ffDir -Recurse -Filter "LICENSE*" | Select-Object -First 1
if ($ffLicense) { Copy-Item $ffLicense.FullName (Join-Path $App "ffmpeg\LICENSE.txt") }
# second, optional engine: the LGPL build of ffmpeg from the same BtbN release (no GPL parts; OpenH264 + graphics-card encoders)
try {
  $lg = $null
  foreach ($r in $cands) { if ($r.assets) { $lg = $r.assets | Where-Object { $_.name -match '^ffmpeg-n7\.1-latest-win64-lgpl-7\.1\.zip$' } | Select-Object -First 1; if (-not $lg) { $lg = $r.assets | Where-Object { $_.name -match '^ffmpeg-n[\d.]+-latest-win64-lgpl-[\d.]+\.zip$' } | Sort-Object { VerOf $_.name } -Descending | Select-Object -First 1 }; if (-not $lg) { $lg = $r.assets | Where-Object { $_.name -eq "ffmpeg-master-latest-win64-lgpl.zip" } | Select-Object -First 1 }; if ($lg) { $lgRel = $r; break } } }
  if ($lg) {
    Write-Host "    LGPL engine: $($lg.name)"
    $lgZip = Join-Path $Cache $lg.name; Get-File $lg.browser_download_url $lgZip
    $sumAsset = $lgRel.assets | Where-Object { $_.name -eq "checksums.sha256" } | Select-Object -First 1
    if ($sumAsset) { $sf = Join-Path $Cache "ffmpeg-lgpl-checksums.sha256"; Remove-Item $sf -ErrorAction SilentlyContinue; Get-File $sumAsset.browser_download_url $sf
      $l = Get-Content $sf | Where-Object { $_ -match ("\s\*?" + [regex]::Escape($lg.name) + "$") } | Select-Object -First 1; if ($l) { Test-Sha256 $lgZip (($l -split '\s+')[0]) } }
    $lgDir = Join-Path $Cache "ffmpeg-lgpl"; Remove-Item $lgDir -Recurse -Force -ErrorAction SilentlyContinue; Expand-Archive $lgZip $lgDir -Force
    $lgExe = Get-ChildItem $lgDir -Recurse -Filter ffmpeg.exe | Select-Object -First 1
    New-Item -ItemType Directory -Force (Join-Path $App "ffmpeg-lgpl") | Out-Null
    Copy-Item $lgExe.FullName (Join-Path $App "ffmpeg-lgpl\ffmpeg.exe")
    $lgLic = Get-ChildItem $lgDir -Recurse -Filter "LICENSE*" | Select-Object -First 1; if ($lgLic) { Copy-Item $lgLic.FullName (Join-Path $App "ffmpeg-lgpl\LICENSE.txt") }
    Set-Content (Join-Path $App "ffmpeg-lgpl\ABOUT.txt") "ffmpeg LGPL build from BtbN (https://github.com/BtbN/FFmpeg-Builds), $($lg.name). Source code: https://github.com/FFmpeg/FFmpeg. Includes OpenH264 (BSD licence, Cisco)."
    $enc = & (Join-Path $App "ffmpeg-lgpl\ffmpeg.exe") -hide_banner -encoders 2>$null
    if (($enc -join "`n") -match "libopenh264") { Write-Host "    LGPL engine includes OpenH264" } else { Write-Warning "The LGPL ffmpeg has no OpenH264; it will use the graphics card only" }
  } else { Write-Warning "No LGPL ffmpeg build found; the app will offer the standard engine only" }
} catch { Write-Warning "The LGPL ffmpeg couldn't be added ($($_.Exception.Message)); the standard engine still works"; Remove-Item (Join-Path $App "ffmpeg-lgpl") -Recurse -Force -ErrorAction SilentlyContinue }
$ffOut = & (Join-Path $App "ffmpeg\ffmpeg.exe") -hide_banner -version
if ($LASTEXITCODE -ne 0) { throw "The bundled ffmpeg didn't start." }
Write-Host "    $(@($ffOut)[0])"

# ---------------------------------------------------------------- app files
Step "App files"
Copy-Item (Join-Path $Root "app\*") $App -Recurse -Force
Copy-Item (Join-Path $Root "installer\icon.ico") $App -Force
Set-Content (Join-Path $App "version.txt") $Version -NoNewline
& $nodeExe.FullName --check (Join-Path $App "stream-helper.js")
if ($LASTEXITCODE -ne 0) { throw "stream-helper.js has a problem." }
Get-ChildItem $App -Recurse -File | ForEach-Object { "    {0,-34} {1,8:N1} MB" -f $_.FullName.Substring($App.Length + 1), ($_.Length / 1MB) }

# ---------------------------------------------------------------- Whisper (offline, more accurate)
Step "Whisper speech engine (whisper.cpp server, built here)"
try {
  $WVer = "1.7.6"; $wTgz = Join-Path $Cache "whisper.cpp-$WVer.tar.gz"
  $wSrc = Join-Path $Cache "whisper-src"; Remove-Item $wSrc -Recurse -Force -ErrorAction SilentlyContinue
  $gotTgz = $true; if (-not (Test-Path $wTgz)) { try { Get-File "https://github.com/ggml-org/whisper.cpp/archive/refs/tags/v$WVer.tar.gz" $wTgz } catch { $gotTgz = $false } }
  if ($gotTgz) { New-Item -ItemType Directory $wSrc | Out-Null; tar -xzf $wTgz -C $wSrc --strip-components=1; if ($LASTEXITCODE -ne 0) { throw "couldn't unpack whisper.cpp" } }
  else { git clone -q --depth 1 --branch "v$WVer" https://github.com/ggml-org/whisper.cpp $wSrc; if ($LASTEXITCODE -ne 0) { throw "couldn't download whisper.cpp" } }
  $wB = Join-Path $wSrc "build"
  # GGML_NATIVE=OFF: built for any processor with AVX2 (2013 and newer), not only the build computer's
  cmake -S $wSrc -B $wB -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_SDL2=OFF -DWHISPER_CURL=OFF -DGGML_NATIVE=OFF -DGGML_AVX=ON -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON -DGGML_OPENMP=OFF -DCMAKE_POLICY_DEFAULT_CMP0091=NEW -DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "cmake configure failed" }
  cmake --build $wB --config Release --target whisper-server -j 4 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "cmake build failed" }
  $wExe = Get-ChildItem $wB -Recurse -Filter "whisper-server.exe" | Select-Object -First 1
  if (-not $wExe) { throw "whisper-server.exe wasn't built" }
  $wOut = Join-Path $App "whisper"; New-Item -ItemType Directory -Force $wOut | Out-Null
  Copy-Item $wExe.FullName (Join-Path $wOut "whisper-server.exe")
  Get-ChildItem $wExe.DirectoryName -Filter "*.dll" | ForEach-Object { Copy-Item $_.FullName $wOut }
  Copy-Item (Join-Path $wSrc "LICENSE") (Join-Path $wOut "LICENSE.txt") -ErrorAction SilentlyContinue
  Set-Content (Join-Path $wOut "ABOUT.txt") "whisper.cpp $WVer (MIT licence), the offline Whisper speech engine for Revival Studio. Source code: https://github.com/ggml-org/whisper.cpp. The speech model is downloaded the first time Whisper is chosen."
  & (Join-Path $wOut "whisper-server.exe") --help *> $null
  Write-Host "    Whisper engine $WVer ready"
} catch { Write-Warning "The Whisper engine couldn't be added ($($_.Exception.Message)); the app keeps its other speech engines"; Remove-Item (Join-Path $App "whisper") -Recurse -Force -ErrorAction SilentlyContinue }

# ---------------------------------------------------------------- Whisper on the graphics card (optional)
Step "Whisper graphics-card engine (Vulkan, optional)"
try {
  if (-not $env:VULKAN_SDK -or -not $wSrc -or -not (Test-Path (Join-Path $wSrc "CMakeLists.txt")) -or -not (Test-Path (Join-Path $App "whisper"))) { Write-Host "    skipped (the Vulkan SDK isn't on this computer, or the normal engine wasn't built)" }
  else {
    $gB = Join-Path $wSrc "build-gpu"
    # same settings as the normal engine, plus Vulkan: runs on NVIDIA, AMD and Intel graphics cards through their normal drivers
    cmake -S $wSrc -B $gB -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_SDL2=OFF -DWHISPER_CURL=OFF -DGGML_NATIVE=OFF -DGGML_AVX=ON -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON -DGGML_OPENMP=OFF -DGGML_VULKAN=ON -DCMAKE_POLICY_DEFAULT_CMP0091=NEW -DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "cmake configure failed" }
    cmake --build $gB --config Release --target whisper-server -j 4 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "cmake build failed" }
    $gExe = Get-ChildItem $gB -Recurse -Filter "whisper-server.exe" | Select-Object -First 1
    if (-not $gExe) { throw "the graphics-card whisper-server.exe wasn't built" }
    $gOut = Join-Path $App "whisper-gpu"; New-Item -ItemType Directory -Force $gOut | Out-Null
    Copy-Item $gExe.FullName (Join-Path $gOut "whisper-server.exe")
    Get-ChildItem $gExe.DirectoryName -Filter "*.dll" | ForEach-Object { Copy-Item $_.FullName $gOut }
    Write-Host "    Whisper graphics-card engine ready"
  }
} catch { Write-Warning "The graphics-card Whisper engine couldn't be added ($($_.Exception.Message)); the normal engine is used"; Remove-Item (Join-Path $App "whisper-gpu") -Recurse -Force -ErrorAction SilentlyContinue }

# ---------------------------------------------------------------- offline speech
Step "Offline speech engine (Vosk: light and accurate English models)"
$Sp = Join-Path $App "speech"; New-Item -ItemType Directory $Sp -Force | Out-Null
$vmeta = Invoke-RestMethod "https://registry.npmjs.org/vosk-browser/latest" -Headers $UA -UseBasicParsing
$vtgz = Join-Path $Cache "vosk-browser-$($vmeta.version).tgz"
Get-File $vmeta.dist.tarball $vtgz
if ((Get-FileHash $vtgz -Algorithm SHA1).Hash.ToLower() -ne $vmeta.dist.shasum) { Remove-Item $vtgz -Force; throw "The vosk-browser download was damaged (checksum didn't match). Run the build again." }
$vx = Join-Path $Cache "vosk-browser"; Remove-Item $vx -Recurse -Force -ErrorAction SilentlyContinue; New-Item -ItemType Directory $vx | Out-Null
tar -xzf $vtgz -C $vx; if ($LASTEXITCODE -ne 0) { throw "Couldn't unpack vosk-browser." }
$vjs = Get-ChildItem $vx -Recurse -Filter vosk.js | Select-Object -First 1
if (-not $vjs) { throw "vosk.js wasn't found in the vosk-browser package." }
Copy-Item $vjs.FullName (Join-Path $Sp "vosk.js") -Force
$vlic = Join-Path $vx "package\LICENSE"; if (Test-Path $vlic) { Copy-Item $vlic (Join-Path $Sp "LICENSE-vosk-browser.txt") -Force }
$model = "vosk-model-small-en-us-0.15"
$mzip = Join-Path $Cache "$model.zip"
Get-File "https://alphacephei.com/vosk/models/$model.zip" $mzip
$mx = Join-Path $Cache "vosk-model"; Remove-Item $mx -Recurse -Force -ErrorAction SilentlyContinue
try { Expand-Archive $mzip $mx -Force } catch { Remove-Item $mzip -Force; throw "The speech model download was damaged. Run the build again." }
if (-not (Test-Path (Join-Path $mx $model))) { throw "Unexpected speech model layout." }
tar -czf (Join-Path $Sp "model-en.tar.gz") -C $mx $model; if ($LASTEXITCODE -ne 0) { throw "Couldn't pack the speech model." }
$big = "vosk-model-en-us-0.22-lgraph"
$bzip = Join-Path $Cache "$big.zip"
Get-File "https://alphacephei.com/vosk/models/$big.zip" $bzip
$bx = Join-Path $Cache "vosk-model-large"; Remove-Item $bx -Recurse -Force -ErrorAction SilentlyContinue
try { Expand-Archive $bzip $bx -Force } catch { Remove-Item $bzip -Force; throw "The large speech model download was damaged. Run the build again." }
if (-not (Test-Path (Join-Path $bx $big))) { throw "Unexpected large speech model layout." }
tar -czf (Join-Path $Sp "model-en-large.tar.gz") -C $bx $big; if ($LASTEXITCODE -ne 0) { throw "Couldn't pack the large speech model." }
Set-Content (Join-Path $Sp "README.txt") "Offline speech recognition for Revival Studio`r`n`r`nvosk.js: vosk-browser (https://github.com/ccoreilly/vosk-browser), Apache License 2.0`r`nmodel-en.tar.gz: $model, model-en-large.tar.gz: $big, from https://alphacephei.com/vosk/models (Alpha Cephei), Apache License 2.0"
Write-Host ("    engine {0:N1} MB, light model {1:N1} MB, accurate model {2:N1} MB" -f ((Get-Item (Join-Path $Sp "vosk.js")).Length / 1MB), ((Get-Item (Join-Path $Sp "model-en.tar.gz")).Length / 1MB), ((Get-Item (Join-Path $Sp "model-en-large.tar.gz")).Length / 1MB))

# ---------------------------------------------------------------- Bible data
Step "Bible text (KJV) and cross-references"
$Dd = Join-Path $App "data"; New-Item -ItemType Directory $Dd -Force | Out-Null
$kjv = Join-Path $Cache "kjv.json"
Get-Any @("https://cdn.jsdelivr.net/gh/thiagobodruk/bible@master/json/en_kjv.json", "https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_kjv.json") $kjv
Copy-Item $kjv (Join-Path $Dd "kjv.json") -Force
$xz = Join-Path $Cache "cross-references.zip"
Get-File "https://a.openbible.info/data/cross-references.zip" $xz
$xd = Join-Path $Cache "xr"; Remove-Item $xd -Recurse -Force -ErrorAction SilentlyContinue
Expand-Archive $xz $xd -Force
$xt = Get-ChildItem $xd -Recurse -Filter *.txt | Select-Object -First 1
if (-not $xt) { throw "cross_references.txt wasn't found." }
& $nodeExe.FullName (Join-Path $Root "scripts\make-xrefs.js") $xt.FullName (Join-Path $Dd "xrefs.json")
if ($LASTEXITCODE -ne 0) { throw "The cross-references couldn't be prepared." }
# more public-domain versions, converted to the app's layout (each source has a second address in case the first is down)
$more = @(
  @{ code = "asv"; urls = @("https://cdn.jsdelivr.net/gh/bibleapi/bibleapi-bibles-json@master/asv.json", "https://raw.githubusercontent.com/bibleapi/bibleapi-bibles-json/master/asv.json"); file = "asv-src.json" },
  @{ code = "web"; urls = @("https://raw.githubusercontent.com/seven1m/open-bibles/master/eng-web.usfx.xml", "https://cdn.jsdelivr.net/gh/seven1m/open-bibles@master/eng-web.usfx.xml"); file = "web-src.xml" },
  @{ code = "bsb"; urls = @("https://raw.githubusercontent.com/seven1m/open-bibles/master/eng-bsb.usfx.xml", "https://cdn.jsdelivr.net/gh/seven1m/open-bibles@master/eng-bsb.usfx.xml"); file = "bsb-src.xml" }
)
foreach ($b in $more) {
  $src = Join-Path $Cache $b.file; $ok = $false
  foreach ($u in $b.urls) { try { Get-File $u $src; $ok = $true; break } catch { Write-Warning "$($b.code): $u failed" } }
  if (-not $ok) { throw "Couldn't download the $($b.code.ToUpper()) Bible." }
  & $nodeExe.FullName (Join-Path $Root "scripts\bible2json.js") $src (Join-Path $Dd "$($b.code).json")
  if ($LASTEXITCODE -ne 0) { throw "The $($b.code.ToUpper()) Bible couldn't be prepared." }
}
$bbe = Join-Path $Cache "bbe.json"
Get-Any @("https://cdn.jsdelivr.net/gh/thiagobodruk/bible@master/json/en_bbe.json", "https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_bbe.json") $bbe
Copy-Item $bbe (Join-Path $Dd "bbe.json") -Force
Set-Content (Join-Path $Dd "README.txt") "Bible data for Revival Studio (all public domain except the cross references)`r`n`r`nkjv.json: King James Version, from github.com/thiagobodruk/bible`r`nbbe.json: Bible in Basic English, from github.com/thiagobodruk/bible`r`nasv.json: American Standard Version (1901), from github.com/bibleapi/bibleapi-bibles-json`r`nweb.json: World English Bible, from eBible.org via github.com/seven1m/open-bibles`r`nbsb.json: Berean Standard Bible (public domain since 2023), from github.com/seven1m/open-bibles`r`nxrefs.json: Cross references from OpenBible.info (https://www.openbible.info/labs/cross-references/), licensed CC BY"

# ---------------------------------------------------------------- tamper protection
Step "Seal the app files (tamper protection)"
& $nodeExe.FullName (Join-Path $Root "scripts\seal.js") $App
if ($LASTEXITCODE -ne 0) { throw "Sealing the app files failed." }
& $nodeExe.FullName --check (Join-Path $App "stream-helper.js")
if ($LASTEXITCODE -ne 0) { throw "stream-helper.js has a problem after sealing." }
if ($AppOnly) { Write-Host "    App folder ready: $App"; exit 0 }

# ---------------------------------------------------------------- installer
Step "Installer"
$iscc = Find-Iscc
if (-not $iscc) {
  Write-Host "    Inno Setup isn't installed; installing it for this user"
  $is = Join-Path $Cache "innosetup.exe"
  Get-File "https://jrsoftware.org/download.php/is.exe" $is
  Start-Process $is -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CURRENTUSER", "/SP-" -Wait
  $iscc = Find-Iscc
  if (-not $iscc) { throw "Inno Setup couldn't be installed. Install it from https://jrsoftware.org/isdl.php and run the build again." }
}
& $iscc "/DAppVer=$Version" (Join-Path $Root "installer\setup.iss")
if ($LASTEXITCODE -ne 0) { throw "Building the installer failed (Inno Setup exit code $LASTEXITCODE)." }

$out = Join-Path $Dist "Revival-Studio-Setup-$Version.exe"
Write-Host ""
Write-Host ("Done: {0}  ({1:N1} MB)" -f $out, ((Get-Item $out).Length / 1MB)) -ForegroundColor Green
