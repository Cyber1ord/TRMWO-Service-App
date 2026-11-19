// Internet backup with no gap: the computer has (pretend) two connections, "Ethernet" (127.0.0.1) and "Wi-Fi" (127.0.0.2). While live,
// the cable "stops reaching the internet": the stream moves to Wi-Fi and keeps going; the cable is used again once back and off air.
exports.minutes = 5;
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process"), netmod = require("net");
exports.run = async (R, { startApp, wait, hasFfmpeg, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-net-")), tone = toneWav(path.join(dir, "tone.wav")), port = await freePort(), fail = path.join(dir, "fail");
  fs.writeFileSync(fail, "");
  // what the internet checks reach: a small server of its own (pointing them at the pretend YouTube would disturb it)
  const probe = netmod.createServer(c => c.end()); await new Promise(r => probe.listen(0, "0.0.0.0", r)); const probePort = probe.address().port;
  // a pretend YouTube that takes the stream again each time a sender reconnects; each connection is saved to its own file
  let part = 0, stop = false, cur = null; const parts = [];
  (function sink() { if (stop) return; const f = path.join(dir, `part${++part}.flv`); parts.push(f);
    cur = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-listen", "1", "-i", `rtmp://127.0.0.1:${port}/live/k`, "-c", "copy", "-f", "flv", "-y", f], { stdio: "ignore" }); cur.on("exit", () => setTimeout(sink, 100)); })();
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"],
    env: { TRMWO_NET_TEST: JSON.stringify([{ name: "Ethernet", ip: "127.0.0.1", kind: "lan" }, { name: "Wi-Fi", ip: "127.0.0.2", kind: "wifi" }]), TRMWO_NET_PROBE: "127.0.0.1:" + probePort, TRMWO_NET_FAIL: fail } });
  const net = async () => { try { return await (await fetch(app.url + "net-state")).json(); } catch { return {}; } };
  const pathOf = async () => (await net()).path || "";
  try {
    await wait(6000);
    R.ok("both connections are seen, the cable is used", await pathOf() === "Ethernet", JSON.stringify(await net()).slice(0, 300));
    await app.D(port => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true); window.TRMWO_DEBUG.goLive(); }, port);
    let live = false; for (let i = 0; i < 30 && !live; i++) { await wait(1000); live = await app.D(() => /LIVE/.test(document.querySelector("#livePill").textContent)); }
    R.ok("goes live on the cable", live);
    await wait(8000); const before = parts.length;
    fs.writeFileSync(fail, "Ethernet"); const t0 = Date.now(); let moved = false;
    let told = "";
    // every message is recorded as it appears (a short one can come and go between two looks on a slow test computer)
    await app.D(() => { if (window.__said) return; window.__said = []; setInterval(() => { const t = document.querySelector(".toast"); if (t && !t.hidden) { const x = t.textContent; if (window.__said[window.__said.length - 1] !== x) window.__said.push(x); } }, 100); });
    const look = async () => { if (!told) told = await app.D(() => [...window.__said, ...[...document.querySelectorAll(".toast,#toasts > *")].map(e => e.textContent)].find(t => /Internet|Wi-Fi|cable/.test(t)) || ""); };
    for (let i = 0; i < 40 && !moved; i++) { await wait(500); moved = await pathOf() === "Wi-Fi"; await look(); }
    const secs = (Date.now() - t0) / 1000;
    R.ok(`cable stops: moved to Wi-Fi (${secs.toFixed(1)} s)`, moved && secs <= 15, await pathOf());
    // wait for the stream over Wi-Fi to bring real data (a slower test computer takes longer to get going): up to 20 s
    const wifiOk = () => parts.length > before && fs.existsSync(parts[parts.length - 2]) && fs.statSync(parts[parts.length - 2]).size > 50000;
    for (let i = 0; i < 40 && !wifiOk(); i++) { await wait(500); await look(); }
    for (let i = 0; i < 4; i++) { await wait(500); await look(); }
    R.ok("the stream reconnected over Wi-Fi", parts.length > before && fs.existsSync(parts[parts.length - 2]) && fs.statSync(parts[parts.length - 2]).size > 50000, parts.map(f => fs.existsSync(f) ? fs.statSync(f).size : 0).join(", "));
    R.ok("still live", await app.D(() => /LIVE/.test(document.querySelector("#livePill").textContent)));
    for (let i = 0; i < 24 && !told; i++) { await wait(500); await look(); }   // the app checks for news every 4 s
    R.ok("a message says what happened", !!told, "no message seen"); if (told) R.note("message: " + told.slice(0, 160));
    fs.writeFileSync(fail, "");
  // what the internet checks reach: a small server of its own (pointing them at the pretend YouTube would disturb it)
  const probe = netmod.createServer(c => c.end()); await new Promise(r => probe.listen(0, "0.0.0.0", r)); const probePort = probe.address().port; await wait(4000);
    R.ok("cable back while live: stays on Wi-Fi (no second jump during the service)", await pathOf() === "Wi-Fi", await pathOf());
    await app.D(() => window.TRMWO_DEBUG.endLive()); let back = false;
    for (let i = 0; i < 40 && !back; i++) { await wait(500); back = await pathOf() === "Ethernet"; }
    R.ok("off air: back on the cable", back, await pathOf());
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { stop = true; probe.close(); try { cur && cur.kill("SIGKILL"); } catch {} await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
