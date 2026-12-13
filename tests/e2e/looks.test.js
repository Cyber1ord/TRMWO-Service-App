// Verse and lyrics backgrounds (colour / picture), the side-by-side split, space and frame, the "no such verse" pop-up and the Flyer frame.
exports.minutes = 4;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp({});
  const p = app.page;
  try {
    await wait(4000);
    const D = app.D;
    // 1. a plain colour behind the full-screen verse
    const px = () => D(() => { const c = document.createElement("canvas"); c.width = 960; c.height = 540; const x = c.getContext("2d"); window.TRMWO_DEBUG.verseDraw(x, 960, 540); const d = x.getImageData(4, 4, 1, 1).data; return [d[0], d[1], d[2]]; });
    await D(() => { window.TRMWO_DEBUG.showRef({ bi: 42, c: 3, vs: 16, ve: 16 }, { direct: true }); });
    await wait(700);
    const before = await px();
    await D(() => { const L = window.TRMWO_LOOK; L.BGL.bible.kind = "colour"; L.BGL.bible.colour = "#ff0000"; });
    const red = await px();
    R.ok("Colour: the full-screen verse background becomes the chosen colour", red[0] > 240 && red[1] < 20 && red[2] < 20, JSON.stringify(red) + " was " + JSON.stringify(before));
    await D(() => { window.TRMWO_LOOK.BGL.bible.full = false; });
    const off = await px();
    R.ok("Turned off for full screen: the background goes back to the theme", !(off[0] > 240 && off[1] < 20), JSON.stringify(off));
    await D(() => { window.TRMWO_LOOK.BGL.bible.full = true; window.TRMWO_LOOK.BGL.bible.kind = "auto"; });
    const auto = await px();
    R.ok("As now: nothing changes from before", JSON.stringify(auto) === JSON.stringify(before), JSON.stringify(auto) + " vs " + JSON.stringify(before));
    // 2. lyrics follow the Bible when "same" is ticked
    const lk = await D(() => { const L = window.TRMWO_LOOK; L.BGL.bible.kind = "colour"; L.BGL.lyrics.same = true; const a = !!L.bgLook("lyrics"); L.BGL.lyrics.same = false; const b = !!L.bgLook("lyrics"); return [a, b]; });
    R.ok("Lyrics use the Bible's look when 'Same as the Bible' is ticked, and their own when not", lk[0] === true && lk[1] === false, JSON.stringify(lk));
    // 3. side by side: split, space and frame on the program picture
    await D(() => { const L = window.TRMWO_LOOK; L.BGL.bible.kind = "colour"; L.BGL.bible.colour = "#ff0000"; L.BGL.bible.sbs = true; Object.assign(L.SBS, { split: 30, gap: 10, frame: true, fcol: "#00ff00", fw: 10 }); document.getElementById("verseMode").value = "sbs"; document.getElementById("optBar").checked = true; window.TRMWO_DEBUG.goLive && 0; });
    await D(() => { window.TRMWO_DEBUG.showRef({ bi: 42, c: 3, vs: 16, ve: 16 }, { direct: true }); });
    await wait(2500);
    const sbs = await D(() => { const c = document.getElementById("pgmCanvas"), x = c.getContext("2d"), W = c.width, H = c.height, g = (fx, fy) => { const d = x.getImageData(Math.round(W * fx), Math.round(H * fy), 1, 1).data; return [d[0], d[1], d[2]]; }; return { W, camEdge: g(0.002, 0.5), gap: g(0.34, 0.5), verseBg: g(0.6, 0.06), verseEdge: g(0.4 + 0.002, 0.5) }; });
    R.ok("Side by side: the frame (green) is drawn around the camera", sbs.camEdge[1] > 200 && sbs.camEdge[0] < 60, JSON.stringify(sbs));
    R.ok("Side by side: there is a gap (not the verse colour) between the camera and the verse", !(sbs.gap[0] > 240 && sbs.gap[1] < 20), JSON.stringify(sbs.gap));
    R.ok("Side by side: the verse panel uses the chosen colour and has its own frame", sbs.verseBg[0] > 240 && sbs.verseEdge[1] > 200, JSON.stringify([sbs.verseBg, sbs.verseEdge]));
    // 4. the settings panel exists in the Projector drawer and in the Lyrics pane
    const ui = await D(() => ({ boxes: document.querySelectorAll(".lookbox").length, txt: [...document.querySelectorAll(".lookbox")].map(b => b.innerText).join("|") }));
    R.ok("The 'Look of verses and lyrics' panel is in the app (Projector and Lyrics)", ui.boxes >= 2 && /Colour/.test(ui.txt) && /Space between/.test(ui.txt) && /Camera on/.test(ui.txt), JSON.stringify(ui).slice(0, 200));
    // 5. a verse that is not in the Bible pops up a notice that goes away by itself
    await D(() => { window.TRMWO_DEBUG.showRef({ bi: 42, c: 3, vs: 99, ve: 99 }, { direct: true }); });
    const note = await D(() => { const n = document.getElementById("noRefNote"); return n ? n.innerText : ""; });
    R.ok("A verse that does not exist shows a pop-up", /doesn't exist|isn't in/.test(note), note);
    await D(() => { window.TRMWO_DEBUG.showRef({ bi: 0, c: 99, vs: 1, ve: 1 }, { direct: true }); });
    const note2 = await D(() => { const n = document.getElementById("noRefNote"); return n ? n.innerText : ""; });
    R.ok("A chapter that does not exist shows a pop-up", /doesn't exist|isn't in/.test(note2), note2);
    await wait(5600);
    R.ok("The pop-up goes away after 5 seconds", await D(() => !document.getElementById("noRefNote")));
    await D(() => { window.TRMWO_DEBUG.showRef({ bi: 42, c: 3, vs: 99, ve: 99 }, { direct: true }); window.TRMWO_DEBUG.showRef({ bi: 42, c: 3, vs: 16, ve: 16 }, { direct: true }); });
    R.ok("A real verse clears the pop-up at once", await D(() => !document.getElementById("noRefNote")));
    // 6. the Flyer frame
    const fl = await D(async () => { try { document.getElementById("btnAddInput").click(); await new Promise(r => setTimeout(r, 300)); document.getElementById("openFrameStyles").click(); await new Promise(r => setTimeout(r, 800)); return /Flyer/i.test(document.getElementById("fsBody").textContent); } catch { return false; } });
    R.ok("The Frame styles menu has a Flyer frame", fl);
  } finally { await app.close(); }
};
