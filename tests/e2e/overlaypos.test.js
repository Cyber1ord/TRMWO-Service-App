// A lower third or topic that has been moved or made bigger (Overlays → Layout) must sit in the same place on the Preview and on the program.
// The middle an overlay turns around used to be remembered in pixels, and the program is drawn at several sizes, so a smaller drawing
// left a middle that put the program's copy in the wrong place (about 8 % of the picture too high).
exports.minutes = 3;
exports.run = async (R, { startApp, fakeCameras, wait }) => {
  const app = await startApp();
  try {
    await fakeCameras(app, [["Camera 1", 20]]); await wait(1500);
    const D = (fn, a) => app.D(fn, a);
    await D(() => window.TRMWO_DEBUG.setMinisters([{ id: "mA", name: "Pastor Ade Bello", role: "Now ministering", sub: "Senior Pastor", style: 0 }]));
    await D(() => window.TRMWO_DEBUG.cutTo(window.__ids["Camera 1"])); await wait(1000);
    // the box an overlay covers, in 1280×720 terms (the Preview is drawn at 640×360, as the app draws it)
    const bb = kind => D(k => { const W = k === "pv" ? 640 : 1280, H = k === "pv" ? 360 : 720, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
      if (k === "pv") window.TRMWO_DEBUG.drawPreviewOverlays(x, W, H, performance.now()); else window.TRMWO_DEBUG.drawOverlays(x, W, H);
      const d = x.getImageData(0, 0, W, H).data; let y0 = H, y1 = -1, x0 = W, x1 = -1;
      for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) if (d[(y * W + xx) * 4 + 3] > 30) { if (y < y0) y0 = y; if (y > y1) y1 = y; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; }
      const m = k === "pv" ? 2 : 1; return { x0: x0 * m, x1: x1 * m, y0: y0 * m, y1: y1 * m }; }, kind);
    const same = (a, b) => ["x0", "x1", "y0", "y1"].every(k => Math.abs(a[k] - b[k]) < 14);
    await D(() => { const L = window.TRMWO_DEBUG.LAYD; L.lt = { ...L.lt, dx: 0.12, dy: -0.15, scale: 1.2 }; L.tp = { ...L.tp, dx: -0.1, dy: 0.1, scale: 1.1 }; });
    const round = async (keys, name) => {
      await D(ks => { window.TRMWO_DEBUG.PV.clear(); for (const k of ks) window.TRMWO_DEBUG.PV.add(k); }, keys); await wait(1600);
      for (let i = 0; i < 5; i++) { await bb("pv"); await wait(120); }
      const pv = await bb("pv");
      await D(() => window.TRMWO_DEBUG.pvTake()); await wait(1800);
      for (let i = 0; i < 5; i++) { await bb("pg"); await wait(120); }
      const pg = await bb("pg");
      R.ok(name + " (moved and enlarged): same place on Preview and program", same(pv, pg), JSON.stringify([pv, pg]));
    };
    await round(["lt", "tp"], "Now ministering and Topic");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
