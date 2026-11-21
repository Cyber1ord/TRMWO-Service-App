// Stream keys kept sealed by the helper: a key typed in is handed to the helper and never stays in the page's storage; keys kept the old
// way are moved over by themselves; going live, the helper puts the real key into the address (the receiving server checks the exact
// name); "Show" brings it back; and other websites can't ask for it. (On this Linux test computer there is no system encryption, so
// the helper keeps keys in a private file: the Windows and Mac encryption use the same steps, checked by the helper itself when saving.)
exports.minutes = 3;
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os"), http = require("http");
exports.run = async (R, { startApp, wait, hasFfmpeg, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-keys-")), port = await freePort(), KEY = "my-secret-key-1234", OLD = "old-plain-key-5678";
  // a receiving server that says which stream name it was sent (ffmpeg warns "Unexpected stream <name>, expecting <name>")
  let sinkLog = ""; const sink = spawn("ffmpeg", ["-hide_banner", "-loglevel", "info", "-listen", "1", "-i", `rtmp://127.0.0.1:${port}/live/${KEY}`, "-c", "copy", "-f", "flv", "-y", path.join(dir, "o.flv")], { stdio: ["ignore", "ignore", "pipe"] });
  sink.stderr.on("data", d => { sinkLog += d; });
  // a key kept the old way (plain, in the page's storage) before this version
  const app = await startApp({ init: old => { try { localStorage.setItem("smx:k:dYtKey", JSON.stringify(old)); } catch {} }, initArg: OLD });
  const call = (method, p, headers = {}, body) => new Promise((res, rej) => { const r = http.request({ host: "127.0.0.1", port: app.port, path: p, method, headers }, rs => { let b = ""; rs.on("data", c => b += c); rs.on("end", () => res({ code: rs.statusCode, b })); }); r.on("error", rej); r.end(body); });
  const storage = () => app.D(() => Object.keys(localStorage).map(k => k + "=" + localStorage.getItem(k)).join("\n"));
  try {
    await wait(2500);
    // the old plain key was moved to the helper
    const st0 = JSON.parse((await call("GET", "/keys/state", { "x-trmwo": "keys" })).b);
    R.ok("a key kept the old way is moved to the helper by itself", st0.keys && st0.keys.dYtKey && st0.keys.dYtKey.end === "5678", JSON.stringify(st0));
    R.ok("…and is no longer in the page's storage", !(await storage()).includes(OLD));
    // typing a new key
    await app.D(k => { const e = document.getElementById("dCuKey"); e.value = k; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, KEY);
    await wait(1500);
    const box = await app.D(() => { const e = document.getElementById("dCuKey"); return { value: e.value, ph: e.placeholder }; });
    R.ok("a typed key is handed to the helper: the box is emptied and says what it ends in", box.value === "" && /ends in …1234/.test(box.ph), JSON.stringify(box));
    R.ok("the typed key is never in the page's storage", !(await storage()).includes(KEY));
    const file = path.join(app.home, ".config", "TRMWO Service App", "stream-keys.json");
    const files = (function find(d) { let r = []; try { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const fp = path.join(d, f.name); if (f.isDirectory()) r = r.concat(find(fp)); else if (f.name === "stream-keys.json") r.push(fp); } } catch {} return r; })(app.home);
    const raw = files[0] ? fs.readFileSync(files[0], "utf8") : "";
    R.ok("the helper's key file holds no key in plain text", !!raw && !raw.includes(KEY) && !raw.includes(OLD), files[0] || file);
    R.note("how the keys are kept on this computer: " + (st0.can || "?"));
    // other websites can't get keys
    R.ok("asking for the keys without the app's mark is refused", (await call("GET", "/keys/state")).code === 403);
    R.ok("another website can't ask the helper to show a key", (await call("POST", "/keys/reveal", { Origin: "https://evil.example", "x-trmwo": "keys", "content-type": "application/json" }, JSON.stringify({ id: "dCuKey" }))).code === 403);
    // going live: the helper puts the real key into the address
    await app.D(p => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + p + "/live"); set("#dCuOn", true); }, port);
    await wait(500);
    await app.D(() => window.TRMWO_DEBUG.goLive());
    let liveOk = false; for (let i = 0; i < 30 && !liveOk; i++) { await wait(1000); liveOk = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live with the saved key", liveOk);
    for (let i = 0; i < 30 && !/Input #0|Unexpected stream/.test(sinkLog); i++) await wait(500);   // the server reports a stream once it has studied it
    R.ok("the server received the real key (exactly the name it expects)", /Input #0/.test(sinkLog) && !/Unexpected stream/.test(sinkLog), (sinkLog.match(/Unexpected stream[^\n]*/) || [""])[0]);
    R.ok("the helper's log never shows the key", !app.log().includes(KEY) && !app.log().includes(OLD));
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(3000);
    // the rtmp:// warning: shown for an internet address, with a one-click switch where the platform has rtmps://; quiet for a local server
    const hint = id => app.D(id => { const h = document.getElementById(id).parentElement.querySelector(".rtmpsHint"); return h && !h.hidden ? h.textContent : ""; }, id);
    await app.D(() => { const e = document.getElementById("dYtUrl"); e.value = "rtmp://a.rtmp.youtube.com/live2"; e.dispatchEvent(new Event("input", { bubbles: true })); });
    R.ok("an unencrypted YouTube address is pointed out, with the encrypted one offered", /Not encrypted/.test(await hint("dYtUrl")) && /Use the encrypted address/.test(await hint("dYtUrl")), await hint("dYtUrl"));
    await app.D(() => document.getElementById("dYtUrl").parentElement.querySelector(".rtmpsHint button").click()); await wait(300);
    R.ok("one click switches to the encrypted address, and the warning goes", (await app.D(() => document.getElementById("dYtUrl").value)) === "rtmps://a.rtmps.youtube.com:443/live2" && !(await hint("dYtUrl")));
    R.ok("no warning for a server on this computer", !(await hint("dCuUrl")));
    // a new pairing code
    await app.D(() => { const e = document.getElementById("rmOn"); e.checked = true; e.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(2500);
    const codeNow = () => { const f = (function find(d) { let r = []; try { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const fp = path.join(d, x.name); if (x.isDirectory()) r = r.concat(find(fp)); else if (x.name === "remote.json") r.push(fp); } } catch {} return r; })(app.home)[0]; try { return JSON.parse(fs.readFileSync(f, "utf8")).code || ""; } catch { return ""; } };
    const code0 = codeNow();
    await app.D(() => { const b = document.getElementById("rmNewCode"); b.click(); b.click(); }); await wait(2000);
    const code1 = codeNow();
    R.ok("New code makes a different pairing code", /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code1) && code1 !== code0, code0 + " → " + code1);
    R.ok("the helper notes it", /A new pairing code was made/.test(app.log()));
    // Show brings it back
    await app.D(() => document.querySelector('[data-reveal="dCuKey"]').click()); await wait(800);
    R.ok("Show brings the saved key back into the box", (await app.D(() => document.getElementById("dCuKey").value)) === KEY);
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { try { sink.kill("SIGKILL"); } catch {} await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
