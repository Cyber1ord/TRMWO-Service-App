// Autopilot knows who is speaking: two people are taught from recordings (a pastor and a worship leader, each with their own camera);
// then, while Autopilot watches, the pastor talks, then the worship leader. It names each one, and writes down what it would do for each
// role (pastor: their camera, "Now ministering", listening; worship leader: their camera, the lyrics). Only a small voice print is kept.
// (The voices here are made up: different pitch and vowel colour, as two real voices differ.)
exports.minutes = 4;
const fs = require("fs"), path = require("path"), os = require("os");
const P = { ade: { f0: [92, 112], f1: [330, 560], f2: [880, 1250], tilt: 1.25 }, joy: { f0: [185, 225], f1: [620, 900], f2: [1750, 2350], tilt: .7 } };
function talk(x, o, n, p, rnd, amp = .12) {
  let i = 0; while (i < n) { const end = Math.min(n, i + (2 + rnd() * 1.5) * 48000);
    while (i < end) { const syl = Math.round((.12 + rnd() * .1) * 48000), f0 = p.f0[0] + rnd() * (p.f0[1] - p.f0[0]), f1 = p.f1[0] + rnd() * (p.f1[1] - p.f1[0]), f2 = p.f2[0] + rnd() * (p.f2[1] - p.f2[0]);
      for (let k = 0; k < syl && i + k < n; k++) { const t = k / 48000, env = Math.sin(Math.PI * k / syl); let s = 0;
        for (let h = 1; h * f0 < 4000; h++) { const f = f0 * h, w = (Math.exp(-Math.pow((f - f1) / 170, 2)) + .6 * Math.exp(-Math.pow((f - f2) / 240, 2)) + .04) / Math.pow(h, p.tilt * .5); s += Math.sin(2 * Math.PI * f * t) * w; }
        x[o + i + k] = s * env * amp; }
      i += syl + Math.round((.04 + rnd() * .09) * 48000); }
    i += Math.round((.45 + rnd() * .45) * 48000); }
}
function wav(file, segs, seed0) {
  const sr = 48000, N = segs.reduce((a, s) => a + s[1], 0) * sr, x = new Float32Array(N); let seed = seed0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let o = 0; for (const [who, secs] of segs) { if (who !== "quiet") talk(x, o, secs * sr, P[who], rnd); o += secs * sr; }
  const b = Buffer.alloc(44 + N * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + N * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b); return file;
}
exports.run = async (R, { startApp, wait, fakeCameras }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-vox-"));
  const service = wav(path.join(dir, "service.wav"), [["ade", 32], ["joy", 32], ["quiet", 22]], 99);
  const ade = wav(path.join(dir, "ade.wav"), [["ade", 30]], 5), joy = wav(path.join(dir, "joy.wav"), [["joy", 30]], 11);   // taught from other recordings
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + service], permissions: ["microphone", "camera"] });
  try {
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    const ids = await fakeCameras(app, [["Wide", 30], ["Pulpit", 210], ["Choir", 120]]);
    await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Choir);
    await app.D(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); document.getElementById("btnAp").click(); document.getElementById("apVox").open = true; });
    const teach = async (name, role, cam, file) => {
      await app.D(([n, r, c]) => { document.getElementById("apVName").value = n; document.getElementById("apVRole").value = r; const s = document.getElementById("apVCam"); s.value = c; }, [name, role, String(cam)]);
      await app.page.setInputFiles("#apVFileIn", file);
      for (let i = 0; i < 40; i++) { await wait(500); const m = await app.D(() => document.getElementById("apVMsg").textContent); if (/Learned|couldn't|Not enough/.test(m)) return m; }
      return "timed out";
    };
    const m1 = await teach("Pastor Ade", "pastor", ids.Pulpit, ade), m2 = await teach("Sister Joy", "worship", ids.Wide, joy);
    R.ok("two voices are taught from recordings", /Learned the voice of Pastor Ade/.test(m1) && /Learned the voice of Sister Joy/.test(m2), m1 + " / " + m2);
    const kept = await app.D(() => localStorage.getItem("smx:apVoices") || "");
    R.ok("only a small voice print is kept (no recording)", kept.length > 0 && kept.length < 20000, Math.round(kept.length / 1024) + " KB");
    await app.D(() => document.getElementById("apVoxList").children.length === 2);
    // now watch: mic in, Watch on
    await app.D(() => { const s = document.getElementById("micSel"); const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await app.D(() => window.TRMWO_DEBUG.autopilot.setMode("watch"));
    const seen = [];
    for (let s = 0; s < 80; s++) { await wait(1000); const st = await app.D(() => window.TRMWO_DEBUG.autopilot.state()); const k = st.speaker || "-"; if (!seen.length || seen[seen.length - 1].k !== k) seen.push({ k, at: s }); }
    const seq = seen.map(x => x.k + "@" + x.at).join(" → "); R.note("speakers: " + seq);
    const names = seen.map(x => x.k).filter(k => k !== "-" && k !== "unknown");
    R.ok("it names the pastor, then the worship leader", names.join(",").replace(/(Pastor Ade,)+/g, "Pastor Ade,").startsWith("Pastor Ade") && names.includes("Sister Joy") && names.indexOf("Sister Joy") > names.indexOf("Pastor Ade"), names.join(","));
    R.ok("it never takes one for the other", !names.slice(names.indexOf("Sister Joy")).includes("Pastor Ade"), names.join(","));
    const log = await app.D(() => window.TRMWO_DEBUG.autopilot.log()), has = re => log.some(l => re.test(l.what));
    R.note("it would: " + log.map(l => l.what).reverse().join(" | "));
    R.ok("pastor: their camera, Now ministering and listening", has(/Pastor Ade is speaking/) && has(/Switch to Pulpit/) && has(/Now ministering: Pastor Ade/) && has(/Start listening/));
    R.ok("worship leader: their camera and the lyrics", has(/Sister Joy is speaking/) && has(/Switch to Wide/) && has(/Show the lyrics/));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
