// Shared pieces for the regression tests (tests/regress.js). Each test file gets its own helper (on a free port, with an empty
// data folder) and its own browser, so one area can never disturb another.
const { spawn, spawnSync } = require("child_process"), path = require("path"), fs = require("fs"), os = require("os"), net = require("net");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..", "..", "app");
const wait = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const hasFfmpeg = () => spawnSync("ffmpeg", ["-version"]).status === 0;

/* results: ok(name, condition, detail) */
function suite(name) {
  const R = { name, pass: 0, fail: 0, bad: [] };
  R.ok = (n, cond, extra) => { if (cond) { R.pass++; console.log("  ok   " + n); } else { R.fail++; R.bad.push(n); console.log("  FAIL " + n + (extra != null && extra !== "" ? "  → " + String(extra).slice(0, 400) : "")); } return !!cond; };
  R.note = t => console.log("       " + t);
  return R;
}

/* the app with its helper. o.args: extra browser switches; o.env: extra helper settings; o.init: a function run in the page before the app */
async function startApp(o = {}) {
  const port = await freePort(), home = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-e2e-"));
  const helper = spawn(process.execPath, [path.join(ROOT, "stream-helper.js")], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, TRMWO_NO_LICENSE: "1", PORT: String(port), HOME: home, LOCALAPPDATA: home, APPDATA: home, XDG_CONFIG_HOME: home, ...(o.env || {}) } });
  let hlog = ""; helper.stdout.on("data", d => { hlog += d; if (hlog.length > 2e5) hlog = hlog.slice(-1e5); }); helper.stderr.on("data", d => { hlog += d; });
  const url = "http://127.0.0.1:" + port + "/";
  for (let i = 0; i < 80; i++) { try { const r = await fetch(url + "alive"); if (r.status < 500) break; } catch {} await wait(250); }
  // o.clearType: text smoothed the way Windows does (coloured sub-pixel fringes), through the font settings the browser reads on Linux
  const benv = o.clearType ? { env: { ...process.env, FONTCONFIG_FILE: path.join(__dirname, "fonts-lcd.conf") } } : {};
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", ...(o.args || [])], ...benv });
  const context = await browser.newContext({ viewport: o.viewport || { width: 1400, height: 950 }, serviceWorkers: "block", permissions: o.permissions || [] });
  const page = await context.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => d.accept().catch(() => {}));
  await page.addInitScript(() => { try { localStorage.setItem("smx:guideDone", "1"); } catch {} });
  if (o.init) await page.addInitScript(o.init, o.initArg);
  const kjv = process.env.TRMWO_KJV || "/tmp/m/kjv.json";
  if (fs.existsSync(kjv)) await page.route("**/en_kjv.json", r => r.fulfill({ path: kjv, contentType: "application/json" }));
  await page.goto(url);
  await ready(page);
  const app = { page, browser, context, port, url, home, errors, helper, log: () => hlog,
    D: (fn, arg) => page.evaluate(fn, arg),
    async close() { try { await browser.close(); } catch {} try { helper.kill("SIGKILL"); } catch {} try { fs.rmSync(home, { recursive: true, force: true }); } catch {} } };
  return app;
}
/* the app is ready when its debug hooks exist and the start-up screens are gone; then the "Later" / "Keep my settings" questions are answered */
async function ready(page) {
  for (let i = 0; i < 120; i++) {
    const r = await page.evaluate(() => !!window.TRMWO_DEBUG && document.readyState === "complete" && !document.querySelector("#splash:not([hidden])")).catch(() => false);
    if (r) break; await wait(250);
  }
  for (let k = 0; k < 6; k++) {
    let clicked = false;
    for (const t of ["Later", "Keep my settings", "Not now"]) { const l = page.getByRole("button", { name: t, exact: true }); try { if (await l.count() && await l.first().isVisible()) { await l.first().click({ timeout: 1000 }); clicked = true; } } catch {} }
    if (!clicked && k >= 2) break; await wait(500);
  }
}
/* a pretend camera: a canvas with a moving picture, as a camera input. mode is read from window.__mode[name] (ok, black, bars, blue, stop, dim) */
async function fakeCameras(app, names) {
  return app.D(async names => {
    window.__mode = window.__mode || {}; window.__ids = window.__ids || {};
    for (const [n, hue] of names) {
      const c = document.createElement("canvas"); c.width = 640; c.height = 360; const g = c.getContext("2d"); window.__mode[n] = "ok";
      const draw = () => { const m = window.__mode[n], t = performance.now() / 1000;
        if (m === "stop") { requestAnimationFrame(draw); return; }
        if (m === "black") { g.fillStyle = "#000"; g.fillRect(0, 0, 640, 360); g.fillStyle = "#fff"; g.font = "14px sans-serif"; g.fillText("NO SIGNAL", 280, 180); }
        else if (m === "bars") { ["#c0c0c0", "#c0c000", "#00c0c0", "#00c000", "#c000c0", "#c00000", "#0000c0"].forEach((cc, i) => { g.fillStyle = cc; g.fillRect(i * 640 / 7, 0, 640 / 7 + 1, 240); }); g.fillStyle = "#101010"; g.fillRect(0, 240, 640, 120); }
        else if (m === "blue") { g.fillStyle = "#1030c8"; g.fillRect(0, 0, 640, 360); }
        else if (m === "dim") { g.fillStyle = "#0c0c10"; g.fillRect(0, 0, 640, 360); g.fillStyle = "#3a3020"; g.beginPath(); g.arc(320 + 40 * Math.sin(t), 200, 70, 0, 7); g.fill(); g.fillStyle = "#6a5a40"; g.fillRect(250, 90, 140, 40); }
        else { const gr = g.createLinearGradient(0, 0, 640, 360); gr.addColorStop(0, `hsl(${hue},40%,30%)`); gr.addColorStop(1, `hsl(${hue + 40},50%,60%)`); g.fillStyle = gr; g.fillRect(0, 0, 640, 360); g.fillStyle = "#eee"; g.beginPath(); g.arc(320 + 120 * Math.sin(t), 180, 50, 0, 7); g.fill(); }
        requestAnimationFrame(draw); };
      draw();
      const st = c.captureStream(25), v = document.createElement("video"); v.muted = true; v.srcObject = st; await v.play();
      const i = window.TRMWO_DEBUG.addInput({ type: "camera", name: n, el: v, stream: st }); window.__ids[n] = i.id;
    }
    return window.__ids;
  }, names);
}
/* a pretend RTMP server (ffmpeg listening) that saves what it receives */
function rtmpSink(port, file) {
  const ff = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-listen", "1", "-i", `rtmp://127.0.0.1:${port}/live/k`, "-c", "copy", "-f", "flv", "-y", file], { stdio: "ignore" });
  return { ff, stop: () => { try { ff.kill("SIGINT"); } catch {} } };
}
/* a tone file for the pretend microphone */
function toneWav(file, secs = 180) {
  if (!fs.existsSync(file)) spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=1000:sample_rate=48000:duration=${secs}`, "-ac", "2", "-y", file]);
  return file;
}
module.exports = { ROOT, wait, freePort, hasFfmpeg, suite, startApp, ready, fakeCameras, rtmpSink, toneWav };
