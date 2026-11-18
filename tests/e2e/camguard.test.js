// Camera guard: a program camera showing black, colour bars, flat blue (no signal) or a stopped picture is replaced within ~2 s by a
// working camera; a dark but real scene is never cut away from.
exports.minutes = 5;
exports.run = async (R, { startApp, fakeCameras, wait }) => {
  const app = await startApp(); const p = app.page;
  try {
    await fakeCameras(app, [["Camera 1", 20], ["Camera 2", 200], ["Camera 3", 120]]); await wait(1500);
    const on = await app.D(() => window.TRMWO_CG && (window.TRMWO_CG.on !== false));
    R.ok("camera guard is available", !!on);
    const pgm = () => app.D(() => Object.entries(window.__ids).find(([n, i]) => i === window.TRMWO_DEBUG.programId)?.[0] || "");
    const setPgm = (a, b) => app.D(([a, b]) => { const D = window.TRMWO_DEBUG; D.cutTo(window.__ids[a]); D.setPreview(window.__ids[b]); }, [a, b]);   // a on Program, b in Preview
    const pvw = () => app.D(() => Object.entries(window.__ids).find(([n, i]) => i === window.TRMWO_DEBUG.previewId)?.[0] || "");
    async function scenario(label, prog, prev, cam, mode, expect, maxMs = 4000) {
      await app.D(() => { for (const k in window.__mode) window.__mode[k] = "ok"; }); await setPgm(prog, prev); await wait(5000);
      const pv = await pvw(); if (pv !== prev) R.note(`(preview was ${pv}, not ${prev})`);
      const t0 = Date.now(); await app.D(([c, m]) => { window.__mode[c] = m; }, [cam, mode]);
      let now = prog; while (Date.now() - t0 < maxMs) { await wait(100); now = await pgm(); if (now !== prog) break; }
      const ms = Date.now() - t0;
      if (expect === "stay") R.ok(`${label}: stays on ${prog}`, now === prog, "cut to " + now);
      else R.ok(`${label}: cut to ${expect} in ${(ms / 1000).toFixed(1)} s`, now === expect && ms <= 3500, `program is ${now} after ${(ms / 1000).toFixed(1)} s`);
    }
    await scenario("black (NO SIGNAL)", "Camera 1", "Camera 2", "Camera 1", "black", "Camera 2");
    await scenario("colour bars", "Camera 2", "Camera 3", "Camera 2", "bars", "Camera 3");
    await scenario("flat blue (capture card, no signal)", "Camera 3", "Camera 1", "Camera 3", "blue", "Camera 1");
    await scenario("picture stopped moving", "Camera 1", "Camera 2", "Camera 1", "stop", "Camera 2");
    await scenario("a dark but real scene", "Camera 1", "Camera 2", "Camera 1", "dim", "stay", 5000);
    // preview is bad too: another working camera is used
    await app.D(() => { for (const k in window.__mode) window.__mode[k] = "ok"; }); await setPgm("Camera 1", "Camera 2"); await wait(4000);
    await app.D(() => { window.__mode["Camera 2"] = "bars"; }); await wait(1500);
    await app.D(() => { window.__mode["Camera 1"] = "black"; }); let now = "Camera 1"; const t0 = Date.now();
    while (Date.now() - t0 < 4000) { await wait(100); now = await pgm(); if (now !== "Camera 1") break; }
    R.ok("preview bad too: cut to the other working camera", now === "Camera 3", "program is " + now);
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
