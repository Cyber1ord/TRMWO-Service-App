// Ask first (test phase): when Autopilot knows who is speaking it asks the operator "Is this …?". Nothing goes on program before a yes.
// After yes, the next check asks "Show Now ministering … on program?" and only then it shows. A camera change is asked too.
exports.minutes = 3;
const fs = require("fs"), path = require("path"), os = require("os");
const P = { f0: [92, 112], f1: [330, 560], f2: [880, 1250], tilt: 1.25 };
function wav(file) {
  const sr = 48000, segs = [["talk", 45], ["sing", 30], ["quiet", 15]], N = segs.reduce((a, s) => a + s[1], 0) * sr, x = new Float32Array(N); let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let o = 0;
  for (const [k, secs] of segs) { const n = secs * sr;
    if (k === "sing") for (let i = 0; i < n; i++) { const t = i / sr, bt = t % .6; let s = 0; for (const f of [220, 277.2, 329.6, 440]) s += Math.sin(2 * Math.PI * f * t) * .07; x[o + i] = s + Math.sin(2 * Math.PI * 58 * bt) * Math.exp(-bt * 22) * .45; }
    if (k === "talk") { let i = 0; while (i < n) { const end = Math.min(n, i + (2 + rnd() * 1.5) * sr);
        while (i < end) { const syl = Math.round((.12 + rnd() * .1) * sr), f0 = P.f0[0] + rnd() * 20, f1 = P.f1[0] + rnd() * 230, f2 = P.f2[0] + rnd() * 370;
          for (let q = 0; q < syl && i + q < n; q++) { const t = q / sr, env = Math.sin(Math.PI * q / syl); let s = 0; for (let h = 1; h * f0 < 4000; h++) { const f = f0 * h; s += Math.sin(2 * Math.PI * f * t) * (Math.exp(-Math.pow((f - f1) / 170, 2)) + .6 * Math.exp(-Math.pow((f - f2) / 240, 2)) + .04) / Math.pow(h, .6); } x[o + i + q] = s * env * .12; }
          i += syl + Math.round((.04 + rnd() * .09) * sr); }
        i += Math.round((.45 + rnd() * .45) * sr); } }
    o += n; }
  const b = Buffer.alloc(44 + N * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + N * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b); return file;
}
exports.run = async (R, { startApp, wait, fakeCameras }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-ask-")), svc = wav(path.join(dir, "svc.wav"));
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + svc], permissions: ["microphone", "camera"] });
  try {
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    const ids = await fakeCameras(app, [["Wide", 30], ["Pulpit", 210], ["Choir", 120]]);
    await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Pulpit);
    await app.D(() => window.TRMWO_DEBUG.setMinisters([{ id: "mA", name: "Pastor Ade Bello", role: "Now ministering", sub: "", style: 0 }, { id: "mB", name: "Elder Musa", role: "Now ministering", sub: "", style: 0 }]));
    const pid = await app.D(() => { const A = window.TRMWO_DEBUG.autopilot, v = A.voices.addPerson("Pastor Ade", "pastor", ""); A.voices.setFace(v.id, { mean: new Array(128).fill(0), all: [], n: 6 }); return v.id; });
    await app.D(ids => { const A = window.TRMWO_DEBUG.autopilot; A.setCams(String(ids.Wide), String(ids.Pulpit)); A.setNm(true, false); A.setCamAuto(true); }, ids);
    await app.D(() => { const s = document.getElementById("micSel"); const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await app.D(() => window.TRMWO_DEBUG.autopilot.setMode("ask"));
    const asks = () => app.D(() => window.TRMWO_DEBUG.autopilot.asks());
    const see = (cam, off) => app.D(([a, b, p]) => { const A = window.TRMWO_DEBUG.autopilot; A._seeFace(a, p, .06); A._seeFace(b, null); }, [cam, off, pid]);
    let who = null, nmBefore = false;
    for (let s = 0; s < 45 && !who; s++) { await see(ids.Pulpit, ids.Wide); await wait(1000); const q = await asks(); who = q.find(x => x.kind === "who") || null; if ((await app.D(() => window.TRMWO_DEBUG.nmNow())).on) nmBefore = true; }
    R.ok("it asks “Is this Pastor Ade?” when their face is on program while someone speaks", !!who && /Is this Pastor Ade\?/.test(who.text), who ? who.text + " — " + who.why : "no question");
    const card = await app.D(() => { const b = document.getElementById("apAsk"); return b && !b.hidden ? b.innerText : ""; });
    R.ok("the question shows as a card with Yes / No", /Is this Pastor Ade/.test(card) && /Yes/.test(card) && /No/.test(card), card.replace(/\n/g, " / "));
    R.ok("nothing went on program before you said yes", !nmBefore && !(await app.D(() => window.TRMWO_DEBUG.nmNow())).on);
    await app.page.screenshot({ path: path.join(process.env.TRMWO_SHOTS || dir, "ask-who.png") }).catch(() => {});
    if (who) await app.page.locator("#apAsk .apq[data-kind=who] button.primary").click();
    R.ok("after yes they are registered for this service", (await app.D(() => window.TRMWO_DEBUG.autopilot.confirmed())).includes(pid));
    let nmq = null; for (let s = 0; s < 6 && !nmq; s++) { await see(ids.Pulpit, ids.Wide); await wait(1000); nmq = (await asks()).find(x => x.kind === "nm") || null; }
    R.ok("the next check asks to show “Now ministering: Pastor Ade Bello” on program", !!nmq && /Pastor Ade Bello/.test(nmq.text), nmq ? nmq.text : "");
    R.ok("…still not on program until you approve", !(await app.D(() => window.TRMWO_DEBUG.nmNow())).on);
    await app.page.screenshot({ path: path.join(process.env.TRMWO_SHOTS || dir, "ask-nm.png") }).catch(() => {});
    if (nmq) await app.page.locator("#apAsk .apq[data-kind=nm] button.primary").click();
    await wait(600);
    const nm = await app.D(() => window.TRMWO_DEBUG.nmNow());
    R.ok("after you approve, it shows on program", nm.on && nm.id === "mA", JSON.stringify(nm));
    // they walk: face now on Wide -> it asks to switch, and switches only after yes
    let camq = null; for (let s = 0; s < 10 && !camq; s++) { await see(ids.Wide, ids.Pulpit); await wait(1000); camq = (await asks()).find(x => x.kind === "cam") || null; }
    R.ok("when their face moves to Wide it asks “Switch to Wide?”", !!camq && /Switch to Wide\?/.test(camq.text), camq ? camq.text : "");
    R.ok("…and doesn't switch before you say yes", String(await app.D(() => window.TRMWO_DEBUG.programId)) === String(ids.Pulpit));
    if (camq) await app.page.locator("#apAsk .apq[data-kind=cam] button.primary").click();
    await wait(500);
    R.ok("after yes the program is Wide", String(await app.D(() => window.TRMWO_DEBUG.programId)) === String(ids.Wide));
    const log = await app.D(() => window.TRMWO_DEBUG.autopilot.log()); R.note("autopilot: " + log.map(l => l.what + (l.res ? " [" + l.res + "]" : "")).reverse().join(" | "));
    R.ok("your yes answers are counted as right in the score", log.filter(l => l.res === "right").length >= 3);
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
