// TRMWO Activator: the administrator's program. It shows activator.html in its own window.
const { app, BrowserWindow, shell, Menu } = require("electron");
const path = require("path");
function open() {
  const win = new BrowserWindow({ width: 1180, height: 900, minWidth: 760, minHeight: 560, backgroundColor: "#0a1428", title: "TRMWO Activator",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.loadFile(path.join(__dirname, "activator.html"));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\/(github\.com|docs\.github\.com)\//.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file:")) { e.preventDefault(); if (/^https:\/\/github\.com\//.test(url)) shell.openExternal(url); } });
}
app.whenReady().then(() => { Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }])); open();
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) open(); }); });
app.on("window-all-closed", () => app.quit());
