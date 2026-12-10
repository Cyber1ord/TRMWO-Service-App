// A newer ffmpeg (8.x) refuses -thread_queue_size on an input ("cannot be applied to input url pipe:0"). The Windows app ships the newest ffmpeg,
// and with that the stream, the recording and the mixer's sound never started. Here a stand-in ffmpeg behaves that way, and the app must
// still go live (picture and the mixer's sound), with no encoder restarts.
exports.minutes = 3;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const real = spawnSync("sh", ["-c", "command -v ffmpeg"]).stdout.toString().trim();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-newff-")), bin = path.join(dir, "bin"); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "ffmpeg"), `#!/bin/sh
for a in "$@"; do if [ "$a" = "-thread_queue_size" ]; then
  echo "Option thread_queue_size (set the maximum number of queued packets per stream on the muxer) cannot be applied to input url pipe:0 -- you are trying to apply an input option to an output file or vice versa. Move this option before the file it belongs to." >&2
  echo "Error parsing options for input file pipe:0." >&2; exit 234; fi; done
exec "${real}" "$@"
`, { mode: 0o755 });
  const app = await startApp({ env: { PATH: bin + path.delimiter + process.env.PATH, TRMWO_TEST_MIXER: "1" }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions: ["microphone", "camera"] });
  try {
    const port = await freePort(), out = path.join(dir, "a.flv"), sink = rtmpSink(port, out);
    await app.D(([port]) => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true);
      const s = document.getElementById("streamMixer"); if (s) { const dev = "lavfi:sine=frequency=600:sample_rate=48000"; if (![...s.options].some(o => o.value === dev)) { const o = document.createElement("option"); o.value = dev; o.textContent = dev; s.appendChild(o); } s.value = dev; s.dispatchEvent(new Event("change", { bubbles: true })); } }, [port]);
    await app.D(() => window.TRMWO_DEBUG.goLive());
    let live = false; for (let i = 0; i < 40 && !live; i++) { await wait(1000); live = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live when the ffmpeg refuses -thread_queue_size on inputs", live);
    await wait(12000);
    R.ok("the mixer's sound opened too", /Sound straight from the mixer: lavfi:sine/.test(app.log()), (app.log().match(/mixer[^\n]*/) || [""])[0]);
    R.ok("the encoder never had to restart", !/The encoder stopped/.test(app.log()), (app.log().match(/The encoder stopped[^\n]*/) || [""])[0].slice(0, 200));
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(5000);
    for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(800);
    const info = spawnSync("ffmpeg", ["-hide_banner", "-i", out], { encoding: "utf8" }).stderr || "";
    R.ok("the platform received picture and sound", /Video: h264/.test(info) && /Audio: aac/.test(info), info.split("\n").filter(l => /Stream/.test(l)).join(" | "));
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
