/* Revival Studio Receiver: shows what Revival Studio (or any NDI sender) sends out on NDI, on this computer's screens.
   One control window, and any number of screens (each a full-screen or normal window showing one source, or a 2×2 grid). Sources can be
   found automatically or by typing the IP address of the sending computer. */
const { app, BrowserWindow, screen, ipcMain, powerSaveBlocker, session, Menu } = require("electron");
const path = require("path"), fs = require("fs");
const { createNdi, cleanIps } = require("./ndi.js");
const { normalize } = require("./config.js");

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-renderer-backgrounding"); app.commandLine.appendSwitch("disable-background-timer-throttling");
const FILE = () => path.join(app.getPath("userData"), "receiver.json");
const LOG = [], log = m => { LOG.push(new Date().toISOString().slice(11, 19) + " " + m); if (LOG.length > 200) LOG.shift(); };
const ndi = createNdi({ root: process.resourcesPath ? path.join(process.resourcesPath, "ndi") : path.join(__dirname, "ndi"), log });
const PRELOAD = path.join(__dirname, "preload.js");
const SAFE = { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, backgroundThrottling: false };
let cfg = normalize({}), ctl = null, sources = { ok: true, why: "", sources: [] }, findT = null;
const open = new Map();   // window id → { win, recvs: [] }
let blocker = null;

const load = () => { try { cfg = normalize(JSON.parse(fs.readFileSync(FILE(), "utf8"))); } catch { cfg = normalize({}); } };
const save = () => { try { fs.mkdirSync(path.dirname(FILE()), { recursive: true }); fs.writeFileSync(FILE(), JSON.stringify(cfg, null, 1)); } catch (e) { log("could not save: " + e.message); } };
const tell = (w, ch, ...a) => { try { if (w && !w.isDestroyed()) w.webContents.send(ch, ...a); } catch {} };
const displays = () => screen.getAllDisplays().map((d, i) => ({ id: String(d.id), name: "Screen " + (i + 1) + " (" + d.bounds.width + "×" + d.bounds.height + (d.id === screen.getPrimaryDisplay().id ? ", main" : "") + ")" }));
const pushState = () => tell(ctl, "state", state());
const state = () => ({ cfg, sources, displays: displays(), open: [...open.keys()], ndi: ndi.status(), log: LOG.slice(-30) });

async function refreshSources() {
  try { sources = await ndi.find(cfg.extraIps); } catch (e) { sources = { ok: false, why: e.message, sources: [] }; }
  tell(ctl, "sources", sources);
}
function pollSources() { clearInterval(findT); refreshSources(); findT = setInterval(refreshSources, 4000); }

