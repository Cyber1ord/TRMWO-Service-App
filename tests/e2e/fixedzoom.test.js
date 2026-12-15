// Fixed zoom: Medium close-up / Close-up / Extreme close-up on a camera. It only makes the picture bigger around the middle:
// the middle stays put, the corners move in, the brightness is not changed, and nothing follows a person.
exports.minutes = 3;
exports.run = async (R, { startApp, fakeCameras, wait }) => {
  const app = await startApp();
  try {
    await fakeCameras(app, [["Camera 1", 20]]); await wait(1500);
    const D = (fn, a) => app.D(fn, a);
    await D(() => window.TRMWO_DEBUG.cutTo(window.__ids["Camera 1"])); await wait(1200);
    const grab = () => D(() => { const c = document.getElementById("pgmCanvas"), x = c.getContext("2d"), W = c.width, H = c.height;
      const px = (fx, fy) => Array.from(x.getImageData(Math.round(W * fx), Math.round(H * fy), 1, 1).data).slice(0, 3);
      const d = x.getImageData(Math.round(W * .4), Math.round(H * .4), Math.round(W * .2), Math.round(H * .2)).data; let L = 0, n = 0; for (let i = 0; i < d.length; i += 16) { L += d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722; n++; }
      return { mid: px(.5, .5), corner: px(.04, .04), L: L / n }; });
    const btn = await D(() => !!document.querySelector("#inputs .tile .fz"));
    R.ok("the camera has a zoom button", btn);
    const before = await grab();
    const sz = async k => { await D(() => { const t = document.querySelector("#inputs .tile .fz"); t.click(); }); await wait(200); await D(k => document.querySelector(`#fzPop [data-k="${k}"]`).click(), k); await wait(1800); return D(() => window.TRMWO_FZ.cfgOf(window.TRMWO_DEBUG.inputById(window.__ids["Camera 1"])).cur); };
    const m = await sz("m"), c = await sz("c"), x3 = await sz("x");
    R.ok("the three presets are 1.5×, 2× and 3×", m === 1.5 && c === 2 && x3 === 3, [m, c, x3].join(", "));
    const zoomed = await grab();
    const diff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    R.ok("zoomed in: the corner shows something else (the picture is bigger)", diff(zoomed.corner, before.corner) > 12, JSON.stringify([before.corner, zoomed.corner]));
    R.ok("zoomed in: the middle stays in the middle", diff(zoomed.mid, before.mid) < 40, JSON.stringify([before.mid, zoomed.mid]));
    R.ok("the picture is not brightened", Math.abs(zoomed.L - before.L) < 25, before.L.toFixed(1) + " → " + zoomed.L.toFixed(1));
    const tr = await D(() => { const i = window.TRMWO_DEBUG.inputById(window.__ids["Camera 1"]); return !!(i._trk && i._trk.on) || !!i._fl; });
    R.ok("nothing is following anyone", !tr);
    await D(() => { const s = document.querySelector("#fzPop input"); s.value = "2.5"; s.dispatchEvent(new Event("input")); }); await wait(1500);
    R.ok("the slider sets any amount", (await D(() => window.TRMWO_FZ.cfgOf(window.TRMWO_DEBUG.inputById(window.__ids["Camera 1"])).cur)) === 2.5);
    await D(() => document.querySelector('#fzPop .sv [data-s="c"]').click());
    R.ok("'Save this amount as Close' keeps it", (await D(() => window.TRMWO_FZ.cfgOf(window.TRMWO_DEBUG.inputById(window.__ids["Camera 1"])).c)) === 2.5);
    await D(() => document.querySelector('#fzPop [data-k="w"]').click()); await wait(1800);
    const back = await grab();
    R.ok("Wide: back to the normal picture", diff(back.corner, before.corner) < 12, JSON.stringify([before.corner, back.corner]));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
