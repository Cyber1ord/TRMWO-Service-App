// "Hold steady": a short slow spell changes nothing; a slow spell that never ends lowers the quality once (the last resort), and it is never raised again.
// (With Hold steady off the same slow-down does lower it: tests/e2e/seamless.test.js covers that.)
exports.minutes = 3;
const fs = require("fs"), path = require("path"), os = require("os");
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-hold-")), tone = toneWav(path.join(dir, "tone.wav")), port = await freePort(), out = path.join(dir, "o.flv");
  const hook = path.join(dir, "hook.json"), say = o => fs.writeFileSync(hook, JSON.stringify({ mbps: 50, ...o })); say({ weak: false });
  const sink = rtmpSink(port, out);
  const app = await startApp({ env: { TRMWO_AQ_TEST_FILE: hook, TRMWO_AQ_FAST: "1" }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  const until = async (re, s) => { for (let i = 0; i < s * 2; i++) { const m = app.log().match(re); if (m) return m; await wait(500); } return null; };
  const goLive = async hold => {
    await app.D(({ port, hold }) => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dFbOn", false); set("#dCuOn", false); set("#dYtUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dYtKey", "k"); set("#dYtQ", ""); set("#dYtHold", hold); set("#dYtOn", true); }, { port, hold });
    await app.D(() => window.TRMWO_DEBUG.goLive());
    let ok = false; for (let i = 0; i < 30 && !ok; i++) { await wait(1000); ok = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    return ok;
  };
  try {
    R.ok("goes live with Hold steady on", await goLive(true));
    await wait(4000); say({ weak: true }); await wait(4000); say({ weak: false });   // a short slow spell
    const early = await until(/Automatic quality: YouTube lowered/, 12);
    R.ok("Hold steady: a short slow spell changes nothing", !early, early ? early[0] : "");
    say({ weak: true });   // a slow spell that does not end: the last resort
    const low = await until(/Automatic quality: YouTube lowered to 720p/, 40);
    R.ok("Hold steady: after it stays slow, the quality is lowered one step", !!low);
    say({ weak: false });
    const up = await until(/Automatic quality: YouTube raised/, 30);
    R.ok("and it is never raised again", !up, up ? up[0] : "");
    const steps = app.log().split("\n").filter(l => /Automatic quality: YouTube/.test(l)).length;
    R.ok("only one step in all: lowered once, nothing else", steps === 1, steps + " quality changes");
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(3000);
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { sink.stop(); await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
