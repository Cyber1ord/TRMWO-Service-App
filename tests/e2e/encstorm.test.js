// An encoder that fails the moment it starts (as in a user's log: "Error parsing options for input file pipe:0") must not be started again
// for every picture the app sends: hundreds of ffmpeg programs a second froze the helper and the app restarted itself.
exports.minutes = 2;
const fs = require("fs"), path = require("path"), os = require("os");
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-storm-")), count = path.join(dir, "n.txt"), fake = path.join(dir, "ff.sh"), port = await freePort(), sink = rtmpSink(port, path.join(dir, "o.flv"));
  fs.writeFileSync(fake, `#!/bin/sh\ncase "$*" in *"-stats_period"*"pipe:0"*) echo x >> "${count}"; echo "Error parsing options for input file pipe:0." >&2; echo "Error opening input files: Invalid argument" >&2; exit 187;; esac\nexec ffmpeg "$@"\n`, { mode: 0o755 });
  const app = await startApp({ env: { FFMPEG: fake }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions: ["microphone", "camera"] });
  try {
    await app.D(port => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true); }, port);
    await wait(500); await app.D(() => window.TRMWO_DEBUG.goLive()); await wait(12000);
    const n = fs.existsSync(count) ? fs.readFileSync(count, "utf8").split("\n").filter(Boolean).length : 0;
    R.ok("a failing encoder is tried only a few times in 12 s (not hundreds)", n > 0 && n <= 12, n + " tries");
    const log = app.log();
    R.ok("the log says what ffmpeg complained about", /Invalid argument/.test(log));
    R.ok("the log says it is waiting between tries", /failed \d+ times in a row, waiting/.test(log));
    R.ok("the log is not flooded (under 15 'encoder stopped' lines)", (log.match(/The encoder stopped/g) || []).length < 15, (log.match(/The encoder stopped/g) || []).length + " lines");
    await app.D(() => window.TRMWO_DEBUG.endLive());
  } finally { sink.stop(); await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
