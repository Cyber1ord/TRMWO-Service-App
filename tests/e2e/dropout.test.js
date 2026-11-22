// The sound route covers short dropouts: when the computer is briefly too busy to hand over the microphone's sound, the sound falls to
// near-nothing for 10-30 ms, which listeners hear as a click. The sound route's worklet repeats the sound's last period over the hole
// (seamless for a steady tone) for up to 80 ms; real silence (a mute) longer than that still goes silent. Run on the worklet itself.
exports.minutes = 1;
const fs = require("fs"), path = require("path");
exports.run = async R => {
  const s = fs.readFileSync(path.join(__dirname, "..", "..", "app", "js", "streaming.js"), "utf8"), i = s.indexOf("const PCM_CODE=`") + 16, j = s.indexOf("`;", i);
  let P; global.sampleRate = 48000; global.registerProcessor = (n, c) => { P = c; }; global.AudioWorkletProcessor = class { constructor() { this.port = { postMessage: () => {}, onmessage: null }; } };
  new Function(s.slice(i, j))();
  const run = (f, hole, noise) => { const p = new P(), out = []; p.out = l => out.push(l); let t = 0;
    for (let b = 0; b < 900; b++) { const a = new Float32Array(128); for (let k = 0; k < 128; k++, t++) { const h = t >= hole[0] && t < hole[1]; a[k] = h ? (Math.random() - .5) * noise : Math.sin(2 * Math.PI * f * t / 48000) * .3; } p.process([[a, a]]); }
    return { x: out, covers: p.covers }; };
  const rms = (x, a, b) => Math.sqrt(x.slice(a, b).reduce((q, v) => q + v * v, 0) / (b - a));
  for (const [f, ms, noise] of [[1000, 20, 0], [437, 15, 2e-6], [220, 30, 1e-5]]) {
    const h0 = 48077, { x, covers } = run(f, [h0, h0 + ms * 48], noise);
    let worst = 1; for (let k = h0 - 2000; k < h0 + 4000; k += 480) worst = Math.min(worst, rms(x, k, k + 480));
    let step = 0; for (let k = h0 - 1000; k < h0 + 3000; k++) step = Math.max(step, Math.abs(x[k] - x[k - 1]));
    const normal = 2 * Math.PI * f / 48000 * .3;
    R.ok(`a ${ms} ms dropout in a ${f} Hz tone is covered (no quiet 10 ms piece, no click)`, covers === 1 && worst > .19 && step < normal * 2.5, `quietest 10 ms ${worst.toFixed(3)} of 0.212, largest step ${(step / normal).toFixed(1)}× normal, covered ${covers}×`);
  }
  const { x } = run(500, [48000, 48000 + 48 * 300], 0);
  R.ok("real silence (a 300 ms mute) still goes silent after 80 ms", rms(x, 48000 + 48 * 120, 48000 + 48 * 290) < 1e-4);
  const quiet = run(500, [0, 0], 0); R.ok("steady sound is passed untouched (nothing covered)", quiet.covers === 0);
};
