// NDI Program with the native engine on: the tick box must turn on the ENGINE's NDI output (the engine sends its own program picture
// and the mixer's sound), not the page canvas. Where NDI Tools is not installed (as on a test machine) the engine must say so, the tick
// must go back off, and nothing else must break. Needs the engine built (RS_ENGINE points to it).
exports.minutes = 3;
const fs = require("fs"), path = require("path");
const BIN = process.env.RS_ENGINE || ["/home/claude/build-engine/rs-engine", path.join(__dirname, "../../native/engine/build/rs-engine")].find(p => fs.existsSync(p));
exports.run = async (R, { startApp, wait }) => {
  if (!BIN) { R.note("skipped: the native engine is not built here (native/engine; RS_ENGINE points to it)"); return; }
  const app = await startApp({ init: () => { try { localStorage.setItem("smx:engOff1473", "true"); localStorage.setItem("smx:engineOn", "true"); } catch {} }, env: { RS_ENGINE: BIN } });
  try {
    let st = null; for (let i = 0; i < 40; i++) { await wait(500); st = await app.D(() => window.TRMWO_DEBUG.engine.state()); if (st.ready) break; }
    R.ok("the engine starts from the app", !!(st && st.ready), st && st.status);
    // the page's own NDI path opens a socket to the helper at /ndi-out: it must NOT be used while the engine is on
    await app.D(() => { window.__ndiSockets = []; const W = window.WebSocket; window.WebSocket = function (u, ...a) { if (String(u).includes("/ndi-out")) window.__ndiSockets.push(String(u)); return new W(u, ...a); }; window.WebSocket.prototype = W.prototype; Object.assign(window.WebSocket, W); });
    await app.D(() => { const c = document.getElementById("ndiOutPgm"); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); });
    // the engine got the command: its status says NDI is on, or (no NDI Tools here) says why it is not
    let n = null; for (let i = 0; i < 20; i++) { await wait(500); n = await app.D(() => { const s = window.TRMWO_DEBUG.engine.state().stats; return s && s.ndi || null; }); if (n && (n.on || n.error)) break; }
    R.ok("the engine received the NDI command (on, or a clear reason why not)", !!n && (n.on || /NDI/.test(n.error || "")), JSON.stringify(n));
    const socks = await app.D(() => window.__ndiSockets);
    R.ok("the page's own NDI path (canvas, /ndi-out) was not used", socks.length === 0, JSON.stringify(socks));
    if (n && !n.on) {
      R.ok("without NDI Tools: the message says what to do and that the stream keeps going", /NDI/.test(n.error) && /keeps going/.test(n.error), n.error);
      const tick = await app.D(() => ({ on: document.getElementById("ndiOutPgm").checked, banner: document.getElementById("ndiBanner").textContent }));
      R.ok("...the tick goes back off and the NDI page shows the message", !tick.on && /NDI/.test(tick.banner), JSON.stringify(tick));
    } else {
      R.ok("NDI Tools found: the engine is sending", n.on && n.w > 0, JSON.stringify(n));
      await app.D(() => { const c = document.getElementById("ndiOutPgm"); c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); });
      let off = false; for (let i = 0; i < 12 && !off; i++) { await wait(500); off = await app.D(() => { const s = window.TRMWO_DEBUG.engine.state().stats; return !!s && !s.ndi.on; }); }
      R.ok("unticking turns the engine's NDI off", off);
    }
    R.ok("the engine is still running", (await app.D(() => window.TRMWO_DEBUG.engine.state())).ready);
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { try { await app.D(() => window.TRMWO_DEBUG.engine.stop()); } catch {} await app.close(); }
};
