// A stream that is interrupted must come back as it was set.
//  - A platform's connection drops and returns: it keeps the operator's quality. (Before, the bitrate it had last measured became its new setting, so a stream that
//    was simply passed on came back as a "copy" at an odd bitrate, made again by this computer.)
//  - The app's window is reloaded while live: a platform fed by a lower-quality copy carries on. (Before, its picture and sound stood still for as long as the
//    stream had already been running: after an hour live, for an hour. And the pause was taken for slow internet, so its quality was lowered and it was reconnected.)
exports.minutes = 3;
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, freePort }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const { spawnSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-comeback-"));
  const pA = await freePort(), pB = await freePort(), fB = path.join(dir, "fb.flv"); let A = rtmpSink(pA, path.join(dir, "yt1.flv")); const B = rtmpSink(pB, fB);
  const line = path.join(dir, "line.json"); fs.writeFileSync(line, JSON.stringify({ mbps: 50 }));   // the internet speed is given, not measured: the build server's own line reads anything from 1.6 to 330 Mbps, and a low reading lowers the quality at the start
  const app = await startApp({ env: { TRMWO_AQ_TEST_FILE: line }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions: ["microphone", "camera"] }), D = app.D;
  try {
    await D(([a, b]) => { const set = (id, v) => { const e = document.getElementById(id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("dYtUrl", "rtmp://127.0.0.1:" + a + "/live"); set("dYtKey", "k"); set("dFbUrl", "rtmp://127.0.0.1:" + b + "/live"); set("dFbKey", "k"); set("dYtOn", true); set("dFbOn", true);
      set("streamRes", "1280x720"); set("streamQ", "2500"); set("dYtQ", "720:2500"); set("dFbQ", "480:1500"); window.TRMWO_DEBUG.goLive(); }, [pA, pB]);
    await wait(16000);
    A.ff.kill("SIGKILL"); await wait(1500); A = rtmpSink(pA, path.join(dir, "yt2.flv")); await wait(16000);
    const l1 = app.log(); R.ok("YouTube's connection dropped and came back", /YouTube dropped/.test(l1) && (l1.match(/Starting YouTube/g) || []).length >= 2, l1.split("\n").filter(l => /YouTube/.test(l)).slice(-3).join(" / "));
    R.ok("…at its own setting: still passed straight on, no copy made for it", !/copy at [\d.]+ Mbps for YouTube/.test(l1), (l1.match(/Making one[^\n]*/g) || []).join(" / "));
    await app.page.reload(); await wait(5000); await app.page.reload(); await wait(26000);   // twice: two pauses close together look most like a slow line
    R.ok("after a reload the app picks the stream up again", await D(() => /LIVE/.test(document.getElementById("livePill").textContent)));
    { const l = app.log(); R.ok("the pause is not mistaken for slow internet: nothing was lowered, and Facebook was not reconnected", !/Automatic quality|Facebook dropped/.test(l) && (l.match(/Starting Facebook/g) || []).length === 1, l.split("\n").filter(x => /Automatic quality|Facebook/.test(x) && !/health/.test(x)).slice(-4).join(" / ")); }
    await D(() => window.TRMWO_DEBUG.endLive()); await wait(7000); A.stop(); B.stop(); await wait(900);
    const last = k => Math.max(...spawnSync("ffprobe", ["-v", "error", "-select_streams", k, "-show_entries", "packet=pts_time", "-of", "csv=p=0", fB], { encoding: "utf8", maxBuffer: 64e6 }).stdout.trim().split("\n").map(parseFloat).filter(x => !isNaN(x))), a = last("a:0"), v = last("v:0");
    R.ok("Facebook (fed by the copy) kept its picture and sound after the reload, together", a > 38 && v > 38 && Math.abs(a - v) < 0.6, `sound to ${a.toFixed(1)} s, picture to ${v.toFixed(1)} s (at most 33 s can have been sent before the reload)`);
    if (R.fail) R.note("the stream's log:\n" + app.log().split("\n").filter(l => !/Sound health/.test(l)).slice(-45).join("\n"));   // so a failure on the build server explains itself
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { A.stop(); B.stop(); await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
