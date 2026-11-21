// Template packs: a zip with looks and slides is added, the look shows on the verse screen, editing changes it and survives a restart,
// the slides go into the slide designs, the slides can be saved as a new pack (and read back), and a pack with bad values or a file that
// is not a zip does no harm.
exports.minutes = 3;
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const py = (code, ...args) => spawnSync("python3", ["-c", code, ...args], { encoding: "utf8" });
exports.run = async (R, { startApp, wait, hasFfmpeg }) => {
  if (!hasFfmpeg()) { R.ok("ffmpeg is installed (needed for this test)", false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trmwo-packs-"));
  const png = (f, col) => spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${col}:s=640x360`, "-frames:v", "1", f]);
  fs.mkdirSync(path.join(dir, "p", "images"), { recursive: true }); png(path.join(dir, "p", "images", "bg.png"), "red"); png(path.join(dir, "p", "images", "first.png"), "blue");
  const manifest = { format: 1, id: "grace-test", name: "Grace Test", author: "Tester & Co", version: 1,
    themes: [ { name: "Red picture", bg: ["#101010", "#202020"], fg: "#ffffff", ref: "#ffcc00", bar: "rgba(0,0,0,.8)", lh: 1.3, image: "images/bg.png", dim: 0 },
              { name: "Plain green", bg: ["#00ff00", "#00ff00"], fg: "#000000", ref: "#003300", lh: 1.2 } ],
    slides: [ { id: "first-time", title: "HELLO\nFRIEND", sub: "Pack subtitle", extra: "PACK DETAIL", side: "right", photo: "images/first.png", pal: "dusk" },
              { id: "no-such-slide-here", title: "x" } ] };
  fs.writeFileSync(path.join(dir, "p", "pack.json"), JSON.stringify(manifest));
  const zip = path.join(dir, "grace.rspack.zip"), mk = (src, out) => py("import zipfile,os,sys\nz=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)\nfor r,_,fs in os.walk(sys.argv[1]):\n  for f in fs:\n    p=os.path.join(r,f);z.write(p,os.path.relpath(p,sys.argv[1]))\nz.close()", src, out);
  mk(path.join(dir, "p"), zip);
  // a pack with bad values, and a file that is not a zip
  fs.mkdirSync(path.join(dir, "bad", "images"), { recursive: true });
  fs.writeFileSync(path.join(dir, "bad", "pack.json"), JSON.stringify({ id: "bad-one", name: "Bad <b>one</b>", themes: [ { name: "x\"><img src=x onerror=alert(1)>", bg: ["red;}</style><script>", "#123"], fg: "javascript:1", verse: { font: "x\"; evil", weight: 5000 }, lh: 99, image: "../../etc/passwd" } ], fonts: [ { name: "f", file: "../evil.woff2" } ] }));
  mk(path.join(dir, "bad"), path.join(dir, "bad.zip")); fs.writeFileSync(path.join(dir, "notzip.zip"), "this is not a zip file at all");
  const app = await startApp(), p = app.page;
  try {
    await p.setInputFiles("#pkFile", zip); await wait(1500);
    const opts = await app.D(() => [...document.querySelectorAll("#theme optgroup option")].map(o => o.value + "=" + o.textContent));
    R.ok("the pack's looks are added to the theme list", opts.length === 2 && /Red picture/.test(opts[0]) && /Plain green/.test(opts[1]), opts.join(" | "));
    const shot = () => app.D(() => { const c = document.createElement("canvas"); c.width = 480; c.height = 270; const g = c.getContext("2d"); window.TRMWO_DEBUG.verseDraw(g, 480, 270); const d = g.getImageData(4, 4, 1, 1).data; return [d[0], d[1], d[2]]; });
    const pick = v => app.D(v => { const s = document.getElementById("theme"); s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); }, v);
    await pick("pk:grace-test:0"); await wait(500);
    const red = await shot(); R.ok("a look with a picture draws the picture behind the words", red[0] > 200 && red[1] < 60 && red[2] < 60, red.join(","));
    await pick("pk:grace-test:1"); await wait(300);
    const green = await shot(); R.ok("a look with plain colours draws its colours", green[1] > 200 && green[0] < 60 && green[2] < 60, green.join(","));
    // editing with the panel
    await p.evaluate(() => { document.getElementById("pkBox").open = true; });
    await app.D(() => { const e = document.querySelector('#pkBox [data-pkf=bg0]'); e.value = "#0000ff"; e.dispatchEvent(new Event("input", { bubbles: true })); const f = document.querySelector('#pkBox [data-pkf=bg1]'); f.value = "#0000ff"; f.dispatchEvent(new Event("input", { bubbles: true })); });
    await wait(300); const blue = await shot(); R.ok("changing a colour in the panel changes the screen at once", blue[2] > 200 && blue[0] < 60 && blue[1] < 60, blue.join(","));
    await app.D(() => document.getElementById("pkCopy").click()); await wait(300);
    const n2 = await app.D(() => document.querySelectorAll("#theme optgroup option").length); R.ok("Copy this look adds a second look to the pack", n2 === 3, n2 + " looks");
    await wait(900);
    // slides
    await app.D(() => document.querySelector("[data-pks=grace-test]").click()); await wait(1500);
    const sc = await app.D(() => { const c = window.TRMWO_DEBUG.slideCfg("first-time"); return { t: c.title, s: c.sub, x: c.extra, p: c.pal }; });
    R.ok("Use slides puts the pack's words into the slide design", sc.t === "HELLO\nFRIEND" && sc.s === "Pack subtitle" && sc.x === "PACK DETAIL" && sc.p === "dusk", JSON.stringify(sc));
    const sp = await app.D(() => { const c = document.createElement("canvas"); c.width = 960; c.height = 540; const g = c.getContext("2d"); window.TRMWO_DEBUG.slideDraw(g, 960, 540, "first-time", 8); const d = g.getImageData(900, 270, 1, 1).data; const l = g.getImageData(60, 270, 1, 1).data; return { right: [d[0], d[1], d[2]], left: [l[0], l[1], l[2]] }; });
    R.ok("the slide shows the pack's photo on its side, fading into the colour on the other", sp.right[2] > 120 && sp.right[2] > sp.right[0] + 40 && sp.left[2] < 120, JSON.stringify(sp));
    const kinds = await app.D(() => window.TRMWO_DEBUG.slideKinds());
    const bad = await app.D(ks => { const out = []; for (const k of ks) { try { const c = document.createElement("canvas"); c.width = 480; c.height = 270; window.TRMWO_DEBUG.slideDraw(c.getContext("2d"), 480, 270, k, 6); } catch (e) { out.push(k + ": " + e.message); } } return out; }, kinds);
    R.ok("every slide design draws without errors (" + kinds.length + ")", bad.length === 0 && kinds.length >= 25, bad.join(" | "));
    // saving my slides as a pack, and reading it back
    const dl = p.waitForEvent("download", { timeout: 15000 });
    await app.D(() => window.TRMWO_DEBUG.packs.saveSlidesAsPack("Round trip")); const d = await dl.catch(() => null);
    R.ok("Save my slides makes a zip file", !!d && /round-trip\.rspack\.zip$/.test(d.suggestedFilename()), d && d.suggestedFilename());
    if (d) {
      const out = path.join(dir, "rt.zip"); await d.saveAs(out);
      const info = JSON.parse(py("import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1])\nm=json.loads(z.read('pack.json'))\nprint(json.dumps({'slides':[s['id'] for s in m['slides']],'photo':[s.get('photo') for s in m['slides'] if s.get('photo')],'files':z.namelist()}))", out).stdout || "{}");
      R.ok("the zip holds the changed slide and its photo", (info.slides || []).includes("first-time") && (info.files || []).some(f => /^images\/first-time\./.test(f)), JSON.stringify(info));
    }
    // a restart keeps the packs and the chosen look
    R.note("looks listed before the restart: " + (await app.D(() => [...document.querySelectorAll("#theme option")].map(o => o.value).join(" ")))); await pick("pk:grace-test:2"); await wait(900); R.note("stored before restart: " + (await app.D(() => localStorage.getItem("smx:theme") + " / " + window.TRMWO_DEBUG.themeNow())));
    await p.reload(); await wait(3500);
    const after = await app.D(() => ({ t: window.TRMWO_DEBUG.themeNow(), ls: localStorage.getItem("smx:theme"), sel: document.getElementById("theme").value, o: [...document.querySelectorAll("#theme optgroup option")].length }));
    R.ok("after a restart the packs are still there and the chosen look is back", after.t === "pk:grace-test:2" && after.o >= 3, JSON.stringify(after));
    // bad things do no harm
    await p.setInputFiles("#pkFile", path.join(dir, "notzip.zip")); await wait(800);
    R.ok("a file that is not a zip is refused with a plain message", /Couldn't add that pack: That isn't a zip file/.test(await app.D(() => (document.querySelector(".toast") || {}).textContent || "")));
    await p.setInputFiles("#pkFile", path.join(dir, "bad.zip")); await wait(1200);
    const bt = await app.D(() => { const t = window.TRMWO_DEBUG.packs.PACKS.get("bad-one"); return t ? JSON.stringify(t.manifest.themes[0]) : "none"; });
    const th = bt === "none" ? null : JSON.parse(bt);
    R.ok("bad values are replaced by safe ones", !!th && th.bg[0] === "#08142b" && th.fg === "#ffffff" && th.lh === 1.8 && th.verse.weight === 600 && !th.verse.font.includes('"') && th.image === "", bt);
    const html = await app.D(() => document.getElementById("pkBox").innerHTML);
    R.ok("nothing from a pack is placed into the page as code", !/<img src=x|<script|onerror/.test(html));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
};
