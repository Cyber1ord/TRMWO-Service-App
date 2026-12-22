// The native engine (rs-engine) with the app: the engine takes the cameras (here test patterns standing in for two cameras) and the
// mixer's sound (a 600 Hz test input), the page shows the engine's pictures in their tiles, cuts go to the engine, overlays drawn by the
// page are put on by the engine, a page-only source (a "phone") still works, and going live sends what the engine makes. Checked on
// what the platform receives. Needs the engine built (native/engine; RS_ENGINE points to it).
exports.minutes = 5;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const BIN = process.env.RS_ENGINE || ["/home/claude/build-engine/rs-engine", path.join(__dirname, "../../native/engine/build/rs-engine")].find(p => fs.existsSync(p));
function pcm(file, from, secs) { const r = spawnSync("ffmpeg", ["-v", "error", "-ss", String(from), "-t", String(secs), "-i", file, "-vn", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], { maxBuffer: 512e6 }); const b = r.stdout || Buffer.alloc(0); return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4)); }
const freq = x => { let z = 0; for (let i = 1; i < x.length; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) z++; return z / 2 / (x.length / 48000); };
function gaps(x) { let g = 0; gaps.at = []; for (let i = 0; i + 480 <= x.length; i += 480) { let s = 0; for (let k = 0; k < 480; k++) s += x[i + k] * x[i + k]; if (Math.sqrt(s / 480) < 0.003) { g++; gaps.at.push((2 + i / 48000).toFixed(2)); } } return g; }
// one picture of the stream at time t, as 64x36 RGB
function frameAt(file, t) { const r = spawnSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", file, "-frames:v", "1", "-vf", "scale=64:36", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e6 }); return r.stdout || Buffer.alloc(0); }
const mean = (b, y0, y1) => { let s = [0, 0, 0], n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < 64; x++) { for (let c = 0; c < 3; c++) s[c] += b[(y * 64 + x) * 3 + c]; n++; } return s.map(v => v / n); };
const spread = (b, y0, y1) => { const v = []; for (let y = y0; y < y1; y++) for (let x = 0; x < 64; x++) v.push(b[(y * 64 + x) * 3 + 1]); const m = v.reduce((a, c) => a + c, 0) / v.length; return Math.sqrt(v.reduce((a, c) => a + (c - m) ** 2, 0) / v.length); };
function probe(file) { const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height", "-of", "json", file]); try { return JSON.parse(String(r.stdout)).streams || []; } catch { return []; } }

exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, freePort, fakeCameras }) => {
  if (!BIN) { R.note("skipped: the native engine is not built here (native/engine; RS_ENGINE points to it)"); return; }
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-eng-"));
  const app = await startApp({ init: () => { try { localStorage.setItem("smx:engOff1473", "true"); localStorage.setItem("smx:engineOn", "true"); } catch {} }, env: { RS_ENGINE: BIN, TRMWO_TEST_MIXER: "1" }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions: ["microphone", "camera"] });
  try {
    await app.D(() => { localStorage.setItem("smx:markPre", "10"); });   // Mark: 10 s before the click (quicker to test than 30)
    await app.D(() => localStorage.setItem("smx:camGuard", "false"));   // the test's Pulpit is one flat colour, which the camera guard rightly calls "no signal"
    const ids = await fakeCameras(app, [["Wide", 30], ["Pulpit", 210], ["Phone", 120]]);
    await app.D(() => window.TRMWO_DEBUG.engine._testMap({
      Wide: { kind: "lavfi", url: "testsrc2=size=1280x720:rate=30" },
      Pulpit: { kind: "lavfi", url: "color=c=0x1840d0:size=1280x720:rate=30" } }));
    await app.D(() => { const s = document.getElementById("streamMixer"), dev = "lavfi:sine=frequency=600:sample_rate=48000";
      if (![...s.options].some(o => o.value === dev)) { const o = document.createElement("option"); o.value = dev; o.textContent = dev; s.appendChild(o); } s.value = dev; });
    await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Wide);
    // the engine starts by itself (switched on above; it is off unless chosen): wait for it
    let st = null; for (let i = 0; i < 40; i++) { await wait(500); st = await app.D(() => window.TRMWO_DEBUG.engine.state()); if (st.ready && st.map.filter(m => m.native && !m.pending).length >= 2) break; }
    R.ok("the engine starts from the app", !!(st && st.ready), st && st.status);
    R.ok("it takes the two cameras; the phone stays with the page", st.map.filter(m => m.native).length === 2 && st.map.some(m => !m.native), JSON.stringify(st.map));
    await wait(2500);
    const tile = await app.D(id => { const i = window.TRMWO_DEBUG.inputs.find(x => x.id === id); return { owned: !!i.engineOwned, w: i.el.videoWidth, h: i.el.videoHeight }; }, ids.Wide);
    R.ok("the Wide tile now shows the engine's picture (480x270)", tile.owned && tile.w === 480 && tile.h === 270, JSON.stringify(tile));
    // screens: a full-size picture from the engine for a screen window (the page's own program is built from the small 480x270 tile pictures)
    await app.D(() => { localStorage.setItem("smx:engScreens", "true"); });   // screens use the engine's picture only when this is switched on (off by default)
    await app.D(() => window.TRMWO_DEBUG.engine.cmd({ cmd: "screen.set", feeds: [{ id: "program", w: 1920, h: 1080, fps: 30 }] }));
    await wait(2500);
    const scr = await app.D(async () => {
      const D = window.TRMWO_DEBUG, E = D.engine, hf = c => { const x = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let y = 0; y < c.height; y += 2) for (let i = 0; i < c.width - 1; i += 2) { const p = (y * c.width + i) * 4; s += Math.abs(x[p + 1] - x[p + 5]); n++; } return s / n; };
      let c; for (let i = 0; i < 10; i++) { c = E.screenCanvas("pgm", D.pgm); await new Promise(r => setTimeout(r, 120)); }
      return { screen: hf(c), page: hf(D.pgm), same: c === E.screenCanvas("pgm", D.pgm), w: c.width, h: c.height, pw: D.pgm.width, ph: D.pgm.height, feeds: (E.state().stats && E.state().stats.screens) || [], info: E.screenInfo() }; });
    R.ok("a screen gets the engine's full-size program picture", scr.w === scr.pw && scr.h === scr.ph && scr.feeds.some(f => f.id === "program" && f.sent > 20), JSON.stringify(scr).slice(0, 260));
    R.ok("…its pictures are full size and fresh (the tile pictures are 480x270)", scr.info.some(f => f.id === "program" && f.w === scr.pw && f.age < 500), JSON.stringify(scr.info) + " detail " + scr.screen.toFixed(1) + " vs the page's " + scr.page.toFixed(1));
    R.ok("…always the same canvas (the video-stream path captures it once)", scr.same);
    await app.D(() => window.TRMWO_DEBUG.engine.cmd({ cmd: "screen.set", feeds: [] }));
    await wait(1200);
    const fb = await app.D(() => { const D = window.TRMWO_DEBUG, c = D.engine.screenCanvas("pgm", D.pgm), x = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < x.length; i += 4 * 97) s += x[i] + x[i + 1] + x[i + 2]; return s / (x.length / 4 / 97); });
    R.ok("when the engine's pictures stop, the screen falls back to the page's picture (not black)", fb > 20, fb.toFixed(0));
    await app.D(() => window.TRMWO_DEBUG.engine.cmd({ cmd: "screen.set", feeds: [] }));
    R.ok("the program on the engine is the camera on air", /"in\d+"/.test(st.scene) || /in\d+/.test((await app.D(() => window.TRMWO_DEBUG.engine.state())).scene));
    // the Pulpit camera gets a look in the app: black and white (saturation -100) and zoom 150 — the engine must do the same
    await app.D(id => { const D = window.TRMWO_DEBUG, i = D.inputs.find(x => x.id === id); D.gradeSet(i, { on: true, sat: -100 }); D.frameSet(i, { zoom: 150 }); }, ids.Pulpit);
    // the mixer channel: a low cut at 1 kHz on the 600 Hz test tone (so its level drops on the stream)
    await app.D(() => { const s = window.TRMWO_DEBUG; if (s.fxSet) s.fxSet("mic", { hp: 1000 }); });
    await wait(1500);
    const lk = await app.D(() => window.TRMWO_DEBUG.engine.state().map.filter(m => m.native).map(m => m.look || ""));
    R.ok("the looks are sent to the engine (Pulpit: black and white, zoom 150)", lk.some(l => /"sat":-100/.test(l) && /"zoom":150/.test(l)), lk.join(" | ").slice(0, 300));
    // go live to a pretend platform
    const port = await freePort(), out = path.join(dir, "live.flv"), sink = rtmpSink(port, out);
    await app.D(port => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true); }, port);
    await app.D(() => window.TRMWO_DEBUG.goLive());
    let live = false; for (let i = 0; i < 30 && !live; i++) { await wait(500); live = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live through the engine", live);
    const t0 = Date.now(); const at = () => (Date.now() - t0) / 1000;
    await wait(5000);
    const tCut = at(); await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Pulpit);
    await wait(3000);
    const tVerse = at(); const shown = await app.D(() => window.TRMWO_DEBUG.showRef({ bi: 42, c: 3, vs: 16, ve: 16 }, { direct: true }));   // John 3:16
    R.ok("a verse is put on air in the app", !!shown);
    await wait(4000);
    const tPhone = at(); await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Phone);
    await wait(4000);
    const stats = await app.D(() => (document.getElementById("streamStats") || {}).textContent || "");
    R.note("status: " + stats.replace(/\n/g, " / ").slice(0, 220));
    R.ok("the status says the stream goes out through the native engine", /native engine/i.test(stats));
    R.ok("the status shows the engine's sound lock", /Sound: in the native engine · lock (holding|correcting)/.test(stats), (stats.match(/Sound: [^\n]*/) || [""])[0]);
    // the stream's light on the Status board and in the System monitor
    { const dl = await app.D(() => { const D = window.TRMWO_DEBUG, g = D.statGather(); return { list: D.destList(), g: g.dests, kbps: g.kbps }; });
      R.ok("the stream has a green light on the Status board", dl.g.length === 1 && dl.g[0].light === "good", JSON.stringify(dl.g));
      R.ok("the Status board shows the stream's real rate (not 0 kbps)", dl.kbps > 0, String(dl.kbps)); }
    // a recording through the engine (what Record does when the engine is on)
    const rec = await app.D(async dir => {
      const ws = new WebSocket(location.origin.replace(/^http/, "ws")); const msgs = [];
      await new Promise(r => ws.onopen = r);
      ws.onmessage = e => { try { msgs.push(JSON.parse(e.data)); } catch {} };
      ws.send(JSON.stringify({ type: "rec-start", preset: "mkv-h264", folder: dir, name: "engine test", fromStream: true }));
      for (let i = 0; i < 40 && !msgs.some(m => m.type === "rec-ready" || m.type === "rec-error"); i++) await new Promise(r => setTimeout(r, 250));
      await new Promise(r => setTimeout(r, 4000));
      ws.send(JSON.stringify({ type: "rec-stop" }));
      for (let i = 0; i < 40 && !msgs.some(m => m.type === "rec-ended"); i++) await new Promise(r => setTimeout(r, 250));
      ws.close(); return msgs.filter(m => m.type !== "rec-stats");
    }, dir);
    const ended = rec.find(m => m.type === "rec-ended");
    R.ok("Record saves through the engine (MKV)", ended && ended.ok && /\.mkv$/.test(ended.path), JSON.stringify(rec).slice(0, 300));
    if (ended && ended.path) { const rs = probe(ended.path); R.ok("…with picture and sound", rs.some(x => x.codec_type === "video") && rs.some(x => x.codec_type === "audio"), JSON.stringify(rs)); }
    // Mark and the stream share one encoder while live (the default keeps the seconds only while live)
    { const m = await app.D(() => ({ pre: window.TRMWO_DEBUG.engine.preroll(), enc: ((window.TRMWO_DEBUG.engine.state().stats || {}).encoders || []).length }));
      R.ok("live: the last 10 s are kept for Mark", m.pre === 10, JSON.stringify(m));
      R.ok("live with Mark on: the stream and Mark share one encoder", m.enc === 1, JSON.stringify(m)); }
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(4000);
    for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(800);
    const s = probe(out), v = s.find(x => x.codec_type === "video"), a = s.find(x => x.codec_type === "audio");
    R.ok("the platform got H.264 + AAC", v && v.codec_name === "h264" && a && a.codec_name === "aac", JSON.stringify(s));
    const pg = await app.D(() => [window.TRMWO_DEBUG.pgm.width, window.TRMWO_DEBUG.pgm.height]);
    R.ok("at the program size", v && v.width === pg[0] && v.height === pg[1], v ? v.width + "x" + v.height : "");
    const x = pcm(out, 2, Math.max(4, (+(String(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).stdout).trim()) || 16) - 4.5)), f = freq(x), g = gaps(x);   // the last seconds (ending) left out
    R.ok("the sound is the mixer's 600 Hz, from the engine", Math.abs(f - 600) < 15, f.toFixed(1) + " Hz");
    { let q = 0; for (const v of x) q += v * v; const db = 10 * Math.log10(q / x.length + 1e-12) + 3;   // a 0 dBFS-ish sine reads about -3 dB RMS
      R.ok("the mixer channel's low cut (from the app's mixer) is applied by the engine: the 600 Hz tone is much quieter", db < -12, db.toFixed(1) + " dB"); }
    R.ok("no gaps in the sound", g === 0, g + " silent 10 ms pieces at " + gaps.at.join(","));
    // pictures: what the platform shows every half second: Wide (colourful test pattern), Pulpit (flat blue), Pulpit with the verse on
    // top, then the phone (green). They must come in that order.
    const dur = +(String(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).stdout).trim()) || 0;
    const seq = [];
    for (let t = 0.5; t < dur - 0.3; t += 0.5) {
      const f = frameAt(out, t); if (f.length < 64 * 36 * 3) continue;
      const m = mean(f, 0, 36), sp = spread(f, 0, 36);
      const grey = Math.abs(m[0] - m[2]) < 12 && Math.abs(m[1] - m[2]) < 12 && m[1] > 40;
      const k = sp > 60 ? "wide" : grey ? (sp > 8 ? "pulpit+verse" : "pulpit") : m[1] > m[2] && m[1] > m[0] + 30 ? "phone" : "?";
      if (!seq.length || seq[seq.length - 1].k !== k) seq.push({ k, t, m: m.map(v => v.toFixed(0)).join(","), sp: sp.toFixed(0) });
    }
    R.note("the platform showed: " + seq.map(x => x.k + "@" + x.t.toFixed(1) + "(" + x.m + " ~" + x.sp + ")").join(" → "));
    const order = seq.map(x => x.k).filter(k => k !== "?"), idx = k => order.indexOf(k);
    R.ok("first the Wide camera (colourful test pattern)", idx("wide") === 0);
    R.ok("after the cut the Pulpit camera, in black and white as its look says (the engine did the colour)", idx("pulpit") > idx("wide"));
    R.ok("then the verse overlay drawn by the page, on the engine's program", idx("pulpit+verse") > idx("pulpit"));
    R.ok("then the phone (a page-only source), through the page", idx("phone") > idx("pulpit+verse"));
    // Mark, when nothing is recording: the recording starts 10 s before the click
    const eng = await app.D(() => window.TRMWO_DEBUG.engine.state());
    R.ok("the engine is still on and ready", eng.on && eng.ready);
    await wait(2500);
    { const m = await app.D(() => ({ pre: window.TRMWO_DEBUG.engine.preroll(), enc: ((window.TRMWO_DEBUG.engine.state().stats || {}).encoders || []).length }));
      R.ok("off air, with the default setting, nothing is kept and no encoder runs", m.pre === 0 && m.enc === 0, JSON.stringify(m)); }
    await app.D(() => { localStorage.setItem("smx:markWhen", '"always"'); const m = document.getElementById("engMark"); m.value = "10"; m.dispatchEvent(new Event("change")); });
    let pre = 0; for (let i = 0; i < 40 && pre !== 10; i++) { await wait(500); pre = await app.D(() => window.TRMWO_DEBUG.engine.preroll()); }
    await wait(12000);   // the 10 s fill up
    R.ok("set to Always, it keeps the last 10 s ready for Mark", pre === 10, String(pre));
    await app.D(() => window.TRMWO_DEBUG.secToggle());
    let recOn = false; for (let i = 0; i < 40 && !recOn; i++) { await wait(250); recOn = await app.D(() => !!(window.TRMWO_DEBUG.rec.mr && window.TRMWO_DEBUG.rec.hpath)); }
    R.ok("Mark starts the recording", recOn);
    const t0m = await app.D(() => (performance.now() - window.TRMWO_DEBUG.rec.start) / 1000);
    R.ok("…counting from 10 s before the click", t0m >= 8 && t0m <= 13, t0m.toFixed(1) + " s in at once");
    await wait(3000);
    await app.D(() => { window.TRMWO_DEBUG.secToggle(); const d = document.getElementById("dlgSec"); if (d && d.open) d.close(); });
    const recPath = await app.D(() => window.TRMWO_DEBUG.rec.hpath);
    await app.D(() => document.getElementById("btnRec").click());
    for (let i = 0; i < 40; i++) { await wait(250); if (!(await app.D(() => !!window.TRMWO_DEBUG.rec.mr))) break; }
    await wait(1000);
    const md = +(String(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", recPath]).stdout).trim()) || 0;
    R.ok("the Mark recording has about 10 s from before the click + about 3.5 s after", md >= 11.5 && md <= 16, md.toFixed(1) + " s · " + recPath);
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { try { await app.D(() => window.TRMWO_DEBUG.engine.stop()); } catch {} await app.close(); }
};
