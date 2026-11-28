// Suggestions and the Detected list: they clear after the chosen time, a pin keeps one, the Queue never expires,
// "Dismiss" keeps pinned cards, a hidden entry still counts as "already called", and the star saves to Quotes without pinning.
exports.minutes = 2;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp();
  try {
    await wait(2500);
    await app.D(() => { const s = document.getElementById("optSugStay"); s.add(new Option("2 s", "2")); s.value = "2"; s.dispatchEvent(new Event("change")); });   // 2 seconds (the real choices are 10 to 60 s or never)
    const D = f => app.D(f);
    // two suggestions, one pinned
    await D(() => { const T = window.TRMWO_DEBUG; T.sugAdd({ bi: 42, c: 3, vs: 16, ve: 16, why: ["meaning"] }); T.sugAdd({ bi: 44, c: 3, vs: 1, ve: 1, why: ["near"] }); });
    R.ok("two suggestions show", (await D(() => window.TRMWO_DEBUG.SUGL.list.length)) === 2);
    await D(() => { const el = document.querySelectorAll("#sugList .item")[0]; [...el.querySelectorAll("button")].find(b => b.textContent === "📌").click(); });
    const pinned = await D(() => window.TRMWO_DEBUG.SUGL.list.filter(x => x.pin).length);
    R.ok("a card can be pinned", pinned === 1);
    await wait(3500);
    const left = await D(() => window.TRMWO_DEBUG.SUGL.list.map(x => !!x.pin));
    R.ok("after the time, the unpinned card is gone and the pinned one stays", left.length === 1 && left[0] === true, JSON.stringify(left));
    R.ok("the pinned card has no running timer bar", (await D(() => document.querySelectorAll("#sugList .sugbar").length)) === 0);
    await D(() => { const T = window.TRMWO_DEBUG; for (const v of [1, 2, 3, 4]) T.sugAdd({ bi: 40 + v, c: 1, vs: v, ve: v, why: ["meaning"] }); });
    const afterMany = await D(() => ({ n: window.TRMWO_DEBUG.SUGL.list.length, pin: window.TRMWO_DEBUG.SUGL.list.filter(x => x.pin).length }));
    R.ok("new suggestions never push a pinned card out (the pin is not in the limit of 3)", afterMany.pin === 1 && afterMany.n === 4, JSON.stringify(afterMany));
    await D(() => document.getElementById("sugClear").click());
    R.ok("Dismiss keeps the pinned card", (await D(() => window.TRMWO_DEBUG.SUGL.list.map(x => !!x.pin))).join() === "true");
    await D(() => document.getElementById("sugClear").click());
    R.ok("pressing Dismiss again within 3 seconds clears it too", (await D(() => window.TRMWO_DEBUG.SUGL.list.length)) === 0);
    // the Detected list: hidden after the time, never deleted; a pin keeps one
    await D(() => { const T = window.TRMWO_DEBUG; T.detected.length = 0; T.detected.push({ bi: 42, c: 3, vs: 16, ve: 16, kind: "heard", time: Date.now() }, { bi: 43, c: 1, vs: 1, ve: 1, kind: "heard", time: Date.now() }); T.renderDetected(); });
    R.ok("two detected verses show", (await D(() => document.querySelectorAll("#detList .item").length)) === 2);
    await D(() => { const el = document.querySelectorAll("#detList .item")[1]; [...el.querySelectorAll("button")].find(b => b.textContent === "📌").click(); });
    await wait(3500);
    const det = await D(() => ({ shown: document.querySelectorAll("#detList .item").length, kept: window.TRMWO_DEBUG.detected.length, link: /Show earlier/.test(document.getElementById("detList").textContent) }));
    R.ok("after the time one fades from view, the pinned one stays", det.shown === 1 && det.link, JSON.stringify(det));
    R.ok("the hidden one is not deleted (the already-called check still sees it)", det.kept === 2);
    await D(() => { const T = window.TRMWO_DEBUG; T.suggest({ bi: 42, c: 3, vs: 16, ve: 16, kind: "meaning", score: .8 }); });
    R.ok("a hidden verse is still not suggested again", (await D(() => window.TRMWO_DEBUG.SUGL.list.length)) === 0);
    await D(() => [...document.querySelectorAll("#detList button")].find(b => /Show earlier/.test(b.textContent)).click());
    R.ok("\"Show earlier\" brings it back", (await D(() => document.querySelectorAll("#detList .item").length)) === 2);
    // the star saves to Quotes and does not pin
    const before = await D(() => window.TRMWO_DEBUG.quotes.length);
    await D(() => { const el = document.querySelectorAll("#detList .item")[0]; [...el.querySelectorAll("button")].find(b => b.textContent === "★").click(); });
    await wait(300);
    const star = await D(() => ({ q: window.TRMWO_DEBUG.quotes.length, pins: window.TRMWO_DEBUG.detected.filter(x => x.pin).length }));
    R.ok("the star saves to Quotes and does not pin", star.q === before + 1 && star.pins === 1, JSON.stringify(star));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
