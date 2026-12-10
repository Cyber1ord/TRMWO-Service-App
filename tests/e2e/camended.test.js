// Side by side keeps a place for the camera. When the camera on program has stopped (its tile says "(ended)"), the verse/lyrics go full screen
// instead of leaving black beside them.
exports.minutes = 3;
exports.run = async (R, { startApp, fakeCameras, wait }) => {
  const app = await startApp();
  try {
    await fakeCameras(app, [["Camera 1", 20]]); await wait(1500);
    const D = (fn, a) => app.D(fn, a);
    await D(() => window.TRMWO_DEBUG.cutTo(window.__ids["Camera 1"])); await wait(800);
    R.ok("a working camera on program keeps side by side", (await D(() => window.TRMWO_DEBUG.sbsMode("sbs"))) === "sbs");
    R.ok("the right-hand version too", (await D(() => window.TRMWO_DEBUG.sbsMode("sbsr"))) === "sbsr");
    R.ok("full screen stays full screen", (await D(() => window.TRMWO_DEBUG.sbsMode("full"))) === "full");
    // the camera stops (a capture card that drops out ends its video track)
    await D(() => { for (const v of document.querySelectorAll("video")) if (v.srcObject && v.srcObject.getVideoTracks) v.srcObject.getVideoTracks().forEach(t => t.stop()); });
    await wait(500);
    R.ok("the camera on program has stopped: it is seen as dead", (await D(() => window.TRMWO_DEBUG.pgmDead())) === true);
    R.ok("side by side becomes full screen", (await D(() => window.TRMWO_DEBUG.sbsMode("sbs"))) === "full");
    R.ok("and the right-hand version too", (await D(() => window.TRMWO_DEBUG.sbsMode("sbsr"))) === "full");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
