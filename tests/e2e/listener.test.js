exports.minutes = 3;
exports.run = async (R, { startApp, wait }) => {
  const fs = require("fs"), path = require("os").tmpdir() + "/fakebr.sh"; fs.writeFileSync(path, "#!/bin/sh\nexec sleep 600\n", { mode: 0o755 });
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions: ["microphone"], env: { TRMWO_BROWSER: path },
    init: () => { Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 Electron/30 Chrome/120" }); localStorage.setItem("smx:lEngine", '"online"'); localStorage.setItem("smx:lBackup", "false"); } });
  const errs = []; app.page.on("pageerror", e => errs.push(String(e)));
  try {
    await wait(1500);
    const eng = await app.D(() => document.getElementById("lEngine").value + "/" + document.getElementById("lBackup").checked);
    R.ok("engine online, backup box present and off", eng === "online/false", eng);
    await app.D(() => document.getElementById("btnListen").click()); await wait(3000);
    const push = o => fetch(app.url + "speech/push", { method: "POST", body: JSON.stringify(o) });
    await app.page.evaluate(async u => { await fetch(u + "speech/push", { method: "POST", body: JSON.stringify({ final: true, text: "hello revival congregation", alts: ["hello revival congregation"] }) }); }, app.url); await wait(800);
    const t1 = await app.D(() => document.getElementById("transcript").textContent);
    R.ok("words from the listening window reach the transcript", /hello revival congregation/.test(t1), t1.slice(0, 120));
    await app.D(() => window.TRMWO_DEBUG.restartListener(true, "test restart")); await wait(1500);
    const lg = app.log();
    R.ok("a restart keeps the window (opened once)", (lg.match(/Online speech window opened/g) || []).length === 1, lg.split("\n").filter(l => /speech/i.test(l)).join(" / "));
    R.ok("the restart reason is in the helper log", /Listener restarted: test restart \(the online listening window was kept\)/.test(lg));
    await app.page.evaluate(async u => { await fetch(u + "speech/push", { method: "POST", body: JSON.stringify({ final: true, text: "still listening after restart", alts: ["still listening after restart"] }) }); }, app.url); await wait(800);
    const t2 = await app.D(() => document.getElementById("transcript").textContent);
    R.ok("words still arrive after it", /still listening after restart/.test(t2), t2.slice(0, 160));
    await app.D(() => window.TRMWO_DEBUG.restartListener(false, "full test restart")); await wait(2500);
    R.ok("a full restart opens a new window and says why", (app.log().match(/Online speech window opened/g) || []).length === 2 && /closed \(the app restarted listening\)/.test(app.log()), app.log().split("\n").filter(l => /speech/i.test(l)).join(" / "));
    R.ok("no script errors", errs.length === 0, errs.join(" | "));
  } finally { await app.close(); }
};
