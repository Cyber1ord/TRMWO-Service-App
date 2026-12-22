// The small checks that run one piece of the program on its own, with a made-up clock (no browser, no stream).
exports.minutes = 3;
exports.run = async R => {
  const { spawnSync } = require("child_process"), path = require("path");
  for (const f of ["mixersound", "slowline", "soundlock", "sndmeter"]) { const r = spawnSync(process.execPath, [path.join(__dirname, "..", f + ".js")], { encoding: "utf8", timeout: 60000 }); R.ok(f + ".js", r.status === 0, (r.stdout + r.stderr).split("\n").filter(l => /FAIL|Error/.test(l)).join(" / ")); }
};
