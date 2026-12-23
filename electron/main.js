/* Revival Studio – desktop (Electron).
   The same app as the browser version, in its own window: the built-in server (stream-helper.js) runs inside this
   program, screens and permissions are handled here, and output windows go fullscreen on their screen by themselves. */
const { app, BrowserWindow, session, screen, Tray, Menu, desktopCapturer, nativeImage, shell, powerSaveBlocker } = require("electron");
const path = require("path"), fs = require("fs"), http = require("http");

const PERF = require("./perf.js");
const APP_DIR = path.join(__dirname, "app");
const URL0 = "http://localhost:" + (process.env.PORT || 8090) + "/";
// The app's own pages: only these may load in the app's windows (anything else opens in the normal web browser, or not at all)
const APP_PAGE = new RegExp("^https?://(localhost|127\\.0\\.0\\.1):" + (process.env.PORT || 8090) + "/");
const isApp = u => APP_PAGE.test(u || "") || u === "about:blank" || u === "";
// stated, not left to Electron's defaults: no Node.js in pages, pages isolated from Electron, the sandbox on, web security on
const SAFE_WEB = { contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: false, sandbox: true, webSecurity: true, allowRunningInsecureContent: false };
const BACKGROUND = process.argv.includes("--background");

// The app was renamed Revival Studio. Settings, songs and the licence are kept where they have always been (this folder), so nothing is lost.
try { app.setPath("userData", require("path").join(app.getPath("appData"), "TRMWO Service App")); } catch {}
if (!app.requestSingleInstanceLock()) { app.quit(); return; }

// the graphics card does the drawing; the window never slows down when covered or minimised.
// Safe graphics: if the graphics driver crashed twice in the last run, the next runs (for a week) let the browser engine decide which
// graphics features to trust, instead of forcing them on. Delete "gpu-safe.json" in the app's data folder to try the fast way again.
const GPU_SAFE_FILE = path.join(app.getPath("userData"), "gpu-safe.json");
let GPU_SAFE = false; try { const g = JSON.parse(fs.readFileSync(GPU_SAFE_FILE, "utf8")); GPU_SAFE = !!g && Date.now() < g.until; if (!GPU_SAFE) fs.unlinkSync(GPU_SAFE_FILE); } catch {}
for (const sw of ["force_high_performance_gpu", "enable-gpu-rasterization", ...(GPU_SAFE ? [] : ["enable-zero-copy", "ignore-gpu-blocklist"]),
  "disable-renderer-backgrounding", "disable-background-timer-throttling", "disable-backgrounding-occluded-windows"]) app.commandLine.appendSwitch(sw);
let gpuCrashes = 0;
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion,IntensiveWakeUpThrottling");
app.setAppUserModelId("org.trmwo.serviceapp");
if (!process.argv.includes("--desktop") && !BACKGROUND) process.argv.push("--desktop");

const HELPER_SHA = null; /*HSHA*/
let win = null, tray = null, quitting = false;
const icon = () => { try { return nativeImage.createFromPath(path.join(APP_DIR, "icon-192.png")); } catch { return undefined; } };

