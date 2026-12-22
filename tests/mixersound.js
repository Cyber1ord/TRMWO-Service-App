/* Two pieces of app/stream-helper.js, run on their own:
 *  - mixerFeed: the sound straight from the mixer, re-timed by the clock lock, must keep its high notes clean (a straight line between samples did not)
 *  - sndWatch: the count of holes and hold-ups in the sound sent to a platform must notice one, and must not invent one
 * node tests/mixersound.js */
const fs = require("fs"), src = fs.readFileSync(__dirname + "/../app/stream-helper.js", "utf8");
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error("not found: " + a); return src.slice(i, j); };
let pass = 0, fail = 0; const ok = (n, c, d) => { console.log((c ? "  ok   " : "  FAIL ") + n + (d ? "  " + d : "")); c ? pass++ : fail++; };
let clock = 1e6; class D2 extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
const SR = 48000, sink = [], logs = [];
const { mixerFeed } = new Function("Date", "sndMeter", "sjson", "sessionAudio", cut("const RTAPS = 32", "function mixerStop") + "\nreturn { mixerFeed };")(D2, () => {}, () => {}, (s, b) => sink.push(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))));
function clean(x, f0) {   // signal to everything-else, dB, at the best-fitting frequency close to f0
  const err = f => { const w = 2 * Math.PI * f / SR; let ss = 0, sc = 0, cc = 0, xs = 0, xc = 0, e = 0; for (let i = 0; i < x.length; i++) { const s = Math.sin(w * i), c = Math.cos(w * i); ss += s * s; cc += c * c; sc += s * c; xs += x[i] * s; xc += x[i] * c; }
    const det = ss * cc - sc * sc, a = (xs * cc - xc * sc) / det, b = (xc * ss - xs * sc) / det; for (let i = 0; i < x.length; i++) { const d = x[i] - a * Math.sin(w * i) - b * Math.cos(w * i); e += d * d; } return e; };
  let sig = 0; for (const v of x) sig += v * v; let lo = f0 * (1 - 3e-4), hi = f0 * (1 + 3e-4), bf = lo, b = 1e99; for (let k = 0; k <= 60; k++) { const f = lo + (hi - lo) * k / 60, e = err(f); if (e < b) { b = e; bf = f; } }
  lo = bf - f0 * 1e-5; hi = bf + f0 * 1e-5; for (let k = 0; k < 30; k++) { const a = lo + (hi - lo) / 3, c = hi - (hi - lo) / 3; if (err(a) < err(c)) hi = c; else lo = a; } return 10 * Math.log10(sig / err((lo + hi) / 2)); }
for (const [f, need] of [[1000, 60], [8000, 60], [12000, 60]]) {
  sink.length = 0; clock = 1e6; const M = { tick: 0, dev: "t", buf: new Float32Array(48000 * 8), n: 0, pos: 0, step: 1 + 100e-6, I: 0, out: 0, t0: 0 }, s = { vid0: 1 };
  M.I = 0.5; let n = 0;   // a mixer running 100 ppm fast; the lock already settled there
  for (let k = 0; k < 400; k++) { const c = new Float32Array(960); for (let i = 0; i < 480; i++, n++) c[i * 2] = c[i * 2 + 1] = .5 * Math.sin(2 * Math.PI * f * n / SR); clock += 10 * (1 - 1e-4); M.step = 1 + 100e-6; M.tc = clock; mixerFeed(s, M, c); }
  const all = Float32Array.from(sink.flatMap(b => [...b.filter((_, i) => !(i & 1))])).subarray(SR, SR + 24000), dB = clean(all, f * (1 + 1e-4));
  ok(`mixer sound, ${f} Hz with the clock lock at work: cleaner than ${need} dB`, dB > need, dB.toFixed(1) + " dB");
}
// ---- the watch on the sound sent to a platform ----
const { sndWatch } = new Function("Date", "log", cut("function pesTime", "// packet counters carried on") + cut("function sndWatch", "function feed(") + "\nreturn { sndWatch };")(D2, m => logs.push(m));
const aud = pts => { const b = Buffer.alloc(188, 0xff); b[0] = 0x47; b[1] = 0x41; b[2] = 0x01; b[3] = 0x10; b[4] = 0; b[5] = 0; b[6] = 1; b[7] = 0xc0; b[8] = 0; b[9] = 0; b[10] = 0x80; b[11] = 0x80; b[12] = 5;
  b[13] = 0x21 | (Math.floor(pts / 1073741824) & 7) << 1; b[14] = (pts >> 22) & 0xff; b[15] = ((pts >> 14) & 0xfe) | 1; b[16] = (pts >> 7) & 0xff; b[17] = ((pts << 1) & 0xfe) | 1; return b; };
const run = steps => { const t = { name: "YouTube" }; let p = 90000; for (const [dp, dt] of steps) { p += dp; clock += dt; sndWatch(t, aud(p)); } return t.so; };
const good = Array.from({ length: 500 }, (_, i) => [1920, i % 3 ? 20 : 24]);
let S = run(good); ok("an unbroken stream: 0 holes, 0 hold-ups", S.holes === 0 && S.stalls === 0, JSON.stringify(S));
S = run([...good, [1920 * 10, 21], ...good]); ok("nine missing pieces (about 200 ms): 1 hole", S.holes === 1 && S.stalls === 0, JSON.stringify(S));
S = run([...good, [1920, 2500], ...good]); ok("a hold-up of 2.5 s with nothing missing: 1 hold-up, 0 holes", S.holes === 0 && S.stalls === 1, JSON.stringify(S));
{ const t = { name: "Facebook" }; let p = 90000; for (let i = 0; i < 50; i++) { p += 1920; clock += 21; sndWatch(t, aud(p)); } t.so.pts = null; clock += 4000; sndWatch(t, aud(1920)); ok("the encoder started again after 4 s of silence: 1 hold-up, no false hole", t.so.stalls === 1 && t.so.holes === 0, JSON.stringify(t.so)); }
ok("both are written to the log with the platform's name", logs.some(l => /Sound to YouTube: a hole of 213 ms/.test(l)) && logs.some(l => /Sound to YouTube: held up for 2\.5 s/.test(l)), logs.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
