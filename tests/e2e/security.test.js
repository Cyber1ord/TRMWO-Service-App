// Security of the local helper: another website can't reach it by its own name (DNS rebinding), can't make writes, and can't
// read its answers. The app itself, opened normally or from a file, keeps working.
exports.minutes = 2;
const http = require("http");
exports.run = async (R, { startApp }) => {
  const app = await startApp();
  const port = app.port;
  const call = (method, path, headers = {}) => new Promise((res, rej) => {
    const r = http.request({ host: "127.0.0.1", port, path, method, headers }, rs => { rs.resume(); rs.on("end", () => res({ code: rs.statusCode, h: rs.headers })); });
    r.on("error", rej); r.end(method === "POST" ? "{}" : undefined);
  });
  try {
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
  } finally { await app.close(); }
};
