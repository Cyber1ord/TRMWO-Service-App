// The sound-health meter in the helper: counts the real samples (peak, clipped, silent gaps) and writes one line every 30 s.  Run: node tests/sndmeter.js
const fs = require("fs"), vm = require("vm");
let pass = 0, fail = 0; const ok = (n, c, x) => { c ? pass++ : fail++; console.log((c ? "  ok   " : "  FAIL ") + n + (c ? "" : "  → " + (x || ""))); };
const src = fs.readFileSync(__dirname + "/../app/stream-helper.js", "utf8"), a = src.indexOf("function sndMeter"), b = src.indexOf("function mixerFeed");
const logs = [], sent = []; let T = 1000000;
const ctx = { log: m => logs.push(m), sjson: (s, m) => sent.push(m), Date: { now: () => T }, Math };
vm.createContext(ctx); vm.runInContext(src.slice(a, b), ctx);
const run = (gen, secs) => { const s = {}; logs.length = 0; sent.length = 0; T = 1000000; for (let t = 0; t < secs; t++) { const f = new Float32Array(96000); for (let i = 0; i < f.length; i++) f[i] = gen(i, t); ctx.sndMeter(s, "mixer", f.length, i => f[i]); T += 1000; } return { logs: logs.slice(), sent: sent.slice() }; };
let r = run((i) => 0.25 * Math.sin(i / 20), 32);
ok("a clean tone: one line, no clipping, no warning", r.logs.length === 1 && /0 clipped samples, 0 silent gaps/.test(r.logs[0]) && r.sent.length === 0, r.logs.join("|"));
ok("the peak is read in dBFS (0.25 = -12.0)", /peak -12\.0 dBFS/.test(r.logs[0]), r.logs[0]);
r = run((i) => Math.max(-1, Math.min(1, 3 * Math.sin(i / 20))), 32);
ok("an over-driven tone: counted as clipped and a warning for the operator", /[1-9]\d* clipped samples/.test(r.logs[0]) && r.sent.length === 1 && /too loud/.test(r.sent[0].message), r.logs.join("|") + JSON.stringify(r.sent));
r = run((i, t) => (i % 96000 > 50000 ? 0 : 0.2 * Math.sin(i / 20)), 32);
ok("silent holes are counted as gaps", /[1-9]\d* silent gaps/.test(r.logs[0]), r.logs.join("|"));
r = run(() => 0, 5);
ok("nothing logged before 30 s", r.logs.length === 0);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
