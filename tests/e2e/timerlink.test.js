// RS can keep the separate Revival Studio Timer app in step: order, running state, message.
const http = require("http");
exports.run = async (R, { startApp }) => {
  const got = [];
  const srv = http.createServer((req, res) => {
    let b = ""; req.on("data", c => b += c); req.on("end", () => {
      res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "Content-Type"); res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
      if (req.method === "POST") got.push({ path: req.url, body: JSON.parse(b || "{}") });
      res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ ok: true, app: "Revival Studio Timer", sections: [{}, {}, {}] }));
    });
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r)); const port = srv.address().port;
  const app = await startApp();
  try {
    await app.D((p) => { const u = document.getElementById("tlUrl"); u.value = "http://127.0.0.1:" + p; u.dispatchEvent(new Event("change", { bubbles: true })); }, port);
    await app.D(() => { document.getElementById("tlTest").click(); });
    await new Promise(r => setTimeout(r, 600));
    R.ok("Test reaches the Timer app", await app.D(() => /Connected to Revival Studio Timer: 3 sections/.test(document.getElementById("tlStat").textContent)), await app.D(() => document.getElementById("tlStat").textContent));
    await app.D(() => { const c = document.getElementById("tlOn"); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); });
    await new Promise(r => setTimeout(r, 900));
    const o = got.find(g => g.path === "/api/order");
    R.ok("the order is sent with the 7 default sections", !!o && o.body.sections.length === 7 && o.body.sections[0].name === "Opening prayer" && !!o.body.sections[0].id);
    const s = got.filter(g => g.path === "/api/cmd").pop();
    R.ok("the state is synced (index, time left, running)", !!s && s.body.cmd === "sync" && s.body.index === 0 && typeof s.body.remainMs === "number" && s.body.running === false);
    got.length = 0;
    await app.D(() => { window.TRMWO_DEBUG && 0; document.getElementById("tmPlay").click(); });
    await new Promise(r => setTimeout(r, 700));
    const s2 = got.filter(g => g.path === "/api/cmd").pop();
    R.ok("pressing Start is sent as running", !!s2 && s2.body.running === true, JSON.stringify(got));
    R.ok("the order is not sent again when only the timer changed", !got.some(g => g.path === "/api/order"));
    got.length = 0;
    await app.D(() => { const m = document.getElementById("tmMsg"); m.value = "Please wrap up"; m.dispatchEvent(new Event("input", { bubbles: true })); });
    await new Promise(r => setTimeout(r, 700));
    R.ok("the message is sent", got.some(g => g.path === "/api/message" && g.body.text === "Please wrap up"));
    srv.close(); await new Promise(r => setTimeout(r, 200));
    await app.D(() => { document.getElementById("tlSend").click(); });
    await new Promise(r => setTimeout(r, 3500));
    R.ok("a Timer app that is not there gives a clear message, no crash", await app.D(() => /Can't reach the Timer app/.test(document.getElementById("tlStat").textContent)));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { try { srv.close(); } catch {} await app.close(); }
};
