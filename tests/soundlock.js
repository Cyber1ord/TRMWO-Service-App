/* The sound lock (app/js/soundlock.js, class Lock): the same code that runs in the audio thread, driven here by made-up clocks.
 * A device that runs fast or slow, deliveries that come late and in bursts, and a long freeze: what comes out must be a clean, steady tone
 * with no click, no gap and a line that stays about 80 ms full. node tests/soundlock.js */
global.window = {};
require("../app/js/soundlock.js");
const Lock = window.TRMWO_soundlockCore();
let fail = 0;
const ok = (n, c, d) => { console.log((c ? "ok   " : "FAIL ") + n + (d ? "  " + d : "")); if (!c) fail++; };

function run({ ppm = 0, jitterMs = 0, secs = 300, stallAt = -1, stallMs = 0, inRate = 48000, seed = 7, ch = 2 }) {
  let s = seed; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const L = new Lock(48000), dev = inRate * (1 + ppm / 1e6);   // the device's real speed in samples per second
  const chunk = Math.round(inRate / 100);                      // 10 ms deliveries
  let nIn = 0, nextDeliv = 0, prevDeliv = 0, t = 0;
  const dt = 128 / 48000, out = [], oL = new Float32Array(128), oR = new Float32Array(128);
  const total = Math.floor(secs / dt), f0 = 1000;
  let stalled = false, stallWhen = 0;
  for (let k = 0; k < total; k++) {
    t = k * dt;
    // deliveries that are due by now
    for (;;) {
      const nominal = (nIn + chunk) / dev;                    // when the device has really made this chunk
      let when = nominal + rnd() * jitterMs / 1000;
      when = Math.max(when, prevDeliv);
      if (stallAt >= 0 && nominal >= stallAt && !stalled) { if (!stallWhen) stallWhen = stallAt + stallMs / 1000; when = Math.max(when, stallWhen); if (t >= stallWhen) stalled = true; }
      if (when > t) break;
      const a = new Float32Array(chunk); for (let i = 0; i < chunk; i++) a[i] = .5 * Math.sin(2 * Math.PI * f0 * (nIn + i) / dev);
      L.push(inRate, ch === 1 ? [a] : [a, a]); nIn += chunk; prevDeliv = when;
    }
    L.pull(oL, oR, 128); for (let i = 0; i < 128; i++) out.push(oL[i]);
  }
  return { out, L };
}
/* how clean is the tone: compare each sample with what a pure sine of the same frequency would give (x[n] = 2cos(w)x[n-1] - x[n-2]) */
function measure(out, from, to) {
  const w = 2 * Math.PI * 1000 / 48000, c = 2 * Math.cos(w); let worst = 0, zc = 0, first = -1, last = -1;
  for (let i = from + 2; i < to; i++) { const e = Math.abs(out[i] - (c * out[i - 1] - out[i - 2])); if (e > worst) worst = e;
    if (out[i - 1] < 0 && out[i] >= 0) { zc++; const f = i - 1 + (-out[i - 1]) / (out[i] - out[i - 1]); if (first < 0) first = f; last = f; } }
  const hz = (zc - 1) / ((last - first) / 48000);
  return { worst, hz };
}
const settle = 48000 * 90;   // the first 90 s: the lock is still finding the device's speed

for (const ppm of [0, 300, -300, 900, -900]) {
  const { out, L } = run({ ppm, jitterMs: 25, secs: 300 });
  const m = measure(out, settle, out.length), st = L.stats();
  ok(`device ${ppm >= 0 ? "+" : ""}${ppm} ppm, deliveries up to 25 ms late: a pure 1000 Hz tone`, Math.abs(m.hz - 1000) < .15 && m.worst < .02, `${m.hz.toFixed(3)} Hz, worst step error ${m.worst.toFixed(5)}`);
  ok(`   no gap and no skip`, st.under === 0 && st.over === 0, `${st.under} gaps, ${st.over} skips`);
  ok(`   it found the device's speed`, Math.abs(st.ppm - ppm) < 150, `lock says ${st.ppm} ppm`);
  ok(`   the line stays about 80 ms full`, st.fillMs > 55 && st.fillMs < 115, st.fillMs + " ms");
}
{ const { out, L } = run({ ppm: 0, jitterMs: 0, secs: 120, inRate: 44100 }); const m = measure(out, 48000 * 40, out.length);
  ok("a 44.1 kHz device is turned into 48 kHz cleanly", Math.abs(m.hz - 1000) < .1 && m.worst < .02 && L.stats().under === 0, `${m.hz.toFixed(3)} Hz, error ${m.worst.toFixed(5)}`); }
{ const { out, L } = run({ ppm: 0, jitterMs: 0, secs: 60, ch: 1 }); const m = measure(out, 48000 * 20, out.length);
  ok("a mono device plays on both sides", m.worst < .02 && Math.abs(m.hz - 1000) < .1, `error ${m.worst.toFixed(5)}`); }
{ const { out, L } = run({ ppm: 200, jitterMs: 10, secs: 120, stallAt: 40, stallMs: 400 }); const st = L.stats(), m = measure(out, 48000 * 100, out.length);
  ok("a 400 ms freeze: one gap, then it plays again by itself, clean", st.under >= 1 && st.under <= 2 && st.state === "run" && m.worst < .02, `${st.under} gaps, state ${st.state}, error ${m.worst.toFixed(5)}`);
  let nan = 0, big = 0; for (const x of out) { if (!isFinite(x)) nan++; if (Math.abs(x) > .6) big++; }
  ok("   nothing is NaN or louder than the tone", nan === 0 && big === 0, `${nan} NaN, ${big} too loud`); }
{ const { L } = run({ ppm: 400, jitterMs: 50, secs: 120 }); const st = L.stats(); ok("deliveries up to 50 ms late: no gap", st.under === 0 && st.over === 0, st.under + " gaps"); }
{ // after a 400 ms freeze the surplus is drained, and the steady correction never goes past 0.15 %
  const { L } = run({ ppm: 0, jitterMs: 10, secs: 200, stallAt: 40, stallMs: 400 }); const st = L.stats();
  ok("after a freeze the line is deeper (it learns) and back at its depth", st.tms > 80 && st.fillMs > st.tms * .7 && st.fillMs < st.tms * 1.4, `depth ${st.tms} ms, line ${st.fillMs} ms`);
  ok("the steady speed correction is limited to 0.15 %", L.maxAdj <= .0015 && Math.abs(st.ppm) <= 1500); }
console.log(fail ? `\n${fail} FAILED` : "\nall passed"); process.exit(fail ? 1 : 0);
