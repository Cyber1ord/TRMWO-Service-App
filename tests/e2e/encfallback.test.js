// "Graphics card" chosen on a computer with no graphics-card video encoder (as on this test computer): the browser's picture is passed
// straight on (one encode) instead of being encoded a second time on the processor, and the operator is told. The stream picture comes
// straight from the program (no copy of the whole picture every frame) and reaches the platform at the full rate.
exports.minutes = 2;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-encfb-")), tone = toneWav(path.join(dir, "tone.wav")), port = await freePort(), out = path.join(dir, "o.flv");
  const sink = rtmpSink(port, out);
  const app = await startApp({ init: () => { try { localStorage.setItem("smx:hwFallback", "true"); localStorage.setItem("smx:sfGen", "true"); } catch {} }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  try {
    const hw = await app.D(async () => (await (await fetch(location.origin + "/hw-encoder")).json()));
    R.note("graphics-card encoder on this computer: " + (hw.hw || "none"));
    if (hw.hw) { R.ok("this test needs a computer without a graphics-card encoder (skipped)", true); return; }
    R.ok("the helper says there is no graphics-card encoder", hw.hw === "");
    const gen = await app.D(() => typeof MediaStreamTrackGenerator === "function" && typeof VideoFrame === "function" && localStorage.getItem("smx:sfGen") === "true");
    await app.D(port => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true); set("#streamEnc", "hardware"); }, port);
    await app.D(() => { window.__toasts = []; new MutationObserver(() => { const t = document.querySelector(".toast"); if (t && t.textContent && window.__toasts[window.__toasts.length - 1] !== t.textContent) window.__toasts.push(t.textContent); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
    await wait(500); await app.D(() => window.TRMWO_DEBUG.goLive());
    let ok = false; for (let i = 0; i < 30 && !ok; i++) { await wait(1000); ok = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live with Graphics card chosen", ok);
    await wait(12000); const toasts = await app.D(() => (window.__toasts || []).join(" | "));
    const log = app.log();
    const h264 = await app.D(() => ["video/webm;codecs=h264,opus", "video/mp4;codecs=avc1"].some(t => MediaRecorder.isTypeSupported(t)));
    if (!h264) { R.note("this browser can't make H.264 (no licensed codecs on this test computer), so the processor has to encode: checked that it says so");
      R.ok("without H.264 in the browser, the helper says the processor encodes", /this browser can't make H\.264 itself/.test(app.log()));
      R.ok("the operator is told the processor encodes", /made by the processor/.test(await app.D(() => (window.__toasts || []).join(" | "))));
      await app.D(() => window.TRMWO_DEBUG.endLive()); return; }
    R.ok("the helper passes the picture straight on (no second encode)", /passed straight on/.test(log) && !/processor is encoding instead/.test(log) && !/libx264/.test(log));
    R.ok("the operator is told why", /No graphics-card encoder was found on this computer, so the stream is sent as the app makes it/.test(toasts), toasts.slice(0, 200));
    R.ok("the choice stays as the operator set it", (await app.D(() => document.getElementById("streamEnc").value)) === "hardware");
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(5000);
    for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(800);
    const n = spawnSync("ffprobe", ["-v", "quiet", "-select_streams", "v", "-count_packets", "-show_entries", "stream=codec_name,nb_read_packets:format=duration", "-of", "csv=p=0", out], { encoding: "utf8" }).stdout.trim().split(/[,\n]/);
    R.note("picture received: " + n.join(" ") + (gen ? " (fed straight from the program)" : " (copied, this browser has no fed track)"));
    const rate = +n[1] / +n[2];
    R.ok("the platform received H.264 pictures at about the full rate (30 a second; the first and last moments count against it, so above 22)", n[0] === "h264" && rate > 22, rate.toFixed(1) + " a second (" + n.join(" ") + ")");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { sink.stop(); await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
