TRMWO Service App: the js/ folder
=================================
index.html holds the screen and the core of the app. Self-contained features live here, one file each.
Each file is loaded by index.html before the main script and defines one function, window.TRMWO_<name>(X).
The main script calls it once and passes in what that feature borrows from the rest of the app (X).
The feature hands back the few things the rest of the app uses.

slides.js      slide designs (16 looks)           quotes.js     saved quotes, shown like verses
duet.js        GoStream Duet pairing and buttons   status.js     system status board
precheck.js    pre-service check                   inputpick.js  the Add input window
grading.js     colour grading and LUTs             multiview.js  picture-in-picture, side by side, grids
sysmon.js      system monitor                      directout.js  pictures to each screen
announce.js    announcement slides                 highlights.js sermon highlights
clock.js       time of day and countdown           streaming.js  live streaming to the destinations

Rules when changing a feature
- Edit the feature's own file. If it needs something new from the app, add it in the call in index.html (look for
  window.TRMWO_<name>( ) and in the file's first lines (X.<name>).
- Keep app/ and browser/ identical (index.html, stream-helper.js, js/).
- Before sending out a build run:  node tests/names.js   (finds any name that is used but not defined)
                                   node tests/smoke.js   (opens the app and checks the main things)
- New files here are sealed automatically by scripts/seal.js.
