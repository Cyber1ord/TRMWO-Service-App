# TRMWO Service App – desktop versions (Windows and Mac)

This repository holds every version of the app and builds the installers.

**Download:** open the **Releases** page (on the right side of the repository's main page, or add `/releases` to its address) and pick the newest version:
- `TRMWO-Service-App-Setup-<version>.exe` for Windows 10/11
- `TRMWO-Service-App-<version>-mac-intel.dmg` for Intel Macs (MacBook Air 2017 on Monterey)
- `TRMWO-Service-App-<version>-mac-apple-silicon.dmg` for M1 and newer Macs
- `TRMWO-Service-App-<version>-browser.zip` for the browser version (folder `browser/`)

**Offline speech:** every build downloads the Vosk offline speech engine (`scripts/get-offline-speech.sh`, or the "Offline speech" step in `build.ps1`) into the app's `speech` folder, so verse detection works without internet. Actions → **Test offline speech** plays a recorded sentence into Chrome with the internet off and checks the verses are found.

**Make a new version:** change the files, then open **Actions** → **Release (all downloads)** → **Run workflow**, type a higher version number (e.g. `1.1.1`) and press **Run workflow**. In about 10 minutes all four files appear on a new Release.

- **Mac** (Intel Macs such as the MacBook Air 2017 on macOS Monterey, and Apple silicon): see *Mac* below.
- **Windows** builds **TRMWO-Service-App-Setup-<version>.exe**: one installer that puts the app on a Windows 10 or 11 PC with a desktop icon, a Start menu entry and streaming (ffmpeg) built in. Nothing else needs installing on the church PC.

## Mac

### Easiest: build it on the Mac itself (no GitHub needed)
1. Unzip this folder on the Mac.
2. Right-click **Build Mac app.command** → **Open** → **Open** (macOS asks because the file came from the internet).
3. Press Enter for version 1.13.1 and wait a few minutes (about 120 MB of downloads the first time).
4. Press Enter again to install it in **Applications**. It opens straight away. Drag it to the Dock to keep it handy.

It builds for the kind of Mac it runs on: Intel for a MacBook Air 2017, Apple silicon for newer Macs. An app built on your own Mac opens without the "unidentified developer" warning.

If double-clicking does nothing, open Terminal, type `bash ` (with a space), drag **Build Mac app.command** into the window and press Enter.

### Or let GitHub build a .dmg
In the repository's **Actions** tab, run **Build Mac app**. It makes two downloads under *Artifacts*: `mac-x64` (Intel, for the MacBook Air 2017) and `mac-arm64` (Apple silicon). Open the .dmg and drag the app to Applications. The first time, right-click the app → **Open** → **Open**, because it isn't signed with a paid Apple Developer certificate.

### What's in the Mac app
`TRMWO Service App.app` contains Node.js 22 (runs on macOS 11 Big Sur and newer, including Monterey), ffmpeg for that Mac type (with the Mac's built-in video encoder), and the app files. It opens the app in **Google Chrome** app mode (its own window; Edge or Brave also work). If no Chrome is installed it opens in Safari, where everything works except choosing screens automatically. Data lives in `~/Library/Application Support/TRMWO Service App`. Operator guide: `mac/SETUP GUIDE (Mac).txt`.

Chrome 150 is the last Chrome version for macOS Monterey. It keeps working; it just stops receiving updates.

## Windows

### Get the installer: the easy way (GitHub, nothing to install)

1. On github.com, create a new **private** repository, for example `trmwo-service-app`.
2. Upload everything in this folder to it, keeping the folders. The `.github` folder is hidden on some computers; it must be uploaded too, because it holds the build instructions. The simplest way is GitHub Desktop, or drag the whole folder onto the repository page.
3. Open the repository's **Actions** tab, choose **Build Windows installer**, press **Run workflow**, type a version (e.g. `1.0.0`) and press **Run workflow** again.
4. After about 5 minutes the run turns green. Open it and download **TRMWO-Service-App-Setup** under *Artifacts*. Unzip it to get the installer `.exe`.

For a new version later: change the files, run the workflow again with a higher version number (`1.0.1`). Installing it over the old one keeps all songs, templates and settings.

Tip: pushing a tag such as `v1.0.1` builds the installer and also attaches it to a GitHub **Release**, which gives you a permanent download link.

### Or build it on any Windows PC

Double-click **Build installer (Windows).bat**, type a version number, and wait a few minutes (it downloads about 150 MB the first time). The installer appears in the `dist` folder.

## What's inside

| Path | What it is |
|---|---|
| `browser/` | The browser version (open with the stream helper, or install as an app from Chrome/Edge) |
| `app/index.html` | The app itself (desktop versions) |
| `app/stream-helper.js` | Built-in server: serves the app, sends the stream to YouTube/Facebook, opens the app window |
| `app/SETUP GUIDE.txt` | Guide for operators (installed with the app, also in the Start menu) |
| `installer/setup.iss` | Inno Setup script: install folder, desktop icon, Start menu, uninstall |
| `installer/icon.ico` | App icon made from the church logo |
| `build.ps1` | Downloads Node.js and ffmpeg (checksums checked), prepares `TRMWO.exe`, builds the installer |
| `.github/workflows/build-windows.yml` | Runs `build.ps1` on GitHub's Windows computers |
| `build-mac.sh`, `Build Mac app.command` | Build the Mac app and .dmg |
| `mac/` | Mac icon and the Mac operator guide |
| `.github/workflows/build-mac.yml` | Builds the Mac .dmg files on GitHub |
| `.github/workflows/build-browser.yml` | Zips the browser version for download |

## How the installed app works

- The desktop icon runs `TRMWO.exe` (the Node.js runtime, renamed and set to run without a console window). It starts the app's server on this computer only (`127.0.0.1:8090`) and opens the app in **Microsoft Edge app mode**: its own window, no address bar or tabs.
- Edge is used because it is on every Windows 10/11 PC and supports everything the app needs: cameras, capture cards, screen choice for outputs, and live speech recognition for verse detection. If Edge is missing, Google Chrome is used.
- The app window uses its own private profile in `%LOCALAPPDATA%\TRMWO Service App`, separate from the user's normal browsing. Songs, templates, the Bible and settings are kept there, also across upgrades and uninstalls.
- Only one copy runs at a time. Closing the window closes the app about 45 seconds later (never while a stream is running). A minimised window counts as open.
- ffmpeg is in `ffmpeg\ffmpeg.exe` inside the install folder. It uses NVIDIA, Intel or AMD graphics-card encoding when the PC has it.
- A log is written to `%LOCALAPPDATA%\TRMWO Service App\helper.log`.

## Good to know

- **"Windows protected your PC"** appears for installers that aren't signed with a paid code-signing certificate. Click *More info* → *Run anyway*. To remove the warning, buy a code-signing certificate and sign the `.exe` after building.
- **Live listening** (automatic verse detection) needs the internet during the service, the same as before. Everything else works offline once the Bible is downloaded.
- **Licences:** Node.js (MIT) and ffmpeg (GPL; Windows build by BtbN) are included with their licence files. ffmpeg's source code is at https://ffmpeg.org. The app's own code belongs to the ministry.
