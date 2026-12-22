/* When is a platform's line "too slow"? (liveSpeed, srcPause and the pause count in fan, app/stream-helper.js, run on their own with a made-up clock)
 *  - the stream itself paused (the app window was reloaded, the encoder started again): not the line's fault, nothing may be lowered
 *  - the line really is slow: noticed, also when there was a pause before
 * The first case is the one the build server caught: two pauses close together lowered Facebook and reconnected it. node tests/slowline.js */
const fs = require("fs"), src = fs.readFileSync(__dirname + "/../app/stream-helper.js", "utf8");
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error("not found: " + a); return src.slice(i, j); };
let clock = 0, fail = 0, pass = 0; const D2 = { now: () => clock }; const ok = (n, c, d) => { console.log((c ? "  ok   " : "  FAIL ") + n + (d ? "  " + d : "")); c ? pass++ : fail++; };
const { liveSpeed, srcPause, tick } = new Function("Date", cut("function liveSpeed", "// per destination: how many") + cut("const srcPause", "function fan(") + "function tick(s) {" + cut("  { const t = Date.now(); if (s.outAt", "\n") + "}\nreturn { liveSpeed, srcPause, tick };")(D2);
/* on(t): does the encoder deliver at second t?  rate(t): how fast the line takes it (1 = real time) */
function run(secs, on, rate, guard = true) {
  clock = 1e6; const s = {}, d = { slowCount: 0 }; let made = 0, sent = 0, last = 0, worst = 0;
  for (let k = 0; k < secs * 50; k++) { clock += 20; const t = k / 50;
    if (on(t)) { made += 0.02; tick(s); }
    const n = Math.min(made, sent + 0.02 * rate(t) + (rate(t) >= 1 ? 0.02 : 0));
    if (n > sent && clock - last >= 1000) { last = clock; sent = n; if (guard) srcPause(s, d); const h = String(Math.floor(sent / 60)).padStart(2, "0"), v = liveSpeed(d, `time=00:${h}:${(sent % 60).toFixed(2).padStart(5, "0")} speed=1x`); if (v != null) d.slowCount = v < 0.9 ? d.slowCount + 1 : 0; worst = Math.max(worst, d.slowCount); }
    sent = n; }
  return worst; }
const twice = t => !(t > 30 && t < 32.2) && !(t > 34 && t < 38.3) && !(t > 41 && t < 44);
ok("a steady stream on a good line: never slow", run(90, () => true, () => 1) === 0);
ok("the stream paused three times, the line is good: never called slow", run(90, twice, () => 1) === 0, String(run(90, twice, () => 1)));
ok("(without the pause rule the same pauses do count as a slow line)", run(90, twice, () => 1, false) >= 2, String(run(90, twice, () => 1, false)));
ok("a line at 0.6 of real time is called slow", run(60, () => true, t => t > 20 ? 0.6 : 1) >= 2);
ok("a line that is slow after a pause is still called slow", run(110, t => !(t > 30 && t < 34), t => t > 50 ? 0.6 : 1) >= 2);
// the copy this computer makes, against the stream's own picture (times in 90 kHz)
const { rendBehind, rendTooSlow, copyPause } = new Function("Date", cut("function rendBehind", "/* A copy that stays") + cut("const rendTooSlow", "/* The stream's encoder") + cut("const copyPause", "function fan(") + "\nreturn { rendBehind, rendTooSlow, copyPause };")(D2);
{ const R = { outV: 90000 * 99, closed: false }, s = { srcV: 90000 * 100, rends: new Map([["480", R]]) }, d = { rend: "480", slowCount: 2, spA: {} };
  copyPause(s, d); ok("a copy one second behind: a slow line is still a slow line", d.slowCount === 2 && !rendTooSlow(s, d));
  R.outV = 90000 * 90; copyPause(s, d); ok("a copy ten seconds behind: the line is not blamed", d.slowCount === 0 && d.spA === null);
  clock = 5e6; rendTooSlow(s, d); clock += 50000; const early = rendTooSlow(s, d); clock += 15000; ok("a copy that is behind for a whole minute is reported, not before", !early && rendTooSlow(s, d));
  R.outV = 90000 * 99.5; ok("…and no longer once it has caught up", !rendTooSlow(s, d)); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
