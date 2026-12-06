// A-weighting check: the filter used by the SPL meter against the standard table (IEC 61672), at 48 kHz and 44.1 kHz.
const fs = require("fs"), src = fs.readFileSync(__dirname + "/../app/index.html", "utf8");
const a = src.indexOf("/*A-WEIGHT*/"), b = src.indexOf("const SND=", a), aWeight = new Function(src.slice(a, b) + "; return aWeight;")();
const want = { 31.5: -39.4, 63: -26.2, 125: -16.1, 250: -8.6, 500: -3.2, 1000: 0, 2000: 1.2, 4000: 1.0, 8000: -1.1, 12500: -4.3 };
let bad = 0;
for (const sr of [48000, 44100]) { const w = aWeight(sr); for (const [f, d] of Object.entries(want)) { const got = 20 * Math.log10(w.mag(+f) * w.trim); if (Math.abs(got - d) > 1.0) { bad++; console.log("FAIL", sr, f, got.toFixed(2), "want", d); } } }
console.log(bad ? "A-weighting: " + bad + " off" : "A-weighting: OK (10 points, 2 sample rates, within 1 dB)"); process.exit(bad ? 1 : 0);