function openWindow(url) {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  // fit the screen: never bigger than the usable area (taskbar / dock / notch excluded), centred, and always possible to shrink
  const wa = (screen.getPrimaryDisplay() || {}).workArea || { x: 0, y: 0, width: 1600, height: 900 };
  const fw = Math.min(1600, wa.width), fh = Math.min(900, wa.height);
  win = new BrowserWindow({
    x: wa.x + Math.round((wa.width - fw) / 2), y: wa.y + Math.round((wa.height - fh) / 2), width: fw, height: fh,
    minWidth: Math.min(960, wa.width), minHeight: Math.min(560, wa.height), show: false, backgroundColor: "#0b0f15", title: "Revival Studio", icon: icon(), autoHideMenuBar: true,
    webPreferences: { ...SAFE_WEB, backgroundThrottling: false, spellcheck: true }
  });
  win.removeMenu();
  // the installed app is not a web page: F5, Ctrl/Cmd+R and Ctrl/Cmd+Shift+R do nothing here (a reload would blank the program and inputs mid-service)
  win.webContents.on("before-input-event", (e, i) => {
    if (i.type !== "keyDown") return;
    const k = String(i.key || "").toLowerCase();
    if (k === "f5" || ((i.control || i.meta) && k === "r")) e.preventDefault();
  });
  if (process.platform === "darwin") Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }]));   // the Mac default menu has View > Reload; this one has none
  win.once("ready-to-show", () => { win.maximize(); win.show(); });
  win.loadURL(url || URL0);
  wireContents(win.webContents);
  // the page is told when its window goes out of sight and when it is back: then its timer takes over the drawing at once (app/js/meters.js), without waiting for missing refreshes
  const seen = on => { try { win.webContents.executeJavaScript(`window.TRMWO_unseen&&window.TRMWO_unseen(${!on})`).catch(() => {}); } catch {} };
  for (const e of ["minimize", "hide"]) win.on(e, () => seen(false));
  for (const e of ["restore", "show", "maximize", "focus"]) win.on(e, () => seen(true));
  win.on("close", e => {
    const H = global.TRMWO_HELPER;
    // closed with the window's own button: show the closing credits for a moment first
    if (!quitting && !(H && H.busy()) && !win._credits) {
      e.preventDefault(); win._credits = true; const w = win;
      w.webContents.executeJavaScript("window.TRMWO_DEBUG&&TRMWO_DEBUG.showCredits&&TRMWO_DEBUG.showCredits()").catch(() => {});
      setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 3200); return;
    }
    if (!quitting && H && H.busy()) {   // a stream or recording is running: ask, never quit silently and never hide
      const r = require("electron").dialog.showMessageBoxSync(win, { type: "warning", buttons: ["Quit anyway", "Keep running"], defaultId: 1, cancelId: 1, title: "Revival Studio", message: "A stream is live. Quit anyway?", detail: "Quitting ends the stream and saves any recording." });
      if (r !== 0) { e.preventDefault(); return; }
      quitting = true;
    }
  });
  win.on("closed", () => { win = null; afterClose(); });
}
function afterClose() {
  const H = global.TRMWO_HELPER;
  if (quitting) return;
  quitting = true; try { H && H.endRun("the app window was closed"); } catch {} app.quit();
}
function trayUp() {
  if (tray) return;
  try {
    tray = new Tray(icon().resize({ width: 16, height: 16 }));
    tray.setToolTip("Revival Studio");
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Open Revival Studio", click: () => openWindow() },
      { type: "separator" },
      { label: "Quit", click: () => { quitting = true; app.quit(); } }
    ]));
    tray.on("click", () => openWindow());
  } catch {}
}

// output windows (program, projector, stage, "All screens"): fullscreen on the screen they were opened for, no click needed
function wireContents(wc) {
  wc.setWindowOpenHandler(({ frameName, url }) => {
    if (!isApp(url)) { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); return { action: "deny" }; }   // file:, data:, other programs' links: never
    return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: "#000000", icon: icon(), webPreferences: { ...SAFE_WEB, backgroundThrottling: false } } };
  });
  // an app window never leaves the app: a web link opens in the normal browser instead
  wc.on("will-navigate", (e, u) => { if (!isApp(u)) { e.preventDefault(); if (/^https?:/i.test(u)) shell.openExternal(u); } });
  wc.on("will-attach-webview", e => e.preventDefault());
  wc.on("did-create-window", (child, { frameName, options }) => {
    child.removeMenu();
    if (!/^trmwo-/.test(frameName || "") || /^trmwo-(lyrics|poptest)/.test(frameName)) return;
    // the app names the screen it wants ("trmwo-program@<screen id>"): use exactly that screen, whatever the scaling;
    // otherwise the screen the window was opened on
    const want = /@(\d+)$/.exec(frameName || ""), all = screen.getAllDisplays();
    const pt = { x: (options && options.x) || child.getBounds().x, y: (options && options.y) || child.getBounds().y };
    const d = (want && all.find(x => String(x.id) === want[1])) || screen.getDisplayNearestPoint({ x: pt.x + 20, y: pt.y + 20 });
    const main = win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()) : null;
    child.setBounds(d.bounds);
    if (!main || d.id !== main.id) setTimeout(() => { if (child.isDestroyed()) return; process.platform === "darwin" ? child.setSimpleFullScreen(true) : child.setFullScreen(true); }, 150);
    wireContents(child.webContents);
  });
  // the page crashed or froze: note why and reload it (streams and recordings keep running in this program)
  wc.on("render-process-gone", (e, d) => {
    if (d.reason === "clean-exit") return;
    const why = d.reason === "oom" ? "the computer ran out of memory" : "the page " + d.reason + (d.exitCode ? " (code " + d.exitCode + ")" : "");
    try { global.TRMWO_HELPER.noteIssue("crash", why); global.TRMWO_HELPER.log("The app page stopped: " + why + ". Reloading it."); } catch {}
    setTimeout(() => { if (!wc.isDestroyed()) wc.reload(); }, 800);
  });
  wc.on("unresponsive", () => { try { global.TRMWO_HELPER.log("The app page is not responding"); } catch {} });
}

