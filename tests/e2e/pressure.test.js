// Picture before sound: when the computer can't keep up with the stream, RS sends fewer pictures a second and never touches the sound.
// The encoder is made to report that it's slow (test hook), then fast again. Checked on what the platform receives: fewer pictures a
// second while slow, the full rate back afterwards, no gap in the sound at any point, and plain messages saying why.
exports.minutes = 4;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
function pcm(file) { const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], { maxBuffer: 512e6 }); const b = r.stdout; return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4)); }
/* the times of the distinct pictures received: an encoder that sends a fixed 30 a second repeats pictures to fill in, so repeats are
   left out (mpdecimate) and only new pictures are counted */
function videoTimes(file) { const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "info", "-i", file, "-an", "-vf", "mpdecimate=hi=64*2:lo=64:frac=0.05,showinfo", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 256e6 });
  return (r.stderr || "").split("\n").map(l => (l.match(/pts_time:([\d.]+)/) || [])[1]).filter(Boolean).map(Number); }
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-press-")), tone = toneWav(path.join(dir, "tone.wav")), port = await freePort(), out = path.join(dir, "o.flv");
  const hook = path.join(dir, "hook.json"), say = o => fs.writeFileSync(hook, JSON.stringify({ weak: false, ...o })); say({});
  const sink = rtmpSink(port, out);
  const app = await startApp({ env: { TRMWO_AQ_TEST_FILE: hook }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  try {
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    await app.D(() => { const s = document.getElementById("micSel"); if (!s) return; const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await wait(1500);
    await app.D(port => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true);
      set("#streamEnc", "software"); }, port);   // the stream re-encoded at a fixed 30 a second, as on most PCs (with a graphics card too)
    const t0 = Date.now(); await app.D(() => window.TRMWO_DEBUG.goLive());
    let liveOk = false; for (let i = 0; i < 30 && !liveOk; i++) { await wait(1000); liveOk = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live", liveOk);
    await wait(6000); const slowFrom = (Date.now() - t0) / 1000;
    say({ encSpeed: 0.6 });                                   // the encoder falls behind
    await wait(16000); const slowTo = (Date.now() - t0) / 1000;
    const st = await app.D(() => (document.getElementById("streamStats") || {}).textContent || "");
    R.ok("the status says fewer pictures a second, and why", /Pictures: \d+ a second for now, so the sound stays clean/.test(st), st.split("\n").slice(-3).join(" / "));
    R.ok("the helper explains: the computer is falling behind", /The computer is falling behind with the stream \(the encoder is at 0\.60× real time/.test(app.log()));
    say({ encSpeed: 1 });                                     // it recovers
    let back = false; for (let i = 0; i < 70 && !back; i++) { await wait(1000); back = /The computer has caught up: back to \d+ pictures a second/.test(app.log()); }
    R.ok("full rate comes back by itself once the computer has caught up", back);
    await wait(9000);   // a few seconds at the full rate to measure
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(6000);
    for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(1000);
    // what the platform received
    const vt = videoTimes(out), rate = (a, b) => { const n = vt.filter(t => t >= a && t < b).length; return n / (b - a); };
    const normal = rate(2, Math.max(3, slowFrom - 1)), slowed = rate(slowFrom + 9, slowTo), end = vt.length ? vt[vt.length - 1] : 0, after = rate(end - 6, end - 1);
    R.note(`distinct pictures a second received: before ${normal.toFixed(1)}, while slow ${slowed.toFixed(1)}, at the end ${after.toFixed(1)}`);
    R.ok("fewer pictures a second were sent while the computer was behind", slowed < normal * 0.85, `${slowed.toFixed(1)} against ${normal.toFixed(1)}`);
    R.ok("…and the full rate afterwards", after > normal * 0.9, `${after.toFixed(1)} against ${normal.toFixed(1)}`);
    const x = pcm(out), sr = 48000; let gaps = 0; const at = [];
    for (let i = 3 * sr; i + 480 <= x.length - 2 * sr; i += 480) { let s = 0; for (let k = 0; k < 480; k++) s += x[i + k] * x[i + k]; if (Math.sqrt(s / 480) < 0.00316) { gaps++; if (at.length < 6) at.push((i / sr).toFixed(2)); } }
    R.ok("no gap in the sound, before, during or after", gaps === 0, gaps + " silent 10 ms pieces at " + at.join(", ") + " s");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { sink.stop(); await app.close(); if (process.env.TRMWO_KEEP) R.note("kept: " + dir); else try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
