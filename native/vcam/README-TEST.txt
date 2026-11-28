REVIVAL STUDIO CAMERA - TEST VERSION (step 1: test pattern)
============================================================

This makes a new camera called "Revival Studio Camera" appear in Zoom,
Microsoft Teams, Google Meet and the Windows Camera app. For now it only
shows a TEST PICTURE (no real video yet). We need to know if that picture
shows up on your computer.

You need: a Windows 11 computer (64-bit) and an administrator password.
It will NOT work on Windows 10.


WHAT YOU SHOULD SEE
-------------------
- Top two thirds: seven coloured stripes (grey-white, yellow, light blue,
  green, pink, red, dark blue).
- A white stripe sliding from left to right across the colours, again and
  again (about every 4 seconds).
- Bottom third: dark blue with the words REVIVAL STUDIO CAMERA TEST PATTERN,
  and in yellow "FRAME 000123  00:00:04" - the numbers count up all the time.
- A yellow line under the numbers that fills up once every second, and a
  square on the right that flickers between black and white.
Zoom and Teams often show your own picture mirrored (back to front). That
is normal - other people see it the right way round.


STEP 1 - UNZIP
--------------
1. Find the downloaded zip file (rs-vcam-windows.zip) in your Downloads folder.
2. Right-click it > Properties. If you see a tick box called "Unblock" at the
   bottom, tick it and click OK. (If there is no Unblock box, that is fine.)
3. Right-click the zip > Extract All... > Extract.


STEP 2 - TURN THE CAMERA ON
---------------------------
1. Open the unzipped folder.
2. Right-click rsvcam-ctl.exe > "Run as administrator".
3. Windows asks "Do you want to allow this app to make changes?" > click Yes.
   (If a blue "Windows protected your PC" box appears first, click
   "More info" and then "Run anyway".)
4. A black window opens and prints steps [1/5] to [5/5].
   At step [5/5] it should say "SELF-TEST PASSED".
5. LEAVE THAT BLACK WINDOW OPEN. The camera only works while it is open.
   (You can minimise it.)


STEP 3 - TRY IT IN ZOOM
-----------------------
1. If Zoom was already running, quit it fully: right-click the Zoom icon
   near the clock (bottom right of the screen) > Exit. Then start Zoom again.
2. Zoom > click your picture/initials (top right) > Settings > Video.
3. Under "Camera", choose "Revival Studio Camera".
4. You should see the test picture described above.

ALSO PLEASE TRY (if you can):
- Windows Camera app: Start menu > type "Camera" > open it. If it shows a
  different camera, click the "switch camera" button until you see the test
  picture.
- Microsoft Teams: Settings > Devices > Camera > "Revival Studio Camera".
  Best of all, join a test call with someone and ask whether THEY can see it.
- Google Meet (in Chrome or Edge): meet.google.com > the gear (Settings) >
  Video > Camera > "Revival Studio Camera".


STEP 4 - TURN IT OFF
--------------------
Click the black window, type q and press Enter (or just close the window).


HOW TO UNINSTALL
----------------
Double-click "Uninstall camera.cmd" in the unzipped folder and click Yes
when Windows asks. (This removes the camera completely.)
"Camera status.cmd" shows whether the camera is installed and switched on.


IF IT SAYS "Access is denied" OR NO APP SHOWS THE CAMERA
--------------------------------------------------------
Start > Settings > Privacy & security > Camera. Make sure "Camera access",
"Let apps access your camera" and "Let desktop apps access your camera" are
all On. Then run rsvcam-ctl.exe as administrator again.


IF IT DOES NOT WORK - PLEASE SEND US
------------------------------------
1. A screenshot (photo with your phone is fine) of the black window.
2. Which apps you tried and what each one showed (a black picture? an error?
   the camera missing from the list? the picture frozen?).
3. Your Windows version: press the Windows key + R, type  winver  and press
   Enter - send a screenshot of that box.
4. THE LOG FILE. It is in a hidden folder, so do this:
     - Open File Explorer (the yellow folder icon).
     - Click in the address bar at the top, delete what is there, paste this
       and press Enter:
           %PROGRAMDATA%\RevivalStudioCamera
     - Send us the file vcam.log (and vcam.old.log if there is one).

Thank you for testing!
