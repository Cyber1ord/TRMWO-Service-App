# Revival Studio Timer

Standalone service timer for church services, taken out of Revival Studio (RS). C++17 + Qt 6.

- Order of service: add, rename, reorder, remove, set minutes. Default 7 sections.
- Start/Pause, Next/Previous, Restart part, +/-1 and 5 minutes, "set time left" (12, 12:30, 1:12:30).
- Warn colour (amber) at N minutes left, red with "+" when over time, optional auto-start of next part.
- Stage screen for the preacher on any monitor: countdown, clock, or both; 12/24-hour clock; message bar.
- Keys: Space start/pause, N next, P previous, Esc closes the stage screen.
- Remembers its state between runs (a running timer keeps counting while the app was closed).

Build: `cmake -S . -B build -DBUILD_GUI=ON && cmake --build build`.
Core tests only (no Qt needed): `cmake -S . -B build -DBUILD_GUI=OFF && cmake --build build && ./build/core_tests`.
Windows build: GitHub Actions workflow `Timer (Windows)` makes a zip artifact.
