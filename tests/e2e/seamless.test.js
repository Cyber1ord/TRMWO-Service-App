// "Change quality without reconnecting": automatic quality lowers a platform (1080p -> 720p) and raises it again on the same connection.
// Checked on what the platform receives: one connection only, the picture size changing 1080 -> 720 -> 1080, time running on without
// jumps or going back, no damaged picture, and no gap in the sound.
exports.minutes = 4;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
function pcm(file) { const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], { maxBuffer: 512e6 }); const b = r.stdout; return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4)); }
const lines = (args, f) => spawnSync("ffprobe", ["-v", "quiet", ...args, "-of", "csv=p=0", f], { encoding: "utf8", maxBuffer: 64e6 }).stdout.trim().split("\n").filter(Boolean);
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-seam-")), tone = toneWav(path.join(dir, "tone.wav")), port = await freePort(), out = path.join(dir, "o.flv");
  const hook = path.join(dir, "hook.json"), say = o => fs.writeFileSync(hook, JSON.stringify({ mbps: 50, ...o })); say({ weak: false });
  const sink = rtmpSink(port, out);
  const app = await startApp({ env: { TRMWO_AQ_TEST_FILE: hook, TRMWO_AQ_FAST: "1" }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  const until = async (re, s) => { for (let i = 0; i < s * 2; i++) { const m = app.log().match(re); if (m) return m; await wait(500); } return null; };
  try {
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    await app.D(() => { const s = document.getElementById("micSel"); if (!s) return; const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await wait(1500);
    await app.D(port => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true); set("#streamAq", true); set("#streamAqSeamless", true); }, port);
    await app.D(() => window.TRMWO_DEBUG.goLive());
    let liveOk = false; for (let i = 0; i < 30 && !liveOk; i++) { await wait(1000); liveOk = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live with the option on", liveOk);
    await wait(5000);
    say({ weak: true });                                                         // the internet "slows down"
    const down = await until(/lowered to 720p/, 40), sd = down && await until(/changed to 720p at [\d.]+ Mbps without reconnecting \(([\d.]+) s to line up, held back ([\d.]+) s/, 15);
    R.ok("lowered to 720p without reconnecting", !!sd, sd ? sd[0] : (down ? "lowered, but reconnected" : "not lowered"));
    say({ weak: false });                                                        // and recovers
    const up = await until(/raised to 1080p/, 70), su = up && await until(/changed to 1080p at [\d.]+ Mbps without reconnecting \(([\d.]+) s to line up, held back ([\d.]+) s/, 15);
    R.ok("raised back to 1080p without reconnecting", !!su, su ? su[0] : (up ? "raised, but reconnected" : "not raised"));
    if (sd && su) { R.note(`going down: ${sd[1]} s to line up, held back ${sd[2]} s; going up: ${su[1]} s, held back ${su[2]} s`);
      R.ok("the platform is held back for at most 3 s at a change", +sd[2] <= 3 && +su[2] <= 3, `${sd[2]} s and ${su[2]} s`); }
    await wait(6000);
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(6000);
    for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(1000);
    const starts = app.log().split("\n").filter(l => new RegExp("Starting .*rtmp://127\\.0\\.0\\.1:" + port).test(l)).length;
    R.ok("one connection to the platform from start to end (no reconnecting)", starts === 1 && !/reconnecting at the new quality instead|dropped:/.test(app.log()), starts + " connections");
    // what the platform received
    const hs = lines(["-select_streams", "v", "-show_entries", "frame=height"], out).map(l => parseInt(l, 10)).filter(n => n > 0), seq = hs.filter((h, i) => i === 0 || h !== hs[i - 1]);
    R.ok("the picture size went 1080 -> 720 -> 1080", seq.join(",") === "1080,720,1080", seq.join(" -> "));
    const vt = lines(["-select_streams", "v", "-show_entries", "packet=dts_time"], out).map(Number); let back = 0, gap = 0;
    for (let i = 1; i < vt.length; i++) { if (vt[i] < vt[i - 1]) back++; gap = Math.max(gap, vt[i] - vt[i - 1]); }
    R.ok("time runs on: never backwards, no jump (largest step under 0.3 s)", back === 0 && gap < 0.3, `${back} steps back, largest step ${gap.toFixed(2)} s`);
    const bad = (spawnSync("ffmpeg", ["-v", "error", "-i", out, "-map", "0:v:0", "-f", "null", "-"], { encoding: "utf8" }).stderr || "").split("\n").filter(l => /error while decoding|corrupt/.test(l));
    R.ok("no damaged picture", bad.length === 0, bad.length + ": " + bad.slice(0, 2).join(" | "));
    const x = pcm(out), sr = 48000; let gaps = 0; const at = [];
    for (let i = 3 * sr; i + 480 <= x.length - 2 * sr; i += 480) { let s = 0; for (let k = 0; k < 480; k++) s += x[i + k] * x[i + k]; if (Math.sqrt(s / 480) < 0.00316) { gaps++; if (at.length < 6) at.push((i / sr).toFixed(2)); } }
    R.ok("no gap in the sound, across both changes", gaps === 0, gaps + " silent 10 ms pieces at " + at.join(", ") + " s");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { sink.stop(); await app.close(); if (process.env.TRMWO_KEEP) R.note("kept: " + dir); else try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
