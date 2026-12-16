// Add input → Screen: when the first try (picture + sound) is refused, the same screen or window is tried again for the picture only,
// and a real failure shows its real name instead of "not available in this browser".
exports.minutes = 1;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp();
  try {
    const D = (fn, a) => app.D(fn, a);
    await D(() => { window.__calls = []; const cv = document.createElement("canvas"); cv.width = 320; cv.height = 180; cv.getContext("2d").fillRect(0, 0, 320, 180);
      navigator.mediaDevices.getDisplayMedia = async o => { window.__calls.push(!!o.audio); if (o.audio) { const e = new Error("Could not start video source"); e.name = "NotReadableError"; throw e; } return cv.captureStream(15); }; });
    const before = await D(() => window.TRMWO_DEBUG.inputs.length);
    await D(() => document.getElementById("addScreen").click()); await wait(1500);
    const r = await D(() => ({ calls: window.__calls, n: window.TRMWO_DEBUG.inputs.length, types: window.TRMWO_DEBUG.inputs.map(i => i.type) }));
    R.ok("first try with sound refused: the second try is picture only", JSON.stringify(r.calls) === "[true,false]", JSON.stringify(r.calls));
    R.ok("the screen input is added", r.n === before + 1 && r.types.includes("screen"), JSON.stringify(r.types));
    await D(() => { window.__calls = []; navigator.mediaDevices.getDisplayMedia = async () => { const e = new Error("Invalid state"); e.name = "InvalidStateError"; throw e; }; });
    await D(() => document.getElementById("addScreen").click()); await wait(800);
    const t = await D(() => Array.from(document.querySelectorAll(".toast, #toast, [class*=toast]")).map(x => x.textContent).join(" | "));
    R.ok("a real failure shows its real name", /InvalidStateError/.test(t), t.slice(0, 200));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
