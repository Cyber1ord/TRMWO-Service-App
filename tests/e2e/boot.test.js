// The app opens cleanly, every part is there, and nothing heavy starts by itself.
exports.run = async (R, { startApp }) => {
  const t0 = Date.now(), app = await startApp(); const secs = (Date.now() - t0) / 1000;
  try {
    R.ok("opens with no script errors", app.errors.length === 0, app.errors.join(" | "));
    R.ok(`ready in under 30 s (took ${secs.toFixed(1)} s)`, secs < 30);
    const parts = await app.D(() => ["TRMWO_DEBUG", "TRMWO_BAL", "TRMWO_OVC", "TRMWO_GLE", "TRMWO_CG", "TRMWO_GIVE", "TRMWO_LOOP", "TRMWO_BENCH", "TRMWO_NET", "TRMWO_TRK", "TRMWO_PROOF", "TRMWO_PLUG", "TRMWO_GUIDE"].filter(k => !window[k]));
    R.ok("every part is loaded", parts.length === 0, "missing: " + parts.join(", "));
    R.ok("the spelling checker does not start by itself", await app.D(() => !window.TRMWO_PROOF.stats().running));
    R.ok("the picture engine is on Automatic by default", await app.D(() => window.TRMWO_GLE.state().mode === "auto"));
    const find = await app.D(() => { const i = document.getElementById("palIn"); return !!i; });
    R.ok("the Find box exists", find);
    const mem = await app.D(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
    if (mem != null) { R.note(`memory used by the page after start: ${mem} MB`); R.ok("page memory after start under 400 MB", mem < 400, mem + " MB"); }
  } finally { await app.close(); }
};
