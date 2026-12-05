# Revival Studio Receiver

Shows what Revival Studio (or any NDI sender) sends out on NDI, on this computer's screens.

- Finds NDI sources by itself, and also on computers typed in by IP address (`192.168.1.20` or `192.168.1.20:5961`).
- Any number of screens: full screen on a chosen monitor, or in a window. Each shows one source or a 2×2 grid (up to 4).
- Sound to a chosen speaker. Reconnects by itself when the sender restarts. Can open its screens at start and start with Windows.
- Esc on a screen closes it.

Run: `npm install && npm start` (needs NDI Tools or the NDI runtime). `TRMWO_NDI_FAKE=1 npm start` uses a pretend NDI network.
Checks: `node test.js` (no screen needed); `xvfb-run node smoke.js` (launches the app, needs `npm install`).
"NDI® is a registered trademark of Vizrt Group."
