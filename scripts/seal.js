// Seals a built copy of the app: records the fingerprints of its files inside stream-helper.js, then (when the
// javascript-obfuscator package is available) scrambles stream-helper.js so the check is hard to find and remove.
// Usage: node scripts/seal.js <app folder>
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const dir = path.resolve(process.argv[2] || ".");
const helper = path.join(dir, "stream-helper.js");
if (!fs.existsSync(helper)) { console.error("seal: stream-helper.js not found in " + dir); process.exit(1); }
const files = [];
for (const f of fs.readdirSync(dir)) if (/\.(html|js|webmanifest)$/i.test(f) && f !== "stream-helper.js") files.push(f);
const jd = path.join(dir, "js");
if (fs.existsSync(jd)) for (const f of fs.readdirSync(jd)) if (/\.js$/i.test(f)) files.push("js/" + f);
const sp = path.join(dir, "speech");
if (fs.existsSync(sp)) for (const f of fs.readdirSync(sp)) if (/\.js$/i.test(f)) files.push("speech/" + f);
// the page code (index.html and remote.html inline scripts) is scrambled first, so what is fingerprinted is what ships
let O0 = null; try { O0 = require("javascript-obfuscator"); } catch {}
let pageObf = 0;
// the page code is only scrambled when TRMWO_SCRAMBLE_PAGE=1: scrambling the big page script left the 1.27.5 desktop app stuck on its start screen
if (O0 && process.env.TRMWO_SCRAMBLE_PAGE === "1") for (const f of ["index.html", "remote.html"]) {
  const fp = path.join(dir, f); if (!fs.existsSync(fp)) continue;
  let h = fs.readFileSync(fp, "utf8");
  h = h.replace(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g, (m, attrs, code) => {
    if (code.length < 2000 || /\bid=/i.test(attrs) || /type=["']?(?:application\/json|module|text\/template)/i.test(attrs)) return m;
    try { const out = O0.obfuscate(code, { target: "browser", compact: true, renameGlobals: false, identifierNamesGenerator: "hexadecimal", stringArray: true, stringArrayEncoding: ["base64"], stringArrayThreshold: 0.5, stringArrayRotate: true, stringArrayShuffle: true, splitStrings: false, controlFlowFlattening: false, deadCodeInjection: false, selfDefending: false, transformObjectKeys: false, unicodeEscapeSequence: false, reservedNames: ["^TRMWO_"] }).getObfuscatedCode(); pageObf++; return "<script" + attrs + ">" + out + "</script>"; }
    catch (e) { console.warn("seal: could not scramble a page script in " + f + " (" + e.message.split("\n")[0] + "); left as it is"); return m; }
  });
  fs.writeFileSync(fp, h);
}
const seal = {};
for (const f of files) seal[f] = crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex");
let src = fs.readFileSync(helper, "utf8");
if (!src.includes("const SEAL = null; /*SEAL*/")) { console.error("seal: marker not found in stream-helper.js"); process.exit(1); }
src = src.replace("const SEAL = null; /*SEAL*/", "const SEAL = " + JSON.stringify(seal) + ";");
let obf = false;
try {
  const O = require("javascript-obfuscator");
  src = O.obfuscate(src, { target: "node", compact: true, renameGlobals: false, identifierNamesGenerator: "hexadecimal", stringArray: true, stringArrayEncoding: ["base64"], stringArrayThreshold: 0.75, stringArrayRotate: true, stringArrayShuffle: true, stringArrayWrappersCount: 2, splitStrings: false, controlFlowFlattening: true, controlFlowFlatteningThreshold: 0.25, deadCodeInjection: false, selfDefending: false, transformObjectKeys: false, unicodeEscapeSequence: false }).getObfuscatedCode();
  obf = true;
} catch (e) { console.warn("seal: javascript-obfuscator not available (" + e.message.split("\n")[0] + "); sealing without scrambling"); }
fs.writeFileSync(helper, src);
console.log(`seal: ${files.length} files sealed (${files.join(", ")})${obf ? ", helper scrambled" : ""}${pageObf ? ", " + pageObf + " page scripts scrambled" : ""}`);
