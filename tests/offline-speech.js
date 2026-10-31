// End-to-end check of the offline speech engine in a real browser.
// node tests/offline-speech.js <app folder with speech/> <speech.wav> <out folder>
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const http = require("http");
const [app, wav, out = "."] = process.argv.slice(2);
const note = m => console.log("::notice title=offline speech::" + String(m).replace(/\n/g, " | "));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const up = () => new Promise(r => http.get("http://localhost:8090/health", res => { res.resume(); r(res.statusCode === 200); }).on("error", () => r(false)));
(async () => {
  const helper = spawn(process.execPath, ["stream-helper.js"], { cwd: app, stdio: "inherit", env: { ...process.env, TRMWO_NO_LICENSE: "1" } });
  for (let i = 0; i < 50 && !(await up()); i++) await sleep(200);
  const b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + wav, "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await b.newContext({ permissions: ["microphone", "camera"], viewport: { width: 1500, height: 950 } });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto("http://localhost:8090/"); await p.waitForTimeout(1500); await p.mouse.click(700, 8);
  const run = async (label, engine, offline) => {
    await p.selectOption("#lEngine", engine);
    await p.click("#btnClearAll"); await ctx.setOffline(!!offline);
    const t0 = Date.now(); await p.click("#btnListen");
    let det = "";
    while (Date.now() - t0 < 90000) { await p.waitForTimeout(1000); det = await p.innerText("#detList"); if (/John 3:16/.test(det) && /Romans 8:28/.test(det)) break; }
    const tr = await p.innerText("#transcript"), badge = await p.innerText("#lEngineBadge").catch(() => "");
    note(`${label}: engine badge “${badge}” after ${Math.round((Date.now() - t0) / 1000)} s`);
    note(`${label} transcript: ${tr.slice(-300)}`);
    note(`${label} detected: ${det.replace(/\s+/g, " ").slice(0, 200)}`);
    await p.screenshot({ path: `${out}/offline-speech-${engine}.png` });
    await p.click("#btnListen"); await ctx.setOffline(false);
    return /John 3:16/.test(det) && /Romans 8:28/.test(det) && /Offline/i.test(badge);
  };
  const ok1 = await run("Offline (standard model)", "offline", false);
  note("model in use: " + await p.getAttribute("#lMeter", "title"));
  const ok2 = await run("Automatic with the internet off", "auto", true);
  const ok3 = await run("Offline accurate model", "accurate", false);
  note("model in use: " + await p.getAttribute("#lMeter", "title"));
  // related verses for the last verse heard
  await p.click('[data-rel="xref"]').catch(() => {}); await p.waitForTimeout(800);
  note("related: " + (await p.innerText("#relFor").catch(() => "")) + " → " + (await p.$$eval("#relList .item .r", e => e.slice(0, 5).map(x => x.textContent.trim()).join(", ")).catch(() => "")));
  note("page errors: " + (errs.filter(e => !/fonts|ERR_INTERNET_DISCONNECTED|ERR_TUNNEL|net::/.test(e)).join(" / ") || "none"));
  await b.close(); helper.kill();
  if (!(ok1 && ok2)) { console.log("::error title=offline speech::The offline engine did not detect both verses"); process.exit(1); }
  note("PASS: both verses detected without the online speech service");
})().catch(e => { console.log("::error title=offline speech::" + e.message); process.exit(1); });
