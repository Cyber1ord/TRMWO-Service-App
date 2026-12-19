// Fit to the upload speed: with a measured upload of 2 Mbps and two platforms set to 4 Mbps each, the helper lowers each to its share,
// says so in plain words, and the platforms still receive picture and sound. With plenty of upload nothing is changed.
exports.minutes = 3;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const probe = f => { const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,height", "-of", "json", f], { encoding: "utf8" }); try { return JSON.parse(r.stdout); } catch { return null; } };
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  for (const [label, mbps] of [["slow", 2], ["fast", 50]]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-upfit-")), tone = toneWav(path.join(dir, "tone.wav"));
    const aqFile = path.join(dir, "aq.json"); fs.writeFileSync(aqFile, JSON.stringify({ weak: false, mbps }));
    const pA = await freePort(), pB = await freePort(), outA = path.join(dir, "a.flv"), outB = path.join(dir, "b.flv");
    const sinkA = rtmpSink(pA, outA), sinkB = rtmpSink(pB, outB);
    const app = await startApp({ env: { TRMWO_AQ_TEST_FILE: aqFile }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
    try {
      await wait(1500);
      await app.D(async () => { const c = document.createElement("canvas"); c.width = 480; c.height = 270; const g = c.getContext("2d"); const im = g.createImageData(480, 270);
        (function d() { const u = new Uint32Array(im.data.buffer); for (let i = 0; i < u.length; i++) u[i] = (Math.random() * 0xffffff) | 0xff000000; g.putImageData(im, 0, 0); requestAnimationFrame(d); })();
        const st = c.captureStream(30), v = document.createElement("video"); v.muted = true; v.srcObject = st; await v.play();
        const i = window.TRMWO_DEBUG.addInput({ type: "camera", name: "Noise", el: v, stream: st }); window.TRMWO_DEBUG.tx.active = false; window.TRMWO_DEBUG.cutTo(i.id); });
      await wait(1000);
      await app.D(([pA, pB]) => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.tagName === "SELECT" && ![...e.options].some(o => o.value === v)) e.add(new Option(v, v)); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
        set("#dYtOn", true); set("#dYtUrl", "rtmp://127.0.0.1:" + pA + "/live"); set("#dYtKey", "k"); set("#dYtQ", "720:4000");
        set("#dFbOn", true); set("#dFbUrl", "rtmp://127.0.0.1:" + pB + "/live"); set("#dFbKey", "k"); set("#dFbQ", "720:4000"); }, [pA, pB]);
      await app.D(() => window.TRMWO_DEBUG.goLive());
      let liveOk = false; for (let i = 0; i < 40 && !liveOk; i++) { await wait(1000); liveOk = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
      R.ok(`${label}: goes live`, liveOk);
      await wait(14000);   // a slower test computer needs longer before the first full picture reaches the platforms
      const lg = app.log();
      if (mbps < 5) R.ok("slow line: the helper lowers each platform and says so", /Upload check: Your upload is about 2 Mbps\..*each is sent at/.test(lg), (lg.match(/Upload check:[^\n]*/) || ["no line"])[0]);
      else R.ok("fast line: nothing is lowered", /Upload check: a short test reached about 50 Mbps/.test(lg) && !/each is sent at/.test(lg), (lg.match(/Upload check:[^\n]*/) || ["no line"])[0]);
      await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(5000);
      for (let i = 0; i < 20 && [sinkA, sinkB].some(k => k.ff.exitCode == null); i++) await wait(500);
      sinkA.stop(); sinkB.stop(); await wait(800);
      for (const [nm, f] of [["YouTube", outA], ["Facebook", outB]]) { const st = (probe(f) || {}).streams || []; R.ok(`${label}: ${nm} received picture and sound`, st.some(s => s.codec_type === "video") && st.some(s => s.codec_type === "audio"), JSON.stringify(st)); }
      R.ok(`${label}: no script errors`, app.errors.length === 0, app.errors.join(" | ").slice(0, 300));
    } finally { await app.close(); try { sinkA.stop(); sinkB.stop(); } catch {} }
  }
};
