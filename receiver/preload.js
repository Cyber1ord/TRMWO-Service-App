const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("rcv", {
  invoke: (ch, ...a) => ipcRenderer.invoke(ch, ...a),
  on: (ch, fn) => { const h = (_e, ...a) => fn(...a); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); }
});
