# Revival Studio Timer

Standalone service timer for church services, taken out of Revival Studio (RS). C++17 + Qt 6 (Windows).

## What it does
- Order of service: add, rename, reorder, remove, set minutes. Default 7 sections.
- Start/Pause, Next/Previous, Restart part, +/- 1 and 5 minutes, any amount (minutes and seconds), "set time left" (12, 12:30, 1:12:30).
- Warn colour at N minutes left, over-time colour with "+". Optional auto-start of the next part.
- Look: font, text size, bold, background, normal / warning / over-time colours.
- Stage screen for the preacher on any monitor (Identify screens helps): countdown, clock or both, 12/24-hour, message bar.
- Keys: Space start/pause, N next, P previous, Esc closes the stage screen.
- Remembers its state (a running timer keeps counting while the app was closed).

## Link with Revival Studio (HTTP, port 8765, on by default)
RS sends, the Timer follows. In RS: Timer drawer, "Timer app" tab. Windows asks to allow the network the first time the app starts.
Endpoints (JSON, CORS open), defined in `src/ControlServer.h` and `MainWindow::handleApi`:
- `GET /api/state`
- `POST /api/order` `{"sections":[{"id","name","mins"}]}` (the running part is kept by its id)
- `POST /api/cmd` `{"cmd":"start|pause|toggle|next|prev|restart|go|adjust|set|sync", "index", "run", "ms", "text", "remainMs", "running"}`
- `POST /api/message` `{"text"}`
- `POST /api/ndi` `{"on":true}`, `POST /api/video` `{"mode":0|1|2,"source":"NAME"}`, `POST /api/stagemode` `{"mode":0|1|2}`, `POST /api/snapshot` (draws the stage picture to a PNG in the temp folder)
There is no password: anyone on your network can send commands while the link is on.

## NDI
- Out: the stage picture (timer only) as the NDI source "Revival Studio Timer" (1280x720, 15 fps). In RS: Add input, NDI.
- In: show any NDI source (for example the RS program) behind the timer or in the left half of the stage screen.
- The NDI runtime (Processing.NDI.Lib.x64.dll) comes in the zip. NDI(R) is a registered trademark of Vizrt Group.

## Build
`cmake -S . -B build -DBUILD_GUI=ON && cmake --build build`.
Core tests only (no Qt needed): `cmake -S . -B build -DBUILD_GUI=OFF && cmake --build build && ./build/core_tests`.
Windows build: GitHub Actions workflow `Timer (Windows)` starts the app, tests the link and NDI, takes screenshots and publishes a zip to the `timer-latest` pre-release.
