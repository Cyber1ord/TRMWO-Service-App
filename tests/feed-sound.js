// A sender that falls behind skips picture, never sound.  Run: node tests/feed-sound.js  (needs ffmpeg)
const { execFileSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
const H = require("../app/stream-helper.js");
let pass = 0, fail = 0; const ok = (n, c, x) => { c ? pass++ : fail++; console.log((c ? "  ok   " : "  FAIL ") + n + (c ? "" : "  → " + (x || ""))); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-fs-")), src = path.join(dir, "in.ts");
const enc = ["-c:v", "libx264", "-preset", "ultrafast", "-g", "25", "-keyint_min", "25", "-sc_threshold", "0", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-t", "20"];
try { execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=25", "-f", "lavfi", "-i", "sine=f=440:r=48000", ...enc, "-f", "mpegts", src]); }
catch (e) { console.log("ffmpeg (with libx264) is needed for this test"); process.exit(2); }
const ts = fs.readFileSync(src), CH = 188 * 40, chunks = []; for (let i = 0; i < ts.length; i += CH) chunks.push(ts.subarray(i, Math.min(ts.length, i + CH)));
const count = b => { let v = 0, a = 0; for (let i = 0; i + 188 <= b.length; i += 188) { const pid = ((b[i + 1] & 0x1f) << 8) | b[i + 2]; if (pid === 0x100) v++; else if (pid === 0x101) a++; } return { v, a }; };
const run = keep => {
  const w = { writableLength: 0, out: [], write(b) { this.out.push(Buffer.from(b)); return true; } }, t = {}, lim = 60000, A = Math.floor(chunks.length * 0.3), B = Math.floor(chunks.length * 0.6); let lagged = 0;
  chunks.forEach((c, i) => { w.writableLength = i >= A && i < B ? lim + 5000 : 0; H.feed(t, w, c, lim, on => { if (on) lagged++; }, keep); });
  return { out: Buffer.concat(w.out), lagged, A, B };
};
const inp = count(ts);
const old = run(false), neu = run(true), co = count(old.out), cn = count(neu.out);
ok("the sender did fall behind in the test", neu.lagged >= 1);
ok("before: sound was lost while it waited", co.a < inp.a, `${co.a} of ${inp.a}`);
ok("now: not one piece of sound is lost", cn.a === inp.a, `${cn.a} of ${inp.a}`);
ok("now: picture is still skipped (it was behind)", cn.v < inp.v && cn.v > 0, `${cn.v} of ${inp.v}`);
const outf = path.join(dir, "out.ts"), oldf = path.join(dir, "old.ts"); fs.writeFileSync(outf, neu.out); fs.writeFileSync(oldf, old.out);
const played = f => { try { return execFileSync("ffmpeg", ["-v", "error", "-i", f, "-map", "0:a", "-f", "s16le", "-ar", "48000", "-ac", "1", "-"], { maxBuffer: 1e9 }).length / 96000; } catch { return 0; } };
const pn = played(outf), po = played(oldf);
ok("the result plays: its sound runs the whole 20 s", pn > 19, "plays " + pn.toFixed(1) + " s of sound");
ok("(before, the sound was shorter)", po < pn - 1, "before " + po.toFixed(1) + " s, now " + pn.toFixed(1) + " s");
console.log(`\n${pass} passed, ${fail} failed`); fs.rmSync(dir, { recursive: true, force: true }); process.exit(fail ? 1 : 0);
