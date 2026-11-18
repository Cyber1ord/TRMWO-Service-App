// Security: the local helper (another website can't reach it by its own name, can't make writes, can't read its answers), the
// network input (the stream key is really checked: a wrong key never reaches the app) and the phone remote (encrypted only).
exports.minutes = 3;
const http = require("http"), https = require("https"), { spawn } = require("child_process");
exports.run = async (R, { startApp, wait, freePort, hasFfmpeg }) => {
  const app = await startApp();
  const port = app.port, B = "http://127.0.0.1:" + port;
  const call = (method, path, headers = {}) => new Promise((res, rej) => {
    const r = http.request({ host: "127.0.0.1", port, path, method, headers }, rs => { let b = ""; rs.on("data", c => b += c); rs.on("end", () => res({ code: rs.statusCode, h: rs.headers, b })); });
    r.on("error", rej); r.end(method === "POST" ? "{}" : undefined);
  });
  try {
    // ---- the local helper ----
    R.ok("another website's own name is refused (DNS rebinding)", (await call("GET", "/health", { Host: "evil.example:" + port })).code === 403);
    R.ok("a LAN address used as the name is refused", (await call("GET", "/health", { Host: "192.168.1.20:" + port })).code === 403);
    R.ok("a write from another website is refused", (await call("POST", "/maint/auto", { Origin: "https://evil.example", "x-trmwo": "maint", "content-type": "application/json" })).code === 403);
    const evil = await call("GET", "/health", { Origin: "https://evil.example" });
    R.ok("another website can't read the helper's answers", evil.h["access-control-allow-origin"] !== "https://evil.example" && evil.h["access-control-allow-origin"] !== "*", String(evil.h["access-control-allow-origin"]));
    const mine = await call("GET", "/health", { Origin: "http://localhost:" + port });
    R.ok("the app itself can still read the helper", mine.h["access-control-allow-origin"] === "http://localhost:" + port);
    R.ok("the app page still gets its answers from this computer", (await call("GET", "/health", {})).code === 200);
    const w = await call("POST", "/maint/auto", { Origin: "http://localhost:" + port, "x-trmwo": "maint", "content-type": "application/json" });
    R.ok("the app's own writes still work", w.code === 200, w.code);
    const f = await call("GET", "/health", { Origin: "null" });
    R.ok("the app opened from a file still works", f.h["access-control-allow-origin"] === "null");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
    // ---- the network input: the stream key is checked by the helper ----
    const ip = await freePort();
    R.ok("network input: a short or missing key is refused", (await call("POST", `/ingest/start?port=${ip}&key=trmwo`, { "x-trmwo": "ingest" })).code === 400);
    R.ok("network input: a long key is accepted", (await call("POST", `/ingest/start?port=${ip}&key=rs-testkey12345`, { "x-trmwo": "ingest" })).code === 200);
    if (!hasFfmpeg()) R.ok("ffmpeg is installed (needed for the stream key test)", false);
    else {
      const send = (key, secs) => new Promise(res => { const p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-re", "-f", "lavfi", "-i", `testsrc2=s=320x240:r=25:d=${secs}`, "-f", "lavfi", "-i", `sine=d=${secs}`, "-c:v", "libx264", "-c:a", "aac", "-f", "flv", `rtmp://127.0.0.1:${ip}/live/${key}`], { stdio: "ignore" }); p.on("exit", res); setTimeout(() => { try { p.kill("SIGKILL"); } catch {} }, (secs + 6) * 1000); });
      await wait(1000); await send("WRONGKEY999", 4); await wait(800);
      const s1 = JSON.parse((await call("GET", "/ingest/state")).b);
      R.ok("network input: a sender with the wrong key never reaches the app", !s1.receiving && s1.gen === 0, JSON.stringify(s1));
      R.ok("network input: the refusal is in the log", /refused a stream sent with the wrong stream key/.test(app.log()));
      await wait(3500); const good = send("rs-testkey12345", 8); let s2 = null;
      for (let i = 0; i < 20; i++) { await wait(500); s2 = JSON.parse((await call("GET", "/ingest/state")).b); if (s2.receiving) break; }
      R.ok("network input: the right key is received", !!(s2 && s2.receiving), JSON.stringify(s2)); await good;
    }
    await call("POST", "/ingest/stop", { "x-trmwo": "ingest" });
    // ---- the phone remote: encrypted only (the app's page is closed first; this test turns the remote on itself) ----
    await app.page.close(); await wait(500);
    const host = new WebSocket(`ws://127.0.0.1:${port}/ctl`); let info = null;
    host.onmessage = m => { try { const j = JSON.parse(m.data); if (j.type === "remote-info" && j.on) info = j; } catch {} };
    await new Promise((res, rej) => { host.onopen = res; host.onerror = rej; });
    host.send(JSON.stringify({ type: "remote", on: true }));
    for (let i = 0; i < 40 && !info; i++) await wait(200);
    R.ok("phone remote: switched on", !!info);
    if (info) {
      const P = info.port, C = info.code;
      const get = (lib, url) => new Promise(r => { lib.get(url, { rejectUnauthorized: false }, s => { s.resume(); s.on("end", () => r({ code: s.statusCode, loc: s.headers.location })); }).on("error", e => r({ err: e.message })); });
      const keep = process.env.NODE_TLS_REJECT_UNAUTHORIZED; process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";   // the remote's home-made certificate
      const wsTry = url => new Promise(r => { let done = false, ws; const fin = v => { if (!done) { done = true; try { ws.close(); } catch {} r(v); } };
        try { ws = new WebSocket(url); } catch { return fin("refused"); } ws.onmessage = m => fin(String(m.data)); ws.onerror = () => fin("refused"); ws.onclose = () => fin("refused"); setTimeout(() => fin("timeout"), 4000); });
      try {
        R.ok("phone remote: the page is served over HTTPS", (await get(https, `https://127.0.0.1:${P}/`)).code === 200);
        const pl = await get(http, `http://127.0.0.1:${P}/`);
        R.ok("phone remote: a plain http link is sent to https", pl.code === 301 && /^https:\/\//.test(pl.loc || ""), JSON.stringify(pl));
        R.ok("phone remote: encrypted control link works with the code", /"hello"/.test(await wsTry(`wss://127.0.0.1:${P}/ctl?key=${C}&name=test`)));
        R.ok("phone remote: a wrong code is refused", /"denied"/.test(await wsTry(`wss://127.0.0.1:${P}/ctl?key=AAAA-AAAA&name=test`)));
        R.ok("phone remote: the unencrypted control link is refused, even with the code", (await wsTry(`ws://127.0.0.1:${P}/ctl?key=${C}&name=test`)) === "refused");
        R.ok("Companion's /ext link still answers over plain http", (await get(http, `http://127.0.0.1:${P}/ext/cut?key=WRONG`)).code === 403);
      } finally { if (keep === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED; else process.env.NODE_TLS_REJECT_UNAUTHORIZED = keep; }
    }
    try { host.close(); } catch {}
  } finally { await app.close(); }
};
