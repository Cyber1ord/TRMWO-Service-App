// The window is out of sight: the stream must keep its full rate.
// Windows gives a minimised window of the installed app about one refresh a second, while the window still calls itself visible (the app is told
// never to slow down). RS drew its picture with that refresh, so the stream fell to one picture a second, and the sound, which ffmpeg keeps in step
// with the picture, left in one-second lumps (23 December 2026, 11:41). Here the refresh is slowed the same way while a real stream runs, and what
// the platform receives is counted. Then the window is hidden and shown a few times: the refresh loop must not pile up.
// And the other way round: a busy computer with the window in front also gets its refreshes late. The timer must stay out then, or it adds work at the worst
// moment (found by the faces test on a slow build server, 23 December 2026: Autopilot heard the speaker 13 seconds late).
exports.minutes = 4;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
/* the times of the new pictures received (an encoder that sends a fixed 30 a second repeats pictures to fill in; repeats are left out) */
function newPictures(file) { const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "info", "-i", file, "-an", "-vf", "mpdecimate=hi=64*2:lo=64:frac=0.05,showinfo", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 256e6 });
  return (r.stderr || "").split("\n").map(l => (l.match(/pts_time:([\d.]+)/) || [])[1]).filter(Boolean).map(Number); }
/* runs in the page before the app: the refresh can be slowed to about one a second (window.__slow), and the window can be made to call itself hidden
   (window.__hide). As in a real browser, a refresh that was booked before the window was hidden is kept, and comes when it is shown again. */
