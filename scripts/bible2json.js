// Turns a public-domain Bible file into the app's simple layout: [{abbrev, chapters:[[verse 1, verse 2…], …]}, …] (66 books).
// Reads USFX XML (eBible.org / open-bibles) or the "resultset" JSON (bibleapi-bibles-json).
// Usage: node scripts/bible2json.js <input> <output.json>
const fs = require("fs");
const [inp, out] = process.argv.slice(2);
const IDS = "GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV".split(" ");
const raw = fs.readFileSync(inp, "utf8").replace(/^﻿/, "");
const books = IDS.map(id => ({ abbrev: id.toLowerCase(), chapters: [] }));
const clean = t => t.replace(/<f\b[^>]*>[\s\S]*?<\/f>/g, "").replace(/<x\b[^>]*>[\s\S]*?<\/x>/g, "").replace(/<fe\b[^>]*>[\s\S]*?<\/fe>/g, "")
  .replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
if (raw.trim().startsWith("{")) {
  for (const r of JSON.parse(raw).resultset.row) { const [, b, c, v, t] = r.field; const bk = books[b - 1]; if (!bk) continue; (bk.chapters[c - 1] = bk.chapters[c - 1] || [])[v - 1] = clean(String(t)); }
} else {
  const re = /<book id="([0-9A-Z]{3})"[\s\S]*?(?=<book id=|<\/usfx>|$)/g; let m;
  while ((m = re.exec(raw))) {
    const bi = IDS.indexOf(m[1]); if (bi < 0) continue;
    const body = m[0]; let ch = 0;
    // walk chapter and verse markers in order; a verse runs to its end marker or the next marker
    const tok = /<c id="(\d+)"[^>]*\/>|<v id="(\d+)[^"]*"[^>]*\/>/g; let t, cur = null;
    const flush = end => { if (cur) { let txt = body.slice(cur.start, end); const ve = txt.search(/<ve\s*\/>/); if (ve >= 0) txt = txt.slice(0, ve); txt = clean(txt); const arr = (books[bi].chapters[ch - 1] = books[bi].chapters[ch - 1] || []); arr[cur.v - 1] = (arr[cur.v - 1] ? arr[cur.v - 1] + " " : "") + txt; cur = null; } };
    while ((t = tok.exec(body))) { flush(t.index); if (t[1]) ch = +t[1]; else cur = { v: +t[2], start: tok.lastIndex }; }
    flush(body.length);
  }
}
let n = 0, empty = 0;
for (const b of books) { b.chapters = Array.from(b.chapters, ch => Array.from(ch || [], v => { n++; if (!v) empty++; return v || ""; })); }
const missing = books.filter(b => !b.chapters.length).map(b => b.abbrev);
if (missing.length) { console.error("missing books: " + missing.join(" ")); process.exit(1); }
fs.writeFileSync(out, JSON.stringify(books));
console.log(`${out}: 66 books, ${n} verses${empty ? ", " + empty + " empty" : ""}`);
