// The quality plan (one row of buttons that sets YouTube and Facebook separately, the main picture following the highest of them) and the
// sound-slip counting: the Sound lock switch and its status line, the System board rows, and the helper's line for the page's Sound lock lines.
exports.minutes = 4;
exports.run = async (R, { startApp, wait, rtmpSink, freePort, hasFfmpeg }) => {
  const os = require("os"), fs = require("fs"), path = require("path"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-qplan-"));
  const line = path.join(dir, "line.json"); fs.writeFileSync(line, JSON.stringify({ mbps: 50 }));   // the internet speed is given, not measured: the build server's own line reads anything from 1.6 to 330 Mbps, and a low reading lowers the quality at the start
  const app = await startApp({ env: { TRMWO_AQ_TEST_FILE: line }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions: ["microphone", "camera"] });
  try {
    const D = (fn, a) => app.D(fn, a);
    const st = () => D(() => ({ yt: document.getElementById("dYtQ").value, fb: document.getElementById("dFbQ").value, res: document.getElementById("streamRes").value,
      pgmH: window.TRMWO_DEBUG.pgm ? window.TRMWO_DEBUG.pgm.height : null, on: [...document.querySelectorAll("#qplanRow button.on")].map(b => b.dataset.plan), hint: document.getElementById("qplanHint").textContent }));
    const click = id => D(id => document.querySelector(`#qplanRow [data-plan=${id}]`).click(), id);
    const ui = await D(() => ({ btns: [...document.querySelectorAll("#qplanRow button[data-plan]")].map(b => b.dataset.plan), hint: !!document.getElementById("qplanHint"),
      yt: [...document.getElementById("dYtQ").options].map(o => o.value), fb: [...document.getElementById("dFbQ").options].map(o => o.value) }));
    R.ok("four plan buttons: YouTube 1080p + Facebook 720p, Both 720p, Both 1080p, My own", ["ytfb", "b720", "b1080", "own"].every(x => ui.btns.includes(x)) && ui.btns.length === 4, JSON.stringify(ui.btns));
    R.ok("every destination offers the new steps (1080p 3.5 Mbps, 720p 2 Mbps, 480p 1 Mbps) and the old ones", ["1080:3500", "720:2000", "480:1000", "1080:6000", "720:4000", "480:1500"].every(v => ui.yt.includes(v) && ui.fb.includes(v)), JSON.stringify([ui.yt, ui.fb]));
    // nothing changes at start-up
    const s0 = await st(); R.ok("nothing is changed for you at start-up", s0.res === "1920x1080", JSON.stringify(s0));

    await D(() => { for (const id of ["dYtOn", "dFbOn"]) { const c = document.getElementById(id); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); } }); await wait(300);
    await click("b720"); await wait(800);
    const a = await st();
    R.ok("Both 720p: both destinations 720p and the main picture is 720p", a.yt === "720:2500" && a.fb === "720:2500" && a.res === "1280x720" && a.pgmH === 720 && a.on.join() === "b720", JSON.stringify(a));
    await click("ytfb"); await wait(800);
    const b = await st();
    R.ok("YouTube 1080p + Facebook 720p: the main picture goes to 1080p so YouTube can really be 1080p", b.yt === "1080:3000" && b.fb === "720:2000" && b.res === "1920x1080" && b.pgmH === 1080 && b.on.join() === "ytfb", JSON.stringify(b));
    R.ok("the hint says the main picture is 1080p, Facebook gets a smaller copy and the upload needed is about 5.4 Mbps", /Main picture: 1080p/.test(b.hint) && /Facebook gets a smaller copy/.test(b.hint) && /5\.4 Mbps/.test(b.hint), b.hint);
    await click("b1080"); await wait(800);
    await D(() => localStorage.setItem("smx:lastSent", JSON.stringify({ k: 5300, at: Date.now() }))); await click("ytfb"); await wait(500);
    const b2 = await st(); R.ok("the hint compares the plan with what the last stream sent, and warns when there is no room", /Your last stream \(.+\) sent about 5\.3 Mbps/.test(b2.hint) && /try it on a test stream/.test(b2.hint), b2.hint);
    await click("b1080"); await wait(800);
    const c = await st(); R.ok("Both 1080p: 1080p each, about 9.4 Mbps needed", c.yt === "1080:4500" && c.fb === "1080:4500" && c.res === "1920x1080" && /9\.4 Mbps/.test(c.hint), JSON.stringify(c));
    await click("own"); await wait(300);
    const d = await st(); R.ok("My own changes nothing and is the one lit", d.yt === c.yt && d.fb === c.fb && d.res === c.res && d.on.join() === "own", JSON.stringify(d));

    // by hand: the main picture is raised to the highest ticked destination (at the same height, the higher bitrate), never lowered
    const pick = o => D(o => { for (const [id, v] of Object.entries(o)) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); } }, o);
    const kbps = () => D(() => { const q = document.getElementById("streamQ").value; return q === "custom" ? +document.getElementById("streamKbps").value : +q; });
    await pick({ dYtQ: "480:1000", dFbQ: "720:2000" }); await wait(800);
    const e = await st(); R.ok("picking lower qualities by hand does not lower the main picture (the recording uses it)", e.res === "1920x1080" && e.on.join() === "own" && /YouTube and Facebook get a smaller copy/.test(e.hint), JSON.stringify(e));
    await click("b720"); await wait(500); await pick({ dYtQ: "1080:3500" }); await wait(800);
    const e2 = await st(); R.ok("picking YouTube 1080p by hand raises the main picture from 720p to 1080p", e2.res === "1920x1080" && e2.pgmH === 1080 && (await kbps()) === 3500, JSON.stringify(e2));
    await pick({ dYtQ: "1080:3000", dFbQ: "1080:4500" }); await wait(500); const k1 = await kbps();
    R.ok("same height, different bitrates: the main bitrate is the higher one, so neither is cut", k1 === 4500, "main " + k1);
    await pick({ dYtQ: "720:2500", dFbQ: "" }); await pick({ dYtQ: "480:1000" }); const r0 = (await st()).res; await pick({ dYtQ: r0 === "1920x1080" ? "720:2500" : "1080:3000" }); await wait(400);
    const f = await st(); R.ok("a ticked destination on 'Same as the main quality': the main picture is not changed behind its back", f.res === r0, JSON.stringify([r0, f]));
    // a destination set above the main picture is said plainly (it used to be sent lower without a word)
    await pick({ streamRes: "1280x720", dYtQ: "1080:3000" }); await wait(300);
    const g = await st(); R.ok("a destination set higher than the main picture gets a warning", /YouTube is set higher than the main picture, so only 720p is sent/.test(g.hint), g.hint);

    // the choices are still there after the app starts again (the new steps too)
    await click("ytfb"); await wait(800); await app.page.reload(); await wait(7000);
    const h = await st(); R.ok("after the app starts again the plan is still YouTube 1080p + Facebook 720p, main picture 1080p", h.yt === "1080:3000" && h.fb === "720:2000" && h.res === "1920x1080" && h.on.join() === "ytfb" && (await kbps()) === 3000, JSON.stringify(h));

    // live: the plan can't be changed, YouTube gets 1080p and Facebook 720p, and the sound sent to each is watched
    if (hasFfmpeg()) {
      const pA = await freePort(), pB = await freePort(), fA = path.join(dir, "yt.flv"), fB = path.join(dir, "fb.flv"), A = rtmpSink(pA, fA), B = rtmpSink(pB, fB);
      try {
        await D(([a, b]) => { const set = (id, v) => { const e = document.getElementById(id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
          set("dYtUrl", "rtmp://127.0.0.1:" + a + "/live"); set("dYtKey", "k"); set("dFbUrl", "rtmp://127.0.0.1:" + b + "/live"); set("dFbKey", "k"); set("dYtOn", true); set("dFbOn", true); window.TRMWO_DEBUG.goLive(); }, [pA, pB]);
        let on = false; for (let i = 0; i < 30 && !on; i++) { await wait(1000); on = await D(() => /LIVE/.test(document.getElementById("livePill").textContent)); }
        await wait(16000);
        await click("b720"); await wait(500); const l = await st();
        R.ok("while live a plan button changes nothing", on && l.yt === "1080:3000" && l.fb === "720:2000" && l.res === "1920x1080", JSON.stringify(l));
        await D(() => document.getElementById("dlgSys").showModal()); await wait(3000);
        const rows = await D(() => [...document.querySelectorAll("#sysList > *")].map(r => [r.querySelector(".k"), r.querySelector(".v"), r.querySelector(".n")].map(x => x ? x.textContent : "")));
        const yt = rows.find(r => r[0] === "Sound sent to YouTube"), sc = rows.find(r => r[0] === "Sound slips (sound card to stream)");
        R.ok("System monitor: the sound sent to YouTube is counted, with no holes", !!yt && (yt[1] === "unbroken" || /^0 holes/.test(yt[1])), JSON.stringify(yt));
        R.ok("System monitor: the sound card's slips are counted while live", !!sc && /slips?$/.test(sc[1]), JSON.stringify(sc));
        await D(() => document.getElementById("dlgSys").close()); await D(() => window.TRMWO_DEBUG.endLive()); await wait(7000);
      } finally { A.stop(); B.stop(); await wait(800); }
      const hgt = f => { const r = require("child_process").spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=height", "-of", "csv=p=0", f], { encoding: "utf8" }); return parseInt(r.stdout, 10); };
      R.ok("YouTube really received 1080p and Facebook 720p", hgt(fA) === 1080 && hgt(fB) === 720, hgt(fA) + " / " + hgt(fB));
    }

    // Sound lock switch, status line, system board, helper line
    const sl = await D(() => { const cb = document.getElementById("sndLockOn"), s = document.getElementById("sndLockStat"); return { cb: !!cb, off: !cb.checked, text: s.textContent, enabled: window.TRMWO_DEBUG.M_soundlock.enabled() }; });
    R.ok("Sound lock has a switch (off by default) and a status line that says slips cannot be counted while it is off", sl.cb && sl.off && !sl.enabled && /off/i.test(sl.text) && /cannot be counted/.test(sl.text), JSON.stringify(sl));
    await D(() => { const cb = document.getElementById("sndLockOn"); cb.checked = true; cb.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(2500);
    const sl2 = await D(() => ({ enabled: window.TRMWO_DEBUG.M_soundlock.enabled(), text: document.getElementById("sndLockStat").textContent, stored: localStorage.getItem("smx:sndLock") }));
    R.ok("ticking it turns the lock on (stored) and the status line says so", sl2.enabled && sl2.stored === "true" && /lock is on|Sound lock on/.test(sl2.text), JSON.stringify(sl2));
    await D(() => { const d = document.getElementById("dlgSys"); if (d && !d.open) d.showModal(); }); await wait(3200);
    const rows = await D(() => [...document.querySelectorAll("#sysList .k")].map(k => k.textContent));
    R.ok("the System monitor has a 'Sound slips' row", rows.some(x => /Sound slips \(sound inputs\)/.test(x)), JSON.stringify(rows.slice(0, 30)));
    await D(() => { const d = document.getElementById("dlgSys"); if (d && d.open) d.close(); });
    const pl = await D(async () => ({ ok: (await fetch("/pagelog", { method: "POST", headers: { "x-trmwo": "pagelog", "content-type": "application/json" }, body: JSON.stringify({ t: "Sound lock: test line" }) })).status,
      no: (await fetch("/pagelog", { method: "POST", body: "{}" })).status }));
    R.ok("the helper takes the page's Sound lock lines (204) and refuses a request without the app's header", pl.ok === 204 && pl.no !== 204, JSON.stringify(pl));
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
