// One overlay per spot: the newest overlay in the lower area shows, the one it covers waits, and comes back when the newer one goes off.
// Overlays in different spots (top bar, lower area) still show together; the switch in Overlays → Position turns the rule off.
exports.minutes = 3;
exports.run = async (R, { startApp, fakeCameras, wait }) => {
  const app = await startApp();
  try {
    await fakeCameras(app, [["Camera 1", 20]]); await wait(1500);
    const D = (fn, a) => app.D(fn, a);
    await D(() => window.TRMWO_DEBUG.setMinisters([{ id: "mA", name: "Pastor Ade Bello", role: "Now ministering", sub: "Senior Pastor", style: 0 }]));
    await D(() => window.TRMWO_DEBUG.cutTo(window.__ids["Camera 1"])); await wait(800);
    // the program's overlays drawn on a clear 1280×720 sheet: how many pixels are covered in the top half and in the bottom half
    const cov = () => D(() => { const W = 1280, H = 720, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
      window.TRMWO_DEBUG.drawOverlays(x, W, H); const d = x.getImageData(0, 0, W, H).data; let top = 0, low = 0;
      for (let y = 0; y < H; y += 2) for (let xx = 0; xx < W; xx += 2) if (d[(y * W + xx) * 4 + 3] > 40) { if (y < H / 2) top++; else low++; }
      return { top, low, lt: window.TRMWO_DEBUG.OV.lt.on, tp: window.TRMWO_DEBUG.OV.tp.on }; });
    const settle = async () => { for (let i = 0; i < 4; i++) { await cov(); await wait(450); } return cov(); };
    await D(() => { window.TRMWO_DEBUG.PV.add("lt"); }); await wait(300); await D(() => window.TRMWO_DEBUG.pvTake()); const a = await settle();
    R.ok("Now ministering is on the program (lower area)", a.lt && a.low > 800 && a.top < 50, JSON.stringify(a));
    // the Topic's automatic spot is the top left: a different spot from the lower third, so they show together
    await D(() => window.TRMWO_DEBUG.toggleOv("tp")); const d = await settle();
    R.ok("Topic (top left) and Now ministering (lower area) show together", d.lt && d.tp && d.top > 200 && Math.abs(d.low - a.low) < a.low * 0.1, JSON.stringify([a, d]));
    // the Topic moved to the lower area (Overlays → Topic → spot): it takes the spot over from the lower third
    await D(() => { window.TRMWO_DEBUG.OVC.tp.spot = 7; }); const b = await settle();
    R.ok("Topic put in the lower area: only the newest one (Topic) is drawn there", b.lt && b.tp && b.top < 50 && b.low > 200 && b.low < a.low * 0.8, JSON.stringify([a, b]));
    const btn = await D(() => ({ lt: document.querySelector("#btnLT").classList.contains("wait"), tp: document.querySelector("#btnTP").classList.contains("wait") }));
    R.ok("the button of the one waiting shows 'waiting'", btn.lt && !btn.tp, JSON.stringify(btn));
    await D(() => window.TRMWO_DEBUG.toggleOv("tp")); const c = await settle();
    R.ok("Topic switched off: Now ministering comes back by itself", c.lt && !c.tp && Math.abs(c.low - a.low) < a.low * 0.1, JSON.stringify([a, c]));
    // the giving lower third is in the lower area too: it takes the spot, and the lower third comes back when it goes
    await D(() => { window.TRMWO_GIVE.cfg().accts = [{ bank: "Test Bank", num: "0123456789", name: "TRMWO" }]; window.TRMWO_GIVE.toggle("lower"); });
    const g1 = await settle();
    R.ok("Giving (lower third) on: Now ministering waits", g1.lt && g1.low > 200 && g1.low !== a.low && (await D(() => document.querySelector("#btnLT").classList.contains("wait"))), JSON.stringify([a, g1]));
    await D(() => window.TRMWO_GIVE.toggle("lower")); await wait(900); const g2 = await settle();
    R.ok("Giving off: Now ministering is back", Math.abs(g2.low - a.low) < a.low * 0.1, JSON.stringify([a, g2]));
    // the switch turns the rule off: both draw on top of each other again
    await D(() => { document.querySelector("#ovOne").click(); window.TRMWO_DEBUG.toggleOv("tp"); }); const e = await settle();
    R.ok("with the switch off, both are drawn again", e.lt && e.tp && e.low > b.low * 1.1, JSON.stringify([b, e]));
    await D(() => { window.TRMWO_DEBUG.toggleOv("tp"); window.TRMWO_DEBUG.OVC.tp.spot = -1; document.querySelector("#ovOne").click(); });
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
