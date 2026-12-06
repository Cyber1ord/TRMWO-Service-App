// The SPL meter: a 1 kHz tone as the microphone; the meter shows dBFS(A) near the tone's level, then reads what the operator sets it to.
exports.minutes = 3;
exports.run = async (R, { startApp, wait, toneWav }) => {
  const path = require("path"), os = require("os"), fs = require("fs"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-spl-")), tone = toneWav(path.join(dir, "tone.wav"));
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=" + tone], permissions: ["microphone", "camera"] });
  const p = app.page;
  try {
    // the tone as the microphone
    for (const sel of ["#grail [data-gid=sound]", "#rail [data-open=mixer]", "[data-open=mixer]"]) { const l = p.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await wait(800); } if (await p.locator("#micSel").count()) break; }
    const mic = await app.D(async () => { const s = document.getElementById("micSel"); if (!s) return ""; const v = [...s.options].find(o => o.value && o.value !== "__ask") || [...s.options].find(o => o.value); if (v) { s.value = v.value; s.dispatchEvent(new Event("change", { bubbles: true })); } return v ? v.textContent : ""; });
    R.ok("a microphone is chosen", !!mic, mic);
    await wait(2000);
    await wait(3000);
    const txt = () => app.D(() => document.getElementById("sfSpl").textContent);
    const t0 = await txt(), v0 = parseFloat(t0);
    R.ok("the meter shows dBFS(A) before it is set", /dBFS\(A\)/.test(t0), t0);
    R.ok("a 1 kHz tone at -21 dBFS reads about -21 (within 3 dB)", Math.abs(v0 + 21.1) < 3, t0);
    await app.D(() => { const i = document.getElementById("splCal"); i.value = "85"; document.getElementById("splSet").click(); });
    await wait(2500);
    const t1 = await txt(), v1 = parseFloat(t1);
    R.ok("after Set 85 it reads dB SPL(A) near 85 (within 1 dB)", /dB SPL\(A\)/.test(t1) && Math.abs(v1 - 85) < 1, t1);
    await app.D(() => document.getElementById("sysPill").click()); await wait(2500);
    const sysTxt = await app.D(() => document.getElementById("sysList").innerText);
    R.ok("the System monitor panel shows the SPL row (85.0 dB SPL)", /Sound level \(SPL[\s\S]*85\.\d dB SPL/.test(sysTxt), (sysTxt.match(/Sound level[^\n]*\n[^\n]*/) || [""])[0]);
    await app.D(() => { const d = document.getElementById("dlgSys"); if (d && d.open) d.close(); });
    await app.D(() => { document.getElementById("splCal").value = ""; document.getElementById("splSet").click(); }); await wait(1500);
    R.ok("Set with nothing typed goes back to dBFS", /dBFS\(A\)/.test(await txt()), await txt());
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
