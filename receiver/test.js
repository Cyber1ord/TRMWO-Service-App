// Receiver checks that need no screen and no NDI network (a pretend NDI): node receiver/test.js
const { createNdi, cleanIps } = require("./ndi.js"), { normalize, grid } = require("./config.js");
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (d ? " → " + d : "")); } };
(async () => {
  ok("IP list: addresses, ports and names are kept", JSON.stringify(cleanIps("192.168.1.20, studio-pc.local 10.0.0.5:5961")) === '["192.168.1.20","studio-pc.local","10.0.0.5:5961"]');
  ok("IP list: junk and bad ports are dropped, duplicates removed", JSON.stringify(cleanIps(["192.168.1.20", "192.168.1.20", "bad address!", "1.2.3.4:99999", "", "<script>"])) === '["192.168.1.20"]');
  ok("IP list: at most 20", cleanIps(Array.from({ length: 40 }, (_, i) => "10.0.0." + i)).length === 20);
  const c = normalize({ extraIps: "10.1.1.1", windows: [{ id: "a", tiles: [{ source: { name: "PC (Program)", url: "10.1.1.1:5961" } }, {}, {}, {}, {}] }, { id: "a" }, null], autoStart: false });
  ok("config: tiles limited to 4, ids made unique, empty window gets a tile", c.windows[0].tiles.length === 4 && new Set(c.windows.map(w => w.id)).size === 3 && c.windows[1].tiles.length === 1, JSON.stringify(c.windows.map(w => w.id)));
  ok("config: bad input gives a safe default", normalize("x").windows.length === 0 && normalize(null).autoStart === true && normalize({ windows: [{ mode: "weird" }] }).windows[0].mode === "fullscreen");
  ok("config: grid sizes", grid(1).join() === "1,1" && grid(2).join() === "2,1" && grid(4).join() === "2,2");
  const n = createNdi({ fake: true });
  const f0 = await n.find([]); ok("finds the pretend sources", f0.ok && f0.sources.length === 3);
  const f1 = await n.find(["192.168.1.77"]); ok("a typed-in computer adds its sources", f1.sources.length === 4 && /192\.168\.1\.77:5961/.test(f1.sources[3].url) && /192\.168\.1\.77/i.test(f1.sources[3].name), JSON.stringify(f1.sources[3]));
  let v = 0, a = 0, st = []; const r = n.receive(f0.sources[0], { onVideo: x => { v++; if (x.w !== 640 || x.rgba.length !== 640 * 360 * 4) v = -1e9; }, onAudio: x => { a++; if (x.ch !== 2 || x.data.length !== x.ns * 8) a = -1e9; }, onState: s => st.push(s.state) });
  await new Promise(r => setTimeout(r, 400)); r.stop(); const v1 = v, a1 = a; await new Promise(r => setTimeout(r, 200));
  ok("receives picture and sound", v1 >= 5 && a1 >= 5 && st[0] === "connected", v1 + "/" + a1 + " " + st);
  ok("stop really stops", v === v1 && a === a1);
  console.log(`::notice title=receiver::${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
