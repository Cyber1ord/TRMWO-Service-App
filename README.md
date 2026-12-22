# Revival Studio Timer

Standalone service timer for church services, taken out of Revival Studio (RS). C++17 + Qt 6 (Windows).

## What it does
- One window for the whole service: the order of service on the left, the preacher's screen in the middle with the buttons under it, the message and the settings used less on the right.
- The strip at the top is the whole service as one line: what is done, the part that is on, what is to come, and when the service ends. With a planned start (Edit), it also says how much later or earlier than planned.
- Order of service: add, rename, reorder, remove, set minutes. Default 7 parts.
- Start/Pause, Next/Previous, Go to, Restart part, +/- 1 and 5 minutes, any amount, "Time left" and "Ends at".
- One step back: Next, Previous, Go to, Restart part, a new time and New service can each be undone.
- Warn colour at N minutes left, red flash when the time is up. Optional auto-start of the next part.
- Stage screen for the preacher on any monitor (Identify helps): countdown, clock or both, 12/24-hour, a bar that empties, a message.
- Messages: four ready ones (their words can be changed), or type your own. Nothing reaches the stage before Send.
- Keys: Space start/pause, N next, P previous, Ctrl+Z one step back, Esc on the stage screen hides it. While you type in a box they only type.

## Rules worth knowing
- A part keeps its time for 10 minutes after it is left. Back within 2 minutes counts as a slip: its clock never stopped. A part that ran for less than 10 seconds keeps nothing.
- On the last part, Next does nothing. A key held down counts once.
- New service: every part gets its full time again and the first part waits for Start. The program also opens this way when it was not used for 6 hours. Within 6 hours it carries on where it was, and a running timer keeps counting while the program was closed.
- Stage cable out: the picture goes away and never lands on the control window or on another screen. Cable in: it goes back by itself, and the keyboard stays in the program you are using. The screen is known by its make, model and serial number. When it is not certain which one it is (two TVs that are the same), the picture stays away until you choose. A screen keeps its number.
- Windows does not go to sleep while the stage screen shows or a timer runs.
- Closing asks first, but only while the stage screen shows. The saved file is replaced in one step, so a power cut cannot leave half of it.

## Link with Revival Studio (HTTP, port 8765, off until you turn it on in Connections)
RS sends, the Timer follows. In RS: Timer drawer, "Timer app" tab. Windows asks to allow the network the first time the link is on.
Endpoints (JSON, CORS open), defined in `src/ControlServer.h` and `MainWindow::handleApi`:
- `GET /api/state` (also `version`, `undo`, `stage`: live, hidden or unplugged, `awake`)
- `POST /api/order` `{"sections":[{"id","name","mins"}]}` (the running part is kept by its id)
- `POST /api/cmd` `{"cmd":"start|pause|toggle|next|prev|restart|go|adjust|set|sync|undo|newservice", "index", "run", "ms", "text", "remainMs", "running"}`. `go` to the part that is on only starts or pauses it. `sync` sets the part and the time exactly, and leaves nothing to undo.
- `POST /api/message` `{"text"}`. RS sends its message again with every sync, so only a text that differs from the last one sent counts. A message typed in the Timer therefore stays.
- `POST /api/stage` `{"on":true}` shows or hides the stage screen
- `POST /api/ndi` `{"on":true}`, `POST /api/video` `{"mode":0|1|2,"source":"NAME"}`, `POST /api/stagemode` `{"mode":0|1|2}`, `POST /api/snapshot` (draws the stage picture to a PNG in the temp folder)
There is no password: anyone on your network can send commands while the link is on.

## NDI
- Out: the stage picture (timer only) as the NDI source "Revival Studio Timer" (1280x720, 15 fps). In RS: Add input, NDI.
- In: show any NDI source (for example the RS program) behind the timer or in the left half of the stage screen.
- The NDI runtime (Processing.NDI.Lib.x64.dll) comes with the installer and the zip. NDI(R) is a registered trademark of Vizrt Group.

## Fonts
Barlow and Barlow Condensed (`res/fonts`, SIL Open Font License 1.1, see `res/fonts/OFL.txt`) are inside the program, so it looks the same on every PC.

## Where things are
`timer_core` the countdown, going back, undo. `service_plan` when each part was and when the service ends. `screen_find` which screen is the stage screen after its cable was out. These have no window code in them. `MainWindow.cpp` what the buttons do, `MainWindowUi.cpp` what is where, `Dash` the parts that draw themselves, `StageWindow` the preacher's screen (the small picture in the middle is drawn by the same code), `KeepAwake` no sleep during the service, `Theme` colours and fonts.

## Build and test
`cmake -S . -B build -DBUILD_GUI=ON && cmake --build build && ctest --test-dir build --output-on-failure`.
Core tests only (no Qt needed): `cmake -S . -B build -DBUILD_GUI=OFF && cmake --build build && ./build/core_tests`.
`ui_tests` presses the real buttons and keys of the real window, with a settings file of its own.
Windows build: the GitHub Actions workflow `Timer (Windows)` runs the tests, starts the program, tests the link, NDI, the closing question and the installer, takes screenshots, and publishes a pre-release of its own for each version (`timer-v1.2.0`). Older versions stay where they are. The version is set in one place: `CMakeLists.txt`.
