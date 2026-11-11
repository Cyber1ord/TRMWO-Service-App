/* TRMWO Podcast Recorder – studio layout (option B).
   Runs after the app's own script and rearranges its existing parts; the engine underneath (cameras, mixer, overlays,
   Bible listening, recorder, clips) is unchanged. Adds: the camera multiview beside the program, track rows with a live
   timeline, knobs for the selected track's sound, and Bible listen / Lower thirds / Virality tabs on the right. */
(function () {
  "use strict";
  const q = s => document.querySelector(s), el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const safe = (name, fn) => { try { fn(); } catch (e) { console.warn("studio: " + name, e); } };
  const app = q("main.app"); if (!app) return;
  const left = app.children[0], right = app.children[1];
  document.body.classList.add("studio");
  const hdr = () => { const t = q("#topbar"); if (t) document.documentElement.style.setProperty("--hdr", t.offsetHeight + "px"); };
  hdr(); window.addEventListener("resize", hdr); setTimeout(hdr, 500);

  /* ---------- top row: program · cut/transition · cameras ---------- */
  safe("top row", () => {
    const top = el("section", "stTop"), pgmMon = q(".mon.pgm"), vx = q("#vxCol"), inputs = q("#inputs");
    const sw = el("div", "stSw");
    const cutB = el("button", "vxb stCut", "Cut<small>Space</small>"); cutB.type = "button"; cutB.title = "Switch to the green preview camera at once";
    cutB.onclick = () => { try { cut(); } catch (e) {} };
    sw.append(cutB, vx, el("div", "hint", 'Sends the <b style="color:#35c46b">green</b> preview to <b style="color:#ff6b6d">program</b>'));
    const mv = el("div", "stMulti");
    const head = el("div", "stHead", '<span>Cameras</span><small>click one to preview it · keys 1–9 · Shift+number cuts</small><span class="spacer"></span>');
    const add = el("button", "btn sm primary", "+ Add camera or source"); add.type = "button"; add.onclick = () => openAddInput("camera");
    head.appendChild(add); mv.append(head, inputs);
    top.append(pgmMon, sw, mv); left.prepend(top);
    const oa = q("#onAir"); if (oa) { const row = el("div", "stOnAir"); row.appendChild(oa); top.after(row); }
    const qp = q("#vxQuick"); if (qp) qp.innerHTML = "Transition<small>Enter</small>";
  });

  /* ---------- tracks + live timeline ---------- */
  const PAL = ["#c2894a", "#3fa7d6", "#a77ce8", "#5cc26f", "#e86f8a", "#d6b13f", "#5fc7c0", "#9aa3b2"];
  const colorOfInput = id => { const i = inputs.findIndex(x => x.id === id); return PAL[(i < 0 ? 0 : i) % PAL.length]; };
  const badgeOf = st => { const t = st.inp && st.inp.type; return st.key === "mic" ? "MIC" : t === "camera" ? "CAM" : t === "audioin" ? "MIC" : t === "audio" ? "MP3" : t === "video" ? "VID" : t === "screen" ? "SCR" : "AUD"; };
  let kBox = null, kInfo = null;
  const EDIT = { on: false, src: "", file: "", dur: 0, keep: [], sel: -1, undo: [], video: null, box: null, jobs: [],
    kept() { return this.keep.reduce((t, k) => t + k[1] - k[0], 0); } };
  const TL = { rows: [], sel: store.get("stSel", "mic"), samples: [], recStart: 0, canvas: null, wrap: null, rowsBox: null, sig: "" };
  safe("tracks", () => {
    const box = el("section", "stTracks");
    const list = el("div", "stTL"), head = el("div", "stHead", '<span>Tracks</span><span class="spacer"></span>');
    const add = el("button", "btn sm primary", "+ Add track"); add.type = "button"; add.title = "Add a camera, microphone, phone camera, remote guest, file or screen"; add.onclick = () => openAddInput();
    head.appendChild(add); TL.rowsBox = el("div", "stRows"); list.append(head, TL.rowsBox);
    TL.wrap = el("div", "stCanvasWrap"); TL.canvas = el("canvas"); TL.wrap.appendChild(TL.canvas);
    box.append(list, TL.wrap); left.appendChild(box);
    TL.rowsBox.addEventListener("scroll", () => drawTL());
  });
  function trackList() {
    const out = [{ k: "pgm", name: "Program (recorded)", badge: "PGM", color: "#e5484d", kind: "pgm" }];
    strips.forEach((st, key) => { if (key === "master") return; const c = st.inp ? colorOfInput(st.inp.id) : "#5cc26f"; out.push({ k: key, name: st.name || key, badge: badgeOf(st), color: c, kind: "audio", st }); });
    out.push({ k: "lt", name: "Lower thirds", badge: "LT", color: "#f2b134", kind: "lt" }, { k: "vs", name: "Bible verses", badge: "BIB", color: "#7fb0ff", kind: "vs" });
    return out;
  }
  function renderRows() {
    const L = trackList(), sig = L.map(t => t.k + ":" + t.name).join("|");
    if (sig === TL.sig) return; TL.sig = sig; TL.rows = L; const box = TL.rowsBox; if (!box) return; box.innerHTML = "";
    if (!L.some(t => t.k === TL.sel && t.kind === "audio")) TL.sel = (L.find(t => t.kind === "audio") || {}).k || "pgm";
    for (const t of L) {
      const r = el("div", "stRow" + (t.k === TL.sel ? " sel" : "")); r.dataset.k = t.k;
      r.innerHTML = `<span class="bdg" style="background:${t.color}">${t.badge}</span><span class="nm"><b></b><span class="ctl"></span></span>` + (t.kind === "audio" ? '<span class="lv"><i style="height:0"></i></span>' : "");
      r.querySelector("b").textContent = t.name;
      const ctl = r.querySelector(".ctl");
      if (t.kind === "audio") {
        const cf = mixCfg(t.k);
        const m = el("button", "ms mute" + (cf.m ? " on" : ""), "M"); m.type = "button"; m.title = "Mute this track"; m.setAttribute("aria-label", "Mute " + t.name);
        m.onclick = e => { e.stopPropagation(); mixToggleMute(t.k); m.classList.toggle("on", !!mixCfg(t.k).m); };
        const s = el("button", "ms" + (SOLO.has(t.k) ? " on" : ""), "S"); s.type = "button"; s.title = "Solo in the headphones (the recording is not changed)"; s.setAttribute("aria-label", "Solo " + t.name);
        s.onclick = e => { e.stopPropagation(); soloToggle(t.k); s.classList.toggle("on", SOLO.has(t.k)); };
        const v = el("input"); v.type = "range"; v.min = 0; v.max = 150; v.value = cf.v; v.title = "Volume"; v.setAttribute("aria-label", "Volume of " + t.name);
        v.oninput = () => { mixSet(t.k, "v", +v.value); const st = strips.get(t.k); if (st) applyStrip(st); };
        v.onclick = e => e.stopPropagation(); v.ondblclick = () => { v.value = 100; v.oninput(); };
        ctl.append(m, s, v);
      } else ctl.innerHTML = `<small style="color:var(--muted);font-size:11px">${t.kind === "pgm" ? "camera switches, as recorded" : t.kind === "lt" ? "guest names and books" : "verses on screen"}</small>`;
      r.onclick = () => { if (t.kind !== "audio") return; TL.sel = t.k; store.set("stSel", t.k); box.querySelectorAll(".stRow").forEach(x => x.classList.toggle("sel", x.dataset.k === t.k)); renderKnobs(); };
      box.appendChild(r);
    }
    renderKnobs();
  }

  // a sample every 250 ms: who is on program, each track's level, lower thirds and verses on screen
  const recOn = () => !!(rec && (rec.mr || rec.hws));
  function sample() {
    const t = performance.now() / 1000, on = recOn();
    if (on && !TL.recStart) { TL.recStart = t; TL.samples = []; }
    if (!on && TL.recStart) { TL.doneStart = TL.recStart; TL.recStart = 0; TL.done = TL.samples; TL.samples = []; const src = rec.hpath; if (src) setTimeout(() => editOpen(src), 2500); }
    const lv = {};
    strips.forEach((st, k) => { if (k !== "master" && st.an) { try { lv[k] = readDb(st.an).pk; } catch {} } });
    let ltName = "";
    try { if (OV.lt.on) { const m = nmById(NM.drawId); ltName = m ? m.name : "Guest"; } } catch {}
    try { if (!ltName && LTX && LTX.BK.on) ltName = "Book: " + ((LTX.BK.items[LTX.BK.idx] || {}).title || ""); } catch {}
    let vs = ""; try { if (S.live) vs = Bible.label(S.live.bi, S.live.c, S.live.vs, S.live.ve); } catch {}
    TL.samples.push({ t, p: programId, lv, lt: ltName, vs });
    if (!on) { const cut = t - 120; while (TL.samples.length && TL.samples[0].t < cut) TL.samples.shift(); }
    // track meters
    if (TL.rowsBox) TL.rowsBox.querySelectorAll(".stRow").forEach(r => { const i = r.querySelector(".lv i"); if (!i) return; const db = lv[r.dataset.k]; i.style.height = (db == null ? 0 : Math.max(0, Math.min(100, (db + 60) / 60 * 100))) + "%"; });
  }
  const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  function drawTL() {
    const cv = TL.canvas, wrap = TL.wrap; if (!cv || !wrap || !wrap.offsetParent) return;
    const dpr = devicePixelRatio || 1, W = wrap.clientWidth, H = wrap.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const ed = EDIT.on, S0 = ed ? (TL.done || []) : TL.samples, on = !!TL.recStart, now = ed ? (TL.doneStart || 0) + EDIT.dur : performance.now() / 1000;
    const t0 = ed ? (TL.doneStart || 0) : on ? TL.recStart : now - 120, span = ed ? Math.max(1, EDIT.dur) : on ? Math.max(120, (now - t0) * 1.08) : 120, X = t => (t - t0) / span * W;
    // ruler
    c.fillStyle = "#222327"; c.fillRect(0, 0, W, 30); c.fillStyle = "#34363c"; c.fillRect(0, 29, W, 1);
    const step = span > 1800 ? 300 : span > 600 ? 120 : span > 240 ? 60 : 15;
    c.font = "500 10px 'JetBrains Mono', monospace"; c.fillStyle = "#a3a5ac"; c.textBaseline = "top";
    for (let s = 0; s <= span; s += step) { const x = Math.round(s / span * W) + .5; c.fillStyle = "#5d6068"; c.fillRect(x, 18, 1, 11); c.fillStyle = "#a3a5ac"; c.fillText(on || ed ? fmt(s) : "−" + fmt(span - s), x + 3, 4); }
    { const lab = ed ? "EDITING · " + fmt(EDIT.kept()) + " kept of " + fmt(EDIT.dur) : on ? "● RECORDING " + fmt(now - t0) : "LIVE · last 2 minutes · press Record to keep it"; c.font = "700 10px Inter, sans-serif";
      const lw = c.measureText(lab).width + 14; c.fillStyle = on ? "#3a1416" : "#2a2b30"; c.fillRect(W - lw - 6, 3, lw, 14); c.fillStyle = on ? "#ff6b6d" : "#c9cbd1"; c.fillText(lab, W - lw + 1, 5); }
    // lanes
    const top = 30 - (TL.rowsBox ? TL.rowsBox.scrollTop : 0), RH = 46;
    TL.rows.forEach((tr, i) => {
      const y = top + i * RH; if (y + RH < 30 || y > H) return;
      c.fillStyle = tr.k === TL.sel ? "#221f2b" : "#1b1c1f"; c.fillRect(0, Math.max(30, y), W, RH); c.fillStyle = "#2c2e33"; c.fillRect(0, y + RH - 1, W, 1);
      if (!S0.length) return;
      const y0 = y + 5, h = RH - 11;
      if (tr.kind === "pgm" || tr.kind === "lt" || tr.kind === "vs") {
        let a = 0;
        for (let j = 1; j <= S0.length; j++) {
          const cur = S0[a], nx = S0[j], key = tr.kind === "pgm" ? cur.p : tr.kind === "lt" ? cur.lt : cur.vs;
          const nk = nx ? (tr.kind === "pgm" ? nx.p : tr.kind === "lt" ? nx.lt : nx.vs) : Symbol();
          if (nk === key) continue;
          if (key != null && key !== "") {
            const xa = X(cur.t), xb = X(nx ? nx.t : now), w = Math.max(2, xb - xa);
            const col = tr.kind === "pgm" ? colorOfInput(key) : tr.color;
            c.fillStyle = col + (tr.kind === "pgm" ? "55" : ""); c.strokeStyle = col; c.lineWidth = 1;
            c.beginPath(); c.roundRect(xa, y0, w, h, 5); c.fill(); if (tr.kind === "pgm") c.stroke();
            if (w > 50) { c.save(); c.beginPath(); c.rect(xa, y0, w, h); c.clip(); c.fillStyle = tr.kind === "pgm" ? "#f4f5f7" : "#17181b"; c.font = "700 11px Inter, sans-serif"; c.textBaseline = "middle";
              const label = tr.kind === "pgm" ? ((byId(key) || {}).name || "") : key; c.fillText(label, xa + 8, y0 + h / 2); c.restore(); }
          }
          a = j;
        }
      } else {
        c.fillStyle = tr.color; const mid = y0 + h / 2;
        let lastX = -9;
        for (const s of S0) { const x = X(s.t); if (x - lastX < 2) continue; lastX = x; const db = s.lv[tr.k]; if (db == null || db < -60) continue;
          const a = Math.max(1, (db + 60) / 60 * h / 2); c.fillRect(x, mid - a, 2, a * 2); }
      }
    });
    if (on) { const x = X(now); c.fillStyle = "#ff4d4f"; c.fillRect(x, 0, 2, H); }
    if (ed) editDraw(c, W, H, t => t / span * W);
  }
  safe("timeline", () => { renderRows(); setInterval(() => { safe("rows", renderRows); sample(); }, 250); (function loop() { safe("draw", drawTL); setTimeout(() => requestAnimationFrame(loop), 90); })(); });

  /* ---------- knobs for the selected track ---------- */
  const KNOBS = [
    ["Gate", [["gTh", "Threshold", -80, -10, "dB", "gate"]]],
    ["Compressor", [["amt", "Amount", 0, 100, "%", "comp"]]],
    ["EQ", [["lo", "Low", -15, 15, "dB"], ["mid", "Mid", -15, 15, "dB"], ["hi", "High", -15, 15, "dB"], ["hp", "Low cut", 0, 300, "Hz"]]],
    ["Sends", [["rev", "Reverb", 0, 100, "%"], ["echo", "Echo", 0, 100, "%"]]]
  ];
  const ampOf = fx => Math.round(Math.max(0, Math.min(100, -fx.cTh * 2)));
  const knobVal = (fx, k) => k === "amt" ? ampOf(fx) : fx[k];
  function knobPatch(fx, k, v, sw) {
    const p = {};
    if (k === "amt") { p.cTh = -v / 2; p.cR = +(2 + v / 25).toFixed(1); p.mk = +(v / 12).toFixed(1); } else p[k] = v;
    if (sw && !fx[sw]) p[sw] = true;   // turning the knob switches that effect on
    return p;
  }
  safe("knobs", () => {
    const b = el("section", "stKnobs"); kInfo = el("div", "stKInfo"); const pnl = el("div", "stKPanel"); kBox = el("div", "stKBox"); pnl.appendChild(kBox); b.append(kInfo, pnl); left.appendChild(b); renderKnobs();
  });
  function renderKnobs() {
    if (!kBox) return; const key = TL.sel, st = strips.get(key);
    if (!st) { kInfo.innerHTML = "<b>No sound track yet</b><span style='font-size:12px;color:var(--muted)'>Add a microphone with + Add track. Its gate, compressor, EQ and reverb show here.</span>"; kBox.innerHTML = ""; return; }
    const fx = fxOf(key);
    kInfo.innerHTML = `<b></b><label><input type="checkbox" data-sw="on"> Effects on</label><label><input type="checkbox" data-sw="gate"> Noise gate</label><label><input type="checkbox" data-sw="comp"> Compressor</label><label><input type="checkbox" data-sw="lim"> Limiter</label>`;
    kInfo.querySelector("b").textContent = st.name || key;
    kInfo.querySelectorAll("[data-sw]").forEach(cb => { cb.checked = !!fx[cb.dataset.sw]; cb.onchange = () => { fxSet(key, { [cb.dataset.sw]: cb.checked }); renderKnobs(); }; });
    kBox.innerHTML = "";
    for (const [title, ks] of KNOBS) {
      const g = el("div", "stKGrp", `<b>${title.toUpperCase()}</b><div></div>`), row = g.querySelector("div");
      for (const [k, label, min, max, unit, sw] of ks) {
        const w = el("div", "stKnob", `<span>${label.toUpperCase()}</span><div class="kb" tabindex="0" role="slider"><i></i></div><output></output>`);
        const kb = w.querySelector(".kb"), out = w.querySelector("output");
        kb.setAttribute("aria-label", title + " " + label); kb.setAttribute("aria-valuemin", min); kb.setAttribute("aria-valuemax", max);
        const show = v => { const f = (v - min) / (max - min); kb.style.transform = `rotate(${-135 + f * 270}deg)`; out.textContent = (unit === "dB" && v > 0 ? "+" : "") + (Math.round(v * 10) / 10) + " " + unit; kb.setAttribute("aria-valuenow", v);
          kb.classList.toggle("off", !!sw && !fxOf(key)[sw]); };
        const set = v => { v = Math.max(min, Math.min(max, v)); show(v); fxSet(key, knobPatch(fxOf(key), k, v, sw)); };
        show(knobVal(fx, k));
        kb.addEventListener("pointerdown", e => { kb.setPointerCapture(e.pointerId); const y0 = e.clientY, v0 = knobVal(fxOf(key), k);
          const mv = ev => set(v0 + (y0 - ev.clientY) / 160 * (max - min)); const up = () => { kb.removeEventListener("pointermove", mv); kb.removeEventListener("pointerup", up); renderKnobs(); };
          kb.addEventListener("pointermove", mv); kb.addEventListener("pointerup", up); });
        kb.addEventListener("wheel", e => { e.preventDefault(); set(knobVal(fxOf(key), k) - Math.sign(e.deltaY) * (max - min) / 50); }, { passive: false });
        kb.addEventListener("keydown", e => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); set(knobVal(fxOf(key), k) + d * (max - min) / 50); } });
        kb.addEventListener("dblclick", () => { set(k === "amt" ? ampOf(FX_DEF) : FX_DEF[k]); });
        row.appendChild(w);
      }
      kBox.appendChild(g);
    }
  }

  /* ---------- editor: after Stop, play the recording, split and delete parts, export ---------- */
  const post = (p, body) => fetch(helperHttp() + p, { method: "POST", headers: { "x-trmwo": "edit", "content-type": "application/json" }, body: JSON.stringify(body || {}) }).then(r => r.json());
  async function editOpen(src) {
    if (recOn()) return;
    let j = null; for (let i = 0; i < 3 && !(j && j.path); i++) { try { j = await post("/edit/prepare", { src }); } catch { j = null; } if (!(j && j.path)) await new Promise(r => setTimeout(r, 2500)); }
    if (!j || !j.path) { toast("Couldn't open the recording for editing" + (j && j.error ? ": " + j.error : "."), 6000); return; }
    EDIT.src = src; EDIT.file = j.path; EDIT.dur = j.dur || 0; EDIT.keep = [[0, EDIT.dur]]; EDIT.sel = -1; EDIT.undo = []; editShow(true);
    toast("Recording saved. It is open for editing; press Back to cameras to record again.", 5000);
  }
  function editShow(on) {
    EDIT.on = on; const top = q(".stTop"); if (!top) return;
    top.querySelectorAll(":scope>.mon,:scope>.stSw,:scope>.stMulti").forEach(x => x.style.display = on ? "none" : "");
    if (!EDIT.box) {
      EDIT.box = el("div", "stEdit");
      EDIT.box.innerHTML = `<div class="stPlayer"><video playsinline preload="auto"></video><span class="stPb">PLAYBACK</span></div>
        <div class="stEdPanel"><div class="stHead"><span>Edit the recording</span><span class="spacer"></span><button class="btn sm" type="button" data-a="back">◀ Back to cameras</button></div>
        <div class="stEdBtns"><button class="btn primary" type="button" data-a="play">▶ Play</button><button class="btn" type="button" data-a="split" title="Split the part under the playhead (S)">✂ Split <kbd>S</kbd></button><button class="btn" type="button" data-a="del" title="Delete the selected part and close the gap (Delete)">Delete part <kbd>Del</kbd></button><button class="btn" type="button" data-a="undo" title="Ctrl+Z">Undo</button></div>
        <div class="stEdInfo" aria-live="polite"></div>
        <div class="stHead" style="margin-top:4px"><span>Export</span></div>
        <div class="stEdBtns"><button class="btn primary" type="button" data-a="mp4">Full episode · MP4</button><button class="btn" type="button" data-a="mp3">Audio only · MP3</button><button class="btn" type="button" data-a="shorts">Shorts · 9:16 ▸</button></div>
        <div class="stJobs"></div></div>`;
      top.appendChild(EDIT.box);
      const v = EDIT.video = EDIT.box.querySelector("video");
      const act = { back: () => { v.pause(); editShow(false); }, play: () => v.paused ? editPlay() : v.pause(), split: editSplit, del: editDelete, undo: editUndo,
        mp4: () => editExport("mp4"), mp3: () => editExport("mp3"), shorts: () => { try { window.TRMWO_STUDIO.pick("vir"); } catch {} } };
      EDIT.box.querySelectorAll("[data-a]").forEach(b => b.onclick = () => act[b.dataset.a]());
      v.addEventListener("play", editInfo); v.addEventListener("pause", editInfo);
      v.addEventListener("timeupdate", editSkip);
    }
    EDIT.box.style.display = on ? "" : "none";
    if (on) { EDIT.video.src = helperHttp() + "/edit/media?path=" + encodeURIComponent(EDIT.file); editInfo(); }
    else if (EDIT.video) { EDIT.video.removeAttribute("src"); EDIT.video.load(); }
  }
  // playing skips the deleted parts and stops at the end of the last kept part
  function editSkip() { const v = EDIT.video; if (!v || v.paused) return; const t = v.currentTime;
    if (EDIT.keep.some(k => t >= k[0] && t < k[1] - 0.05)) return;
    const nx = EDIT.keep.find(k => k[0] > t); if (nx) v.currentTime = nx[0]; else v.pause(); }
  function editPlay() { const v = EDIT.video; if (!EDIT.keep.some(k => v.currentTime >= k[0] && v.currentTime < k[1] - .05)) { const nx = EDIT.keep.find(k => k[0] > v.currentTime) || EDIT.keep[0]; if (nx) v.currentTime = nx[0]; } v.play().catch(() => {}); }
  const segAt = t => EDIT.keep.findIndex(k => t >= k[0] && t <= k[1]);
  function editPush() { EDIT.undo.push(JSON.stringify(EDIT.keep)); if (EDIT.undo.length > 100) EDIT.undo.shift(); }
  function editSplit() { const t = EDIT.video.currentTime, i = segAt(t); if (i < 0) { toast("Move the playhead onto a part first."); return; }
    const [a, b] = EDIT.keep[i]; if (t - a < .3 || b - t < .3) { toast("Too close to the edge of the part to split."); return; }
    editPush(); EDIT.keep.splice(i, 1, [a, t], [t, b]); EDIT.sel = i + 1; editInfo(); }
  function editDelete() { const i = EDIT.sel; if (i < 0 || !EDIT.keep[i]) { toast("Click a part on the timeline first, then delete it."); return; }
    if (EDIT.keep.length === 1) { toast("That is the only part left."); return; }
    editPush(); EDIT.keep.splice(i, 1); EDIT.sel = -1; editInfo(); }
  function editUndo() { const u = EDIT.undo.pop(); if (!u) { toast("Nothing to undo."); return; } EDIT.keep = JSON.parse(u); EDIT.sel = -1; editInfo(); }
  function editInfo() { if (!EDIT.box) return; const v = EDIT.video, cut = EDIT.dur - EDIT.kept();
    EDIT.box.querySelector('[data-a="play"]').textContent = v && !v.paused ? "❚❚ Pause" : "▶ Play";
    EDIT.box.querySelector(".stEdInfo").innerHTML = `<b>${fmt(EDIT.kept())}</b> kept of ${fmt(EDIT.dur)} recorded · ${EDIT.keep.length} part${EDIT.keep.length > 1 ? "s" : ""}` + (cut > .5 ? ` · ${fmt(cut)} cut` : "") +
      (EDIT.sel >= 0 && EDIT.keep[EDIT.sel] ? `<br>Selected: ${fmt(EDIT.keep[EDIT.sel][0])} → ${fmt(EDIT.keep[EDIT.sel][1])}` : "<br>Click a part on the timeline to select it.");
  }
  function editDraw(c, W, H, X) {
    const top = 30, v = EDIT.video;
    // deleted stretches: dark and hatched across every lane
    let prev = 0; const gaps = [];
    for (const [a, b] of EDIT.keep) { if (a - prev > .05) gaps.push([prev, a]); prev = b; } if (EDIT.dur - prev > .05) gaps.push([prev, EDIT.dur]);
    for (const [a, b] of gaps) { const x = X(a), w = X(b) - x; c.fillStyle = "#0b0c0ecc"; c.fillRect(x, top, w, H - top);
      c.save(); c.beginPath(); c.rect(x, top, w, H - top); c.clip(); c.strokeStyle = "#ff8a3d55"; c.lineWidth = 1; for (let k = -H; k < w + H; k += 9) { c.beginPath(); c.moveTo(x + k, top); c.lineTo(x + k + (H - top), H); c.stroke(); } c.restore();
      c.fillStyle = "#ffb27a"; c.font = "700 10px Inter, sans-serif"; if (w > 40) c.fillText("✂ cut", x + 4, top + 4); }
    // part boundaries and the selected part
    c.fillStyle = "#ffffff55"; for (const [a, b] of EDIT.keep) { c.fillRect(X(a), top, 1, H - top); c.fillRect(X(b) - 1, top, 1, H - top); }
    const s = EDIT.keep[EDIT.sel]; if (s) { c.strokeStyle = "#ffffff"; c.lineWidth = 2; c.strokeRect(X(s[0]) + 1, top + 1, X(s[1]) - X(s[0]) - 2, H - top - 2); }
    if (v) { const x = X(v.currentTime || 0); c.fillStyle = "#f4f5f7"; c.fillRect(x, 0, 2, H); c.beginPath(); c.moveTo(x - 6, 0); c.lineTo(x + 8, 0); c.lineTo(x + 1, 9); c.fill(); }
  }
  async function editExport(fmt0) {
    if (!EDIT.file) return;
    let j; try { j = await post("/edit/render", { src: EDIT.file, keep: EDIT.keep, format: fmt0, name: (q("#rcName").value || "TRMWO Podcast") + " " + new Date().toISOString().slice(0, 10) }); } catch { j = { error: "The helper isn't answering." }; }
    if (!j || j.error || !j.id) { toast(j && j.error || "Export didn't start.", 6000); return; }
    const row = el("div", "stJob", `<span>${fmt0 === "mp3" ? "Audio (MP3)" : "Full episode (MP4)"}</span><span class="bar"><i></i></span><span class="st">0%</span>`);
    EDIT.box.querySelector(".stJobs").prepend(row);
    const tick = async () => { let s; try { s = await (await fetch(helperHttp() + "/edit/state?id=" + j.id)).json(); } catch { return setTimeout(tick, 2000); }
      row.querySelector(".bar i").style.width = (s.pct || 0) + "%";
      if (s.state === "done") { const st = row.querySelector(".st"); st.innerHTML = ""; const b = el("button", "btn sm primary", "Show file"); b.type = "button"; b.onclick = () => post("/edit/open", { id: j.id }); st.appendChild(b); toast("Exported: " + s.out.split(/[\\/]/).pop(), 5000); return; }
      if (s.state === "failed" || s.state === "cancelled") { row.querySelector(".st").textContent = s.state === "failed" ? "Failed" : "Cancelled"; if (s.err) toast("Export failed: " + s.err, 8000); return; }
      row.querySelector(".st").textContent = (s.pct || 0) + "%"; setTimeout(tick, 1000); };
    tick();
  }
  // click the timeline: jump there and select the part under the mouse
  safe("edit clicks", () => { if (!TL.wrap) return; TL.wrap.addEventListener("pointerdown", e => { if (!EDIT.on || !EDIT.video) return; const r = TL.wrap.getBoundingClientRect(), t = (e.clientX - r.left) / r.width * EDIT.dur;
    EDIT.video.currentTime = Math.max(0, Math.min(EDIT.dur, t)); EDIT.sel = segAt(t); editInfo(); }); });
  // keys while editing (they take over from the camera shortcuts)
  window.addEventListener("keydown", e => {
    if (!EDIT.on || e.target.closest("input,textarea,select,[contenteditable],dialog")) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey, v = EDIT.video; let done = true;
    if (k === " ") v.paused ? editPlay() : v.pause(); else if (k === "s" || k === "S") editSplit(); else if (k === "Delete" || k === "Backspace") editDelete();
    else if (ctrl && (k === "z" || k === "Z")) editUndo(); else if (k === "ArrowLeft") v.currentTime = Math.max(0, v.currentTime - 5); else if (k === "ArrowRight") v.currentTime = Math.min(EDIT.dur, v.currentTime + 5); else done = false;
    if (done) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.TRMWO_EDIT = { open: editOpen, EDIT, split: editSplit, del: editDelete, undo: editUndo, exp: editExport };

  /* ---------- right side: Bible listen · Lower thirds · Virality ---------- */
  safe("tabs", () => {
    const tabs = el("div", "stTabs"); tabs.setAttribute("role", "tablist");
    const panes = {};
    const names = [["bible", "Bible listen"], ["lt", "Lower thirds"], ["vir", "Virality"]];
    for (const [k] of names) panes[k] = el("div", "stPane");
    [...right.children].forEach(ch => panes.bible.appendChild(ch));
    // lower thirds: the On air buttons (points, ticker, graphics, sounds) and the overlays panel
    const oc = q("#ocHead"); if (oc) { const ocp = oc.closest(".panel"); ocp.classList.add("stOcPanel"); panes.lt.appendChild(ocp); }
    const ov = q('section[data-drawer="overlays"]'); if (ov) { ov.hidden = false; panes.lt.appendChild(ov); }
    // virality: the review list, uploading a file or link, and the clip settings
    panes.vir.appendChild(el("div", "stVirIntro", "The virality check runs by itself when you stop recording. You can also check an uploaded video or a link (YouTube, Facebook)."));
    const sm = q("#dlgSm .pb"), hl = q("#dlgHl .pb");
    if (sm) { sm.dataset.moved = "1"; panes.vir.appendChild(sm); const d = q("#smSrc"); if (d) { d.open = true; const s = d.querySelector("summary"); if (s) s.textContent = "Upload a video or paste a link"; } }
    if (hl) { hl.dataset.moved = "1"; panes.vir.appendChild(hl);
      // the clip tools and settings fold away so the tab shows the scores first; finished clips stay in view
      const note = hl.querySelector(".sysr"); if (note) note.remove();
      const more = el("details", "stMore"); more.appendChild(el("summary", "", "Clip tools and settings"));
      [...hl.children].forEach(ch => more.appendChild(ch));
      hl.append(more);
      const jobs = more.querySelector("#hlJobs"); if (jobs) { const h = jobs.previousElementSibling; if (h && h.classList.contains("sub")) hl.append(h); hl.append(jobs); } }
    panes.vir.querySelectorAll("[data-close]").forEach(b => b.remove());
    const pick = k => { for (const [n] of names) { panes[n].hidden = n !== k; } tabs.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.k === k))); store.set("stTab", k); };
    for (const [k, label] of names) { const b = el("button", "", label); b.type = "button"; b.dataset.k = k; b.setAttribute("role", "tab"); b.onclick = () => pick(k); tabs.appendChild(b); }
    right.append(tabs, panes.bible, panes.lt, panes.vir);
    pick(store.get("stTab", "bible"));
    // the app opens these as dialogs or drawers: show the tab instead
    const dSm = q("#dlgSm"), dHl = q("#dlgHl");
    if (dSm) { dSm.showModal = () => { pick("vir"); try { smUi(); } catch {} }; }
    if (dHl) { dHl.showModal = () => pick("vir"); }
    const od = openDrawer;
    openDrawer = function (key, o) { if (key === "overlays") { pick("lt"); return; } return od.call(this, key, o); };
    const rb = q('.rail [data-open="overlays"]'); if (rb) rb.onclick = e => { e.stopImmediatePropagation(); pick("lt"); };
    // simple view (the default): only what a podcast needs; Full view shows every control and status light
    const sv = el("button", "btn stViewBtn"); sv.type = "button"; sv.id = "stView";
    const setView = simple => { document.body.classList.toggle("stSimple", simple); sv.textContent = simple ? "Full view" : "Simple view";
      sv.title = simple ? "Show every control and status light" : "Hide the extra controls"; store.set("stSimple", simple);
      if (simple) { const on = q('[data-ov].on'); if (on && !/^(minister|topic|books)$/.test(on.dataset.ov)) { const m = q('[data-ov="minister"]'); if (m) m.click(); }
        const g = q('[data-g].on'); if (g && g.dataset.g !== "0") { const g0 = q('[data-g="0"]'); if (g0) g0.click(); } } };
    sv.onclick = () => setView(!document.body.classList.contains("stSimple"));
    const tb = q("#topbar .recgrp"); if (tb) tb.before(sv);
    setView(store.get("stSimple", true) !== false);
    window.TRMWO_STUDIO = { pick, drawTL, TL, setView };
  });
})();
