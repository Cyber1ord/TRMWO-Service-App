// Test this computer: a full run fills every row and gives a suggestion; the 4K verdict reads right for strong and weak computers;
// the upload measurement never reports a speed when the server answered early (that showed 1920 Mbps) and does measure a real upload.
exports.minutes = 5;
const fs = require("fs"), path = require("path"), os = require("os"), https = require("https"), { spawnSync } = require("child_process");
exports.run = async (R, { startApp, wait, ROOT, freePort }) => {
  // ---- the upload measurement, against a local secure server ----
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-up-"));
  const cert = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(dir, "k.pem"), "-out", path.join(dir, "c.pem"), "-days", "1", "-subj", "/CN=localhost"]);
  if (cert.status === 0) {
    const src = fs.readFileSync(path.join(ROOT, "stream-helper.js"), "utf8"), a = src.indexOf("function upOnce("), b = src.indexOf("function upProbe()");
    const upOnce = new Function("https", "PORT", src.slice(a, b).replace('host: "speed.cloudflare.com", path: "/__up",', 'host: "127.0.0.1", port: PORT, path: "/__up", rejectUnauthorized: false,') + "\nreturn upOnce;");
    const serve = mode => new Promise(r => { const s = https.createServer({ key: fs.readFileSync(path.join(dir, "k.pem")), cert: fs.readFileSync(path.join(dir, "c.pem")) }, (q, res) => {
        if (mode === "early") { res.writeHead(403); res.end("no"); return; } q.on("data", () => {}); q.on("end", () => { res.writeHead(200); res.end("ok"); }); }); s.listen(0, "127.0.0.1", () => r(s)); });
    for (const mode of ["normal", "early"]) { const s = await serve(mode); const up = upOnce(https, s.address().port); const r = await up(4e6, 5000); s.close();
      if (mode === "normal") R.ok("upload: a real upload is measured", r.ok && r.mbps > 0, JSON.stringify(r));
      else R.ok("upload: a server answering early gives no speed (was 1920 Mbps)", !r.ok && r.early, JSON.stringify(r)); }
  } else R.note("openssl not found: the upload checks were skipped");
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  // ---- the 4K verdict ----
  const bsrc = fs.readFileSync(path.join(ROOT, "js", "bench.js"), "utf8"), f4 = bsrc.slice(bsrc.indexOf("function fourK()"), bsrc.indexOf("/* the verdict */"));
  const verdict = Rv => { let out = ""; new Function("row", "R", f4 + ";fourK();")((k, c, v, t) => { out = v + " | " + t; }, Rv); return out; };
  const strong = { d1080: { avg: 1.9 }, d2160: { avg: 7.4 }, ae4k: { ok: true, fps: 48, hw: true }, enc: { hw2160: { ok: true, speed: 2.4 } }, hw: "h264_nvenc", upOk: true, up: 60 };
  R.ok("4K: a strong computer with fast upload → Yes", /^Yes/.test(verdict(strong)), verdict(strong));
  R.ok("4K: strong computer, slow upload → Computer yes", /^Computer yes/.test(verdict({ ...strong, up: 15 })), verdict({ ...strong, up: 15 }));
  R.ok("4K: the app's encoder too slow → No", /^No/.test(verdict({ ...strong, ae4k: { ok: true, fps: 21, hw: false } })));
  R.ok("4K: busy already at 1080p → No, use 1080p", /^No.*1080p/.test(verdict({ d1080: { avg: 22 } })));
  // ---- a full run in the app ----
  const app = await startApp(); const p = app.page;
  try {
    await app.D(() => document.getElementById("benchBtn").click()); await wait(800); await app.D(() => document.getElementById("bnGo").click());
    let txt = ""; for (let i = 0; i < 150; i++) { await wait(2000); const r = await app.D(() => [document.getElementById("bnList").innerText, document.getElementById("bnVerdict").innerText]); txt = r[0]; if (r[1].trim() && !/testing|waiting/.test(txt)) break; }   // done when the suggestion is shown
    R.ok("the test finishes", !/testing|waiting/.test(txt), txt.slice(0, 300));
    R.note("rows: " + txt.replace(/\s+/g, " ").slice(0, 700));
    for (const [k, n] of [["Drawing the program", "drawing"], ["Picture engine", "picture engine"], ["Making the stream", "encoding"], ["Upload speed", "upload"], ["Saving speed", "saving"], ["4K", "4K"], ["Processor, memory", "computer"]]) R.ok(`row filled: ${n}`, txt.includes(k));
    const v = await app.D(() => document.getElementById("bnVerdict").innerText);
    R.ok("a suggestion is given", /Suggested|Low-power|too slow/.test(v), v.slice(0, 200));
    R.ok("the balancer was held during the test and released", await app.D(() => !window.TRMWO_BAL.B.held));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