function stopRecvs(id) { const o = open.get(id); if (o) { for (const r of o.recvs) try { r.stop(); } catch {} o.recvs = []; } }
function startRecvs(id) {
  const o = open.get(id), wc = cfg.windows.find(w => w.id === id); if (!o || !wc) return;
  stopRecvs(id);
  const many = wc.tiles.length > 1;
  wc.tiles.forEach((t, i) => {
    if (!t.source) return;
    // the saved address may be old: prefer what discovery sees now for the same name
    const live = sources.sources.find(s => s.name === t.source.name);
    const src = { name: t.source.name, url: (live && live.url) || t.source.url || "" };
    o.recvs.push(ndi.receive(src, { lowBandwidth: many, name: "Receiver " + wc.name,
      onVideo: f => tell(o.win, "frame", i, f.w, f.h, f.rgba), onAudio: a => tell(o.win, "audio", i, a), onState: s => tell(o.win, "state", i, s) }));
    log(wc.name + ": receiving " + t.source.name);
  });
}
function openScreen(id) {
  const wc = cfg.windows.find(w => w.id === id); if (!wc) return false;
  if (open.has(id)) { const o = open.get(id); if (o.win && !o.win.isDestroyed()) { o.win.focus(); return true; } open.delete(id); }
  const all = screen.getAllDisplays(), pri = screen.getPrimaryDisplay();
  // "auto": the first screen that isn't the one with the control window; one screen only → that one
  let d = all.find(x => String(x.id) === wc.display);
  if (!d) { const cw = ctl && !ctl.isDestroyed() ? screen.getDisplayMatching(ctl.getBounds()) : pri; d = all.find(x => x.id !== cw.id) || pri; }
  const b = d.bounds, full = wc.mode === "fullscreen";
  const win = new BrowserWindow({ x: full ? b.x : b.x + 60, y: full ? b.y : b.y + 60, width: full ? b.width : Math.min(960, b.width - 120), height: full ? b.height : Math.min(540, b.height - 120),
    frame: !full, fullscreen: false, kiosk: false, backgroundColor: "#000", title: "Receiver · " + wc.name, autoHideMenuBar: true, show: false, webPreferences: SAFE });
  win.setMenuBarVisibility(false);
  open.set(id, { win, recvs: [] });
  win.once("ready-to-show", () => { win.show(); if (full) win.setFullScreen(true); });
  win.on("closed", () => { stopRecvs(id); open.delete(id); pushState(); });
  win.webContents.on("will-navigate", e => e.preventDefault()); win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.loadFile(path.join(__dirname, "display.html"), { query: { id } });
  if (!blocker) blocker = powerSaveBlocker.start("prevent-display-sleep");
  pushState(); return true;
}
function closeScreen(id) { const o = open.get(id); if (o && o.win && !o.win.isDestroyed()) o.win.close(); open.delete(id); if (!open.size && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; } pushState(); }

ipcMain.handle("state", () => state());
ipcMain.handle("save", (_e, c) => {
  const before = JSON.stringify(cfg.extraIps); cfg = normalize(c); save();
  if (JSON.stringify(cfg.extraIps) !== before) refreshSources();
  try { app.setLoginItemSettings({ openAtLogin: cfg.openAtLogin, args: ["--background"] }); } catch {}
  for (const id of [...open.keys()]) { if (!cfg.windows.some(w => w.id === id)) closeScreen(id); else { const o = open.get(id); tell(o.win, "config", cfg.windows.find(w => w.id === id)); startRecvs(id); } }
  pushState(); return state();
});
ipcMain.handle("open", (_e, id) => openScreen(String(id)));
ipcMain.handle("close", (_e, id) => closeScreen(String(id)));
ipcMain.handle("refresh", async () => { await refreshSources(); return sources; });
ipcMain.handle("display-ready", e => { const id = [...open].find(([, o]) => o.win && o.win.webContents === e.sender); if (!id) return; const wc = cfg.windows.find(w => w.id === id[0]); tell(id[1].win, "config", wc); startRecvs(id[0]); });
ipcMain.handle("display-close", e => { const id = [...open].find(([, o]) => o.win && o.win.webContents === e.sender); if (id) closeScreen(id[0]); });

app.whenReady().then(() => {
  load(); Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  const bg = process.argv.includes("--background");
  ctl = new BrowserWindow({ width: 980, height: 720, title: "Revival Studio Receiver", backgroundColor: "#12151c", show: !bg, webPreferences: SAFE });
  ctl.setMenuBarVisibility(false); ctl.webContents.setWindowOpenHandler(() => ({ action: "deny" })); ctl.webContents.on("will-navigate", e => e.preventDefault());
  ctl.loadFile(path.join(__dirname, "control.html"));
  ctl.on("closed", () => { ctl = null; });
  pollSources();
  screen.on("display-added", pushState); screen.on("display-removed", pushState);
  if (cfg.autoStart) setTimeout(() => { for (const w of cfg.windows) if (w.open && w.tiles.some(t => t.source)) openScreen(w.id); }, 1200);
});
app.on("second-instance", () => { if (ctl) { if (ctl.isMinimized()) ctl.restore(); ctl.show(); ctl.focus(); } });
app.on("window-all-closed", () => { /* keep running while screens are open or the control window is hidden */ if (!open.size) app.quit(); });
