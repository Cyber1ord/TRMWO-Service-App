// Autopilot with faces: a person taught by face only (here a made-up face print; a check with real photos is done by hand) is recognised
// on the program camera while someone speaks, and with the switches on Autopilot acts by itself: "Now ministering" shows their name,
// cameras switch (the speaking camera when talk starts, then the camera their face moved to), and after the operator cuts by hand it
// waits 30 s before cutting again. Faces are put in by the test (the cameras here show test patterns).
exports.minutes = 4;
const fs = require("fs"), path = require("path"), os = require("os");
// The made-up speaker makes clear pauses (0.9 to 1.2 s). With shorter ones one second of this sound was right at the edge between "speaking" and "not sure", and Autopilot, which
// wants 12 clear seconds in a row, started counting again whenever a slow build server was a few milliseconds late with a sample (26 s instead of 13).
const P = { f0: [92, 112], f1: [330, 560], f2: [880, 1250], tilt: 1.25 };
function wav(file) {
  const sr = 48000, segs = [["talk", 45], ["sing", 30], ["quiet", 15]], N = segs.reduce((a, s) => a + s[1], 0) * sr, x = new Float32Array(N); let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let o = 0;
  for (const [k, secs] of segs) { const n = secs * sr;
    if (k === "sing") for (let i = 0; i < n; i++) { const t = i / sr, bt = t % .6; let s = 0; for (const f of [220, 277.2, 329.6, 440]) s += Math.sin(2 * Math.PI * f * t) * .07; x[o + i] = s + Math.sin(2 * Math.PI * 58 * bt) * Math.exp(-bt * 22) * .45; }
    if (k === "talk") { let i = 0; while (i < n) { const end = Math.min(n, i + (1.6 + rnd() * 1) * sr);
        while (i < end) { const syl = Math.round((.12 + rnd() * .1) * sr), f0 = P.f0[0] + rnd() * 20, f1 = P.f1[0] + rnd() * 230, f2 = P.f2[0] + rnd() * 370;
          for (let q = 0; q < syl && i + q < n; q++) { const t = q / sr, env = Math.sin(Math.PI * q / syl); let s = 0; for (let h = 1; h * f0 < 4000; h++) { const f = f0 * h; s += Math.sin(2 * Math.PI * f * t) * (Math.exp(-Math.pow((f - f1) / 170, 2)) + .6 * Math.exp(-Math.pow((f - f2) / 240, 2)) + .04) / Math.pow(h, .6); } x[o + i + q] = s * env * .12; }
          i += syl + Math.round((.04 + rnd() * .09) * sr); }
        i += Math.round((.9 + rnd() * .3) * sr); } }
    o += n; }
  const b = Buffer.alloc(44 + N * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + N * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b); return file;
}
exports.run = async (R, { startApp, wait, fakeCameras }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-faces-")), svc = wav(path.join(dir, "svc.wav"));
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + svc], permissions: ["microphone", "camera"] });
  try {
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    const ids = await fakeCameras(app, [["Wide", 30], ["Pulpit", 210], ["Choir", 120]]);
    await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Choir);
    await app.D(() => window.TRMWO_DEBUG.setMinisters([{ id: "mA", name: "Pastor Ade Bello", role: "Now ministering", sub: "", style: 0 }, { id: "mB", name: "Elder Musa", role: "Now ministering", sub: "", style: 0 }]));
    const pid = await app.D(() => { const A = window.TRMWO_DEBUG.autopilot, v = A.voices.addPerson("Pastor Ade", "pastor", ""); A.voices.setFace(v.id, { mean: new Array(128).fill(0), all: [], n: 6 }); return v.id; });
    R.ok("a person can be added with a face only", !!pid);
    await app.D(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); document.getElementById("btnAp").click(); document.getElementById("apVox").open = true; });
    const row = await app.D(() => document.getElementById("apVoxList").textContent);
    R.ok("their row says voice — and face ✓, with Look 10 s and Photos…", /voice —/.test(row) && /face ✓/.test(row) && /Look 10 s/.test(row) && /Photos/.test(row), row.slice(0, 160));
    await app.D(ids => { const A = window.TRMWO_DEBUG.autopilot; A.setCams(String(ids.Wide), String(ids.Pulpit)); A.setNm(true, true); A.setCamAuto(true); }, ids);
    await app.D(() => { const s = document.getElementById("micSel"); const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await app.D(() => window.TRMWO_DEBUG.autopilot.setMode("watch"));
    const progName = async () => { const p = String(await app.D(() => window.TRMWO_DEBUG.programId)); return Object.keys(ids).find(k => String(ids[k]) === p) || p; };
    const timeline = []; let manualAt = -1, nmSeen = false, pausedMs = 0;
    for (let s = 0; s < 80; s++) {
      // the face: on the Pulpit camera at first; from 28 s it is seen on Wide instead (they walked)
      const faceCam = s < 28 ? ids.Pulpit : ids.Wide, other = s < 28 ? ids.Wide : ids.Pulpit;
      await app.D(([a, b, p]) => { const A = window.TRMWO_DEBUG.autopilot; A._seeFace(a, p, .06); A._seeFace(b, null); }, [faceCam, other, pid]);
      if (s === 44) { await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Choir); manualAt = s; await wait(1200); pausedMs = (await app.D(() => window.TRMWO_DEBUG.autopilot.state())).camPaused; }
      await wait(1000);
      const pn = await progName(); if (!timeline.length || timeline[timeline.length - 1].p !== pn) timeline.push({ p: pn, at: s });
      const nm = await app.D(() => window.TRMWO_DEBUG.nmNow()); if (nm.on && nm.id === "mA") nmSeen = true;
    }
    R.note("program camera: " + timeline.map(x => x.p + "@" + x.at).join(" → "));
    const log = await app.D(() => window.TRMWO_DEBUG.autopilot.log()); R.note("autopilot: " + log.map(l => l.what + (l.res ? " [" + l.res + "]" : "")).reverse().join(" | "));
    const seq = timeline.map(x => x.p);
    R.ok("when talk starts it cuts to the speaking camera (Pulpit) by itself", seq.indexOf("Pulpit") > 0);
    R.ok("Now ministering showed Pastor Ade Bello, recognised by face", nmSeen && log.some(l => /Pastor Ade is speaking/.test(l.what)));
    const wideAt = timeline.find(x => x.p === "Wide" && x.at >= 28 && x.at < 44);
    R.ok("when their face is seen on Wide instead, it follows them to Wide", !!wideAt, wideAt ? "at " + wideAt.at + " s" : "");
    const afterManual = timeline.filter(x => x.at > manualAt && x.at < manualAt + 29 && x.p !== "Choir");
    R.ok("after a cut by hand (Choir) it doesn't cut again for 30 s", manualAt > 0 && afterManual.length === 0, afterManual.map(x => x.p + "@" + x.at).join(","));
    R.ok("…and it says camera switching is paused for about 30 s", pausedMs > 25000 && pausedMs <= 30000, Math.round(pausedMs / 1000) + " s");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
