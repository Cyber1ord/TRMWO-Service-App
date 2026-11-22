// Stream keys are kept in the key box again (the sealed keys of 1.43-1.45 failed when the page was ready before the helper: no key was
// sent). A key sealed then comes back into its box by itself; a typed key stays after a restart; going live sends the exact key (the
// receiving server checks the name); other websites can't ask the helper for keys; plus the rtmp:// warning and a new pairing code.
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
  const p = app.page;
  const storage = () => app.D(() => Object.keys(localStorage).map(k => k + "=" + localStorage.getItem(k)).join("\n"));
  try {
    // a key sealed by the helper in 1.43-1.45 comes back into its box by itself (keys are kept in the box again, as before 1.43)
    const sealed = await call("POST", "/keys/set", { "x-trmwo": "keys", "content-type": "application/json" }, JSON.stringify({ id: "dFbKey", key: "sealed-fb-key-9999" }));
    R.ok("(a key sealed the 1.43 way is set up)", sealed.code === 200);
    await app.D(() => { localStorage.setItem("smx:k:dFbKey", JSON.stringify("@vault")); }); await p.reload(); await wait(3000);
    const fb = await app.D(() => document.getElementById("dFbKey").value);
    R.ok("a sealed key comes back into its box by itself", fb === "sealed-fb-key-9999", fb);
    R.ok("…and is kept in the box's storage again, and cleared from the helper", (await storage()).includes("sealed-fb-key-9999") && !JSON.parse((await call("GET", "/keys/state", { "x-trmwo": "keys" })).b).keys.dFbKey);
    // the old plain key stays in its box
    R.ok("a key kept the old way stays in its box", (await app.D(() => document.getElementById("dYtKey").value)) === OLD);
    // typing a new key
    await app.D(k => { const e = document.getElementById("dCuKey"); e.value = k; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, KEY);
    await wait(800);
    R.ok("a typed key stays in the box", (await app.D(() => document.getElementById("dCuKey").value)) === KEY);
    await p.reload(); await wait(2500);
    R.ok("…and is still there after a restart", (await app.D(() => document.getElementById("dCuKey").value)) === KEY);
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
    // Show shows the key in the box
    await app.D(() => document.querySelector('[data-reveal="dCuKey"]').click()); await wait(300);
    R.ok("Show shows the key", (await app.D(() => document.getElementById("dCuKey").type)) === "text");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { try { sink.kill("SIGKILL"); } catch {} await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
