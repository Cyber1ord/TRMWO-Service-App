// Run in the Windows build: the ffmpeg that is about to be shipped must start the helper's real kinds of run (stream input from a pipe,
// mixer-style sound capture) with the input option the helper picks for THIS ffmpeg. Fails the build if not.   node scripts/check-ffmpeg-flags.js <ffmpeg>
const { spawnSync } = require("child_process");
const bin = process.argv[2];
if (!bin) { console.error("usage: check-ffmpeg-flags.js <ffmpeg>"); process.exit(2); }
const run = (args, input) => spawnSync(bin, args, { input, maxBuffer: 256e6, encoding: "buffer", timeout: 60000, windowsHide: true });
const ver = (run(["-version"]).stdout || "").toString().split("\n")[0];
console.log("ffmpeg:", ver);
// the same test run the helper uses (stream-helper.js, inQueue)
const accepts = run(["-hide_banner", "-loglevel", "error", "-thread_queue_size", "8", "-f", "lavfi", "-i", "anullsrc=d=0.05", "-t", "0.05", "-f", "null", "-"]).status === 0;
const q = accepts ? ["-thread_queue_size", "1024"] : [];
console.log("-thread_queue_size on an input:", accepts ? "accepted" : "refused (the helper leaves it out)");
let bad = 0;
const prod = run(["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=30:d=2", "-f", "lavfi", "-i", "sine=d=2", "-c:v", "libx264", "-c:a", "aac", "-f", "mpegts", "pipe:1"]);
if (prod.status !== 0 || !prod.stdout.length) { console.log("FAIL: could not make a test stream:", (prod.stderr || "").toString().slice(-300)); bad++; }
const a = run(["-hide_banner", "-loglevel", "error", "-fflags", "+genpts", "-flags", "low_delay", ...q, "-i", "pipe:0", "-c", "copy", "-f", "null", "-"], prod.stdout);
console.log(a.status === 0 ? "ok   stream input from a pipe" : "FAIL stream input from a pipe: " + (a.stderr || "").toString().slice(-300)); if (a.status !== 0) bad++;
const m = run(["-hide_banner", "-loglevel", "error", ...q, "-f", "lavfi", "-i", "sine=d=1", "-ac", "2", "-ar", "48000", "-f", "f32le", "pipe:1"]);
const mok = m.status === 0 && m.stdout.length > 48000 * 8 * 0.9;
console.log(mok ? "ok   mixer-style sound capture" : "FAIL mixer-style sound capture: " + (m.stderr || "").toString().slice(-300)); if (!mok) bad++;
process.exit(bad ? 1 : 0);
