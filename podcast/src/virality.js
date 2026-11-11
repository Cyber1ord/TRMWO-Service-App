/* TRMWO Podcast Recorder – virality engine v2.
   Scores the strongest moments of a recording (or an uploaded video) for short clips, per platform, and says why.
   · Offline: sentence-aware windows; hook, quotable line, scripture, testimony, declaration, altar call, emotion,
     laughter/applause, energy, pace, makes-sense-alone, length fit — weighted differently for each platform.
   · AI + offline: the best windows also go (through the helper) to Claude or OpenAI, which judges meaning, hook and
     standalone sense and writes titles, captions and hashtags; the two scores are blended.
   · Learns: views and likes entered for posted clips shift the weights toward what this audience responds to.
   It replaces the old analysis (smAnalyse) and review list (smUi); cutting clips still uses the existing clip cutter. */
(function () {
  "use strict";
  const q = s => document.querySelector(s), el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const escH = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const PLATS = [["tiktok", "TikTok"], ["reels", "Reels"], ["shorts", "Shorts"], ["facebook", "Facebook"]];
  const VR = { mode: ({ ai: "free" })[store.get("vrMode", "free")] || store.get("vrMode", "free"), learn: store.get("vrLearn", { results: [], w: null }), cands: [], busy: false, ai: { provider: "claude", model: "", hasKey: false } };

  /* ---------- the signals ---------- */
  const RX = {
    hook: /^(what if|have you ever|imagine|listen|here'?s|the truth is|nobody|most (people|christians)|stop|don'?t|why|how (do|can|did)|you need|let me tell you|i want to tell you|the reason|this is why|if you|did you know|there (is|are) (one|three|two|\d))\b/i,
    hookAny: /\b(secret|mistake|nobody tells you|the truth|the problem is|the real reason|change your life|i was wrong|this changed)\b/i,
    scripture: /\b(the bible says|it is written|scripture|the word of god|the word says|chapter \w+ verse|verse \w+)\b/i,
    testimony: /\b(i was (sick|broke|lost|dying|depressed|in the hospital|about to)|my (mother|father|mum|mom|dad|wife|husband|son|daughter|doctor|life|marriage|business)|testimony|god healed|god did it|god showed up|i remember (when|the day)|years ago|that night|that day|they told me)\b/i,
    declare: /\b(i declare|i decree|receive (it|your|that)|in jesus'? name|by his stripes|you shall|you will (rise|overcome|win|testify|not die)|this is your (season|year|time)|say amen)\b/i,
    altar: /\b(give your life|accept jesus|born again|salvation|repent|come to jesus|surrender (your|to)|make jesus|lord and saviour|lord and savior)\b/i,
    teach: /\b(faith is|prayer is|grace is|love is|god is not|god is|jesus is|the holy spirit|the kingdom|purpose|destiny|obedience|forgiveness)\b/i,
    contrast: /\b(not .{2,40}\bbut\b|is not .{2,40}, it is|isn'?t .{2,30} it'?s|not because .{2,40} but because)\b/i,
    emotion: /\b(cry|cried|tears|pain|joy|fear|afraid|broken|lost|died|healed|miracle|amazing|incredible|never forget|shout|weep|hurt|alone|hope)\b/i,
    humor: /\b(laugh|funny|joke|kidding|crazy|lol)\b/i,
    you: /\b(you|your|you're|you'll)\b/gi,
    dangle: /^(and|but|so|because|that|this|it|he|she|they|which|then|also|or)\b/i,
    pray: /\b(pray|prayer|praying)\b/i
  };
  const BOOKS_RX = (() => { try { return new RegExp("\\b(" + BOOKS.map(b => b[0].replace(/^[123] /, "")).join("|") + ")\\b", "i"); } catch { return /\b(genesis|psalms?|proverbs|matthew|mark|luke|john|acts|romans|corinthians|galatians|ephesians|philippians|hebrews|james|revelation)\b/i; } })();

  // sentences with their time in the recording (from the live transcript, or from Whisper for an uploaded video)
  function sentences() {
    const X = smCtx(); if (X.file) return (SM.file && SM.file.sents) || [];
    return X.sents.map(s => ({ s: s.s, e: s.e, x: s.x }));
  }
  function camSwitches(a, b) { try { const T = window.TRMWO_STUDIO.TL, S = T.done || [], t0 = T.doneStart || 0; let n = 0, last = null; for (const s of S) { const t = s.t - t0; if (t < a || t > b) continue; if (last != null && s.p !== last) n++; last = s.p; } return n; } catch { return 0; } }
  function speakerAt(t) { try { const T = window.TRMWO_STUDIO.TL, S = T.done || [], t0 = T.doneStart || 0; let best = ""; for (const s of S) { if (s.t - t0 > t) break; if (s.lt && !/^Book:/.test(s.lt)) best = s.lt; } return best; } catch { return ""; } }

  // the signals of one window, each 0..1, plus what was found (for the reasons)
  function features(a, b, sents, ms) {
    const ss = sents.filter(x => x.s >= a - .5 && x.s < b), text = ss.map(x => x.x).join(" ").trim(), first = (ss[0] && ss[0].x) || "", head = ss.slice(0, 2).map(x => x.x).join(" ");
    const words = text ? text.split(/\s+/).length : 0, dur = b - a, wps = words / Math.max(1, dur);
    const inW = (ms || []).filter(m => m.t >= a && m.t <= b), kinds = k => inW.filter(m => m.kind === k);
    const lv = smLv(a, b), med = smMed(), eD = lv ? lv.mean - med : 0;
    const quot = ss.map(x => x.x).filter(x => { const n = x.split(/\s+/).length; return n >= 6 && n <= 20 && (RX.contrast.test(x) || RX.teach.test(x) || RX.declare.test(x)); });
    const f = {
      hook: RX.hook.test(first) || /\?$/.test(first.trim()) ? 1 : RX.hookAny.test(head) ? .7 : first && first.split(/\s+/).length <= 12 && /!$/.test(first.trim()) ? .5 : 0,
      quote: quot.length ? Math.min(1, .6 + quot.length * .2) : 0,
      scripture: kinds("verse").length || BOOKS_RX.test(text) && RX.scripture.test(text) ? 1 : RX.scripture.test(text) ? .6 : 0,
      testimony: RX.testimony.test(text) ? 1 : 0,
      declare: RX.declare.test(text) ? 1 : 0,
      altar: RX.altar.test(text) ? 1 : 0,
      emotion: Math.min(1, (text.match(new RegExp(RX.emotion.source, "gi")) || []).length / 3),
      humor: kinds("crowd").length || RX.humor.test(text) ? 1 : 0,
      energy: clamp(eD / 6, 0, 1),
      pace: !words ? .4 : wps < 1.2 ? 0 : wps > 3.6 ? .5 : clamp((wps - 1.2) / 1.2, 0, 1),
      engage: Math.min(1, (text.match(RX.you) || []).length / 6 + (/\?/.test(text) ? .3 : 0)),
      standalone: !first ? .5 : RX.dangle.test(first.trim()) ? .2 : 1,
      marked: kinds("mark").length ? 1 : 0,
      visual: Math.min(1, camSwitches(a, b) / 3)
    };
    return { f, text, first, quot, words, wps, dur, kinds: { verse: kinds("verse"), crowd: kinds("crowd"), key: kinds("key"), mark: kinds("mark") }, eD };
  }

  /* ---------- scoring: each platform weighs the signals its audience rewards ---------- */
  const W = {
    tiktok:   { hook: 22, quote: 12, scripture: 6,  testimony: 12, declare: 8,  altar: 4, emotion: 12, humor: 14, energy: 10, pace: 8, engage: 8, standalone: 10, marked: 8, visual: 6, len: [18, 40] },
    reels:    { hook: 18, quote: 16, scripture: 8,  testimony: 10, declare: 8,  altar: 5, emotion: 10, humor: 10, energy: 8,  pace: 6, engage: 6, standalone: 10, marked: 8, visual: 8, len: [15, 45] },
    shorts:   { hook: 18, quote: 14, scripture: 10, testimony: 10, declare: 7,  altar: 5, emotion: 8,  humor: 8,  energy: 8,  pace: 6, engage: 6, standalone: 12, marked: 8, visual: 5, len: [25, 58] },
    facebook: { hook: 10, quote: 12, scripture: 14, testimony: 16, declare: 10, altar: 10, emotion: 10, humor: 6, energy: 6,  pace: 4, engage: 8, standalone: 10, marked: 8, visual: 4, len: [30, 90] }
  };
  const lenFit = (d, [lo, hi]) => d >= lo && d <= hi ? 1 : d < lo ? clamp(1 - (lo - d) / lo, 0, 1) : clamp(1 - (d - hi) / hi, 0, 1);
  function platScore(F, p) {
    const w = W[p]; let s = 22, max = 22;
    for (const k of Object.keys(F.f)) { s += (w[k] || 0) * F.f[k]; max += w[k] || 0; }
    s = s / max * 100 * 1.3;                                    // a window with half the signals is already a decent clip
    s *= .75 + .25 * lenFit(F.dur, w.len);
    return clamp(Math.round(s + learnAdj(F.f, p)), 5, 98);
  }
  const overall = ps => { const v = Object.values(ps).sort((a, b) => b - a); return Math.round(v[0] * .5 + v[1] * .3 + v[2] * .2); };

  /* ---------- learning from posted results ---------- */
  const FK = ["hook", "quote", "scripture", "testimony", "declare", "altar", "emotion", "humor", "energy", "pace", "engage", "standalone", "visual"];
  function learnFit() {
    const R = VR.learn.results.filter(r => r.f && (r.views > 0 || r.likes > 0)); if (R.length < 3) { VR.learn.w = null; return; }
    const y0 = R.map(r => Math.log10(1 + r.views) + .5 * Math.log10(1 + r.likes)), mu = y0.reduce((a, b) => a + b, 0) / y0.length, sd = Math.sqrt(y0.reduce((a, b) => a + (b - mu) ** 2, 0) / y0.length) || 1;
    const y = y0.map(v => (v - mu) / sd), means = FK.map(k => R.reduce((a, r) => a + (r.f[k] || 0), 0) / R.length);
    const w = FK.map(() => 0); for (let it = 0; it < 400; it++) { const g = w.map(() => 0);
      R.forEach((r, i) => { const x = FK.map((k, j) => (r.f[k] || 0) - means[j]), pr = x.reduce((a, v, j) => a + v * w[j], 0), e = pr - y[i]; x.forEach((v, j) => { g[j] += e * v; }); });
      w.forEach((_, j) => { w[j] -= .05 * (g[j] / R.length + .3 * w[j]); }); }
    VR.learn.w = { w, means, n: R.length }; store.set("vrLearn", VR.learn);
  }
  function learnAdj(f) { const L = VR.learn.w; if (!L) return 0; const v = FK.reduce((a, k, j) => a + ((f[k] || 0) - L.means[j]) * L.w[j], 0); return clamp(v * 10 * Math.min(1, L.n / 10), -15, 15); }
  function learnSummary() { const L = VR.learn.w; if (!L) { const n = VR.learn.results.length; return n ? `${n} result${n > 1 ? "s" : ""} entered; after 3 the scores start to follow your audience.` : "Enter the views and likes of clips you posted, and the scores learn what your audience responds to."; }
    const named = { hook: "strong openings", quote: "quotable lines", scripture: "scripture moments", testimony: "testimonies", declare: "declarations", altar: "altar calls", emotion: "emotional moments", humor: "laughter", energy: "high energy", pace: "a quick pace", engage: "speaking to the viewer", standalone: "clips that make sense alone", visual: "camera changes" };
    const ord = FK.map((k, j) => [k, L.w[j]]).sort((a, b) => b[1] - a[1]), up = ord.filter(x => x[1] > .05).slice(0, 3).map(x => named[x[0]]), dn = ord.filter(x => x[1] < -.05).slice(-2).map(x => named[x[0]]);
    return `Learned from ${L.n} posted clips.` + (up.length ? ` Your audience likes ${up.join(", ")}.` : "") + (dn.length ? ` Less: ${dn.join(", ")}.` : ""); }

  /* ---------- reasons, tips, titles, captions, hashtags (offline) ---------- */
  const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…"; };
  function explain(F, ps, a, sents) {
    const r = [], tips = [], f = F.f;
    if (f.hook >= .7) r.push(["+", "Strong hook in the first seconds: “" + cut(F.first, 70) + "”"]); else if (F.first) r.push(["−", "The opening line is not a hook"]);
    if (F.quot.length) r.push(["+", "Quotable line: “" + cut(F.quot[0], 80) + "”"]);
    if (f.scripture) r.push(["+", F.kinds.verse.length ? "Scripture on screen: " + cut(F.kinds.verse[0].text.replace(/^“|”$/g, ""), 40) : "Quotes scripture"]);
    if (f.testimony) r.push(["+", "A personal testimony (story clips are shared most)"]);
    if (f.declare) r.push(["+", "A declaration people respond to (“amen”, comments)"]);
    if (f.altar) r.push(["+", "Altar-call moment"]);
    if (f.humor) r.push(["+", F.kinds.crowd.length ? "Laughter or applause" : "Humour"]);
    if (f.emotion >= .6) r.push(["+", "Emotional words and moments"]);
    if (f.energy >= .5) r.push(["+", "Energy peak: louder and more intense than the rest"]); else if (F.eD < -2) r.push(["−", "Calmer than the rest of the recording"]);
    if (f.marked) r.push(["+", "You marked this moment"]);
    if (f.visual >= .6) r.push(["+", "Camera changes keep it moving"]);
    if (f.standalone < .5) r.push(["−", "Starts mid-thought (“" + cut(F.first, 30) + "”), so it may not make sense alone"]);
    if (F.words && F.wps < 1.2) r.push(["−", "Long pauses: slow for a short clip"]);
    if (!F.words) r.push(["−", "No transcript here: scored on sound energy only (start listening while recording for better scores)"]);
    // tips
    if (f.hook < .7) { const h = sents.find(x => x.s > a && x.s < a + 25 && (RX.hook.test(x.x) || /\?$/.test(x.x.trim()) || RX.hookAny.test(x.x))); if (h) tips.push("Start at " + hms(h.s) + " so it opens with: “" + cut(h.x, 60) + "”"); else tips.push("Put the strongest line in the title or first caption, since the opening is slow."); }
    if (f.standalone < .5) tips.push("Start one sentence earlier so the clip makes sense on its own.");
    if (F.dur > W.tiktok.len[1]) tips.push("For TikTok and Reels, trim it to under " + W.tiktok.len[1] + " s.");
    if (F.dur < W.facebook.len[0] - 2) tips.push("For Facebook, let it run a little longer (30 s or more).");
    if (!f.scripture && !f.testimony && !f.declare) tips.push("Name the topic in the caption so the right viewers find it.");
    return { reasons: r, tips: tips.slice(0, 3) };
  }
  function meta(F, a, b) {
    const who = speakerAt(a), verse = F.kinds.verse[0], vref = verse ? (String(verse.text).match(/[1-3]?\s?[A-Za-z]+ \d+:\d+(-\d+)?/) || [""])[0] : "";
    const line = F.quot[0] || F.first || F.text;
    const title = cut(line.replace(/^(and|but|so)\s+/i, "").replace(/^\w/, c => c.toUpperCase()), 64) || "A word for you today";
    const caption = cut(line, 140) + (who ? " — " + who : "") + (vref ? " (" + vref + ")" : "");
    const base = ["faith", "jesus", "christian"], add = [];
    if (F.f.scripture) add.push("bible", "bibleverse"); if (vref) add.push(vref.replace(/[^A-Za-z0-9]/g, "").toLowerCase());
    if (F.f.testimony) add.push("testimony"); if (RX.pray.test(F.text)) add.push("prayer"); if (F.f.declare) add.push("declaration", "blessed");
    if (F.f.altar) add.push("salvation"); if (F.f.humor) add.push("christianhumor"); add.push("podcast");
    const tags = { tiktok: ["fyp", "christiantiktok", ...base, ...add], reels: ["reels", "christianreels", ...base, ...add], shorts: ["shorts", ...base, ...add], facebook: [...base, ...add].slice(0, 4) };
    for (const k in tags) tags[k] = [...new Set(tags[k])].slice(0, k === "facebook" ? 4 : 8).map(t => "#" + t);
    return { title, caption, tags };
  }

  /* ---------- candidate windows ---------- */
  function windows(T, sents, old) {
    const out = [], lens = [30, 45, 58];
    if (sents.length >= 3) {
      for (let i = 0; i < sents.length; i++) { const s0 = sents[i].s;
        for (const L of lens) { const endS = sents.find(x => x.e >= s0 + L); const e = endS ? endS.e : Math.min(T, s0 + L); if (e - s0 < 15 || e - s0 > 90 || e > T + .5) continue; out.push([s0, e]); } }
    }
    for (const c of old) out.push([c.s, c.e]);   // the old engine's anchors (verses, key lines, applause, marks, energy)
    if (!out.length) for (let s = 0; s + 30 <= T; s += 15) out.push([s, s + 45 > T ? T : s + 45]);
    return out;
  }
  function analyseOffline() {
    const X = smCtx(), T = X.T; if (T < 20) return [];
    const sents = sentences(), ms = X.ms || [];
    let old = []; try { old = smBuildOld(); } catch {}
    const res = [];
    for (const [a, b] of windows(T, sents, old)) {
      const F = features(a, b, sents, ms), ps = {}; for (const [p] of PLATS) ps[p] = platScore(F, p);
      const sc = overall(ps), ex = explain(F, ps, a, sents), mt = meta(F, a, b);
      res.push({ id: "v" + Math.round(a * 10) + "-" + Math.round(b * 10), s: a, e: b, score: sc, plat: ps, f: F.f, reasons: ex.reasons, tips: ex.tips, ...mt, text: cut(F.first || F.text, 90), why: ex.reasons.filter(x => x[0] === "+").map(x => x[1].split(":")[0]).slice(0, 3), src: "offline" });
    }
    res.sort((x, y) => y.score - x.score); const keep = [];
    for (const c of res) { if (keep.some(k => Math.min(k.e, c.e) - Math.max(k.s, c.s) > .35 * Math.min(k.e - k.s, c.e - c.s))) continue; keep.push(c); if (keep.length >= Math.max(5, SM.cfg.n + 4)) break; }
    return keep;
  }

  /* ---------- AI + offline ---------- */
  async function aiCfgLoad() { try { VR.ai = await (await fetch(helperHttp() + "/ai/config", { cache: "no-store" })).json(); } catch { VR.ai = null; } return VR.ai; }
  async function analyseAI(cands) {
    const sents = sentences(), items = cands.slice(0, 10).map(c => ({ id: c.id, start: Math.round(c.s), end: Math.round(c.e),
      transcript: sents.filter(x => x.s >= c.s - .5 && x.s < c.e).map(x => x.x).join(" ").slice(0, 1800),
      offline: { score: c.score, signals: Object.fromEntries(Object.entries(c.f).map(([k, v]) => [k, +v.toFixed(2)])) } })).filter(x => x.transcript.length > 20);
    if (!items.length) { toast("No transcript to send to the AI (start listening while recording). Offline scores are shown.", 6000); return cands; }
    const r = await fetch(helperHttp() + "/ai/virality", { method: "POST", headers: { "content-type": "application/json", "x-trmwo": "ai" }, body: JSON.stringify({ items, learned: learnSummary() }) });
    const j = await r.json(); if (j.error) throw new Error(j.error);
    VR.engine = j.engine || "AI";
    const by = new Map((j.results || []).map(x => [String(x.id), x]));
    for (const c of cands) { const a = by.get(c.id); if (!a) continue;
      const ps = {}; for (const [p] of PLATS) { const av = +(a.scores && a.scores[p]); ps[p] = isFinite(av) ? clamp(Math.round(.6 * av + .4 * c.plat[p] + learnAdj(c.f) * .5), 5, 99) : c.plat[p]; }
      c.plat = ps; c.score = overall(ps); c.src = "ai"; c.engine = VR.engine;
      if (Array.isArray(a.reasons) && a.reasons.length) c.reasons = [...a.reasons.slice(0, 4).map(t => [/^[-−]/.test(t) ? "−" : "+", String(t).replace(/^[+\-−]\s*/, "")]), ...c.reasons.filter(x => x[0] === "−").slice(0, 1)];
      if (Array.isArray(a.tips) && a.tips.length) c.tips = a.tips.slice(0, 3).map(String);
      if (a.title) c.title = cut(a.title, 70); if (a.caption) c.caption = cut(a.caption, 220);
      if (a.hashtags && typeof a.hashtags === "object") for (const [p] of PLATS) if (Array.isArray(a.hashtags[p]) && a.hashtags[p].length) c.tags[p] = a.hashtags[p].slice(0, 8).map(t => "#" + String(t).replace(/^#/, "").replace(/\s+/g, ""));
      if (a.hook) c.text = cut(a.hook, 90); }
    cands.sort((x, y) => y.score - x.score); return cands;
  }

  /* ---------- run ---------- */
  async function run(quiet) {
    if (VR.busy) return; VR.busy = true; status("Checking…");
    try {
      learnFit();
      let c = analyseOffline();
      if (VR.mode !== "offline" && c.length) { status(VR.mode === "local" ? "The AI on this computer is judging the best moments… (this can take several minutes)" : "Asking the AI to judge the best " + Math.min(10, c.length) + " moments…");
        try { c = await analyseAI(c); status("Judged by " + VR.engine + " + the offline engine."); } catch (e) { status(""); toast("AI check failed (" + e.message + "). Offline scores are shown.", 9000); } }
      const old = new Map(SM.cands.map(x => [x.id, x.sel]));
      c.forEach((x, i) => { x.sel = old.has(x.id) ? old.get(x.id) : i < 3 && x.score >= Math.min(SM.cfg.min, 60); });
      SM.cands = c.slice(0, Math.max(3, SM.cfg.n)); VR.cands = SM.cands;
      if (VR.mode === "offline") status("");
      if (quiet && !rec.mr && SM.maxT >= 20) { try { window.TRMWO_STUDIO.pick("vir"); } catch {} }
      if (!quiet || SM.cands.length) toast(SM.cands.length ? `Virality check: ${SM.cands.length} moments scored (best ${SM.cands[0].score}).` : "Virality check: nothing long enough to score yet.", 4500);
    } finally { VR.busy = false; ui(); }
  }
  function status(t) { const s = q("#vrStatus"); if (s) s.textContent = t; }

  /* ---------- the Virality tab ---------- */
  const PLC = { tiktok: "#e86f8a", reels: "#d6b13f", shorts: "#ff6b6d", facebook: "#7fb0ff" };
  function ring(sc) { const col = sc >= 80 ? "#35c46b" : sc >= 65 ? "#f2b134" : "#9aa3b2"; return `<div class="vrRing" style="--c:${col};--p:${sc * 3.6}deg"><b>${sc}</b></div>`; }
  function ui() {
    const box = q("#smList"); if (!box) return; box.innerHTML = "";
    setTxt(q("#smInfo"), (SM.file && SM.useFile ? SM.file.name + " · " : "") + (SM.cands.length ? SM.cands.length + " moments" : "No moments yet"));
    const back = q("#smBack"); if (back) back.hidden = !(SM.file && SM.useFile);
    if (!SM.cands.length) { box.innerHTML = '<div class="hint">No moments yet. Record at least 30 seconds with listening on (or upload a video), then press <b>Run the check</b>.</div>'; return; }
    for (const c of SM.cands) {
      const card = el("div", "vrCard" + (c.sel ? " sel" : ""));
      const plat = PLATS.map(([p, n]) => `<span class="vrPl" style="--c:${PLC[p]}">${n} <b>${c.plat[p]}</b></span>`).join("");
      const rs = c.reasons.map(([s, t]) => `<li class="${s === "+" ? "up" : "dn"}">${s === "+" ? "✓" : "✗"} ${escH(t)}</li>`).join("");
      const tips = c.tips.length ? `<div class="vrTips"><b>Tips</b>${c.tips.map(t => `<div>• ${escH(t)}</div>`).join("")}</div>` : "";
      card.innerHTML = `<div class="vrTop">${ring(c.score)}<div class="vrMain"><div class="vrQ">“${escH(c.text || c.title)}”</div>
        <div class="vrT">${hms(c.s)} → ${hms(c.e)} · ${Math.round(c.e - c.s)} s${c.src === "ai" ? ' · <span class="vrAi">' + escH((c.engine || "AI").split(" · ")[0]) + ' + offline</span>' : " · offline"}</div><div class="vrPls">${plat}</div></div>
        <label class="vrSel"><input type="checkbox"${c.sel ? " checked" : ""}> Cut</label></div>
        <ul class="vrWhy">${rs}</ul>${tips}
        <details class="vrMeta"><summary>Title, caption and hashtags</summary>
          <div class="vrTabs">${PLATS.map(([p, n], i) => `<button type="button" data-p="${p}"${i ? "" : ' class="on"'}>${n}</button>`).join("")}</div>
          <div class="vrField"><span>Title</span><b data-f="title"></b><button class="btn sm" type="button" data-copy="title">Copy</button></div>
          <div class="vrField"><span>Caption</span><b data-f="caption"></b><button class="btn sm" type="button" data-copy="caption">Copy</button></div>
          <div class="vrField"><span>Hashtags</span><b data-f="tags"></b><button class="btn sm" type="button" data-copy="tags">Copy</button></div></details>
        <div class="vrActs"><button class="btn sm" type="button" data-a="jump">▶ Play it</button><button class="btn sm" type="button" data-a="s-">Start −5 s</button><button class="btn sm" type="button" data-a="s+">Start +5 s</button><button class="btn sm" type="button" data-a="e-">End −5 s</button><button class="btn sm" type="button" data-a="e+">End +5 s</button><button class="btn sm" type="button" data-a="res">+ Results after posting</button></div>`;
      let plat0 = "tiktok"; const fill = () => { card.querySelector('[data-f="title"]').textContent = c.title; card.querySelector('[data-f="caption"]').textContent = c.caption + "\n" + c.tags[plat0].join(" "); card.querySelector('[data-f="tags"]').textContent = c.tags[plat0].join(" "); };
      card.querySelectorAll(".vrTabs button").forEach(b => b.onclick = () => { plat0 = b.dataset.p; card.querySelectorAll(".vrTabs button").forEach(x => x.classList.toggle("on", x === b)); fill(); }); fill();
      card.querySelectorAll("[data-copy]").forEach(b => b.onclick = async () => { const k = b.dataset.copy, t = k === "title" ? c.title : k === "caption" ? c.caption + "\n\n" + c.tags[plat0].join(" ") : c.tags[plat0].join(" "); try { await navigator.clipboard.writeText(t); toast("Copied.", 1200); } catch { toast(t, 6000); } });
      const cb = card.querySelector(".vrSel input"); cb.onchange = () => { c.sel = cb.checked; card.classList.toggle("sel", c.sel); };
      const nudge = (k, d) => { let s = c.s, e = c.e; if (k === "s") s = Math.max(0, s + d); else e = Math.min(smMax(), e + d); if (e - s < 15) { toast("A clip must be at least 15 seconds."); return; }
        c.s = s; c.e = e; const F = features(s, e, sentences(), smCtx().ms || []); for (const [p] of PLATS) c.plat[p] = platScore(F, p); c.score = overall(c.plat); c.f = F.f; const ex = explain(F, c.plat, s, sentences()); c.reasons = ex.reasons; c.tips = ex.tips; ui(); };
      const A = { jump: () => { const E = window.TRMWO_EDIT; if (E && E.EDIT.on && E.EDIT.video) { E.EDIT.video.currentTime = c.s; E.EDIT.video.play().catch(() => {}); } else toast("Open the recording in the editor (it opens after Stop) to play a moment.", 4000); },
        "s-": () => nudge("s", -5), "s+": () => nudge("s", 5), "e-": () => nudge("e", -5), "e+": () => nudge("e", 5), res: () => resultForm(card, c) };
      card.querySelectorAll("[data-a]").forEach(b => b.onclick = () => A[b.dataset.a]());
      box.appendChild(card);
    }
  }
  function resultForm(card, c) {
    if (card.querySelector(".vrRes")) return;
    const f = el("div", "vrRes", `<select class="inp">${PLATS.map(([p, n]) => `<option value="${p}">${n}</option>`).join("")}</select><input class="inp" type="number" min="0" placeholder="Views"><input class="inp" type="number" min="0" placeholder="Likes"><button class="btn sm primary" type="button">Save</button>`);
    f.querySelector("button").onclick = () => { const [sel, v, l] = f.querySelectorAll("select,input"); const views = +v.value || 0, likes = +l.value || 0;
      if (!views && !likes) { toast("Type the views or likes first."); return; }
      VR.learn.results.push({ at: Date.now(), platform: sel.value, views, likes, f: c.f, title: c.title }); VR.learn.results = VR.learn.results.slice(-300); learnFit(); store.set("vrLearn", VR.learn);
      f.remove(); learnUi(); toast("Saved. The scores now take it into account.", 3000); };
    card.appendChild(f);
  }
  function learnUi() { const s = q("#vrLearn"); if (s) s.textContent = learnSummary(); }

  // settings block at the top of the Virality tab
  function settingsUi() {
    const list = q("#smList"); if (!list || q("#vrBox")) return;
    const b = el("div", "vrBox"); b.id = "vrBox";
    const keyRow = (k, label, link, hint) => `<div class="vrRow"><label>${label}</label><input class="inp" data-key="${k}" type="password" autocomplete="off"><button class="btn sm" type="button" data-clear="${k}" title="Remove this key">✕</button></div><div class="hint vrKeyHint"><a href="${link}" target="_blank" rel="noopener">Get a free ${label} key</a> · ${hint}</div>`;
    b.innerHTML = `<div class="vrRow"><label>Engine</label><select class="inp" id="vrMode">
        <option value="free">Free AI</option><option value="local">Local AI</option>
        <option value="paid">Paid AI</option><option value="offline">Offline only</option></select><button class="btn primary" type="button" id="vrRun">Run the check</button></div>
      <details class="stMore vrCfg" id="vrCfg"><summary>Engine settings and keys</summary><div class="vrSet" data-for="free">${keyRow("gemini", "Gemini", "https://aistudio.google.com/apikey", "best free quality; Google may use free-tier prompts to improve its products")}
        ${keyRow("cerebras", "Cerebras", "https://cloud.cerebras.ai", "used when Gemini's free quota for the day runs out")}
        ${keyRow("openrouter", "OpenRouter", "https://openrouter.ai/keys", "optional third backup, 50 free checks a day")}</div>
      <div class="vrSet" data-for="local"><div class="vrRow"><label>Model</label><input class="inp" data-model="ollama" placeholder="blank = the best one installed"></div>
        <div class="hint vrKeyHint">Install <a href="https://ollama.com/download" target="_blank" rel="noopener">Ollama</a>, then in a terminal: <code>ollama pull qwen2.5:3b</code> (or a bigger model on a newer computer). Free, offline, nothing leaves this computer, but a check can take minutes.</div></div>
      <div class="vrSet" data-for="paid"><div class="vrRow"><label>Service</label><select class="inp" id="vrPaid"><option value="claude">Claude (Anthropic)</option><option value="openai">OpenAI</option></select></div>
        ${keyRow("claude", "Claude", "https://console.anthropic.com/settings/keys", "paid per use, a few cents per check")}${keyRow("openai", "OpenAI", "https://platform.openai.com/api-keys", "paid per use, a few cents per check")}</div>
      <div class="vrRow vrSave"><span class="hint">Keys stay on this computer, in the helper, never in the page.</span><span class="spacer"></span><button class="btn sm" type="button" id="vrTest">Test</button><button class="btn sm primary" type="button" id="vrSave">Save</button></div></details>
      <div class="hint" id="vrStatus"></div><div class="hint vrLearnTxt" id="vrLearn"></div>`;
    list.before(b);
    const mode = q("#vrMode"); mode.value = VR.mode;
    const sync = () => { b.querySelectorAll(".vrSet").forEach(x => x.hidden = x.dataset.for !== mode.value); q("#vrCfg").hidden = mode.value === "offline";
      b.querySelectorAll('[data-key="claude"],[data-key="openai"]').forEach(x => { const r = x.closest(".vrRow"), h = r.nextElementSibling, on = x.dataset.key === q("#vrPaid").value; r.hidden = !on; h.hidden = !on; }); };
    mode.onchange = () => { VR.mode = mode.value; store.set("vrMode", VR.mode); sync(); save(true).then(() => aiCfgLoad()).then(a => { if (a) fill(a); }); }; q("#vrPaid").onchange = sync;
    const fill = a => { if (!a) { status("The helper isn't running, so AI engines can't be set up yet."); return; }
      b.querySelectorAll("[data-key]").forEach(x => { x.value = ""; x.placeholder = a.has && a.has[x.dataset.key] ? "Key saved ✓ (paste a new one to change it)" : "Paste the key here"; });
      const om = b.querySelector('[data-model="ollama"]'); om.value = (a.models && a.models.ollama) || ""; q("#vrPaid").value = a.paid || "claude"; sync();
      const h = a.has || {}; q("#vrCfg").open = (VR.mode === "free" && !h.gemini && !h.cerebras && !h.openrouter) || (VR.mode === "paid" && !h[a.paid || "claude"]); };
    async function save(quiet) {
      const body = { engine: VR.mode === "offline" ? undefined : VR.mode, paid: q("#vrPaid").value, keys: {}, models: { ollama: b.querySelector('[data-model="ollama"]').value } };
      b.querySelectorAll("[data-key]").forEach(x => { if (x.value.trim()) body.keys[x.dataset.key] = x.value.trim(); });
      try { const j = await (await fetch(helperHttp() + "/ai/config", { method: "POST", headers: { "content-type": "application/json", "x-trmwo": "ai" }, body: JSON.stringify(body) })).json();
        if (j.error) throw new Error(j.error); fill(j); if (!quiet) toast("Saved.", 1500); return true; } catch (e) { if (!quiet) toast("Couldn't save: " + e.message, 5000); return false; } }
    b.querySelectorAll("[data-clear]").forEach(x => x.onclick = async () => { await fetch(helperHttp() + "/ai/config", { method: "POST", headers: { "content-type": "application/json", "x-trmwo": "ai" }, body: JSON.stringify({ keys: { [x.dataset.clear]: "-" } }) }).catch(() => {}); fill(await aiCfgLoad()); });
    q("#vrSave").onclick = () => save(false);
    q("#vrTest").onclick = async () => { if (!await save(true)) return; status("Testing…");
      try { const j = await (await fetch(helperHttp() + "/ai/test", { method: "POST", headers: { "content-type": "application/json", "x-trmwo": "ai" }, body: JSON.stringify({ engine: VR.mode }) })).json();
        status(j.ok ? "✓ Working: " + j.engine + (j.tried && j.tried.length ? " (skipped: " + j.tried.join("; ") + ")" : "") : "✗ " + j.error); } catch (e) { status("✗ " + e.message); } };
    q("#vrRun").onclick = () => run(false);
    aiCfgLoad().then(fill);
    const oldBtn = q("#smAnalyse"); if (oldBtn) oldBtn.hidden = true;
    learnUi();
  }

  /* ---------- take over from the old engine ---------- */
  const smBuildOld = smBuild;
  smAnalyse = function () { run(true); };
  smUi = ui;
  settingsUi();
  window.TRMWO_VIRALITY = { run, VR, features, analyseOffline, learnFit, learnSummary };
})();
