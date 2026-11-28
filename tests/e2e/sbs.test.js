// Side by side: the camera in a box, the verse in a card, the Bible background behind both (left and right, four box styles).
// Page path: the program picture. Engine path: a see-through window for the engine's own camera, and the box position sent to the engine.
const fs = require("fs"), path = require("path");
const BIN = process.env.RS_ENGINE && fs.existsSync(process.env.RS_ENGINE) ? process.env.RS_ENGINE : "";

exports.run = async (R, { startApp, wait, fakeCameras }) => {
  const app = await startApp({ env: BIN ? { RS_ENGINE: BIN } : {} });
  try {
    await app.D(() => localStorage.setItem("smx:camGuard", "false"));
    const ids = await fakeCameras(app, [["Wide", 30]]);
    await wait(1500);
    await app.D(() => window.TRMWO_DEBUG.goLive());
    await wait(500);
    let shown = false;
    for (let i = 0; i < 20 && !shown; i++) { await wait(500); shown = await app.D(() => window.TRMWO_DEBUG.showRef({ bi: 42, c: 3, vs: 16, ve: 16 }, { direct: true })); }   // John 3:16
    R.ok("a verse is on the program", shown);
    const set = (id, v) => app.D(([i, x]) => { const e = document.getElementById(i); e.value = x; e.dispatchEvent(new Event("change", { bubbles: true })); }, [id, v]);
    R.ok("the box style and size settings exist", await app.D(() => !!document.getElementById("sbsStyle") && !!document.getElementById("sbsSize")));

    // the page's own picture (engine off for this drawing): where the camera box and the card are
    const probe = () => app.D(() => {
      const c = window.TRMWO_DEBUG.pgm, x = c.getContext("2d"), W = c.width, H = c.height;
      const lum = (fx, fy) => { const d = x.getImageData(Math.round(W * fx), Math.round(H * fy), 1, 1).data; return d[0] * .299 + d[1] * .587 + d[2] * .114; };
      return { W, H, camL: lum(.14, .5), cardL: lum(.62, .22), camR: lum(.86, .5), cardR: lum(.36, .22) };
    });
    await set("verseMode", "sbs"); await wait(2500);
    let p = await probe();
    R.ok("camera left: the camera shows in the box on the left, the dark card is on the right", p.camL > 60 && p.cardL < 60, JSON.stringify(p));
    await set("verseMode", "sbsr"); await wait(2500);
    p = await probe();
    R.ok("camera right: the box moves to the right and the card to the left", p.camR > 60 && p.cardR < 60, JSON.stringify(p));

    for (const st of ["card", "glass", "bar", "double"]) {
      await set("sbsStyle", st); await wait(600);
      const q = await probe();
      R.ok("style " + st + " draws (card and camera box are both there)", q.camR > 60 && q.cardR < 90 && app.errors.length === 0, JSON.stringify(q) + " " + app.errors.join("; "));
    }
    await set("sbsStyle", "card");
    const boxW = () => app.D(() => { const D = window.TRMWO_DEBUG, c = document.createElement("canvas"); c.width = 1920; c.height = 1080; window.TRMWO_ENGOVL = true; D.drawOverlays(c.getContext("2d"), 1920, 1080); window.TRMWO_ENGOVL = false; return window.TRMWO_SBS.box.w; });
    await set("sbsSize", "l"); await wait(800); const big = await boxW();
    await set("sbsSize", "s"); await wait(800); const small = await boxW();
    R.ok("a larger camera box takes more of the width than a small one (about 34% and 22%)", big > small + .08 && Math.abs(big - .34) < .02 && Math.abs(small - .22) < .02, JSON.stringify({ big, small }));
    await set("sbsSize", "m");

    // the engine's picture: the overlay has a see-through window where the engine's camera shows, and says where the box is
    await set("verseMode", "sbs"); await wait(2500);
    const ov = await app.D(() => {
      const D = window.TRMWO_DEBUG, c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const x = c.getContext("2d", { willReadFrequently: true });
      window.TRMWO_ENGOVL = true; D.drawOverlays(x, 1920, 1080); window.TRMWO_ENGOVL = false;
      const a = (px, py) => x.getImageData(px, py, 1, 1).data[3];
      const b = window.TRMWO_SBS;
      return { windowA: a(280, 540), cardA: a(1250, 250), bgA: a(900, 60), box: b && b.box, crop: b && b.crop, fresh: b ? performance.now() - b.t : 1e9 };
    });
    R.ok("engine overlay: the camera window is fully see-through", ov.windowA === 0, JSON.stringify(ov));
    R.ok("engine overlay: the card and the background are drawn around it", ov.cardA > 200 && ov.bgA > 200, JSON.stringify(ov));
    R.ok("the box position is published for the engine (left side, about 27% wide, cropped to its shape)", ov.box && Math.abs(ov.box.x - .011) < .01 && Math.abs(ov.box.w - .27) < .02 && ov.crop && ov.crop.cw < 1, JSON.stringify(ov));
    await set("verseMode", "sbsr"); await wait(800);
    const rb = await app.D(() => { const D = window.TRMWO_DEBUG, c = document.createElement("canvas"); c.width = 1920; c.height = 1080; window.TRMWO_ENGOVL = true; D.drawOverlays(c.getContext("2d"), 1920, 1080); window.TRMWO_ENGOVL = false; return window.TRMWO_SBS.box; });
    R.ok("camera right: the published box moves to the right side", rb.x > .6, JSON.stringify(rb));

    // with the real engine: the engine is told the box, and goes back to the full camera when the verse goes
    if (BIN) {
      await app.D(() => window.TRMWO_DEBUG.engine._testMap({ Wide: { kind: "lavfi", url: "testsrc2=size=1280x720:rate=30" } }));
      await app.D(id => window.TRMWO_DEBUG.cutTo(id), ids.Wide);
      let st = null; for (let i = 0; i < 40; i++) { await wait(500); st = await app.D(() => window.TRMWO_DEBUG.engine.state()); if (st.ready && st.map.some(m => m.native && !m.pending)) break; }
      R.ok("the engine starts (real engine checks follow)", !!(st && st.ready), st && st.status);
      await set("verseMode", "sbs"); await wait(3500);
      const sc = await app.D(() => window.TRMWO_DEBUG.engine.state().scene);
      R.ok("the engine's scene is the camera in the box (position and crop)", /"cw":0\.\d+/.test(sc) && /"fit":false/.test(sc) && /"x":0\.011/.test(sc), String(sc).slice(0, 200));
      await set("verseMode", "bar"); await wait(3500);
      const sc2 = await app.D(() => window.TRMWO_DEBUG.engine.state().scene);
      R.ok("when the verse goes back to the lower bar, the engine shows the full camera again", !/"cw"/.test(sc2) && !/"w":0\.27/.test(sc2), String(sc2).slice(0, 200));
    } else R.note("the engine is not built here (RS_ENGINE): the engine scene checks were skipped");
    R.ok("no errors in the page", app.errors.length === 0, app.errors.join("; "));
  } finally { await app.close(); }
};
