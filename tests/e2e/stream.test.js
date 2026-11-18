// Streaming and recording, end to end: the app goes live to a pretend YouTube (an RTMP server on this computer) with a 1 kHz tone as
// the microphone, records "From the stream" for a while, and ends. Then the received stream is checked: AAC 48 kHz stereo, no gaps
// in the sound, a clean tone, picture and sound ending together; and the recording: H.264 + AAC, the right length.
exports.minutes = 5;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
function probe(file) { const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,profile,sample_rate,channels:format=duration", "-of", "json", file], { encoding: "utf8" }); try { return JSON.parse(r.stdout); } catch { return null; } }
function lastPts(file, sel) { const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", sel, "-show_entries", "packet=pts_time", "-of", "csv=p=0", file], { encoding: "utf8", maxBuffer: 64e6 }); const l = r.stdout.trim().split("\n").filter(Boolean); return +l[l.length - 1] || 0; }
function pcm(file) { const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], { maxBuffer: 512e6 }); const b = r.stdout; return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4)); }
/* how clean one second of a ~1 kHz tone is: the best-fitting sine against what is left over, in dB. The frequency is found finely
   (a coarse search, then narrowing down to a thousandth of a hertz): the sound lock keeps clocks matched by a fraction of a hertz,
   and a sine off by even 0.05 Hz drifts out of step over a second */
