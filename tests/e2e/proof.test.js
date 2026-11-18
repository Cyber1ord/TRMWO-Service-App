// Spelling and grammar (British English): starts only when typing, fixes obvious typos as you type, marks possible mistakes, Fix all
// (sure ones only), leaves names, Yoruba, King James words and searches alone, checks before ticker / giving / countdown go on air,
// stops after 10 idle minutes, and Polish with AI (against a pretend AI service: nothing real is called).
exports.minutes = 5;
const http = require("http");
exports.run = async (R, { startApp, wait, freePort }) => {
  // the pretend AI service (the helper's /ai-notes is pointed at it): it fixes "servise" and "He go"
  const aiPort = await freePort(), seen = [];
  const ai = http.createServer((q, r) => { let b = ""; q.on("data", c => b += c); q.on("end", () => { const j = JSON.parse(b || "{}"); seen.push({ key: q.headers["x-api-key"], model: j.model, sys: j.system || "" });
    const txt = (j.messages[0].content.split("Text:\n")[1] || ""); const fixed = txt.replace(/servise/g, "service").replace(/He go /g, "He went ");
    r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ text: fixed, changes: [{ from: "servise", to: "service", why: "spelling" }] }) }] })); }); }).listen(aiPort);
  const app = await startApp({ env: { TRMWO_AI_URL: "http://127.0.0.1:" + aiPort } }); const p = app.page;
  try {
    R.ok("the checker is not running before typing", await app.D(() => !window.TRMWO_PROOF.stats().running));
    const typeInto = async (id, text) => { await app.D(id => { const el = document.getElementById(id); let n = el; while (n && n !== document.body) { if (n.hidden) n.hidden = false; if (getComputedStyle(n).display === "none") n.style.display = "block"; n = n.parentElement; } el.value = ""; el.focus(); }, id); await p.keyboard.type(text, { delay: 12 }); };
    const val = id => app.D(id => document.getElementById(id).value, id);
    const marks = id => app.D(id => +(document.getElementById(id).dataset.pf || 0), id);
    await typeInto("tkText", "Welcome to teh Sunday servise. Their will be a programme after service and we will recieve the offering. He go to church yesterday. i love sunday  service.");
    for (let i = 0; i < 30 && !(await marks("tkText")); i++) await wait(500);
    const v1 = await val("tkText");
    R.ok("typos fixed as you type (teh, recieve, i, sunday, double space)", /Welcome to the Sunday/.test(v1) && /receive/.test(v1) && /I love Sunday service/.test(v1) && !/  /.test(v1), v1);
    R.ok("the checker started when typing began", await app.D(() => window.TRMWO_PROOF.stats().running));
    R.ok("possible mistakes marked (servise, Their will be, He go)", await marks("tkText") === 3, await marks("tkText") + " marked");
    const marked = await app.D(() => { const el = document.getElementById("tkText"); window.TRMWO_PROOF.check(el); return null; });
    R.ok("British spelling accepted (programme is not marked)", await marks("tkText") === 3 && !/programme/i.test(await app.D(async () => { const el = document.getElementById("tkText"); el.focus(); await new Promise(r => setTimeout(r, 300)); document.getElementById("pfChip").click(); await new Promise(r => setTimeout(r, 300)); const t = [...document.querySelectorAll("#pfPop mark")].map(m => m.textContent).join(" "); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); return t; })));
    // the list and Fix all (sure ones only: "He go" is left)
    await app.D(() => document.getElementById("tkText").focus()); await wait(400); await p.click("#pfChip"); await wait(300);
    R.ok("the ✎ list opens", await app.D(() => !document.getElementById("pfPop").hidden));
    await p.click("#pfAll"); await wait(1500);
    const v2 = await val("tkText");
    R.ok("Fix all fixes the sure ones (servise, Their will be)", /Sunday service\./.test(v2) && /There will be/.test(v2), v2);
    R.ok("Fix all leaves verb forms for a person (He go)", /He go to church/.test(v2), v2);
    await p.keyboard.press("Control+z"); await wait(300);
    R.ok("Ctrl+Z undoes a fix", (await val("tkText")) !== v2);
    // Polish with AI (pretend service)
    await app.D(() => window.TRMWO_PROOF.open()); await p.fill("#pfKey", "test-key-123"); await p.fill("#pfModel", "claude-haiku-5-5"); await p.click("#pfClose"); await wait(300);
    await typeInto("tkText", "Join the Sunday servise. He go to church."); for (let i = 0; i < 20 && !(await marks("tkText")); i++) await wait(400);
    await app.D(() => document.getElementById("tkText").focus()); await wait(400); await p.click("#pfChip"); await wait(300); await p.click("#pfAi"); await wait(2500);
    R.ok("AI polish: the text went to the AI service with the key", seen.length >= 1 && seen[0].key === "test-key-123" && /British English/.test(seen[0].sys), JSON.stringify(seen[0] || {}).slice(0, 200));
    R.ok("AI polish: the suggestion is shown", /service/.test(await app.D(() => (document.getElementById("pfAiOut") || {}).innerText || "")));
    await p.click("#pfUse"); await wait(800);
    R.ok("AI polish: Use this applies it", (await val("tkText")) === "Join the Sunday service. He went to church.", await val("tkText"));
    // the last check before going on air
    await typeInto("tkText", "Join us for the youth servise on Friday."); for (let i = 0; i < 20 && !(await marks("tkText")); i++) await wait(400);
    await app.D(() => document.getElementById("btnTK").click()); await wait(500);
    R.ok("ticker button: the last check shows first", await app.D(() => { const d = document.getElementById("pfGate"); return !!(d && d.open); }));
    await p.click("#pfGf"); await wait(600);
    R.ok("Fix and show: fixed and on air", /youth service/.test(await val("tkText")) && await app.D(() => { const b = document.getElementById("btnTK"); return b.classList.contains("on") || b.getAttribute("aria-pressed") === "true"; }), await val("tkText"));
    const setv = (id, v) => app.D(([id, v]) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); }, [id, v]);
    await setv("gvTitle", "Tithes and offferings"); await setv("gvB0", "GTBank"); await setv("gvA0", "The Revivalists Ministries"); await setv("cdTitle", "Servise begins in");
    for (const id of ["gvTitle", "cdTitle"]) await app.D(id => window.TRMWO_PROOF.check(document.getElementById(id)), id); await wait(1000);
    await app.D(() => window.TRMWO_GIVE.toggle("lower")); await wait(400);
    R.ok("giving screen: the last check shows first", await app.D(() => { const d = document.getElementById("pfGate"); return !!(d && d.open) && /offferings/.test(d.innerText); }));
    await p.click("#pfGs"); await wait(400);
    R.ok("Show as it is: the giving screen still goes on air", await app.D(() => window.TRMWO_GIVE.G.mode === "lower")); await app.D(() => window.TRMWO_GIVE.hide());
    await app.D(() => document.getElementById("cdGoMin").click()); await wait(400);
    R.ok("countdown: the last check shows first", await app.D(() => { const d = document.getElementById("pfGate"); return !!(d && d.open) && /Servise/.test(d.innerText); }));
    await p.click("#pfGc"); await wait(300);
    // left alone: names, songs with Yoruba, Yoruba with accents, King James words, searches
    await typeInto("nmName", "Pastor Adeyemo Oluwaseun Babatunde"); await typeInto("lyText", "Holy holy holy. Lord God Almighty. Oluwa o se o");
    await typeInto("tkText", "Ẹ ṣé Oluwa, thou art worthy unto the end. Thank you Jesus."); await typeInto("lsSearch", "teh love of God "); await wait(3500);
    for (const [id, what] of [["nmName", "names"], ["lyText", "song with Yoruba"], ["tkText", "Yoruba with accents and King James words"], ["lsSearch", "the Bible search box"]]) R.ok(`left alone: ${what}`, await marks(id) === 0, await marks(id) + " marked");
    R.ok("search boxes are never auto-corrected", /^teh love/.test(await val("lsSearch")), await val("lsSearch"));
    // memory: stops after 10 minutes without typing
    await app.D(() => { window.TRMWO_PROOF.K.last = Date.now() - 11 * 60e3; }); await wait(62000);
    R.ok("stops after 10 idle minutes (frees its memory)", await app.D(() => !window.TRMWO_PROOF.stats().running));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { ai.close(); await app.close(); }
};
