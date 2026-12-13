// The online listening window's helper side: words are numbered and re-sent after a blink, a stuck window is replaced, and every close says why.
// Run: node tests/listener-bridge.js   (uses a pretend browser; no internet and no Edge needed)
const { spawn } = require("child_process"), http = require("http"), path = require("path"), fs = require("fs"), os = require("os");
const ROOT = path.resolve(__dirname, "..", "app"), PORT = 18097;
let pass = 0, fail = 0; const ok = (n, c, x) => { c ? pass++ : fail++; console.log((c ? "  ok   " : "  FAIL ") + n + (c ? "" : "  → " + (x || ""))); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const req = (p, method = "POST", body, hdr = {}) => new Promise(res => { const r = http.request({ host: "127.0.0.1", port: PORT, path: p, method, headers: { "x-trmwo": "speech", "content-type": "application/json", ...hdr } }, rs => { let d = ""; rs.on("data", c => d += c); rs.on("end", () => res(d)); }); r.on("error", () => res("")); r.end(body ? JSON.stringify(body) : undefined); });
const sse = (q = "") => { const got = []; const r = http.get({ host: "127.0.0.1", port: PORT, path: "/speech/events" + q }, rs => { rs.setEncoding("utf8"); let b = ""; rs.on("data", c => { b += c; let i; while ((i = b.indexOf("\n\n")) >= 0) { const blk = b.slice(0, i); b = b.slice(i + 2); const m = /data: (.*)/.exec(blk); if (m) { try { got.push(JSON.parse(m[1])); } catch {} } } }); }); r.on("error", () => {}); return { got, close: () => r.destroy() }; };
(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-lb-")), fake = path.join(home, "fakebrowser.sh");
  fs.writeFileSync(fake, "#!/bin/sh\nexec sleep 600\n", { mode: 0o755 });
  let log = ""; const h = spawn(process.execPath, [path.join(ROOT, "stream-helper.js")], { cwd: ROOT, env: { ...process.env, TRMWO_NO_LICENSE: "1", PORT: String(PORT), HOME: home, LOCALAPPDATA: home, APPDATA: home, TRMWO_BROWSER: fake } });
  h.stdout.on("data", d => log += d); h.stderr.on("data", d => log += d);
  await wait(2500);
  console.log("Listener bridge");
  ok("the window opens", /"ok":true/.test(await req("/speech/start?lang=en-NG")));
  const a = sse(); await wait(400);
  await req("/speech/push", "POST", { final: true, text: "turn to john", alts: ["turn to john"] }); await wait(200);
  ok("words are numbered", a.got.some(m => m.text === "turn to john" && m.id >= 1), JSON.stringify(a.got));
  const id1 = a.got.find(m => m.text === "turn to john").id; a.close(); await wait(300);
  await req("/speech/push", "POST", { final: true, text: "chapter three", alts: [] }); await req("/speech/push", "POST", { final: true, text: "verse sixteen", alts: [] });
  const b = sse("?last=" + id1); await wait(500);
  ok("after a blink the missed words come back, once, in order", b.got.filter(m => m.text).map(m => m.text).join("|") === "chapter three|verse sixteen", JSON.stringify(b.got));
  const c = sse("?last=" + id1); await wait(300); c.close();
  await req("/speech/push", "POST", { state: "beat" }); await req("/speech/push", "POST", { state: "ended" });
  ok("heartbeats and ends are not sent on to the app", !b.got.some(m => m.state === "beat" || m.state === "ended"));
  await req("/speech/push", "POST", { state: "error", error: "network" });
  await req("/speech/push", "POST", { state: "note", note: "Listener restarted: test (the online listening window was kept)" }); await wait(200);
  ok("a restart note reaches the log", /Listener restarted: test/.test(log));
  console.log("  (waiting 32 s for the watchdog)"); await wait(32000);
  ok("a window with no sign of life is replaced and the log says so", /gave no sign of life for 20 s; opening a new one/.test(log) && /closed \(not responding\)/.test(log), log.split("\n").filter(l => /speech/i.test(l)).join(" / "));
  await req("/speech/stop?why=you%20changed%20the%20language"); await wait(300);
  ok("a stop says why", /Online speech window closed \(you changed the language\)/.test(log));
  await req("/speech/start?lang=en-NG"); await wait(300); try { require("child_process").execSync("pkill -f 'sleep 600'"); } catch {} await wait(800);
  ok("a window that ends by itself is logged and reported", /ended by itself/.test(log) && b.got.some(m => m.state === "closed"), log.split("\n").filter(l => /speech/i.test(l)).slice(-3).join(" / "));
  b.close(); h.kill();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
