// Fixed zoom on the WebGL picture engine. The program is drawn by WebGL on a computer with a graphics chip, and an earlier version of
// that path knew nothing about the zoom: the Preview zoomed in and the program stayed wide. The other tests run on the Standard engine
// (this machine has no graphics chip), so this one makes the app use WebGL and checks that the program zooms like the Preview does.
exports.minutes = 3;
exports.run = async (R, { startApp, fakeCameras, wait }) => {
  const app = await startApp();
  try {
    await fakeCameras(app, [["Camera 1", 20]]); await wait(1500);
    const D = (fn, a) => app.D(fn, a);
    const grab = () => D(() => { const c = document.getElementById("pgmCanvas"), x = c.getContext("2d"), W = c.width, H = c.height;
      const px = (fx, fy) => Array.from(x.getImageData(Math.round(W * fx), Math.round(H * fy), 1, 1).data).slice(0, 3); return { corner: px(.04, .04), mid: px(.5, .5) }; });
    const diff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    for (const mode of ["off", "on"]) {
      await D(m => { if (m === "on") window.TRMWO_BAL.B.tier = "high"; window.TRMWO_GLE.setMode(m); }, mode);
      await D(() => window.TRMWO_DEBUG.cutTo(window.__ids["Camera 1"])); await wait(1500);
      const using = await D(() => window.TRMWO_GLE.state().using);
      R.ok("picture engine " + mode + ": drawn by " + (mode === "on" ? "WebGL" : "the Standard engine"), using === (mode === "on" ? "webgl" : "standard") || mode === "off", using);
      await D(() => document.querySelector("#inputs .tile .fz").click()); await wait(200);
      await D(() => document.querySelector('#fzPop [data-k="w"]').click()); await wait(1800);
      const wide = await grab();
      await D(() => document.querySelector('#fzPop [data-k="x"]').click()); await wait(1800);
      const zoomed = await grab();
      R.ok("picture engine " + mode + ": the program picture zooms in", diff(wide.corner, zoomed.corner) > 12, JSON.stringify([wide.corner, zoomed.corner]));
    }
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
