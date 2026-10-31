#!/usr/bin/env node
/*
 * TRMWO Service App – stream helper
 * ---------------------------------
 * Browsers cannot send video straight to YouTube or Facebook (they need RTMP).
 * This small program runs on the same computer as the app. It:
 *   1. serves the app at http://localhost:8090 (so camera and microphone are allowed), and
 *   2. receives the program video from the app and sends it to YouTube, Facebook
 *      or any RTMP server at the same time, using ffmpeg.
 *
 * Needs: Node.js 18 or newer, and ffmpeg installed (or ffmpeg.exe next to this file).
 * No other packages. Start it with:  node stream-helper.js
 *
 * Desktop mode (used by the Windows installer):  TRMWO.exe stream-helper.js --desktop
 *   starts the server quietly, opens the app in its own Edge window (no browser bars,
 *   separate profile so settings, songs and the Bible stay put), and quits when that
 *   window is closed. Only one copy runs at a time.
 */
"use strict";
const http = require("http"), https = require("https");
const APP_VERSION = (() => { try { return require("fs").readFileSync(require("path").join(__dirname, "version.txt"), "utf8").trim(); } catch { return ""; } })();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const PORT = +(process.env.PORT || 8090);
const HOST = process.env.HOST || "127.0.0.1";   // only this computer can connect
const ROOT = __dirname;
const DESKTOP = process.argv.includes("--desktop");
const os = require("os");
const DATA_DIR = path.join(
  process.env.LOCALAPPDATA || (process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support") : path.join(os.homedir(), ".local", "share")),
  "TRMWO Service App");
const NOWIN = { windowsHide: true };
/* ---------------- machine approval ----------------
 * The app runs only on computers the ministry has approved. Each computer has an ID made from its own hardware
 * identity (Windows MachineGuid, Mac IOPlatformUUID). The administrator turns that ID into an activation code with
 * the private activation tool; the app checks the code with the public key below. Codes can't be made without
 * the private key, and a code only fits the computer it was made for. */
const LICENSE_PUBLIC_KEY = "MCowBQYDK2VwAyEAmnUDHt4iXlaqc+gPTJ2lMs5knQIuD3O6b7t71icVftk=";
const LICENSE_FILE = path.join(DATA_DIR, "license.json");
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function b32enc(buf) { let bits = 0, val = 0, out = ""; for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(val << (5 - bits)) & 31]; return out; }
function b32dec(str) { const s = str.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, ""); let bits = 0, val = 0; const out = []; for (const ch of s) { const v = B32.indexOf(ch); if (v < 0) continue; val = (val << 5) | v; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
function machineRaw() {
  try {
    const { execFileSync } = require("child_process");
    if (process.platform === "win32") { const o = execFileSync("reg", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid", "/reg:64"], { encoding: "utf8", windowsHide: true }); const m = /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(o); if (m) return m[1]; }
    else if (process.platform === "darwin") { const o = execFileSync("/usr/sbin/ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"], { encoding: "utf8" }); const m = /"IOPlatformUUID" = "([^"]+)"/.exec(o); if (m) return m[1]; }
    else { const id = fs.readFileSync("/etc/machine-id", "utf8").trim(); if (id) return id; }
  } catch {}
  return os.hostname() + "|" + ((os.cpus()[0] || {}).model || "") + "|" + os.platform();
}
const MACHINE_ID = (() => { const h = b32enc(crypto.createHash("sha256").update("trmwo-machine:" + machineRaw()).digest()).slice(0, 16); return "TRMWO-" + h.match(/.{4}/g).join("-"); })();
function checkCode(code) {
  try { const sig = b32dec(String(code || "")); if (sig.length !== 64) return false;
    const key = crypto.createPublicKey({ key: Buffer.from(LICENSE_PUBLIC_KEY, "base64"), format: "der", type: "spki" });
    return crypto.verify(null, Buffer.from("TRMWO1:" + MACHINE_ID), key, sig); } catch { return false; }
}
let ACTIVATED = !!process.env.TRMWO_NO_LICENSE || (() => { try { return checkCode(JSON.parse(fs.readFileSync(LICENSE_FILE, "utf8")).code); } catch { return false; } })();
const ACTIVATE_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Activate TRMWO Service App</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 30%,#16305e,#0a1428 60%,#05080f);color:#e7ebf1;font:16px/1.5 system-ui,sans-serif}
.c{max-width:600px;padding:32px;text-align:center}img{width:110px;height:110px;border-radius:50%}h1{font-size:24px;margin:14px 0 4px}p{color:#b9c2cf}
.id{font:600 26px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.06em;background:#06080b;border:1px solid #2b3644;border-radius:10px;padding:14px;margin:14px 0;user-select:all;color:#f2c45a}
textarea{width:100%;box-sizing:border-box;min-height:96px;background:#06080b;color:#e7ebf1;border:1px solid #2b3644;border-radius:10px;padding:10px;font:14px ui-monospace,Menlo,Consolas,monospace}
button{font:600 15px system-ui;border-radius:8px;border:1px solid #3a4554;background:#1a212b;color:#e7ebf1;padding:9px 16px;cursor:pointer;margin:6px}button.p{background:#f2b134;border-color:#f2b134;color:#1a1200}
.m{min-height:1.4em;margin-top:8px}.ok{color:#2fbf71}.bad{color:#ff6b70}</style></head><body><div class="c">
<img src="icon-512.png" alt=""><h1>This computer isn't approved yet</h1>
<p>TRMWO Service App runs only on computers approved by the ministry. Send this computer's ID to your administrator. They send back an activation code.</p>
<div class="id" id="id">__ID__</div><button id="cp">Copy the ID</button>
<p style="margin-top:22px">Paste the activation code here:</p><textarea id="code" placeholder="XXXXX-XXXXX-…" spellcheck="false"></textarea>
<div><button class="p" id="go">Activate</button></div><div class="m" id="m"></div></div>
<script>document.getElementById("cp").onclick=async()=>{try{await navigator.clipboard.writeText("__ID__");document.getElementById("m").textContent="ID copied.";}catch{document.getElementById("m").textContent="Select the ID above and copy it.";}};
document.getElementById("go").onclick=async()=>{const m=document.getElementById("m");m.className="m";m.textContent="Checking…";
try{const r=await fetch("/activate",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"activate"},body:JSON.stringify({code:document.getElementById("code").value})});
if(r.ok){m.className="m ok";m.textContent="Approved. Starting the app…";setTimeout(()=>location.replace("/"),900);}else{m.className="m bad";m.textContent="That code doesn't fit this computer. Check you copied all of it, and that it was made for the ID above.";}}catch(e){m.className="m bad";m.textContent="The app's helper isn't answering. Close the app and open it again.";}};</script></body></html>`;
            // never flash console windows for ffmpeg on Windows

function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const exe = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  for (const p of [path.join(ROOT, "ffmpeg", exe), path.join(ROOT, exe)]) if (fs.existsSync(p)) return p;   // bundled copy first
  return "ffmpeg";
}
const FFMPEG = findFfmpeg();

/* ---------------- static files ---------------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".webmanifest": "application/manifest+json", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".gz": "application/gzip", ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/") p = "/index.html";
  // machine approval: until this computer is approved, the app page is the activation page
  if (p === "/activate" && req.method === "POST" && req.headers["x-trmwo"] === "activate") {
    let body = ""; req.on("data", c => { body += c; if (body.length > 4000) req.destroy(); });
    req.on("end", () => { let code = ""; try { code = JSON.parse(body).code; } catch {}
      if (checkCode(code)) { ACTIVATED = true; try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(LICENSE_FILE, JSON.stringify({ id: MACHINE_ID, code: String(code).trim(), at: new Date().toISOString() })); } catch {} log("This computer was approved (" + MACHINE_ID + ")"); res.writeHead(204); res.end(); }
      else { res.writeHead(403); res.end(); } });
    return;
  }
  if (!ACTIVATED && (p === "/index.html" || p === "/remote.html")) { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); return res.end(ACTIVATE_PAGE.replace(/__ID__/g, MACHINE_ID)); }
  if (p === "/alive") { lastAlive = Date.now(); res.writeHead(204, { "cache-control": "no-store" }); return res.end(); }
  if (p === "/health") { res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" }); return res.end(JSON.stringify({ ok: true, app: "trmwo", root: ROOT, version: APP_VERSION, activated: ACTIVATED, machine: MACHINE_ID, ips: lanIps().map(x => x.address || x).slice(0, 3), speech: fs.existsSync(path.join(ROOT, "speech", "model-en.tar.gz")), ffmpeg: FFMPEG, live: !!session, desktop: DESKTOP, aliveAgo: lastAlive ? Date.now() - lastAlive : null, hw: hwEncoder === undefined ? "checking" : hwEncoder ? HW_NAMES[hwEncoder] : "" })); }
  // lyrics search for the Lyrics panel (LRCLIB, a free online lyrics library); done here so the browser isn't blocked
  if (p === "/lyrics-search") {
    const q = String(new URL(req.url, "http://x").searchParams.get("q") || "").slice(0, 200).trim();
    if (!q) { res.writeHead(400); return res.end("[]"); }
    const ask = qs => new Promise(r => {
      const g = https.get({ host: "lrclib.net", path: "/api/search?" + qs, headers: { "user-agent": "TRMWO Service App (church presentation software)" }, timeout: 12000 }, rs => {
        let d = ""; rs.setEncoding("utf8"); rs.on("data", c => { d += c; if (d.length > 8e6) rs.destroy(); });
        rs.on("end", () => { try { r(rs.statusCode === 200 ? JSON.parse(d) : rs.statusCode === 503 ? "busy" : null); } catch { r(null); } });
      });
      g.on("timeout", () => g.destroy(new Error("timeout"))); g.on("error", () => r(null));
    }).then(async r => { if (r !== "busy") return r; await new Promise(w => setTimeout(w, 1500)); return ask1(qs); });   // "busy": wait and try once more
    const ask1 = qs => new Promise(r => {
      const g = https.get({ host: "lrclib.net", path: "/api/search?" + qs, headers: { "user-agent": "TRMWO Service App (church presentation software)" }, timeout: 12000 }, rs => {
        let d = ""; rs.setEncoding("utf8"); rs.on("data", c => { d += c; });
        rs.on("end", () => { try { r(rs.statusCode === 200 ? JSON.parse(d) : null); } catch { r(null); } });
      });
      g.on("timeout", () => g.destroy(new Error("timeout"))); g.on("error", () => r(null));
    });
    (async () => {
      // free search first; if it finds no words, search by title (and by title + singer when "title - singer" is typed)
      const parts = q.split(/\s+[-–]\s+|\s+by\s+/i);
      const tries = ["q=" + encodeURIComponent(q), "track_name=" + encodeURIComponent(parts[0])];
      if (parts[1]) tries.push("track_name=" + encodeURIComponent(parts[0]) + "&artist_name=" + encodeURIComponent(parts[1]));
      let all = [], reached = false;
      for (const t of tries) {
        const r = await ask(t); if (r) reached = true;
        for (const x of r || []) if (x.plainLyrics && !all.some(y => y.id === x.id)) all.push(x);
        if (all.length >= 5) break;
      }
      let out = all.slice(0, 20).map(x => ({ title: x.trackName || x.name || "", artist: x.artistName || "", album: x.albumName || "", lyrics: x.plainLyrics || "" }));
      // second library (lyrics.ovh): find likely songs by title, then fetch the words for the first few
      if (out.length < 3) {
        const get = (host, pth) => new Promise(r => { const g = https.get({ host, path: pth, headers: { "user-agent": "TRMWO Service App" }, timeout: 10000 }, rs => { let d = ""; rs.setEncoding("utf8"); rs.on("data", c => d += c); rs.on("end", () => { try { r(rs.statusCode === 200 ? JSON.parse(d) : null); } catch { r(null); } }); }); g.on("timeout", () => g.destroy()); g.on("error", () => r(null)); });
        const sug = await get("api.lyrics.ovh", "/suggest/" + encodeURIComponent(q));
        if (sug) reached = true;
        const seen = new Set(out.map(x => (x.title + "|" + x.artist).toLowerCase()));
        const picks = ((sug && sug.data) || []).filter(x => { const k = (x.title + "|" + (x.artist && x.artist.name)).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
        const got = await Promise.all(picks.map(async x => { const l = await get("api.lyrics.ovh", "/v1/" + encodeURIComponent(x.artist.name) + "/" + encodeURIComponent(x.title)); return l && l.lyrics ? { title: x.title, artist: x.artist.name, album: (x.album && x.album.title) || "", lyrics: l.lyrics.replace(/\r/g, "").replace(/^Paroles de la chanson.*\n/i, "") } : null; }));
        out = out.concat(got.filter(Boolean));
      }
      res.writeHead(reached ? 200 : 502, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(out));
    })();
    return;
  }
  // another copy of the app (for example a newer install) asks this one to step aside; the custom header keeps web pages from doing it
  if (p === "/quit" && req.method === "POST" && req.headers["x-trmwo"] === "quit") {
    res.writeHead(session ? 409 : 204); res.end();
    if (!session) { log("Closing: another copy of TRMWO Service App is starting from " + (req.headers["x-trmwo-root"] || "another folder")); setTimeout(() => process.exit(0), 300); }
    return;
  }
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT) || path.basename(file).startsWith(".") || /stream-helper/.test(file)) { res.writeHead(404); return res.end("Not found"); }
  const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
  if (req.method === "HEAD") { fs.stat(file, (err, st) => { if (err || !st.isFile()) { res.writeHead(404); return res.end(); } res.writeHead(200, { "content-type": type, "content-length": st.size, "cache-control": "no-cache" }); res.end(); }); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "content-type": type, "content-length": st.size, "cache-control": "no-cache" });
    fs.createReadStream(file).pipe(res);                       // streamed, so the large speech models don't fill the memory
  });
});

/* ---------------- minimal WebSocket (RFC 6455) ---------------- */
function wsAccept(key) { return crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64"); }
function wsFrame(payload, opcode) {
  const len = payload.length; let head;
  if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
  else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  head[0] = 0x80 | opcode;
  return Buffer.concat([head, payload]);
}
class WsConn {
  constructor(socket, onMessage, onClose) {
    this.s = socket; this.buf = Buffer.alloc(0); this.frag = null; this.fragOp = 0; this.closed = false;
    this.onMessage = onMessage; this.onClose = onClose;
    socket.on("data", d => { this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d; this.parse(); });
    socket.on("close", () => this.finish());
    socket.on("error", () => this.finish());
  }
  finish() { if (this.closed) return; this.closed = true; this.onClose && this.onClose(); }
  parse() {
    for (;;) {
      const b = this.buf; if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0, op = b[0] & 0x0f, masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      const need = off + (masked ? 4 : 0) + len; if (b.length < need) return;
      let data = b.subarray(off + (masked ? 4 : 0), need);
      if (masked) { const m = b.subarray(off, off + 4); data = Buffer.from(data); for (let i = 0; i < data.length; i++) data[i] ^= m[i & 3]; }
      this.buf = b.subarray(need);
      if (op === 0x8) { this.send(Buffer.alloc(0), 0x8); this.s.end(); this.finish(); return; }
      if (op === 0x9) { this.send(data, 0xA); continue; }
      if (op === 0xA) continue;
      if (op === 0x0) { this.frag.push(data); if (fin) { const all = Buffer.concat(this.frag); this.frag = null; this.onMessage(all, this.fragOp === 0x1); } continue; }
      if (!fin) { this.frag = [data]; this.fragOp = op; continue; }
      this.onMessage(data, op === 0x1);
    }
  }
  send(data, op) { if (!this.closed && !this.s.destroyed) this.s.write(wsFrame(Buffer.isBuffer(data) ? data : Buffer.from(data), op)); }
  json(o) { this.send(Buffer.from(JSON.stringify(o)), 0x1); }
}

/* ---------------- ffmpeg session ---------------- */
let session = null;
function teeEscape(u) { return u.replace(/([\\|\[\]])/g, "\\$1"); }
/* Video encoding is the heaviest job on the computer, so the helper picks the lightest way that works:
 *   copy     - the browser already made H.264 (often on the graphics card): just pass it on, almost no work
 *   hardware - the graphics card's video encoder (NVIDIA NVENC, Intel Quick Sync, AMD AMF, Apple VideoToolbox)
 *   software - x264 on the processor (works everywhere, uses the most power)
 * Outputs arrive as { url, maxH }. Destinations that can't take the full picture (Facebook: 1080p)
 * get their own scaled copy from the same input. */
const HW_CANDIDATES = process.platform === "darwin" ? ["h264_videotoolbox"] : ["h264_nvenc", "h264_qsv", "h264_amf"];
const HW_NAMES = { h264_nvenc: "NVIDIA graphics card", h264_qsv: "Intel Quick Sync", h264_amf: "AMD graphics card", h264_videotoolbox: "Mac hardware encoder" };
let hwEncoder;                                     // undefined = not checked yet, null = none
function probeEncoder(name) {
  return new Promise(res => {
    let p; try { p = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=black:s=640x360:r=30:d=0.5", "-pix_fmt", "nv12", "-c:v", name, "-f", "null", "-"], { stdio: "ignore", ...NOWIN }); }
    catch { return res(false); }
    const tm = setTimeout(() => { try { p.kill(); } catch {} res(false); }, 10000);
    p.on("error", () => { clearTimeout(tm); res(false); });
    p.on("close", c => { clearTimeout(tm); res(c === 0); });
  });
}
let hwChecking = null;
function detectHw() {
  if (hwEncoder !== undefined) return Promise.resolve(hwEncoder);
  return hwChecking ??= (async () => { for (const n of HW_CANDIDATES) if (await probeEncoder(n)) return (hwEncoder = n); return (hwEncoder = null); })();
}
function encArgs(name, kb, fps, hh, o) {
  const rate = ["-b:v", kb + "k", "-maxrate", kb + "k", "-bufsize", kb * 2 + "k", "-r", String(fps), "-g", String(fps * 2)];
  switch (name) {
    case "h264_nvenc": return ["-c:v", "h264_nvenc", "-preset", "p4", "-tune", "ll", "-rc", "cbr", "-profile:v", "high", "-pix_fmt", "yuv420p", "-bf", "2", ...rate];
    case "h264_qsv": return ["-c:v", "h264_qsv", "-preset", "veryfast", "-look_ahead", "0", "-profile:v", "high", "-pix_fmt", "nv12", ...rate];
    case "h264_amf": return ["-c:v", "h264_amf", "-usage", "lowlatency", "-quality", "speed", "-rc", "cbr", "-profile:v", "high", "-pix_fmt", "nv12", ...rate];
    case "h264_videotoolbox": return ["-c:v", "h264_videotoolbox", "-realtime", "1", "-profile:v", "high", "-pix_fmt", "yuv420p", ...rate];
    default: {
      const preset = o.preset || (hh >= 2160 ? "ultrafast" : hh >= 1440 ? "superfast" : fps > 30 ? "faster" : "veryfast");
      return ["-c:v", "libx264", "-preset", preset, "-tune", "zerolatency", "-profile:v", "high", "-pix_fmt", "yuv420p", "-keyint_min", String(fps * 2), "-sc_threshold", "0", ...rate];
    }
  }
}
/* One encoder, then one small sender per destination, so each destination can start and stop on its own:
 *   browser ──► encoder ffmpeg (copy or encode, H.264 + AAC) ──► MPEG-TS ──► helper ──┬─► sender ffmpeg ─► YouTube
 *                                                                                        ├─► sender ffmpeg ─► Facebook (scaled to 1080p if needed)
 *                                                                                        └─► …
 * Senders copy the video (almost no work) unless that destination needs a smaller picture. A sender that loses
 * its connection tries again by itself. */
function streamPlan(o) {
  const vb = Math.max(800, Math.min(60000, +o.videoKbps || 6000));
  const fps = [24, 25, 30, 50, 60].includes(+o.fps) ? +o.fps : 30;
  const h = +o.height || 1080;
  const mode = ["auto", "browser", "hardware", "software"].includes(o.encoder) ? o.encoder : "auto";
  const copy = !!o.inputH264 && (mode === "auto" || mode === "browser");
  const encoder = mode === "software" ? "libx264" : (hwEncoder || "libx264");
  const ak = [96, 128, 160, 192, 256, 320].includes(+o.audioKbps) ? +o.audioKbps : 160, ach = +o.audioCh === 1 ? 1 : 2;
  return { vb, fps, h, copy, encoder, ak, ach, o };
}
function buildArgs(o) {
  const P = streamPlan(o);
  const v = P.copy ? ["-c:v", "copy"] : encArgs(P.encoder, P.vb, P.fps, P.h, o);
  const args = ["-hide_banner", "-loglevel", "info", "-stats_period", "1",
    "-fflags", "+genpts", "-thread_queue_size", "1024", "-i", "pipe:0",
    "-map", "0:v:0", "-map", "0:a:0?", ...v,
    "-c:a", "aac", "-b:a", P.ak + "k", "-ar", "48000", "-ac", String(P.ach),
    "-f", "mpegts", "-mpegts_flags", "+resend_headers", "-muxdelay", "0", "-flush_packets", "1", "pipe:1"];
  args.info = `${P.h}p: ${P.copy ? "passed through from the browser" : (HW_NAMES[P.encoder] || "processor (x264)")}`;
  return args;
}
// each destination copies the main stream, unless it asked for a smaller picture, a lower bitrate or other audio
function senderArgs(P, out) {
  let th = out.h && out.h < P.h ? out.h : P.h;
  if (out.maxH && out.maxH < th) th = out.maxH;
  const kb = out.kbps ? Math.min(out.kbps, P.vb) : (th < P.h ? Math.min(P.vb, th >= 1080 ? 6000 : th >= 720 ? 4000 : 1500) : P.vb);
  const reV = th < P.h || (out.kbps && out.kbps < P.vb * 0.95);
  const enc = P.encoder === "libx264" || !hwEncoder ? "libx264" : P.encoder;
  const v = reV ? [...(th < P.h ? ["-vf", `scale=-2:${th}`] : []), ...encArgs(enc, kb, P.fps, th, P.o)] : ["-c:v", "copy"];
  const a = out.akbps && out.akbps !== P.ak ? ["-c:a", "aac", "-b:a", out.akbps + "k", "-ar", "48000"] : ["-c:a", "copy"];
  const srt = /^srt:\/\//i.test(out.url);
  return ["-hide_banner", "-loglevel", "info", "-stats_period", "1",
    "-fflags", "+genpts+discardcorrupt", "-f", "mpegts", "-i", "pipe:0",
    "-map", "0:v:0", "-map", "0:a:0?", ...v, ...a,
    ...(srt ? ["-f", "mpegts", "-mpegts_flags", "+resend_headers"] : ["-f", "flv", "-flvflags", "no_duration_filesize"]), out.url];
}
function normOutput(u) { return typeof u === "string" ? { id: u, url: u, maxH: 0 } : (u && typeof u === "object" ? { id: String(u.id || u.url), name: String(u.name || ""), url: u.url, maxH: +u.maxH || 0, h: +u.h || 0, kbps: +u.kbps || 0, akbps: +u.akbps || 0 } : null); }
function validOutput(o) { const u = o && o.url; return typeof u === "string" && (/^rtmps?:\/\/[^\s]+$/i.test(u) || /^srt:\/\/[\w.\-\[\]:]+(\?[\w=&%.\-]*)?$/i.test(u) || (process.env.ALLOW_FILE_OUTPUT && /^[\w./-]+\.(flv|ts)$/.test(u))); }
const maskUrl = u => u.replace(/\/[^/]*$/, "/****");

async function startSession(ws, o) {
  if (session) { ws.json({ type: "error", message: "A stream is already running from another window. End it there first." }); return; }
  const outputs = (o.outputs || []).map(normOutput).filter(validOutput);
  if (o.encoder !== "software" && o.encoder !== "browser") await detectHw();
  if (o.encoder === "hardware" && !hwEncoder) ws.json({ type: "log", level: "warn", message: "No graphics-card encoder was found, so the processor is encoding instead." });
  const P = streamPlan(o), args = buildArgs(o);
  ws.json({ type: "info", message: args.info });
  let ff;
  try { ff = spawn(FFMPEG, args, { stdio: ["pipe", "pipe", "pipe"], ...NOWIN }); }
  catch (e) { ws.json({ type: "error", message: "Could not start ffmpeg: " + e.message }); return; }
  const s = session = { ws, ff, P, tail: [], started: Date.now(), ended: false, dests: new Map(), carry: Buffer.alloc(0) };
  ff.on("error", e => {
    ws.json({ type: "error", message: e.code === "ENOENT" ? "ffmpeg is not installed. Install it, or put ffmpeg.exe in the same folder as this helper." : "ffmpeg error: " + e.message });
  });
  ff.stdin.on("error", () => {});
  // hand every finished MPEG-TS packet (188 bytes) to each sender that is running
  ff.stdout.on("data", chunk => {
    const b = s.carry.length ? Buffer.concat([s.carry, chunk]) : chunk, n = b.length - (b.length % 188);
    s.carry = b.subarray(n); if (!n) return;
    const pk = b.subarray(0, n);
    for (const d of s.dests.values()) {
      if (!d.proc || d.closed) continue;
      if (d.proc.stdin.writableLength > 12e6) { if (!d.lagged) { d.lagged = true; destMsg(s, d, { warn: "This destination's internet is too slow; some video is being skipped." }); } continue; }
      d.lagged = false; d.proc.stdin.write(pk);
    }
  });
  let lastStats = 0;
  ff.stderr.setEncoding("utf8");
  ff.stderr.on("data", chunk => {
    for (const line of chunk.split(/\r|\n/)) {
      if (!line.trim()) continue;
      const m = line.match(/time=\s*(-?[\d:.]+).*?speed=\s*([\d.]+)/);   // "frame=/fps=" only appear when ffmpeg encodes video itself
      if (m) { const t = Date.now(); if (t - lastStats > 900) { lastStats = t; const f = line.match(/frame=\s*(\d+).*?fps=\s*([\d.]+)/), b = line.match(/bitrate=\s*([\d.]+)/); ws.json({ type: "stats", frame: f ? +f[1] : null, fps: f ? +f[2] : null, time: m[1], kbps: b ? +b[1] : 0, speed: m[2] }); } continue; }
      if (/^\s*(frame=|size=)/.test(line)) continue;
      s.tail.push(line); if (s.tail.length > 30) s.tail.shift();
      if (/error|failed|Unable/i.test(line) && !/non monotonic/i.test(line)) ws.json({ type: "log", level: "warn", message: line.slice(0, 300) });
    }
  });
  ff.on("close", code => {
    s.ended = true; if (session === s) session = null;
    for (const d of s.dests.values()) stopDest(s, d.id, true);
    const why = code === 0 || s.stopping ? "" : s.tail.filter(l => /error|refused|failed|denied|invalid|unable/i.test(l)).slice(-3).join(" · ") || ("ffmpeg stopped (code " + code + ")");
    ws.json({ type: "ended", code, message: why });
    log(`Stream ended${why ? ": " + why : ""}`);
  });
  log(`Quality: ${o.width || "?"}x${o.height || "?"} @ ${o.fps || 30} fps, ${o.videoKbps} kbps`);
  ws.json({ type: "ready" });
  for (const out of outputs) startDest(s, out);
}
function destMsg(s, d, extra) { s.ws.json({ type: "dest", id: d.id, state: d.state, ...extra }); }
function startDest(s, out) {
  if (!s || s.ended) return;
  out = normOutput(out);
  if (!validOutput(out)) { s.ws.json({ type: "dest", id: out && out.id, state: "error", message: "The server address should start with rtmp:// or rtmps://." }); return; }
  let d = s.dests.get(out.id);
  if (d && d.proc && !d.closed) return;                       // already running
  d = { ...out, tries: d ? d.tries : 0, state: "connecting", stopping: false, tail: [], closed: false, live: false };
  s.dests.set(d.id, d);
  let p;
  try { p = spawn(FFMPEG, senderArgs(s.P, d), { stdio: ["pipe", "ignore", "pipe"], ...NOWIN }); }
  catch (e) { d.state = "error"; destMsg(s, d, { message: "Could not start: " + e.message }); return; }
  d.proc = p; destMsg(s, d, {});
  log(`Starting ${d.name || "destination"}: ${maskUrl(d.url)}${d.maxH && d.maxH < s.P.h ? ` (${d.maxH}p)` : ""}`);
  p.stdin.on("error", () => {});
  p.on("error", () => {});
  let last = 0;
  p.stderr.setEncoding("utf8");
  p.stderr.on("data", chunk => {
    for (const line of chunk.split(/\r|\n/)) {
      if (!line.trim()) continue;
      const m = line.match(/time=\s*(-?[\d:.]+).*?bitrate=\s*([\d.]+|N\/A)/);
      if (m) { const t = Date.now(); if (!d.live && /^\d/.test(m[1])) { d.live = true; d.state = "live"; d.tries = 0; d.since = t; destMsg(s, d, {}); }
        if (t - last > 900) { last = t; destMsg(s, d, { time: m[1], kbps: parseFloat(m[2]) || 0 }); } continue; }
      if (/^\s*(frame=|size=)/.test(line)) continue;
      d.tail.push(line); if (d.tail.length > 20) d.tail.shift();
    }
  });
  p.on("close", code => {
    d.closed = true;
    if (d.stopping || s.ended) { d.state = "stopped"; destMsg(s, d, {}); log(`Stopped ${d.name || "destination"}`); return; }
    const why = d.tail.filter(l => /error|refused|failed|denied|invalid|unable|forbidden|timed out/i.test(l)).slice(-2).join(" · ") || `stopped (code ${code})`;
    // lost connection: try again by itself, waiting a little longer each time
    if (d.tries < 20) {
      d.tries++; d.state = "retrying"; const wait = Math.min(30, 3 * d.tries);
      destMsg(s, d, { message: `${why} — trying again in ${wait} s (attempt ${d.tries})` });
      log(`${d.name || "Destination"} failed: ${why}; retrying in ${wait} s`);
      d.retry = setTimeout(() => { if (!s.ended && s.dests.get(d.id) === d && !d.stopping) startDest(s, d); }, wait * 1000);
    } else { d.state = "error"; destMsg(s, d, { message: why }); }
  });
}
function stopDest(s, id, quiet) {
  const d = s && s.dests.get(id); if (!d) return;
  d.stopping = true; clearTimeout(d.retry);
  if (d.proc && !d.closed) { try { d.proc.stdin.end(); } catch {} setTimeout(() => { if (!d.closed) try { d.proc.kill("SIGKILL"); } catch {} }, 4000); }
  else if (!quiet) { d.state = "stopped"; destMsg(s, d, {}); }
}
function stopSession(s, kill) {
  if (!s || s.ended) return;
  s.stopping = true;
  for (const d of s.dests.values()) stopDest(s, d.id, true);
  try { s.ff.stdin.end(); } catch {}
  setTimeout(() => { if (!s.ended) try { s.ff.kill("SIGKILL"); } catch {} }, kill ? 1500 : 6000);
}

/* ---------------- phone remote ----------------
 * The main server only listens on this computer (127.0.0.1). When the operator turns on "Phone remote",
 * a second, separate server listens on the church Wi-Fi. It serves ONLY the remote page and a control
 * link that needs the pairing code; the app, the stream and everything else stay private to this computer.
 * Wrong codes are counted per phone and lock that phone out for a while. "New code" disconnects all phones. */
const REMOTE_FILE = path.join(DATA_DIR, "remote.json");
const CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newCode() { const b = crypto.randomBytes(8); let s = ""; for (let i = 0; i < 8; i++) s += CODE_ABC[b[i] % CODE_ABC.length]; return s.slice(0, 4) + "-" + s.slice(4); }
let remoteCode = null;
function loadCode() {
  if (remoteCode) return remoteCode;
  try { const j = JSON.parse(fs.readFileSync(REMOTE_FILE, "utf8")); if (/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(j.code)) remoteCode = j.code; } catch {}
  if (!remoteCode) saveCode(newCode());
  return remoteCode;
}
function saveCode(c) { remoteCode = c; try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(REMOTE_FILE, JSON.stringify({ code: c })); } catch {} }
const sameCode = (a, b) => { const x = Buffer.from(String(a || "").toUpperCase()), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function lanIps() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) {
    if (a.family !== "IPv4" && a.family !== 4) continue; if (a.internal || a.address.startsWith("169.254.")) continue;
    const priv = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
    out.push({ ip: a.address, name, priv });
  }
  return out.sort((a, b) => b.priv - a.priv).map(a => a.ip);
}
let hostWs = null, lan = null, lanPort = 0;
const remotes = new Set();
const fails = new Map();             // ip -> { n, until }
function remoteInfo(extra) {
  return { type: "remote-info", on: !!lan, port: lanPort, ips: lan ? lanIps() : [], code: loadCode(), count: remotes.size, ...extra };
}
function tellHost(o) { if (hostWs && !hostWs.closed) hostWs.json(o); }
const REMOTE_FILES = { "/": "remote.html", "/remote.html": "remote.html", "/remote.webmanifest": "remote.webmanifest",
  "/icon-192.png": "icon-192.png", "/icon-512.png": "icon-512.png", "/apple-touch-icon.png": "apple-touch-icon.png" };
function lanHandler(req, res) {
  const p = new URL(req.url, "http://x").pathname, f = REMOTE_FILES[p];
  if (!ACTIVATED) { res.writeHead(403, { "content-type": "text/plain; charset=utf-8" }); return res.end("TRMWO Service App isn't activated on this computer yet."); }
  if (!f) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found"); }
  fs.readFile(path.join(ROOT, f), (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
    res.end(data);
  });
}
function startLan(cb) {
  if (lan) return cb(null);
  loadCode();
  const srv = http.createServer(lanHandler);
  srv.on("upgrade", (req, socket) => {
    const u = new URL(req.url, "http://x"), ip = (socket.remoteAddress || "").replace(/^::ffff:/, "");
    if (u.pathname !== "/ctl") { socket.destroy(); return; }
    let f = fails.get(ip);
    if (f && f.until && f.until <= Date.now()) { fails.delete(ip); f = null; }   // lockout over: start counting again
    if (f && f.until > Date.now()) { acceptWs(req, socket, ws => { ws.json({ type: "denied", reason: "locked", wait: Math.ceil((f.until - Date.now()) / 1000) }); setTimeout(() => socket.end(), 300); }); return; }
    if (!sameCode(u.searchParams.get("key"), loadCode())) {
      // 8 wrong codes within 10 minutes lock that phone out for 5 minutes
      const now = Date.now(), rec = f && now - f.t < 600000 ? f : { n: 0, t: now, until: 0 };
      const n = ++rec.n; rec.t = now; if (n >= 8) rec.until = now + 300000; fails.set(ip, rec);
      log(`Phone remote: wrong code from ${ip} (${n})`);
      acceptWs(req, socket, ws => { ws.json({ type: "denied", reason: n >= 8 ? "locked" : "code", wait: n >= 8 ? 300 : 0 }); setTimeout(() => socket.end(), 300); });
      return;
    }
    fails.delete(ip);
    acceptWs(req, socket, ws => {
      const r = { ws, ip, id: crypto.randomBytes(4).toString("hex"), name: (u.searchParams.get("name") || "").slice(0, 40) };
      remotes.add(r);
      log(`Phone remote connected from ${ip}`);
      ws.json({ type: "hello", app: "TRMWO Service App", hostOnline: !!(hostWs && !hostWs.closed) });
      tellHost({ type: "remote-info", ...remoteInfo(), joined: r.name || ip });
      ws.onMessage = (data, isText) => {
        if (!isText) return;
        let msg; try { msg = JSON.parse(data.toString("utf8")); } catch { return; }
        if (msg.type === "cmd" && typeof msg.action === "string") {
          if (hostWs && !hostWs.closed) hostWs.json({ type: "cmd", action: msg.action.slice(0, 40), arg: msg.arg, from: r.id });
          else ws.json({ type: "nohost" });
        } else if (msg.type === "ping") ws.json({ type: "pong" });
      };
      ws.onClose = () => { remotes.delete(r); tellHost(remoteInfo()); };
    });
  });
  let port = 8091;
  const tryListen = () => {
    srv.once("error", e => { if (e.code === "EADDRINUSE" && port < 8099) { port++; tryListen(); } else { log("Phone remote couldn't start: " + e.message); cb(e); } });
    srv.listen(port, "0.0.0.0", () => { lan = srv; lanPort = port; log(`Phone remote on, port ${port}: ${lanIps().join(", ") || "no network found"}`); cb(null); });
  };
  tryListen();
}
function stopLan() {
  for (const r of remotes) { try { r.ws.json({ type: "bye", reason: "off" }); r.ws.s.end(); } catch {} }
  remotes.clear();
  if (lan) { try { lan.close(); } catch {} lan = null; lanPort = 0; log("Phone remote off"); }
}
function broadcast(text) { const buf = Buffer.from(text); for (const r of remotes) if (!r.ws.closed && r.ws.s.writableLength < 2e6) r.ws.send(buf, 0x1); }

// accept a WebSocket upgrade and hand back the connection
function acceptWs(req, socket, ready) {
  const key = req.headers["sec-websocket-key"];
  if (!key || (req.headers.upgrade || "").toLowerCase() !== "websocket") { socket.destroy(); return; }
  socket.setNoDelay(true);
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + wsAccept(key) + "\r\n\r\n");
  const ws = new WsConn(socket, (d, t) => ws.onMessage && ws.onMessage(d, t), () => ws.onClose && ws.onClose());
  ready(ws);
}
// Only the app itself may use the local control and stream links, not other websites open in the browser.
function trustedOrigin(req) {
  const o = req.headers.origin;
  if (!o || o === "null") return true;                       // the app opened from a file, or a local tool
  try { const u = new URL(o); return (u.hostname === "localhost" || u.hostname === "127.0.0.1") && String(u.port || 80) === String(PORT); } catch { return false; }
}

server.on("upgrade", (req, socket) => {
  if (!trustedOrigin(req)) { log("Refused a connection from " + req.headers.origin); socket.destroy(); return; }
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/ctl") {
    acceptWs(req, socket, ws => {
      if (hostWs && !hostWs.closed) { try { hostWs.json({ type: "replaced" }); hostWs.s.end(); } catch {} }
      hostWs = ws;
      ws.json(remoteInfo());
      for (const r of remotes) r.ws.json({ type: "hello", app: "TRMWO Service App", hostOnline: true });
      ws.onMessage = (data, isText) => {
        if (!isText) return;
        const text = data.toString("utf8");
        let msg; try { msg = JSON.parse(text); } catch { return; }
        if (msg.type === "state" || msg.type === "thumb" || msg.type === "note") broadcast(text);
        else if (msg.type === "remote") {
          if (msg.on) startLan(err => ws.json(remoteInfo(err ? { error: err.code === "EADDRINUSE" ? "The remote's network ports (8091–8099) are all in use." : err.message } : {})));
          else { stopLan(); ws.json(remoteInfo()); }
        } else if (msg.type === "newcode") {
          saveCode(newCode());
          for (const r of remotes) { try { r.ws.json({ type: "bye", reason: "code" }); r.ws.s.end(); } catch {} }
          remotes.clear(); log("Phone remote: new code, all phones disconnected");
          ws.json(remoteInfo());
        } else if (msg.type === "info") ws.json(remoteInfo());
      };
      ws.onClose = () => { if (hostWs === ws) { hostWs = null; for (const r of remotes) r.ws.json({ type: "hello", app: "TRMWO Service App", hostOnline: false }); } };
    });
    return;
  }
  const key = req.headers["sec-websocket-key"];
  if (!key || (req.headers.upgrade || "").toLowerCase() !== "websocket") { socket.destroy(); return; }
  socket.setNoDelay(true);
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + wsAccept(key) + "\r\n\r\n");
  let mine = null;
  const ws = new WsConn(socket, (data, isText) => {
    if (isText) {
      let msg; try { msg = JSON.parse(data.toString("utf8")); } catch { return; }
      if (msg.type === "hello") ws.json({ type: "hello", version: 1, busy: !!session });
      else if (msg.type === "start" && !ACTIVATED) ws.json({ type: "error", message: "This computer isn't approved yet. Open the app from its icon to activate it." });
      else if (msg.type === "start") { startSession(ws, msg).then(() => { mine = session && session.ws === ws ? session : null; }); }
      else if (msg.type === "stop") { stopSession(mine); }
      else if (msg.type === "dest" && mine && !mine.ended) { if (msg.action === "start") startDest(mine, msg); else if (msg.action === "stop") stopDest(mine, String(msg.id)); }
      return;
    }
    if (mine && !mine.ended) { const ok = mine.ff.stdin.write(data); if (!ok) ws.json({ type: "log", level: "warn", message: "The computer is falling behind. Lower the stream quality." }); }
  }, () => { if (mine) stopSession(mine, true); });
});

let logFile = null;
if (DESKTOP) {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); logFile = path.join(DATA_DIR, "helper.log");
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1e6) fs.renameSync(logFile, logFile + ".old"); } catch { logFile = null; }
}
function log(m) {
  const line = new Date().toLocaleString() + "  " + m;
  if (logFile) { try { fs.appendFileSync(logFile, line + os.EOL); } catch {} } else console.log(line);
}
process.on("uncaughtException", e => { log("Unexpected error: " + (e && e.stack || e)); if (DESKTOP) alertBox("Something went wrong in TRMWO Service App:\n" + (e && e.message || e)); });
/* ---------------- desktop window ---------------- */
let lastAlive = 0;
function alertBox(msg) {
  log("Message: " + msg.replace(/\n/g, " "));
  if (process.platform === "darwin") {
    const s = String(msg).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    try { spawn("/usr/bin/osascript", ["-e", `display dialog "${s}" buttons {"OK"} default button "OK" with title "TRMWO Service App" with icon note`], { stdio: "ignore", detached: true }).unref(); } catch {}
    return;
  }
  if (process.platform !== "win32") { console.error(msg); return; }
  const ps = "Add-Type -AssemblyName PresentationFramework;[System.Windows.MessageBox]::Show('" + String(msg).replace(/'/g, "''") + "','TRMWO Service App') | Out-Null";
  try { spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], { stdio: "ignore", ...NOWIN }); } catch {}
}
function findBrowser() {
  if (process.env.TRMWO_BROWSER) return process.env.TRMWO_BROWSER;
  const c = [];
  if (process.platform === "win32") {
    const pf = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
    for (const b of pf) c.push(path.join(b, "Microsoft", "Edge", "Application", "msedge.exe"));
    for (const b of pf) c.push(path.join(b, "Google", "Chrome", "Application", "chrome.exe"));
  } else if (process.platform === "darwin") {
    // Chrome first on a Mac (Edge and Brave also work); each may live in /Applications or ~/Applications
    const apps = [["Google Chrome", "Google Chrome"], ["Microsoft Edge", "Microsoft Edge"], ["Brave Browser", "Brave Browser"], ["Chromium", "Chromium"]];
    for (const base of ["/Applications", path.join(os.homedir(), "Applications")]) for (const [a, b] of apps) c.push(`${base}/${a}.app/Contents/MacOS/${b}`);
  } else {
    c.push("/usr/bin/microsoft-edge", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser");
  }
  return c.find(p => { try { return fs.existsSync(p); } catch { return false; } }) || null;
}
let browserGone = false, browserStarted = 0;
function openAppWindow(url) {
  const exe = findBrowser();
  browserStarted = Date.now();
  if (!exe) {
    log("Edge or Chrome not found; opening the default browser instead");
    alertBox(process.platform === "darwin"
      ? "Google Chrome was not found, so the app opens in Safari. In Safari, live listening for verses, choosing screens for outputs and some camera settings don't work well. Please install Google Chrome (google.com/chrome), then open TRMWO again."
      : "Microsoft Edge or Google Chrome was not found, so the app opens in your default browser. For cameras, screens and live listening, please install Edge or Chrome.");
    const cmd = process.platform === "win32" ? ["cmd.exe", ["/c", "start", "", url]] : process.platform === "darwin" ? ["/usr/bin/open", ["-a", "Safari", url]] : ["xdg-open", [url]];
    try { spawn(cmd[0], cmd[1], { stdio: "ignore", detached: true, ...NOWIN }).unref(); } catch {}
    browserGone = true; return;
  }
  const profile = path.join(DATA_DIR, "Browser");
  try { fs.mkdirSync(profile, { recursive: true }); } catch {}
  const args = [`--app=${url}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--start-maximized", "--autoplay-policy=no-user-gesture-required", "--hide-crash-restore-bubble", "--disable-translate", "--overscroll-history-navigation=0",
    "--disable-features=msEdgeSidebarV2,msUndersideButton,Translate,msEdgeTranslate,msShoppingExp,msEdgeShoppingUI,HardwareMediaKeyHandling"];
  if (process.env.TRMWO_BROWSER_ARGS) args.push(...process.env.TRMWO_BROWSER_ARGS.split(" ").filter(Boolean));
  log(`Opening the app window with ${exe}`);
  const b = appBrowser = spawn(exe, args, { stdio: "ignore" });
  b.on("error", e => { log("Couldn't open the app window: " + e.message); browserGone = true; });
  b.on("exit", () => { browserGone = true; log("App window closed"); });
}
// Quit when the app page has stopped checking in (its window was closed) and nothing is streaming.
// The page checks in every 5 s from a background worker, so a minimised window still counts as open.
// On a Mac the browser keeps running after its last window closes, so our private browser is closed too.
let appBrowser = null;
function watchForExit() {
  setInterval(() => {
    if (session) return;
    const t = Date.now();
    const neverOpened = !lastAlive && browserGone && t - browserStarted > 60000;
    const closed = lastAlive && t - lastAlive > 45000;
    if (neverOpened || closed) {
      log("Closing");
      if (appBrowser && !browserGone) { try { appBrowser.kill(); } catch {} }
      setTimeout(() => process.exit(0), 300);
    }
  }, 5000);
}
function getJson(url) {
  return new Promise(res => {
    const r = http.get(url, { timeout: 2500 }, rs => { let d = ""; rs.on("data", c => d += c); rs.on("end", () => { try { res(JSON.parse(d)); } catch { res(null); } }); });
    r.on("error", () => res(null)); r.on("timeout", () => { r.destroy(); res(null); });
  });
}

server.on("error", async e => {
  if (e.code === "EADDRINUSE") {
    if (DESKTOP) {
      const h = await getJson(`http://127.0.0.1:${PORT}/health`);
      if (h && h.ok && h.root && path.resolve(h.root) !== path.resolve(ROOT) && !h.live) {
        // an older copy (another install, or the browser version's helper) is running: ask it to close and take over
        const ok = await new Promise(r => { const q = http.request({ host: "127.0.0.1", port: PORT, path: "/quit", method: "POST", headers: { "x-trmwo": "quit", "x-trmwo-root": ROOT }, timeout: 3000 }, rs => { rs.resume(); r(rs.statusCode === 204); }); q.on("error", () => r(false)); q.end(); });
        if (ok) { log("Took over from the copy in " + h.root); setTimeout(() => server.listen(PORT, HOST), 1200); return; }
      }
      if (h && h.ok) {
        if (h.aliveAgo != null && h.aliveAgo < 12000) alertBox("TRMWO Service App is already open. Look for its window on the taskbar.");
        else openAppWindow(`http://localhost:${PORT}/`);
        setTimeout(() => process.exit(0), 1500); return;
      }
      alertBox(`Another program is using port ${PORT}, which TRMWO Service App needs. Close that program, or restart the computer, then try again.`);
      setTimeout(() => process.exit(1), 1500); return;
    }
    console.error(`Port ${PORT} is busy. The helper may already be running, or set another port: PORT=8091 node stream-helper.js`);
  }
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  if (DESKTOP) {
    log(`TRMWO Service App started (${process.platform}), serving ${ROOT} on http://localhost:${PORT}, ffmpeg: ${FFMPEG}`);
    openAppWindow(`http://localhost:${PORT}/`);
    watchForExit();
    detectHw().then(n => log(n ? `Video encoding: ${HW_NAMES[n]}` : "Video encoding: browser pass-through or processor (no graphics-card encoder found)"));
    return;
  }
  console.log("");
  console.log("  TRMWO Service App – stream helper is running");
  console.log(`  Open the app here:  http://localhost:${PORT}`);
  console.log("  Keep this window open while you stream. Press Ctrl+C to stop.");
  console.log("");
  const chk = spawn(FFMPEG, ["-hide_banner", "-version"], { stdio: "ignore", ...NOWIN });
  chk.on("error", () => console.log("  WARNING: ffmpeg was not found. Streaming will not work until ffmpeg is installed.\n"));
  chk.on("close", c => { if (c === 0) detectHw().then(n => console.log(n ? `  Video encoding: ${HW_NAMES[n]} (light on the processor)\n` : "  Video encoding: processor (no graphics-card encoder found)\n")); });
});
module.exports = { buildArgs, senderArgs, streamPlan, teeEscape };
