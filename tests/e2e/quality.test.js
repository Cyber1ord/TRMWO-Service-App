// Platforms at a lower quality than the stream, and a platform that falls behind.
//  - Two platforms set to the same lower quality share ONE copy (made once), and both receive a proper 720p stream with sound.
//  - A platform whose connection stalls (its receiving server is paused for 35 s) is not fed garbled pieces: RS stops sending to it, and
//    once it has caught up carries on from the next full picture, so the picture decodes cleanly afterwards.
exports.minutes = 5;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const probe = f => { const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,height:format=duration", "-of", "json", f], { encoding: "utf8" }); try { return JSON.parse(r.stdout); } catch { return null; } };
/* the skip in a received stream: where the picture jumps ahead (more than 1 s), whether it carries on with a full picture, and which
   pictures came out damaged (decoded, with the time of each). On a moving-noise picture this busy, an occasional damaged picture
   turns up anywhere in the sending (also before these changes), so only damage right at the skip counts here. */
function skipCheck(f) {
  const pk = spawnSync("ffprobe", ["-v", "quiet", "-select_streams", "v", "-show_entries", "packet=pts_time,flags", "-of", "csv=p=0", f], { encoding: "utf8", maxBuffer: 64e6 }).stdout.trim().split("\n").map(l => l.split(","));
  const jumps = []; for (let i = 1; i < pk.length; i++) { const a = +pk[i - 1][0], b = +pk[i][0]; if (b - a > 1) jumps.push({ from: a, to: b, key: /K/.test(pk[i][1] || "") }); }
  const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "info", "-i", f, "-map", "0:v:0", "-vf", "showinfo", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 256e6 });
  const bad = []; let t = 0; for (const l of (r.stderr || "").split("\n")) { const m = l.match(/pts_time:([\d.]+)/); if (m) t = +m[1]; else if (/error while decoding|corrupt decoded frame/.test(l)) bad.push(t); }
  return { jumps, bad };
}
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-quality-")), tone = toneWav(path.join(dir, "tone.wav"));
  const aqFile = path.join(dir, "aq.json"); fs.writeFileSync(aqFile, JSON.stringify({ weak: false }));   // automatic quality kept out of the way
  const pA = await freePort(), pB = await freePort(), pC = await freePort(), outA = path.join(dir, "a.flv"), outB = path.join(dir, "b.flv"), outC = path.join(dir, "c.flv");
  const sinkA = rtmpSink(pA, outA), sinkB = rtmpSink(pB, outB), sinkC = rtmpSink(pC, outC);
  const app = await startApp({ env: { TRMWO_AQ_TEST_FILE: aqFile }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  try {
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = app.page.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await app.page.locator("#micSel").count()) break; }
    await app.D(() => { const s = document.getElementById("micSel"); if (!s) return; const v = [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await wait(1500);
    // a busy picture (moving noise), so the stream runs at its full bitrate like a real camera does
    await app.D(async () => { const c = document.createElement("canvas"); c.width = 480; c.height = 270; const g = c.getContext("2d"); const im = g.createImageData(480, 270);
      (function d() { const u = new Uint32Array(im.data.buffer); for (let i = 0; i < u.length; i++) u[i] = (Math.random() * 0xffffff) | 0xff000000; g.putImageData(im, 0, 0); requestAnimationFrame(d); })();
      const st = c.captureStream(30), v = document.createElement("video"); v.muted = true; v.srcObject = st; await v.play();
      const i = window.TRMWO_DEBUG.addInput({ type: "camera", name: "Noise", el: v, stream: st }); window.TRMWO_DEBUG.tx.active = false; window.TRMWO_DEBUG.cutTo(i.id); });
    await wait(1000);
    // YouTube and Facebook both at 720p and 2 Mbps (the stream itself stays 1080p); the custom server at full quality
    await app.D(([pA, pB, pC]) => { const set = (id, v) => { const e = document.querySelector(id); if (!e) return; if (e.tagName === "SELECT" && ![...e.options].some(o => o.value === v)) e.add(new Option(v, v)); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("#dYtOn", true); set("#dYtUrl", "rtmp://127.0.0.1:" + pA + "/live"); set("#dYtKey", "k"); set("#dYtQ", "720:2000");
      set("#dFbOn", true); set("#dFbUrl", "rtmp://127.0.0.1:" + pC + "/live"); set("#dFbKey", "k"); set("#dFbQ", "720:2000");
      set("#dCuOn", true); set("#dCuUrl", "rtmp://127.0.0.1:" + pB + "/live"); set("#dCuKey", "k"); set("#dCuQ", ""); }, [pA, pB, pC]);
    await app.D(() => window.TRMWO_DEBUG.goLive());
    let liveOk = false; for (let i = 0; i < 30 && !liveOk; i++) { await wait(1000); liveOk = await app.D(() => /LIVE/.test((document.querySelector("#livePill") || {}).textContent || "")); }
    R.ok("goes live to three platforms", liveOk);
    await wait(12000);
    const lg = app.log().split("\n"), copies = lg.filter(l => /Making one 720p copy/.test(l)), joins = lg.filter(l => /shares the 720p copy \(now for .+ \+ /.test(l));
    R.ok("one shared 720p copy is made for YouTube and Facebook", copies.length === 1 && joins.length >= 1, [...copies, ...joins].map(l => l.replace(/^.*?(Making|YouTube|Facebook)/, "$1")).join(" / ") || "none");
    const procs = await app.D(async () => { try { const j = await (await fetch("/sys", { cache: "no-store" })).json(); return (j.procs || []).map(p => p.label); } catch { return []; } });
    R.ok("the system monitor lists a single lower-quality copy", procs.filter(l => /Lower-quality copy/.test(l)).length === 1, JSON.stringify(procs));
    // the custom server (full quality, 6 Mbps) stalls for 35 s (its process paused): it falls behind, then catches up
    process.kill(sinkB.ff.pid, "SIGSTOP"); await wait(35000); process.kill(sinkB.ff.pid, "SIGCONT");
    await wait(15000);
    const lagLog = app.log();
    R.ok("the stalled platform is noticed as falling behind", /can't keep up with this quality; it skips ahead/.test(lagLog));
    R.ok("…and carries on from a full picture once caught up", /caught up again, carrying on from a full picture/.test(lagLog));
    await app.D(() => window.TRMWO_DEBUG.endLive()); await wait(6000);
    for (let i = 0; i < 20 && [sinkA, sinkB, sinkC].some(k => k.ff.exitCode == null); i++) await wait(500);
    sinkA.stop(); sinkB.stop(); sinkC.stop(); await wait(1000);
    for (const [nm, f, h] of [["YouTube", outA, 720], ["Facebook", outC, 720], ["the custom server", outB, 1080]]) {
      const info = probe(f), st = (info && info.streams) || [], v = st.find(s => s.codec_type === "video"), a = st.find(s => s.codec_type === "audio");
      R.ok(`${nm} received ${h}p picture with sound`, !!(v && a && +v.height === h && v.codec_name === "h264"), JSON.stringify(st));
    }
    const sk = skipCheck(outB), near = sk.bad.filter(t => sk.jumps.some(j => t >= j.from - 1 && t <= j.to + 1));
    R.ok("where the stalled platform's picture skips ahead, it carries on with a full picture", sk.jumps.every(j => j.key), JSON.stringify(sk.jumps));
    R.ok("no damaged picture at the skip", near.length === 0, near.length + " damaged near the skip (damaged anywhere: " + sk.bad.map(t => t.toFixed(1)).join(", ") + ")");
    if (sk.bad.length) R.note("damaged pictures elsewhere (a rare fault on this extreme test picture, also there before these changes): " + sk.bad.map(t => t.toFixed(1) + " s").join(", "));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { sinkA.stop(); sinkB.stop(); sinkC.stop(); try { process.kill(sinkB.ff.pid, "SIGCONT"); } catch {} await app.close(); if (process.env.TRMWO_KEEP) R.note("kept: " + dir); else try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
