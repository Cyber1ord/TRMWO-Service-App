// Automatic checks for the parts that matter most on a Sunday.
// Run:  node tests/smoke.js        (needs: npm i playwright && npx playwright install chromium)
// It starts the app's own helper, opens the app in a real browser and checks switching, slides, quotes, the status board,
// the 1080p cap, the pre-service check, phone cameras with the same name, and the Duet link (against a pretend Duet).
const { spawn } = require("child_process"), net = require("net"), path = require("path"), fs = require("fs"), os = require("os");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..", "app"), PORT = 18099;
let pass = 0, fail = 0; const bad = [];
const ok = (name, cond, extra) => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; bad.push(name); console.log("  FAIL " + name + (extra ? "  → " + extra : "")); } };

// ---- a pretend GoStream Duet (same packet format as the real one) ----
const crc = b => { let c = 0xFFFF; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0xA001 : c >> 1; } return c & 0xFFFF; };
const pack = o => { const d = Buffer.from(JSON.stringify(o)), n = d.length + 7, p = Buffer.alloc(n); p[0] = 0xEB; p[1] = 0xA6; p.writeUInt16LE(n - 5, 3); d.copy(p, 5); p.writeUInt16LE(crc(p.subarray(0, n - 2)), n - 2); return p; };
let dpgm = 1, dpvw = 2, badCrc = 0; const dsocks = new Set();
const duetAll = () => { for (const s of dsocks) { s.write(pack({ id: "pgmIndex", type: "pus", value: [dpgm] })); s.write(pack({ id: "pvwIndex", type: "pus", value: [dpvw] })); } };
const duet = net.createServer(s => { dsocks.add(s); let buf = Buffer.alloc(0);
  s.on("data", d => { buf = Buffer.concat([buf, d]); while (buf.length >= 5) { const len = buf.readUInt16LE(3), t = 5 + len; if (buf.length < t) break; const pk = buf.subarray(0, t); buf = buf.subarray(t);
    if (crc(pk.subarray(0, t - 2)) !== pk.readUInt16LE(t - 2)) { badCrc++; continue; } const j = JSON.parse(pk.subarray(5, t - 2));
    if (j.type === "get") { if (j.id === "pgmIndex") s.write(pack({ id: "pgmIndex", type: "pus", value: [dpgm] })); if (j.id === "pvwIndex") s.write(pack({ id: "pvwIndex", type: "pus", value: [dpvw] })); if (j.id === "deviceName") s.write(pack({ id: "deviceName", type: "pus", value: ["Test Duet"] })); }
    if (j.type === "set") { if (j.id === "pgmIndex") { dpgm = j.value[0]; duetAll(); } if (j.id === "pvwIndex") { dpvw = j.value[0]; duetAll(); } if (j.id === "cutTransition") { [dpgm, dpvw] = [dpvw, dpgm]; duetAll(); } } } });
  s.on("close", () => dsocks.delete(s)); s.on("error", () => {}); });

