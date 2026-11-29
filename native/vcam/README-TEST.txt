REVIVAL STUDIO CAMERA - TEST 2: NDI PICTURE AND SOUND
=====================================================

This makes a camera called "Revival Studio Camera" appear in Zoom, Microsoft
Teams, Google Meet and the Windows Camera app. A small program, the RECEIVER
(rsvcam-receiver.exe, an icon near the clock), takes an NDI source - for
example the Revival Studio program output - and:

  - shows its PICTURE in "Revival Studio Camera", and
  - plays its SOUND into a virtual microphone (VB-Cable), which you pick as
    the microphone in Zoom.

Without the receiver (or while no NDI source is chosen) the camera shows the
moving TEST PICTURE from test 1, so you can always tell the camera itself works.

You need: a Windows 11 computer (64-bit) and an administrator password.
It will NOT work on Windows 10. NDI Tools are NOT needed - the NDI part is
inside this folder (Processing.NDI.Lib.x64.dll, keep it next to the .exe files).

For SOUND you also need the free VB-Cable (https://vb-audio.com/Cable/).
Install it once, restart the computer, and the receiver finds it by itself.
(Pictures work without it.)


THE TEST PICTURE (when no NDI source is chosen)
-----------------------------------------------
- Top two thirds: seven coloured stripes, a white stripe sliding across.
- Bottom third: dark blue with REVIVAL STUDIO CAMERA TEST PATTERN and
  counting numbers.
Zoom and Teams often show your own picture mirrored (back to front). That
is normal - other people see it the right way round.


STEP 1 - UNZIP
--------------
1. Find the downloaded zip file in your Downloads folder.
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


STEP 3 - START THE RECEIVER AND CHOOSE THE NDI SOURCE
-----------------------------------------------------
1. Start Revival Studio (or any NDI sender) on this computer or another one on
   the same network, with NDI output on.
2. In the unzipped folder, double-click rsvcam-receiver.exe. (No administrator
   needed. If Windows asks about the firewall, click Allow - NDI needs it.)
3. A small icon appears near the clock (click the ^ arrow if it is hidden).
   Right-click it: the NDI sources it can see are listed. Click yours.
   (Click it again to switch it off. The choice is remembered.)
4. The icon's tooltip (hover) says what it is doing, for example
   "Revival Studio Camera: MYPC (Revival Studio) (30 fps)".
5. The menu also has: the sound status line, "Start with Windows" and
   "Open the log file".


STEP 4 - TRY IT IN ZOOM
-----------------------
1. If Zoom was already running, quit it fully: right-click the Zoom icon
   near the clock (bottom right of the screen) > Exit. Then start Zoom again.
2. Zoom > click your picture/initials (top right) > Settings > Video.
3. Under "Camera", choose "Revival Studio Camera". You should see the
   NDI picture (or the test picture if no source is chosen).
4. Zoom > Settings > Audio > Microphone: choose "CABLE Output (VB-Audio
   Virtual Cable)". Speak or play something in the NDI source: the green
   level bar should move. Turn "Automatically adjust microphone volume" OFF
   and switch Zoom's noise suppression to Low, or the music gets cut.
5. If you also hear the sound on the Revival Studio computer's speakers, that
   is the normal Revival Studio output; the receiver itself only plays into
   the virtual microphone.

ALSO PLEASE TRY (if you can):
- Windows Camera app: Start menu > type "Camera" > open it. If it shows a
  different camera, click the "switch camera" button.
- Microsoft Teams: Settings > Devices > Camera > "Revival Studio Camera",
  Microphone > "CABLE Output".
  Best of all, join a test call with someone and ask whether THEY can see and
  hear it.
- Google Meet (in Chrome or Edge): the gear (Settings) > Video / Audio.

Things to tell us: is the picture sharp? Does it keep up (no stuttering)?
Does the sound match the lips (a small delay is possible)? Does music sound
clean or cut?


STEP 5 - TURN IT OFF
--------------------
Right-click the receiver's icon > Quit. Then click the black window, type q
and press Enter (or just close the window).


HOW TO UNINSTALL
----------------
Double-click "Uninstall camera.cmd" in the unzipped folder and click Yes
when Windows asks. (This removes the camera completely.)
"Camera status.cmd" shows whether the camera is installed and switched on.
The receiver needs no uninstall: Quit it, untick "Start with Windows" first
if you ticked it, and delete the folder.


IF IT SAYS "Access is denied" OR NO APP SHOWS THE CAMERA
--------------------------------------------------------
Start > Settings > Privacy & security > Camera. Make sure "Camera access",
"Let apps access your camera" and "Let desktop apps access your camera" are
all On. Then run rsvcam-ctl.exe as administrator again.


IF THE CAMERA SHOWS ONLY THE TEST PICTURE, EVEN WITH A SOURCE CHOSEN
---------------------------------------------------------------------
- Hover over the receiver icon: does it say "waiting for ..."? Then no
  picture is arriving from that NDI source (is NDI output on? same network?
  firewall?).
- Quit and start the receiver again, then close and reopen the camera in Zoom.
- Send us the log (below).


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
5. If sound is the problem: a photo of Zoom's Audio settings and of Windows
   Settings > System > Sound (the list of output devices).

Thank you for testing!