function refreshSwitch() {
  const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window), waiting = new Map(), booked = new Map(); let id = 0;
  const mine = new Set(); window.__slow = false; window.__hid = false; window.__loops = () => mine.size;   // how many refreshes the drawing loop has booked at this moment
  window.requestAnimationFrame = f => { const k = ++id, cb = f.name === "rafTick" ? ts => { mine.delete(k); f(ts); } : f; if (f.name === "rafTick") mine.add(k);
    if (window.__slow || window.__hid) waiting.set(k, cb); else booked.set(k, raf(ts => { booked.delete(k); if (window.__hid) waiting.set(k, cb); else cb(ts); }));
    return k; };
  window.cancelAnimationFrame = k => { waiting.delete(k); mine.delete(k); if (booked.has(k)) { caf(booked.get(k)); booked.delete(k); } };
  const slowOnes = () => { if (window.__hid) { setTimeout(slowOnes, 200); return; } const all = [...waiting.values()]; waiting.clear(); const ts = performance.now(); for (const cb of all) try { cb(ts); } catch (e) { console.error(e); } setTimeout(slowOnes, window.__pace); };
  window.__pace = 1250; setTimeout(slowOnes, window.__pace);
  Object.defineProperty(document, "hidden", { configurable: true, get: () => window.__hid });
  window.__hide = on => { window.__hid = on; document.dispatchEvent(new Event("visibilitychange")); };
}
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-sight-")), tone = toneWav(path.join(dir, "tone.wav")), port = await freePort(), out = path.join(dir, "o.flv");
  const sink = rtmpSink(port, out);
  const app = await startApp({ init: refreshSwitch, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  const held = () => (app.log().match(/held up for/g) || []).length;
  try {
    // a camera whose own picture does not depend on the refresh (like a real one)
    await app.D(async () => {
      const c = document.createElement("canvas"); c.width = 640; c.height = 360; const g = c.getContext("2d"); let n = 0;
      setInterval(() => { n++; g.fillStyle = "#123a5a"; g.fillRect(0, 0, 640, 360); g.fillStyle = "#ffd34d"; g.fillRect((n * 23) % 560, 60, 80, 120); g.fillStyle = "#fff"; g.font = "700 90px sans-serif"; g.fillText(String(n), 60, 320); }, 1000 / 30);
      const st = c.captureStream(30), v = document.createElement("video"); v.muted = true; v.srcObject = st; await v.play();
      const i = window.TRMWO_DEBUG.addInput({ type: "camera", name: "Cam", el: v, stream: st }); window.TRMWO_DEBUG.cutTo(i.id);
    });
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    await app.D(() => { const s = document.getElementById("micSel"); if (!s) return; const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await wait(1500);
    await app.D(port => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true); }, port);
    const t0 = Date.now(), at = () => (Date.now() - t0) / 1000; await app.D(() => window.TRMWO_DEBUG.goLive());
    let liveOk = false; for (let i = 0; i < 30 && !liveOk; i++) { await wait(1000); liveOk = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live", liveOk);
    const liveAt = at(); await wait(9000);
    const pill = () => app.D(() => +((document.querySelector("#perfPill") || {}).textContent || "").replace(/\D/g, "")), can = Math.min(30, Math.max(await pill(), await wait(1100).then(pill)));   // what this computer manages with the window in front
    const heldBefore = held(), slowFrom = at(); await app.D(() => { window.__slow = true; });
    await wait(14000);
    const st = await app.D(() => ({ hidden: document.hidden, fps: +((document.querySelector("#perfPill") || {}).textContent || "").replace(/\D/g, "") })), slowTo = at(), heldSlow = held() - heldBefore;
    R.ok("the window still calls itself visible (as a minimised one does on Windows)", st.hidden === false);
    await app.D(() => { window.__slow = false; }); await wait(9000); const backTo = at(), warnedBefore = /giving only/.test(app.log());
    // now the timer fails too (its calls look too old), so the picture really is slow: the log must say so, not call it steady
    await app.D(() => { window.__now = Date.now; Date.now = () => window.__now() + 60000; window.__slow = true; });
    let warned = 0; const w0 = Date.now(); for (let i = 0; i < 44; i++) { await wait(500); if (!warned && /The app is giving only [\d.]+ pictures a second instead of 30/.test(app.log())) warned = (Date.now() - w0) / 1000; }
    const shown = await app.D(() => (document.getElementById("streamStats") || {}).textContent || "");
    await app.D(() => { Date.now = window.__now; window.__slow = false; }); await wait(9000); const stopAt = at();
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(5000);
    for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(800);
    // what the platform received. Its clock starts when the stream does, up to a few seconds after the button: each part is measured well inside its own stretch.
    const vt = newPictures(out), rate = (a, b) => vt.filter(t => t >= a && t < b).length / (b - a), end = vt.length ? vt[vt.length - 1] : 0, shift = Math.max(0, stopAt - end);
    const normal = rate(2, slowFrom - shift - 2), slowed = rate(slowFrom - shift + 3, slowTo - shift - 2), after = rate(slowTo - shift + 3, backTo - shift - 1);
    R.note(`new pictures a second received: before ${normal.toFixed(1)}, with one refresh a second ${slowed.toFixed(1)}, afterwards ${after.toFixed(1)} · the app drew ${st.fps} a second · "held up" lines: ${heldSlow}`);
    R.ok("the platform keeps getting the full number of pictures", slowed > normal * 0.8 && normal > 15, `${slowed.toFixed(1)} against ${normal.toFixed(1)}`);
    R.ok("…the app keeps drawing at its full rate (output windows are drawn by the same loop)", st.fps >= can * 0.8 && st.fps <= 36, st.fps + " a second, " + can + " with the window in front");
    R.ok("…and the sound is not held up", heldSlow === 0, heldSlow + " times");
    R.ok("the full rate afterwards too", after > normal * 0.8, `${after.toFixed(1)} against ${normal.toFixed(1)}`);
    const lines = app.log().split("\n").filter(l => /Stream health: \d+p/.test(l)).map(l => (l.match(/picture from the app: ([^|]*)/) || [])[1]);
    R.note("half-minute lines in the log: " + lines.join(" · "));
    R.ok("the log gives the real number of pictures", lines.some(l => /^(2[1-9]|3[0-3]) a second/.test(l)) && !warnedBefore, lines.join(" · "));
    R.ok("a slow picture is warned about within 15 seconds", warned > 0 && warned < 15, warned ? warned.toFixed(1) + " s" : "no warning");
    R.ok("…and shown in the app", /giving only/.test(shown), shown.split("\n").slice(-2).join(" / "));
    R.ok("…the half-minute line calls it what it is", lines.some(l => /ONLY [\d.]+ a second \(30 expected\)/.test(l)), lines.join(" · "));
    R.ok("…and it says when the picture is back", /The app's picture is back to \d+ a second/.test(app.log()));
    // hidden and shown again three times: one refresh loop, not four, and drawing goes on while hidden
    let hiddenFps = 0;
    for (let k = 0; k < 3; k++) { await app.D(() => window.__hide(true)); await wait(k ? 400 : 2600); if (!k) hiddenFps = await app.D(() => +document.querySelector("#perfPill").textContent.replace(/\D/g, "")); await app.D(() => window.__hide(false)); await wait(1700); }
    const loops = await app.D(() => window.__loops());
    R.ok("a hidden window (a browser tab) keeps drawing", hiddenFps >= can * 0.8, hiddenFps + " a second, " + can + " with the window in front");
    R.ok("hiding and showing the window does not pile up refresh loops", loops === 1, loops + " loops");
    await app.D(() => { const o = window.TRMWO_ENG_BASE; window.__draws = []; window.TRMWO_ENG_BASE = (...a) => { window.__draws.push(performance.now()); return o && o(...a); }; });   // called once for every drawing
    // a busy computer, the window in front: a refresh only every 0.4 s. Nothing may be drawn in between (as before 1.62.1)
    const drawn = async (ms, pace, unseen) => { await app.D(([pace, unseen]) => { window.__pace = pace; window.__slow = true; if (window.TRMWO_unseen) window.TRMWO_unseen(unseen); }, [pace, unseen]); await wait(2500);
      await app.D(() => { window.__draws = []; }); await wait(ms); const n = await app.D(() => window.__draws.length); return n / (ms / 1000); };
    const busy = await drawn(4000, 400, false); R.ok("a busy computer with late refreshes gets no extra drawing", busy > 1.5 && busy < 3.2, busy.toFixed(1) + " drawings a second for 2.5 refreshes");
    // the desktop program says that its window was minimised: the timer takes over at once
    await app.D(() => { window.__slow = false; window.TRMWO_unseen && window.TRMWO_unseen(false); }); await wait(1500);
    const hole = await app.D(async () => { window.__draws = []; window.__pace = 1000; window.TRMWO_unseen && window.TRMWO_unseen(true); window.__slow = true; await new Promise(r => setTimeout(r, 3000)); let g = 0; const d = window.__draws; for (let i = 1; i < d.length; i++) g = Math.max(g, d[i] - d[i - 1]); return g; });
    R.ok("minimised (the desktop program says so): no pause in the drawing longer than 0.45 s", hole > 0 && hole < 450, Math.round(hole) + " ms");
    await app.D(() => { window.__slow = false; window.TRMWO_unseen && window.TRMWO_unseen(false); }); await wait(1500); await app.D(() => { window.__draws = []; }); await wait(3000);
    const fine = (await app.D(() => window.__draws.length)) / 3; R.ok("back in front: the normal rate, not more", fine > can * 0.8 && fine < 33, fine.toFixed(1) + " a second");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { sink.stop(); await app.close(); if (process.env.TRMWO_KEEP) R.note("kept: " + dir); else try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
