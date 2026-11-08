// Desktop (Electron) builds: records the fingerprint of the sealed stream-helper.js inside main.js, then scrambles main.js.
// Usage: node scripts/seal-main.js <electron folder>   (the folder holds main.js and app/stream-helper.js)
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const dir = path.resolve(process.argv[2] || "electron");
const main = path.join(dir, "main.js"), helper = path.join(dir, "app", "stream-helper.js");
if (!fs.existsSync(main) || !fs.existsSync(helper)) { console.error("seal-main: main.js or app/stream-helper.js missing in " + dir); process.exit(1); }
let src = fs.readFileSync(main, "utf8");
if (!src.includes("const HELPER_SHA = null; /*HSHA*/")) { console.error("seal-main: marker not found in main.js"); process.exit(1); }
src = src.replace("const HELPER_SHA = null; /*HSHA*/", "const HELPER_SHA = " + JSON.stringify(crypto.createHash("sha256").update(fs.readFileSync(helper)).digest("hex")) + ";");
let obf = false;
try {
  const O = require("javascript-obfuscator");
  src = O.obfuscate(src, { target: "node", compact: true, renameGlobals: false, identifierNamesGenerator: "hexadecimal", stringArray: true, stringArrayEncoding: ["base64"], stringArrayThreshold: 0.75, stringArrayRotate: true, stringArrayShuffle: true, splitStrings: false, controlFlowFlattening: true, controlFlowFlatteningThreshold: 0.25, deadCodeInjection: false, selfDefending: false, transformObjectKeys: false, unicodeEscapeSequence: false }).getObfuscatedCode(); obf = true;
} catch (e) { console.warn("seal-main: javascript-obfuscator not available; main.js is only fingerprinted"); }
fs.writeFileSync(main, src);
console.log("seal-main: helper fingerprint recorded" + (obf ? ", main.js scrambled" : ""));