const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => duet.listen(19010, "127.0.0.1", r));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-test-"));
  const helper = spawn(process.execPath, [path.join(ROOT, "stream-helper.js")], { cwd: ROOT, env: { ...process.env, TRMWO_NO_LICENSE: "1", PORT: String(PORT), HOME: home, LOCALAPPDATA: home, APPDATA: home }, stdio: "ignore" });
  await wait(2500);
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto("http://localhost:" + PORT + "/"); await page.waitForTimeout(5000);
  const D = fn => page.evaluate(fn);

  console.log("App");
  ok("opens with no script errors", errors.length === 0, errors.join(" | "));
  ok("debug hooks present", await D(() => !!window.TRMWO_DEBUG));

  console.log("Switching");
  await D(() => { const d = window.TRMWO_DEBUG; while (d.inputs.length < 3) d.addInput({ type: "color", name: "Cam " + (d.inputs.length + 1), color: "#" + (d.inputs.length * 3) + "44" }); });
  const sw = await D(() => { const d = window.TRMWO_DEBUG; d.cutTo(d.inputs[2].id); return d.inputs.findIndex(i => i.id === d.programId) + 1; });
  ok("cut to input 3 puts it on program", sw === 3, "program is " + sw);
  const pv = await D(() => { const d = window.TRMWO_DEBUG; d.setPreview(d.inputs[1].id); return d.inputs.findIndex(i => i.id === d.previewId) + 1; });
  ok("preview input 2", pv === 2);

  console.log("Slides");
  const slides = await D(() => { const d = window.TRMWO_DEBUG, bad = []; const c = document.createElement("canvas"); c.width = 640; c.height = 360; const x = c.getContext("2d");
    for (const k of ["welcome-home", "new-here", "prayer-night", "sunday-worship", "midweek-study", "holy-communion", "baptism-sunday", "turn-off", "our-vision", "join-live", "got-questions", "ministry-team", "we-are-social", "follow-us", "scan-qr", "good-bye", "frame"]) { try { d.prFrame(x, 640, 360, 1, k, 3.4); } catch (e) { bad.push(k + ": " + e.message); } } return bad; });
  ok("all 16 slide designs and the camera frame draw", slides.length === 0, slides.join("; "));

  console.log("Quotes");
  const qt = await D(() => { const d = window.TRMWO_DEBUG; const q = d.quoteAdd("Grace is God doing for us what we could never do.", "Test", "grace"); const dup = d.quoteAdd("Grace is God doing for us what we could never do.", "Test", ""); d.showQuote(q); return { saved: d.quotes.length, dup: dup === q }; });
  ok("a quote saves once (no duplicates)", qt.saved >= 1 && qt.dup);
  const sbs = await D(() => { const d = window.TRMWO_DEBUG, c = document.createElement("canvas"); c.width = 960; c.height = 1080; try { d.drawVerseSbs(c.getContext("2d"), 960, 1080, 1); return true; } catch (e) { return e.message; } });
  ok("a quote draws on the side-by-side screen", sbs === true, String(sbs));

  console.log("Status board");
  const stb = await D(() => { const d = window.TRMWO_DEBUG; d.AGC.on = true; d.AGC.db = 2.4; const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; try { d.drawStatus(c.getContext("2d"), 1920, 1080, 1); return true; } catch (e) { return e.message; } });
  ok("status board draws (feed, cards, auto gain)", stb === true, String(stb));

  console.log("Streaming");
  const capOk = await D(async () => { const set = (id, v) => { const e = document.getElementById(id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); };
    set("streamRes", "2560x1440"); set("dYtOn", true); set("dYtUrl", "rtmp://a.rtmp.youtube.com/live2"); set("dYtKey", "abcd-1234");
    document.getElementById("btnLive").click(); await new Promise(r => setTimeout(r, 400)); document.getElementById("preLive")?.click(); await new Promise(r => setTimeout(r, 800)); return document.getElementById("streamRes").value; });
  const resOpts = await D(() => [...document.getElementById("streamRes").options].map(o => o.value));
  ok("2K is kept and 4K/360p are not offered", capOk === "2560x1440" && resOpts.includes("2560x1440") && !resOpts.includes("3840x2160") && !resOpts.includes("640x360"), capOk + " | " + resOpts.join(","));
  // that stream really starts now (the app finds its helper on any port): end it, so the later checks begin off air
  await D(() => { try { window.TRMWO_DEBUG.endLive(); } catch {} }); await page.waitForTimeout(2500);

  console.log("Pre-service check");
  await D(() => { document.getElementById("preClose")?.click(); document.querySelector("#btnPre").click(); });
  let rows = [];   // the check takes a few seconds (longer on a slow test computer): wait for all six rows, up to 20 s
  for (let i = 0; i < 40 && rows.length < 6; i++) { await page.waitForTimeout(500); rows = await D(() => [...document.querySelectorAll("#preList .prer")].map(r => r.querySelector("b").textContent)); }
  for (const n of ["Camera", "Sound", "Upload speed", "Computer for streaming", "App storage", "Whisper"]) ok("pre-check row: " + n, rows.includes(n), rows.join(", "));

  console.log("Phone cameras");
  const pcs = await D(() => { const d = window.TRMWO_DEBUG, st = () => { const c = document.createElement("canvas"); c.width = 64; c.height = 36; c.getContext("2d").fillRect(0, 0, 9, 9); return c.captureStream(5); };
    d.pcAttach({ id: "a", name: "Phone camera", inp: null }, st()); d.pcAttach({ id: "b", name: "Phone camera", inp: null }, st()); return d.inputs.filter(i => i.phoneName).map(i => i.name); });
  ok("two phones with the same name stay as two inputs", pcs.length === 2 && pcs[0] !== pcs[1], pcs.join(", "));
  const flip = await D(() => { const d = window.TRMWO_DEBUG, st = () => { const c = document.createElement("canvas"); c.width = 64; c.height = 36; c.getContext("2d").fillRect(0, 0, 9, 9); return c.captureStream(5); };
    const n0 = d.inputs.length, P = { id: "c", name: "Flip phone", inp: null }; d.pcAttach(P, st()); const n1 = d.inputs.length; d.pcAttach(P, st()); d.pcAttach(P, st()); return [n0, n1, d.inputs.length]; });
  ok("a phone changing its camera keeps its one input", flip[1] === flip[0] + 1 && flip[2] === flip[1], flip.join(","));

  console.log("GoStream Duet");
  await D(() => { const e = document.getElementById("gsOn"); e.checked = true; e.dispatchEvent(new Event("change", { bubbles: true })); const h = document.getElementById("gsHost"); h.value = "127.0.0.1"; h.dispatchEvent(new Event("change", { bubbles: true })); }); await page.waitForTimeout(2500);
  ok("connects and reads program and preview", /Connected.*program: input 1.*preview: input 2/.test(await D(() => document.getElementById("gsStat").textContent)));
  await D(() => { const d = window.TRMWO_DEBUG; d.cutTo(d.inputs[1].id); }); await page.waitForTimeout(800);
  ok("a cut in TRMWO switches the Duet", dpgm === 2, "Duet program " + dpgm);
  await D(() => document.getElementById("gsCut").click()); await page.waitForTimeout(800);
  const followed = await D(() => { const d = window.TRMWO_DEBUG; return d.inputs.findIndex(i => i.id === d.programId) + 1; });
  ok("a cut on the Duet switches TRMWO", followed === dpgm, "TRMWO " + followed + " / Duet " + dpgm);
  ok("every packet had a valid checksum", badCrc === 0);

  console.log("Helper");
  const h = await (await fetch("http://localhost:" + PORT + "/health")).json().catch(() => null);
  ok("helper answers /health", !!h);
  // the offline speech engine's files live in speech/ and must be served as plain files (a command-style block there broke the offline engine)
  { const fs2 = require("fs"), path2 = require("path"), d = path2.join(__dirname, "..", "app", "speech"), f = path2.join(d, "zz-smoke.txt"), had = fs2.existsSync(d);
    try { fs2.mkdirSync(d, { recursive: true }); fs2.writeFileSync(f, "x".repeat(2000)); const r = await fetch("http://localhost:" + PORT + "/speech/zz-smoke.txt"), r2 = await fetch("http://localhost:" + PORT + "/speech/zz-smoke.txt", { method: "HEAD" }), r3 = await fetch("http://localhost:" + PORT + "/speech/start", { method: "POST" });
      ok("speech files are served as files (GET and HEAD)", r.status === 200 && r2.status === 200, r.status + "/" + r2.status);
      ok("speech commands still need the app's header", r3.status === 403, "status " + r3.status); }
    finally { try { fs2.unlinkSync(f); if (!had) fs2.rmdirSync(d); } catch {} } }
  console.log("Camera frame");
  { const r = await D(async () => { const d = window.TRMWO_DEBUG, w = ms => new Promise(r => setTimeout(r, ms));
      const col = d.addInput({ type: "color", name: "SmokeGreen", color: "#22aa44" }); d.cutTo(col.id); await w(300);
      const f = d.addFrameInput("blank"); d.cutTo(f.id); await w(900);
      const c = document.getElementById("pgmCanvas"), g = c.getContext("2d"), px = g.getImageData(c.width / 2, c.height / 2, 1, 1).data;
      const qr = window.TRMWO_QR("https://example.com/give");
      const saved = JSON.parse(localStorage.getItem("smx:frInputs") || "[]").length;
      return { rgb: [px[0], px[1], px[2]], programIsFrame: d.programId === f.id, qr: !!qr && qr.length >= 21, saved, rail: !!document.querySelector('.rail [data-open="display"]'), look: !!document.querySelector('[data-open="display"]'), type: f.type }; });
    ok("a camera frame's window shows the live picture that was on the program", r.programIsFrame && r.rgb[1] > r.rgb[0] + 60, JSON.stringify(r.rgb));
    ok("the QR code maker returns a code", r.qr);
    ok("a camera frame is saved for the next start", r.saved >= 1);
    ok("Projector is no longer in the left menu but is reachable from Outputs", !r.rail && r.look); }
  console.log("Mixer and lyrics panel");
  { const r = await D(async () => { document.querySelector('.rail [data-open="audio"]').click(); await new Promise(r => setTimeout(r, 1500));
      const mx = [...document.querySelectorAll('[data-drawer="audio"] .mx')].filter(e => e.offsetParent !== null);
      return { strips: mx.length, sig: mx.every(e => e.querySelector(".mxsig")), sel: mx.every(e => e.querySelector("select.mxsel")), vmax: mx.every(e => e.querySelector(".vol").max === "100"), sc: !!document.getElementById("scBtn"), ly: !!document.getElementById("lyPanel") }; });
    ok("mixer strips are visible with a meter label, a Sound-from menu and volume up to 100", r.strips >= 1 && r.sig && r.sel && r.vmax, JSON.stringify(r));
    ok("Sound check button and lyrics preview panel exist", r.sc && r.ly); }
  console.log("Voice commands");
  { const r = await D(async () => { const d = window.TRMWO_DEBUG, w = ms => new Promise(r => setTimeout(r, ms));
      const a = d.addInput({ type: "color", name: "Camera 1", color: "#aa0000" }), c = d.addInput({ type: "color", name: "Camera 2", color: "#0000aa" });
      const send = t => { document.getElementById("simText").value = t; document.getElementById("btnSim").click(); };
      d.cutTo(a.id); await w(100); send("Control, switch to camera two."); await w(200); const pn = d.inputs.find(i => i.id === d.programId); const cam2 = !!pn && pn.name === "Camera 2";
      d.cutTo(a.id); await w(100); send("Self control is important"); await w(100); const ignored = d.programId === a.id;
      const until = async f => { for (let i = 0; i < 30 && !f(); i++) await w(100); return !!f(); };   // up to 3 s: a slow build server needs longer than a fixed moment
      send("Control, go live"); const bar = document.getElementById("vcBar"); const asked = await until(() => bar && !bar.hidden); send("no"); await until(() => bar && bar.hidden);
      return { cam2, ignored, asked, cancelled: !!bar && bar.hidden, prog: pn && pn.name, names: d.inputs.map(i => i.name).join("|"), vc: !!(document.getElementById("vcOn") && document.getElementById("vcOn").checked) }; });
    ok("voice command Control, switch to camera two switches the camera", r.cam2, JSON.stringify(r));
    ok("ordinary speech with the word control is left alone", r.ignored);
    ok("risky voice commands ask first and can be cancelled", r.asked && r.cancelled); }
  ok("no script errors during the whole run", errors.length === 0, errors.join(" | "));

  await browser.close(); helper.kill(); duet.close();
  console.log("\n" + pass + " passed, " + fail + " failed" + (fail ? ": " + bad.join("; ") : ""));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
