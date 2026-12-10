// Some Windows sound devices refuse the small capture buffer ("Error opening input files: I/O error") and the mixer's sound never started, so the
// stream used the browser's own sound (distorted). The helper now tries other ways of opening the device. A stand-in ffmpeg refuses the first
// way; the app must still get the mixer's sound, and say which way worked.
exports.minutes = 3;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const real = spawnSync("sh", ["-c", "command -v ffmpeg"]).stdout.toString().trim();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-mixw-")), bin = path.join(dir, "bin"); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "ffmpeg"), `#!/bin/sh
case " $* " in *" dshow "*)
  case " $* " in *" -audio_buffer_size 20 "*) echo "[dshow] Could not set the audio buffer" >&2; echo "Error opening input files: I/O error" >&2; exit 1;; esac
  while [ -n "$1" ]; do case "$1" in audio=*) shift; break;; esac; shift; done
  exec "${real}" -hide_banner -loglevel error -re -f lavfi -i "sine=frequency=600:sample_rate=48000" "$@";;
esac
exec "${real}" "$@"
`, { mode: 0o755 });
  const app = await startApp({ env: { PATH: bin + path.delimiter + process.env.PATH, TRMWO_TEST_WIN_MIX: "1" }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions: ["microphone", "camera"] });
  try {
    const port = await freePort(), out = path.join(dir, "a.flv"), sink = rtmpSink(port, out);
    await app.D(([port]) => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true);
      const s = document.getElementById("streamMixer"); if (s) { const dev = "Fake USB mixer"; if (![...s.options].some(o => o.value === dev)) { const o = document.createElement("option"); o.value = dev; o.textContent = dev; s.appendChild(o); } s.value = dev; s.dispatchEvent(new Event("change", { bubbles: true })); } }, [port]);
    await app.D(() => window.TRMWO_DEBUG.goLive());
    let live = false; for (let i = 0; i < 40 && !live; i++) { await wait(1000); live = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live", live);
    await wait(10000);
    const log = app.log();
    R.ok("the first way is refused and the next one is tried", /way 1 did not open/.test(log), (log.match(/Mixer sound[^\n]*/) || [""])[0]);
    R.ok("the mixer's sound opens", /Sound straight from the mixer: Fake USB mixer \(way 2\)/.test(log), (log.match(/mixer[^\n]*/gi) || []).slice(-3).join(" | "));
    R.ok("the app's own sound is not used instead", !/The mixer sound stopped/.test(log));
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(4000);
    for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(800);
    const info = spawnSync("ffmpeg", ["-hide_banner", "-i", out], { encoding: "utf8" }).stderr || "";
    R.ok("the platform received picture and sound", /Video: h264/.test(info) && /Audio: aac/.test(info), info.split("\n").filter(l => /Stream/.test(l)).join(" | "));
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
