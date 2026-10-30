// Turns OpenBible.info's cross_references.txt into the compact data/xrefs.json the app reads.
// node scripts/make-xrefs.js cross_references.txt out/xrefs.json [per verse, default 15]
const fs = require("fs");
const [src, out, perArg] = process.argv.slice(2);
const PER = +perArg || 15;
const OSIS = "Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev".split(" ");
const BI = new Map(OSIS.map((b, i) => [b, i]));
const one = s => { const m = /^(\w+)\.(\d+)\.(\d+)$/.exec(s); if (!m || !BI.has(m[1])) return null; return [BI.get(m[1]), +m[2], +m[3]]; };
const map = new Map(); let n = 0, bad = 0;
for (const line of fs.readFileSync(src, "utf8").split(/\r?\n/)) {
  const [from, to, votes] = line.split("\t");
  if (!from || !to || !/^-?\d+$/.test(votes || "")) continue;
  const f = one(from), [a, b] = to.split("-"), t1 = one(a), t2 = b ? one(b) : null;
  if (!f || !t1) { bad++; continue; }
  if (+votes < 1) continue;
  // ranges inside one chapter keep their end verse; longer ranges start at their first verse
  const x = `${t1[0]}.${t1[1]}.${t1[2]}` + (t2 && t2[0] === t1[0] && t2[1] === t1[1] && t2[2] > t1[2] ? `-${t2[2]}` : "");
  const k = `${f[0]}.${f[1]}.${f[2]}`;
  let a2 = map.get(k); if (!a2) map.set(k, a2 = []); a2.push([+votes, x]); n++;
}
const outObj = {};
for (const [k, arr] of map) outObj[k] = arr.sort((p, q) => q[0] - p[0]).slice(0, PER).map(p => p[1]);
fs.writeFileSync(out, JSON.stringify(outObj));
console.log(`    cross-references: ${n} links for ${map.size} verses (${bad} skipped), ${(fs.statSync(out).size / 1048576).toFixed(1)} MB`);
if (map.size < 20000) { console.error("Too few cross-references were read; the file format may have changed."); process.exit(1); }
