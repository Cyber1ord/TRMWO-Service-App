// Phone (Blackmagic Camera): the Add input card shows the address, port, key and a QR code; "Start listening" makes the native engine listen;
// a test stream (ffmpeg standing in for the phone) with the right key shows as connected and fills the tile; a wrong key is turned away;
// when the phone stops it goes back to waiting; Stop listening ends it. Needs the engine built (RS_ENGINE points to it) and ffmpeg.
exports.minutes = 4;
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const BIN = process.env.RS_ENGINE || ["/home/claude/build-engine/rs-engine", path.join(__dirname, "../../native/engine/build/rs-engine")].find(p => fs.existsSync(p));

exports.run = async (R, { startApp, wait, hasFfmpeg, freePort }) => {
  if (!BIN) { R.note("skipped: the native engine is not built here (native/engine; RS_ENGINE points to it)"); return; }
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const app = await startApp({ init: () => { try { localStorage.setItem("smx:engOff1473", "true"); localStorage.setItem("smx:engineOn", "true"); } catch {} }, env: { RS_ENGINE: BIN, TRMWO_TEST_MIXER: "1" } });
  // ffmpeg stands in for the phone. Like the phone's app it calls again when it is turned away (the engine waits a few seconds after a wrong key).
  const push = key => { const h = { dead: false, kill() { h.dead = true; try { h.p.kill("SIGKILL"); } catch {} } };
    const go = () => { if (h.dead) return; h.p = spawn("ffmpeg", ["-v", "error", "-re", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-g", "30",
      "-f", "flv", `rtmp://127.0.0.1:${port}/live/${key}`], { stdio: "ignore" }); h.p.on("exit", () => setTimeout(go, 1000)); };
    go(); return h; };
  const port = await freePort();
  let sender = null;
  const state = () => app.D(() => { const t = document.querySelector("#bmState"); return t ? { text: t.textContent, k: t.dataset.state } : null; });
  const until = async (k, secs) => { let s = null; for (let i = 0; i < secs * 2; i++) { s = await state(); if (s && s.k === k) return s; await wait(500); } return s; };
  try {
    for (let i = 0; i < 40; i++) { const st = await app.D(() => window.TRMWO_DEBUG.engine.state()); if (st.ready) break; await wait(500); }
    await app.D(() => document.getElementById("railAdd").click());
    await app.page.getByRole("button", { name: /Phone \(Blackmagic Camera\)/ }).first().click();
    await wait(500);
    const card = await app.D(() => ({ url: document.querySelector("#bmUrl")?.textContent || "", key: document.querySelector("#bmKey")?.value || "", port: document.querySelector("#bmPort")?.value,
      qr: (() => { const c = document.querySelector("#bmQr"); if (!c) return 0; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) dark++; return dark; })() }));
    R.ok("the card shows port 1936 and a stream key", card.port === "1936" && /^rs-[a-z0-9]{16}$/.test(card.key), JSON.stringify(card));
    R.ok("it shows the server address with the port", /rtmp:\/\/[^ ]+:1936\/live/.test(card.url), card.url);
    R.ok("it draws a QR code", card.qr > 300, String(card.qr));
    const saved = await app.D(() => JSON.parse(localStorage.getItem("smx:bmKey")));
    R.ok("the key is kept in the saved settings", saved === card.key, String(saved));
    R.ok("before starting, it says stopped", (await state()).k === "stopped", JSON.stringify(await state()));
    // use a free port for the test (1936 may be busy on a build machine) and a known key
    await app.D(p => { const e = document.querySelector("#bmPort"); e.value = p; e.dispatchEvent(new Event("change")); }, port);
    await app.D(() => { const e = document.querySelector("#bmKey"); e.value = "rs-testkey123"; e.dispatchEvent(new Event("change")); });
    await app.D(() => document.getElementById("bmGo").click());
    R.ok("after Start listening it says waiting for the phone", (await until("waiting", 10)).k === "waiting", JSON.stringify(await state()));

    sender = push("WRONGKEY"); const bad = await until("problem", 15); sender.kill("SIGKILL"); sender = null;
    R.ok("a wrong key is turned away, in plain words", bad && bad.k === "problem" && /wrong key/.test(bad.text), JSON.stringify(bad));

    sender = push("rs-testkey123");
    const on = await until("connected", 25);
    R.ok("the right key shows connected with the picture size", on && on.k === "connected" && /1280×720/.test(on.text), JSON.stringify(on));
    await wait(2500);
    const tile = await app.D(() => { const i = window.TRMWO_DEBUG.inputs.find(x => x.bmd); return i ? { w: i.el.videoWidth, h: i.el.videoHeight, type: i.type, gain: !!i.gain, akey: i.akey || "" } : null; });
    R.ok("the tile shows the engine's picture", tile && tile.w === 480 && tile.h === 270, JSON.stringify(tile));
    R.ok("the phone has no mixer channel (its sound stays off)", tile && !tile.gain && !tile.akey, JSON.stringify(tile));
    const mapped = await app.D(() => window.TRMWO_DEBUG.engine.state().map.filter(m => m.native).length);
    R.ok("the engine holds it as a native input", mapped === 1, String(mapped));

    sender.kill("SIGKILL"); sender = null;
    const off = await until("waiting", 20);
    R.ok("when the phone stops it goes back to waiting", off && off.k === "waiting" && /stopped sending/.test(off.text), JSON.stringify(off));

    await app.D(() => document.getElementById("bmGo").click());
    R.ok("Stop listening says stopped and removes the input", (await until("stopped", 5)).k === "stopped" && await app.D(() => !window.TRMWO_DEBUG.inputs.some(x => x.bmd)));
  } finally { if (sender) sender.kill("SIGKILL"); await app.close(); }
};
