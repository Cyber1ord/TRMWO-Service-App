// Sound straight from the mixer: the helper takes the stream's sound itself from a sound input (here a made-up 600 Hz input; the app's
// microphone plays 1000 Hz, so the two can be told apart). Checked on what the platform receives: the mixer's sound, no gap, the stream
// status says where the sound comes from; and when the input can't be opened, the app's own sound takes over at once.
exports.minutes = 4;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
function pcm(file) { const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], { maxBuffer: 512e6 }); const b = r.stdout; return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4)); }
const freq = (x, a, b) => { let z = 0; for (let i = a + 1; i < b; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) z++; return z / 2 / ((b - a) / 48000); };
function gaps(x) { let g = 0; const at = []; for (let i = 3 * 48000; i + 480 <= x.length - 2 * 48000; i += 480) { let s = 0; for (let k = 0; k < 480; k++) s += x[i + k] * x[i + k]; if (Math.sqrt(s / 480) < 0.00316) { g++; if (at.length < 5) at.push((i / 48000).toFixed(2)); } } return { g, at }; }
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-mix-")), tone = toneWav(path.join(dir, "tone.wav"));
  const app = await startApp({ env: { TRMWO_TEST_MIXER: "1" }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  const live = async (port, dev) => {
    await app.D(([port, dev]) => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", false); set("#dFbOn", false); set("#dCuUrl", "rtmp://127.0.0.1:" + port + "/live"); set("#dCuKey", "k"); set("#dCuOn", true); set("#streamRoute", "mixer");
      const s = document.getElementById("streamMixer"); if (![...s.options].some(o => o.value === dev)) { const o = document.createElement("option"); o.value = dev; o.textContent = dev; s.appendChild(o); } set("#streamMixer", dev); }, [port, dev]);
    await app.D(() => window.TRMWO_DEBUG.goLive());
    let ok = false; for (let i = 0; i < 30 && !ok; i++) { await wait(1000); ok = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    return ok;
  };
  const stop = async sink => { await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(5000); for (let i = 0; i < 20 && sink.ff.exitCode == null; i++) await wait(500); sink.stop(); await wait(800); };
  try {
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    await app.D(() => { const s = document.getElementById("micSel"); if (!s) return; const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await wait(2500);
    R.ok("“Straight from the mixer” is the sound route at first", (await app.D(() => document.getElementById("streamRoute").value)) === "mixer");
    const list = await app.D(() => [...document.getElementById("streamMixer").options].map(o => o.textContent));
    R.ok("the sound inputs are listed to pick from", list.some(t => /Test tone/.test(t)), list.join(" | "));
    // 1) the mixer's sound on the stream
    let port = await freePort(), out = path.join(dir, "a.flv"), sink = rtmpSink(port, out);
    R.ok("goes live with the mixer's sound", await live(port, "lavfi:sine=frequency=600:sample_rate=48000"));
    await wait(18000);
    const st = await app.D(() => (document.getElementById("streamStats") || {}).textContent || "");
    R.ok("the status says the sound comes straight from the mixer, with its lock", /Sound: straight from the mixer .*lock (holding|correcting)/.test(st), (st.match(/Sound: [^\n]*/) || [""])[0]);
    R.ok("the helper took the sound itself", /Sound straight from the mixer: lavfi:sine/.test(app.log()));
    await stop(sink);
    let x = pcm(out), f = freq(x, 48000 * 4, Math.min(x.length, 48000 * 14)), g = gaps(x);
    R.ok("the platform got the mixer's sound (600 Hz), not the app's microphone (1000 Hz)", Math.abs(f - 600) < 20, f.toFixed(0) + " Hz");
    R.ok("no gap in the sound", g.g === 0, g.g + " at " + g.at.join(", "));
    R.note("sound received: " + (x.length / 48000).toFixed(1) + " s");
    // 2) an input that can't be opened: the app's own sound takes over
    port = await freePort(); out = path.join(dir, "b.flv"); sink = rtmpSink(port, out);
    await wait(3000); const ok2 = await live(port, "lavfi:nosuchsource");
    if (!ok2) R.note("not live: " + JSON.stringify(await app.D(() => ({ pill: (document.querySelector("#livePill") || {}).textContent, stats: (document.getElementById("streamStats") || {}).textContent, toast: (document.querySelector(".toast") || {}).textContent }))) + " // helper: " + app.log().split("\n").slice(-6).join(" // ").slice(0, 1200));
    R.ok("goes live with an input that can't be opened", ok2);
    await wait(15000);
    R.ok("the helper says so and the app's sound is used instead", /The mixer sound stopped/.test(app.log()));
    await stop(sink);
    x = pcm(out); f = freq(x, x.length - 48000 * 8, x.length - 48000 * 2);
    R.ok("the platform still got sound: the app's microphone (1000 Hz)", Math.abs(f - 1000) < 30, f.toFixed(0) + " Hz, " + (x.length / 48000).toFixed(1) + " s");
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
