// Adds computer IDs or activation codes to revoked.json (stored as one-way fingerprints).
// Usage: node scripts/revoke.js TRMWO-XXXX-XXXX-XXXX-XXXX [more ids or codes...]
// Then commit revoked.json to the public repository; apps fetch it whenever they are online.
const fs = require("fs"), crypto = require("crypto"), f = require("path").join(__dirname, "..", "revoked.json");
const norm = x => String(x).toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");
const h = x => crypto.createHash("sha256").update("trmwo-revoke:" + norm(x)).digest("hex");
let j = { revoked: [] }; try { j = JSON.parse(fs.readFileSync(f, "utf8")); } catch {}
for (const a of process.argv.slice(2)) { const x = h(a); if (!j.revoked.includes(x)) j.revoked.push(x); }
fs.writeFileSync(f, JSON.stringify(j, null, 2)); console.log("revoked.json now holds " + j.revoked.length + " entries");
