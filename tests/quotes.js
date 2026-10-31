// Checks quoted-verse finding against the full KJV: node tests/quotes.js <index.html> <kjv.json>
const fs = require("fs"), vm = require("vm");
const [html, kjv] = process.argv.slice(2);
const src = /<script id="engine">([\s\S]*?)<\/script>/.exec(fs.readFileSync(html, "utf8"))[1];
const ctx = { console, setTimeout, Map, Set }; vm.createContext(ctx);
vm.runInContext(src + "\nthis.E={Bible,Index,detectRefs,BOOKS,toBookArray};", ctx);
const { Bible, Index, BOOKS, toBookArray } = ctx.E;
const books = toBookArray(JSON.parse(fs.readFileSync(kjv, "utf8").replace(/^﻿/, "")));
Bible.books = books; Bible.code = "kjv";
const cases = [
  ["for god so loved the world that he gave his only begotten son", "John 3:16"],
  ["brethren the bible says for god so loved the world that he gave his only begotten son amen", "John 3:16"],
  ["for god so love the world that he gave his only forgotten son", "John 3:16"],
  ["and we know that all things work together for good to them that love god", "Romans 8:28"],
  ["i can do all things through christ which strengtheneth me", "Philippians 4:13"],
  ["i can do all things through christ that strengthens me", "Philippians 4:13"],
  ["the lord is my shepherd i shall not want", "Psalms 23:1"],
  ["trust in the lord with all thine heart and lean not unto thine own understanding", "Proverbs 3:5"],
  ["be still and know that i am god", "Psalms 46:10"],
  ["the steps of a good man are ordered by the lord and he delighteth in his way", "Psalms 37:23"],
  ["they that wait upon the lord shall renew their strength they shall mount up with wings as eagles", "Isaiah 40:31"],
  ["in the beginning was the word and the word was with god and the word was god", "John 1:1"],
  ["the lord is my light and my salvation whom shall i fear", "Psalms 27:1"],
  ["jesus christ the same yesterday and today and forever", "Hebrews 13:8"],
  ["my god shall supply all your need according to his riches in glory", "Philippians 4:19"],
  ["we are going to have a wonderful time in the presence of the lord today", null],
  ["good morning church we are happy to see all of you here today please be seated", null],
  ["let us stand up and give the lord a big clap offering of praise this morning", null],
];
Index.build(books, () => {
  let ok = 0;
  for (const [t, want] of cases) {
    const q = Index.findQuote(t), got = q ? `${BOOKS[q.bi][0]} ${q.c}:${q.vs}` : null;
    const pass = got === want; if (pass) ok++;
    console.log(`${pass ? "OK  " : "MISS"} ${JSON.stringify(t.slice(0, 60))} → ${got || "nothing"}${pass ? "" : " (wanted " + (want || "nothing") + ")"}${q ? " score " + q.score.toFixed(2) : ""}`);
  }
  const misses = cases.filter(([t, want]) => { const q = Index.findQuote(t); return (q ? `${BOOKS[q.bi][0]} ${q.c}:${q.vs}` : null) !== want; }).map(([t]) => t.slice(0, 40));
  console.log(`::notice title=quotes::${ok} of ${cases.length} correct${misses.length ? "; missed: " + misses.join(" | ") : ""}`);
  if (ok < cases.length - 2) process.exit(1);
});