// screen or window as an input: a small chooser
async function pickSource() {
  const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false });
  return new Promise(resolve => {
    const items = sources.map((s, i) => `<button data-i="${i}"><img src="${s.thumbnail.toDataURL()}"><span>${String(s.name).replace(/[<&]/g, "")}</span></button>`).join("");
    const html = `<!doctype html><meta charset="utf-8"><title>Choose what to show</title><style>body{margin:0;background:#0b0f15;color:#e7ebf1;font:14px system-ui;padding:14px}h1{font-size:16px;margin:0 0 10px}div{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}button{background:#151b24;border:1px solid #2b3442;border-radius:8px;color:inherit;padding:6px;cursor:pointer;text-align:left;font:inherit}button:hover{border-color:#f2b134}img{width:100%;border-radius:4px;display:block;margin-bottom:4px}span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}</style><h1>Choose a screen or window to add as an input</h1><div>${items}</div><script>document.querySelectorAll("button").forEach(b=>b.onclick=()=>location.href="pick://"+b.dataset.i);</script>`;
    const p = new BrowserWindow({ width: 760, height: 560, parent: win || undefined, modal: !!win, autoHideMenuBar: true, backgroundColor: "#0b0f15", title: "Choose what to show", webPreferences: { ...SAFE_WEB } });
    let done = false;
    p.webContents.on("will-navigate", (e, u) => { if (u.startsWith("pick://")) { e.preventDefault(); done = true; resolve(sources[+u.slice(7)] || null); p.close(); } });
    p.on("closed", () => { if (!done) resolve(null); });
    p.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  });
}

