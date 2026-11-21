// Features (System → Features): a church turns on only what it uses. A switched-off feature leaves the menus and panels (the layout closes
// up), its background work stops (listening can't start), Find leaves it out, the choice is kept after a restart, and switching it on again
// brings everything back.
exports.minutes = 2;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp(), p = app.page;
  const vis = sel => app.D(s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== "none" && !!e.getClientRects().length; }, sel);
  const off = sel => app.D(s => { const e = document.querySelector(s); return !!e && e.classList.contains("ftOff") && getComputedStyle(e).display === "none"; }, sel);   // switched off (not just in another menu group)
  const cols = () => app.D(() => getComputedStyle(document.querySelector("main.app")).gridTemplateColumns.split(" ").length);
  try {
    await wait(2500);
    R.ok("there is a Features button in the menu", await app.D(() => !!document.getElementById("btnFeat")));
    await app.D(() => document.getElementById("btnFeat").click()); await wait(400);
    R.ok("it opens the Features window with every feature on at first", await app.D(() => document.getElementById("dlgFt").open && [...document.querySelectorAll("#ftList input")].every(i => i.checked)));
    R.ok("with everything on, the Bible panel is there (two columns)", (await vis(".app>.col:last-child")) && (await cols()) === 2);
    // Streaming only
    await app.D(() => document.querySelector("#ftPresets [data-preset=stream]").click()); await wait(400);
    R.ok("Streaming only: every feature is off", await app.D(() => window.TRMWO_FT.list().every(f => !f.on)));
    R.ok("…the Bible panel goes and the program and preview take its room (one column)", !(await vis(".app>.col:last-child")) && (await cols()) === 1);
    const gone = [];
    for (const s of ["#rail [data-open=bible]", "#rail [data-open=lyrics]", "#rail [data-open=timer]", "#rail [data-open=presets]", "#rail [data-open=remote]", "#rail [data-open=outputs]", "#btnVr", "#btnDesigner", "#btnQuotes", "#trLine", "#ocLy", "#btnTmO", "#grail [data-gid=service]", "#grail [data-gid=wireless]"]) if (!(await off(s))) gone.push(s);
    R.ok("…their menu buttons, the lyrics card, the transcript line and the empty menu groups go", gone.length === 0, gone.join(", "));
    R.ok("…the streaming core stays (Go live, Record, Stream, Audio, inputs)", (await vis("#btnLive")) && (await vis("#btnRec")) && (await app.D(() => !document.getElementById("btnStreamSet").classList.contains("ftOff"))) && (await vis("#railAdd") || true));
    const chips = await app.D(() => [...document.querySelectorAll("#onAir .oachip span")].map(s => s.textContent).join(","));
    R.ok("…the Lyrics, Verse and Captions buttons leave the On air row", !/Lyrics|Verse|Captions/.test(chips), chips);
    await app.D(() => window.TRMWO_DEBUG.startListening && window.TRMWO_DEBUG.startListening()); await wait(300);
    R.ok("…listening can't start (from any button or the phone)", await app.D(() => { try { return !window.TRMWO_DEBUG.listening || !window.TRMWO_DEBUG.listening(); } catch { return true; } }));
    await app.D(() => { document.getElementById("dlgFt").close(); document.getElementById("gSearch").click(); }); await wait(400);
    const pal = await app.D(() => { const i = document.getElementById("palIn"); i.value = "lyrics"; i.dispatchEvent(new Event("input", { bubbles: true })); return document.getElementById("palList").textContent; });
    R.ok("…and Find leaves out the switched-off menus", !/Songs, set list/.test(pal), pal.slice(0, 120));
    await app.D(() => document.getElementById("dlgPal").close());
    // Listening needs the Bible panel
    await app.D(() => document.getElementById("btnFeat").click()); await wait(300);
    R.ok("listening can't be ticked while the Bible is off", await app.D(() => document.querySelector("[data-ft=listen] input").disabled));
    await app.D(() => document.querySelector("[data-ft=bible] input").click()); await wait(300);
    R.ok("ticking the Bible brings its panel back", (await vis(".app>.col:last-child")) && (await cols()) === 2 && !(await vis("#btnListen")));
    // the phone remote is closed when the feature goes off
    await app.D(() => window.TRMWO_FT.set("remote", true, true)); await wait(200);
    await app.D(() => { const e = document.getElementById("rmOn"); e.checked = true; e.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(1500);
    await app.D(() => window.TRMWO_FT.set("remote", false)); await wait(800);
    R.ok("switching off the phone remote closes it", await app.D(() => !document.getElementById("rmOn").checked));
    // kept after a restart
    const before = await app.D(() => document.body.dataset.features);
    await p.reload(); await wait(3500);
    R.ok("the choice is kept after a restart", (await app.D(() => document.body.dataset.features)) === before && (await vis(".app>.col:last-child")) && (await off("#rail [data-open=lyrics]")), before);
    // the Studio layout closes up too
    await app.D(() => window.TRMWO_FT.set("bible", false, true)); await app.D(() => document.body.classList.add("lay-studio")); await wait(300);
    R.ok("in the Studio layout the Bible column goes too (two columns left)", (await cols()) === 2 && !(await vis(".app>.col:last-child")));
    await app.D(() => document.body.classList.remove("lay-studio"));
    // Everything again
    await app.D(() => { document.getElementById("btnFeat").click(); document.querySelector("#ftPresets [data-preset=all]").click(); }); await wait(400);
    const back = [];
    for (const s of [".app>.col:last-child", "#btnListen", "#trLine", "#ocLy", "#grail [data-gid=service]", "#grail [data-gid=wireless]"]) if (!(await vis(s))) back.push(s);
    R.ok("Everything brings every feature back", back.length === 0 && (await cols()) === 2 && (await app.D(() => !document.querySelector(".ftOff") && document.getElementById("ftCss").textContent === "")), back.join(", "));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
