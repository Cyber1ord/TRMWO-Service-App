// The internet line to a platform is full for a moment: RS draws fewer pictures a second until it has caught up, so the sound stays on time.
// (23 December 2026: the first half minute of a stream was heavier than the line, about 8 seconds piled up for YouTube, and the sound waited in the same queue.)
// The helper is told that so many seconds are waiting (test hook). Checked on what the platform receives: 20 of 30 pictures, then 15 when that doesn't help,
// all 30 again afterwards, and no gap in the sound. One big picture (a single reading) changes nothing, and a second platform on air is never slowed.
exports.minutes = 4;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
function pcm(file) { const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], { maxBuffer: 512e6 }); const b = r.stdout; return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4)); }
function newPictures(file) { const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "info", "-i", file, "-an", "-vf", "mpdecimate=hi=64*2:lo=64:frac=0.05,showinfo", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 256e6 });
  return (r.stderr || "").split("\n").map(l => (l.match(/pts_time:([\d.]+)/) || [])[1]).filter(Boolean).map(Number); }
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-brake-")), tone = toneWav(path.join(dir, "tone.wav")), port = await freePort(), port2 = await freePort(), out = path.join(dir, "o.flv"), out2 = path.join(dir, "o2.flv");
  const hook = path.join(dir, "hook.json"), say = o => fs.writeFileSync(hook, JSON.stringify({ weak: false, mbps: 50, ...o })); say({ lineWait: 0 });
  const sink = rtmpSink(port, out); let sink2 = null;
  const app = await startApp({ env: { TRMWO_AQ_TEST_FILE: hook }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  const stats = () => app.D(() => (document.getElementById("streamStats") || {}).textContent || ""), fullLines = () => (app.log().match(/the internet line is full/g) || []).length;
  try {
    await app.D(async () => {
      const c = document.createElement("canvas"); c.width = 640; c.height = 360; const g = c.getContext("2d"); let n = 0;
      setInterval(() => { n++; g.fillStyle = "#123a5a"; g.fillRect(0, 0, 640, 360); g.fillStyle = "#ffd34d"; g.fillRect((n * 23) % 560, 60, 80, 120); g.fillStyle = "#fff"; g.font = "700 90px sans-serif"; g.fillText(String(n), 60, 320); }, 1000 / 30);
      const st = c.captureStream(30), v = document.createElement("video"); v.muted = true; v.srcObject = st; await v.play(); const i = window.TRMWO_DEBUG.addInput({ type: "camera", name: "Cam", el: v, stream: st }); window.TRMWO_DEBUG.cutTo(i.id); });
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    await app.D(() => { const s = document.getElementById("micSel"); if (!s) return; const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await wait(1500);
    const set = o => app.D(o => { for (const [id, v] of Object.entries(o)) { const e = document.querySelector(id); if (!e) continue; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); } }, o);
    await set({ "#dFbOn": false, "#dCuOn": false, "#dYtUrl": "rtmp://127.0.0.1:" + port + "/live", "#dYtKey": "k", "#dYtQ": "", "#dYtHold": true, "#dYtOn": true });
    const t0 = Date.now(), at = () => (Date.now() - t0) / 1000; await app.D(() => window.TRMWO_DEBUG.goLive());
    let liveOk = false; for (let i = 0; i < 30 && !liveOk; i++) { await wait(1000); liveOk = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live", liveOk); await wait(6000);
    say({ lineWait: 1 }); await wait(1100); say({ lineWait: 0 }); await wait(4000);
    const single = fullLines(); R.note("lines after one short reading: " + single);
    const normalTo = at();
    const until = async (f, s) => { for (let i = 0; i < s * 4; i++) { if (await f()) return true; await wait(250); } return false; };
    say({ lineWait: 1.5 });   // the line is full, and stays full
    const first = await until(async () => /Pictures: 20 a second for now, so the sound stays on time \(the internet line to YouTube is full/.test(await stats()), 8), firstAt = at();
    R.ok("more than half a second waiting: 20 pictures a second, and the reason is shown", first, (await stats()).split("\n").slice(-3).join(" / "));
    const second = await until(async () => /Pictures: 15 a second/.test(await stats()), 8); R.ok("…it doesn't help enough: 15 a second", second);
    say({ lineWait: 1.0 }); await wait(2600); say({ lineWait: 0.55 }); const at15 = at(); await wait(7000); const to15 = at();   // it helps now: the step is kept
    R.ok("…it helps: the step is kept", /Pictures: 15 a second/.test(await stats()), (await stats()).split("\n").slice(-3).join(" / "));
    R.ok("Autopilot carries on (the computer isn't short of power)", await app.D(() => window.TRMWO_streamPress() === false));
    say({ lineWait: 0 }); const back = await until(() => /YouTube: caught up after \d+ s, back to 30 pictures a second/.test(app.log()), 25);
    R.ok("the full rate comes back by itself", back && !/Pictures: \d/.test(await stats())); const backAt = at(); await wait(7000); const alone = at();
    // a second platform: the first one's full line must not slow it
    sink2 = rtmpSink(port2, out2); const before = fullLines();
    await set({ "#dCuUrl": "rtmp://127.0.0.1:" + port2 + "/live", "#dCuKey": "k" }); await app.D(() => document.querySelector('[data-sdbtn="cu"]').click());
    const two = await until(() => (app.log().match(/^.*Starting (?!YouTube)[^\n]*rtmp:\/\/127/gm) || []).length > 0, 12); await wait(5000);
    say({ lineWait: 2.5 }); await wait(7000);
    R.ok("with a second platform on air nothing is slowed", two && fullLines() === before && !/Pictures: \d/.test(await stats()), `second platform started: ${two}, "line is full" ${before} → ${fullLines()}`);
    say({ lineWait: 0 }); await wait(1500); const stopAt = at();
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(6000);
    for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(1000);
    const vt = newPictures(out), end = vt.length ? vt[vt.length - 1] : 0, shift = Math.max(0, stopAt - end), rate = (a, b) => vt.filter(t => t >= a - shift && t < b - shift).length / (b - a);
    const n0 = rate(normalTo - 5, normalTo - .5), n15 = rate(at15 + 1.5, to15 - .5), n1 = rate(backAt + 1.5, alone - .5);
    R.note(`new pictures a second received: before ${n0.toFixed(1)}, at "15" ${n15.toFixed(1)}, afterwards ${n1.toFixed(1)}`);
    R.ok("one short reading changes nothing", single === 0, single + " times");
    R.ok("the platform really gets about 15", n15 > 12.5 && n15 < 17.5, n15.toFixed(1)); R.ok("…and the full rate of this computer before and after", n0 > 20 && n1 > n0 * 0.85 && n1 > n15 * 1.35, `${n0.toFixed(1)} and ${n1.toFixed(1)}`);
    const x = pcm(out), sr = 48000; let gaps = 0; const where = [];
    for (let i = 3 * sr; i + 480 <= x.length - 2 * sr; i += 480) { let q = 0; for (let k = 0; k < 480; k++) q += x[i + k] * x[i + k]; if (Math.sqrt(q / 480) < 0.00316) { gaps++; if (where.length < 6) where.push((i / sr).toFixed(2)); } }
    R.ok("no gap in the sound, before, during or after", gaps === 0, gaps + " silent 10 ms pieces at " + where.join(", ") + " s");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { sink.stop(); if (sink2) sink2.stop(); await app.close(); if (process.env.TRMWO_KEEP) R.note("kept: " + dir); else try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
