// The Christmas package: one master switch (Shift+X) for snow, string lights, a red and gold frame, a countdown, a lyrics glow and a title card.
exports.minutes = 3;
exports.run = async (R, { startApp, fakeCameras, wait }) => {
  const app = await startApp();
  try {
    await fakeCameras(app, [["Camera 1", 20]]); await wait(1500);
    const D = (fn, a) => app.D(fn, a);
    await D(() => window.TRMWO_DEBUG.cutTo(window.__ids["Camera 1"])); await wait(800);
    const sheet = () => D(() => { const W = 1280, H = 720, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
      window.TRMWO_DEBUG.drawOverlays(x, W, H); const d = x.getImageData(0, 0, W, H).data; let n = 0, sum = 0, edge = 0, topR = 0;
      for (let y = 0; y < H; y += 2) for (let xx = 0; xx < W; xx += 2) { const a = d[(y * W + xx) * 4 + 3]; if (a > 40) { n++; sum += (y * 7 + xx) % 1013; } }
      for (let xx = 0; xx < W; xx += 2) if (d[(30 * W + xx) * 4 + 3] > 40) edge++;                     // the frame's top line (gold)
      for (let y = 4; y < 130; y += 2) for (let xx = 700; xx < W - 40; xx += 2) if (d[(y * W + xx) * 4 + 3] > 40) topR++;   // countdown, top right
      return { n, sum, edge, topR }; });
    const ui = await D(() => ({ tab: !!document.querySelector('.subtabs [data-ov="christmas"]'), pane: !!document.querySelector('[data-ovp="christmas"] #xmMaster'), api: !!window.TRMWO_XM, on: window.TRMWO_XM.state().on }));
    R.ok("the Christmas tab, master switch and controls exist; it starts off", ui.tab && ui.pane && ui.api && !ui.on, JSON.stringify(ui));
    const off = await sheet();
    R.ok("off: nothing is drawn", off.n === 0, JSON.stringify(off));
    await app.page.keyboard.press("Shift+X"); await wait(1500);
    const st = await D(() => window.TRMWO_XM.state());
    R.ok("Shift+X switches the package on", st.on === true, JSON.stringify(st));
    const a = await sheet(); await wait(400); const b = await sheet();
    R.ok("on: the frame, lights, snow and countdown are drawn", a.n > 2500 && a.edge > 100, JSON.stringify(a));
    R.ok("on: the snow moves between two pictures", a.sum !== b.sum, JSON.stringify([a.sum, b.sum]));
    R.ok("on: the countdown (or Merry Christmas) is top right", a.topR > 60, JSON.stringify(a));
    await D(() => { window.TRMWO_XM.set("snow", false); window.TRMWO_XM.set("lights", false); window.TRMWO_XM.set("count", false); }); await wait(300);
    const c = await sheet(), c2 = await (async () => { await wait(300); return sheet(); })();
    R.ok("each effect has its own switch: only the frame is left, and it stands still", c.n > 2000 && c.n < a.n * 0.8 && c.sum === c2.sum, JSON.stringify([a, c, c2]));
    await D(() => { window.TRMWO_XM.set("frame", false); window.TRMWO_XM.card(); }); await wait(900);
    const d = await sheet();
    R.ok("the 'Merry Christmas' card shows on its own", d.n > 4000, JSON.stringify(d));
    await wait(5200); const e = await sheet();
    R.ok("…and goes away after 5 seconds", e.n === 0, JSON.stringify(e));
    await D(() => { for (const k of ["snow", "lights", "frame", "count"]) window.TRMWO_XM.set(k, true); }); await app.page.keyboard.press("Shift+X"); await wait(1500);
    const f = await sheet();
    R.ok("Shift+X again fades everything out", f.n === 0, JSON.stringify(f));
    // style 7 for Now ministering: drawn like the gold one, with a deep red bar and gold accent
    await D(() => window.TRMWO_DEBUG.setMinisters([{ id: "mX", name: "Pastor Ade Bello", role: "Now ministering", sub: "Senior Pastor", style: 7 }]));
    await D(() => { window.TRMWO_DEBUG.PV.add("lt"); }); await wait(300); await D(() => window.TRMWO_DEBUG.pvTake()); await wait(1800);
    const col = await D(() => { const W = 1280, H = 720, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
      window.TRMWO_DEBUG.drawOverlays(x, W, H); const d = x.getImageData(0, 0, W, H).data; let red = 0, gold = 0;
      for (let i = 0; i < d.length; i += 16) { const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3]; if (a > 200 && r > 90 && r < 150 && g < 45 && b < 60) red++; if (a > 200 && r > 190 && g > 140 && g < 190 && b < 110) gold++; }
      return { red, gold }; });
    R.ok("'Christmas red and gold' (style 7) draws a red bar with gold", col.red > 300 && col.gold > 20, JSON.stringify(col));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
