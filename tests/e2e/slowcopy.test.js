// When the computer is slow to make the lower-quality copy for a platform, only that platform's PICTURE may wait: its sound must keep flowing and
// it must not be dropped or reconnected. The copy's ffmpeg runs for only 20 ms out of every 1.5 s, for 24 s. (Before: ten silences of 1.4 s, then
// "Automatic quality" reconnected the platform and started yet another copy, on a computer that was already too slow.)
exports.minutes = 3;
exports.run = async (R, { startApp, wait, hasFfmpeg, rtmpSink, toneWav, freePort }) => {
  if (process.platform !== "linux" || !hasFfmpeg()) { R.note("skipped: needs Linux and ffmpeg"); return; }
  const { spawn, spawnSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-slowcopy-")), tone = toneWav(path.join(dir, "tone.wav")), pA = await freePort(), pB = await freePort(), fA = path.join(dir, "yt.flv"), fB = path.join(dir, "fb.flv");
  const A = rtmpSink(pA, fA), at = [];   // the second platform also notes when each piece of sound arrives
  const B = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-listen", "1", "-i", `rtmp://127.0.0.1:${pB}/live/k`, "-map", "0", "-c", "copy", "-f", "flv", "-y", fB, "-map", "0:a", "-c", "copy", "-f", "data", "-flush_packets", "1", "pipe:1"], { stdio: ["ignore", "pipe", "ignore"] });
  B.stdout.on("data", () => at.push(Date.now()));
  const line = path.join(dir, "line.json"); fs.writeFileSync(line, JSON.stringify({ mbps: 50 }));   // the internet speed is given, not measured: the build server's own line reads anything from 1.6 to 330 Mbps, and a low reading lowers the quality at the start
  const app = await startApp({ env: { TRMWO_AQ_TEST_FILE: line }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] }), D = app.D;
  const copies = () => fs.readdirSync("/proc").filter(p => /^\d+$/.test(p)).filter(p => { try { const st = fs.readFileSync(`/proc/${p}/stat`, "utf8"); return +st.slice(st.lastIndexOf(")") + 2).split(" ")[1] === app.helper.pid && fs.readFileSync(`/proc/${p}/cmdline`, "utf8").includes("\0-copyts\0"); } catch { return false; } }).map(Number);
  const sig = (l, s) => { for (const p of l) try { process.kill(p, s); } catch {} };
  try {
    await D(async () => { await window.TRMWO_DEBUG.ensureAudio(); const s = document.getElementById("micSel"), v = s && [...s.options].find(o => o.value && o.value !== "__ask"); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } }); await wait(2000);
    await D(([a, b]) => { const set = (id, v) => { const e = document.getElementById(id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
      set("dYtUrl", "rtmp://127.0.0.1:" + a + "/live"); set("dYtKey", "k"); set("dFbUrl", "rtmp://127.0.0.1:" + b + "/live"); set("dFbKey", "k"); set("dYtOn", true); set("dFbOn", true); set("streamRes", "1280x720"); set("streamQ", "2500"); set("dYtQ", "720:2500"); set("dFbQ", "480:1000"); window.TRMWO_DEBUG.goLive(); }, [pA, pB]);
    await wait(18000);
    const n = copies(); R.ok("only the lower platform needs a copy (one)", n.length === 1, n.length + " copies");
    // (only 20 ms at a time: 100 ms was enough for the build server to make 1.5 s of picture, so it kept up)
    const from = Date.now(); while (Date.now() - from < 24000) { sig(copies(), "SIGCONT"); await wait(20); sig(copies(), "SIGSTOP"); await wait(1480); } sig(copies(), "SIGCONT"); const to = Date.now();
    await wait(12000); await D(() => window.TRMWO_DEBUG.endLive()); await wait(8000);
    const waits = []; for (let i = 1; i < at.length; i++) if (at[i] > from && at[i - 1] < to + 3000 && at[i] - at[i - 1] > 1200) waits.push(((at[i] - at[i - 1]) / 1000).toFixed(1));
    R.ok("while the copy is far too slow, the platform's sound keeps arriving (no silence over 1.2 s)", waits.length === 0, waits.join(", ") + " s");
    const log = app.log(); R.ok("the platform was not dropped, reconnected or lowered", !/Automatic quality: Facebook|Facebook dropped/.test(log), log.split("\n").filter(l => /Facebook/.test(l)).slice(-4).join(" / "));
    R.ok("the log says plainly that the computer is slow to make the copy", /can't make the 480p copy for Facebook fast enough/.test(log));
    const pts = (f, k) => spawnSync("ffprobe", ["-v", "error", "-select_streams", k, "-show_entries", "packet=pts_time", "-of", "csv=p=0", f], { encoding: "utf8", maxBuffer: 64e6 }).stdout.trim().split("\n").map(parseFloat).filter(x => !isNaN(x));
    A.stop(); try { B.kill("SIGINT"); } catch {} await wait(800);
    const a = pts(fB, "a:0"), v = pts(fB, "v:0"); let holes = 0; for (let i = 1; i < a.length; i++) if (a[i] - a[i - 1] > 0.06) holes++;
    R.ok("its sound is whole from start to end", a.length > 1500 && holes === 0, a.length + " pieces, " + holes + " holes");
    R.ok("sound and picture still end together (within 0.6 s)", Math.abs(a[a.length - 1] - Math.max(...v)) < 0.6, a[a.length - 1] + " / " + Math.max(...v));
    if (R.fail) R.note("the stream's log:\n" + log.split("\n").filter(l => !/Sound health/.test(l)).slice(-50).join("\n"));   // so a failure on the build server explains itself
  } finally { sig(copies(), "SIGCONT"); A.stop(); try { B.kill("SIGINT"); } catch {} await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
