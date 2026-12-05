const { _electron } = require(require.resolve("playwright", { paths: ["/home/claude/trmwo-service-app", process.cwd()] }));
const os = require("os"), fs = require("fs"), path = require("path");
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), "rcv-"));
  fs.writeFileSync(path.join(ud, "receiver.json"), JSON.stringify({ extraIps: ["192.168.1.77"], windows: [{ id: "a", name: "Hall", mode: "window", tiles: [{ source: { name: "STUDIO-PC (TRMWO Program)", url: "" } }, { source: { name: "STUDIO-PC (TRMWO Preview)", url: "" } }] }] }));
  const app = await _electron.launch({ executablePath: require("electron"), args: ["main.js", "--no-sandbox", "--user-data-dir=" + ud], env: { ...process.env, TRMWO_NDI_FAKE: "1" } });
  let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) { pass++; console.log("  ok  ", n); } else { fail++; console.log("  FAIL", n, d || ""); } };
  const ctl = await app.firstWindow(); await ctl.waitForSelector("#wins .card", { timeout: 15000 });
  await new Promise(r => setTimeout(r, 1500));
  const txt = await ctl.evaluate(() => document.body.innerText);
  ok("control lists sources incl. the typed-in IP", /TRMWO Program/.test(txt) && /192\.168\.1\.77/i.test(txt), txt.slice(0, 300));
  ok("saved screen shows", /Hall/.test(await ctl.evaluate(() => document.querySelector("#wins input").value)));
  await ctl.fill("#ip", "10.9.9.9"); await ctl.click("#addIp"); await new Promise(r => setTimeout(r, 1500));
  ok("adding an IP saves it", /10\.9\.9\.9/.test(await ctl.evaluate(() => document.querySelector("#ips").innerText)) && /10\.9\.9\.9/.test(fs.readFileSync(path.join(ud, "receiver.json"), "utf8")));
  await new Promise(r => setTimeout(r, 2500));   // "open my screens when the app starts" opens it by itself
  const wins = app.windows(); ok("the screen opened", wins.length === 2, wins.length);
  const disp = wins.find(w => w !== ctl);
  const px = await disp.evaluate(() => [...document.querySelectorAll("canvas")].map(c => { const d = c.getContext("2d").getImageData(10, 10, 1, 1).data; return [c.width, c.height, d[3]]; }));
  ok("two pictures are drawn (grid)", px.length === 2 && px.every(p => p[0] === 640 && p[1] === 360 && p[2] === 255), JSON.stringify(px));
  ok("the control shows it as open (Close button)", await ctl.evaluate(() => !!document.querySelector("#wins .card button.r")));
  disp.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))).catch(() => {}); await new Promise(r => setTimeout(r, 800));
  ok("Esc closes the screen", app.windows().length === 1);
  await ctl.waitForSelector("#wins .card button.p", { timeout: 5000 }).then(() => ok("…and the button says Open again", true), () => ok("…and the button says Open again", false));
  await ctl.click("#wins .card button.p"); await new Promise(r => setTimeout(r, 2000)); ok("Open brings it back", app.windows().length === 2);
  await app.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log("CRASH", e.message); process.exit(1); });