function thdn(x) { const n = x.length, sr = 48000; let sig = 0; for (let i = 0; i < n; i++) sig += x[i] * x[i];
  const res = f => { let ss = 0, sc = 0, cc = 0, xs = 0, xc = 0; const w = 2 * Math.PI * f / sr;
    for (let i = 0; i < n; i++) { const s = Math.sin(w * i), c = Math.cos(w * i); ss += s * s; cc += c * c; sc += s * c; xs += x[i] * s; xc += x[i] * c; }
    const det = ss * cc - sc * sc, a = (xs * cc - xc * sc) / det, b = (xc * ss - xs * sc) / det; let r = 0;
    for (let i = 0; i < n; i++) { const e = x[i] - a * Math.sin(w * i) - b * Math.cos(w * i); r += e * e; } return r; };
  let bf = 1000, br = Infinity; for (let f = 990; f <= 1010; f += 0.5) { const r = res(f); if (r < br) { br = r; bf = f; } }
  let lo = bf - 0.5, hi = bf + 0.5; const g = (Math.sqrt(5) - 1) / 2;
  for (let k = 0; k < 24; k++) { const m1 = hi - g * (hi - lo), m2 = lo + g * (hi - lo); if (res(m1) < res(m2)) hi = m2; else lo = m1; }
  return 10 * Math.log10(Math.max(res((lo + hi) / 2), 1e-12) / Math.max(sig, 1e-12)); }
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false, "install ffmpeg and run again"); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-stream-")), tone = toneWav(path.join(dir, "tone.wav")), port = await freePort(), out = path.join(dir, "yt.flv");
  const sink = rtmpSink(port, out);
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  const p = app.page;
  try {
    // the tone as the microphone
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = p.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await p.locator("#micSel").count()) break; }
    const mic = await app.D(async () => { const s = document.getElementById("micSel"); if (!s) return ""; const v = [...s.options].find(o => o.value && o.value !== "__ask") || [...s.options].find(o => o.value); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } return v ? v.textContent : ""; });
    R.ok("a microphone is chosen", !!mic, mic);
    await wait(2000);
    await app.D(port => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true); }, port);
    await app.D(() => window.TRMWO_DEBUG.goLive());
    let liveOk = false; for (let i = 0; i < 30 && !liveOk; i++) { await wait(1000); liveOk = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live", liveOk, await app.D(() => (document.querySelector("#livePill") || {}).textContent));
    if (!liveOk) { R.note("toasts: " + await app.D(() => [...document.querySelectorAll(".toast,#toasts > *")].map(e => e.textContent).slice(-4).join(" | "))); R.note("helper: " + app.log().split("\n").slice(-12).join(" / ")); }
    // record from the stream for about 15 s
    await wait(5000);
    await app.D(d => { const e = document.getElementById("rcEng"); e.value = "stream"; e.dispatchEvent(new Event("change", { bubbles: true })); const x = document.getElementById("rcHDir"); if (x) { x.value = d; x.dispatchEvent(new Event("change", { bubbles: true })); } }, dir);
    await app.D(() => document.getElementById("btnRec").click()); await wait(15000); await app.D(() => document.getElementById("btnRec").click());
    await wait(12000);
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(8000);
    for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(1000);
    // ---- what arrived ----
    const info = probe(out), st = info && info.streams || [], a = st.find(s => s.codec_type === "audio"), v = st.find(s => s.codec_type === "video");
    R.ok("the stream arrived with picture and sound", !!(a && v), JSON.stringify(st));
    if (a && v) {
      R.ok("sound is AAC, 48 kHz, stereo", a.codec_name === "aac" && +a.sample_rate === 48000 && +a.channels === 2, `${a.codec_name} ${a.sample_rate} Hz ${a.channels} ch`);
      R.ok("picture is H.264", v.codec_name === "h264", v.codec_name);
      const dur = +(info.format && info.format.duration) || 0; R.ok(`about 30 s of stream arrived (${dur.toFixed(0)} s)`, dur >= 25);
      const x = pcm(out), sr = 48000, from = 5 * sr, to = x.length - 2 * sr; let gaps = 0; const at = [];
      for (let i = from; i + 480 <= to; i += 480) { let s = 0; for (let k = 0; k < 480; k++) s += x[i + k] * x[i + k]; if (Math.sqrt(s / 480) < 0.00316) { gaps++; if (at.length < 8) at.push((i / sr).toFixed(2)); } }
      // where the gaps are (seconds into the stream): recording starts about 10 s in and stops about 25 s in
      R.ok("no gaps in the sound", gaps === 0, gaps + " silent 10 ms pieces, at " + at.join(", ") + " s");
      const secs = []; for (let i = from; i + sr <= to; i += sr) secs.push(thdn(x.subarray(i, i + sr))); secs.sort((p, q) => p - q);
      const med = secs[Math.floor(secs.length / 2)], blips = secs.filter(d => d > -30).length;
      R.note(`tone cleanness: middle ${med.toFixed(1)} dB, ${blips} of ${secs.length} seconds with a blip`);
      R.ok("the tone comes through clean (middle better than -45 dB)", med < -45, med.toFixed(1) + " dB");
      R.ok("blips in at most 3 seconds in 10 (a busy test computer causes a few)", blips <= Math.ceil(secs.length * .3), blips + " seconds");
      const ea = lastPts(out, "a:0"), ev = lastPts(out, "v:0"); R.ok("picture and sound end together (within 0.5 s)", Math.abs(ea - ev) < 0.5, `sound ${ea.toFixed(2)} s, picture ${ev.toFixed(2)} s`);
    }
    // ---- the recording made from the stream ----
    const rec = (function find(d) { let r = []; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const fp = path.join(d, f.name); if (f.isDirectory()) r = r.concat(find(fp)); else if (/\.mkv$/i.test(f.name)) r.push(fp); } return r; })(dir).concat((function find(d) { let r = []; try { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const fp = path.join(d, f.name); if (f.isDirectory()) r = r.concat(find(fp)); else if (/\.mkv$/i.test(f.name)) r.push(fp); } } catch {} return r; })(app.home));
    R.ok("a recording was saved (From the stream)", rec.length >= 1, "no .mkv found");
    if (rec.length) { const ri = probe(rec[0]), rs = ri && ri.streams || [], rd = +(ri && ri.format && ri.format.duration) || 0;
      R.ok("the recording has H.264 picture and AAC sound", rs.some(s => s.codec_name === "h264") && rs.some(s => s.codec_name === "aac"), JSON.stringify(rs.map(s => s.codec_name)));
      R.ok(`the recording is about 15 s long (${rd.toFixed(1)} s)`, rd >= 11 && rd <= 22); }
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { sink.stop(); await app.close(); if (process.env.TRMWO_KEEP) R.note("kept: " + dir); else try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
