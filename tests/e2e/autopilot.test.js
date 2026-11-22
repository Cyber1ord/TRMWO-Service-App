// Autopilot, Watch mode: from one stereo feed it tells singing from someone speaking (and quiet), and writes down what it would do —
// mark the song, show the lyrics, switch to the singing camera; start listening and switch to the speaking camera — without changing
// anything. When the operator does the same thing within 20 s it counts as right by itself. (The sound here is made up: sung chords with a
// beat, then speech-like syllables with pauses, then quiet. Real services are scored by Watch mode itself.)
exports.minutes = 4;
const fs = require("fs"), path = require("path"), os = require("os");
function serviceWav(file) {
  const sr = 48000, segs = [["sing", 30], ["talk", 34], ["quiet", 26]], N = segs.reduce((a, s) => a + s[1], 0) * sr, x = new Float32Array(N);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let o = 0;
  for (const [kind, secs] of segs) {
    const n = secs * sr;
    if (kind === "sing") for (let i = 0; i < n; i++) { const t = i / sr, v = 1 + .004 * Math.sin(2 * Math.PI * 5.5 * t), bt = t % .6;
      let s = 0; for (const f of [220, 277.2, 329.6, 440]) s += Math.sin(2 * Math.PI * f * v * t) * .07; s += Math.sin(2 * Math.PI * 58 * bt) * Math.exp(-bt * 22) * .45; x[o + i] = s; }
    if (kind === "talk") { let i = 0; while (i < n) { const phrase = (2 + rnd() * 1.5) * sr, end = Math.min(n, i + phrase);
        while (i < end) { const syl = Math.round((.12 + rnd() * .1) * sr), f0 = 110 + rnd() * 30, f1 = 400 + rnd() * 500, f2 = 1100 + rnd() * 900;
          for (let k = 0; k < syl && i + k < n; k++) { const t = k / sr, env = Math.sin(Math.PI * k / syl); let s = 0;
            for (let h = 1; h <= 14; h++) { const f = f0 * h, w = Math.exp(-Math.pow((f - f1) / 180, 2)) + .6 * Math.exp(-Math.pow((f - f2) / 260, 2)) + .05; s += Math.sin(2 * Math.PI * f * t) * w; }
            x[o + i + k] = s * env * .12; }
          i += syl + Math.round((.04 + rnd() * .09) * sr); }
        i += Math.round((.45 + rnd() * .45) * sr); } }
    o += n;
  }
  const b = Buffer.alloc(44 + N * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + N * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b); return file;
}
exports.run = async (R, { startApp, wait, fakeCameras }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-ap-")), wav = serviceWav(path.join(dir, "service.wav"));
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + wav], permissions: ["microphone", "camera"] });
  try {
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    await app.D(() => { const s = document.getElementById("micSel"); if (!s) return; const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    const ids = await fakeCameras(app, [["Wide", 30], ["Pulpit", 210]]);
    await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Pulpit);
    R.ok("there is an Autopilot button", await app.D(() => !!document.getElementById("btnAp")));
    await app.D(() => document.getElementById("btnAp").click()); await wait(300);
    await app.D(ids => { const A = window.TRMWO_DEBUG.autopilot; A.setCams(String(ids.Wide), String(ids.Pulpit)); A.setMode("watch"); }, ids);
    const before = await app.D(() => ({ listening: window.TRMWO_DEBUG.listening(), rec: document.getElementById("btnRec").textContent }));
    // follow what it hears for 100 s, and act like an operator once: switch to Wide when it suggests it
    const heard = []; let agreedDone = false;
    for (let s = 0; s < 100; s++) {
      await wait(1000);
      const st = await app.D(() => window.TRMWO_DEBUG.autopilot.state());
      if (!heard.length || heard[heard.length - 1].h !== st.hearing) heard.push({ h: st.hearing, at: s });
      if (!agreedDone) { const lg = await app.D(() => window.TRMWO_DEBUG.autopilot.log()); if (lg.some(l => l.kind === "cam" && /Wide/.test(l.what))) { await wait(3000); await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Wide); agreedDone = true; } }
    }
    const seq = heard.map(x => x.h + "@" + x.at).join(" → ");
    R.note("what it heard: " + seq);
    const order = heard.map(x => x.h).filter((h, i, a) => i === 0 || h !== a[i - 1]).join(",");
    R.ok("it hears singing, then speaking, then quiet (in that order)", /sing,talk,quiet/.test(order), order);
    const log = await app.D(() => window.TRMWO_DEBUG.autopilot.log());
    R.note("it would: " + log.map(l => l.what + (l.res ? " [" + l.res + "]" : "")).reverse().join(" | "));
    const has = re => log.some(l => re.test(l.what));
    R.ok("singing: it would mark the song and show the lyrics", has(/Mark: a song started/) && has(/Show the lyrics/));
    R.ok("singing: it would switch to the singing camera (Wide)", has(/Switch to Wide/));
    R.ok("speaking: it would start listening and switch to the speaking camera (Pulpit)", has(/Start listening/) && has(/Switch to Pulpit/));
    R.ok("when the operator did the same within 20 s, it counted as right by itself", log.some(l => l.kind === "cam" && /Wide/.test(l.what) && l.res === "right" && l.agreed));
    const after = await app.D(() => ({ listening: window.TRMWO_DEBUG.listening(), rec: document.getElementById("btnRec").textContent }));
    R.ok("Watch mode changed nothing by itself (no listening, no recording started)", after.listening === before.listening && after.rec === before.rec, JSON.stringify(after));
    R.ok("the pill at the top says Autopilot is watching", await app.D(() => !document.getElementById("apPill").hidden && /Autopilot/.test(document.getElementById("apPill").textContent)));
    const sc = await app.D(() => document.getElementById("apScore").textContent);
    R.ok("the score is shown", /right/.test(sc), sc.slice(0, 120));
    await app.D(() => window.TRMWO_DEBUG.autopilot.setMode("off")); await wait(1500);
    R.ok("Off stops it (the pill goes)", await app.D(() => document.getElementById("apPill").hidden));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
