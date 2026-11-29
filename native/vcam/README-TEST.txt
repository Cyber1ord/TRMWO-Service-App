REVIVAL STUDIO CAMERA - TEST 3: WINDOWS 10 AND 11, NDI PICTURE AND SOUND
=======================================================================

This makes a camera called "Revival Studio Camera" appear in Zoom, Microsoft
Teams, Google Meet and OBS. A small program, the RECEIVER
(rsvcam-receiver.exe, an icon near the clock), takes an NDI source - for
example the Revival Studio program output - and:

  - shows its PICTURE in "Revival Studio Camera", and
  - plays its SOUND into a virtual microphone (VB-Cable), which you pick as
    the microphone in Zoom.

Without the receiver (or while no NDI source is chosen) the camera shows the
moving TEST PICTURE from test 1, so you can always tell the camera itself works.

You need: a Windows 10 or Windows 11 computer (64-bit) and an administrator
password (asked once, to install the camera). NDI Tools are NOT needed - the
NDI part is inside this folder (Processing.NDI.Lib.x64.dll, keep it next to
the .exe files).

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
(You only see this while the receiver program is open - see step 3.)


STEP 1 - UNZIP
--------------
1. Find the downloaded zip file in your Downloads folder.
2. Right-click it > Properties. If you see a tick box called "Unblock" at the
   bottom, tick it and click OK. (If there is no Unblock box, that is fine.)
3. Right-click the zip > Extract All... > Extract.
   Keep all the files together in one folder.


STEP 2 - INSTALL THE CAMERA (once)
----------------------------------
1. Open the unzipped folder.
2. Double-click  "Install camera (Windows 10 and 11).cmd"
3. Windows asks for permission: click Yes.
   (If a blue "Windows protected your PC" box appears, click "More info" and
   then "Run anyway".)
4. A black window prints DONE when the camera is installed. Press a key to close it.
   The camera stays installed (also after a restart) until you uninstall it.

(Windows 11 only, optional, an older method: rsvcam-ctl.exe, run as
administrator and left open. It makes a second camera of the same name. You do
not need it - the install above works on Windows 11 as well.)


STEP 3 - START THE RECEIVER AND CHOOSE THE NDI SOURCE
-----------------------------------------------------
1. Start Revival Studio (or any NDI sender) on this computer or another one on
   the same network, with NDI output on.
2. In the unzipped folder, double-click rsvcam-receiver.exe. (No administrator
   needed. Keep it open while you use the camera. If Windows asks about the firewall, click Allow - NDI needs it.)
3. A small icon appears near the clock (click the ^ arrow if it is hidden).
   Right-click it: the NDI sources it can see are listed. Click yours.
   (Click it again to switch it off. The choice is remembered.)
4. The icon's tooltip (hover) says what it is doing, for example
   "Revival Studio Camera: MYPC (Revival Studio) (30 fps)".
   NDI NOT SHOWING? The menu item "Add an NDI computer by IP address..." lets you
   type the IP address of the Revival Studio computer (find it there with
   Start > cmd > ipconfig > IPv4 Address). The receiver then looks at that
   computer directly - this works even when the two computers are on different
   networks. Also check: NDI output is ON in Revival Studio ("TRMWO Program"),
   both computers are on a "Private" network, and the firewall allowed
   rsvcam-receiver.exe (and Revival Studio) - Windows asks the first time.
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
- (The built-in Windows "Camera" app may NOT list this camera on Windows 10:
  it only shows the Windows 11 method. That is not a problem for Zoom.)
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
Right-click the receiver's icon > Quit. The camera stays installed; it simply
shows a black picture until the receiver is opened again.


HOW TO UNINSTALL
----------------
Double-click "Uninstall camera (Windows 10 and 11).cmd" in the unzipped folder
and click Yes when Windows asks. (This removes the camera completely.)
For the Windows 11 method only: "Uninstall camera.cmd".
"Camera status.cmd" shows whether the camera is installed and switched on.
The receiver needs no uninstall: Quit it, untick "Start with Windows" first
if you ticked it, and delete the folder.


IF NO APP SHOWS THE CAMERA
--------------------------
Close the app completely and open it again (Zoom: right-click its icon near the
clock > Exit). If it still is not in the list, restart the computer once.
Apps that are 32-bit (very old) will not see it. Zoom, Teams, Chrome, Edge and
OBS are fine.

(Windows 11 method only) If it says "Access is denied":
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
