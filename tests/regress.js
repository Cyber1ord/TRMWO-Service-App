// The regression tests: the important parts of Revival Studio, checked end to end in a real browser with the app's own helper.
// Run all:            node tests/regress.js
// Run some:           node tests/regress.js sound camguard
// Needs: npm i playwright && npx playwright install chromium, and ffmpeg on the PATH (for the streaming and recording tests).
// Each area is in tests/e2e/<name>.test.js and runs with its own helper and browser. Exit code 1 when anything fails.
const fs = require("fs"), path = require("path");
const lib = require("./e2e/lib");
const dir = path.join(__dirname, "e2e");
const want = process.argv.slice(2);
const files = fs.readdirSync(dir).filter(f => f.endsWith(".test.js")).sort().filter(f => !want.length || want.some(w => f.startsWith(w)));
(async () => {
  const all = [], t0 = Date.now();
  for (const f of files) {
    const name = f.replace(/\.test\.js$/, ""), R = lib.suite(name), t = Date.now();
    console.log(`\n▶ ${name}`);
    const mod = require(path.join(dir, f)), limit = (mod.minutes || 4) * 60e3;
    try { await Promise.race([mod.run(R, lib), new Promise((_, no) => setTimeout(() => no(new Error(`took longer than ${mod.minutes || 4} minutes`)), limit))]); }
    catch (e) { R.ok("finished without crashing", false, e && e.stack || e); }
    R.secs = Math.round((Date.now() - t) / 1000); all.push(R);
    console.log(`  ${R.fail ? "✗" : "✓"} ${name}: ${R.pass} passed, ${R.fail} failed (${R.secs} s)`);
  }
  const p = all.reduce((a, r) => a + r.pass, 0), f = all.reduce((a, r) => a + r.fail, 0);
  console.log(`\n══ ${p} passed, ${f} failed in ${Math.round((Date.now() - t0) / 1000)} s ══`);
  for (const r of all) for (const b of r.bad) console.log(`   FAILED  ${r.name}: ${b}`);
  process.exit(f ? 1 : 0);
})();
