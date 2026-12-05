// AI second opinion for unclear Bible moments (against a pretend AI service) and "Not this one" (✕) memory.
exports.minutes = 3;
const http = require("http");
exports.run = async (R, { startApp, wait, freePort }) => {
  const aiPort = await freePort(), seen = []; let answer = { refs: [] }, delay = 0;
  const ai = http.createServer((q, r) => { let b = ""; q.on("data", c => b += c); q.on("end", () => { const j = JSON.parse(b || "{}"); seen.push({ prompt: (j.messages && j.messages[0].content) || "", max: j.max_tokens });
    setTimeout(() => { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }] })); }, delay); }); });
  await new Promise(r => ai.listen(aiPort, "127.0.0.1", r));
  const app = await startApp({ env: { TRMWO_AI_URL: "http://127.0.0.1:" + aiPort } });
  const D = (f, a) => app.D(f, a);
  try {
    await wait(2500);
    await D(() => window.TRMWO_DEBUG.useFull("kjv"));   // a full Bible, so chapters and verses can be checked
    await D(() => { localStorage.setItem("smx:snKey", JSON.stringify("k-123")); localStorage.setItem("smx:snModel", JSON.stringify("claude-haiku-5-5")); });
    const feed = t => D(t => window.TRMWO_DEBUG.onSpeech(t, true), t);
    const sug = () => D(() => window.TRMWO_DEBUG.SUGL.list.map(x => x.bi + ":" + x.c + ":" + x.vs + ":" + x.why.join("+")));
    // off by default: nothing leaves
    await feed("and the preacher turned to a well known passage about love");
    await D(() => window.TRMWO_DEBUG.aiUnclear("cue")); await wait(600);
    R.ok("off by default: no request is made", seen.length === 0);
    // a button press without agreement does nothing (and the confirm is never shown by speech)
    let dialogs = 0; app.page.on("dialog", d => { dialogs++; d.dismiss(); });
    await D(() => window.TRMWO_DEBUG.aiUnclear("button")); await wait(400);
    R.ok("not agreed yet: still nothing sent", seen.length === 0);
    // agree and switch on: "when unclear"
    await D(() => { localStorage.setItem("smx:vaiOk", "true"); const s = document.getElementById("aiVoice"); s.value = "auto"; s.dispatchEvent(new Event("change")); });
    await feed("so brothers turn with me to the love chapter of corinth and the fourth verse of it");
    answer = { refs: [{ book: "1 Corinthians", chapter: 13, verse: 4, verseEnd: 4, confidence: .9, words: "the love chapter of corinth and the fourth verse" }] };
    await D(() => { window.TRMWO_DEBUG.SUGL.lastAt = -1e9; });
    await D(() => window.TRMWO_DEBUG.aiUnclear("button")); await wait(1200);
    R.ok("one request, with the words and a short answer limit", seen.length === 1 && /love chapter of corinth/.test(seen[0].prompt) && seen[0].max === 300, JSON.stringify(seen[0] || {}).slice(0, 200));
    const s1 = await sug();
    R.ok("a checked answer becomes a suggestion labelled AI", s1.length === 1 && /\bai$/.test(s1[0]), JSON.stringify(s1));
    R.ok("it never goes on screen by itself", await D(() => !window.TRMWO_DEBUG.S.live));
    // a made-up answer is rejected
    await D(() => { window.TRMWO_DEBUG.SUGL.list = []; window.TRMWO_DEBUG.AIV.last = 0; });
    answer = { refs: [{ book: "John", chapter: 99, verse: 1, confidence: .95, words: "first corinthians chapter thirteen" }, { book: "Jude", chapter: 1, verse: 3, confidence: .95, words: "never said these words" }] };
    await D(() => window.TRMWO_DEBUG.aiUnclear("button")); await wait(1200);
    R.ok("an answer that fails the checks adds nothing", seen.length === 2 && (await sug()).length === 0);
    // two moments close together: only one request (45 s apart)
    await D(() => { window.TRMWO_DEBUG.AIV.last = Date.now() - 1000; });
    await D(() => window.TRMWO_DEBUG.aiUnclear("conflict")); await wait(500);
    R.ok("not more than one request in 45 seconds", seen.length === 2);
    // a slow service never blocks an explicit reference
    delay = 4000; await D(() => { window.TRMWO_DEBUG.AIV.last = 0; });
    await D(() => { window.TRMWO_DEBUG.aiUnclear("button"); });
    const t0 = Date.now(); await feed("please read john chapter three verse sixteen"); await wait(300);
    R.ok("a slow AI doesn't hold up the speech path", Date.now() - t0 < 3000);
    await wait(4500); delay = 0;
    R.ok("no confirm dialog was ever shown on the speech path", dialogs === 0);
    // ✕ memory
    await D(() => { const T = window.TRMWO_DEBUG; T.SUGL.list = []; T.SUGL.lastAt = -1e9; T.suggest({ bi: 42, c: 3, vs: 17, ve: 17, kind: "meaning", score: .8 }); });
    await wait(300);
    await D(() => { const el = document.querySelector("#sugList .item"); [...el.querySelectorAll("button")].find(b => b.textContent === "✕").click(); });
    R.ok("✕ removes it", (await sug()).length === 0);
    await D(() => { const T = window.TRMWO_DEBUG; T.SUGL.lastAt = -1e9; T.suggest({ bi: 42, c: 3, vs: 17, ve: 17, kind: "meaning", score: .8 }); }); await wait(300);
    R.ok("the same verse is not suggested again", (await sug()).length === 0);
    await D(() => { const T = window.TRMWO_DEBUG; T.SUGL.lastAt = -1e9; T.suggest({ bi: 42, c: 3, vs: 18, ve: 18, kind: "meaning", score: .8 }); }); await wait(300);
    R.ok("another verse still is", (await sug()).length === 1);
    await app.page.reload(); await wait(2500);
    await D(() => { const T = window.TRMWO_DEBUG; T.SUGL.list = []; T.SUGL.lastAt = -1e9; T.suggest({ bi: 42, c: 3, vs: 17, ve: 17, kind: "meaning", score: .8 }); }); await wait(300);
    R.ok("the ✕ survives a restart", (await sug()).length === 0);
    await D(() => { document.getElementById("sugForget").click(); window.TRMWO_DEBUG.SUGL.lastAt = -1e9; window.TRMWO_DEBUG.suggest({ bi: 42, c: 3, vs: 17, ve: 17, kind: "meaning", score: .8 }); }); await wait(300);
    R.ok("“Forget dismissed suggestions” clears it", (await sug()).length === 1);
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); ai.close(); }
};
