// Run in the Windows build: does Revival Studio keep drawing at its full rate when its window is minimised or hidden?
// (23 December 2026: minimised on Windows, the window still called itself visible but got one screen refresh a second, and the stream fell to one picture a second.)
// It starts the program's own main.js, with its own window settings, and looks at the window from the inside.   electron scripts/check-minimised.js [folder with main.js]
const { app } = require("electron"), path = require("path");
const dir = path.resolve(process.argv.slice(2).filter(a => !a.startsWith("-")).pop() || path.join(__dirname, "..", "electron")), sleep = ms => new Promise(r => setTimeout(r, ms));
const say = t => { process.stdout.write(t + "\n"); if (process.env.CHECK_OUT) try { require("fs").appendFileSync(process.env.CHECK_OUT, t + "\n"); } catch {} }, end = (code, t) => { say(t); setTimeout(() => app.exit(code), 300); };
setTimeout(() => end(1, "FAIL  the check took longer than 3 minutes"), 180000);
let begun = false;
app.on("browser-window-created", (e, win) => { if (!begun) { begun = true; run(win).catch(x => end(1, "FAIL  " + (x && x.stack || x))); } });
async function run(win) {
  const js = code => win.webContents.executeJavaScript(code, true);
  let ready = false; for (let i = 0; i < 200 && !ready; i++) { await sleep(500); try { ready = await js('document.readyState==="complete"&&/^[1-9]\\d* fps/.test((document.querySelector("#perfPill")||{}).textContent||"")'); } catch {} }
  if (!ready) return end(1, "FAIL  the app's page did not start drawing");
  await sleep(6000); await js("window.__rf=0;(function f(){window.__rf++;requestAnimationFrame(f);})();0");
  const look = async name => { await js("window.__rf=0;window.__t=performance.now();0"); const fps = []; for (let i = 0; i < 8; i++) { await sleep(1000); fps.push(+(await js('document.querySelector("#perfPill").textContent')).replace(/\D/g, "")); }
    const r = await js("({hidden:document.hidden,refresh:window.__rf/((performance.now()-window.__t)/1000)})"), drawn = fps.slice(2).reduce((a, x) => a + x, 0) / 6;
    say(`${name.padEnd(22)} calls itself ${r.hidden ? "hidden " : "visible"} | screen refresh ${r.refresh.toFixed(1).padStart(5)} a second | the program is drawn ${drawn.toFixed(1).padStart(4)} times a second`); return { drawn, refresh: r.refresh }; };
  say(`${process.platform}, Electron ${process.versions.electron}`);
  const open = await look("window open"); win.minimize(); await sleep(2500); const min = await look("minimised"); win.restore(); await sleep(2500); const back = await look("open again");
  win.hide(); await sleep(2500); const hid = await look("hidden"); win.show(); await sleep(1500);
  const bad = [["minimised", min], ["hidden", hid], ["open again", back]].filter(([, x]) => x.drawn < open.drawn * 0.8);
  if (min.refresh < 5) say("(as expected on Windows: a minimised window gets hardly any refresh; before 1.62.1 the picture fell to that rate)");
  end(bad.length ? 1 : 0, bad.length ? "FAIL  the program is drawn too slowly: " + bad.map(([n]) => n).join(", ") : "ok    the program keeps its full rate, minimised or hidden");
}
process.argv.push("--desktop");
require(path.join(dir, "main.js"));
