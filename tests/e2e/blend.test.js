// Blending the two listeners: the online words write the transcript, the offline engine fills in, nothing is written twice.
exports.minutes = 3;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp();
  try {
    await wait(3500);
    const D = (fn, a) => app.D(fn, a), feed = (k, t, f = true) => D(a => window.TRMWO_DEBUG.blendFeed(a[0], a[1], a[2]), [k, t, f]), st = () => D(() => window.TRMWO_DEBUG.blendState());
    await D(() => { const b = [...document.querySelectorAll("button")].find(b => /Download KJV/.test(b.textContent)); if (b) b.click(); });   // the full Bible (from the test's copy)
    let ready = false; for (let i = 0; i < 40 && !ready; i++) { await wait(1000); ready = await D(() => window.TRMWO_DEBUG.bibleReady()); }
    await D(() => window.TRMWO_DEBUG.blendSim()); await D(() => window.TRMWO_DEBUG.blendClear());
    // 1. offline first, online a moment later: one line, from the online words
    await feed("offline", "four god so loved the world that he gave his only begotten son", false);
    let s = await st(); R.ok("the offline words show at once while the sentence is going", /four god so loved/.test(s.interim), s.interim);
    await feed("online", "For God so loved the world", false); s = await st();
    R.ok("then the online words take over the sentence in progress", /^For God so loved the world$/.test(s.interim), s.interim);
    await feed("offline", "for god so loved the world that he gave his only begotten son", true); await wait(300);
    s = await st(); R.ok("a finished offline line is held a moment (not written yet) while the online line is expected", s.finals.length === 0, JSON.stringify(s.finals));
    await feed("online", "For God so loved the world that he gave his only begotten Son", true); await wait(300);
    s = await st(); R.ok("the transcript has that sentence once, in the online words", s.finals.length === 1 && /^For God so loved the world that he gave his only begotten Son$/.test(s.finals[0]), JSON.stringify(s.finals));
    // 2. offline repeats the same speech after the online line: not written twice
    await feed("offline", "for god so loved the world that he gave his only begotten son", true); await wait(300);
    s = await st(); R.ok("a late offline copy of the same words is not written again", s.finals.length === 1, JSON.stringify(s.finals));
    // 3. the online service never answers: the offline line is written after a few seconds
    await feed("offline", "let us pray together now", true); await wait(500);
    s = await st(); R.ok("held, not lost", s.finals.length === 1, JSON.stringify(s.finals));
    await wait(3300); s = await st();
    R.ok("when the online service does not answer, the offline line is written", s.finals.length === 2 && /let us pray together now/.test(s.finals[1]), JSON.stringify(s.finals));
    // 4. the online service has been silent for a while: offline lines are written straight away
    await wait(6500);
    await feed("offline", "thank you jesus", true); await wait(300);
    s = await st(); R.ok("with the online service silent, an offline line is written at once", s.finals.length === 3 && /thank you jesus/.test(s.finals[2]), JSON.stringify(s.finals));
    await feed("online", "Thank you, Jesus", true); await wait(300);
    s = await st(); R.ok("and when the online line then comes, it replaces it (once)", s.finals.length === 3 && /^Thank you, Jesus$/.test(s.finals[2]), JSON.stringify(s.finals));
    // 5. a verse being read, with wrong words: corrected from the Bible
    await D(() => window.TRMWO_DEBUG.blendClear());
    await feed("online", "now listen john three sixteen says for god so lofted the world that he gave his only begotten son that whosoever believes in him should not perish but have everlasting life", true); await wait(500);
    s = await st(); R.ok("a verse read with wrong words is written with the verse's words", /so loved the world/.test(s.finals.join(" ")) && /believeth/.test(s.finals.join(" ")), JSON.stringify(s.finals));
    // 6. ordinary speech is left alone
    await feed("online", "my friends today we talk about love and about the world", true); await wait(300);
    s = await st(); R.ok("ordinary preaching is written as heard", s.finals[s.finals.length - 1] === "my friends today we talk about love and about the world", JSON.stringify(s.finals));
    // 7. switched off: the offline engine writes as before
    await D(() => { const c = document.getElementById("lBlend"); c.checked = false; c.dispatchEvent(new Event("change")); });
    await D(() => window.TRMWO_DEBUG.blendClear()); await feed("offline", "amen amen", true); await wait(300);
    s = await st(); R.ok("with Blend listeners off, offline lines are written as before", s.finals.length === 1 && s.finals[0] === "amen amen", JSON.stringify(s));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
