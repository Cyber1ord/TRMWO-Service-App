// The app's helper stops suddenly (a crash, or the app closed) while the stream goes out through the native engine: the engine keeps
// streaming; when the helper starts again it takes the running engine over (no second engine), the app sees the stream still live and
// can end it as usual. Then a normal close takes the engine with it. Needs the engine built (RS_ENGINE).
exports.minutes = 3;
const { spawn, spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const BIN = process.env.RS_ENGINE || ["/home/claude/build-engine/rs-engine", path.join(__dirname, "../../native/engine/build/rs-engine")].find(p => fs.existsSync(p));
exports.run = async (R, { wait, freePort, rtmpSink, hasFfmpeg, ROOT }) => {
  if (!BIN) { R.note("skipped: the native engine is not built here"); return; }
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const root = ROOT || path.join(__dirname, "../../app");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-take-")), port = await freePort(), out = path.join(home, "live.flv");
  const env = { ...process.env, TRMWO_NO_LICENSE: "1", PORT: String(port), HOME: home, LOCALAPPDATA: home, APPDATA: home, XDG_CONFIG_HOME: home, RS_ENGINE: BIN };
  let log = "";
  const startHelper = () => { const h = spawn(process.execPath, [path.join(root, "stream-helper.js")], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] }); h.stdout.on("data", d => log += d); h.stderr.on("data", d => log += d); return h; };
  const up = async () => { for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/alive`); if (r.status < 500) return true; } catch {} await wait(250); } return false; };
  const sock = () => new Promise((res, rej) => { const ws = new WebSocket(`ws://127.0.0.1:${port}`); ws.msgs = []; ws.onmessage = e => { if (typeof e.data === "string") try { ws.msgs.push(JSON.parse(e.data)); } catch {} }; ws.onopen = () => res(ws); ws.onerror = rej; });
  const until = async (ws, f, ms = 15000) => { for (let t = 0; t < ms; t += 100) { const m = ws.msgs.find(f); if (m) return m; await wait(100); } return null; };
  let rid = 0; const cmd = async (ws, c) => { const id = ++rid; ws.send(JSON.stringify({ type: "engine", rid: id, cmd: c })); return until(ws, m => m.type === "engine-reply" && m.rid === id); };
  const engines = () => (spawnSync("pgrep", ["-f", BIN]).stdout + "").trim().split(/\s+/).filter(Boolean).filter(p => !/defunct/.test(String(spawnSync("ps", ["-o", "stat=", "-p", p]).stdout)) && !/^Z/.test(String(spawnSync("ps", ["-o", "stat=", "-p", p]).stdout).trim()));
  const before = engines().length;
  let h = startHelper(), sink = null;
  try {
    R.ok("the helper starts", await up());
    let ws = await sock();
    ws.send(JSON.stringify({ type: "engine-sub" }));
    const hi = await until(ws, m => m.type === "engine-hello");
    R.ok("the engine starts", hi && hi.ok, hi && (hi.error || hi.version));
    await cmd(ws, { cmd: "program.size", w: 1280, h: 720, fps: 30 });
    await cmd(ws, { cmd: "input.add", id: "cam", kind: "lavfi", url: "testsrc2=size=1280x720:rate=30" });
    await cmd(ws, { cmd: "sound.add", id: "mixer", format: "lavfi", url: "sine=frequency=600:sample_rate=48000" });
    await cmd(ws, { cmd: "cut", scene: "cam" });
    const rport = await freePort(); sink = rtmpSink(rport, out);
    ws.send(JSON.stringify({ type: "start", native: true, videoKbps: 2500, audioKbps: 128, outputs: [{ id: "custom", name: "Test server", url: `rtmp://127.0.0.1:${rport}/live/k` }] }));
    R.ok("goes live through the engine", !!(await until(ws, m => m.type === "ready" && m.native)));
    R.ok("the destination is live", !!(await until(ws, m => m.type === "dest" && m.state === "live")));
    await wait(4000);
    // the helper dies suddenly
    h.kill("SIGKILL"); await wait(1500);
    const s0 = fs.statSync(out).size; await wait(3000); const s1 = fs.statSync(out).size;
    R.ok("with the helper gone the engine keeps streaming", s1 > s0 + 50000, `${s0} → ${s1} bytes`);
    // the helper starts again (as when the app is opened again)
    log = ""; h = startHelper(); R.ok("the helper starts again", await up());
    await wait(2500);
    R.ok("it takes over the running engine", /Took over the native engine/.test(log) && /taken over/.test(log), log.split("\n").filter(l => /engine/i.test(l)).slice(-3).join(" | "));
    R.ok("…and doesn't start a second one", engines().length === before + 1, engines().length - before + " engines");
    ws = await sock();
    ws.send(JSON.stringify({ type: "hello" }));
    const hel = await until(ws, m => m.type === "hello");
    R.ok("the app hears that a stream is live (through the engine)", hel && hel.live && hel.native, JSON.stringify(hel));
    ws.send(JSON.stringify({ type: "resume" }));
    const rs = await until(ws, m => m.type === "resumed");
    R.ok("resume: the stream and its destination come back in the app", rs && rs.native && (rs.dests || []).some(d => d.id === "custom" && d.state === "live"), JSON.stringify(rs));
    const s2 = fs.statSync(out).size; await wait(2000);
    R.ok("the stream never stopped", fs.statSync(out).size > s2 + 30000);
    ws.send(JSON.stringify({ type: "stop" }));
    R.ok("End works: the stream ends", !!(await until(ws, m => m.type === "ended")));
    // closing the app normally takes the engine with it
    h.kill("SIGTERM"); await wait(2500);
    R.ok("closing the app ends the engine too", engines().length === before, engines().length - before + " left");
    R.ok("its note for taking over is cleared", !fs.existsSync(path.join(home, "TRMWO Service App", "engine.json")) && !spawnSync("find", [home, "-name", "engine.json"]).stdout.toString().trim());
  } finally { try { h.kill("SIGKILL"); } catch {} if (sink) sink.stop(); }
};
