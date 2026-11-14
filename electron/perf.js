/* TRMWO Service App: performance mode (desktop).
 * While the app runs: the PC is kept awake (no sleep, no App Nap), Windows switches to its High performance power plan and
 * the old plan is put back when the app closes, and the app's window is asked to use the strong graphics card.
 * If the app is ever stopped without closing properly, the old plan is put back the next time it starts.
 * Turn it all off: start the app with the setting TRMWO_NO_POWER=1. */
const fs = require("fs"), path = require("path"), cp = require("child_process");
const HIGH = "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c";           // Windows "High performance"
const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
let blockers = [], file = "", changed = false, log = () => {};

const run = (exe, args) => { try { return cp.execFileSync(exe, args, { encoding: "utf8", timeout: 8000, windowsHide: true }); } catch { return ""; } };
const active = () => { const m = GUID.exec(run("powercfg", ["/getactivescheme"])); return m ? m[0].toLowerCase() : ""; };
const has = guid => run("powercfg", ["/list"]).toLowerCase().includes(guid);
const setPlan = guid => { run("powercfg", ["/setactive", guid]); return active() === guid.toLowerCase(); };

function start(app, powerSaveBlocker, opts) {
  log = (opts && opts.log) || log;
  if (process.env.TRMWO_NO_POWER === "1") return;
  try { blockers.push(powerSaveBlocker.start("prevent-app-suspension")); blockers.push(powerSaveBlocker.start("prevent-display-sleep")); } catch {}
  if (process.platform !== "win32") return;
  try {
    file = path.join(app.getPath("userData"), "power-restore.json");
    // a previous run that didn't close properly: put its saved plan back first
    try { const old = JSON.parse(fs.readFileSync(file, "utf8")); if (old && GUID.test(old.plan)) { setPlan(old.plan); log("Power plan restored from an earlier run"); } fs.unlinkSync(file); } catch {}
    const cur = active();
    if (!cur) return;
    if (cur === HIGH) { log("Power plan: already High performance"); return; }
    if (!has(HIGH)) run("powercfg", ["/duplicatescheme", HIGH, HIGH]);           // some laptops hide the plan: make it available
    fs.writeFileSync(file, JSON.stringify({ plan: cur, at: Date.now() }));
    if (setPlan(HIGH)) { changed = true; log("Power plan: High performance while the app runs (will restore " + cur + ")"); }
    else { try { fs.unlinkSync(file); } catch {} log("Power plan: couldn't switch (left as it was)"); }
    // the strong graphics card for the app window (takes effect the next time the app starts)
    run("reg", ["add", "HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences", "/v", process.execPath, "/t", "REG_SZ", "/d", "GpuPreference=2;", "/f"]);
  } catch (e) { log("Performance mode: " + (e && e.message)); }
}

function stop(powerSaveBlocker) {
  try { for (const b of blockers) powerSaveBlocker.stop(b); } catch {} blockers = [];
  if (!changed || !file) return;
  try { const old = JSON.parse(fs.readFileSync(file, "utf8")); if (old && GUID.test(old.plan)) setPlan(old.plan); fs.unlinkSync(file); } catch {}
  changed = false;
}
module.exports = { start, stop };
