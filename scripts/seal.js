// Seals a built copy of the app: records the fingerprints of its files inside stream-helper.js, then (when the
// javascript-obfuscator package is available) scrambles stream-helper.js so the check is hard to find and remove.
// Usage: node scripts/seal.js <app folder>
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const dir = path.resolve(process.argv[2] || ".");
const helper = path.join(dir, "stream-helper.js");
if (!fs.existsSync(helper)) { console.error("seal: stream-helper.js not found in " + dir); process.exit(1); }
const files = [];
for (const f of fs.readdirSync(dir)) if (/\.(html|js|webmanifest)$/i.test(f) && f !== "stream-helper.js") files.push(f);
const sp = path.join(dir, "speech");
if (fs.existsSync(sp)) for (const f of fs.readdirSync(sp)) if (/\.js$/i.test(f)) files.push("speech/" + f);
const seal = {};
for (const f of files) seal[f] = crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex");
let src = fs.readFileSync(helper, "utf8");
if (!src.includes("const SEAL = null; /*SEAL*/")) { console.error("seal: marker not found in stream-helper.js"); process.exit(1); }
src = src.replace("const SEAL = null; /*SEAL*/", "const SEAL = " + JSON.stringify(seal) + ";");
let obf = false;
try {
  const O = require("javascript-obfuscator");
  src = O.obfuscate(src, { target: "node", compact: true, renameGlobals: false, identifierNamesGenerator: "hexadecimal", stringArray: true, stringArrayEncoding: ["base64"], stringArrayThreshold: 0.6, stringArrayRotate: true, stringArrayShuffle: true, splitStrings: false, controlFlowFlattening: false, deadCodeInjection: false, selfDefending: false, transformObjectKeys: false, unicodeEscapeSequence: false }).getObfuscatedCode();
  obf = true;
} catch (e) { console.warn("seal: javascript-obfuscator not available (" + e.message.split("\n")[0] + "); sealing without scrambling"); }
fs.writeFileSync(helper, src);
console.log(`seal: ${files.length} files sealed (${files.join(", ")})${obf ? ", helper scrambled" : ""}`);
