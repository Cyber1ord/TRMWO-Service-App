// The picture: work sharing (balance.js), overlays drawn once and reused (ovcache.js), the WebGL engine (glengine.js) drawing the
// same picture as the standard engine, transitions finishing with WebGL on, and the Automatic engine choice.
exports.minutes = 6;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp({ clearType: true }); const p = app.page;   // text drawn as on Windows, where overlay differences would show
  try {
    // ---- work sharing: small checks shrink the picture on the graphics chip; the balancer steps down and back up ----
    const tiny = await app.D(() => { const BL = window.TRMWO_BAL, B = BL.B, c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const g = c.getContext("2d");
      g.fillStyle = "#f00"; g.fillRect(0, 0, 1920, 540); g.fillStyle = "#00f"; g.fillRect(0, 540, 1920, 540); g.fillStyle = "#fff"; g.fillRect(0, 0, 480, 1080);
      const px = (d, x, y) => Array.from(d.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 3));
      const keep = B.tier; const out = { cpu: [px(BL.tiny(c, 32, 18), 20, 2), px(BL.tiny(c, 32, 18), 20, 15), px(BL.tiny(c, 32, 18), 2, 9)] };
      B.tier = "built-in"; B.gl = null; const d = BL.tiny(c, 32, 18); out.gl = [px(d, 20, 2), px(d, 20, 15), px(d, 2, 9)]; out.glUsed = !!B.gl; B.tier = keep; B.gl = null; return out; });
    const right = a => a[0][0] > 200 && a[0][2] < 50 && a[1][2] > 200 && a[1][0] < 50 && a[2].every(v => v > 200);
    R.ok("small picture check: right way up and colours right (processor)", right(tiny.cpu), JSON.stringify(tiny.cpu));
    R.ok("small picture check: right way up and colours right (graphics chip)", !tiny.glUsed || right(tiny.gl), JSON.stringify(tiny.gl));
    const lv = await app.D(() => { const BL = window.TRMWO_BAL, B = BL.B, keep = { lvl: B.lvl, tier: B.tier }, log = []; B.lvl = 0; B.hi = B.lo = 0; B.tier = "card";
      for (let s = 0; s < 14; s++) { BL.tick({ fps: 21, avg: 30, target: 30, cpu: 50 }); log.push(B.lvl); } for (let s = 0; s < 45; s++) { BL.tick({ fps: 30, avg: 4, target: 30, cpu: 30 }); log.push(B.lvl); }
      B.tier = keep.tier; B.lvl = keep.lvl; return log.join(""); });
    R.ok("balancer: steps down when frames run late, back up when calm", /^0+1+2+1+0+$/.test(lv), lv);
    // ---- the WebGL engine draws the same picture as the standard engine ----
    await app.D(async () => { const mk = async (name, w, h, hue) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
        const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, `hsl(${hue},60%,25%)`); gr.addColorStop(1, `hsl(${hue + 60},70%,65%)`); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.fillStyle = "#fff"; g.font = `bold ${h / 6}px sans-serif`; g.fillText(name, w * .1, h * .3); g.fillStyle = "#e33"; g.fillRect(w * .7, h * .6, w * .2, h * .3);
        const st = c.captureStream(30); (function d() { g.fillRect(0, 0, 1, 1); requestAnimationFrame(d); })(); const v = document.createElement("video"); v.muted = true; v.srcObject = st; await v.play();
        return window.TRMWO_DEBUG.addInput({ type: "camera", name, el: v, stream: st }); };
      window.__A = await mk("CAM A", 1920, 1080, 200); window.__B = await mk("CAM B", 1280, 720, 20); window.__C = await mk("CAM 4x3", 1024, 768, 120);
      window.__K = window.TRMWO_DEBUG.addInput({ type: "color", name: "Purple", color: "#5a2a8a" }); window.TRMWO_BAL.B.tier = "built-in"; });
    await wait(2000);
    const ids = await app.D(() => ({ A: window.__A.id, B: window.__B.id, C: window.__C.id, K: window.__K.id }));
    const cmp = () => app.D(() => { const D = window.TRMWO_DEBUG, G = window.TRMWO_GLE, c = document.getElementById("pgmCanvas"), x = c.getContext("2d");
      const run = on => { G.setMode(on ? "on" : "off"); D.drawBase(performance.now()); return x.getImageData(0, 0, c.width, c.height).data; };
      const a = run(false), b = run(true); let n = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 24) n++; }
      const st = G.state(); G.setMode("auto"); return { pct: 100 * n / (a.length / 4), active: st.active }; });
    const same = async label => { const r = await cmp(); R.ok(`WebGL = standard: ${label}`, r.active && r.pct <= 0.5, r.active ? r.pct.toFixed(2) + "% of pixels differ" : "WebGL did not run"); };
    const prog = id => app.D(id => { const D = window.TRMWO_DEBUG; D.tx.active = false; D.cutTo(id); }, id);
    const setF = (id, patch) => app.D(([id, patch]) => { const D = window.TRMWO_DEBUG, i = D.inputs.find(x => x.id === id); D.frameSet(i, patch); }, [id, patch]);
    await prog(ids.A); await wait(300); await same("camera 1080p");
    await prog(ids.C); await wait(300); await same("4:3 camera (black sides)");
    await prog(ids.K); await wait(300); await same("colour input");
    await prog(ids.A); await setF(ids.A, { zoom: 150, px: 20, py: -10 }); await wait(200); await same("zoom and move");
    await setF(ids.A, { zoom: 100, px: 0, py: 0, cl: 10, cr: 5, ct: 8 }); await same("crop");
    await setF(ids.A, { cl: 0, cr: 0, ct: 0, rot: 12 }); await same("turned 12°");
    await setF(ids.A, { rot: 0, vig: 40 }); await same("vignette (drawn by the standard code inside)"); await setF(ids.A, { vig: 0 });
    await app.D(id => { const i = window.TRMWO_DEBUG.inputs.find(x => x.id === id); i.orient = "mirror"; i._frame = undefined; }, ids.A); await same("mirrored");
    await app.D(id => { const i = window.TRMWO_DEBUG.inputs.find(x => x.id === id); i.orient = "normal"; window.TRMWO_DEBUG.gradeSet(i, { on: true, exp: .6, sat: 30, temp: 20 }); }, ids.A); await wait(300); await same("graded");
    await app.D(id => { const i = window.TRMWO_DEBUG.inputs.find(x => x.id === id); window.TRMWO_DEBUG.gradeSet(i, { on: false, exp: 0, sat: 0, temp: 0 }); }, ids.A);
    for (const ty of ["fade", "dip", "wipe", "wiperev", "vwipe", "barndoor", "slide", "sliderev", "vslide", "zoom", "crosszoom", "merge", "fly", "cube"]) {
      await app.D(([ty, a, b]) => { Object.assign(window.TRMWO_DEBUG.tx, { active: true, from: a, to: b, type: ty, manual: true, p: .4 }); }, [ty, ids.A, ids.C]); await same("transition " + ty); }
    await app.D(() => { window.TRMWO_DEBUG.tx.active = false; });
    // transitions finish by themselves with WebGL on (one the WebGL engine leaves to the standard engine too)
    await app.D(() => window.TRMWO_GLE.setMode("on")); await prog(ids.A); await wait(500);
    for (const ty of ["slide", "cube", "glass", "fade"]) {
      const r = await app.D(async ([ty, a, b]) => { const D = window.TRMWO_DEBUG, from = D.programId, to = from === a ? b : a;
        Object.assign(D.tx, { active: true, from, to, type: ty, manual: false, start: performance.now(), dur: 600, p: 0 }); await new Promise(r => setTimeout(r, 1500)); return !D.tx.active && D.programId === to; }, [ty, ids.A, ids.B]);
      R.ok(`transition "${ty}" finishes with WebGL on`, r); }
    // a computer with no working graphics chip never uses WebGL
    const ng = await app.D(() => { const B = window.TRMWO_BAL.B, keep = B.tier; B.tier = "none"; const r = window.TRMWO_DEBUG.drawBase(performance.now()); const st = window.TRMWO_GLE.state(); B.tier = keep; return st.using; });
    R.ok("no graphics chip: the standard engine draws even when WebGL is switched on", ng === "standard", ng);
    // Automatic measures once, off air, with a camera on the program
    await app.D(() => { localStorage.removeItem("smx:glAuto"); window.TRMWO_GLE.setMode("auto"); }); await prog(ids.A); await wait(7000);
    const au = await app.D(() => window.TRMWO_GLE.state().auto);
    R.ok("Automatic: measured both engines and chose one", !!(au && (au.pick === "on" || au.pick === "off") && au.std > 0), JSON.stringify(au));
    await app.D(() => { localStorage.removeItem("smx:glAuto"); window.TRMWO_DEBUG.live.state = "live"; }); await wait(7000);
    R.ok("Automatic: never measures while live", !(await app.D(() => window.TRMWO_GLE.state().auto)));
    await app.D(() => { window.TRMWO_DEBUG.live.state = "off"; });
    // ---- overlays drawn once and reused: the same pixels either way ----
    await app.D(() => { const G = window.TRMWO_GIVE, c = G.cfg(); Object.assign(c, { title: "Tithes and offerings", msg: "Give", accts: [{ bank: "GTBank", num: "0123456789", name: "The Revivalists" }], link: "https://example.org/give", cap: "Scan to give" }); });
    for (const mode of ["full", "lower"]) {
      await app.D(m => { const G = window.TRMWO_GIVE; G.G.mode = null; G.G.out = 0; G.toggle(m); window.TRMWO_PROOF.C.gate = false; }, mode); await wait(1500);
      const r = await app.D(async () => { const O = window.TRMWO_OVC, c = document.getElementById("pgmCanvas"), x = c.getContext("2d");
        const run = on => { O.setOn(on); for (let i = 0; i < 3; i++) { x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = "#345"; x.fillRect(0, 0, c.width, c.height); O.draw(x, c.width, c.height, k => window.TRMWO_DEBUG.drawOverlays(k, c.width, c.height)); } return x.getImageData(0, 0, c.width, c.height).data; };
        const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 2) n++; return n; };
        // a fair comparison: fonts loaded, and the overlay settled (two plain drawings the same), so only the cache can make a difference
        try { await document.fonts.ready; } catch {}
        let a = run(false), settled = false; for (let k = 0; k < 30; k++) { await new Promise(r => setTimeout(r, 150)); const a2 = run(false); if (diff(a, a2) === 0) { settled = true; break; } a = a2; }
        const h0 = O.stats().hits, b = run(true), n = diff(a, b), hits = O.stats().hits - h0;
        if (!n) return { n, hits, settled };
        // a difference: where it is, and the pictures (saved by the test as files, so the cause can be seen)
        const W = c.width, H = c.height; let x0 = W, y0 = H, x1 = -1, y1 = -1; const m = new Uint8ClampedArray(a.length);
        for (let i = 0, p = 0; i < a.length; i += 4, p++) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); m[i + 3] = 255;
          if (d > 2) { const X = p % W, Y = (p / W) | 0; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; m[i] = 255; m[i + 1] = m[i + 2] = Math.min(255, d * 4); } }
        const png = d => { const k = document.createElement("canvas"); k.width = W; k.height = H; k.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(d), W, H), 0, 0); return k.toDataURL("image/png"); };
        return { n, hits, settled, box: [x0, y0, x1, y1], st: O.stats(), img: { plain: png(a), cached: png(b), diff: png(m) } }; });
      if (r.img) { const fs = require("fs"), path = require("path"), dir = process.env.TRMWO_ART || require("os").tmpdir(); fs.mkdirSync(dir, { recursive: true });
        for (const [k, u] of Object.entries(r.img)) fs.writeFileSync(path.join(dir, `overlay-${mode}-${k}.png`), Buffer.from(u.split(",")[1], "base64"));
        R.note(`overlay ${mode}: differs inside x ${r.box[0]}–${r.box[2]}, y ${r.box[1]}–${r.box[3]}; cache ${JSON.stringify(r.st).slice(0, 200)}; pictures saved in ${dir}`); }
      R.ok(`overlay cache: giving screen (${mode}) looks exactly the same`, r.n === 0, r.n + " pixels differ" + (r.settled ? "" : " (the overlay never settled: it kept changing by itself)"));
      if (mode === "full") R.ok("overlay cache: the unchanged full-screen overlay is reused", r.hits >= 1, "reused " + r.hits + " times"); }
    await app.D(() => window.TRMWO_GIVE.hide());
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