global.TRMWO_ELECTRON = {
  openWindow,
  closeWindow: () => { if (win && !win.isDestroyed()) { quitting = false; const w = win; win = null; w.destroy(); trayUp(); } },
  quit: () => { quitting = true; const end = () => { try { global.TRMWO_KILL && global.TRMWO_KILL(); } catch {} app.quit(); setTimeout(() => app.exit(0), 6000); }; let f = null; try { f = global.TRMWO_FINISH && global.TRMWO_FINISH(); } catch {} if (f && f.then) f.then(end, end); else end(); },   // a recording in progress is closed properly first
  winAction: act => { if (!win || win.isDestroyed()) return false; if (act === "min") win.minimize(); else if (act === "max") { if (win.isFullScreen()) win.setFullScreen(false); else if (win.isMaximized()) win.unmaximize(); else win.maximize(); } return true; },
  getLogin: () => { try { return app.getLoginItemSettings({ args: ["--background"] }).openAtLogin; } catch { return false; } },
  setLogin: on => { try { app.setLoginItemSettings({ openAtLogin: !!on, args: ["--background"] }); } catch {} },
  // every screen the operating system has, straight from it (names, sizes, scaling, where they sit)
  displays: () => { const p = screen.getPrimaryDisplay(), m = win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()) : p;
    return screen.getAllDisplays().map(d => ({ id: String(d.id), label: d.label || "", bounds: d.bounds, work: d.workArea, scale: d.scaleFactor, rotation: d.rotation, primary: d.id === p.id, app: d.id === m.id, internal: !!d.internal, hz: d.displayFrequency || 0 })); },
  displaysVersion: () => displaysVersion,
  cursor: () => { const pt = screen.getCursorScreenPoint(), d = screen.getDisplayNearestPoint(pt); return { ok: true, x: pt.x, y: pt.y, display: String(d.id), bounds: d.bounds }; },
  nextScreen: ""
};
let displaysVersion = 0;
app.whenReady().then(() => { for (const ev of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(ev, () => { displaysVersion++; }); });

// trmwo:// links (the app installed from Chrome uses trmwo://start to start this program)
if (process.defaultApp) app.setAsDefaultProtocolClient("trmwo", process.execPath, [path.resolve(process.argv[1] || ".")]);
else app.setAsDefaultProtocolClient("trmwo");
const linkOpens = a => /trmwo:\/\/(open|app)/i.test(String(a || ""));
app.on("second-instance", (e, argv) => { const link = argv.find(a => /^trmwo:/i.test(a)); if (!link || linkOpens(link)) openWindow(); });
app.on("open-url", (e, url) => { e.preventDefault(); if (linkOpens(url) && app.isReady()) openWindow(); });


// helper watchdog: if the built-in server stops answering for about 30 seconds, restart the app (never while a stream or recording runs)
let wdFails = 0;
app.whenReady().then(() => setInterval(() => {
  const bad = () => { wdFails++; if (wdFails < 3) return; const H = global.TRMWO_HELPER;
    try { H && H.log("The helper stopped answering"); } catch {}
    if (H && H.busy()) return; wdFails = 0; quitting = true; app.relaunch(); app.exit(0); };
  const q = http.get({ host: "127.0.0.1", port: process.env.PORT || 8090, path: "/health", timeout: 3000 }, rs => { rs.resume(); wdFails = 0; });
  q.on("error", bad); q.on("timeout", () => q.destroy());
}, 10000));
app.on("child-process-gone", (e, d) => { try { global.TRMWO_HELPER.log("A background process stopped: " + d.type + " (" + d.reason + ")"); } catch {}
  if (d.type === "GPU" && d.reason !== "clean-exit" && !GPU_SAFE && ++gpuCrashes >= 2) { try { fs.writeFileSync(GPU_SAFE_FILE, JSON.stringify({ until: Date.now() + 7 * 864e5, why: d.reason })); global.TRMWO_HELPER.log("The graphics driver crashed twice: the app will start in safe graphics mode for a week"); } catch {} } });
app.on("window-all-closed", () => { /* decided in afterClose() */ });

/* ---------- automatic updates ----------
 * Windows: looks for a newer release on GitHub (on start, then every 4 hours), downloads it quietly in the background and installs it
 *   when the app is closed, or at once if the operator presses "Restart and install". It never restarts by itself, so a stream or recording is never cut.
 * Mac: the app isn't signed by Apple, so it can't replace itself; it tells the operator that a newer version exists and opens the download page. */
const REPO = "abhamedzone-dot/Service-App";
const UPD = { state: "idle", current: app.getVersion(), latest: "", progress: 0, error: "", at: 0, url: "https://github.com/" + REPO + "/releases/latest", auto: process.platform === "win32" };
const ulog = m => { try { global.TRMWO_HELPER.log("[update] " + m); } catch {} };
let au = null;
const vnum = v => String(v).replace(/^v/i, "").split(/[.-]/).slice(0, 3).map(x => parseInt(x, 10) || 0);
const newer = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; } return false; };
function updInit() {
  if (!app.isPackaged) { UPD.state = "dev"; return; }
  if (!UPD.auto) return;
  try { au = require("electron-updater").autoUpdater; } catch (e) { UPD.state = "unavailable"; UPD.error = String(e.message || e); ulog("updater not available: " + UPD.error); return; }
  au.logger = { info: m => ulog(String(m)), warn: m => ulog(String(m)), error: m => ulog(String(m)), debug() {} };
  au.autoDownload = true; au.autoInstallOnAppQuit = true; au.allowPrerelease = false; au.allowDowngrade = false;
  au.on("checking-for-update", () => { UPD.state = "checking"; });
  au.on("update-available", i => { UPD.state = "downloading"; UPD.latest = i.version; UPD.progress = 0; });
  au.on("update-not-available", () => { UPD.state = "current"; UPD.at = Date.now(); });
  au.on("download-progress", p => { UPD.state = "downloading"; UPD.progress = Math.round(p.percent || 0); });
  au.on("update-downloaded", i => { UPD.state = "ready"; UPD.latest = i.version; UPD.progress = 100; ulog("version " + i.version + " is ready to install"); });
  au.on("error", e => { if (UPD.state !== "ready") { UPD.state = "error"; UPD.error = String(e && e.message || e).slice(0, 200); } });
}
function updCheck() {
  if (UPD.state === "dev" || UPD.state === "unavailable" || UPD.state === "checking" || UPD.state === "downloading" || UPD.state === "ready") return;
  UPD.state = "checking";
  if (au) { au.checkForUpdates().catch(e => { UPD.state = "error"; UPD.error = String(e && e.message || e).slice(0, 200); }); return; }
  // Mac (or anywhere the updater isn't used): ask GitHub for the newest release number
  require("https").get({ host: "api.github.com", path: "/repos/" + REPO + "/releases/latest", headers: { "user-agent": "TRMWO Service App", accept: "application/vnd.github+json" }, timeout: 10000 }, rs => {
    let d = ""; rs.setEncoding("utf8"); rs.on("data", c => { if (d.length < 2e6) d += c; });
    rs.on("end", () => { try { const j = JSON.parse(d); if (rs.statusCode !== 200 || !j.tag_name) throw new Error("no release found"); UPD.at = Date.now();
      if (newer(j.tag_name, UPD.current)) { UPD.state = "available"; UPD.latest = String(j.tag_name).replace(/^v/i, ""); UPD.url = j.html_url || UPD.url; } else UPD.state = "current"; }
      catch (e) { UPD.state = "error"; UPD.error = String(e.message || e); } });
  }).on("error", e => { UPD.state = "error"; UPD.error = String(e.message || e); }).on("timeout", function () { this.destroy(); });
}
function updInstall() { if (!au || UPD.state !== "ready") return false; quitting = true; try { au.quitAndInstall(false, true); } catch (e) { quitting = false; ulog("install failed: " + e.message); return false; } return true; }
global.TRMWO_UPDATE = { get state() { return { ...UPD }; }, check: updCheck, install: updInstall };
app.whenReady().then(() => { updInit(); if (UPD.state === "dev") return; setTimeout(updCheck, 20000); setInterval(updCheck, 4 * 3600e3); });
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => { try { PERF.stop(powerSaveBlocker); } catch {} });
app.whenReady().then(() => { try { PERF.start(app, powerSaveBlocker, { log: m => { try { global.TRMWO_HELPER.log(m); } catch {} } }); } catch {} });
app.on("activate", () => { if (app.isReady()) openWindow(); });

