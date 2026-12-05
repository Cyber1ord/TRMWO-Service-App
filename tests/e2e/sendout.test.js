// Each input can be sent out on its own ("Out" button on the input): NDI with its own name (a pretend NDI network is used here)
// or full-screen on a screen. Also: the standby feature is gone, and marks/moments/transcript are cleared when the app is closed
// (and kept on a plain reload).
exports.minutes = 2;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp({ env: { TRMWO_NDI_FAKE: "1" } });
  const FBS = "window.__fb = () => [...document.querySelectorAll('.tile')].find(t => (t.querySelector('.name')||{}).textContent === 'Flyer').querySelector('.sendout');";
  try {
    await app.D(() => { window.TRMWO_DEBUG.addInput({ type: "color", name: "Flyer", color: "#2a5a8a" }); });
    await wait(600);
    await app.D(src => { eval(src); }, FBS);
    const b = await app.D(() => !!window.__fb());
    R.ok("each input has an Out button", b);
    await app.D(() => window.__fb().click());
    const menu = await app.D(() => { const m = document.querySelector(".somenu"); return m ? m.textContent : ""; });
    R.ok("the menu offers NDI with the input's own name", /Send as NDI .TRMWO Flyer./.test(menu), menu.slice(0, 120));
    R.ok("the menu offers screens (or finding them)", /Show in a window I drag myself/.test(menu) && /(Show on|Find connected screens)/.test(menu), menu.slice(0, 200));
    await app.D(() => { [...document.querySelectorAll(".somenu button")].find(x => /Send as NDI/.test(x.textContent)).click(); });
    let on = false; for (let i = 0; i < 20 && !on; i++) { await wait(500); on = await app.D(() => window.__fb().classList.contains("on")); }
    R.ok("after sending, the Out button lights up", on);
    await app.D(() => { const t = window.__fb(); if (!document.querySelector(".somenu")) t.click(); });
    await wait(300);
    await app.D(() => { [...document.querySelectorAll(".somenu button")].find(x => /Stop NDI/.test(x.textContent)).click(); });
    let off = false; for (let i = 0; i < 12 && !off; i++) { await wait(500); off = await app.D(() => !window.__fb().classList.contains("on")); }
    R.ok("Stop NDI turns it off again", off);
    // a screen: a window showing only this input opens (no real screens here, so the "window I drag myself" choice) and closes again
    const before = app.page.context().pages().length;
    await app.D(() => { if (!document.querySelector(".somenu")) window.__fb().click(); });
    await wait(300);
    await app.D(() => { [...document.querySelectorAll(".somenu button")].find(x => /window I drag myself/.test(x.textContent)).click(); });
    await wait(1200);
    const open = app.page.context().pages().length;
    const lit = await app.D(() => window.__fb().classList.contains("on"));
    R.ok("sending to a screen opens a window for this input and lights the button", open === before + 1 && lit, before + " -> " + open + ", lit=" + lit);
    await app.D(() => { if (!document.querySelector(".somenu")) window.__fb().click(); });
    await wait(300);
    await app.D(() => { [...document.querySelectorAll(".somenu button")].find(x => /Take it off the screen/.test(x.textContent)).click(); });
    await wait(1200);
    R.ok("Take it off the screen closes the window", app.page.context().pages().length === before);
    const gone = await app.D(() => !document.getElementById("btnStandby") && !document.getElementById("sbText") && !/standby/i.test(document.body.innerText));
    R.ok("the standby feature is gone from the screen", gone);
    // clear on close: the next start after a close wipes marks, moments and the transcript; a reload keeps them
    await app.D(() => { localStorage.setItem("smx:hlMoments", JSON.stringify([{ id: 1, t: 5 }])); localStorage.setItem("smx:trCur", JSON.stringify({ a: 1 })); localStorage.setItem("smx:wipeNext", "1"); });
    await app.page.reload(); await wait(1500);
    let kept = await app.D(() => [localStorage.getItem("smx:hlMoments"), localStorage.getItem("smx:trCur"), localStorage.getItem("smx:wipeNext")]);
    R.ok("a plain reload keeps them", !!kept[0] && !!kept[1] && kept[2] === null, JSON.stringify(kept));
    await app.D(() => { localStorage.setItem("smx:wipeNext", "1"); });
    await app.page.goto(app.page.url()); await wait(1500);
    kept = await app.D(() => [localStorage.getItem("smx:hlMoments"), localStorage.getItem("smx:trCur")]);
    R.ok("after the app was closed, the next start has them cleared", kept[0] === null && kept[1] === null, JSON.stringify(kept));
    // the service timer (and the projector, status board) can go out on NDI too, without a screen window
    const nd = k => app.D(k => { const b = [...document.querySelectorAll('[data-ndiscr="' + k + '"]')]; return b.map(x => x.className.includes("on") + ":" + (x.getAttribute("aria-pressed"))); }, k);
    const before2 = await nd("stage");
    R.ok("the timer has an NDI button next to Open timer screen and one under Outputs", before2.length === 2 && before2.every(x => x.startsWith("false")), JSON.stringify(before2));
    await app.D(() => { document.getElementById("stgOpen").nextElementSibling.click(); }); await wait(2500);
    const on2 = await nd("stage");
    R.ok("pressing it starts the NDI send, both buttons light, and it keeps running", on2.every(x => x === "true:true") && (await app.D(() => document.getElementById("ndiOutStage").checked)), JSON.stringify(on2));
    R.ok("no screen window is needed for the timer to keep drawing", await app.D(() => { const T = window.TRMWO_DEBUG; return !T || !T.outWinCount || T.outWinCount() === 0; }));
    await app.D(() => { document.getElementById("stgOpen").nextElementSibling.click(); }); await wait(600);
    R.ok("pressing it again stops it", (await nd("stage")).every(x => x === "false:false"));
    await app.D(() => { const c = document.getElementById("ndiOutProj"); c.checked = true; c.dispatchEvent(new Event("change")); }); await wait(1500);
    R.ok("the projector can be sent from the NDI tab, and its Outputs button lights", (await nd("proj")).every(x => x.startsWith("true")));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
