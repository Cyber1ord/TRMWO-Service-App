Revival Studio: the js/ folder
=================================
index.html holds the screen and the core of the app. Each self-contained feature lives here, one file each.
Each file is loaded by index.html before the main script and defines one function, window.TRMWO_<name>(X).
The main script calls it once and passes in what that feature borrows from the rest of the app (X).
The feature hands back the few things the rest of the app uses.

announce.js     announcement slides drawn over the program
camsettings.js  camera settings
clock.js        time of day and countdown to service on the program
congregation.js the Congregation button and auto camera director
directout.js    direct output of the picture to each screen
duet.js         GoStream Duet pairing. The helper holds the network link to the Duet; this follows the Duet's cameras,
grading.js      colour grading and LUTs per input (WebGL)
giving.js       the giving screen: lower third (Q) or full screen (Shift+Q) with accounts and a QR code
christmas.js    the Christmas package: snow, string lights, frame, countdown, lyrics glow, title card; one master switch (Shift+X)
qplan.js        the Quality plan buttons (YouTube 1080p + Facebook 720p, …); the main picture follows the highest destination
annloop.js      the announcements loop input: slides, pictures, giving, music, time to the service, cut at service time
graphics.js     graphics over the program
guide.js        the first-run guide (a short skippable tour; Ctrl+K, type Guide, shows it again)
headphones.js   headphone output and the mixer
helperstart.js  starting the stream helper
bmphone.js      the Phone (Blackmagic Camera) card: address, key, QR code, state
inputpick.js    the Add input window
keys.js         keyboard shortcuts
layedit.js      moving and resizing overlays on the program monitor
listenmeter.js  the listening level meter
lyricsdraw.js   lyrics drawing and the projector
lyricsonline.js lyrics from the internet (LRCLIB)
autopilot.js    Autopilot (Watch mode): hears singing / speech / quiet and logs what it would do, with a right/wrong score
voices.js       voice prints for Autopilot: knows who is speaking (MFCC + small GMM, kept on this computer)
faces.js        face prints for Autopilot: knows who is on a camera (face-api descriptors, kept on this computer)
features.js     Features: switch off what a church does not use (menus go, background work stops)
packs.js        template packs: zip files with verse/lyrics looks and slide sets (import, edit, save)
meters.js       audio meters
multidialog.js  the multi-view window
multiview.js    multi-view layouts: picture in picture, side by side, grids
phonecams.js    phones as cameras
precheck.js     the pre-service check (camera, sound, helper, screens, stream key, upload, computer, disk, storage, Whisper, Bible)
quotes.js       Quotes (save sayings, search them, show one beside the camera like a Bible verse)
recording.js    recording and snapshots
recovery.js     crash recovery
related.js      related verses
remote.js       the phone remote
rtmp.js         more RTMP servers and stream quality
search.js       verse search
searchtab.js    the Search tab
voice.js        voice commands ("Control, switch to camera 2" ...)
dialogs.js      pop-up windows can be moved and resized (remembers where you leave them)
frames.js       camera frame inputs: the live picture in a window of your own design, offering details, announcements
qr.js           QR code maker (used by camera frames)
slides.js       slide designs (palettes, fonts, the 16 slide layouts and how they are drawn)
social.js       Social media and Offering lower thirds
songs.js        the song lyrics library
verswitch.js    switches the Bible version when the preacher names it (“in the NIV”)
ewimport.js     import songs from EasyWorship (reads its SQLite song database and RTF files)
sounds.js       sound overlays
status.js       the system status board (one picture of everything going on, drawn for any screen or as an input)
streaming.js    live streaming through the stream helper
sysmon.js       the system monitor: processor, memory, frames, encoders, disk, graphics card
templates.js    templates
tracking.js     follow a person (crop and pan, or turn a PTZ camera over ONVIF / VISCA) and keep the face well lit (lifts a face that is too dark)
timer.js        the service timer and stage screen
topics.js       topics search
transcript.js   the sermon transcript

Rules when changing a feature
- Edit the feature's own file. If it needs something new from the app, add it to the call in index.html
  (search for window.TRMWO_<name>( ) and use it in the file as X.<name>.
highlights.js   moments to clip and the Short maker queue
smartclips.js   scoring of the strongest moments, video analysis, speaker finder
virality.js     the Virality screens (Set up, Working, Shorts, Settings)
- Keep app/ and browser/ identical (index.html, stream-helper.js, js/).
- Before sending out a build run:  node tests/names.js   (finds any name that is used but not defined)
                                   node tests/smoke.js   (opens the app and checks the main things)
- New files here are sealed automatically by scripts/seal.js.