app.whenReady().then(() => {
  const ok = u => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(u || "") || /^data:/.test(u || "");
  // the app's own pages get camera, microphone, screens, pop-ups and so on without asking
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => cb(ok(details.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => ok(origin + "/"));
  session.defaultSession.setDisplayMediaRequestHandler(async (req, cb) => {
    let src = null; const want = global.TRMWO_ELECTRON.nextScreen; global.TRMWO_ELECTRON.nextScreen = "";
    if (want === "last") { try { const all = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 0, height: 0 } }); src = all.find(x => x.id === global.TRMWO_ELECTRON.lastId) || null; } catch {} }   // the second try after a failed first one: the same screen or window, no new question
    else if (want) { try { const all = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } }); src = all.find(x => x.display_id === want) || null; } catch {} }
    if (!src) src = await pickSource(); if (!src) return cb({});
    global.TRMWO_ELECTRON.lastId = src.id;
    cb({ video: src, audio: process.platform === "win32" && src.id.startsWith("screen") ? "loopback" : undefined });
  });
  // release builds know the fingerprint of the sealed helper; a replaced or edited helper is not started
  if (HELPER_SHA) { let ok = false; try { ok = require("crypto").createHash("sha256").update(require("fs").readFileSync(path.join(APP_DIR, "stream-helper.js"))).digest("hex") === HELPER_SHA; } catch {}
    if (!ok) { require("electron").dialog.showErrorBox("Revival Studio", "This copy of the app has been changed and will not run. Please install it again from the official download."); app.quit(); return; } }
  try { require(path.join(APP_DIR, "stream-helper.js")); }
  catch (e) { require("electron").dialog.showErrorBox("Revival Studio", "The app couldn't start: " + e.message); app.quit(); return; }
  if (BACKGROUND && !process.argv.some(linkOpens)) trayUp();
  // the window is opened by the built-in server once it is listening (it calls openWindow)
});
