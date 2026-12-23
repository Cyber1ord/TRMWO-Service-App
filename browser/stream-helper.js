#!/usr/bin/env node
/*
 * Revival Studio – stream helper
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
const fs = require("fs"), net = require("net");
const path = require("path");
const crypto = require("crypto");

/* ---------- PTZ cameras: turn a motorised camera (ONVIF or VISCA over IP) for the "follow a person" button ----------
 * The app sends a speed for each of pan, tilt and zoom (-1 to 1; all zero means stop). Only cameras on the local network are reachable. */
const PTZ = { onvif: {}, udpSeq: 1 };
const ptzHostOk = h => /^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|127\.\d+\.\d+\.\d+|[a-z0-9-]+\.local|localhost)$/i.test(String(h || ""));
function ptzPost(host, port, path, xml, user, pass) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host, port, path, method: "POST", timeout: 4000, headers: { "content-type": 'application/soap+xml; charset=utf-8' } }, r => { let d = ""; r.on("data", c => { d += c; if (d.length > 2e5) r.destroy(); }); r.on("end", () => resolve({ status: r.statusCode, body: d })); });
    req.on("timeout", () => req.destroy(new Error("no answer"))); req.on("error", reject);
    const sec = (() => { if (!user) return ""; const nonce = crypto.randomBytes(16), created = new Date().toISOString().replace(/\.\d+Z$/, "Z"), dig = crypto.createHash("sha1").update(Buffer.concat([nonce, Buffer.from(created), Buffer.from(String(pass || ""))])).digest("base64");
      return `<s:Header><Security xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd"><UsernameToken><Username>${String(user).replace(/[<>&]/g, "")}</Username><Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">${dig}</Password><Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonce.toString("base64")}</Nonce><Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">${created}</Created></UsernameToken></Security></s:Header>`; })();
    req.end(`<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope">${sec}<s:Body>${xml}</s:Body></s:Envelope>`);
  });
}
async function ptzOnvif(c, pan, tilt, zoom) {
  const port = +c.port || 80, key = c.host + ":" + port; let I = PTZ.onvif[key];
  if (!I) {   // find the camera's media and PTZ addresses and its first profile, once
    let media = "/onvif/media_service", ptz = "/onvif/ptz_service";
    try { const r = await ptzPost(c.host, port, "/onvif/device_service", '<GetCapabilities xmlns="http://www.onvif.org/ver10/device/wsdl"><Category>All</Category></GetCapabilities>', c.user, c.pass);
      const pick = n => { const m = new RegExp("<[^>]*" + n + "[^>]*>\\s*<[^>]*XAddr[^>]*>([^<]+)<", "i").exec(r.body); if (!m) return null; try { return new URL(m[1].replace(/&amp;/g, "&")).pathname; } catch { return null; } };
      media = pick("Media") || media; ptz = pick("PTZ") || ptz; } catch {}
    const r = await ptzPost(c.host, port, media, '<GetProfiles xmlns="http://www.onvif.org/ver10/media/wsdl"/>', c.user, c.pass);
    if (r.status === 401 || /NotAuthorized|Sender not Authorized/i.test(r.body)) throw new Error("wrong user name or password");
    const m = /<[^>]*Profiles[^>]*token="([^"]+)"/i.exec(r.body); if (!m) throw new Error("the camera gave no profile (is ONVIF switched on in the camera?)");
    I = PTZ.onvif[key] = { ptz, token: m[1] };
  }
  const T = `<ProfileToken>${I.token}</ProfileToken>`, ns = 'xmlns="http://www.onvif.org/ver20/ptz/wsdl"', ns2 = 'xmlns="http://www.onvif.org/ver10/schema"';
  const xml = (pan || tilt || zoom)
    ? `<ContinuousMove ${ns}>${T}<Velocity><PanTilt x="${pan.toFixed(2)}" y="${tilt.toFixed(2)}" ${ns2}/><Zoom x="${zoom.toFixed(2)}" ${ns2}/></Velocity></ContinuousMove>`
    : `<Stop ${ns}>${T}<PanTilt>true</PanTilt><Zoom>true</Zoom></Stop>`;
  const r = await ptzPost(c.host, port, I.ptz, xml, c.user, c.pass);
  if (r.status >= 400) { delete PTZ.onvif[key]; throw new Error("the camera refused (" + r.status + ")"); }
}
function viscaPT(pan, tilt) {   // pan right and tilt up are positive
  const sp = (v, max) => Math.max(1, Math.min(max, Math.round(Math.abs(v) * max)));
  const p = pan > 0 ? 2 : pan < 0 ? 1 : 3, t = tilt > 0 ? 1 : tilt < 0 ? 2 : 3;
  return [0x81, 0x01, 0x06, 0x01, pan ? sp(pan, 0x18) : 1, tilt ? sp(tilt, 0x14) : 1, p, t, 0xff];
}
function viscaZ(zoom) { return [0x81, 0x01, 0x04, 0x07, zoom > 0 ? 0x20 + Math.max(0, Math.min(7, Math.round(Math.abs(zoom) * 7))) : zoom < 0 ? 0x30 + Math.max(0, Math.min(7, Math.round(Math.abs(zoom) * 7))) : 0x00, 0xff]; }
function ptzVisca(c, pan, tilt, zoom) {
  const msgs = [viscaPT(pan, tilt), viscaZ(zoom)];
  if (c.proto === "visca-tcp") return new Promise((res, rej) => { const s = net.connect({ host: c.host, port: +c.port || 5678, timeout: 3000 }); s.on("error", rej); s.on("timeout", () => s.destroy(new Error("no answer")));
    s.on("connect", () => { for (const m of msgs) s.write(Buffer.from(m)); setTimeout(() => { s.destroy(); res(); }, 80); }); });
  return new Promise((res, rej) => { const d = require("dgram").createSocket("udp4"); let n = 0;
    for (const m of msgs) { const h = Buffer.alloc(8); h[0] = 0x01; h[1] = 0x00; h.writeUInt16BE(m.length, 2); h.writeUInt32BE(PTZ.udpSeq++ >>> 0, 4);
      d.send(Buffer.concat([h, Buffer.from(m)]), +c.port || 52381, c.host, e => { if (e) { d.close(); return rej(e); } if (++n === msgs.length) setTimeout(() => { d.close(); res(); }, 60); }); } });
}
const _cp = require("child_process");
/* The newer ffmpeg (8.x) treats -thread_queue_size as a muxer option: on an INPUT it stops with "Option thread_queue_size ... cannot be applied to
 * input url pipe:0", so no stream, recording or mixer sound could start. The option is only used when this ffmpeg takes it on an input
 * (checked once per program with a tiny test run), so older and newer ffmpeg both work. */
const TQ = new Map();   // ffmpeg program -> true / false once checked
function probeQueue(bin) {   // asynchronous, so the app never waits for it (the first Go live may come before the answer: the option is then simply left out)
  if (!bin || TQ.has(bin)) return;
  TQ.set(bin, false);
  try { _cp.execFile(bin, ["-hide_banner", "-loglevel", "error", "-thread_queue_size", "8", "-f", "lavfi", "-i", "anullsrc=d=0.05", "-t", "0.05", "-f", "null", "-"], { timeout: 8000, windowsHide: true }, e => { TQ.set(bin, !e); }); } catch {}
}
function inQueue(bin, n) { probeQueue(bin); return TQ.get(bin) ? ["-thread_queue_size", String(n)] : []; }
const KIDS = new Set();   // every program the helper starts (ffmpeg, whisper, the speech window...) so none is left behind
const spawn = (...a) => { const c = _cp.spawn(...a); KIDS.add(c); c.once("exit", () => KIDS.delete(c)); return c; };
const execFile = _cp.execFile;
function killKids() { for (const c of KIDS) { try { c.kill("SIGKILL"); } catch {} } KIDS.clear(); }
process.on("exit", killKids);
global.TRMWO_KILL = killKids;
// When the helper is asked to close while something is being recorded, the recorder gets up to three seconds to finish its file properly first.
function finishRecordings() {
  return new Promise(done => {
    let recs = []; try { recs = [...activeRecs]; } catch {}
    if (!recs.length) return done();
    for (const r of recs) { r.stopping = true; try { r.ff.stdin.end(); } catch {} }
    let n = 0; const t = setInterval(() => { let left = 0; try { left = activeRecs.size; } catch {} if (!left || ++n > 30) { clearInterval(t); done(); } }, 100);
  });
}
global.TRMWO_FINISH = finishRecordings;
for (const sg of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sg, () => { finishRecordings().then(() => { killKids(); process.exit(0); }); });

const PORT = +(process.env.PORT || 8090);
const HOST = process.env.HOST || "127.0.0.1";   // only this computer can connect
// Who may talk to this helper. The Host name must be this computer's own name: a web page can't point its own name at this
// helper (DNS rebinding) and get through. Writes from another website are refused; answers name only the app's own origin.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
const hostOk = req => LOCAL_HOST.test(String(req.headers.host || ""));
const acao = req => { const o = req.headers.origin || ""; if (o === "null") return "null"; return LOCAL_ORIGIN.test(o) ? o : "http://localhost:" + PORT; };
const ROOT = __dirname;
// --background: started with the computer (or by a trmwo:// link): the helper runs without opening a window and stays running
const BACKGROUND = process.argv.includes("--background");
// inside the Electron desktop app, the window, screens and permissions belong to Electron (see electron/main.js)
const ELECTRON = !!process.versions.electron && global.TRMWO_ELECTRON ? global.TRMWO_ELECTRON : null;
const DESKTOP = process.argv.includes("--desktop") || BACKGROUND;
const URL_ARG = (() => { const i = process.argv.indexOf("--url"); return i > 0 ? String(process.argv[i + 1] || "") : ""; })();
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
/* Two kinds of code: version 1 never ends; version 2 carries an end date (days after 2024-01-01), signed with it.
   A computer whose code has ended goes back to the activation screen until it gets a new code. */
const LIC_BASE = Date.UTC(2024, 0, 1), DAY = 86400000;
let LIC_INFO = { expires: null, expired: false };
function codeInfo(code) {
  try { const raw = b32dec(String(code || "")), key = crypto.createPublicKey({ key: Buffer.from(LICENSE_PUBLIC_KEY, "base64"), format: "der", type: "spki" });
    if (raw.length === 64) return crypto.verify(null, Buffer.from("TRMWO1:" + MACHINE_ID), key, raw) ? { ok: true, expires: null } : { ok: false };
    if (raw.length === 67 && raw[0] === 2) { const days = raw.readUInt16BE(1), sig = raw.subarray(3);
      if (!crypto.verify(null, Buffer.from("TRMWO2:" + MACHINE_ID + ":" + days), key, sig)) return { ok: false };
      const end = LIC_BASE + (days + 1) * DAY;                     // valid to the end of that day
      const seen = Math.max(Date.now(), licSeen());                 // a clock turned back doesn't bring it back
      return { ok: seen < end, expires: new Date(end - 1).toISOString(), expired: seen >= end }; }
    return { ok: false };
  } catch { return { ok: false }; }
}
function licSeen() { try { return +JSON.parse(fs.readFileSync(LICENSE_FILE, "utf8")).seen || 0; } catch { return 0; } }
function checkCode(code) { if (isRevoked(code)) return false; const i = codeInfo(code); if (i.ok || i.expired) LIC_INFO = { expires: i.expires || null, expired: !!i.expired }; return !!i.ok; }
/* Switching a computer off from a distance. The ministry keeps a small public list (revoked.json in the repository) holding
 * a one-way fingerprint (SHA-256) of every computer ID or activation code that is withdrawn. Whenever this computer is online
 * it reads the list; if its own ID or code is on it, the activation is removed and the activation page comes back. The last
 * list is kept on the computer, so a withdrawn code can't be typed in again, even offline. Nothing about the computer is sent. */
const REVOKE_URL = "https://raw.githubusercontent.com/abhamedzone-dot/Service-App/main/revoked.json";
const REVOKE_FILES = [path.join(DATA_DIR, "revoked-cache.json"), path.join(os.homedir(), process.platform === "win32" ? "AppData/Local/.trmwo-rv" : ".trmwo-rv")];
const revNorm = x => String(x || "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");
const revHash = x => crypto.createHash("sha256").update("trmwo-revoke:" + revNorm(x)).digest("hex");
let REV = null;   // Set of fingerprints, loaded from the saved copy
function revLoad() {
  if (REV) return REV; REV = new Set();
  for (const f of REVOKE_FILES) { try { const j = JSON.parse(fs.readFileSync(f, "utf8")); if (Array.isArray(j.list)) for (const h of j.list) REV.add(String(h)); } catch {} }
  return REV;
}
function isRevoked(code) { const r = revLoad(); if (!r.size) return false; return r.has(revHash(MACHINE_ID)) || (!!code && r.has(revHash(code))); }
function revSave(list) { REV = new Set(list); for (const f of REVOKE_FILES) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ at: new Date().toISOString(), list })); } catch {} } }
function revParse(txt) {
  let j; try { j = JSON.parse(txt); } catch { return null; }
  const arr = Array.isArray(j) ? j : j && Array.isArray(j.revoked) ? j.revoked : null; if (!arr) return null;
  const out = []; for (const e of arr) { const v = typeof e === "string" ? e : e && typeof e.id === "string" ? e.id : ""; if (!v) continue; out.push(/^[0-9a-f]{64}$/i.test(v.trim()) ? v.trim().toLowerCase() : revHash(v)); }
  return out;
}
let revLast = { ok: false, at: 0 };
function revCheck() {
  const url = process.env.TRMWO_REVOKE_URL && !SEAL ? process.env.TRMWO_REVOKE_URL : REVOKE_URL;
  if (!url) return;
  const get = (u, hops) => {
    let g; try { g = (!SEAL && /^http:/.test(u) ? require("http") : https).get(u, { headers: { "user-agent": "TRMWO Service App", "cache-control": "no-cache" }, timeout: 8000 }, rs => {
      if (rs.statusCode >= 300 && rs.statusCode < 400 && rs.headers.location && hops < 4) { rs.resume(); return get(new URL(rs.headers.location, u).href, hops + 1); }
      if (rs.statusCode !== 200) { rs.resume(); return; }
      let d = ""; rs.setEncoding("utf8"); rs.on("data", c => { d += c; if (d.length > 2e6) rs.destroy(); });
      rs.on("end", () => { const list = revParse(d); if (!list) return; revLast = { ok: true, at: Date.now() }; revSave(list);
        if (ACTIVATED && isRevoked(readCode())) { ACTIVATED = false; ACT_BY = ""; try { fs.unlinkSync(LICENSE_FILE); } catch {} log("This computer's activation was withdrawn by the ministry (" + MACHINE_ID + ")"); }
        try { apApply(); } catch {} });
    }); } catch { return; }
    g.on("timeout", () => g.destroy()); g.on("error", () => {});
  };
  get(url, 0);
}
function readCode() { try { return JSON.parse(fs.readFileSync(LICENSE_FILE, "utf8")).code; } catch { return ""; } }
/* Approved devices. The ministry keeps a public list (approved.json in the repository) of computer IDs allowed to run the app.
 * A computer whose ID is on the list is activated by itself the next time it is online (no code needed); one that is taken off the list
 * (and put on revoked.json) is switched off. The last list is kept on the computer, so an approved computer keeps working offline. */
const APPROVED_URL = "https://raw.githubusercontent.com/abhamedzone-dot/Service-App/main/approved.json";
const APPROVED_FILES = [path.join(DATA_DIR, "approved-cache.json"), path.join(os.homedir(), process.platform === "win32" ? "AppData/Local/.trmwo-ap" : ".trmwo-ap")];
let APPR = null;
function apLoad() {
  if (APPR) return APPR; APPR = new Set();
  for (const f of APPROVED_FILES) { try { const j = JSON.parse(fs.readFileSync(f, "utf8")); if (Array.isArray(j.list)) for (const h of j.list) APPR.add(String(h)); } catch {} }
  return APPR;
}
let APPR_EXP = {};   // approved computer -> last day it may run (ms), when the administrator set one
function apExpLoad() { for (const f of APPROVED_FILES) { try { const j = JSON.parse(fs.readFileSync(f, "utf8")); if (j && j.exp && typeof j.exp === "object") { APPR_EXP = j.exp; return; } } catch {} } }
apExpLoad();
let apSeen = 0;   // latest time this computer has seen, so winding the clock back doesn't extend the access
function apNow() { if (!apSeen) for (const f of APPROVED_FILES) { try { apSeen = Math.max(apSeen, +JSON.parse(fs.readFileSync(f, "utf8")).seen || 0); } catch {} } return Math.max(Date.now(), apSeen); }
const apExpired = () => { const e = APPR_EXP[revNorm(MACHINE_ID)]; return !!e && apNow() > e; };
const OFFLINE_DAYS = 7;   // an approved computer must reach the approved list at least this often
let apOk = 0;             // last time the approved list was read successfully
function apOkLoad() { if (apOk) return apOk; for (const f of APPROVED_FILES) { try { const j = JSON.parse(fs.readFileSync(f, "utf8")); apOk = Math.max(apOk, +j.ok || Date.parse(j.at) || 0); } catch {} } return apOk; }
const apFresh = () => apNow() - apOkLoad() <= OFFLINE_DAYS * 864e5;
const apDaysLeft = () => Math.max(0, Math.ceil((apOkLoad() + OFFLINE_DAYS * 864e5 - apNow()) / 864e5));
const apHas = () => apLoad().has(revNorm(MACHINE_ID)) && !apExpired() && apFresh();
function apSave(list, exp) { APPR = new Set(list); apOk = Date.now(); if (exp) APPR_EXP = exp; apSeen = apNow(); for (const f of APPROVED_FILES) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ at: new Date().toISOString(), ok: apOk, seen: apSeen, list, exp: APPR_EXP })); } catch {} } }
function apParse(txt) {
  let j; try { j = JSON.parse(txt); } catch { return null; }
  const arr = Array.isArray(j) ? j : j && Array.isArray(j.devices) ? j.devices : null; if (!arr) return null;
  const out = [], exp = {}; for (const e of arr) { const v = typeof e === "string" ? e : e && typeof e.id === "string" ? e.id : ""; if (!v) continue; out.push(revNorm(v));
    const d = e && typeof e === "object" && /^\d{4}-\d{2}-\d{2}$/.test(String(e.expires || "")) ? Date.parse(e.expires + "T23:59:59") : 0; if (d) exp[revNorm(v)] = d; }
  out.exp = exp; return out;
}
let ACT_BY = "";   // how this computer was activated: "code", "approved" or "dev"
function apApply() {
  if (TAMPERED) return;
  const ok = apHas() && !isRevoked("");
  if (ok && !ACTIVATED) { ACTIVATED = true; ACT_BY = "approved"; log("This computer is on the approved list (" + MACHINE_ID + "); the app is active"); }
  else if (!ok && ACTIVATED && ACT_BY === "approved") { ACTIVATED = false; ACT_BY = ""; log(apFresh() ? "This computer is no longer on the approved list (" + MACHINE_ID + ")" : "This computer has not reached the approved list for " + OFFLINE_DAYS + " days; connect to the internet to keep using the app"); }
}
function apCheck() {
  const url = process.env.TRMWO_APPROVED_URL && !SEAL ? process.env.TRMWO_APPROVED_URL : APPROVED_URL;
  if (!url) return;
  const get = (u, hops) => {
    let g; try { g = (!SEAL && /^http:/.test(u) ? require("http") : https).get(u, { headers: { "user-agent": "TRMWO Service App", "cache-control": "no-cache" }, timeout: 8000 }, rs => {
      if (rs.statusCode >= 300 && rs.statusCode < 400 && rs.headers.location && hops < 4) { rs.resume(); return get(new URL(rs.headers.location, u).href, hops + 1); }
      if (rs.statusCode !== 200) { rs.resume(); return; }
      let d = ""; rs.setEncoding("utf8"); rs.on("data", c => { d += c; if (d.length > 2e6) rs.destroy(); });
      rs.on("end", () => { const list = apParse(d); if (!list) return; apSave(list, list.exp); apApply(); });
    }); } catch { return; }
    g.on("timeout", () => g.destroy()); g.on("error", () => {});
  };
  get(url, 0);
}
/* Tamper protection: release builds carry the fingerprints of the app's own files (filled in by scripts/seal.js).
   A changed file means the copy was altered, and the app refuses to run. Test switches are ignored in sealed builds. */
const SEAL = null; /*SEAL*/
const sealHash = buf => crypto.createHash("sha256").update(buf).digest("hex");
function sealOk(rel, buf) { if (!SEAL || !(rel in SEAL)) return true; try { return sealHash(buf || fs.readFileSync(path.join(ROOT, rel))) === SEAL[rel]; } catch { return false; } }
const TAMPERED = !!SEAL && Object.keys(SEAL).some(rel => !sealOk(rel));
const TAMPER_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Revival Studio</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a1428;color:#e7ebf1;font:17px/1.5 system-ui,sans-serif;text-align:center}div{max-width:560px;padding:30px}h1{color:#ff6b70;font-size:24px}</style></head><body><div><h1>This copy of Revival Studio has been changed</h1><p>Some of the app's files are not the ones that were installed, so it will not run. Install it again from the official installer you were given.</p></div></body></html>`;
let ACTIVATED = !TAMPERED && ((!SEAL && !!process.env.TRMWO_NO_LICENSE) || (() => { try { return checkCode(JSON.parse(fs.readFileSync(LICENSE_FILE, "utf8")).code); } catch { return false; } })());
if (ACTIVATED) ACT_BY = SEAL || !process.env.TRMWO_NO_LICENSE ? "code" : "dev";
if (!ACTIVATED && !TAMPERED && apHas() && !isRevoked("")) { ACTIVATED = true; ACT_BY = "approved"; }
if (ACTIVATED && LIC_INFO.expires) {
  const touch = () => { try { const j = JSON.parse(fs.readFileSync(LICENSE_FILE, "utf8")); if (Date.now() > (j.seen || 0)) { j.seen = Date.now(); fs.writeFileSync(LICENSE_FILE, JSON.stringify(j)); } } catch {} };
  touch();
  setInterval(() => { touch(); try { if (!checkCode(JSON.parse(fs.readFileSync(LICENSE_FILE, "utf8")).code)) { ACTIVATED = false; log("This computer's activation code has ended (" + LIC_INFO.expires + ")"); } } catch {} }, 3600000);
}
setInterval(() => { try { apSave([...apLoad()]); apApply(); } catch {} }, 10 * 60000);   // an end date is noticed while the app stays open
const listsCheck = () => { revCheck(); apCheck(); try { apApply(); } catch {} }; setTimeout(listsCheck, 15000); setInterval(listsCheck, 5 * 60000);   // both lists, every 5 minutes while online   // every 5 minutes while the computer is online
/* Free trial. A computer that is not approved can try Revival Studio once: TRIAL_HOURS from the moment the trial is started, and the
 * automatic Bible (listening and verse detection) for TRIAL_LISTEN_MIN minutes in total. The record is kept in two places on the computer
 * (the app's data folder and a hidden file in the user's home folder, which an uninstall leaves alone), signed so casual edits are noticed:
 * a record that has been changed counts as a trial that is used up. Deleting both files starts it again; a server would be needed to
 * prevent that. Approved, licensed and blocked computers never use the trial. */
const TRIAL_HOURS = (!SEAL && +process.env.TRMWO_TRIAL_MS ? +process.env.TRMWO_TRIAL_MS / 36e5 : 24);
const TRIAL_LISTEN_MS = (!SEAL && +process.env.TRMWO_TRIAL_LISTEN_MS ? +process.env.TRMWO_TRIAL_LISTEN_MS : 30 * 60e3);
const TRIAL_FILES = [path.join(DATA_DIR, "trial.json"), path.join(os.homedir(), process.platform === "win32" ? "AppData/Local/.trmwo-tr" : ".trmwo-tr")];
const trSig = o => crypto.createHmac("sha256", "trmwo-trial-v1:" + MACHINE_ID).update([o.start, o.seen, o.listen].join("|")).digest("hex").slice(0, 32);
let TR = null;   // { start, seen, listen } once a trial exists
function trLoad() {
  if (TR) return TR; let best = null, bad = false;
  for (const f of TRIAL_FILES) {
    let txt; try { txt = fs.readFileSync(f, "utf8"); } catch { continue; }
    try { const j = JSON.parse(txt); if (j && j.id === MACHINE_ID && j.sig === trSig(j) && j.start > 0) { if (!best) best = { start: +j.start, seen: +j.seen || 0, listen: +j.listen || 0 }; else { best.start = Math.min(best.start, +j.start); best.seen = Math.max(best.seen, +j.seen || 0); best.listen = Math.max(best.listen, +j.listen || 0); } } else bad = true; } catch { bad = true; }
  }
  if (!best && bad) best = { start: 1, seen: Date.now(), listen: TRIAL_LISTEN_MS };   // a record that was changed: the trial is used up
  TR = best; return TR;
}
function trSave() { if (!TR) return; const o = { id: MACHINE_ID, start: TR.start, seen: TR.seen, listen: TR.listen }; o.sig = trSig(o); for (const f of TRIAL_FILES) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o)); } catch {} } }
const trNow = () => Math.max(Date.now(), (TR && TR.seen) || 0);   // a clock turned back doesn't give the time back
function trState() {
  const t = trLoad(); if (!t) return { state: "none", hours: TRIAL_HOURS, listenMin: Math.round(TRIAL_LISTEN_MS / 6e4) };
  const end = t.start + TRIAL_HOURS * 36e5, n = trNow();
  if (n >= end) return { state: "ended", hours: TRIAL_HOURS, listenMin: Math.round(TRIAL_LISTEN_MS / 6e4), listenLeftMs: 0 };
  return { state: "running", endsAt: end, leftMs: end - n, hours: TRIAL_HOURS, listenMin: Math.round(TRIAL_LISTEN_MS / 6e4), listenLeftMs: Math.max(0, TRIAL_LISTEN_MS - t.listen) };
}
const trialLive = () => !ACTIVATED && !TAMPERED && trState().state === "running" && !isRevoked("");
const ACTIVE = () => ACTIVATED || trialLive();   // the app works: approved, licensed, or inside the free trial
function trStart() { if (ACTIVATED || TAMPERED || isRevoked("") || trLoad()) return false; TR = { start: Date.now(), seen: Date.now(), listen: 0 }; trSave(); log("Free trial started on this computer (" + MACHINE_ID + ")"); return true; }
let trLast = 0;
function trTick() {   // called by the app every few seconds while it is listening
  if (!trialLive()) return trState(); const n = Date.now(), add = trLast && n - trLast < 30000 ? Math.min(n - trLast, 12000) : 10000; trLast = n;
  TR.listen += add; TR.seen = Math.max(TR.seen, n); trSave(); return trState();
}
setInterval(() => { try { if (TR && trState().state === "running") { TR.seen = Math.max(TR.seen, Date.now()); trSave(); } } catch {} }, 60000);   // keeps the latest time seen, so winding the clock back doesn't help
/* wrong activation codes: after 3, the page locks for 10 minutes, then 30 minutes, 3 hours, then a day; every try is logged */
const LOCKS = [10 * 60e3, 30 * 60e3, 3 * 3600e3, 24 * 3600e3];
const ATTEMPT_FILES = [path.join(DATA_DIR, "activation-attempts.json"), path.join(os.homedir(), process.platform === "win32" ? "AppData/Local/.trmwo-ac" : ".trmwo-ac")];
function loadAttempts() {
  let a = { fails: 0, round: 0, lockUntil: 0, log: [] };
  for (const f of ATTEMPT_FILES) { try { const j = JSON.parse(fs.readFileSync(f, "utf8")); if ((j.round || 0) * 3 + (j.fails || 0) > a.round * 3 + a.fails) a = { ...a, fails: j.fails || 0, round: j.round || 0, log: Array.isArray(j.log) ? j.log : a.log }; a.lockUntil = Math.max(a.lockUntil, +j.lockUntil || 0); if (Array.isArray(j.log) && j.log.length > a.log.length) a.log = j.log; } catch {} }
  return a;
}
function saveAttempts(a) { a.log = a.log.slice(-50); for (const f of ATTEMPT_FILES) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(a)); } catch {} } }
function attemptState(a) { const now = Date.now(), wrong = a.log.filter(x => !x.ok).length; return { locked: a.lockUntil > now ? Math.ceil((a.lockUntil - now) / 1000) : 0, left: 3 - a.fails, wrong, last: (a.log.filter(x => !x.ok).slice(-1)[0] || {}).at || null, next: LOCKS[Math.min(a.round, LOCKS.length - 1)] / 60e3 }; }
const ACTIVATE_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Activate Revival Studio</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 30%,#16305e,#0a1428 60%,#05080f);color:#e7ebf1;font:16px/1.5 system-ui,sans-serif}
.c{max-width:600px;padding:32px;text-align:center}img{width:110px;height:110px;border-radius:50%}h1{font-size:24px;margin:14px 0 4px}p{color:#b9c2cf}
.id{font:600 26px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.06em;background:#06080b;border:1px solid #2b3644;border-radius:10px;padding:14px;margin:14px 0;user-select:all;color:#f2c45a}
textarea{width:100%;box-sizing:border-box;min-height:96px;background:#06080b;color:#e7ebf1;border:1px solid #2b3644;border-radius:10px;padding:10px;font:14px ui-monospace,Menlo,Consolas,monospace}
button{font:600 15px system-ui;border-radius:8px;border:1px solid #3a4554;background:#1a212b;color:#e7ebf1;padding:9px 16px;cursor:pointer;margin:6px}button.p{background:#f2b134;border-color:#f2b134;color:#1a1200}
.m{min-height:1.4em;margin-top:8px}.ok{color:#2fbf71}.bad{color:#ff6b70}
.tr{background:#0d1a30;border:1px solid #2b4a7a;border-radius:12px;padding:14px 16px;margin:16px 0 4px}.tr b{color:#f2c45a}.tr p{margin:6px 0}</style></head><body><div class="c">
<img src="icon-512.png" alt=""><h1>This computer isn't approved yet</h1>
<p>Revival Studio runs only on computers approved by the ministry. Send this computer's ID to your administrator. They either add it to the approved list (this page then opens the app by itself within a few minutes) or send back an activation code.</p>
<div id="tr" class="tr" hidden></div>
<div class="id" id="id">__ID__</div><button id="cp">Copy the ID</button> <button id="ck">Check if it is approved now</button>
<p style="margin-top:22px">Paste the activation code here:</p><textarea id="code" placeholder="XXXXX-XXXXX-…" spellcheck="false"></textarea>
<div><button class="p" id="go">Activate</button></div><div class="m" id="m"></div><p class="m" id="log" style="font-size:13px;color:#8b97a8"></p></div>
<script>const fmt=s=>s>=3600?Math.ceil(s/3600)+" hour"+(s>=7200?"s":""):s>=60?Math.ceil(s/60)+" minute"+(s>=120?"s":""):s+" seconds";let lockT=0;
function showTrial(st){const t=document.getElementById("tr"),r=st.trial;if(!r||st.blocked){t.hidden=true;return;}t.hidden=false;
  if(r.state==="none")t.innerHTML='<p><b>Try it free for '+r.hours+' hours.</b></p><p style="font-size:14px">The whole app works. The automatic Bible (listening and finding verses) works for '+r.listenMin+' minutes in total during the trial. The trial starts when you press the button and cannot be paused.</p><button class="p" id="tb">Start my free trial</button>';
  else if(r.state==="ended")t.innerHTML='<p><b>Your free trial on this computer has ended.</b></p><p style="font-size:14px">To keep using Revival Studio, send the computer ID below to the Revival Studio administrator to get a licence. Licences are monthly, per church, for two computers.</p>';
  else t.hidden=true;
  const b=document.getElementById("tb");if(b)b.onclick=async()=>{b.disabled=true;try{const x=await fetch("/trial/start",{method:"POST",headers:{"x-trmwo":"activate"}});if(x.ok){location.replace("/");return;}}catch{}b.disabled=false;document.getElementById("m").className="m bad";document.getElementById("m").textContent="The trial could not be started on this computer.";};}
function showState(st){const m=document.getElementById("m"),g=document.getElementById("go");clearInterval(lockT);showTrial(st);
  if(st.expired){m.className="m bad";m.textContent="This computer's access ended on "+new Date(st.expired).toLocaleDateString()+". Send the ID above to the administrator for a new code.";}
  if(st.wrong)document.getElementById("log").textContent=st.wrong+" wrong code"+(st.wrong>1?"s have":" has")+" been tried on this computer"+(st.last?" (last: "+new Date(st.last).toLocaleString()+")":"")+".";
  if(st.locked>0){let s=st.locked;g.disabled=true;const tick=()=>{m.className="m bad";m.textContent="Too many wrong codes. Activation is locked for "+fmt(s)+".";if(--s<=0){clearInterval(lockT);g.disabled=false;m.textContent="";}};tick();lockT=setInterval(tick,1000);}
  else g.disabled=false;}
fetch("/activate-state",{headers:{"x-trmwo":"activate"}}).then(r=>r.json()).then(showState).catch(()=>{});
const chk=async(manual)=>{try{if(manual){document.getElementById("m").className="m";document.getElementById("m").textContent="Checking the approved list…";await fetch("/approval/check",{method:"POST",headers:{"x-trmwo":"activate"}});await new Promise(r=>setTimeout(r,3500));}
  const j=await (await fetch("/health",{cache:"no-store"})).json();if(j.activated){document.getElementById("m").className="m ok";document.getElementById("m").textContent="Approved. Starting the app…";setTimeout(()=>location.replace("/"),700);}else if(manual){document.getElementById("m").textContent="Not on the approved list yet. Ask the administrator, then try again.";}}catch{}};
document.getElementById("ck").onclick=()=>chk(true);setInterval(()=>chk(false),20000);
document.getElementById("cp").onclick=async()=>{try{await navigator.clipboard.writeText("__ID__");document.getElementById("m").textContent="ID copied.";}catch{document.getElementById("m").textContent="Select the ID above and copy it.";}};
document.getElementById("go").onclick=async()=>{const m=document.getElementById("m");m.className="m";m.textContent="Checking…";
try{const r=await fetch("/activate",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"activate"},body:JSON.stringify({code:document.getElementById("code").value})});
if(r.ok){m.className="m ok";m.textContent="Approved. Starting the app…";setTimeout(()=>location.replace("/"),900);}else{let st={};try{st=await r.json();}catch{}
if(st.locked>0)showState(st);else{m.className="m bad";m.textContent="That code doesn't fit this computer. Check you copied all of it, and that it was made for the ID above."+(st.left>0?" "+st.left+" "+(st.left>1?"tries":"try")+" left before activation locks for "+st.next+" minutes.":"");if(st.wrong)showState({...st,locked:0});}}}catch(e){m.className="m bad";m.textContent="The app's helper isn't answering. Close the app and open it again.";}};</script></body></html>`;
            // never flash console windows for ffmpeg on Windows

function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const exe = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  for (const p of [path.join(ROOT, "ffmpeg", exe), path.join(ROOT, exe)]) if (fs.existsSync(p)) return p;   // bundled copy first
  return "ffmpeg";
}
const FFMPEG = findFfmpeg();
// the LGPL ffmpeg (no GPL parts): OpenH264 on the processor on Windows, Apple's own encoder on a Mac, or the graphics card
const FFMPEG_LGPL = (() => { const exe = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg", p = path.join(ROOT, "ffmpeg-lgpl", exe); return fs.existsSync(p) ? p : null; })();
// which audio/video filters this ffmpeg has (read once at start), so a filter is only used when it exists
const FF_FILTERS = new Map();
function probeFilters(bin) { if (!bin || FF_FILTERS.has(bin)) return; FF_FILTERS.set(bin, ""); try { require("child_process").execFile(bin, ["-hide_banner", "-filters"], { timeout: 8000, windowsHide: true }, (e, out) => { if (!e && out) FF_FILTERS.set(bin, out); }); } catch {} }
const hasFilter = (bin, name) => new RegExp("\\s" + name + "\\s").test(FF_FILTERS.get(bin) || "");
probeFilters(FFMPEG); probeFilters(FFMPEG_LGPL);
probeQueue(FFMPEG); probeQueue(FFMPEG_LGPL);   // which input options this ffmpeg takes (see inQueue)
const LGPL = { available: !!FFMPEG_LGPL, openh264: false, videotoolbox: process.platform === "darwin" };
if (FFMPEG_LGPL) { try { const out = require("child_process").execFileSync(FFMPEG_LGPL, ["-hide_banner", "-encoders"], { encoding: "utf8", timeout: 8000, windowsHide: true }); LGPL.openh264 = /libopenh264/.test(out); LGPL.videotoolbox = /h264_videotoolbox/.test(out); } catch { LGPL.available = false; } }


/* ---------------- network input: RTMP in, fragmented MP4 out (the app plays it like a video) ---------------- */
const ING = { on: false, port: 1935, key: "", ff: null, init: null, clients: new Set(), gen: 0, receiving: false, since: 0, restartT: null, buf: Buffer.alloc(0) };
function ingestState() { return { on: ING.on, port: ING.port, key: ING.key, receiving: ING.receiving, since: ING.since, gen: ING.gen, ips: lanIps().map(x => x.address || x).slice(0, 3) }; }
function ingestStop() { ING.on = false; clearTimeout(ING.restartT); if (ING.ff) { try { ING.ff.kill("SIGKILL"); } catch {} } ING.ff = null; ING.receiving = false; for (const c of ING.clients) { try { c.end(); } catch {} } ING.clients.clear(); log("Network input stopped"); }
function ingestStart(port, key) {
  if (ING.on && ING.port === port && ING.key === key) return;
  ingestStop(); Object.assign(ING, { on: true, port, key }); ingestRun(); log(`Network input waiting on rtmp://<this computer>:${port}/live/${key}`);
}
function ingestRun() {
  if (!ING.on) return;
  ING.init = null; ING.buf = Buffer.alloc(0); ING.receiving = false;
  // "info" so ffmpeg reports the stream it accepted ("Input #0"); -nostats keeps the progress lines out
  const args = ["-hide_banner", "-nostats", "-loglevel", "info", "-listen", "1", "-rtmp_live", "live", "-i", `rtmp://0.0.0.0:${ING.port}/live/${ING.key}`,
    "-map", "0:v:0?", "-map", "0:a:0?", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
    "-f", "mp4", "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-frag_duration", "300000", "pipe:1"];
  let ff; try { ff = spawn(FFMPEG, args, { stdio: ["ignore", "pipe", "pipe"], ...NOWIN }); } catch (e) { log("Network input couldn't start: " + e.message); return; }
  ING.ff = ff;
  /* The stream key is checked here, not by ffmpeg: ffmpeg only warns "Unexpected stream <wrong>, expecting <right>" and then takes
     the stream anyway. That warning always comes before ffmpeg reports the stream it opened ("Input #0"), on the same channel, so
     nothing is passed on until "Input #0" has been seen without the warning. A wrong key: the sender is cut off and the listener
     waits a few seconds before listening again (so keys can't be guessed quickly). */
  let gate = "wait", held = [], errTxt = "";
  const pass = chunk => {
    if (!ING.receiving) { ING.receiving = true; ING.since = Date.now(); ING.gen++; log("Network input is receiving a stream"); for (const c of ING.clients) { try { c.end(); } catch {} } ING.clients.clear(); }
    // keep the start of the file (ftyp + moov) so a player joining later can begin
    if (!ING.init) { ING.buf = Buffer.concat([ING.buf, chunk]); const i = findBox(ING.buf, "moof"); if (i >= 0) { ING.init = ING.buf.subarray(0, i); chunk = ING.buf.subarray(i); ING.buf = Buffer.alloc(0); } else return; }
    for (const c of ING.clients) { try { c.write(chunk); } catch {} }
  };
  ff.stdout.on("data", chunk => { if (gate === "open") pass(chunk); else if (gate === "wait") held.push(chunk); });
  ff.stderr.on("data", c => {
    const t = String(c); errTxt = (errTxt + t).slice(-4000);
    if (gate === "wait" && /Unexpected stream/i.test(errTxt)) { gate = "refused"; held = []; log("Network input: refused a stream sent with the wrong stream key"); try { ff.kill("SIGKILL"); } catch {} return; }
    if (gate === "wait" && /Input #0/.test(errTxt)) { gate = "open"; const h = held; held = []; for (const x of h) pass(x); }
    for (const line of t.split(/\r?\n/)) if (line && !/^\s/.test(line) && /error|invalid|fail|denied/i.test(line)) log("network input: " + line.trim().slice(0, 200));
  });
  ff.on("exit", () => { if (ING.ff === ff) { ING.ff = null; if (ING.receiving) log("Network input: the stream ended"); ING.receiving = false; for (const c of ING.clients) { try { c.end(); } catch {} } ING.clients.clear(); if (ING.on) ING.restartT = setTimeout(ingestRun, gate === "refused" ? 3000 : 800); } });
}
function findBox(buf, type) { let o = 0; while (o + 8 <= buf.length) { const size = buf.readUInt32BE(o), t = buf.toString("latin1", o + 4, o + 8); if (t === type) return o; if (size < 8) return -1; o += size; } return -1; }
/* ---------------- system monitor ---------------- */
const PROCS = new Map();   // ffmpeg processes the helper runs: pid → { label, speed }
function trackProc(p, label) {
  if (!p || !p.pid) return;
  const e = { label, speed: null, at: 0 }; PROCS.set(p.pid, e);
  if (p.stderr) p.stderr.on("data", c => { const m = String(c).match(/speed=\s*([\d.]+)x/g); if (m) { e.speed = parseFloat(m[m.length - 1].replace(/speed=\s*/, "")); e.at = Date.now(); } });
  p.on("exit", () => PROCS.delete(p.pid));
}
let cpuLast = null, selfLast = { t: process.hrtime.bigint(), u: process.cpuUsage() }, procLast = new Map(), sysPs = null, sysPsT = 0, gpuSmi = undefined, gpuCache = null, gpuAt = 0;
function cpuTotal() {
  const cs = os.cpus(); let idle = 0, tot = 0; for (const c of cs) { for (const v of Object.values(c.times)) tot += v; idle += c.times.idle; }
  const r = cpuLast ? Math.max(0, Math.min(100, 100 * (1 - (idle - cpuLast.idle) / Math.max(1, tot - cpuLast.tot)))) : null; cpuLast = { idle, tot }; return r;
}
function selfCpu() { const t = process.hrtime.bigint(), u = process.cpuUsage(), ms = Number(t - selfLast.t) / 1e6, used = (u.user - selfLast.u.user + u.system - selfLast.u.system) / 1000; selfLast = { t, u }; return ms > 0 ? 100 * used / ms / os.cpus().length : 0; }
// CPU seconds used so far by each pid (Windows: a small PowerShell kept open while the monitor is on screen)
function procSeconds(pids, wantGpu) {
  return new Promise(resolve => {
    if (!pids.length && !(wantGpu && process.platform === "win32")) return resolve({ cpu: {}, gpu: null });
    if (process.platform === "linux") { const out = {}; for (const pid of pids) { try { const f = fs.readFileSync("/proc/" + pid + "/stat", "utf8").split(") ")[1].split(" "); out[pid] = (+f[11] + +f[12]) / 100; } catch {} } return resolve({ cpu: out, gpu: null }); }
    if (process.platform === "darwin") { execFile("ps", ["-o", "pid=,time=", "-p", pids.join(",")], { timeout: 3000 }, (e, so) => { const out = {}; String(so || "").trim().split("\n").forEach(l => { const m = l.trim().match(/^(\d+)\s+(?:(\d+)-)?(?:(\d+):)?(\d+):([\d.]+)$/); if (m) out[m[1]] = (+(m[2] || 0)) * 86400 + (+(m[3] || 0)) * 3600 + (+m[4]) * 60 + parseFloat(m[5]); }); resolve({ cpu: out, gpu: null }); }); return; }
    if (!sysPs || sysPs.exitCode !== null) {
      const script = "$ErrorActionPreference='SilentlyContinue';while(($l=[Console]::In.ReadLine()) -ne $null){$p=$l.Split('|');$ids=@($p[0].Split(',')|?{$_}|%{[int]$_});$c=@{};if($ids.Count){Get-Process -Id $ids|%{$c[[string]$_.Id]=$_.TotalProcessorTime.TotalSeconds}};$g=$null;if($p[1] -eq '1'){$s=(Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage').CounterSamples;if($s){$g=($s|Measure-Object CookedValue -Sum).Sum}};[Console]::Out.WriteLine((@{cpu=$c;gpu=$g}|ConvertTo-Json -Compress));[Console]::Out.Flush()}";
      try { sysPs = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { stdio: ["pipe", "pipe", "ignore"], ...NOWIN }); sysPs.buf = ""; sysPs.waiters = []; sysPs.on("error", () => {}); sysPs.stdout.on("data", c => { sysPs.buf += c; let i; while ((i = sysPs.buf.indexOf("\n")) >= 0) { const line = sysPs.buf.slice(0, i).trim(); sysPs.buf = sysPs.buf.slice(i + 1); const w = sysPs.waiters.shift(); if (w) { try { w(JSON.parse(line)); } catch { w(null); } } } }); } catch { sysPs = null; }
    }
    if (!sysPs) return resolve({ cpu: {}, gpu: null });
    let done = false; const fin = j => { if (done) return; done = true; resolve({ cpu: (j && j.cpu) || {}, gpu: j && j.gpu != null ? Math.min(100, +j.gpu) : null }); };
    sysPs.waiters.push(fin); setTimeout(() => fin(null), 4000); sysPsT = Date.now();
    try { sysPs.stdin.write(pids.join(",") + "|" + (wantGpu ? 1 : 0) + "\n"); } catch { fin(null); }
  });
}
setInterval(() => { if (sysPs && Date.now() - sysPsT > 30000) { try { sysPs.kill(); } catch {} sysPs = null; } }, 10000);
// NVIDIA cards report load and temperature through nvidia-smi
function nvidia() {
  return new Promise(resolve => {
    if (gpuSmi === null) return resolve(null);
    if (Date.now() - gpuAt < 4000) return resolve(gpuCache);
    execFile("nvidia-smi", ["--query-gpu=name,utilization.gpu,temperature.gpu", "--format=csv,noheader,nounits"], { timeout: 3000, ...NOWIN }, (e, so) => {
      if (e) { gpuSmi = null; return resolve(null); }
      gpuSmi = true; const f = String(so).split("\n")[0].split(",").map(x => x.trim()); gpuAt = Date.now(); gpuCache = { name: f[0], util: +f[1], temp: +f[2] }; resolve(gpuCache);
    });
  });
}
/* the sound monitor (System monitor): sound arriving from the app, the sound the encoder makes, and what goes to each destination */
function soundNow() {
  const s = session; if (!s || s.ended || !s.cnt) return null;
  const t = Date.now(), c = s.cnt, pv = s.cntPrev;
  if (!pv || t - pv.t >= 800) { if (pv) { const sec = (t - pv.t) / 1000; s.rates = { a: Math.round((c.a - pv.a) * 8 / sec / 1000), v: Math.round((c.v - pv.v) * 8 / sec / 1000), in: Math.round((c.in - pv.in) * 8 / sec / 1000) }; } s.cntPrev = { t, a: c.a, v: c.v, in: c.in }; }
  const R = s.rates || { a: 0, v: 0, in: 0 }, P = s.P || streamPlan(s.o);
  return { direct: !!s.o.direct, mixer: s.mixer && !s.mixer.dead ? { name: s.mixer.dev, ok: s.mixer.ok, ms: s.mixer.ms, ppm: s.mixer.ppm } : null, inKbps: R.in, setKbps: P.ak, ch: P.ach, aKbps: R.a, vKbps: R.v, standby: s.source === "standby",
    codec: P.aac === "aac_mf" ? "AAC (Windows)" : P.aac === "aac_at" ? "AAC (Apple)" : "AAC",
    dests: [...s.dests.values()].map(d => ({ name: d.name || d.id, state: d.swapping ? "changing quality" : d.lagged ? "falling behind" : d.live ? "live" : (d.state || "connecting"), akbps: d.akbps || 0, out: d.out || 0 })) };
}
async function sysSample(detail, folder) {
  const cpu = cpuTotal(), self = selfCpu(), procs = [...PROCS.entries()];
  const r = { at: Date.now(), cpu, cores: os.cpus().length, model: ((os.cpus()[0] || {}).model || "").replace(/\s+/g, " ").trim(), mem: { total: os.totalmem(), free: os.freemem() }, helper: self, procs: [], disk: null, gpu: null, platform: process.platform };
  try { const dir = folder && folder.trim() ? folder.trim() : defaultRecDir(); let d = dir; while (d && !fs.existsSync(d)) { const up = path.dirname(d); if (up === d) break; d = up; } const st = fs.statfsSync(d); r.disk = { free: st.bavail * st.bsize, total: st.blocks * st.bsize, path: dir }; } catch {}
  r.snd = soundNow(); r.net = netView();
  const pids = procs.map(([pid]) => pid);
  const ps = detail || pids.length ? await procSeconds(pids, detail && process.platform === "win32") : { cpu: {}, gpu: null };
  const now = Date.now(), n = os.cpus().length;
  for (const [pid, e] of procs) {
    const sec = ps.cpu[pid], last = procLast.get(pid); let pc = null;
    if (sec != null && last) pc = Math.max(0, Math.min(100, 100 * (sec - last.sec) / ((now - last.t) / 1000) / n));
    if (sec != null) procLast.set(pid, { sec, t: now });
    r.procs.push({ label: e.label, speed: e.speed != null && now - e.at < 8000 ? e.speed : null, cpu: pc });
  }
  for (const pid of procLast.keys()) if (!PROCS.has(pid)) procLast.delete(pid);
  if (detail) { const nv = await nvidia(); if (nv) r.gpu = nv; else if (ps.gpu != null) r.gpu = { util: Math.round(ps.gpu) }; }
  return r;
}

if (ELECTRON) global.TRMWO_HELPER = { busy: () => onAirNow(), noteIssue: (k, w) => noteIssue(k, w), endRun: w => endRun(w), log: m => log(m), get background() { return BACKGROUND || startWithComputer(); }, alive: () => { lastAlive = Date.now(); } };
const PAGE_LOG = { mn: 0, n: 0 };   // see /pagelog
/* ---------------- static files ---------------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".webmanifest": "application/manifest+json", ".js": "text/javascript", ".mjs": "text/javascript", ".woff2": "font/woff2", ".i8": "application/octet-stream", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".gz": "application/gzip", ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8" };
const server = http.createServer((req, res) => {
  if (!hostOk(req)) { res.writeHead(403, { "content-type": "text/plain" }); return res.end("Forbidden"); }
  if (req.method !== "GET" && req.method !== "HEAD") { const o = req.headers.origin || ""; if (o && o !== "null" && !LOCAL_ORIGIN.test(o)) { res.writeHead(403, { "content-type": "text/plain" }); return res.end("Forbidden"); } }
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.startsWith("/keys/")) return keysRoute(req, res, p);   // the sealed stream keys (this computer only: host and origin checked above)
  if (p === "/") p = "/index.html";
  // machine approval: until this computer is approved, the app page is the activation page
  if (p === "/activate" && req.method === "POST" && req.headers["x-trmwo"] === "activate") {
    let body = ""; req.on("data", c => { body += c; if (body.length > 4000) req.destroy(); });
    req.on("end", () => { let code = ""; try { code = JSON.parse(body).code; } catch {}
      const a = loadAttempts(), json = (st, o) => { res.writeHead(st, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
      if (a.lockUntil > Date.now()) return json(429, attemptState(a));
      const good = checkCode(code); a.log.push({ at: new Date().toISOString(), ok: good, code: String(code || "").replace(/[^0-9A-Z]/gi, "").slice(0, 8) });
      if (!good) { a.fails++; if (a.fails >= 3) { a.lockUntil = Date.now() + LOCKS[Math.min(a.round, LOCKS.length - 1)]; a.round++; a.fails = 0; log(`Activation locked after 3 wrong codes (${MACHINE_ID})`); } saveAttempts(a); return json(403, attemptState(a)); }
      a.fails = 0; a.round = 0; a.lockUntil = 0; saveAttempts(a);
      if (good) { ACTIVATED = !TAMPERED; try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(LICENSE_FILE, JSON.stringify({ id: MACHINE_ID, code: String(code).trim(), at: new Date().toISOString() })); } catch {} log("This computer was approved (" + MACHINE_ID + ")"); res.writeHead(204); res.end(); }
      else { res.writeHead(403); res.end(); } });
    return;
  }
  if (p === "/trial/start" && req.method === "POST" && req.headers["x-trmwo"] === "activate") { const ok = trStart(); res.writeHead(ok ? 204 : 403, { "cache-control": "no-store" }); return res.end(); }
  if (p === "/trial/tick" && req.method === "POST" && req.headers["x-trmwo"] === "trial") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(trTick())); }
  if (p === "/activate-state" && req.headers["x-trmwo"] === "activate") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify({ ...attemptState(loadAttempts()), expired: LIC_INFO.expired ? LIC_INFO.expires : null, trial: trState(), blocked: isRevoked("") })); }
  if ((p === "/index.html" || p === "/remote.html") && (TAMPERED || !sealOk(p.slice(1)))) { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); return res.end(TAMPER_PAGE); }
  if (!ACTIVE() && (p === "/index.html" || p === "/remote.html")) { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); return res.end(ACTIVATE_PAGE.replace(/__ID__/g, MACHINE_ID)); }
  if (p === "/ptz" && req.method === "POST" && req.headers["x-trmwo"] === "ptz") {
    let b = ""; req.on("data", c => { b += c; if (b.length > 4000) req.destroy(); });
    req.on("end", async () => { const out = (o) => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
      try { const c = JSON.parse(b), n = v => Math.max(-1, Math.min(1, +v || 0));
        if (!ptzHostOk(c.host)) return out({ error: "type the camera's address on your own network, for example 192.168.1.50" });
        const pan = n(c.pan), tilt = n(c.tilt), zoom = n(c.zoom);
        const send = (a, b, z) => (c.proto === "visca-udp" || c.proto === "visca-tcp") ? ptzVisca(c, a, b, z) : ptzOnvif(c, a, b, z);
        await send(pan, tilt, zoom);
        const wk = c.proto + c.host + ":" + (c.port || ""); clearTimeout(PTZ.dead && PTZ.dead[wk]); PTZ.dead = PTZ.dead || {};
        if (pan || tilt || zoom) PTZ.dead[wk] = setTimeout(() => { send(0, 0, 0).catch(() => {}); }, 3000);   // no new order for 3 s (the app closed or froze): the camera stops by itself
        out({ ok: true }); } catch (e) { out({ error: String((e && e.message) || e).slice(0, 160) }); } });
    return;
  }
  if (p === "/alive") { lastAlive = Date.now(); res.writeHead(204, { "cache-control": "no-store" }); return res.end(); }
  // the app's own minimise / maximise / close buttons (desktop app only; the header keeps web pages out)
  if (p === "/win" && req.method === "POST" && req.headers["x-trmwo"] === "win") {
    const qs = new URL(req.url, "http://x").searchParams, act = qs.get("a") || "";
    const done = (code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body || {})); };
    if (act === "quit") {
      const force = qs.get("force") === "1";
      if (!force && onAirNow()) return done(409, { busy: true, live: !!(session && !session.ended) || !!native, rec: activeRecs.size });
      done(200, { ok: true }); log("Closing (the operator pressed Close)"); endRun("closed with the app's Close button");
      const wait = Math.max(0, Math.min(5000, +qs.get("wait") || 0));   // time for the closing screen (credits) before the window goes
      setTimeout(() => { try { if (session && !session.ended) stopSession(session); } catch {} for (const r of activeRecs) { try { stopRecording(r); } catch {} }
        setTimeout(() => { if (ELECTRON) { ELECTRON.quit(); return; }
          if (appBrowser && !browserGone) { try { appBrowser.kill(); } catch {} }
          killKids(); setTimeout(() => process.exit(0), 400); }, activeRecs.size || session ? 4000 : 200); }, 100 + wait);
      return;
    }
    if (ELECTRON) return done(200, { ok: ELECTRON.winAction(act) });
    if (!DESKTOP || !appBrowser) return done(200, { ok: false, reason: "not-desktop" });
    winAction(act, appBrowser.pid).then(ok => done(200, { ok }));
    return;
  }
  // the page writes its own sound-lock lines here, so one helper log tells the whole sound story (short lines, at most 30 a minute; never a key or address)
  if (p === "/pagelog" && req.method === "POST" && req.headers["x-trmwo"] === "pagelog") {
    let body = ""; req.on("data", c => { body += c; if (body.length > 600) req.destroy(); });
    req.on("end", () => { const mn = Math.floor(Date.now() / 60000); if (PAGE_LOG.mn !== mn) { PAGE_LOG.mn = mn; PAGE_LOG.n = 0; } if (++PAGE_LOG.n <= 30) { try { const t = String(JSON.parse(body).t || "").replace(/[^\x20-\x7e]/g, " ").slice(0, 300); if (/^Sound lock/.test(t)) log("Page: " + t); } catch {} } res.writeHead(204, { "cache-control": "no-store" }); res.end(); });
    return;
  }
  // a second start (the app's icon) asks the running helper to open the window, so it is watched for crashes too
  if (p === "/open-window" && req.method === "POST" && req.headers["x-trmwo"] === "open") {
    const open = cdp && cdp.ok && cdp.pages.size > 0;
    if (!open && DESKTOP) { browserGone = false; openAppWindow(`http://localhost:${PORT}/`); }
    res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ok: true, already: !!open }));
  }
  if (p === "/autostart") {
    const send = j => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(j)); };
    if (req.method === "POST" && req.headers["x-trmwo"] === "autostart") { const on = new URL(req.url, "http://x").searchParams.get("on") === "1"; setStartWithComputer(on).then(ok => send({ ok, on: startWithComputer(), supported: autostartSupported() })); return; }
    return send({ on: startWithComputer(), supported: autostartSupported(), background: BACKGROUND });
  }
  if (p === "/approval/check" && req.method === "POST" && req.headers["x-trmwo"] === "activate") { try { listsCheck(); } catch {} res.writeHead(200, { "content-type": "application/json" }); return res.end("{\"ok\":true}"); }
  if (p === "/update/state") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(global.TRMWO_UPDATE ? global.TRMWO_UPDATE.state : { state: "none" })); }
  if ((p === "/update/check" || p === "/update/install") && req.method === "POST" && req.headers["x-trmwo"] === "update") {
    let ok = false; try { if (global.TRMWO_UPDATE) { if (p === "/update/check") { global.TRMWO_UPDATE.check(); ok = true; } else ok = !!global.TRMWO_UPDATE.install(); } } catch {}
    res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ok }));
  }
  if (p === "/net") { netTotals().then(t => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); res.end(JSON.stringify({ ...t, at: Date.now() })); }); return; }
  if (p === "/ndi/status") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); return res.end(JSON.stringify(ndiStatus())); }
  if (p === "/ndi/sources") { ndiFind().then(r => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); res.end(JSON.stringify(r)); }); return; }
  if (p === "/diag") { let tail = ""; try { const st = fs.statSync(logFile), fd = fs.openSync(logFile, "r"), n = Math.min(st.size, 60000), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, st.size - n); fs.closeSync(fd); tail = b.toString("utf8"); } catch {}
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); return res.end(JSON.stringify({ version: APP_VERSION, platform: process.platform + " " + os.release(), node: process.version, issues: issueReport(), log: tail.split(/\r?\n/).slice(-300) })); }
  // pre-flight for a stream: can this computer reach the destination, and does the chosen encoder keep up? (the stream key is never sent here)
  if (p === "/preflight") {
    const send = (code, j) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); res.end(JSON.stringify(j)); };
    if (req.headers["x-trmwo"] !== "preflight") return send(403, { error: "forbidden" });
    const qs = new URL(req.url, "http://x").searchParams;
    if (qs.get("what") === "dest") preflightDest(String(qs.get("url") || "")).then(send.bind(null, 200)); else preflightEnc(Object.fromEntries(qs)).then(send.bind(null, 200));
    return;
  }
  if (p === "/upspeed") { speedTest().then(r => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); res.end(JSON.stringify(r)); }); return; }
  // is there a graphics-card video encoder? (the page asks before going live: without one, "Graphics card" passes the browser's picture
  // straight on instead of encoding it a second time on the processor)
  if (p === "/mixer-inputs") { mixerInputs().then(list => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); res.end(JSON.stringify({ ok: true, inputs: list })); }); return; }
  if (p === "/hw-encoder") { detectHw().then(h => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); res.end(JSON.stringify({ hw: h || "", name: h ? (HW_NAMES[h] || h) : "" })); }, () => { res.writeHead(500); res.end("{}"); }); return; }
  if (p === "/health") { res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": acao(req) }); return res.end(JSON.stringify({ ok: true, app: "trmwo", root: ROOT, version: APP_VERSION, activated: ACTIVE(), licensed: ACTIVATED, trial: ACTIVATED ? null : trState(), machine: MACHINE_ID, ips: lanIps().map(x => x.address || x).slice(0, 3), speech: fs.existsSync(path.join(ROOT, "speech", "model-en.tar.gz")), ffmpeg: FFMPEG, live: !!session, desktop: DESKTOP, aliveAgo: lastAlive ? Date.now() - lastAlive : null, hw: hwEncoder === undefined ? "checking" : hwEncoder ? HW_NAMES[hwEncoder] : "", issues: issueReport(), watch: !!(cdp && cdp.ok), background: BACKGROUND, autostart: startWithComputer(), approvedDaysLeft: ACT_BY === "approved" ? apDaysLeft() : null, lgpl: LGPL, licenceEnds: LIC_INFO.expires, whisper: !!WHISPER_BIN })); }
  // lyrics search for the Lyrics panel (LRCLIB, a free online lyrics library); done here so the browser isn't blocked
  // the operator's own lyrics search address: JSON answers become results; a web page is opened for copying instead
  // the screens this computer has: from the desktop app (exact), plus the monitors the system says are plugged in
  // (a screen set to Duplicate, or fed by a splitter, shows up there but not as a screen of its own)
  if (p === "/displays") {
    const send = j => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); res.end(JSON.stringify(j)); };
    const fresh = new URL(req.url, "http://x").searchParams.get("fresh") === "1";
    physicalMonitors(fresh).then(phys => {
      let displays = null, version = 0; try { if (ELECTRON && ELECTRON.displays) { displays = ELECTRON.displays(); version = ELECTRON.displaysVersion(); } } catch {}
      send({ ok: true, desktop: !!displays, displays, version, physical: phys, platform: process.platform });
    });
    return;
  }
  // screen copy / magnifier: where the mouse is (desktop app), and which screen the next capture should take
  if (p === "/cursor") {
    let c = null; try { if (ELECTRON && ELECTRON.cursor) c = ELECTRON.cursor(); } catch {}
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(c || { ok: false })); return;
  }
  if (p === "/pick-screen" && req.method === "POST" && req.headers["x-trmwo"] === "pick") {
    let d = ""; req.on("data", c => { d += c; if (d.length > 1e4) req.destroy(); });
    req.on("end", () => { try { const j = JSON.parse(d || "{}"); if (ELECTRON) ELECTRON.nextScreen = j.id ? String(j.id) : ""; } catch {} res.writeHead(204); res.end(); });
    return;
  }
  if (p.startsWith("/maint/")) {
    const send = (code, j) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req), "access-control-allow-headers": "x-trmwo, content-type" }); res.end(JSON.stringify(j)); };
    if (req.method === "OPTIONS") return send(204, {});
    if (p === "/maint/scan") { maintItems().then(items => { let disk = null; try { const st = fs.statfsSync(DATA_DIR); disk = { free: st.bavail * st.bsize, total: st.blocks * st.bsize }; } catch {} send(200, { items, disk, auto: maintCfg().auto, busy: maintBusy(), dir: DATA_DIR }); }).catch(e => send(200, { error: e.message })); return; }
    if (req.headers["x-trmwo"] !== "maint") return send(403, { error: "forbidden" });
    let b = ""; req.on("data", c => { b += c; if (b.length > 1e4) req.destroy(); });
    req.on("end", () => { let j = {}; try { j = JSON.parse(b || "{}"); } catch {}
      if (p === "/maint/clean") { const ids = (Array.isArray(j.ids) ? j.ids : []).filter(x => typeof x === "string").slice(0, 40); maintClean(ids, 0).then(r => { log("Maintenance: cleared " + Math.round(r.freed / 1048576) + " MB (" + r.done.join(", ") + ")"); send(200, r); }).catch(e => send(200, { error: e.message })); return; }
      if (p === "/maint/auto") { try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(MAINT_FILE, JSON.stringify({ auto: !!j.auto })); } catch {} return send(200, { ok: true, auto: !!j.auto }); }
      send(404, { error: "unknown" }); });
    return;
  }
  // Whisper, the offline speech engine: model download, start / stop, and transcribing pieces of speech the app sends
  if (p.startsWith("/whisper/")) {
    const send = (code, j) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req), "access-control-allow-headers": "x-trmwo, content-type" }); res.end(JSON.stringify(j)); };
    if (req.method === "OPTIONS") return send(204, {});
    if (p === "/whisper/state") return send(200, whisperState());
    if (req.headers["x-trmwo"] !== "whisper") return send(403, { error: "forbidden" });
    const qs = new URL(req.url, "http://x").searchParams, m = String(qs.get("m") || "base.en");
    if (p === "/whisper/download") { if (!WHISPER_MODELS[m]) return send(400, { error: "model" }); whisperDownload(m); return send(200, whisperState()); }
    if (p === "/whisper/start") { if (!WHISPER_MODELS[m]) return send(400, { error: "model" }); whisperStart(m, String(qs.get("lang") || "en").slice(0, 5), qs.get("gpu") === "1").then(r => send(r.ok ? 200 : 500, r)); return; }
    if (p === "/whisper/stop") { whisperStop(); return send(200, { ok: true }); }
    if (p === "/whisper/transcribe") {
      const chunks = []; let n = 0; req.on("data", c => { n += c.length; if (n > 8e6) req.destroy(); else chunks.push(c); });
      req.on("end", () => whisperTranscribe(Buffer.concat(chunks), String(qs.get("prompt") || "").slice(0, 900), parseInt(qs.get("beam"), 10) || 0).then(r => send(r.ok ? 200 : 500, r)));
      return;
    }
    return send(404, { error: "unknown" });
  }
  // online speech for the desktop app: a small Chrome / Edge window does the listening (Google's or Microsoft's speech service
  // only works inside those browsers) and sends the words here; the app hears them through /speech/events
  if (p === "/speech-bridge") { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); return res.end(SPEECH_PAGE); }
  if (p === "/speech/events") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive", "access-control-allow-origin": acao(req) });
    res.write("retry: 2000\n\n"); SPEECH.clients.add(res); clearTimeout(SPEECH.idle);
    if (SPEECH.state) res.write("data: " + JSON.stringify({ state: SPEECH.state }) + "\n\n");
    { const last = parseInt(req.headers["last-event-id"] || new URL(req.url, "http://x").searchParams.get("last") || "", 10); if (last >= 0) speechReplay(res, last); }
    const ka = setInterval(() => { try { res.write(": k\n\n"); } catch {} }, 15000);
    req.on("close", () => { clearInterval(ka); SPEECH.clients.delete(res); if (!SPEECH.clients.size) SPEECH.idle = setTimeout(() => speechStop("the app stopped listening"), 20000); });
    return;
  }
  if (p === "/speech/start" || p === "/speech/stop" || p === "/speech/push") {   // only these are commands: /speech/vosk.js and the model files below must be served as plain files
    const send = (code, j) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req), "access-control-allow-headers": "x-trmwo, content-type" }); res.end(JSON.stringify(j)); };
    if (req.method === "OPTIONS") return send(204, {});
    if (p === "/speech/push") {
      let b = ""; req.on("data", c => { b += c; if (b.length > 2e5) req.destroy(); });
      req.on("end", () => { let m = null; try { m = JSON.parse(b); } catch {} if (m) {
          if (m.state === "note") log(String(m.note || "").replace(/[^\w ,.:()\-\u2019']/g, "").slice(0, 160));
          else if (m.state === "beat") SPEECH.beat = Date.now();
          else if (m.state === "ended") { SPEECH.ends++; SPEECH.beat = Date.now(); }
          else { if (m.state === "error") { const k = String(m.error || "?").replace(/[^\w-]/g, "").slice(0, 30); SPEECH.errs[k] = (SPEECH.errs[k] || 0) + 1; } if (m.state) SPEECH.state = m.state; speechSend(m); }
        } send(200, { ok: true }); });
      return;
    }
    if (req.headers["x-trmwo"] !== "speech") return send(403, { error: "forbidden" });
    if (p === "/speech/start") { const lang = String(new URL(req.url, "http://x").searchParams.get("lang") || "en-US").replace(/[^A-Za-z\-]/g, "").slice(0, 12); const r = speechStart(lang); return send(r.ok ? 200 : 500, r); }
    if (p === "/speech/stop") { speechStop(String(new URL(req.url, "http://x").searchParams.get("why") || "").replace(/[^\w ,.\-]/g, "").slice(0, 60)); return send(200, { ok: true }); }
    return send(404, { error: "unknown" });
  }
  // free Bible versions from the Free Use Bible API (bible.helloao.org), fetched for the app when the browser can't reach it directly
  if (p === "/bible-online") {
    const send = (code, body, type) => { res.writeHead(code, { "content-type": type || "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); res.end(body); };
    const path = String(new URL(req.url, "http://x").searchParams.get("p") || "");
    if (!/^[A-Za-z0-9_\-]+(?:\/[A-Za-z0-9_\-]+)*\.json$/.test(path)) return send(400, '{"error":"path"}');
    const g = https.get("https://bible.helloao.org/api/" + path, { headers: { "user-agent": "TRMWO Service App (church presentation software)" }, timeout: 20000 }, rs => {
      const chunks = []; let n = 0; rs.on("data", c => { n += c.length; if (n > 20e6) rs.destroy(); else chunks.push(c); });
      rs.on("end", () => send(rs.statusCode || 502, Buffer.concat(chunks)));
    });
    g.on("timeout", () => g.destroy(new Error("timeout"))); g.on("error", () => { try { send(502, '{"error":"unreachable"}'); } catch {} });
    return;
  }
  if (p === "/lyrics-custom") {
    const send = (code, j) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req), "access-control-allow-headers": "x-trmwo" }); res.end(JSON.stringify(j)); };
    if (req.method === "OPTIONS") return send(204, {});
    if (req.headers["x-trmwo"] !== "lyrics") return send(403, { error: "forbidden" });
    const qs = new URL(req.url, "http://x").searchParams, tpl = String(qs.get("u") || ""), q = String(qs.get("q") || "").slice(0, 200);
    if (!/^https?:\/\//i.test(tpl)) return send(400, { error: "address" });
    const url = tpl.replace(/\{(song|q|query)\}/gi, encodeURIComponent(q));
    const get = (u, hops) => new Promise(r => {
      let mod; try { mod = new URL(u).protocol === "http:" ? http : https; } catch { return r(null); }
      const g = mod.get(u, { headers: { "user-agent": "TRMWO Service App (church presentation software)", accept: "application/json, text/html;q=0.8, */*;q=0.5" }, timeout: 12000 }, rs => {
        if (rs.statusCode >= 300 && rs.statusCode < 400 && rs.headers.location && hops < 3) { rs.resume(); return r(get(new URL(rs.headers.location, u).href, hops + 1)); }
        let d = ""; rs.setEncoding("utf8"); rs.on("data", c => { d += c; if (d.length > 3e6) rs.destroy(); }); rs.on("end", () => r({ code: rs.statusCode, type: String(rs.headers["content-type"] || ""), body: d }));
      });
      g.on("timeout", () => g.destroy(new Error("timeout"))); g.on("error", () => r(null));
    });
    get(url, 0).then(r => {
      if (!r) return send(502, { error: "unreachable" });
      let j = null; if (/json/i.test(r.type) || /^\s*[\[{]/.test(r.body)) { try { j = JSON.parse(r.body); } catch {} }
      if (!j) return send(200, { page: url });
      const pick = o => { if (Array.isArray(o)) return o; if (o && typeof o === "object") { for (const k of ["results", "data", "items", "songs", "hits", "tracks", "result"]) { const v = pick(o[k]); if (v) return v; } if (o.lyrics || o.plainLyrics || o.text) return [o]; } return null; };
      const str = v => typeof v === "string" ? v : v && typeof v === "object" ? (v.name || v.title || "") : "";
      const list = (pick(j) || []).slice(0, 30).map(x => ({ title: str(x.title || x.trackName || x.name || x.songTitle || x.song), artist: str(x.artist || x.artistName || x.singer || x.author || x.by), album: str(x.album || x.albumName), lyrics: String(x.lyrics || x.plainLyrics || x.text || x.body || x.content || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "") })).filter(x => x.lyrics.trim() || x.title);
      send(200, list);
    });
    return;
  }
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
  // network input (Zoom "custom live streaming", OBS, vMix, a phone app…): the helper waits for an RTMP stream and hands it to the app
  if (p === "/ingest/start" && req.method === "POST" && req.headers["x-trmwo"] === "ingest") {
    const q = new URL(req.url, "http://x").searchParams, key = String(q.get("key") || "").replace(/[^\w-]/g, "").slice(0, 40), port = +q.get("port") || 1935;
    if (key.length < 8) { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: "The stream key must be at least 8 letters or numbers. Clear the key box to get a new, safe one." })); }
    if (!(port >= 1024 && port <= 65535)) { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: "Choose a port between 1024 and 65535." })); }
    ingestStart(port, key);
    res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(ingestState()));
  }
  if (p === "/ingest/stop" && req.method === "POST" && req.headers["x-trmwo"] === "ingest") { ingestStop(); res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(ingestState())); }
  if (p === "/ingest/state") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(ingestState())); }
  if (p === "/ingest/stream") {
    if (!ING.on) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": "video/mp4", "cache-control": "no-store", "x-ingest-gen": String(ING.gen) });
    if (ING.init) res.write(ING.init);
    ING.clients.add(res); req.on("close", () => ING.clients.delete(res));
    return;
  }
  if (/^\/ana-(state|frame|pick|file|url|cancel|frames|info)$/.test(p)) return anaRoute(p, req, res);
  if (p === "/section" || p === "/clip" || p === "/clips" || p === "/clip-open" || p === "/clip-cancel" || p === "/pack" || p === "/pack-state" || p.startsWith("/thumb-") || p.startsWith("/net-") || p.startsWith("/bench-") || p.startsWith("/backup-")) {
    const o = req.headers.origin || "", okOrigin = !o || o === "null" || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o);
    const cors = okOrigin && o ? { "access-control-allow-origin": o, "access-control-allow-headers": "content-type, x-trmwo", "access-control-allow-methods": "POST, GET, OPTIONS" } : {};
    const send = (code, j) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", ...cors }); res.end(JSON.stringify(j)); };
    if (req.method === "OPTIONS") { res.writeHead(okOrigin ? 204 : 403, cors); return res.end(); }
    if (!okOrigin) return send(403, { error: "no" });
    if (p === "/pack-state") return send(200, packView());
    if (p === "/net-state") return send(200, netView());
    if (p === "/bench-state") return send(200, BENCH.job ? { job: { state: BENCH.job.state, step: BENCH.job.step, res: BENCH.job.res, err: BENCH.job.err || "" } } : { job: null });
    if (p === "/net-profiles") return wlanProfiles().then(l => send(200, { profiles: l, win: process.platform === "win32" }));
    if (p === "/thumb-state") return send(200, thumbView());
    if (p === "/thumb-frame") { const q = new URL(req.url, "http://x").searchParams, f = thumbFile(+q.get("i"), q.get("full") === "1");
      if (!f) return send(404, { error: "Not found" });
      return f.then(fp => { if (!fp) return send(404, { error: "Not found" }); res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store" }); fs.createReadStream(fp).pipe(res); }); }
    if (p === "/clips") return send(200, { jobs: clipView(), ffass: hasFilter(FFMPEG, "subtitles") || hasFilter(FFMPEG, "ass"), hw: hwEncoder || "" });
    if (req.method !== "POST" || req.headers["x-trmwo"] !== (p.startsWith("/clip") || p === "/pack" || p.startsWith("/thumb-") || p.startsWith("/net-") || p.startsWith("/bench-") ? "clip" : "section")) return send(403, { error: "no" });
    if (!ACTIVE()) return send(403, { error: "This computer isn't approved yet." });
    let body = ""; req.on("data", c => { body += c; if (body.length > 25e6) req.destroy(); });
    req.on("end", () => { let j = {}; try { j = JSON.parse(body || "{}"); } catch {}
      if (p.startsWith("/backup-")) return send(200, backupRoute(p, j));
      if (p === "/section") return sectionCut(j).then(r => send(200, r), e => send(200, { error: String(e && e.message || e) }));
      if (p === "/clip") return send(200, clipAdd(j));
      if (p === "/pack") return send(200, packStart(j));
      if (p === "/net-cfg") { for (const k of ["on", "prefer", "wifiA", "wifiB"]) if (k in j) NET.cfg[k] = k === "on" ? !!j[k] : String(j[k] || "").slice(0, 64); try { fs.writeFileSync(NET_FILE, JSON.stringify(NET.cfg)); } catch {} return send(200, netView()); }
      if (p === "/net-switch") { const to = String(j.to || ""); if (j.wifi) { wlanSwitch(to, "asked from the app"); return send(200, { ok: true }); }
        const i = NET.ifs[to]; if (!i || !i.ok) return send(200, { error: "That connection has no internet right now." }); NET.path = to; netEvent(`Moved to ${netName(i)} (asked from the app).`, "switch"); if (isLive()) netRebind("asked"); return send(200, netView()); }
      if (p === "/bench-start") return send(200, benchStart(j));
      if (p === "/thumb-frames") return send(200, thumbStart(j));
      if (p === "/thumb-save") return send(200, thumbSave(j));
      const job = CLIPS.jobs.find(x => x.id === +j.id); if (!job) return send(404, { error: "Not found" });
      if (p === "/clip-cancel") { job.cancel = true; if (job.ff) try { job.ff.kill(); } catch {} if (job.state === "queued" || job.state === "waiting") job.state = "cancelled"; return send(200, { ok: true }); }
      if (job.out && fs.existsSync(job.out)) { const ex = require("child_process"); try { if (process.platform === "win32") ex.spawn("explorer", ["/select," + job.out], NOWIN).unref(); else if (process.platform === "darwin") ex.spawn("open", ["-R", job.out]).unref(); else ex.spawn("xdg-open", [path.dirname(job.out)]).unref(); } catch {} return send(200, { ok: true }); }
      send(404, { error: "Not found" }); });
    return;
  }
  if (p === "/rec-info") { const ok = recAvailable(); res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); return res.end(JSON.stringify({ defaultDir: defaultRecDir(), presets: Object.entries(REC_PRESETS).map(([k, v]) => ({ id: k, label: v.label, ok: ok[k], audioOnly: !v.v })), hw: hwEncoder || "", free: (() => { try { const st = fs.statfsSync(defaultRecDir().replace(/TRMWO Recordings$/, "")); return st.bavail * st.bsize; } catch { return null; } })() })); }
  // system monitor: processor, memory, encoders, disk and (when the computer reports it) the graphics card
  if (p === "/sys") {
    const q = new URL(req.url, "http://x").searchParams;
    sysSample(q.get("detail") === "1", q.get("folder") || "").then(j => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": acao(req) }); res.end(JSON.stringify(j)); });
    return;
  }
  // sermon transcript: the app saves it (txt, srt, vtt, docx) into the recordings folder while it listens
  if (p === "/ai-notes") {
    // Sermon Notes (AI mode): the page sends the transcript text here and this sends it to the AI service the church chose (Claude, or any
    // OpenAI-compatible service). The key travels from the page to this helper on this computer only; it is never logged or stored here.
    const o = req.headers.origin || "", okOrigin = !o || o === "null" || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o);
    const cors = okOrigin && o ? { "access-control-allow-origin": o, "access-control-allow-headers": "content-type, x-trmwo", "access-control-allow-methods": "POST, OPTIONS" } : {};
    if (req.method === "OPTIONS") { res.writeHead(okOrigin ? 204 : 403, cors); return res.end(); }
    if (req.method !== "POST" || !okOrigin || req.headers["x-trmwo"] !== "ai") { res.writeHead(403, cors); return res.end(); }
    let body = "", big = false;
    req.on("data", c => { body += c; if (body.length > 3e6) { big = true; req.destroy(); } });
    req.on("end", () => {
      if (big) return;
      const send = (code, j) => { if (res.headersSent) return; res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", ...cors }); res.end(JSON.stringify(j)); };
      let j; try { j = JSON.parse(body || "{}"); } catch { return send(400, { ok: false, error: "Bad request." }); }
      const prov = j.provider === "openai" ? "openai" : "claude", key = String(j.key || "").trim(), model = String(j.model || "").trim().slice(0, 80);
      if (!key || !model) return send(200, { ok: false, error: "Type the AI key and the model name first." });
      let base = process.env.TRMWO_AI_URL || (prov === "openai" ? String(j.base || "https://api.openai.com").trim() : "https://api.anthropic.com");
      let u; try { u = new URL(base.replace(/\/+$/, "") + (prov === "openai" ? (/\/v1$/.test(base.replace(/\/+$/, "")) ? "/chat/completions" : "/v1/chat/completions") : "/v1/messages")); } catch { return send(200, { ok: false, error: "The service address isn't valid." }); }
      if (u.protocol !== "https:" && !(u.protocol === "http:" && (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname) || process.env.TRMWO_AI_URL))) return send(200, { ok: false, error: "The service address must start with https://" });
      const system = String(j.system || "").slice(0, 8000), prompt = String(j.prompt || "").slice(0, 1.2e6);
      const maxTok = Math.max(0, Math.min(4096, Math.floor(+j.maxTokens || 0))), tmo = Math.max(2000, Math.min(150000, Math.floor(+j.timeoutMs || 150000)));   // a quick check (the Bible listener) asks for a short answer and a short wait
      const payload = prov === "openai"
        ? { model, temperature: 0.3, ...(maxTok ? { max_tokens: maxTok } : {}), messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }
        : { model, max_tokens: maxTok || 4096, system, messages: [{ role: "user", content: prompt }] };
      const data = Buffer.from(JSON.stringify(payload));
      const headers = { "content-type": "application/json", "content-length": data.length };
      if (prov === "openai") headers.authorization = "Bearer " + key; else { headers["x-api-key"] = key; headers["anthropic-version"] = "2023-06-01"; }
      const lib = u.protocol === "https:" ? https : http;
      const rq = lib.request({ protocol: u.protocol, hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, method: "POST", headers, timeout: tmo }, rs => {
        const ch = []; rs.on("data", c => ch.push(c));
        rs.on("end", () => {
          let r = null; try { r = JSON.parse(Buffer.concat(ch).toString("utf8")); } catch {}
          if (rs.statusCode >= 200 && rs.statusCode < 300 && r) {
            const text = prov === "openai" ? (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content) : (r.content || []).filter(c => c.type === "text").map(c => c.text).join("");
            return text ? send(200, { ok: true, text: String(text) }) : send(200, { ok: false, error: "The AI service sent back nothing." });
          }
          const why = r && (r.error && (r.error.message || r.error)) || "";
          send(200, { ok: false, error: rs.statusCode === 401 || rs.statusCode === 403 ? "The AI service refused the key. Check it and the model name." : rs.statusCode === 429 ? "The AI service says too many requests or no credit left. Try again later." : "The AI service answered with an error (" + rs.statusCode + ")." + (why ? " " + String(why).slice(0, 160) : "") });
        });
      });
      rq.on("timeout", () => { rq.destroy(); send(200, { ok: false, error: "The AI service took too long. Try again." }); });
      rq.on("error", () => send(200, { ok: false, error: "Couldn't reach the AI service. Check the internet connection." }));
      rq.end(data);
    });
    return;
  }
  if (p === "/transcript" || p === "/open-folder") {
    const o = req.headers.origin || "", okOrigin = !o || o === "null" || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o);
    const cors = okOrigin && o ? { "access-control-allow-origin": o, "access-control-allow-headers": "content-type, x-trmwo", "access-control-allow-methods": "POST, OPTIONS" } : {};
    if (req.method === "OPTIONS") { res.writeHead(okOrigin ? 204 : 403, cors); return res.end(); }
    if (req.method !== "POST" || !okOrigin || req.headers["x-trmwo"] !== "transcript") { res.writeHead(403, cors); return res.end(); }
    let body = "", big = false;
    req.on("data", c => { body += c; if (body.length > 25e6) { big = true; req.destroy(); } });
    req.on("end", () => {
      if (big) return;
      const send = (code, j) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", ...cors }); res.end(JSON.stringify(j)); };
      try {
        const j = JSON.parse(body || "{}"), dir = j.folder && String(j.folder).trim() ? String(j.folder).trim() : defaultRecDir();
        if (p === "/open-folder") { fs.mkdirSync(dir, { recursive: true }); const cmd = process.platform === "win32" ? "explorer" : process.platform === "darwin" ? "open" : "xdg-open"; require("child_process").spawn(cmd, [dir], { detached: true, stdio: "ignore" }).unref(); return send(200, { ok: true, folder: dir }); }
        const name = String(j.name || "Transcript").replace(/[^\w\- ().]+/g, "").replace(/^\.+/, "").slice(0, 120) || "Transcript";
        fs.mkdirSync(dir, { recursive: true });
        const saved = [];
        for (const [ext, content] of Object.entries(j.files || {})) {
          if (!["txt", "srt", "vtt", "docx"].includes(ext)) continue;
          const file = path.join(dir, name + "." + ext), tmp = file + ".part";
          fs.writeFileSync(tmp, ext === "docx" ? Buffer.from(String(content), "base64") : String(content), ext === "docx" ? undefined : "utf8");
          fs.renameSync(tmp, file); saved.push(file);
        }
        send(200, { ok: true, folder: dir, saved });
      } catch (e) { send(500, { ok: false, error: String(e.message || e) }); }
    });
    return;
  }
  if (p === "/pick-folder" && req.headers["x-trmwo"] === "pick") { pickFolder().then(f => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ folder: f })); }); return; }
  // another copy of the app (for example a newer install) asks this one to step aside; the custom header keeps web pages from doing it
  if (p === "/quit" && req.method === "POST" && req.headers["x-trmwo"] === "quit") {
    res.writeHead(session ? 409 : 204); res.end();
    if (!session) { log("Closing: another copy of Revival Studio is starting from " + (req.headers["x-trmwo-root"] || "another folder")); setTimeout(() => process.exit(0), 300); }
    return;
  }
  const file = path.normalize(path.join(ROOT, p));
  { const rel = path.relative(ROOT, file).split(path.sep).join("/");
    if (SEAL && rel in SEAL && !sealOk(rel)) { if (rel.endsWith(".html")) { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); return res.end(TAMPER_PAGE); } res.writeHead(403); return res.end(); } }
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
    case "libopenh264": return ["-c:v", "libopenh264", "-profile:v", "high", "-rc_mode", "bitrate", "-allow_skip_frames", "1", "-pix_fmt", "yuv420p", ...rate];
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
  const lg = LGPL.available && (o.engine === "lgpl" || (path.isAbsolute(FFMPEG) ? !fs.existsSync(FFMPEG) : false));   // the standard ffmpeg unless it is missing
  const sw = lg ? (LGPL.openh264 ? "libopenh264" : LGPL.videotoolbox ? "h264_videotoolbox" : (hwEncoder || "libopenh264")) : "libx264";   // the processor (software) encoder of that engine
  const encoder = mode === "software" ? sw : (hwEncoder || sw);
  const ak = [96, 128, 160, 192, 256, 320].includes(+o.audioKbps) ? +o.audioKbps : 160, ach = +o.audioCh === 1 ? 1 : 2;
  const bin = lg ? FFMPEG_LGPL : FFMPEG;
  const aac = o.aacEncoder !== "native" && aacMf.get(bin) ? aacMf.get(bin) : "aac";   // the computer's own AAC encoder (Windows: aac_mf, Mac: aac_at) when it works, otherwise ffmpeg's
  return { vb, fps, h, copy, encoder, sw, bin, engine: lg ? "lgpl" : "std", ak, ach, aac, direct: !!o.direct, o };
}
/* Better AAC: Windows has an AAC encoder built in (Media Foundation, ffmpeg name aac_mf). ffmpeg's own "aac" is good but a little rougher
 * at 192 kbps. It is used only if a short test encode works on this computer; if it ever fails the helper falls back by itself. */
const aacMf = new Map();                            // ffmpeg program -> true / false (checked)
function detectAac(bin) {
  if (aacMf.has(bin)) return Promise.resolve(aacMf.get(bin));
  const enc = process.platform === "win32" ? "aac_mf" : process.platform === "darwin" ? "aac_at" : null;   // Windows Media Foundation / Apple AudioToolbox
  if (!enc) { aacMf.set(bin, false); return Promise.resolve(false); }
  return new Promise(res => {
    let p; try { p = spawn(bin, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=f=440:r=48000:d=1", "-ac", "2", ...aacOpts(enc, 192), "-ar", "48000", "-f", "null", "-"], { stdio: "ignore", ...NOWIN }); }
    catch { aacMf.set(bin, false); return res(false); }
    const tm = setTimeout(() => { try { p.kill(); } catch {} aacMf.set(bin, false); res(false); }, 8000);
    p.on("error", () => { clearTimeout(tm); aacMf.set(bin, false); res(false); });
    p.on("close", c => { clearTimeout(tm); aacMf.set(bin, c === 0 ? enc : false); res(c === 0); });
  });
}
function aacOpts(enc, k) {
  if (enc === "aac_mf" && k > 192) enc = "aac";   // Windows' own AAC only offers 96 to 192 kbps
  if (enc === "aac_mf") return ["-c:a", "aac_mf", "-b:a", k + "k"];
  if (enc === "aac_at") return ["-c:a", "aac_at", "-aac_at_mode", "cbr", "-aac_at_quality", "0", "-b:a", k + "k"];   // Apple's encoder: constant rate, best quality setting
  return ["-c:a", "aac", "-aac_coder", "twoloop", "-b:a", k + "k"];
}
const aacArgs = P => aacOpts(P.aac, P.ak);
function buildArgs(o, audioPort) {
  const P = streamPlan(o);
  const v = P.copy ? ["-c:v", "copy"] : encArgs(P.encoder, P.vb, P.fps, P.h, o);
  const args = ["-hide_banner", "-loglevel", "info", "-stats_period", "1",
    "-fflags", "+genpts", "-flags", "low_delay", ...inQueue(P.bin, 1024), "-i", "pipe:0",
    // Direct sound route: the page sends raw sound (no Opus step) on its own line; it is encoded to AAC once, here
    ...(P.direct && audioPort ? [...inQueue(P.bin, 1024), "-f", "f32le", "-ar", String(+o.directRate || 48000), "-ac", "2", "-itsoffset", String(Math.max(-0.5, Math.min(0.5, (+o.directMs || 0) / 1000))), "-i", "tcp://127.0.0.1:" + audioPort] : []),
    "-map", "0:v:0", "-map", P.direct && audioPort ? "1:a:0" : "0:a:0?", ...v,
    // a safety limiter just under full scale (-1 dB): sound below that is not touched, but a too-hot peak can't clip into distortion
    // (YouTube plays it as it comes; Facebook quietly tames loud peaks, which is why a hot mix can sound fine there and harsh on YouTube)
    // the browser's sound arrives with slightly uneven timing; YouTube plays tiny gaps and overlaps as crackle (Facebook quietly repairs them), so the timing is made even first
    ...["-af", [(P.o && P.o.audioSmooth === false) ? "" : (P.direct ? "aresample=48000:async=1:first_pts=0" : "aresample=48000:async=1000:first_pts=0"), (P.o && P.o.audioProtect === false) || !hasFilter(P.bin, "alimiter") ? "" : "alimiter=limit=0.89:attack=5:release=60:level=disabled"].filter(Boolean).join(",") || "anull"],
    ...aacArgs(P), "-ar", "48000", "-ac", String(P.ach),
    "-f", "mpegts", "-mpegts_flags", "+resend_headers", "-muxdelay", "0", "-muxpreload", "0", "-pes_payload_size", "0", "-pcr_period", "20", "-flush_packets", "1", "pipe:1"];   // pes_payload_size 0: each piece of sound in its own unit (see spliceStart)
  args.info = `${P.h}p: ${P.copy ? "passed through from the browser" : (HW_NAMES[P.encoder] || (P.encoder === "libopenh264" ? "processor (OpenH264)" : P.encoder === "h264_videotoolbox" ? "Apple encoder" : "processor (x264)"))}${P.engine === "lgpl" ? " · LGPL ffmpeg" : ""} · sound: ${P.direct ? "direct" : "standard"}, ${P.aac === "aac_mf" ? "Windows AAC encoder" : P.aac === "aac_at" ? "Apple AAC encoder" : "AAC"}`;
  return args;
}
// each destination copies the main stream, unless it asked for a smaller picture, a lower bitrate or other audio
/* ---------------- stream pre-flight ---------------- */
// the address only (no key): looks it up, opens a connection to it, and for rtmps checks the secure handshake. No video is sent.
function preflightDest(url) {
  return new Promise(done => {
    const m = /^(rtmps?):\/\/([^\/:]+)(?::(\d+))?/i.exec(url || "");
    if (!m) return done({ ok: false, error: "The address must start with rtmp:// or rtmps://" });
    const proto = m[1].toLowerCase(), host = m[2], port = +m[3] || (proto === "rtmps" ? 443 : 1935), out = { ok: false, host, port, proto, dns: null, tcp: null, tls: null };
    const t0 = Date.now(); let fin = false; const end = r => { if (!fin) { fin = true; done({ ...out, ...r }); } };
    require("dns").lookup(host, (err, addr) => {
      if (err) return end({ error: "The name " + host + " was not found. Check the spelling and the internet connection." });
      out.dns = Date.now() - t0; out.addr = addr; const t1 = Date.now();
      const sock = require("net").connect({ host: addr, port, timeout: 8000 });
      sock.on("timeout", () => { sock.destroy(); end({ error: "No answer from " + host + ":" + port + " (timed out). A firewall or the internet connection may be blocking it." }); });
      sock.on("error", e => end({ error: "Could not connect to " + host + ":" + port + " (" + (e.code || e.message) + ")." }));
      sock.on("connect", () => {
        out.tcp = Date.now() - t1;
        if (proto !== "rtmps") { sock.destroy(); return end({ ok: true }); }
        sock.destroy(); const t2 = Date.now();
        const ts = require("tls").connect({ host: addr, port, servername: host, timeout: 8000 }, () => { out.tls = Date.now() - t2; ts.destroy(); end({ ok: true }); });
        ts.on("timeout", () => { ts.destroy(); end({ error: "The secure connection to " + host + " timed out." }); });
        ts.on("error", e => end({ error: "The secure connection to " + host + " failed (" + (e.code || e.message) + "). Check the computer's date and time." }));
      });
    });
  });
}
// four seconds of busy test picture, encoded exactly as the stream would be, timed
async function preflightEnc(q) {
  const h = Math.max(240, Math.min(2160, +q.height || 720)), w = Math.round(h * 16 / 9 / 2) * 2, fps = +q.fps || 30, kb = Math.max(800, Math.min(60000, +q.kbps || 4000)), sec = 4;
  await detectHw().catch(() => {});
  const P = streamPlan({ videoKbps: kb, fps, height: h, encoder: ["auto", "hardware", "software"].includes(q.encoder) ? q.encoder : "auto", engine: q.engine });
  const name = HW_NAMES[P.encoder] || (P.encoder === "libopenh264" ? "processor (OpenH264)" : P.encoder === "h264_videotoolbox" ? "Apple encoder" : "processor (x264)");
  const hw = !!HW_NAMES[P.encoder] && P.encoder !== P.sw;
  return new Promise(done => {
    const args = ["-hide_banner", "-loglevel", "error", "-stats", "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=${fps}:duration=${sec}`, "-f", "lavfi", "-i", `sine=f=440:r=48000:d=${sec}`,
      ...encArgs(P.encoder, kb, fps, h, {}), ...aacOpts("aac", P.ak), "-f", "null", "-"];
    const t0 = Date.now(); let err = "", p;
    try { p = spawn(P.bin, args, { stdio: ["ignore", "ignore", "pipe"], ...NOWIN }); } catch (e) { return done({ ok: false, error: "couldn't start ffmpeg: " + e.message, encoder: name }); }
    const tm = setTimeout(() => { try { p.kill(); } catch {} done({ ok: false, error: "The test took longer than 40 seconds: this computer cannot encode " + h + "p at " + fps + " fps.", encoder: name, h, fps, slow: true }); }, 40000);
    p.stderr.on("data", d => { err = (err + d).slice(-800); });
    p.on("error", e => { clearTimeout(tm); done({ ok: false, error: e.code === "ENOENT" ? "ffmpeg (the program that encodes video and sound) was not found on this computer. Streaming and recording need it." : e.message, encoder: name }); });
    p.on("close", c => { clearTimeout(tm); const took = (Date.now() - t0) / 1000;
      if (c !== 0) return done({ ok: false, error: "The " + name + " could not start (" + (err.split("\n").filter(Boolean).pop() || "code " + c) + ").", encoder: name, hw });
      done({ ok: true, encoder: name, hw, h, fps, kbps: kb, took: +took.toFixed(2), speed: +(sec / took).toFixed(2) }); });
  });
}
/* the quality one platform is sent at, and whether it needs a picture of its own (lower than the stream: made by a shared copy) */
function sendPlan(P, out) {
  let th = out.h && out.h < P.h ? out.h : P.h;
  if (out.maxH && out.maxH < th) th = out.maxH;
  const kb = out.kbps ? Math.min(out.kbps, P.vb) : (th < P.h ? Math.min(P.vb, th >= 1080 ? 6000 : th >= 720 ? 4000 : 1500) : P.vb);
  const reV = !!(th < P.h || (out.kbps && out.kbps < P.vb * 0.95));
  return { th, kb, reV, key: th + "p@" + kb };
}
function senderArgs(P, out) {
  const { th, kb, reV } = sendPlan(P, out);
  const enc = P.encoder === P.sw || !hwEncoder ? P.sw : P.encoder;
  // fed by a shared copy (out.rend): the picture is already right, so it is only passed on
  const v = reV && !out.rend ? [...(th < P.h ? ["-vf", `scale=-2:${th}`] : []), ...encArgs(enc, kb, P.fps, th, P.o)] : ["-c:v", "copy"];
  const a = out.akbps && out.akbps !== P.ak ? ["-c:a", "aac", "-b:a", out.akbps + "k", "-ar", "48000"] : ["-c:a", "copy"];
  const srt = /^srt:\/\//i.test(out.url);
  return ["-hide_banner", "-loglevel", "info", "-stats_period", "1",
    "-fflags", "+genpts+discardcorrupt+nobuffer", "-flags", "low_delay", "-analyzeduration", "2500000", "-probesize", "2000000", "-f", "mpegts", "-i", "pipe:0",   // a new sender starts within a keyframe or so (not the default 5 s of looking)
    "-map", "0:v:0", "-map", "0:a:0?", ...v, ...a,
    ...(srt ? ["-f", "mpegts", "-mpegts_flags", "+resend_headers"] : ["-f", "flv", "-flvflags", "no_duration_filesize", "-flush_packets", "1", "-max_interleave_delta", "1000000"]),
    ...(!srt && netLocalAddr() ? ["-local_addr", netLocalAddr()] : []),   // internet backup: send through the connection that works
    out.url];
}
function normOutput(u) { return typeof u === "string" ? { id: u, url: u, maxH: 0 } : (u && typeof u === "object" ? { id: String(u.id || u.url), name: String(u.name || ""), url: u.url, maxH: +u.maxH || 0, h: +u.h || 0, kbps: +u.kbps || 0, akbps: +u.akbps || 0, hold: !!u.hold } : null); }
function validOutput(o) { const u = o && o.url; return typeof u === "string" && (/^rtmps?:\/\/[^\s]+$/i.test(u) || /^srt:\/\/[\w.\-\[\]:]+(\?[\w=&%.\-]*)?$/i.test(u) || (process.env.ALLOW_FILE_OUTPUT && /^[\w./-]+\.(flv|ts)$/.test(u))); }
const maskUrl = u => u.replace(/\/[^/]*$/, "/****");

/* A live session keeps going until the operator presses Stop:
 *  - each destination reconnects by itself, forever, and reports how healthy it is;
 *  - if the app's picture stops (window frozen, reloaded or closed), the destinations stay connected; when the app comes back it takes over again;
 *  - if the encoder itself stops, it is started again. */
const sjson = (s, o) => { if (s.ws && !s.ws.closed) s.ws.json(o); };
const TS_DUMP = !SEAL && process.env.TRMWO_TS_DUMP || "";   // tests only: the stream as the encoder hands it out, before the platforms
/* Nothing came from the encoder for more than a second (the app window was reloaded, the encoder started again, the computer froze): a platform that then falls
 * behind real time is not on a slow line. Its speed is measured afresh, with a new warm-up; without this, a reload while live lowered the quality and reconnected. */
const srcPause = (s, d) => { if (s.outAt && Date.now() - s.outAt > 1000) d.pauses = -1; if (d.pauses === (s.pauses || 0)) return; if (d.pauses !== undefined) { d.spA = null; d.slowCount = 0; } d.pauses = s.pauses || 0; };
/* the same when its picture is waiting for the copy this computer makes: that is a slow computer, not a slow line (rendTooSlow looks after it) */
const copyPause = (s, d) => { if (d.rend && s.rends && rendBehind(s, s.rends.get(d.rend)) > 3) { d.spA = null; d.slowCount = 0; } };
function fan(s, pk) {
  { const t = Date.now(); if (s.outAt && t - s.outAt > 1000) s.pauses = (s.pauses || 0) + 1; s.outAt = t; }
  s.outB = (s.outB || 0) + pk.length;   // how much the stream has made (see the health lines)
  if (TS_DUMP) try { fs.appendFileSync(TS_DUMP, pk); } catch {}
  // count picture and sound separately for the sound monitor (ffmpeg's MPEG-TS gives the 1st stream PID 0x100, the 2nd 0x101: the picture, then the sound)
  { const c = s.cnt || (s.cnt = { a: 0, v: 0, in: 0 }); for (let i = 0; i + 188 <= pk.length; i += 188) { const pid = ((pk[i + 1] & 0x1f) << 8) | pk[i + 2]; if (pid !== 0x101 && pid !== 0x100) continue;
    if (pid === 0x100 && pk[i + 1] & 0x40) { s.picN = (s.picN || 0) + 1; const v = pesTime(pk, i); if (v != null) s.srcV = v; }   // one more picture; how far the stream's own picture has got (see rendBehind)
    let o = 4; if (pk[i + 3] & 0x20) o += 1 + pk[i + 4]; if ((pk[i + 1] & 0x40) && o + 9 <= 188 && pk[i + o] === 0 && pk[i + o + 1] === 0 && pk[i + o + 2] === 1) o += 9 + pk[i + o + 8];   // only what the codec made: no packet or timing headers
    const n = Math.max(0, 188 - o); if (pid === 0x101) c.a += n; else c.v += n; } }
  if (s.tees) for (const r of s.tees) if (!r.ended && !r.stopping) feed(r, r.ff.stdin, pk, 16e6);   // recordings made from the stream
  const lim = Math.max(4e6, ((s.P && s.P.vb) || 4500) * 125 * 8 + 160 * 125 * 8);   // about 8 seconds of the stream waiting
  if (s.rends) for (const R of s.rends.values()) if (R.proc && !R.closed && !R.stopping) feed(R, R.proc.stdin, pk, lim, on => { if (on) { R.speed = R.speed || 0; copyWarn(s, R); } }, true);
  const snd = s.rends && s.rends.size ? pidOnly(pk, 0x101, true) : null; if (snd) sndRing(s, snd); else if (s.aRing && !(s.rends && s.rends.size)) s.aRing = null;
  for (const d of s.dests.values()) {
    if (snd && d.sndOn && ownSound(d) && d.proc && !d.closed && !d.swapping && d.proc.stdin.writableLength < lim * 1.5) sndWrite(d, snd);   // its sound, whatever its picture is doing
    if (d.sp) { spliceIn(s, d, "main", pk); continue; }   // a quality change on the same connection is waiting for its moment
    if (!d.proc || d.closed || d.swapping || d.rend) continue;   // a platform at a lower quality is fed by its shared copy (see rendFan)
    feed(d, d.proc.stdin, pk, lim, on => destLag(s, d, on), true);
  }
}
/* Where a full picture (keyframe) starts in a piece of the stream: ffmpeg marks the first MPEG-TS packet of each one ("random access").
   -1 when there is none in this piece. */
function keyAt(pk) {
  for (let i = 0; i + 188 <= pk.length; i += 188) { const pid = ((pk[i + 1] & 0x1f) << 8) | pk[i + 2];
    if (pid === 0x100 && (pk[i + 1] & 0x40) && (pk[i + 3] & 0x20) && pk[i + 4] > 0 && (pk[i + 5] & 0x40)) return i; }
  return -1;
}
/* Hands a piece of the stream to one receiver (a platform's sender, a shared copy or a recording). When the receiver falls too far behind
   (more than `lim` bytes waiting), it gets nothing until it has caught up, and then only from the next full picture: picking up in the
   middle of a picture garbles the picture and the sound until the next one. */
/* The sound of a piece of the stream, without the picture (what is kept going while a receiver that fell behind waits for its next full picture) */
function soundOf(pk) {
  const out = []; for (let i = 0; i + 188 <= pk.length; i += 188) { const pid = ((pk[i + 1] & 0x1f) << 8) | pk[i + 2]; if (pid !== 0x100) out.push(pk.subarray(i, i + 188)); }
  return out.length ? Buffer.concat(out) : null;
}
/* The sound that is really handed to one platform: is it unbroken? Every piece of AAC carries its time, so a missing piece shows as a jump in the
 * times ("hole") and a hold-up shows as more than a second without any ("stall"). Only looks, never changes anything. It does not judge the
 * sound itself (a crackle already in the mix is "unbroken" here): 0 holes and 0 stalls means nothing was lost or late up to that platform's sender. */
function sndWatch(t, b) {
  const now = Date.now(), S = t.so || (t.so = { pts: null, at: 0, holes: 0, stalls: 0, back: 0, last: "" });
  for (let i = 0; i + 188 <= b.length; i += 188) {
    if ((((b[i + 1] & 0x1f) << 8) | b[i + 2]) !== 0x101) continue;
    const v = pesTime(b, i); if (v == null) continue;
    if (S.pts != null) {
      const d = v - S.pts; if (d > 0 && d < 45000) S.step = S.step ? Math.min(S.step, d) : d;   // one piece's own length (90 kHz)
      if (d > Math.max(4500, (S.step || 1920) * 2.5) && d < 9e6) { S.holes++; S.last = new Date().toLocaleTimeString(); log(`Sound to ${t.name || t.id}: a hole of ${Math.round(d / 90)} ms (hole ${S.holes} on this connection)`); }
      else if (d <= 0) S.back++;
    }
    if (S.at) {   // (also across an encoder restart, where the times begin again: viewers hear that silence too)
      if (now - S.at > 1000) { S.stalls++; S.last = new Date().toLocaleTimeString(); log(`Sound to ${t.name || t.id}: held up for ${((now - S.at) / 1000).toFixed(1)} s (stall ${S.stalls} on this connection)`); }
    }
    S.pts = v; S.at = now;
  }
}
/* A platform at a lower quality gets its picture from the shared copy, but its sound straight from the stream. The sound used to travel through the
 * copy too, so whenever the computer was slow to make the copy the sound was held up with it, and the platform played that as crackle and breaks.
 * The copy keeps the stream's own times (-copyts), so picture and sound still fit together: a late picture is only a late picture.
 * The last seconds of sound are kept for the moment a platform changes over (see sndTake).
 * (Not with "Change quality without reconnecting": that needs picture and sound from the same copy, see spliceStart.) */
const ownSound = d => !!d.rend && !d.seam;
function pidOnly(pk, pid, keep) {   // only this stream's packets (keep) or everything but them
  const out = []; for (let i = 0; i + 188 <= pk.length; i += 188) if (((((pk[i + 1] & 0x1f) << 8) | pk[i + 2]) === pid) === keep) out.push(pk.subarray(i, i + 188));
  return out.length ? Buffer.concat(out) : null;
}
function sndRing(s, a) {   // the last 30 s of the stream's sound, piece by piece, with the time of each
  const L = s.aRing || (s.aRing = []);
  for (let i = 0; i + 188 <= a.length; i += 188) { const p = a.subarray(i, i + 188), v = a[i + 1] & 0x40 ? pesTime(a, i) : null;
    if (v != null) L.push({ v, p: [p] }); else if (L.length) L[L.length - 1].p.push(p); }
  const end = L.length ? L[L.length - 1].v : 0; while (L.length && (end - L[0].v > 2700000 || L[0].v > end)) L.shift();
}
/* When to change over. A platform opens its connection with the copy's own picture and sound, which come in step (ffmpeg refuses a connection that opens with
 * the sound ahead of the picture). Once it has been live for 3 s, its sound comes straight from the stream: from the next whole piece after the last one it got. */
function sndTake(s, d, pk) {
  if (d.sndOn || d.skip || d.cut || !d.live || Date.now() - (d.since || 0) < 3000 || !d.so || d.so.pts == null || !s.aRing) return false;
  for (let i = 0; i + 188 <= pk.length; i += 188) if ((((pk[i + 1] & 0x1f) << 8) | pk[i + 2]) === 0x101) return !!(pk[i + 1] & 0x40);   // the piece before this one is complete
  return false;
}
function sndWrite(d, b) { try { sndWatch(d, b); } catch {} d.proc.stdin.write(ccFix(d, b)); }
function feed(t, w, pk, lim, onLag, keepSound) {
  if (t.url && !t.sw) { const W = w; w = { get writableLength() { return W.writableLength; }, write: b => { try { sndWatch(t, b); } catch {} return W.write(b); } }; t.sw = true; try { return feed(t, w, pk, lim, onLag, keepSound); } finally { t.sw = false; } }   // a platform (not a recording or a copy)
  // falling behind: carry on up to just before the next full picture, then stop. ffmpeg writes each picture and each piece of sound in
  // one go, so nothing is left half-sent there (a cut in the middle of a picture leaves one garbled picture).
  if (t.cut) {
    if (t.seam || t.rend) { const W = w; w = { get writableLength() { return W.writableLength; }, write: b => W.write(ccFix(t, b)) }; }
    const k = keyAt(pk), late = Date.now() - t.cutAt > 6000;
    if (k < 0 && !late) { w.write(pk); return; }
    if (k > 0) w.write(pk.subarray(0, k));
    t.cut = false; t.skip = true; t.okAt = 0;
    if (keepSound) { const a = soundOf(k > 0 ? pk.subarray(k) : pk); if (a) w.write(a); }   // the picture waits for its next full picture; the sound never stops
    return;
  }
  if (t.seam || t.rend) { const W = w; w = { get writableLength() { return W.writableLength; }, write: b => W.write(ccFix(t, b)) }; }   // see ccFix
  if (t.skip) {   // "start": a receiver that has just started; true: one that fell behind
    // a receiver that fell behind keeps getting the sound (never the picture) until it has caught up: a gap in the picture is a freeze, a gap in the sound is a crackle.
    // (Only while it is not hopelessly behind: if even the sound piles up, nothing is sent.)
    const snd = keepSound && t.skip !== "start" && w.writableLength < lim * 1.5 ? () => { const a = soundOf(pk); if (a) w.write(a); } : () => {};
    if (w.writableLength > lim / 4) { t.okAt = 0; snd(); return; }
    const now = Date.now(); t.okAt = t.okAt || now;
    let k = keyAt(pk);
    if (k < 0 && now - t.okAt < (t.rend && t.skip === "start" ? 60000 : 6000)) { snd(); return; }   // no full picture within 6 s (an encoder that rarely makes them): carry on anyway. (A copy makes one every 2 s of picture, but a slow copy takes longer over it; a connection that opens without one fails.)
    if (k < 0) k = 0;
    const was = t.skip; t.skip = false; t.okAt = 0; if (onLag && was !== "start") onLag(false);
    if (k && keepSound && was !== "start") { const a = soundOf(pk.subarray(0, k)); if (a) w.write(a); }
    w.write(k ? pk.subarray(k) : pk); return;
  }
  if (w.writableLength > lim) { t.cut = true; t.cutAt = Date.now(); t.lagCount = (t.lagCount || 0) + 1; if (onLag) onLag(true); feed(t, w, pk, lim, onLag, keepSound); return; }
  w.write(pk);
}

/* ---------------- changing a platform's quality without reconnecting (an option: "Change quality without reconnecting") ----------------
 * A platform's sender only passes the picture on, so instead of starting it again (a short pause for viewers each time), it can be
 * handed the other quality on the same connection. Both qualities carry the same sound and the same timestamps (the copy keeps them:
 * -copyts). At a full picture of the new quality (time tk), RS sends the old quality up to just before tk and the new one from tk on, so
 * pictures and sound carry on with no gap and no overlap (each piece of sound is its own small unit: -pes_payload_size 0). While waiting
 * for that moment (a second or two) both are held back. The stream's packet counters are kept running across the change (ccFix). If it
 * can't be done within 10 s, the platform reconnects at the new quality, as before. */
// the time (90 kHz) a piece of the stream starts at (its DTS, else its PTS); null when this packet doesn't start one
function pesTime(pk, i) {
  if (!(pk[i + 1] & 0x40) || !(pk[i + 3] & 0x10)) return null;
  let o = i + 4; if (pk[i + 3] & 0x20) o += 1 + pk[i + 4];
  if (o + 14 > i + 188 || pk[o] !== 0 || pk[o + 1] !== 0 || pk[o + 2] !== 1) return null;
  const f = pk[o + 7] >> 6, rd = p => ((pk[p] >> 1) & 7) * 1073741824 + pk[p + 1] * 4194304 + (pk[p + 2] >> 1) * 32768 + pk[p + 3] * 128 + (pk[p + 4] >> 1);
  if (f === 3 && o + 19 <= i + 188) return rd(o + 14);
  return f >= 2 ? rd(o + 9) : null;
}
// packet counters carried on for one receiver (a platform's sender sees one unbroken stream); also notes the last picture time sent
function ccFix(t, pk) {
  const b = Buffer.from(pk), cc = t.cc || (t.cc = {});
  for (let i = 0; i + 188 <= b.length; i += 188) {
    const pid = ((b[i + 1] & 0x1f) << 8) | b[i + 2];
    if (pid === 0x100 && (b[i + 1] & 0x40)) { const v = pesTime(b, i); if (v != null) t.lastV = v; }
    if (!(b[i + 3] & 0x10)) continue;
    const n = cc[pid] == null ? (b[i + 3] & 15) : (cc[pid] + 1) & 15; cc[pid] = n; b[i + 3] = (b[i + 3] & 0xf0) | n;
  }
  return b;
}
function spliceStart(s, d, out) {
  const pl = sendPlan(s.P, out), to = pl.reV ? pl.key : "main", from = d.rend || "main";
  if (to === from) { spliceDone(s, d, out); return; }
  d.sp = { to, out, pl, old: [], neu: [], tk: null, oldMax: -1, at: Date.now() };
  if (to !== "main") rendJoin(s, d, pl);   // the new quality's copy feeds it as well, while the old one still does
  d.sp.timer = setTimeout(() => spliceGiveUp(s, d, "the new quality didn't reach a full picture in time"), 10000);
}
function spliceIn(s, d, src, pk) {   // a piece of the stream while a quality change waits for its moment
  const sp = d.sp; if (!sp || !d.proc || d.closed) return;
  const from = d.rend || "main";
  if (src === from) {
    // until the new quality is up and running (its first full picture), the old one goes out as normal: the hold is kept short
    if (!sp.warm) { try { sndWatch(d, pk); d.proc.stdin.write(ccFix(d, pk)); } catch {} return; }
    sp.old.push(pk);
    for (let i = 0; i + 188 <= pk.length; i += 188) if ((((pk[i + 1] & 0x1f) << 8) | pk[i + 2]) === 0x100) { const v = pesTime(pk, i); if (v != null && v > sp.oldMax) sp.oldMax = v; }
  } else if (src === sp.to) {
    if (sp.tk == null) {   // waiting for a full picture of the new quality later than anything already sent
      const k = keyAt(pk); if (k < 0) return;
      if (!sp.warm) { sp.warm = true; sp.holdAt = Date.now(); }   // the new quality runs: from now on the old one is held back
      const v = pesTime(pk, k); if (v == null || (d.lastV != null && v <= d.lastV)) return;
      sp.tk = v; sp.neu.push(pk.subarray(k));
    } else sp.neu.push(pk);
  } else return;
  if (sp.tk != null && sp.oldMax >= sp.tk) spliceFinish(s, d);   // the old quality has passed tk: everything it has before tk is here
}
// the packets of some pieces of the stream that start before tk (below) or at/after it; continuation packets go with their piece
function splicePick(chunks, tk, below) {
  const out = [], on = { 0x100: below, 0x101: below }; let started = below;
  for (const c of chunks) for (let i = 0; i + 188 <= c.length; i += 188) {
    const pid = ((c[i + 1] & 0x1f) << 8) | c[i + 2];
    if (pid === 0x100 || pid === 0x101) { if (c[i + 1] & 0x40) { const v = pesTime(c, i); if (v != null) on[pid] = below ? v < tk : v >= tk; } if (on[pid]) { out.push(c.subarray(i, i + 188)); if (pid === 0x100) started = true; } }
    else if (started) out.push(c.subarray(i, i + 188));   // tables and timing packets: the new quality's only once its first picture is in
  }
  return Buffer.concat(out);
}
function spliceFinish(s, d) {
  const sp = d.sp; clearTimeout(sp.timer); d.sp = null;
  const buf = Buffer.concat([splicePick(sp.old, sp.tk, true), splicePick(sp.neu, sp.tk, false)]);
  const fromKey = d.rend; d.rend = sp.to === "main" ? null : sp.to; d.skip = false;
  if (fromKey) { const R = s.rends && s.rends.get(fromKey); if (R && R.subs.delete(d) && !R.subs.size) { clearTimeout(R.idle); R.idle = setTimeout(() => { if (!R.subs.size) rendStop(s, R); }, 8000); } }
  try { sndWatch(d, buf); d.proc.stdin.write(ccFix(d, buf)); } catch {}
  spliceDone(s, d, sp.out);
  log(`${d.name || d.id}: changed to ${sp.pl.th}p at ${(sp.pl.kb / 1000).toFixed(1)} Mbps without reconnecting (${((Date.now() - sp.at) / 1000).toFixed(1)} s to line up, held back ${((Date.now() - (sp.holdAt || sp.at)) / 1000).toFixed(1)} s)`);
}
function spliceDone(s, d, out) { d.h = out.h; d.kbps = out.kbps; d.expected = (out.kbps || s.P.vb) + (out.akbps || s.P.ak); d.next = null; d.swapping = false; }
function spliceGiveUp(s, d, why) {
  const sp = d.sp; if (!sp) return; d.sp = null;
  if (sp.to !== "main" && sp.to !== d.rend) { const R = s.rends && s.rends.get(sp.to); if (R) { R.subs.delete(d); if (!R.subs.size) rendStop(s, R); } }
  if (d.proc && !d.closed) { try { const old = Buffer.concat(sp.old); sndWatch(d, old); d.proc.stdin.write(ccFix(d, old)); } catch {} }   // what was held back still goes
  log(`${d.name || d.id}: couldn't change quality on the same connection (${why}); reconnecting at the new quality instead`);
  d.next = { ...sp.out }; d.swapping = true;
  if (d.proc && !d.closed) { const old = d.proc; try { old.stdin.end(); } catch {} setTimeout(() => { if (!d.closed) try { old.kill("SIGKILL"); } catch {} }, 2500); } else aqSwap(s, d);
}
/* ---------------- shared lower-quality copies ----------------
 * A platform sent at a lower quality than the stream (lowered by automatic quality, or set lower by the operator) needs its own picture:
 * smaller and at a lower bitrate. Platforms at the same quality share one copy, made once, so lowering YouTube and Facebook together
 * costs one encode instead of two. Where there is a graphics card, the picture is unpacked on it (-hwaccel auto, which falls back to
 * the processor by itself), so lowering a platform takes very little from the processor. */
function rendJoin(s, d, pl) {
  const rs = s.rends || (s.rends = new Map()); let R = rs.get(pl.key);
  if (!R) { R = { key: pl.key, th: pl.th, kb: pl.kb, subs: new Set(), proc: null, closed: true, slow: 0 }; rs.set(pl.key, R); }
  clearTimeout(R.idle); R.subs.add(d);
  if (!R.proc || R.closed) rendStart(s, R);
  else log(`${d.name || d.id} shares the ${R.th}p copy (now for ${rendNames(s, R)})`);
}
function rendLeave(s, d) {
  const R = d.rend && s.rends && s.rends.get(d.rend); if (!R || !R.subs.delete(d)) return;
  if (!R.subs.size) { clearTimeout(R.idle); R.idle = setTimeout(() => { if (!R.subs.size) rendStop(s, R); }, 8000); }   // kept for a moment: a platform reconnecting comes back to it
}
function rendStop(s, R) {
  R.stopping = true; clearTimeout(R.idle); if (s.rends && s.rends.get(R.key) === R) s.rends.delete(R.key);
  if (R.proc && !R.closed) { try { R.proc.stdin.end(); } catch {} setTimeout(() => { if (!R.closed) try { R.proc.kill("SIGKILL"); } catch {} }, 3000); }
}
function rendArgs(P, R) {
  const enc = P.encoder === P.sw || !hwEncoder ? P.sw : P.encoder;
  return ["-hide_banner", "-loglevel", "info", "-stats_period", "1", "-copyts", ...(hwEncoder ? ["-hwaccel", "auto"] : []),   // -copyts: the same timestamps as the stream (see spliceStart)
    "-fflags", "+genpts+discardcorrupt+nobuffer", "-flags", "low_delay", "-analyzeduration", "2500000", "-probesize", "2000000", "-f", "mpegts", "-i", "pipe:0",
    "-map", "0:v:0", "-map", "0:a:0?", ...(R.th < P.h ? ["-vf", `scale=-2:${R.th}`] : []), ...encArgs(enc, R.kb, P.fps, R.th, P.o), "-c:a", "copy",
    "-f", "mpegts", "-mpegts_flags", "+resend_headers", "-muxdelay", "0", "-muxpreload", "0", "-pes_payload_size", "0", "-flush_packets", "1", "pipe:1"];
}
/* ffmpeg's "speed=" is an average since it started, and it includes the wait for the first full picture: a new sender or copy always
 * reads about 0.67x for its first half minute although nothing is slow. The real speed is how far the output time moved against the
 * clock between two reports. Returns it once a 4 s window has passed, and nothing during the first 12 s (warm-up). */
function liveSpeed(o, line) {
  const m = line.match(/time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/); if (!m) return null;
  const t = Date.now(), media = +m[1] * 3600 + +m[2] * 60 + +m[3];
  if (!o.spA) { o.spA = { t, media, t0: t }; return null; }
  if (t - o.spA.t0 < 12000) { o.spA.t = t; o.spA.media = media; return null; }
  if (t - o.spA.t < 4000) return null;
  const v = (media - o.spA.media) / ((t - o.spA.t) / 1000); o.spA.t = t; o.spA.media = media;
  return v >= 0 ? v : null;
}
// per destination: how many seconds of stream are waiting to be sent (a growing queue = that line is the slow one), and what it sends
function destQueues(s) {
  const L = [...s.dests.values()].filter(d => d && !d.stopping).map(d => {
    const q = d.proc && !d.closed && d.expected ? d.proc.stdin.writableLength / (d.expected * 125) : 0, lv = d.aq && d.aq.level ? ` (lowered, step ${d.aq.level})` : "";
    return `${d.name || d.id} ${d.state === "live" ? "live" : d.state}${lv}, ${q.toFixed(1)} s waiting${d.out ? ", " + (d.out / 1000).toFixed(1) + " Mbps out" : ""}${d.so ? `, sound ${d.so.holes} holes ${d.so.stalls} stalls` : ""}`;
  });
  return L.length ? " | destinations: " + L.join("; ") : "";
}
const rendNames = (s, R) => [...R.subs].map(d => d.name || d.id).join(" + ");
function rendStart(s, R) {
  if (s.ended || R.stopping) return;
  let p; try { p = spawn(s.P.bin || FFMPEG, rendArgs(s.P, R), { stdio: ["pipe", "pipe", "pipe"], ...NOWIN }); } catch (e) { log(`Couldn't start the ${R.th}p copy: ${e.message}`); return; }
  R.proc = p; R.closed = false; R.skip = "start"; R.cut = false; R.okAt = 0; R.carry = null; R.slow = 0; R.slowAt = 0; R.behindAt = 0; R.inV = s.srcV; R.outV = null; R.spA = null; R.speed = 0;
  trackProc(p, `Lower-quality copy (${R.th}p)`);
  log(`Making one ${R.th}p copy at ${(R.kb / 1000).toFixed(1)} Mbps for ${rendNames(s, R)}${hwEncoder ? " (the picture is unpacked on the graphics card where possible)" : ""}`);
  p.stdin.on("error", () => {}); p.on("error", () => {});
  p.stdout.on("data", c => { if (R.proc !== p) return; const pk = tsAligned(R, "carry", c); if (pk) rendFan(s, R, pk); });
  p.stderr.setEncoding("utf8"); const tail = [];
  p.stderr.on("data", ch => { for (const line of ch.split(/\r|\n/)) { if (!line.trim()) continue;
    const sp = line.match(/speed=\s*([\d.]+)x/); if (sp) { const v = liveSpeed(R, line); if (v != null && R.proc === p) { R.speed = v; R.slow = v < 0.9 ? R.slow + 1 : 0; R.slowAt = v < 0.9 ? R.slowAt || Date.now() : 0; if (R.slow === 3) copyWarn(s, R); } continue; }
    if (/^\s*(frame=|size=)/.test(line)) continue; tail.push(line); if (tail.length > 12) tail.shift(); } });
  p.on("close", code => { if (R.proc !== p) return; R.closed = true; if (R.stopping || s.ended || !R.subs.size) return;
    log(`The ${R.th}p copy stopped (${tail.filter(l => /error|fail|invalid/i.test(l)).slice(-1)[0] || "code " + code}); starting it again`); setTimeout(() => { if (R.proc === p) rendStart(s, R); }, 1000); });
}
/* How many seconds a copy's picture is behind the stream's own (both carry the same times). Ordinarily about one. */
function rendBehind(s, R) { if (!R || R.closed || s.srcV == null) return 0; const from = R.outV == null ? R.inV : R.outV; if (from == null) { R.inV = s.srcV; return 0; } const v = (s.srcV - from) / 90000; return v > 0 && v < 3600 ? v : 0; }
/* A copy that stays too slow for a whole minute: the platforms it feeds are lowered a step (a lighter copy). Their sound does not wait for it, so
 * nothing else would show that the picture is stuck. A shorter hold-up (another program starting) lowers nothing: a change means reconnecting. */
const rendTooSlow = (s, d) => { const R = d.rend && s.rends && s.rends.get(d.rend); if (!R) return false;
  if (rendBehind(s, R) > 3) R.behindAt = R.behindAt || Date.now(); else R.behindAt = 0;   // (also a copy that has stopped altogether, which reports no speed at all)
  return !!((R.slowAt && Date.now() - R.slowAt > 60000) || (R.behindAt && Date.now() - R.behindAt > 60000)); };
/* The stream's encoder starts again (the app window was reloaded, or the encoder stopped): its times begin at zero again. A copy keeps the times it
 * gets, and would throw every picture away until the old time is reached again: after an hour live, that platform stood still for an hour.
 * So each copy starts again as well, and its platforms carry on, on the same connection, from the new copy's first full picture and the sound that goes with it. */
function rendsReset(s) {
  s.aRing = null; s.srcV = null; if (!s.rends || !s.rends.size) return;
  for (const d of s.dests.values()) { if (d.sp) spliceGiveUp(s, d, "the stream's encoder started again"); if (d.rend) { d.sndOn = false; d.skip = "start"; d.cut = false; d.okAt = 0; if (d.so) d.so.pts = null; } }
  for (const R of [...s.rends.values()]) { const old = R.proc; if (R.stopping || !old) continue; R.proc = null; try { old.stdin.end(); } catch {} try { old.kill("SIGKILL"); } catch {} if (R.subs.size) rendStart(s, R); else s.rends.delete(R.key); }
}
function rendFan(s, R, pk) {
  const lim = Math.max(2e6, (R.kb + 160) * 125 * 8);   // about 8 seconds of this copy waiting
  let pic;   // the copy's picture (and tables) without its sound
  for (let i = 0; i + 188 <= pk.length; i += 188) if (pk[i + 1] & 0x40 && (((pk[i + 1] & 0x1f) << 8) | pk[i + 2]) === 0x100) { const v = pesTime(pk, i); if (v != null) R.outV = v; }
  for (const d of R.subs) {
    if (d.sp) { spliceIn(s, d, R.key, pk); continue; } if (!d.proc || d.closed || d.swapping || d.rend !== R.key) continue;
    if (!ownSound(d)) { feed(d, d.proc.stdin, pk, lim, on => destLag(s, d, on), true); continue; }
    const lag = on => destLag(s, d, on);
    if (!d.sndOn && !sndTake(s, d, pk)) { feed(d, d.proc.stdin, pk, lim, lag, true); continue; }
    if (pic === undefined) pic = pidOnly(pk, 0x101, false); if (pic) feed(d, d.proc.stdin, pic, lim, lag, false);
    if (!d.sndOn) { d.sndOn = true; const from = d.so.pts, L = s.aRing.filter(x => x.v > from).flatMap(x => x.p); if (L.length) sndWrite(d, Buffer.concat(L)); }
  }
}
/* the computer can't make a lower-quality copy in real time: say so plainly (once a minute at most) */
function copyWarn(s, R) {
  const now = Date.now(); if (now - (R.warnedAt || 0) < 60000) return; R.warnedAt = now;
  const msg = `The computer can't make the ${R.th}p copy for ${rendNames(s, R)} fast enough${R.speed ? " (" + R.speed.toFixed(2) + "× real time)" : ""}. Close other programs, or lower ${R.subs.size > 1 ? "them" : "it"} further.`;
  log(msg); sjson(s, { type: "log", level: "warn", message: msg, cause: "computer" });
}
function destLag(s, d, on) {
  d.lagged = on; destHealth(s, d);
  if (on) log(`${d.name || "Destination"}: the internet can't keep up with this quality; it skips ahead to the next full picture once it has caught up`);
  else log(`${d.name || "Destination"}: caught up again, carrying on from a full picture`);
}
function tsAligned(s, key, chunk) {   // keep whole 188-byte MPEG-TS packets per source
  const b = s[key] && s[key].length ? Buffer.concat([s[key], chunk]) : chunk, n = b.length - (b.length % 188);
  s[key] = b.subarray(n); return n ? b.subarray(0, n) : null;
}
function startEncoder(s) {
  const gen = (s.encGen || 0) + 1; s.encGen = gen;
  let ff;
  s.aQ = []; s.aWait = !!(s.o.direct && s.aPort); s.aSock = null; s.encT0 = Date.now();
  try { ff = spawn(streamPlan(s.o).bin, buildArgs(s.o, s.aPort), { stdio: ["pipe", "pipe", "pipe"], ...NOWIN }); }
  catch (e) { sjson(s, { type: "log", level: "warn", message: "Could not start the encoder: " + e.message }); return null; }
  if (gen > 1) rendsReset(s);
  s.enc = ff; s.encCarry = null; s.encTail = []; trackProc(ff, "Stream encoder");
  ff.on("error", e => sjson(s, { type: "error", message: e.code === "ENOENT" ? "ffmpeg is not installed. Install it, or put ffmpeg.exe in the same folder as this helper." : "ffmpeg error: " + e.message }));
  ff.stdin.on("error", () => {});
  ff.stdout.on("data", chunk => {
    if (s.enc && s.enc !== ff) return;   // the last words of an encoder that has been replaced
    const pk = tsAligned(s, "encCarry", chunk); if (!pk) return;
    if (s.source === "app") fan(s, pk);
  });
  let lastStats = 0, slow = 0;
  // a plain-words health line in helper.log every 30 s while streaming, so a freeze explains itself afterwards
  const P = streamPlan(s.o), hs = { fps: 0, speed: 0, kbps: 0, drop: 0, frame: 0, dup: 0, ring: [], half: null, cap: 1 }; let cpuPrev = null, gapNoted = false;
  // how many NEW pictures a second the app really gives (an encoder with a fixed rate repeats the last picture to fill in; repeats don't count)
  const picNow = () => ({ at: Date.now(), n: (s.picN || 0) - hs.dup, b: s.outB || 0 }), picWant = k => Math.round(P.fps * k), picSay = r => r.toFixed(r < 10 ? 1 : 0);
  const cpuNow = () => { const c = os.cpus() || [], t = c.reduce((a, x) => a + Object.values(x.times).reduce((m, v) => m + v, 0), 0), i = c.reduce((a, x) => a + x.times.idle, 0); const r = cpuPrev && t > cpuPrev.t ? Math.round(100 * (1 - (i - cpuPrev.i) / (t - cpuPrev.t))) : null; cpuPrev = { t, i }; return r; };
  cpuNow();
  const healthTimer = setInterval(() => {
    const gap = s.lastData ? (Date.now() - s.lastData) / 1000 : 0, cpu = cpuNow(), h = hs.half, c = picNow(), secs = h ? (c.at - h.at) / 1000 : 0;   // since the last of these lines
    const pics = secs ? (c.n - h.n) / secs : null, mbps = secs ? (c.b - h.b) * 8 / secs / 1e6 : null, want = picWant(hs.cap);   // (hs.cap: the lowest rate RS itself asked for in this time)
    if (h) hs.half = c; hs.cap = capReal(s);
    log(`Stream health: ${P.h}p${P.fps} ${P.copy ? "(passed through)" : "(" + (HW_NAMES[P.encoder] || P.encoder) + ")"} | sending ${mbps == null ? "" : mbps.toFixed(1) + " Mbps in this half minute, "}${(hs.kbps / 1000).toFixed(1)} Mbps on average (set ${(P.vb / 1000).toFixed(1)}) | encoder ${hs.fps} fps, speed ${hs.speed}x, dropped ${hs.drop} | picture from the app: ${gap >= 2 ? "STOPPED for " + gap.toFixed(0) + " s" : pics == null ? "just started" : pics < want * 0.7 ? `ONLY ${picSay(pics)} a second (${want} expected)` : picSay(pics) + " a second"} | computer CPU ${cpu == null ? "?" : cpu + "%"}${s.mixer && !s.mixer.dead ? ` | mixer sound: ${s.mixer.ok ? `lock ${s.mixer.ms > 0 ? "+" : ""}${s.mixer.ms} ms, ${s.mixer.ppm > 0 ? "+" : ""}${s.mixer.ppm} ppm` : "not started yet"}` : s.mixer ? " | mixer sound: NOT in use (the app's own sound is on the stream)" : ""}${s.brake && s.brake.n ? ` | fewer pictures for a full line: ${s.brake.n} times, ${Math.round((s.brake.ms + (s.brake.level ? Date.now() - s.brake.t0 : 0)) / 1000)} s in all` : ""}${destQueues(s)}`);
  }, 30000);
  const gapTimer = setInterval(() => { const gap = s.lastData ? (Date.now() - s.lastData) / 1000 : 0; if (gap > 2 && !gapNoted) { gapNoted = true; log(`Stream health: the app stopped sending its picture ${gap.toFixed(0)} s ago (CPU ${cpuNow() ?? "?"}%, encoder speed ${hs.speed}x). This is the freeze: the app's window or computer was too busy to draw and encode.`); } else if (gap < 1) gapNoted = false; }, 1000);
  /* The picture has become slow (under half of what it should be, over the last 5 s) without stopping: said at once, in the log and in the app. The sound
     goes out in step with the picture, so a slow picture also makes the sound leave in lumps. */
  const picSlow = () => { const q = hs.ring, c = picNow(); if (!c.n) return; if (!hs.half) hs.half = c; c.cap = capReal(s); hs.cap = Math.min(hs.cap, c.cap); q.push(c); if (q.length > 7) q.shift();
    const secs = (c.at - q[0].at) / 1000, r = secs > 4 ? (c.n - q[0].n) / secs : null, want = picWant(Math.min(...q.map(x => x.cap))); if (r == null || c.at - s.encT0 < 12000 || s.stopping) return;
    if (!hs.low && r < want * 0.5 && Date.now() - (s.lastData || 0) < 2000) { hs.low = true; const message = `The app is giving only ${picSay(r)} pictures a second instead of ${want}, and the sound waits for the picture. Keep the Revival Studio window open in front, and close other heavy programs.`; log("Stream health: " + message); sjson(s, { type: "log", level: "warn", message, cause: "picture" }); }
    else if (hs.low && r > want * 0.8) { hs.low = false; const message = `The app's picture is back to ${picSay(r)} a second.`; log("Stream health: " + message); sjson(s, { type: "log", level: "info", message, cause: "picture" }); } };
  ff.on("close", () => { clearInterval(healthTimer); clearInterval(gapTimer); });
  ff.stderr.setEncoding("utf8");
  ff.stderr.on("data", chunk => {
    for (const line of chunk.split(/\r|\n/)) {
      if (!line.trim()) continue;
      const m = line.match(/time=\s*(-?[\d:.]+).*?speed=\s*([\d.]+)/);
      if (m) { const t = Date.now(); if (t - lastStats > 900) { lastStats = t; const f = line.match(/frame=\s*(\d+).*?fps=\s*([\d.]+)/), b = line.match(/bitrate=\s*([\d.]+)/);
          slow = +m[2] < 0.93 ? slow + 1 : 0; if (s.enc === ff) { pressTick(s, +m[2]); brakeTick(s); picSlow(); }
          { const d = line.match(/drop=\s*(\d+)/); hs.fps = f ? +f[2] : hs.fps; hs.frame = f ? +f[1] : hs.frame; hs.kbps = b ? +b[1] : hs.kbps; hs.speed = m[2]; if (d) hs.drop = +d[1]; const u = line.match(/dup=\s*(\d+)/); if (u) hs.dup = +u[1]; }
          { const z = line.match(/size=\s*(\d+)\s*[kK]i?B/); if (z) { const kB = +z[1]; if (hs.szAt && t > hs.szAt && kB >= hs.sz) hs.out = Math.round((kB - hs.sz) * 8.192 / ((t - hs.szAt) / 1000)); hs.sz = kB; hs.szAt = t; } }   // what actually goes out (picture + sound), over the last second
          sjson(s, { type: "stats", frame: f ? +f[1] : null, fps: f ? +f[2] : null, time: m[1], kbps: b ? +b[1] : 0, out: hs.out || 0, speed: m[2] }); } continue; }
      if (/^\s*(frame=|size=)/.test(line)) continue;
      s.encTail.push(line); if (s.encTail.length > 30) s.encTail.shift();
    }
  });
  if (process.platform === "win32") { try { os.setPriority(ff.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch {} }   // the stream encoder is served before everything else
  ff.on("close", code => {
    if (s.encGen !== gen) return;                     // an older encoder that was replaced
    s.enc = null;
    { const pl = streamPlan(s.o);   // a graphics-card encoder that stops is replaced by the processor encoder, so the stream does not loop on it forever
      if (code !== 0 && !s.stopping && !s.ended && !pl.copy && pl.encoder !== pl.sw && s.o.encoder !== "software") { s.o.encoder = "software"; log("The graphics-card encoder (" + pl.encoder + ") stopped; the processor encoder is used from now on"); } }
    if (code !== 0 && streamPlan(s.o).aac !== "aac" && Date.now() - s.encT0 < 15000) { aacMf.set(streamPlan(s.o).bin, false); log("This computer's own AAC encoder didn't work here, so the standard AAC encoder is used instead"); }
    if (s.stopping || s.ended) { finishSession(s); return; }
    // the encoder stopped by itself: it restarts with the app's next data
    // an encoder that fails within 5 s is not started again at once for every picture the app sends (that spawned hundreds a second and froze this
    // program, so the app restarted itself): wait 0, 0, then 0.5 s, 1 s, 2 s ... up to 10 s between tries; the log says why, with ffmpeg's own words
    s.encFails = code !== 0 && Date.now() - s.encT0 < 5000 ? (s.encFails || 0) + 1 : 0;
    s.encWait = Date.now() + (s.encFails > 2 ? Math.min(10000, 250 * 2 ** (s.encFails - 2)) : 0);
    if (code !== 0 && (s.encFails <= 3 || (s.encFails & (s.encFails - 1)) === 0)) log("The encoder stopped (" + (s.encTail.slice(-6).join(" · ") || "code " + code) + ")" + (s.encFails > 2 ? "; failed " + s.encFails + " times in a row, waiting before the next try" : "; starting it again"));
    s.restartHeader = true;
  });
  return ff;
}

/* ---------------- the native engine (rs-engine): cameras, sound, program, encoding and sending in one native program ----------------
 * Used when the app's "Native engine" switch is on. The app sends commands (inputs, cuts, sound, overlays); the engine does the work.
 * A stream through the engine keeps going if the app window closes or reloads: the engine has the cameras and the sound itself. */
const ENGINE = require("./engine-link").createEngineLink({ root: ROOT, log: m => log(m), stateFile: path.join(DATA_DIR, "engine.json") });
process.on("exit", () => { try { ENGINE.kill(); } catch {} });
const ENGINE_CMDS = new Set(["devices", "program.size", "input.add", "input.remove", "input.look", "lut.put", "inputs", "sound.add", "sound.remove", "sound.set", "sound.fx", "sound.master", "levels",
  "cut", "transition", "preview.set", "ftb", "overlay.show", "overlay.clear", "record.start", "record.stop", "keyframe", "ndi.out", "preview", "stats", "encoders", "stream.config", "preroll", "screen.set"]);
let native = null;   // the stream going out through the engine: { ws, o, started, dests: Map, unsub }
const NATIVE_STATE = { connecting: "connecting", live: "live", reconnecting: "retrying", error: "error", ended: "stopped", starting: "connecting" };
function nativeSend(m) { if (native && native.ws && !native.ws.closed) native.ws.json(m); }
async function nativeDestStart(o) {
  const f = await vaultFill(normOutput(o));
  if (!f) return;
  if (f.vaultMiss) { nativeSend({ type: "dest", id: f.id, state: "error", message: `The saved stream key for ${f.name || f.id} can't be opened on this computer. Paste it again in Stream settings.` }); return; }
  if (!validOutput(f)) { nativeSend({ type: "dest", id: f.id, state: "error", message: "The server address should start with rtmp://, rtmps:// or srt://" }); return; }
  native.dests.set(f.id, { state: "connecting", name: f.name });
  nativeSend({ type: "dest", id: f.id, state: "connecting" });
  const r = await ENGINE.cmd({ cmd: "dest.start", output: { id: f.id, name: f.name || f.id, url: f.url, h: f.h || f.maxH || 0, kbps: f.kbps || 0, akbps: f.akbps || 0 } });
  if (!r.ok) { native.dests.set(f.id, { state: "error", name: f.name }); nativeSend({ type: "dest", id: f.id, state: "error", message: r.error || "the engine couldn't start it" }); }
  else if (!native.info) { native.info = `${r.w}x${r.h} ${r.kbps} kbps · ${r.hw ? r.hw : r.encoder === "libx264" ? "processor (x264)" : r.encoder} · native engine`; nativeSend({ type: "info", message: native.info, enc: r.hw ? "hardware" : "software" }); }
}
/* Step down in the native engine. When the engine keeps skipping ahead for a destination (its line can't carry the quality), that
 * destination is restarted one step lighter (720p, then 480p), like the helper's own automatic quality; it is not raised again by itself. */
function nativeAq(outs) {
  if (!native || (native.o && native.o.autoQuality === false)) return;
  const now = Date.now(); native.sk = native.sk || new Map();
  for (const x of outs || []) {
    if (x.record || !x.id) continue;
    const t = native.sk.get(x.id) || { n: x.skips || 0, hits: [], at: 0, lv: 0 };
    if ((x.skips || 0) > t.n) for (let i = t.n; i < (x.skips || 0); i++) t.hits.push(now);
    t.n = x.skips || 0; t.hits = t.hits.filter(h => now - h < 20000); native.sk.set(x.id, t);
    const d = native.dests.get(x.id); if (!d || !d.out || d.stepping || t.lv >= 2 || t.hits.length < 4 || now - t.at < 15000 || now - native.started < 8000) continue;
    const o = normOutput(d.out); if (o && o.hold) continue;
    t.baseKb = t.baseKb || +o.kbps || +(native.o && native.o.videoKbps) || 6000; t.baseH = t.baseH || +o.h || +(native.o && native.o.height) || 1080;
    const lv = t.lv + 1, kb = Math.max(500, Math.round(Math.min(t.baseKb * (lv === 1 ? 0.45 : 0.22), lv === 1 ? 2500 : 1200) / 50) * 50), h = Math.min(t.baseH, lv === 1 ? 720 : 480);
    t.lv = lv; t.at = now; t.hits = []; d.stepping = true;
    const nm = o.name || o.id, msg = `${nm}: the line is too slow for this quality, so it is lowered to ${h}p at ${(kb / 1000).toFixed(1)} Mbps (step ${lv} of 2)`;
    log("Automatic quality: " + msg); nativeSend({ type: "log", level: "warn", message: msg });
    nativeSend({ type: "quality", id: x.id, name: nm, dir: "down", level: lv, levels: 2, h, kbps: kb, fullH: t.baseH, fullKbps: t.baseKb });
    ENGINE.cmd({ cmd: "dest.stop", id: String(x.id) }).catch(() => {});
    setTimeout(() => { nativeDestStart({ ...d.out, kbps: kb, h }).catch(() => {}).finally(() => { d.stepping = false; const nd = native && native.dests.get(x.id); if (nd) nd.out = { ...d.out, kbps: kb, h }; }); }, 1500);
  }
}
// the engine's news for the stream going out through it, to the app (same messages as the helper's own stream)
function nativeListen() {
  native.unsub = ENGINE.subscribe(ev => {
    if (!native) return;
    if (ev.type === "dest") {
      if (ev.record) return;
      const st = NATIVE_STATE[ev.state] || ev.state, d = native.dests.get(ev.id) || {}; d.state = st; d.health = ev.health || d.health; d.note = ev.note || ""; native.dests.set(ev.id, d);   // kept, so a reloaded page shows the same lights
      nativeSend({ type: "dest", id: ev.id, state: st, health: ev.health, note: ev.note || "", kbps: ev.kbps, message: ev.error || ev.note || "" });
    } else if (ev.type === "stats") {
      const n = Date.now(), fr = ev.program ? ev.program.frames : 0;
      if (native.fr.at) native.fr.fps = Math.round((fr - native.fr.n) * 1000 / Math.max(1, n - native.fr.at)); native.fr.at = n; native.fr.n = fr;
      nativeAq(ev.outputs);
      const out = (ev.outputs || []).filter(x => !x.record).reduce((a, x) => a + (x.kbps || 0), 0), secs = Math.floor((n - native.started) / 1000);
      nativeSend({ type: "stats", fps: native.fr.fps, out, kbps: out, speed: 1, time: [secs / 3600, secs / 60 % 60, secs % 60].map(v => String(Math.floor(v)).padStart(2, "0")).join(":"), engine: { ms: ev.program && ev.program.ms, late: ev.program && ev.program.late, encoders: ev.encoders } });
    } else if (ev.type === "levels") {   // the sound lock, for the stream status (every 2 s)
      if (++native.lv % 20) return; const m = (ev.inputs || []).find(x => x.id === "mixer") || (ev.inputs || [])[0]; if (!m) return;
      nativeSend({ type: "mixer", name: "engine", ms: (m.fillMs || 0) - 50, ppm: m.ppm || 0, covers: m.covers || 0, live: !!m.live });
    } else if (ev.type === "log" && ev.level !== "info") nativeSend({ type: "log", level: "warn", message: ev.message });
    else if (ev.type === "engine-stopped") nativeSend({ type: "log", level: "warn", message: "The native engine stopped; it is starting again and the stream reconnects." });
    else if (ev.type === "engine-restarted") { for (const [id, d] of native.dests) if (d.state !== "stopped" && d.state !== "error" && d.out) nativeDestStart(d.out); nativeSend({ type: "engine-restarted" }); }
  });
}
// the helper started again while a stream was still going out through the engine (the app closed or stopped): take the stream over,
// so the app can show it and end it as usual
async function nativeAdopt() {
  if (native) return;
  let st; try { st = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "engine.json"), "utf8")); } catch { return; }
  try { process.kill(st.pid, 0); } catch { try { fs.unlinkSync(path.join(DATA_DIR, "engine.json")); } catch {} return; }   // that engine is gone
  const r = await ENGINE.cmd({ cmd: "stats" });
  const outs = (r && r.outputs || []).filter(x => !x.record && x.state !== "ended");
  if (!outs.length) return;
  native = { ws: null, o: {}, started: Date.now() - 1000, dests: new Map(outs.map(x => [x.id, { state: NATIVE_STATE[x.state] || x.state, name: x.name }])), info: "native engine", fr: { at: 0, n: 0, fps: 0 }, lv: 0, adopted: true };
  nativeListen();
  log(`A stream was still going out through the native engine (${outs.map(x => x.name).join(", ")}): taken over`);
}
setTimeout(() => nativeAdopt().catch(() => {}), 1500);
async function startNative(ws, o) {
  if (session && !session.ended) { ws.json({ type: "error", message: "A stream is already running from another window. End it there first." }); return; }
  if (native) { ws.json({ type: "error", message: "A stream is already running through the native engine. End it first." }); return; }
  await fitUpload(ws, o);
  const r0 = await ENGINE.cmd({ cmd: "stream.config", video: { kbps: Math.max(800, Math.min(60000, +o.videoKbps || 6000)), encoder: o.encoder === "software" ? "software" : "auto" }, audio: { kbps: [96, 128, 160, 192, 256, 320].includes(+o.audioKbps) ? +o.audioKbps : 160 } });
  if (!r0.ok) { ws.json({ type: "error", message: "The native engine couldn't start: " + (r0.error || "unknown") }); return; }
  native = { ws, o, started: Date.now(), dests: new Map(), info: "", fr: { at: 0, n: 0, fps: 0 }, lv: 0 };
  nativeListen();
  log(`Stream started through the native engine (${(o.outputs || []).length} destination(s))`);
  ws.json({ type: "ready", started: native.started, native: true });
  for (const x of (o.outputs || [])) { const d = { state: "connecting", out: x }; native.dests.set(normOutput(x).id, d); nativeDestStart(x).then(() => { const dd = native && native.dests.get(normOutput(x).id); if (dd) dd.out = x; }); }
}
async function stopNative() {
  if (!native) return; const n = native; native = null;
  await ENGINE.cmd({ cmd: "stream.stop" });
  if (n.unsub) n.unsub();
  log("Stream through the native engine ended");
  if (n.ws && !n.ws.closed) n.ws.json({ type: "ended", code: 0, message: "" });
}
// the app's engine socket: commands with a reply, the engine's events and preview pictures to the app, overlays and page pictures to the engine
function engineWsMessage(ws, msg) {
  if (msg.type === "engine-sub") {
    if (ws.engineUnsub) ws.engineUnsub();
    ws.engineSub = true; engineMode = true;
    ws.engineUnsub = ENGINE.subscribe(ev => {
      if (ws.closed) return;
      if (ev.type === "preview") {   // binary: 2, header length, header, JPEG (skipped when the app is slow to take them)
        if (ws.s.writableLength > (String(ev.header && ev.header.src).startsWith("screen:") ? 1.5e6 : 2e6)) return;   // screens and tiles have their own limit: one never starves the other
        const hj = Buffer.from(JSON.stringify(ev.header)), l = Buffer.alloc(5); l[0] = 2; l.writeUInt32LE(hj.length, 1);
        ws.send(Buffer.concat([l, hj, ev.jpeg]), 0x2); return;
      }
      ws.json({ type: "engine-ev", ev });
    });
    ENGINE.start().then(r => ws.json({ type: "engine-hello", ok: true, version: r.version, encoders: r.encoders, ndi: r.ndi, live: !!native }), e => ws.json({ type: "engine-hello", ok: false, error: e.message }));
    return true;
  }
  if (msg.type === "engine") {
    const c = msg.cmd || {}, rid = msg.rid;
    if (!ENGINE_CMDS.has(c.cmd)) { ws.json({ type: "engine-reply", rid, ok: false, error: "not allowed: " + c.cmd }); return true; }
    (async () => {
      if (c.cmd === "record.start" && typeof c.url === "string") { const dir = path.dirname(c.url); try { fs.mkdirSync(dir, { recursive: true }); } catch {} }
      const r = await ENGINE.cmd(c); ws.json({ ...r, type: "engine-reply", rid });
    })();
    return true;
  }
  if (msg.type === "engine-quit") { engineMode = false; if (!native) ENGINE.stop(); return true; }
  return false;
}

/* recording through the engine (when the app uses the engine): the engine saves the program it makes, with the stream's encode when the
   format and size match, otherwise with its own encoder for that format */
let engineMode = false, nativeRecN = 0;
const NATIVE_RECS = new Map();   // file path -> the running native recording (a section cut waits for it to be written)
const NATIVE_REC = { "mp4-h264": ["h264", "aac"], "mkv-h264": ["h264", "aac"], "ts-h264": ["h264", "aac"], "mov-h264": ["h264", "aac"], "mp4-hevc": ["hevc", "aac"], "mkv-hevc": ["hevc", "aac"], "mov-prores": ["prores", "pcm"], "mxf-dnxhr": ["dnxhr", "pcm"], "mp4-av1": ["av1", "aac"] };
function startNativeRecording(ws, o) {
  const pre = Math.max(0, Math.min(120, +o.preroll || 0));   // Mark: start with the last seconds (the engine keeps them ready, in H.264)
  const wanted = REC_PRESETS[o.preset] && NATIVE_REC[o.preset] ? o.preset : "mkv-h264";
  const pr = pre && NATIVE_REC[wanted][0] !== "h264" ? "mkv-h264" : wanted, P = REC_PRESETS[pr], [vc, ac] = NATIVE_REC[pr];
  const formatChanged = pr !== wanted ? { from: wanted, to: pr } : null;   // Mark needs H.264: said out loud, not swapped quietly
  const dir = o.folder && String(o.folder).trim() ? String(o.folder).trim() : defaultRecDir();
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); } catch (e) { ws.json({ type: "rec-error", message: "Can't save in “" + dir + "”: " + e.message }); return null; }
  const name = String(o.name || "TRMWO Service").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "TRMWO Service";
  let out = path.join(dir, name + "." + P.ext);
  for (let i = 2; fs.existsSync(out) && i < 1000; i++) out = path.join(dir, `${name} (${i}).${P.ext}`);
  const r = { id: "rec" + (++nativeRecN), path: out, ws, bytes: 0, native: true, ended: false };
  NATIVE_RECS.set(out, r);
  r.unsub = ENGINE.subscribe(ev => {
    if (ev.type !== "dest" || ev.id !== r.id) return;
    if (ev.bytes) { r.bytes = ev.bytes; if (!ws.closed) ws.json({ type: "rec-stats", bytes: ev.bytes }); }
    if (ev.state === "error" && !ws.closed) ws.json({ type: "rec-error", message: ev.note || ev.error || "the engine couldn't write the file" });
  });
  r.statT = setInterval(() => ENGINE.cmd({ cmd: "stats" }).then(s => { const x = (s.outputs || []).find(y => y.id === r.id); if (x && x.bytes && !ws.closed) { r.bytes = x.bytes; ws.json({ type: "rec-stats", bytes: x.bytes }); } }), 2000);
  ENGINE.cmd({ cmd: "record.start", id: r.id, name: "Recording", url: out, codec: vc, acodec: ac, preroll: pre, kbps: o.fromStream && vc === "h264" ? 0 : Math.max(2000, Math.min(100000, +o.videoKbps || 12000)),   // "from the stream": the stream's own encode (one encode for both)
 ...(o.fromStream ? {} : { akbps: Math.round((+o.audioBps || 192000) / 1000) }) }).then(x => {   // no sound quality asked = the stream's, so Mark's kept seconds can be used
    if (!x.ok) { clearInterval(r.statT); r.unsub(); r.ended = true; if (!ws.closed) ws.json({ type: "rec-error", message: x.error || "the engine couldn't start the recording" }); return; }
    log(`Recording through the native engine to ${out} (${x.encoder} ${x.w}x${x.h} ${x.kbps} kbps + sound ${x.akbps} kbps${x.preroll ? `, starting ${x.preroll} s before the click` : ""}${pre && !x.preroll ? `; Mark could not use the earlier seconds: ${x.prerollWhy || "unknown"}` : ""}${formatChanged ? `; format changed from ${formatChanged.from} to ${formatChanged.to}` : ""})`);
    if (!ws.closed) ws.json({ type: "rec-ready", path: out, preroll: x.preroll || 0, prerollWhy: x.prerollWhy || "", asked: pre, kbps: x.kbps, akbps: x.akbps, formatChanged });
  });
  return r;
}
function stopNativeRecording(r) {
  if (!r || r.ended) return; r.ended = true; clearInterval(r.statT); NATIVE_RECS.delete(r.path);
  ENGINE.cmd({ cmd: "record.stop", id: r.id }).then(x => { r.unsub(); let size = 0; try { size = fs.statSync(r.path).size; } catch {} log(`Recording saved: ${r.path}`); if (!r.ws.closed) r.ws.json({ type: "rec-ended", ok: !!x.ok && size > 0, path: r.path, message: x.ok ? "" : x.error }); });
}

/* Fit to the upload speed. Before going live the helper measures how much this internet connection can send and keeps the total of all
 * destinations within about 70 % of it (each destination sends its own copy, so two platforms need twice one). When the settings ask for
 * more, each destination is lowered to its share and the operator is told in plain words. If the speed can't be measured, nothing changes. */
let UPFIT = { at: 0, mbps: 0 };
async function fitUpload(ws, o) {
  try {
    if (o.fitUpload === false) return;
    o.outputs = (o.outputs || []).map(x => typeof x === "string" ? { id: x, url: x } : x);
    const outs = o.outputs.filter(x => x && !x.record);
    if (!outs.length) return;
    let mbps = Date.now() - UPFIT.at < 120000 ? UPFIT.mbps : 0;
    if (!mbps) {
      const T = aqTest(), r = T && T.mbps != null ? { ok: true, mbps: +T.mbps } : await Promise.race([upOnce(1e6, 5000), new Promise(res => setTimeout(() => res({ ok: false }), 7000))]);   // a small upload: on a slow line its own time-out still gives a measurement
      if (!r || !r.ok || !(r.mbps > 0)) { log("Upload check: the internet upload speed could not be measured; the quality is used as set"); return; }
      mbps = r.mbps; UPFIT = { at: Date.now(), mbps };
    }
    const ak = [96, 128, 160, 192, 256, 320].includes(+o.audioKbps) ? +o.audioKbps : 192;
    const eff = x => (+x.kbps || +o.videoKbps || 6000), budget = mbps * 1000 * 0.7, total = outs.reduce((a, x) => a + eff(x) + ak, 0);
    if (total <= budget) { log(`Upload check: a short test reached about ${mbps} Mbps; the stream needs ${(total / 1000).toFixed(1)} Mbps for ${outs.length} destination(s). A short test can read too high on a mobile line, so it is only used to lower the quality, never to promise it will hold`); return; }
    const per = budget / outs.length - ak, names = outs.map(x => x.name || x.id).join(" and ");
    for (const x of outs) {
      const nk = Math.max(500, Math.min(eff(x), Math.floor(per / 50) * 50)); x.kbps = nk;
      const lowH = nk < 1200 ? 480 : nk < 2500 ? 720 : 0, baseH = +x.h || +o.height || 1080;
      if (lowH && baseH > lowH) x.h = lowH;
    }
    const nk = outs[0].kbps, msg = `Your upload is about ${mbps} Mbps. ${names} need ${(total / 1000).toFixed(1)} Mbps together, which is too much, so each is sent at ${(nk / 1000).toFixed(1)} Mbps${outs[0].h ? " (" + outs[0].h + "p)" : ""} to stay smooth. A faster or wired internet line allows more.`;
    log("Upload check: " + msg); ws.json({ type: "log", level: "warn", message: msg });
  } catch (e) { log("Upload check skipped: " + (e && e.message)); }
}
async function startSession(ws, o) {
  if (session) { ws.json({ type: "error", message: "A stream is already running from another window. End it there first." }); return; }
  await fitUpload(ws, o);
  { const filled = []; for (const x of (o.outputs || []).map(normOutput)) { const f = await vaultFill(x); if (f && f.vaultMiss) { ws.json({ type: "dest", id: f.id, name: f.name, state: "error", message: `The saved stream key for ${f.name || f.id} can't be opened on this computer. Paste it again in Stream settings.` }); log(`Stream key for ${f.name || f.id} couldn't be opened`); continue; } filled.push(f); } o.outputs = filled; }
  const outputs = (o.outputs || []).map(normOutput).filter(validOutput);
  if (o.encoder !== "software" && o.encoder !== "browser") await detectHw();
  if (o.encoder === "hardware" && !hwEncoder) ws.json({ type: "log", level: "warn", message: "No graphics-card encoder was found, so the processor is encoding instead." });
  if (o.hwFallback) log(streamPlan(o).copy ? "No graphics-card encoder was found, so the browser's picture is passed straight on (one encode, the lightest), not encoded a second time on the processor."
    : "No graphics-card encoder was found, and this browser can't make H.264 itself, so the processor encodes the stream.");
  await detectAac(streamPlan(o).bin);
  const P = streamPlan(o); P.w = +o.width || Math.round(P.h * 16 / 9); P.w -= P.w % 2;
  { const hs = (o.outputs || []).filter(x => x && x.hold).map(x => x.name || x.id); if (hs.length) log(`Hold steady is on for ${hs.join(", ")}: their quality is not changed while live.`); }
  const s = session = { ws, o, P, started: Date.now(), ended: false, dests: new Map(), source: "app", lastData: Date.now(), header: null, needHeader: true };
  if (o.direct) { try { await listenAudio(s); } catch (e) { session = null; ws.json({ type: "error", message: "The direct sound route couldn't start (" + e.message + "). Choose Sound route: Standard and try again." }); return; } }
  if (o.direct && typeof o.mixer === "string" && o.mixer && o.mixer.length < 300) mixerStart(s, o.mixer, why => { if (!s.ended) sjson(s, { type: "mixer-failed", message: why }); }, () => { if (!s.ended) sjson(s, { type: "mixer-restored", name: o.mixer }); });
  { const P0 = streamPlan(o); ws.json({ type: "info", message: buildArgs(o, s.aPort).info, enc: P0.copy ? "browser" : hwEncoder && P0.encoder === hwEncoder ? "gpu" : P0.encoder === "h264_videotoolbox" ? "gpu" : "cpu", encName: P0.copy ? "" : (HW_NAMES[P0.encoder] || P0.encoder) }); }   // who makes the stream: the app's own encoder, the graphics chip, or the processor
  if (!startEncoder(s)) { session = null; return; }
  log(`Quality: ${o.width || "?"}x${o.height || "?"} @ ${o.fps || 30} fps, ${o.videoKbps} kbps`);
  ws.json({ type: "ready", started: s.started });
  for (const out of outputs) startDest(s, out);
}
// Direct sound route: raw sound from the page arrives here and goes to the encoder over a private local line (never leaves this computer)
function listenAudio(s) {
  return new Promise((res, rej) => {
    const srv = net.createServer(sock => {
      if (s.aSock) { try { s.aSock.destroy(); } catch {} }
      s.aSock = sock; sock.setNoDelay(true); sock.on("error", () => {}); sock.on("close", () => { if (s.aSock === sock) s.aSock = null; });
      s.aWait = false; for (const b of s.aQ || []) sock.write(b); s.aQ = [];
    });
    srv.on("error", rej);
    srv.listen(0, "127.0.0.1", () => { s.aSrv = srv; s.aPort = srv.address().port; res(); });
  });
}
const PCM_DUMP = !SEAL && process.env.TRMWO_PCM_DUMP || "";   // tests only: the sound exactly as it came from the app (to tell where a gap starts)
/* ---------------- sound straight from the mixer ----------------
 * The helper takes the sound itself from a sound input of this computer (the mixer's USB), in its own ffmpeg running at high priority,
 * so the sound never depends on how busy the app's page is (a big picture can't starve it). It goes the Direct route from here on (raw
 * sound, AAC once). Its clock is locked to this computer's clock (as the page's sound lock does): a mixer that runs a few parts per
 * million fast or slow is gently resampled, so sound and picture stay together for hours. Sound captured before the first picture
 * arrives is dropped (except the last 0.1 s), so both start together. If the input can't be opened, the page is told and sends its
 * own sound instead (the Direct route), so the stream keeps its sound. */
const TEST_MIXER = !SEAL && process.env.TRMWO_TEST_MIXER === "1";   // tests only: a made-up input (a tone) on computers without sound inputs
function mixerInputs() {
  return new Promise(res => {
    const out = []; if (TEST_MIXER) out.push({ id: "lavfi:sine=frequency=600:sample_rate=48000", name: "Test tone (600 Hz)" });
    const plat = process.platform;
    if (plat !== "win32" && plat !== "darwin") return res(out);
    const args = plat === "win32" ? ["-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"] : ["-hide_banner", "-f", "avfoundation", "-list_devices", "true", "-i", ""];
    execFile(FFMPEG, args, { timeout: 15000, ...NOWIN }, (e, so, se) => {
      const t = String(se || "") + String(so || ""), seen = new Set(out.map(x => x.id));
      const add = n => { n = n.trim(); if (n && !seen.has(n)) { seen.add(n); out.push({ id: n, name: n }); } };
      if (plat === "win32") {
        for (const m of t.matchAll(/"([^"]+)"\s*\(audio\)/g)) add(m[1]);   // newer ffmpeg: "Name" (audio)
        let audio = false;                                                  // older ffmpeg: a section of audio devices
        for (const l of t.split(/\r?\n/)) { if (/DirectShow audio devices/.test(l)) audio = true; else if (/DirectShow video devices/.test(l)) audio = false; else if (audio && !/Alternative name/.test(l)) { const m = l.match(/\]\s+"([^"]+)"/); if (m) add(m[1]); } }
      } else {
        let audio = false;
        for (const l of t.split(/\r?\n/)) { if (/AVFoundation audio devices/.test(l)) audio = true; else if (/AVFoundation video devices/.test(l)) audio = false; else if (audio) { const m = l.match(/\]\s+\[(\d+)\]\s+(.+)$/); if (m) add(m[2]); } }
      }
      res(out);
    });
  });
}
/* Windows sound devices differ in what they accept: some refuse the small buffer, some need the rate and channels named. They are tried in turn; the one that works is remembered. */
const WINMIX = process.platform === "win32" || process.env.TRMWO_TEST_WIN_MIX === "1";   // (the test can ask for the Windows ways on Linux)
const MIXV = new Map();   // device -> index of the way that opened it
const WIN_MIX = [["-audio_buffer_size", "20"], [], ["-sample_rate", "48000", "-channels", "2"], ["-audio_buffer_size", "50", "-sample_rate", "48000", "-channels", "2"], ["-sample_rate", "44100", "-channels", "2"]];
// the format the operator chose (sample rate / channels / bit depth; 0 = automatic): tried first when set, then the ways below
function fmtArgs(f) { if (!f || !(f.rate || f.ch || f.bits)) return null; const a = ["-audio_buffer_size", "20"]; if (f.rate) a.push("-sample_rate", String(f.rate)); if (f.ch) a.push("-channels", String(f.ch)); if (f.bits) a.push("-sample_size", String(f.bits)); return a; }
function mixerArgs(dev, v = 0, fmt = null) {
  if (TEST_MIXER && dev.startsWith("lavfi:")) return ["-re", "-f", "lavfi", "-i", dev.slice(6)];
  if (WINMIX) { const fa = fmtArgs(fmt); return ["-f", "dshow", ...(fa ? (v === 0 ? fa : WIN_MIX[Math.min(v - 1, WIN_MIX.length - 1)]) : WIN_MIX[Math.min(v, WIN_MIX.length - 1)]), "-i", "audio=" + dev]; }
  if (process.platform === "darwin") return ["-f", "avfoundation", "-i", ":" + dev];
  return ["-f", "pulse", "-i", dev];
}
const mixerTries = fmt => WINMIX ? WIN_MIX.length + (fmtArgs(fmt) ? 1 : 0) : 1;
let MIX_PREV = null;   // the mixer capture of the last stream: a new one waits for it to let go of the device
/* Opening the mixer. The first round tries every way of opening the device, one after the other; if none works, the app's own sound is
 * used straight away (so the stream never waits in silence) and the helper goes on trying in the background (4 s, 8 s, 15 s, then every
 * 30 s): as soon as the device opens, the sound comes straight from the mixer again. A new capture first waits for the previous one to
 * be gone, because a USB sound device can stay busy for a moment after it was closed. */
function mixerStart(s, dev, failed, restored) {
  const M = s.mixer = { tick: 0, dev, buf: new Float32Array(48000 * 2 * 4), n: 0, pos: 0, step: 1, I: 0, out: 0, t0: 0, ok: false, dead: false, ppm: 0, ms: 0 };
  const wait = ms => new Promise(r => setTimeout(r, ms)), gone = () => s.ended || M.stopped;
  const way = v => new Promise(res => {   // one try: resolves at the first sound, or when ffmpeg stopped without any
    let ff;
    try { ff = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", ...inQueue(FFMPEG, 512), ...mixerArgs(dev, v, s.o && s.o.mixerFmt), "-ac", "2", "-ar", "48000", "-f", "f32le", "pipe:1"], { stdio: ["ignore", "pipe", "pipe"], ...NOWIN }); }
    catch (e) { return res({ ok: false, why: e.message }); }
    M.ff = ff; try { os.setPriority(ff.pid, os.constants.priority.PRIORITY_HIGH); } catch {}
    let err = "", got = false, rest = Buffer.alloc(0);
    ff.stderr.on("data", d => { err = (err + d).slice(-900); });
    ff.stdout.on("data", d => {
      if (gone() || M.ff !== ff) return;
      if (!got) { got = true; M.ok = true; M.dead = false; M.n = 0; M.pos = 0; M.out = 0; M.t0 = 0; M.I = 0; M.step = 1; MIXV.set(dev, v); res({ ok: true, v }); }
      let b = rest.length ? Buffer.concat([rest, d]) : d; const usable = b.length - (b.length % 8); rest = Buffer.from(b.subarray(usable)); b = b.subarray(0, usable);
      if (b.length) mixerFeed(s, M, new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
    });
    ff.on("close", () => {
      const lines = err.trim().split(/\r?\n/).filter(Boolean), why = lines.slice(-3).join(" · ").slice(0, 400) || "it stopped";
      if (!got) return res({ ok: false, why });
      if (gone() || M.ff !== ff) return;
      M.ok = false; M.dead = true; M.t0 = 0; log(`The mixer sound stopped (${why}); the app's own sound is used instead`); failed(why); later(1);   // it was working, then the device went away
    });
    ff.on("error", () => {});
  });
  const round = async () => {
    const n = mixerTries(s.o && s.o.mixerFmt), first = MIXV.has(dev) ? MIXV.get(dev) : 0; let last = "";
    for (let i = 0; i < n; i++) {
      if (gone()) return { ok: false, why: last };
      const v = (first + i) % n, r = await way(v);
      if (r.ok) return r;
      last = r.why;
      if (i + 1 < n) log(`Mixer sound: way ${v + 1} did not open (${r.why}); trying way ${(v + 1) % n + 1}`);
      await wait(300);
    }
    return { ok: false, why: last };
  };
  let retrying = false;
  const later = async from => {   // background tries after the first round failed
    if (retrying) return; retrying = true;
    const delays = [4000, 4000, 7000, 15000]; let i = from - 1, lastLog = 0;
    while (!gone()) {
      await wait(i < delays.length ? delays[i] : 30000); i++;
      if (gone()) break;
      const r = await round();
      if (r.ok) { retrying = false; log(`Sound straight from the mixer: ${dev}${r.v ? ` (way ${r.v + 1})` : ""} (it opened after the start; the mixer's own sound is back on the stream)`); if (restored) restored(); return; }
      if (Date.now() - lastLog > 60000) { lastLog = Date.now(); log(`Mixer sound: still can't open the mixer (${r.why}); trying again every 30 s while the stream runs`); }
    }
    retrying = false;
  };
  (async () => {
    if (MIX_PREV && Date.now() - MIX_PREV.at < 15000) {   // the last stream's capture was only just closed
      await Promise.race([MIX_PREV.closed, wait(3000)]); await wait(Math.max(0, 2000 - (Date.now() - MIX_PREV.at)));
    }
    if (gone()) return;
    const r = await round();
    if (r.ok) { log(`Sound straight from the mixer: ${dev}${r.v ? ` (way ${r.v + 1})` : ""}`); return; }
    if (gone()) return;
    M.dead = true;
    log(`The mixer sound stopped (${r.why}); the app's own sound is used instead`); failed(r.why);
    mixerInputs().then(L => log(`Sound inputs Windows can see: ${L.map(x => x.name).join(" | ") || "none"}`)).catch(() => {});   // proves whether the device was even visible
    later(1);
  })();
}
// incoming frames -> the locked output (a fractional step through the input, straight line between samples)
/* Sound health: how loud the sound going into the stream is, counted from the real samples and written to the log every 30 s, so a
 * distortion can be told from a bad line. "Clipped" = samples at the very top of the scale (the mixer / sound card gain is too high). */
function sndMeter(s, key, n, get) {
  const m = (s.meters || (s.meters = {}))[key] || (s.meters[key] = { t: Date.now(), peak: 0, clip: 0, n: 0, sq: 0, run: 0, gaps: 0 });
  for (let i = 0; i < n; i++) {
    const x = get(i), a = x < 0 ? -x : x;
    if (a > m.peak) m.peak = a; if (a >= 0.99) m.clip++; m.sq += x * x;
    if (x === 0) { if (++m.run === 960) m.gaps++; } else m.run = 0;   // 960 zero samples in a row = 10 ms of nothing
  }
  m.n += n;
  const now = Date.now(); if (now - m.t < 30000) return;
  const db = v => v > 0 ? (20 * Math.log10(v)).toFixed(1) : "-inf", rms = m.n ? Math.sqrt(m.sq / m.n) : 0;
  if (m.n > 48000) {
    log(`Sound health (${key}): peak ${db(m.peak)} dBFS, average ${db(rms)} dBFS, ${m.clip} clipped samples, ${m.gaps} silent gaps (10 ms+) in the last ${Math.round((now - m.t) / 1000)} s`);
    if (m.clip >= 20) { const msg = `The sound going into the stream is too loud (${m.clip} samples hit the top in 30 s). Lower the gain on your mixer or sound card; this is what distorts it.`; try { sjson(s, { type: "log", level: "warn", message: msg }); } catch {} }
  }
  m.t = now; m.peak = 0; m.clip = 0; m.n = 0; m.sq = 0; m.gaps = 0;
}
/* Re-timing the mixer's sound by a few parts per million: a 32-point windowed-sinc filter, the same one the app's own sound uses (js/streaming.js).
 * A straight line between two samples was used here before; it roughens the high notes ("s" sounds, cymbals) in a slowly changing way: at a
 * 100 ppm difference an 8 kHz note came out only 27 dB cleaner than its own error, against more than 100 dB with this filter. */
const RTAPS = 32, RPH = 256, RTAB = (() => {
  const FC = 0.94, BETA = 9, H = RTAPS / 2, T = new Float32Array((RPH + 1) * RTAPS), I0 = x => { let s = 1, t = 1; for (let k = 1; k < 26; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; } return s; };
  for (let p = 0; p <= RPH; p++) { const f = p / RPH; let sum = 0;
    for (let t = 0; t < RTAPS; t++) { const x = t - (H - 1) - f, u = x / H, w = Math.abs(u) < 1 ? I0(BETA * Math.sqrt(1 - u * u)) / I0(BETA) : 0, v = (Math.abs(x) < 1e-9 ? FC : Math.sin(Math.PI * FC * x) / (Math.PI * x)) * w; T[p * RTAPS + t] = v; sum += v; }
    for (let t = 0; t < RTAPS; t++) T[p * RTAPS + t] /= sum; }
  return T; })();
function mixerFeed(s, M, f) {
  try { sndMeter(s, "mixer", f.length, i => f[i]); } catch {}
  if (M.n + f.length > M.buf.length) { const nb = new Float32Array((M.n + f.length) * 2); nb.set(M.buf.subarray(0, M.n)); M.buf = nb; }
  M.buf.set(f, M.n); M.n += f.length;
  // before the first picture: keep only the last 0.1 s, so sound and picture start together
  if (!s.vid0) { const frames = M.n / 2, keep = 4800; if (frames > keep) { M.buf.copyWithin(0, (frames - keep) * 2, M.n); M.n = keep * 2; M.pos = 0; } return; }
  const now = Date.now(); if (!M.t0) { M.t0 = now; M.tc = now; }
  if (now - M.tc >= 500) {   // the lock: how far ahead (+) or behind the sound sent is against this computer's clock
    const dt = (now - M.tc) / 1000; M.tc = now; const e = M.out / 48000 - (now - M.t0) / 1000;
    M.I = Math.max(-0.5, Math.min(0.5, M.I + e * dt)); M.step = 1 + Math.max(-0.001, Math.min(0.001, 0.002 * e + 0.0002 * M.I)); M.ppm = Math.round((M.step - 1) * 1e6); M.ms = Math.round(e * 1000);
    if (++M.tick % 4 === 0) sjson(s, { type: "mixer", name: M.dev, ms: M.ms, ppm: M.ppm });   // for the app's stream status, every 2 s
  }
  const frames = M.n / 2, outMax = Math.max(0, Math.floor((frames - RTAPS - M.pos) / M.step)); if (!outMax) return;
  const o = new Float32Array(outMax * 2), B = M.buf; let p = M.pos;
  for (let i = 0; i < outMax; i++, p += M.step) {
    const k = Math.floor(p), pf = (p - k) * RPH, p0 = Math.floor(pf), w = pf - p0, t0 = p0 * RTAPS, t1 = t0 + RTAPS; let l = 0, r = 0;
    for (let t = 0, a = k * 2; t < RTAPS; t++, a += 2) { const c = RTAB[t0 + t] * (1 - w) + RTAB[t1 + t] * w; l += B[a] * c; r += B[a + 1] * c; }
    o[i * 2] = l; o[i * 2 + 1] = r;
  }
  M.out += outMax; const used = Math.floor(p); M.buf.copyWithin(0, used * 2, M.n); M.n -= used * 2; M.pos = p - used;
  sessionAudio(s, Buffer.from(o.buffer));
}
function mixerStop(s) { const M = s.mixer; if (!M) return; M.stopped = true; const ff = M.ff; if (ff && ff.exitCode == null) { MIX_PREV = { at: Date.now(), closed: new Promise(r => ff.once("close", r)) }; try { ff.kill(); } catch {} } }
function sessionAudio(s, pcm) {
  try { if (!s.mixer || !s.mixer.ok) sndMeter(s, "app", pcm.length >> 2, i => pcm.readFloatLE(i * 4)); } catch {}
  (s.cnt || (s.cnt = { a: 0, v: 0, in: 0 })).in += pcm.length;
  if (PCM_DUMP) try { if (!s.dumpT0) { s.dumpT0 = Date.now(); fs.writeFileSync(PCM_DUMP + ".t0", String(s.dumpT0)); } fs.appendFileSync(PCM_DUMP, pcm); } catch {}
  if (s.aSock && !s.aSock.destroyed) {
    // the encoder is not keeping up: sound that cannot be passed on is replaced later by the same length of silence, so the sound never slips against the picture
    if (s.aSock.writableLength < 4e6) { if (s.aDrop > 0 && s.aSock.writableLength < 1e6) { const n = Math.min(s.aDrop, 1 << 20); s.aSock.write(Buffer.alloc(n)); s.aDrop -= n; } s.aSock.write(pcm); }
    else s.aDrop = (s.aDrop || 0) + pcm.length;
    return; }
  if (s.aWait && s.enc && s.aQ.length < 120) s.aQ.push(Buffer.from(pcm));   // the encoder is still connecting: keep up to a few seconds
}
// video from the app
const VID_DUMP = !SEAL && process.env.TRMWO_VID_DUMP || "";   // tests only: the video exactly as it came from the app
function sessionData(s, data) {
  s.lastData = Date.now(); if (!s.vid0) s.vid0 = s.lastData;
  if (VID_DUMP) try { fs.appendFileSync(VID_DUMP, data); } catch {}
  if (s.needHeader) { s.header = data; s.needHeader = false; }
  if (!s.enc) { if (s.encWait > Date.now() || !startEncoder(s)) return; if (data !== s.header && s.header) s.enc.stdin.write(s.header); }
  else if (s.restartHeader) { s.restartHeader = false; }
  // how fast the picture comes in (bytes a second, smoothed): tells how many seconds of picture are waiting for the encoder (pressTick).
  // (A queued write is normal at 1080p and is no sign of falling behind: the old warning here fired all the time.)
  { const t = Date.now(), r = s.vr || (s.vr = { t, b: 0, rate: 0 }); r.b += data.length; if (t - r.t >= 1000) { const n = r.b * 1000 / (t - r.t); r.rate = r.rate ? r.rate * 0.7 + n * 0.3 : n; r.t = t; r.b = 0; } }
  s.enc.stdin.write(data);
}
/* Picture before sound. When the computer can't keep up with the stream, something has to give: a missing picture now and then is
 * barely seen, a gap in the sound is heard by everyone. Measured every second: the encoder's speed, and how many seconds of picture
 * and of sound are waiting for it. While it stays behind (3 s), the app is asked to send fewer pictures a second (30 -> 24 -> 20 -> 15,
 * never fewer); the sound is never touched, and each picture keeps its real time, so lips stay in sync. After 20 calm seconds it steps
 * back up, one step at a time. */
const PRESS = [1, 0.8, 0.66, 0.5];
function pressTick(s, speed) {
  { const T = aqTest(); if (T && T.encSpeed != null) speed = +T.encSpeed; }   // tests only (see AQ_TEST)
  const p = s.press || (s.press = { level: 0, bad: 0, good: 0, at: 0 }), now = Date.now();
  const vRate = (s.vr && s.vr.rate) || 0, vBack = s.enc && vRate > 0 ? s.enc.stdin.writableLength / vRate : 0;
  const aBack = s.aSock && !s.aSock.destroyed ? s.aSock.writableLength / 384000 : 0;   // sound: 48 kHz, 2 channels, 4 bytes a sample
  const behind = speed < 0.95 || vBack > 1 || aBack > 1, calm = speed >= 0.99 && vBack < 0.3 && aBack < 0.3;
  p.bad = behind ? p.bad + 1 : 0; p.good = calm ? p.good + 1 : 0; p.speed = speed; p.vBack = vBack; p.aBack = aBack;
  if (p.bad >= 3 && p.level < PRESS.length - 1 && now - p.at > 5000) pressSet(s, p.level + 1);
  else if (p.good >= 20 && p.level > 0 && now - p.at > 20000) pressSet(s, p.level - 1);
}
function pressSet(s, level) {
  const p = s.press, fps = (s.P && s.P.fps) || 30, n = Math.round(fps * PRESS[level]), down = level > p.level; p.level = level; p.at = Date.now(); p.bad = p.good = 0;
  capSend(s);
  const why = `the encoder is at ${(+p.speed || 0).toFixed(2)}× real time${p.vBack > 0.5 ? ", " + p.vBack.toFixed(1) + " s of picture waiting" : ""}${p.aBack > 0.5 ? ", " + p.aBack.toFixed(1) + " s of sound waiting" : ""}`;
  const msg = down ? `The computer is falling behind with the stream (${why}). To keep the sound clean, RS is sending ${n} pictures a second instead of ${fps}. Close other programs, or lower the stream quality.`
    : level ? `The computer is catching up: ${n} pictures a second.` : `The computer has caught up: back to ${fps} pictures a second.`;
  log(msg); sjson(s, { type: "log", level: down ? "warn" : "info", message: msg, cause: "computer" });
}
/* The brake: a platform's internet line that is full for a moment.
 * The app's picture goes out as the browser makes it, and the browser keeps the chosen rate only on average: its peaks go up to double. On a line with little to spare the
 * queue then grows, the sound waits in it behind the picture, and without spare speed the queue doesn't get shorter by itself. So when more than half a second is waiting,
 * the app draws fewer pictures a second (two of three, then half, then a third) until the line has caught up. No reconnect, no frozen picture, and the sound is on time
 * again within seconds.
 * There is only one picture for everything that is passed on, so this is done only while the slow platform is the only one on air and nothing is recorded from the stream:
 * a platform (or a recording) that keeps up must never lose pictures because of another one. */
const BRAKE = [1, 2 / 3, 1 / 2, 1 / 3];   // the steps: 30, 20, 15, 10 pictures of 30
function brakeTick(s) {   // once a second, with the encoder's figures
  const b = s.brake || (s.brake = { level: 0, at: 0, q: 0, seen: 0, calm: 0, hold: 5, freed: 0, n: 0, ms: 0 }), now = Date.now(), T = aqTest(), fps = (s.P && s.P.fps) || 30;
  const step = (n, q) => { b.level = n; b.at = now; b.q = q; b.calm = 0; capSend(s); };
  const free = why => { b.freed = now; b.ms += now - b.t0; log(`${b.who}: ${why} after ${Math.round((now - b.t0) / 1000)} s, back to ${fps} pictures a second.`); step(0, 0); };
  const on = [...s.dests.values()].filter(d => !d.stopping && d.state !== "stopped"), d = on[0];
  if (on.length !== 1 || [...(s.tees || [])].some(r => !r.ended && !r.stopping)) { b.seen = 0; if (b.level) free("no longer the only one"); return; }
  // seconds waiting for it. Nothing is counted while it isn't being sent the app's own picture (connecting, skipping to the next full picture, or fed by a copy, which keeps a strict rate)
  const own = d.live && !d.rend && !d.sp && !d.skip && !d.swapping && !d.closed && d.proc, q = !own ? 0 : T && T.lineWait != null ? +T.lineWait : d.proc.stdin.writableLength / (Math.max(500, d.expected || 0) * 125);
  if (q > 0.6) {
    b.calm = 0; b.seen++;
    if (!b.level) {
      if (b.seen < 2 && q < 2) return;   // one big picture can fill the line for a moment: only two readings in a row count
      b.n++; b.t0 = now; b.who = d.name || d.id; b.hold = now - b.freed < 30000 ? Math.min(60, b.hold * 2) : now - b.freed > 180000 ? 5 : b.hold;   // needed again soon after: stay careful longer before the full rate comes back
      log(`${b.who}: the internet line is full (${q.toFixed(1)} s waiting). Fewer pictures a second until it has caught up, so the sound stays on time.`); step(q > 2 ? 2 : 1, q);
    } else if (b.level < 3 && (q > 4 || (now - b.at > 2500 && q > b.q - 0.4))) step(b.level + 1, q);   // this step doesn't help enough: the next one
    else if (now - b.at > 2500) { b.at = now; b.q = q; }   // it helps: look again in a moment
    return;
  }
  b.seen = 0; if (!b.level) return;
  b.calm = q < 0.2 ? b.calm + 1 : 0;
  if (b.calm < (b.level > 1 ? 2 : b.hold)) return;
  if (b.level === 1) free("caught up"); else step(b.level - 1, q);
}
/* tells the app how many pictures a second to draw: the lower of what the computer (pressTick) and the lines (brakeTick) allow */
const capNow = s => Math.min(PRESS[(s.press && s.press.level) || 0], BRAKE[(s.brake && s.brake.level) || 0]);
const capReal = s => Math.min(s.press && s.press.level ? 0.5 : 1, BRAKE[(s.brake && s.brake.level) || 0]);   // what the app then really draws (for a slow computer: every second picture, see drawStreamFeed)
function capSend(s) {
  const k = capNow(s), line = k < PRESS[(s.press && s.press.level) || 0];
  sjson(s, { type: "pressure", level: k < 1 ? 1 : 0, fps: Math.round(((s.P && s.P.fps) || 30) * k), cause: line ? "line" : "computer", name: line ? s.brake.who : "" });
}
// the app window came back (reloaded, or a new window): it takes the session over with a fresh video stream
function resumeSession(s, ws) {
  s.ws = ws; s.needHeader = true; s.header = null; s.press = null; s.brake = null; s.vr = null;
  const old = s.enc; if (old) { s.encGen++; s.enc = null; try { old.stdin.end(); } catch {} setTimeout(() => { try { old.kill(); } catch {} }, 3000); }
  ws.json({ type: "resumed", direct: !!s.o.direct, mixer: !!(s.mixer && !s.mixer.dead), started: s.started, dests: [...s.dests.values()].map(d => ({ id: d.id, name: d.name, state: d.state, health: d.health || "good", since: d.since || 0, aq: aqInfo(s, d) })) });
  log("The app reconnected to the running stream");
}
function destMsg(s, d, extra) { sjson(s, { type: "dest", id: d.id, state: d.state, health: d.health || "good", ...extra }); }
// health: good · weak (internet too slow, falling behind) · bad (not connected)
function destHealth(s, d, extra) {
  let h = "good", note = "";
  if (d.state !== "live") { h = "bad"; note = d.state === "retrying" ? "Reconnecting" : "Connecting"; }
  else if (d.lagged) { h = "weak"; note = "The internet is too slow for this quality: it skips ahead to stay live"; }
  else if (d.slowCount >= 2) { h = "weak"; note = d.rend ? "Sending slower than real time: the internet, or the computer making its lower-quality copy" : "The internet can't carry this quality right now (sending slower than real time)"; }
  else if (d.expected && d.meas && d.meas < d.expected * 0.55 && Date.now() - (d.since || 0) > 20000) { h = "weak"; note = "Sending much less than the set bitrate"; }
  if (h !== d.health || note !== d.note) { d.health = h; d.note = note; destMsg(s, d, { note, ...(extra || {}) }); }
  else if (extra) destMsg(s, d, { note, ...extra });
  const holdIt = (s.o.outputs || []).some(x => x && typeof x === "object" && x.hold && String(x.id || x.url) === d.id);   // "Hold steady": its quality is never changed while live
  if (holdIt && d.state === "live" && (d.lagged || d.slowCount >= 2) && Date.now() - (d.holdWarn || 0) > 600000) { d.holdWarn = Date.now(); log(`${d.name || d.id}: the internet is slow for this quality. Hold steady is on, so the quality is kept (no reconnect) and the sound keeps flowing while the picture skips. Only if it stays this slow for a full minute is the quality lowered once, and it is not raised again. You can also choose a lower quality for ${d.name || d.id} in Stream settings.`); }
  if (s.o.autoQuality !== false && !d.swapping && !d.stopping) aqWatch(s, d, !!d.lagged || d.slowCount >= 2 || rendTooSlow(s, d), holdIt);
}
/* Automatic quality. When the internet can't carry a destination at the operator's setting (its sender is falling behind), that
 * destination is restarted one step lower so it keeps playing; the app is told so it can show a pop-up. While it is lowered the helper
 * keeps checking: after a quiet spell it measures the spare upload speed and, when there is room, goes one step back up, until the
 * operator's own setting is restored. If a step up doesn't hold, it drops again and waits longer before the next try.
 * Changing the quality means reconnecting that destination, so viewers may see a short pause each time. The recording is never touched. */
const AQ_FAST = !SEAL && process.env.TRMWO_AQ_FAST === "1", AQ_TEST = !SEAL && process.env.TRMWO_AQ_TEST_FILE || "";
/* After a drop it stays lowered for at least 10 minutes (wait); a step up that does not hold (it drops again within 10 minutes: flap) doubles
 * the wait each time, up to 30 minutes. Each change reconnects that destination and viewers see a pause, so few changes beat many. */
const AQT = AQ_FAST ? { weak: 3000, settle: 6000, good: 6000, wait: 8000, max: 30000, flap: 18000, hold: 9000 } : { weak: 5000, settle: 12000, good: 45000, wait: 600000, max: 1800000, flap: 600000, hold: 60000 };
let aqTestAt = 0, aqTestV = null;
function aqTest() { if (!AQ_TEST) return null; const n = Date.now(); if (n - aqTestAt > 700) { aqTestAt = n; try { aqTestV = JSON.parse(fs.readFileSync(AQ_TEST, "utf8")); } catch { aqTestV = null; } } return aqTestV; }
function aqLadder(s, d) {   // step 0 is the operator's own setting; each next step is clearly lighter
  const P = s.P, b = d.aq.base; let th = b.h && b.h < P.h ? b.h : P.h; if (d.maxH && d.maxH < th) th = d.maxH;
  const kb = b.kbps ? Math.min(b.kbps, P.vb) : (th < P.h ? Math.min(P.vb, th >= 1080 ? 6000 : th >= 720 ? 4000 : 1500) : P.vb);
  const L = [{ h: b.h, kbps: b.kbps, th, kb }];
  const add = (h, k) => { const pv = L[L.length - 1]; h = Math.min(h, pv.th); k = Math.max(500, Math.round(k / 50) * 50); if (k < pv.kb * 0.8) L.push({ h, kbps: k, th: h, kb: k }); };
  add(720, Math.min(kb * 0.45, 2500)); add(480, Math.min(kb * 0.22, 1200));
  return L;
}
let aqProbeAt = 0, aqProbeV = null;
/* one upload to Cloudflare's speed test. Measured from the moment the secure connection is up until Cloudflare confirms it received
   everything (status 200). An early answer (a refusal, or a reply before all the data went) is not a measurement: before, that showed
   impossible speeds such as 1920 Mbps. */
function upOnce(N, timeoutMs) {
  return new Promise(done => {
    const body = Buffer.alloc(N, 1); let t0 = 0, fin = false, rq = null;
    const end = r => { if (!fin) { fin = true; done(r); } };
    const sent = () => (rq && rq.socket && rq.socket.bytesWritten) || 0;
    const part = () => { const s = sent(), secs = t0 ? (Date.now() - t0) / 1000 : 0; return s > 64e3 && secs > 0.2 ? { ok: true, mbps: +(s * 8 / 1e6 / secs).toFixed(2), partial: true } : { ok: false }; };
    try {
      rq = https.request({ host: "speed.cloudflare.com", path: "/__up", method: "POST", timeout: timeoutMs, headers: { "content-type": "application/octet-stream", "content-length": N } }, rs => {
        const code = rs.statusCode; rs.resume();
        rs.on("end", () => { const secs = t0 ? (Date.now() - t0) / 1000 : 0;
          if (code !== 200 || sent() < N * 0.98 || !(secs > 0)) return end({ ok: false, early: true, code });   // all of it sent and accepted, or no measurement
          end({ ok: true, mbps: +(N * 8 / 1e6 / secs).toFixed(2), secs }); });
      });
      rq.on("socket", so => { const go = () => { if (!t0) t0 = Date.now(); }; if (so.connecting) so.once("secureConnect", go); else go(); });   // a reused connection is already secure
      rq.on("error", () => end(part())); rq.on("timeout", () => { const r = part(); rq.destroy(); end(r); }); rq.end(body);
    } catch { end({ ok: false }); }
  });
}
function upProbe() {   // how much more this connection can send right now, measured with a small upload (also used while live, so it stays small)
  const t = aqTest(); if (t && t.mbps != null) return Promise.resolve({ ok: true, mbps: +t.mbps });
  if (aqProbeV && Date.now() - aqProbeAt < 15000) return Promise.resolve(aqProbeV);
  return upOnce(1.2e6, 12000).then(r => { aqProbeAt = Date.now(); aqProbeV = r.ok ? { ok: true, mbps: +(+r.mbps).toFixed(1), partial: r.partial } : { ok: false }; return aqProbeV; });
}
/* Test this computer: the real upload speed. A small upload first; on a fast line a bigger one sized for about 2.5 seconds of sending
   (a few MB on ordinary internet, at most 30 MB), because a small upload on a fast line is over before it can be timed properly */
async function upMeasure() {
  const t = aqTest(); if (t && t.mbps != null) return { ok: true, mbps: +t.mbps };
  let r = await upOnce(2e6, 15000);
  if (!r.ok) return r;
  if (r.mbps > 12 && !r.partial) { const N = Math.round(Math.min(30e6, Math.max(4e6, r.mbps * 1e6 / 8 * 2.5))); const r2 = await upOnce(N, 15000); if (r2.ok) r = r2; }
  return { ok: true, mbps: +(+r.mbps).toFixed(1), partial: !!r.partial };
}
function aqInfo(s, d) { if (!d.aq || !d.aq.level) return null; const L = aqLadder(s, d), lv = L[d.aq.level] || L[L.length - 1]; return { level: d.aq.level, h: lv.th, kbps: lv.kb, fullH: L[0].th, fullKbps: L[0].kb }; }
function aqSet(s, d, level, dir) {
  const aq = d.aq, L = aqLadder(s, d), lv = L[level]; if (!lv || d.swapping) return;
  const now = Date.now();
  if (dir === "down") aq.wait = aq.lastUp && now - aq.lastUp < AQT.flap ? Math.min(AQT.max, (aq.wait || AQT.wait) * 2) : (aq.wait || AQT.wait);   // a step up that didn't hold: wait longer next time
  else aq.lastUp = now;
  aq.level = level; aq.changedAt = now; aq.weakSince = 0; aq.goodSince = 0;
  d.swapping = true; d.lagged = false; d.next = { id: d.id, name: d.name, url: d.url, maxH: d.maxH, akbps: d.akbps, h: lv.h, kbps: lv.kbps }; clearTimeout(d.retry);
  sjson(s, { type: "quality", id: d.id, name: d.name, dir, level, levels: L.length - 1, h: lv.th, kbps: lv.kb, fullH: L[0].th, fullKbps: L[0].kb });
  if (dir === "down" && /^rtmp:\/\/[^/]*youtube\.com/i.test(d.url || "") && !s.ytTip) {   // plain rtmp (port 1935) is the first thing mobile and shared lines slow down
    s.ytTip = true; const m = "Tip: " + (d.name || "YouTube") + " is sent over plain rtmp://. If it keeps being lowered, try the secure address rtmps://a.rtmps.youtube.com:443/live2 in its server field: many connections carry it better (Facebook already uses rtmps).";
    log(m); sjson(s, { type: "log", level: "info", message: m });
  }
  log(`Automatic quality: ${d.name || d.id} ${dir === "down" ? "lowered" : "raised"} to ${lv.th}p at ${lv.kb} kbps (${level ? "step " + level + " of " + (L.length - 1) : "back at the operator's setting"})`);
  if (s.o.seamlessAq && d.seam && d.proc && !d.closed && d.state === "live") { spliceStart(s, d, d.next); return; }   // same connection (option)
  if (d.proc && !d.closed) { const old = d.proc; try { old.stdin.end(); } catch {} setTimeout(() => { if (!d.closed) try { old.kill("SIGKILL"); } catch {} }, 2500); }
  else aqSwap(s, d);
}
function aqSwap(s, d) {   // the old sender has gone: start the new one in its place
  if (s.ended || s.stopping || d.stopping || s.dests.get(d.id) !== d || !d.next) return;
  const out = d.next; d.next = null; d.closed = true; startDest(s, out);
}
function aqWatch(s, d, weak, hold) {   // hold = "Hold steady": lowered only after a full minute of failing, one step at a time, and never raised again
  const now = Date.now(), aq = d.aq || (d.aq = { level: 0, base: { h: d.h, kbps: d.kbps }, changedAt: now, weakSince: 0, goodSince: 0, wait: AQT.wait });
  // the clearest sign of a slow connection: video waiting to be sent is piling up behind this sender (more than about 2.5 seconds of it)
  const back = d.proc && !d.closed ? d.proc.stdin.writableLength : 0; if (back > Math.max(4e5, (s.P.vb + s.P.ak) * 125 * 2.5)) weak = true;
  const t = aqTest(); if (t && t.weak != null) weak = !!t.weak;
  if (d.state !== "live") { aq.weakSince = 0; aq.goodSince = 0; return; }
  if (weak) {
    aq.goodSince = 0; aq.weakSince = aq.weakSince || now;
    if (now - aq.weakSince >= (hold ? AQT.hold : AQT.weak) && now - aq.changedAt >= AQT.settle && aq.level < aqLadder(s, d).length - 1) aqSet(s, d, aq.level + 1, "down");
    return;
  }
  aq.weakSince = 0; aq.goodSince = aq.goodSince || now;
  if (hold) return;
  if (aq.level > 0 && !aq.probing && now - aq.goodSince >= AQT.good && now - aq.changedAt >= (aq.wait || AQT.wait)) {
    aq.probing = true; const L = aqLadder(s, d), need = (L[aq.level - 1].kb - L[aq.level].kb) / 1000 * 1.3;
    upProbe().then(r => {
      aq.probing = false; if (s.ended || d.stopping || d.swapping || s.dests.get(d.id) !== d || aq.level === 0 || aq.weakSince) return;
      if (r.ok && r.mbps < need) { aq.goodSince = Date.now(); log(`Automatic quality: ${d.name || d.id} stays lowered (spare upload ${r.mbps} Mbps, ${need.toFixed(1)} needed)`); return; }
      aqSet(s, d, aq.level - 1, "up");   // there is room (or it couldn't be measured): go one step up; it drops again if the network can't hold it
    });
  }
}
// YouTube takes the same key on its secure address (rtmps, port 443); plain rtmp (port 1935) is the one many mobile and shared lines throttle.
function ytSecure(url) {
  const m = String(url || "").match(/^rtmp:\/\/([ab])\.rtmp\.youtube\.com(?::1935)?(\/live2(?:[/?].*)?)$/i);
  return m ? `rtmps://${m[1].toLowerCase()}.rtmps.youtube.com:443${m[2]}` : null;
}
function startDest(s, out) {
  if (!s || s.ended) return;
  out = normOutput(out);
  if (!validOutput(out)) { sjson(s, { type: "dest", id: out && out.id, state: "error", message: "The server address should start with rtmp:// or rtmps://." }); return; }
  let d = s.dests.get(out.id);
  if (d && d.proc && !d.closed) return;                       // already running
  const aqKeep = d && !d.stopping ? d.aq : null;
  { const sec = ytSecure(out.url); if (sec) { log(`${out.name || "YouTube"}: sending over the secure rtmps:// address instead of plain rtmp:// (same stream key)`); out = { ...out, url: sec }; } }
  d = { ...out, tries: d && !d.stopping ? d.tries : 0, state: "connecting", stopping: false, tail: [], closed: false, live: false, slowCount: 0, health: "bad" };
  if (aqKeep) d.aq = aqKeep;
  d.expected = (out.kbps || s.P.vb) + (out.akbps || s.P.ak);
  s.dests.set(d.id, d);
  // a new sender starts at a full picture; one at a lower quality than the stream is fed by the shared copy at that quality
  d.skip = "start"; d.seam = !!s.o.seamlessAq; d.sp = null; { const pl = sendPlan(s.P, d); d.rend = pl.reV ? pl.key : null; if (d.rend) rendJoin(s, d, pl); }
  let p;
  try { p = spawn(s.P.bin || FFMPEG, senderArgs(s.P, d), { stdio: ["pipe", "ignore", "pipe"], ...NOWIN }); }
  catch (e) { d.state = "retrying"; destMsg(s, d, { message: "Could not start: " + e.message }); d.retry = setTimeout(() => startDest(s, d), 5000); return; }
  d.proc = p; destMsg(s, d, {}); trackProc(p, "Sender: " + (d.name || d.id));
  log(`Starting ${d.name || "destination"}: ${maskUrl(d.url)}${d.maxH && d.maxH < s.P.h ? ` (${d.maxH}p)` : ""}`);
  p.stdin.on("error", () => {});
  p.on("error", () => {});
  let last = 0;
  p.stderr.setEncoding("utf8");
  p.stderr.on("data", chunk => {
    if (d.swapping) return;   // being replaced by a sender at another quality
    for (const line of chunk.split(/\r|\n/)) {
      if (!line.trim()) continue;
      const m = line.match(/time=\s*(-?[\d:.]+).*?bitrate=\s*([\d.]+|N\/A)/);
      if (m) { const t = Date.now(); if (!d.live && /^\d/.test(m[1])) { d.live = true; d.state = "live"; d.tries = 0; d.since = t; destHealth(s, d); }
        if (t - last > 900) { { const z = line.match(/size=\s*(\d+)\s*[kK]i?B/); if (z) { const kB = +z[1]; if (d.szAt && kB >= d.sz) d.out = Math.round((kB - d.sz) * 8.192 / ((t - d.szAt) / 1000)); d.sz = kB; d.szAt = t; } }
          last = t; d.meas = parseFloat(m[2]) || 0;   /* what it really sends. Kept apart from d.kbps, the setting: they used to share one name, so a platform that dropped and reconnected took the measured figure as its new setting (a 4.5 Mbps stream came back as a "copy at 3.6 Mbps", made again by this computer) */
          srcPause(s, d); copyPause(s, d); const sp = line.match(/speed=\s*([\d.]+)/); if (sp) { const v = liveSpeed(d, line); if (v != null) d.slowCount = v < 0.9 ? d.slowCount + 1 : 0; } destHealth(s, d, { time: m[1], kbps: d.meas, snd: d.so ? { holes: d.so.holes, stalls: d.so.stalls, last: d.so.last } : null }); } continue; }
      if (/^\s*(frame=|size=)/.test(line)) continue;
      d.tail.push(line); if (d.tail.length > 20) d.tail.shift();
    }
  });
  p.on("close", code => {
    d.closed = true; rendLeave(s, d); if (d.sp) { clearTimeout(d.sp.timer); if (d.sp.to !== "main") { const R = s.rends && s.rends.get(d.sp.to); if (R) R.subs.delete(d); } d.sp = null; }
    if (d.swapping && !d.stopping && !s.ended) { aqSwap(s, d); return; }
    if (d.stopping || s.ended) { d.state = "stopped"; d.health = ""; destMsg(s, d, {}); log(`Stopped ${d.name || "destination"}`); return; }
    const why = d.tail.filter(l => /error|refused|failed|denied|invalid|unable|forbidden|timed out|broken|reset/i.test(l)).slice(-2).join(" · ") || `connection ended (code ${code})`;
    // never give up by itself: wait a little longer each time (up to 15 s) and connect again
    d.tries++; d.state = "retrying"; d.live = false; const wait = Math.min(10, 1 + 2 * Math.min(d.tries, 5));
    d.health = "bad"; destMsg(s, d, { message: `${why} — trying again in ${wait} s (attempt ${d.tries})`, note: "Reconnecting" });
    log(`${d.name || "Destination"} dropped: ${why}; retrying in ${wait} s`);
    d.retry = setTimeout(() => { if (!s.ended && !s.stopping && s.dests.get(d.id) === d && !d.stopping) startDest(s, d); }, wait * 1000);
  });
}
function stopDest(s, id, quiet) {
  const d = s && s.dests.get(id); if (!d) return;
  d.stopping = true; clearTimeout(d.retry);
  if (d.proc && !d.closed) { try { d.proc.stdin.end(); } catch {} setTimeout(() => { if (!d.closed) try { d.proc.kill("SIGKILL"); } catch {} }, 4000); }
  else if (!quiet) { d.state = "stopped"; destMsg(s, d, {}); }
}
function finishSession(s) {
  if (s.ended) return; s.ended = true; if (session === s) session = null; if (s.tees) for (const r of [...s.tees]) { stopRecording(r); if (!r.ws.closed) r.ws.json({ type: "rec-note", message: "The stream ended, so the recording made from it was finished and saved." }); }
  clearInterval(s.watch);
  mixerStop(s);
  if (s.aSrv) { try { s.aSrv.close(); } catch {} if (s.aSock) { try { s.aSock.destroy(); } catch {} } }
  for (const d of s.dests.values()) stopDest(s, d.id, true);
  if (s.rends) for (const R of [...s.rends.values()]) rendStop(s, R);
  sjson(s, { type: "ended", code: 0, message: "" }); log("Stream ended");
}
function stopSession(s) {
  if (!s || s.ended) return;
  s.stopping = true;
  for (const d of s.dests.values()) stopDest(s, d.id, true);
  if (s.enc) { try { s.enc.stdin.end(); } catch {} const e = s.enc; setTimeout(() => { try { e.kill("SIGKILL"); } catch {} }, 6000); setTimeout(() => finishSession(s), 6500); }
  else finishSession(s);
}


/* ---------------- recording (through the helper, so it can save many formats) ----------------
 * The app sends the program (video + sound) as it records; ffmpeg writes it straight to disk, in the chosen
 * format, as one file until Stop, so even a 6-hour service never fills the memory. */
const REC_PRESETS = {
  "mp4-h264": { label: "MP4 · H.264 + AAC", ext: "mp4", v: "h264", a: "aac" },
  "mp4-hevc": { label: "MP4 · H.265/HEVC + AAC (half the size)", ext: "mp4", v: "hevc", a: "aac" },
  "mkv-h264": { label: "MKV · H.264 + AAC (safe if the power fails)", ext: "mkv", v: "h264", a: "aac" },
  "mkv-hevc": { label: "MKV · H.265/HEVC + AAC (small, safe)", ext: "mkv", v: "hevc", a: "aac" },
  "ts-h264": { label: "TS · H.264 + AAC (broadcast, safe if the power fails)", ext: "ts", v: "h264", a: "aac" },
  "mov-h264": { label: "MOV · H.264 + AAC (Mac, Final Cut)", ext: "mov", v: "h264", a: "aac" },
  "mov-prores": { label: "MOV · ProRes 422 + PCM (editing, very large)", ext: "mov", v: "prores", a: "pcm" },
  "mxf-dnxhr": { label: "MXF · DNxHR HQ + PCM (Avid, Premiere, DaVinci; very large)", ext: "mxf", v: "dnxhr", a: "pcm" },
  "avi-h264": { label: "AVI · H.264 + MP3 (older software)", ext: "avi", v: "h264", a: "mp3" },
  "mp4-av1": { label: "MP4 · AV1 + AAC (smallest files, needs a strong computer)", ext: "mp4", v: "av1", a: "aac" },
  "webm-vp9": { label: "WebM · VP9 + Opus (for the web)", ext: "webm", v: "vp9", a: "opus" },
  "mp3": { label: "Sermon audio · MP3", ext: "mp3", v: null, a: "mp3" },
  "m4a": { label: "Sermon audio · M4A (AAC)", ext: "m4a", v: null, a: "aac" },
  "wav": { label: "Sermon audio · WAV (uncompressed)", ext: "wav", v: null, a: "pcm" },
};
let encList = null;
function ffEncoders() {
  if (encList) return encList;
  try { encList = require("child_process").execFileSync(FFMPEG, ["-hide_banner", "-encoders"], { encoding: "utf8", windowsHide: true, timeout: 10000 }); } catch { encList = ""; }
  return encList;
}
const hasEnc = n => new RegExp("\\s" + n + "\\s").test(ffEncoders());
function hevcEncoder(sw) { if (sw) return hasEnc("libx265") ? "libx265" : null; const hw = { h264_nvenc: "hevc_nvenc", h264_qsv: "hevc_qsv", h264_amf: "hevc_amf", h264_videotoolbox: "hevc_videotoolbox" }[hwEncoder]; return hw && hasEnc(hw) ? hw : hasEnc("libx265") ? "libx265" : null; }
function av1Encoder(sw) { if (sw) return hasEnc("libsvtav1") ? "libsvtav1" : hasEnc("libaom-av1") ? "libaom-av1" : null; const hw = { h264_nvenc: "av1_nvenc", h264_qsv: "av1_qsv", h264_amf: "av1_amf" }[hwEncoder]; return hw && hasEnc(hw) ? hw : hasEnc("libsvtav1") ? "libsvtav1" : hasEnc("libaom-av1") ? "libaom-av1" : null; }
function recAvailable() {
  const ok = {};
  for (const [k, p] of Object.entries(REC_PRESETS)) {
    ok[k] = !p.v || p.v === "h264" ? true : p.v === "hevc" ? !!hevcEncoder() : p.v === "av1" ? !!av1Encoder() : p.v === "prores" ? hasEnc("prores_ks") : p.v === "dnxhr" ? hasEnc("dnxhd") : p.v === "vp9" ? hasEnc("libvpx-vp9") : false;
    if (p.a === "mp3" && !hasEnc("libmp3lame")) ok[k] = false;
  }
  return ok;
}
function defaultRecDir() { const base = path.join(os.homedir(), process.platform === "darwin" ? "Movies" : "Videos"); return path.join(fs.existsSync(base) ? base : os.homedir(), "TRMWO Recordings"); }
function recArgs(o, out) {
  const pr = REC_PRESETS[o.preset] || REC_PRESETS["mkv-h264"], fps = [24, 25, 30, 50, 60].includes(+o.fps) ? +o.fps : 30;
  const kb = Math.max(1000, Math.min(80000, +o.videoKbps || 8000)), ak = Math.max(64, Math.min(320, Math.round((+o.audioBps || 192000) / 1000)));
  const args = ["-hide_banner", "-loglevel", "info", "-stats_period", "2", "-fflags", "+genpts", ...inQueue(FFMPEG, 1024), "-i", "pipe:0"];
  if (pr.v) {
    args.push("-map", "0:v:0", "-map", "0:a:0?");
    const rate = ["-b:v", kb + "k", "-maxrate", Math.round(kb * 1.3) + "k", "-bufsize", kb * 2 + "k", "-r", String(fps), "-g", String(fps * 2)];
    if (pr.v === "h264") args.push(...(o.inputH264 ? ["-c:v", "copy", ...(pr.ext === "avi" || pr.ext === "ts" ? ["-bsf:v", "h264_mp4toannexb"] : [])] : encArgs(o.encoder === "software" ? "libx264" : (hwEncoder || "libx264"), kb, fps, +o.height || 1080, { preset: "veryfast" })));
    else if (pr.v === "hevc") { const e = hevcEncoder(o.encoder === "software") || hevcEncoder(); args.push("-c:v", e, ...(e === "libx265" ? ["-preset", "fast", "-x265-params", "log-level=error"] : []), ...rate, "-pix_fmt", e === "hevc_qsv" || e === "hevc_amf" ? "nv12" : "yuv420p", ...(pr.ext === "mp4" || pr.ext === "mov" ? ["-tag:v", "hvc1"] : [])); }
    else if (pr.v === "av1") { const e = av1Encoder(o.encoder === "software") || av1Encoder(); args.push("-c:v", e, ...(e === "libsvtav1" ? ["-preset", "10"] : e === "libaom-av1" ? ["-cpu-used", "8", "-row-mt", "1"] : []), ...rate, "-pix_fmt", "yuv420p"); }
    else if (pr.v === "prores") args.push("-c:v", "prores_ks", "-profile:v", "2", "-vendor", "apl0", "-pix_fmt", "yuv422p10le", "-r", String(fps));
    else if (pr.v === "dnxhr") args.push("-c:v", "dnxhd", "-profile:v", "dnxhr_hq", "-pix_fmt", "yuv422p", "-r", String(fps));
    else if (pr.v === "vp9") args.push("-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1", ...rate);
  } else args.push("-map", "0:a:0", "-vn");
  if (pr.a === "aac") args.push("-c:a", "aac", "-b:a", ak + "k", "-ar", "48000");
  else if (pr.a === "mp3") args.push("-c:a", "libmp3lame", "-b:a", Math.min(320, ak) + "k", "-ar", "48000");
  else if (pr.a === "opus") args.push("-c:a", "libopus", "-b:a", ak + "k");
  else if (pr.a === "pcm") args.push("-c:a", pr.ext === "mxf" ? "pcm_s16le" : "pcm_s16le", "-ar", "48000");
  if (pr.ext === "mp4" || pr.ext === "mov" || pr.ext === "m4a") args.push("-movflags", "+frag_keyframe+empty_moov+default_base_moof");   // still playable if the recording is cut off
  args.push("-flush_packets", "1");   // every piece goes to the disk at once, so a crash or power cut loses a second at most, even on a quiet picture
  args.push("-y", out);
  return { args, pr };
}
// minimise or maximise (toggle) the app's own window
function winAction(act, pid) {
  return new Promise(resolve => {
    const run = (cmd, args) => require("child_process").execFile(cmd, args, { timeout: 8000, windowsHide: true }, err => resolve(!err));
    if (process.platform === "win32") {
      const n = act === "min" ? "6" : "max";
      const ps = `Add-Type @'
using System;using System.Runtime.InteropServices;
public class TrmwoW{[DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr h,int n);[DllImport("user32.dll")]public static extern bool IsZoomed(IntPtr h);}
'@
$h=[IntPtr]::Zero;$p=Get-Process -Id ${+pid} -ErrorAction SilentlyContinue;if($p){$h=$p.MainWindowHandle}
if($h -eq [IntPtr]::Zero){$q=Get-Process msedge,chrome -ErrorAction SilentlyContinue|Where-Object{$_.MainWindowTitle -eq 'Revival Studio'}|Select-Object -First 1;if($q){$h=$q.MainWindowHandle}}
if($h -ne [IntPtr]::Zero){if('${n}' -eq 'max'){if([TrmwoW]::IsZoomed($h)){[void][TrmwoW]::ShowWindowAsync($h,9)}else{[void][TrmwoW]::ShowWindowAsync($h,3)}}else{[void][TrmwoW]::ShowWindowAsync($h,6)}}else{exit 1}`;
      return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps]);
    }
    if (process.platform === "darwin") {
      const w = `window 1 of (first process whose unix id is ${+pid})`;
      const sc = act === "min" ? `tell application "System Events" to set value of attribute "AXMinimized" of ${w} to true`
        : `tell application "System Events" to set value of attribute "AXFullScreen" of ${w} to (not (value of attribute "AXFullScreen" of ${w}))`;
      return run("/usr/bin/osascript", ["-e", sc]);
    }
    resolve(false);
  });
}
// bytes received and sent by this computer on all its network connections (for the speed meter)
function netTotals() {
  return new Promise(resolve => {
    const done = (rx, tx) => resolve(rx || tx ? { rx, tx } : { rx: null, tx: null });
    try {
      if (process.platform === "linux") {
        let rx = 0, tx = 0;
        for (const l of fs.readFileSync("/proc/net/dev", "utf8").split("\n").slice(2)) { const m = l.trim().split(/[:\s]+/); if (m.length > 10 && m[0] !== "lo") { rx += +m[1] || 0; tx += +m[9] || 0; } }
        return done(rx, tx);
      }
      const cmd = process.platform === "win32" ? ["netstat", ["-e"]] : ["netstat", ["-ib"]];
      require("child_process").execFile(cmd[0], cmd[1], { timeout: 4000, windowsHide: true }, (err, out) => {
        if (err || !out) return done(0, 0);
        if (process.platform === "win32") { const l = out.split(/\r?\n/).find(x => /^\S.*?\s(\d{4,})\s+(\d{4,})\s*$/.test(x)); const m = l && l.match(/(\d+)\s+(\d+)\s*$/);
          if (m) return done(+m[1], +m[2]);
          // netstat gave nothing readable (another language, or blocked): ask the network adapters directly
          return require("child_process").execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "$a=Get-NetAdapterStatistics -ErrorAction SilentlyContinue;\"$((($a|Measure-Object ReceivedBytes -Sum).Sum)) $((($a|Measure-Object SentBytes -Sum).Sum))\""], { timeout: 6000, windowsHide: true }, (e2, o2) => { const q = !e2 && /(\d+)\s+(\d+)/.exec(o2 || ""); done(q ? +q[1] : 0, q ? +q[2] : 0); }); }
        const seen = new Set(); let rx = 0, tx = 0; const lines = out.split("\n"), head = (lines[0] || "").trim().split(/\s+/), iI = head.indexOf("Ibytes"), oI = head.indexOf("Obytes");
        for (const l of lines.slice(1)) { const c = l.trim().split(/\s+/); if (!c[0] || c[0].startsWith("lo") || seen.has(c[0]) || !/<Link/.test(l)) continue; seen.add(c[0]); const off = c.length - head.length; rx += +c[iI + off] || 0; tx += +c[oI + off] || 0; }
        done(rx, tx);
      });
    } catch { done(0, 0); }
  });
}

/* ---------------- stream keys, kept sealed ----------------
 * Stream keys are kept here, encrypted with this computer's own protection for the signed-in user: Electron's safeStorage in the
 * desktop app (Windows Data Protection on Windows, the Keychain on a Mac), Windows Data Protection through PowerShell for the browser
 * version on Windows, the Keychain for the browser version on a Mac. The app's page only ever holds a placeholder ({{vault:<id>}});
 * the key is put into the address here, just before connecting, and is the same key the platform gave (nothing about it changes).
 * Each key is checked straight after it is sealed (opened again and compared): one that can't be opened again is never relied on,
 * it is kept in a private file instead (as before, no worse). A key sealed on one computer or Windows account can't be opened on
 * another: paste it again there. */
const VAULT = { mem: new Map(), file: null };
const vaultPath = () => path.join(DATA_DIR, "stream-keys.json");
function vaultLoad() { if (VAULT.file) return VAULT.file; try { VAULT.file = JSON.parse(fs.readFileSync(vaultPath(), "utf8")) || {}; } catch { VAULT.file = {}; } return VAULT.file; }
function vaultWrite() { try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(vaultPath(), JSON.stringify(VAULT.file || {}, null, 1), { mode: 0o600 }); } catch (e) { log("Couldn't save the stream keys: " + e.message); } }
function electronSafe() { try { if (!process.versions.electron) return null; const ss = require("electron").safeStorage; return ss && ss.isEncryptionAvailable() ? ss : null; } catch { return null; } }
function psRun(script, input) { return new Promise(res => { let out = "", p; try { p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { stdio: ["pipe", "pipe", "ignore"], ...NOWIN }); } catch { return res(null); }
  const t = setTimeout(() => { try { p.kill(); } catch {} }, 20000); p.stdout.on("data", d => out += d); p.on("close", c => { clearTimeout(t); res(c === 0 && out.trim() ? out.trim() : null); }); p.on("error", () => { clearTimeout(t); res(null); }); try { p.stdin.end(input); } catch {} }); }
const DPAPI = op => `Add-Type -AssemblyName System.Security; $i=[Console]::In.ReadToEnd().Trim(); $b=[Convert]::FromBase64String($i); $o=[Security.Cryptography.ProtectedData]::${op}($b,$null,'CurrentUser'); [Convert]::ToBase64String($o)`;
const kcRun = args => new Promise(res => execFile("security", args, { timeout: 20000 }, (e, so) => res(e ? null : String(so).replace(/\n$/, ""))));
const KC = "Revival Studio stream key";
const VAULT_HOW = { os: "encrypted by this computer", dpapi: "encrypted by Windows", keychain: "in the Mac Keychain", file: "in a private file (this computer can't encrypt it)" };
async function vaultSeal(id, key) {
  const ss = electronSafe(); if (ss) { try { return { how: "os", data: ss.encryptString(key).toString("base64") }; } catch {} }
  if (process.platform === "win32") { const r = await psRun(DPAPI("Protect"), Buffer.from(key).toString("base64")); if (r) return { how: "dpapi", data: r }; }
  if (process.platform === "darwin") { const ok = await kcRun(["add-generic-password", "-U", "-a", id, "-s", KC, "-w", key]); if (ok !== null) return { how: "keychain", data: "" }; }
  return { how: "file", data: Buffer.from(key).toString("base64") };
}
async function vaultOpen(id, e) {
  try {
    if (e.how === "os") { const ss = electronSafe(); return ss ? ss.decryptString(Buffer.from(e.data, "base64")) : null; }
    if (e.how === "dpapi") { const r = await psRun(DPAPI("Unprotect"), e.data); return r ? Buffer.from(r, "base64").toString() : null; }
    if (e.how === "keychain") return await kcRun(["find-generic-password", "-a", id, "-s", KC, "-w"]);
    if (e.how === "file") return Buffer.from(e.data, "base64").toString();
  } catch {}
  return null;
}
async function vaultSet(id, key) {
  const sealed = await vaultSeal(id, key), back = await vaultOpen(id, sealed);
  const ent = back === key ? sealed : { how: "file", data: Buffer.from(key).toString("base64") };
  vaultLoad()[id] = { ...ent, end: key.slice(-4), at: Date.now() }; vaultWrite(); VAULT.mem.set(id, key);
  log(`Stream key saved (${id}): ${VAULT_HOW[ent.how]}`);
  return { ok: true, end: key.slice(-4), how: ent.how, sealed: ent.how !== "file" };
}
async function vaultGet(id) { if (VAULT.mem.has(id)) return VAULT.mem.get(id); const e = vaultLoad()[id]; if (!e) return null; const k = await vaultOpen(id, e); if (k) VAULT.mem.set(id, k); return k || null; }
function vaultClear(id) { const f = vaultLoad(), e = f[id]; if (e && e.how === "keychain") kcRun(["delete-generic-password", "-a", id, "-s", KC]); delete f[id]; vaultWrite(); VAULT.mem.delete(id); log(`Stream key forgotten (${id})`); }
/* the saved keys put into a platform's address, just before connecting; { vaultMiss } when a saved key can't be opened here */
async function vaultFill(o) {
  if (!o || typeof o.url !== "string" || o.url.indexOf("{{vault:") < 0) return o;
  let url = o.url;
  for (const m of [...o.url.matchAll(/\{\{vault:([\w-]{1,40})\}\}/g)]) { const k = await vaultGet(m[1]); if (!k) return { ...o, vaultMiss: m[1] }; url = url.split(m[0]).join(k); }
  return { ...o, url };
}
function keysRoute(req, res, p) {
  const send = (c, o) => { res.writeHead(c, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
  if (req.headers["x-trmwo"] !== "keys") return send(403, { error: "forbidden" });
  if (p === "/keys/state" && req.method === "GET") { const o = {}; for (const [id, e] of Object.entries(vaultLoad())) o[id] = { end: e.end, how: e.how, sealed: e.how !== "file" };
    return send(200, { ok: true, keys: o, can: electronSafe() ? "os" : process.platform === "win32" ? "dpapi" : process.platform === "darwin" ? "keychain" : "file" }); }
  if (req.method !== "POST") return send(405, { error: "method" });
  let b = ""; req.on("data", c => { b += c; if (b.length > 1e4) req.destroy(); });
  req.on("end", async () => { let j = {}; try { j = JSON.parse(b || "{}"); } catch {}
    const id = String(j.id || ""); if (!/^[\w-]{1,40}$/.test(id)) return send(400, { error: "id" });
    if (p === "/keys/set") { const key = String(j.key || "").trim(); if (!key || key.length > 500 || /\s/.test(key)) return send(400, { error: "That doesn't look like a stream key." }); return send(200, await vaultSet(id, key)); }
    if (p === "/keys/clear") { vaultClear(id); return send(200, { ok: true }); }
    if (p === "/keys/reveal") { const k = await vaultGet(id); return k ? send(200, { ok: true, key: k }) : send(404, { error: "The saved key can't be opened on this computer. Paste it again." }); }
    send(404, { error: "unknown" }); });
}
const activeRecs = new Set();
/* Virality (and other work done afterwards) uses the graphics card when there is one, except while live or recording: then the card is
   left to the stream, so making a Short can never cause a stutter on air. */
function onAirNow() { return !!(session && !session.ended) || !!native || activeRecs.size > 0; }   // (native: a stream going out through the native engine)
const gpuDecode = () => hwEncoder && !onAirNow() ? ["-hwaccel", "auto"] : [];   // unpacking video on the card; falls back to the processor by itself
function startRecording(ws, o) {
  const pr = REC_PRESETS[o.preset]; if (!pr) { ws.json({ type: "rec-error", message: "Unknown recording format." }); return null; }
  const dir = o.folder && String(o.folder).trim() ? String(o.folder).trim() : defaultRecDir();
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); } catch (e) { ws.json({ type: "rec-error", message: "Can't save in “" + dir + "”: " + e.message }); return null; }
  const name = String(o.name || "TRMWO Service").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "TRMWO Service";
  let out = path.join(dir, name + "." + pr.ext);
  for (let i = 2; fs.existsSync(out) && i < 1000; i++) out = path.join(dir, `${name} (${i}).${pr.ext}`);   // never overwrite an earlier recording
  // "From the stream": no second encode; the stream's own picture and sound are saved as they go out (only while live)
  if (o.fromStream) { if (!session || session.ended) { ws.json({ type: "rec-error", message: "Recording from the stream works only while you are live. Go live first, or choose the built-in recorder in Recording settings." }); return null; }
    out = out.replace(/\.[^.\\/]+$/, ".mkv"); for (let i = 2; fs.existsSync(out) && i < 1000; i++) out = path.join(dir, `${name} (${i}).mkv`); }
  const { args } = o.fromStream ? { args: ["-hide_banner", "-loglevel", "info", "-stats_period", "1", "-fflags", "+genpts+discardcorrupt", "-analyzeduration", "2500000", "-probesize", "2000000", "-f", "mpegts", "-i", "pipe:0", "-map", "0:v:0", "-map", "0:a:0?", "-c", "copy", "-f", "matroska", out] } : recArgs(o, out);
  let ff; try { ff = spawn(FFMPEG, args, { stdio: ["pipe", "ignore", "pipe"], ...NOWIN }); } catch (e) { ws.json({ type: "rec-error", message: "Couldn't start the recorder: " + e.message }); return null; }
  const r = { ws, ff, out, dir, tail: [], start: Date.now(), ended: false, bytes: 0 }; trackProc(ff, "Recorder");
  activeRecs.add(r);
  if (o.fromStream) { r.fromStream = true; r.sess = session; (session.tees || (session.tees = new Set())).add(r); }
  ff.stdin.on("error", () => {}); ff.on("error", () => {});
  ff.stderr.setEncoding("utf8");
  ff.stderr.on("data", c => { for (const l of c.split(/\r|\n/)) { if (!l.trim()) continue; const m = l.match(/size=\s*(\d+)\s*[kK]i?B.*?time=\s*([\d:.]+)/); if (m) { r.bytes = +m[1] * 1024; if (!ws.closed) ws.json({ type: "rec-stats", bytes: r.bytes, time: m[2] }); continue; } r.tail.push(l); if (r.tail.length > 20) r.tail.shift(); } });
  ff.on("close", code => { r.ended = true; activeRecs.delete(r); if (r.sess && r.sess.tees) r.sess.tees.delete(r); const ok = code === 0 || r.stopping; if (!ws.closed) ws.json({ type: "rec-ended", ok, path: r.out, message: ok ? "" : r.tail.filter(l => /error|invalid|failed/i.test(l)).slice(-2).join(" · ") }); log(`Recording ${ok ? "saved" : "stopped with a problem"}: ${r.out}`); });
  log(`Recording to ${out} (${pr.label})`);
  ws.json({ type: "rec-ready", path: out });
  return r;
}
function recData(r, data) { if (r && !r.ended && !r.stopping && !r.fromStream) r.ff.stdin.write(data); }
function stopRecording(r) { if (!r || r.ended || r.stopping) return; r.stopping = true; try { r.ff.stdin.end(); } catch {} setTimeout(() => { if (!r.ended) try { r.ff.kill("SIGKILL"); } catch {} }, 20000); }
/* ---------------- lossless sound backup: the programme sound saved as a FLAC file next to the recording ---------------- */
function startBackup(ws, o) {
  const dir = o.folder && String(o.folder).trim() ? String(o.folder).trim() : defaultRecDir();
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); } catch (e) { ws.json({ type: "bak-error", message: "Can't save in “" + dir + "”: " + e.message }); return null; }
  const name = String(o.name || "TRMWO Service").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "TRMWO Service";
  let out = path.join(dir, name + " (sound, lossless).flac");
  for (let i = 2; fs.existsSync(out) && i < 1000; i++) out = path.join(dir, `${name} (sound, lossless) (${i}).flac`);
  const rate = Math.max(8000, Math.min(192000, +o.rate || 48000));
  let ff; try { ff = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-f", "f32le", "-ar", String(rate), "-ac", "2", "-i", "pipe:0", "-c:a", "flac", "-sample_fmt", "s32", "-bits_per_raw_sample", "24", "-compression_level", "5", "-y", out], { stdio: ["pipe", "ignore", "pipe"], ...NOWIN }); }
  catch (e) { ws.json({ type: "bak-error", message: "Couldn't start the sound backup: " + e.message }); return null; }
  const r = { ws, ff, out, ended: false, stopping: false, tail: [] }; trackProc(ff, "Sound backup");
  ff.stdin.on("error", () => {}); ff.on("error", () => {}); ff.stderr.setEncoding("utf8"); ff.stderr.on("data", c => { r.tail.push(c.trim()); if (r.tail.length > 10) r.tail.shift(); });
  ff.on("close", code => { r.ended = true; const ok = code === 0 || r.stopping; if (!ws.closed) ws.json({ type: "bak-ended", ok, path: out, message: ok ? "" : r.tail.join(" ").slice(0, 200) }); log(`Sound backup ${ok ? "saved" : "stopped with a problem"}: ${out}`); });
  log(`Lossless sound backup to ${out}`); ws.json({ type: "bak-ready", path: out }); return r;
}
function stopBackup(r) { if (!r || r.ended || r.stopping) return; r.stopping = true; try { r.ff.stdin.end(); } catch {} setTimeout(() => { if (!r.ended) try { r.ff.kill("SIGKILL"); } catch {} }, 20000); }
/* ---------------- daily backup of the app's settings, songs and set lists (kept outside the app, so a reinstall or a cleared browser cannot lose them) ---------------- */
const BACKUP_DIR = path.join(DATA_DIR, "backups");
function backupRoute(p, j) {
  try {
    if (p === "/backup-save") {
      const text = typeof j.text === "string" ? j.text : ""; if (text.length < 2 || text.length > 24e6) return { error: "Nothing to back up." };
      JSON.parse(text); fs.mkdirSync(BACKUP_DIR, { recursive: true });
      const tag = String(j.tag || "").replace(/[^a-z0-9-]/gi, "").slice(0, 20), d = new Date(), z = n => String(n).padStart(2, "0");
      const name = `TRMWO-backup-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}${tag ? "-" + tag : ""}.json`;
      fs.writeFileSync(path.join(BACKUP_DIR, name + ".tmp"), text); fs.renameSync(path.join(BACKUP_DIR, name + ".tmp"), path.join(BACKUP_DIR, name));
      const all = fs.readdirSync(BACKUP_DIR).filter(f => /^TRMWO-backup-.*\.json$/.test(f)).map(f => ({ f, t: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t);
      for (const x of all.slice(14)) try { fs.unlinkSync(path.join(BACKUP_DIR, x.f)); } catch {}
      return { ok: true, name, dir: BACKUP_DIR };
    }
    if (p === "/backup-list") {
      let list = []; try { list = fs.readdirSync(BACKUP_DIR).filter(f => /^TRMWO-backup-.*\.json$/.test(f)).map(f => { const st = fs.statSync(path.join(BACKUP_DIR, f)); return { name: f, size: st.size, time: st.mtimeMs }; }).sort((a, b) => b.time - a.time); } catch {}
      return { list, dir: BACKUP_DIR };
    }
    if (p === "/backup-get") {
      const n = String(j.name || ""); if (!/^TRMWO-backup-[A-Za-z0-9-]+\.json$/.test(n)) return { error: "Bad name." };
      return { text: fs.readFileSync(path.join(BACKUP_DIR, n), "utf8") };
    }
  } catch (e) { return { error: String(e && e.message || e) }; }
  return { error: "Not found" };
}
/* ---------------- sermon clips ----------------
 * A clip is cut from the recording file that is already being written (no extra encoding while live).
 * Clips are made one at a time at the lowest priority, and wait while the computer is busy, so the stream and the
 * recording are never slowed. Vertical clips (9:16) can have the captions and the verse burned in. */
const CLIPS = { jobs: [], busy: false, seq: 0 };
function clipsDir(src) { return path.join(path.dirname(src), "Clips"); }
function assTime(s) { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, c = Math.round((s % 60) * 100); return `${h}:${String(m).padStart(2, "0")}:${String(Math.floor(c / 100)).padStart(2, "0")}.${String(c % 100).padStart(2, "0")}`; }
function assWrap(t, n) { const w = String(t).replace(/[{}\\\r\n]+/g, " ").trim().split(/\s+/), out = []; let l = ""; for (const x of w) { if ((l + " " + x).trim().length > n && l) { out.push(l); l = x; } else l = (l + " " + x).trim(); } if (l) out.push(l); return out.join("\\N"); }
function clipAss(job) {
  const W = job.vertical ? 1080 : 1920, H = job.vertical ? 1920 : 1080, fs_ = job.vertical ? 74 : 56, wrap = job.vertical ? 22 : 42;
  let s = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 2\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\n`;
  // caption looks: clean (white), glow (cyan), bold (big yellow capitals), pop (pink edge, bounces in), karaoke (words light up as they are said)
  const st = ["glow", "bold", "pop", "karaoke"].includes(job.style) ? job.style : "clean", mv = job.vertical ? 330 : 90;
  const CS = {
    clean:   [fs_, "&H00FFFFFF", "&H00FFFFFF", "&H00000000", 6, 2],
    glow:    [fs_, "&H00FFD36F", "&H00FFFFFF", "&H00804000", 7, 0],
    bold:    [Math.round(fs_ * 1.22), "&H004DD3FF", "&H00FFFFFF", "&H00000000", 9, 3],
    pop:     [Math.round(fs_ * 1.05), "&H00FFFFFF", "&H00FFFFFF", "&H009A4FFF", 8, 2],
    karaoke: [Math.round(fs_ * 1.05), "&H004DD3FF", "&H00FFFFFF", "&H00000000", 7, 2]
  }[st];
  s += `Style: Cap,Arial,${CS[0]},${CS[1]},${CS[2]},${CS[3]},&H80000000,-1,0,0,0,100,100,0,0,1,${CS[4]},${CS[5]},2,60,60,${mv},1\n`;
  s += `Style: Top,Arial,${Math.round(fs_ * .5)},&H0030B0F2,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,2,0,1,3,1,8,40,40,${job.vertical ? 140 : 50},1\n`;
  s += `Style: Ref,Arial,${Math.round(fs_ * .62)},&H0030B0F2,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,4,1,2,40,40,${job.vertical ? 170 : 40},1\n\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n`;
  const end = assTime(job.dur);
  if (job.title) s += `Dialogue: 0,${assTime(0)},${end},Top,,0,0,0,,${assWrap(job.title, 40)}\n`;
  if (job.ref) s += `Dialogue: 0,${assTime(0)},${end},Ref,,0,0,0,,${assWrap(job.ref, 40)}\n`;
  if (job.captions) for (const c of job.caps) { const a = c.s - job.start, b = Math.min(job.dur, c.e - job.start); if (b <= 0 || a >= job.dur || !String(c.t || "").trim()) continue; const b2 = Math.max(a + .6, b); let tx = assWrap(c.t, wrap);
    if (st === "bold") tx = tx.toUpperCase();
    if (st === "glow") tx = "{\\blur4}" + tx;
    if (st === "pop") tx = "{\\fad(80,60)\\fscx70\\fscy70\\t(0,170,\\fscx100\\fscy100)}" + tx;
    if (st === "karaoke") { const ws = String(c.t).replace(/[{}\\\r\n]+/g, " ").trim().split(/\s+/).filter(Boolean), cs = Math.max(8, Math.round((b2 - a) * 100 / Math.max(1, ws.length))); let ln = 0; tx = ws.map(w => { const br = ln + w.length > wrap && ln > 0; ln = br ? w.length : ln + w.length + 1; return (br ? "\\N" : "") + `{\\k${cs}}${w}`; }).join(" ").replace(/ \\N/g, "\\N"); }
    s += `Dialogue: 0,${assTime(a)},${assTime(b2)},Cap,,0,0,0,,${tx}\n`; }
  return s;
}
// the speaker's position (0 to 1 across the picture) noted while recording becomes a smooth crop for vertical clips
function clipTrackExpr(track, start, dur) {
  let pts = (track || []).map(q => [q[0] - start, Math.min(1, Math.max(0, q[1]))]).filter(q => q[0] >= -3 && q[0] <= dur + 3).sort((a, b) => a[0] - b[0]);
  if (pts.length < 3) return null;
  const sm = pts.map((p, i) => { let a = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(pts.length - 1, i + 2); k++) { a += pts[k][1]; n++; } return [p[0], a / n]; });
  const key = [[0, sm[0][1]]];
  for (const p of sm) { const l = key[key.length - 1]; if (p[0] <= 0) { key[0][1] = p[1]; continue; } if (Math.abs(p[1] - l[1]) > .035 || p[0] - l[0] >= 6) { if (p[0] - l[0] > 1.2) key.push([p[0], p[1]]); } }
  const L = key[key.length - 1]; if (L[0] < dur) key.push([dur + 1, L[1]]);
  const f = (v, n) => v.toFixed(n);
  let ex = f(key[key.length - 1][1], 4);
  for (let i = key.length - 2; i >= 0; i--) { const [t0, x0] = key[i], [t1, x1] = key[i + 1]; ex = `if(lt(t,${f(t1, 2)}),(${f(x0, 4)}+(${f(x1 - x0, 5)})*(t-${f(t0, 2)})/${f(Math.max(.05, t1 - t0), 2)}),${ex})`; }
  return ex;
}
function clipRun(job) {
  return new Promise(async res => {
    const note = (st, extra) => Object.assign(job, { state: st }, extra || {});
    const lim = os.cpus().length;
    while (!job.cancel) {   // wait while the computer is busy, longest while a stream or recording is running
      const live = onAirNow(), c = cpuTotal() || 0;
      if (c < (live ? 65 : 92)) break;
      note("waiting", { why: live ? "the stream is busy" : "the computer is busy" }); await new Promise(r => setTimeout(r, 4000));
    }
    if (job.cancel) { note("cancelled"); return res(); }
    const dir = job.pack ? path.join(packDir(job.src), "Clips") : clipsDir(job.src); try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { note("failed", { err: "Can't make the Clips folder: " + e.message }); return res(); }
    let out = path.join(dir, job.name + ".mp4"); for (let i = 2; fs.existsSync(out) && i < 500; i++) out = path.join(dir, `${job.name} (${i}).mp4`);
    const wantAss = job.captions || job.title || job.ref, assOk = hasFilter(FFMPEG, "subtitles") || hasFilter(FFMPEG, "ass");
    let ass = null; if (wantAss && assOk) { ass = path.join(dir, ".clip-" + job.id + ".ass"); try { fs.writeFileSync(ass, clipAss(job), "utf8"); } catch { ass = null; } }
    else if (wantAss) job.note = "This ffmpeg can't burn captions in, so the clip has none.";
    const vf = [];
    const trackEx = job.vertical ? clipTrackExpr(job.track, job.start, job.dur) : null;
    if (trackEx) job.note = (job.note ? job.note + " · " : "") + "following the speaker";
    if (job.vertical) vf.push(trackEx ? `crop=w='min(iw,ih*9/16)':h=ih:x='clip((${trackEx})*iw-ow/2,0,iw-ow)':y=0` : "crop='min(iw,ih*9/16)':ih", "scale=1080:1920:flags=bilinear,setsar=1"); else vf.push("scale=1920:1080:force_original_aspect_ratio=decrease:flags=bilinear,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1");
    if (ass) vf.push("subtitles=" + path.basename(ass));
    const gpu = job.enc === "hardware" || (job.enc === "auto" && !onAirNow()), hwOk = gpu && hwEncoder; if (hwOk) job.note = (job.note ? job.note + " · " : "") + "made on the graphics card";
    const v = hwOk ? encArgs(hwEncoder, 6000, 30, 1920, {}) : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-threads", String(Math.max(1, Math.min(2, lim >> 2)))];
    const args = ["-hide_banner", "-loglevel", "error", "-progress", "pipe:1", "-nostats", ...(hwOk ? ["-hwaccel", "auto"] : []), "-ss", String(Math.max(0, job.start)), "-t", String(job.dur), "-i", job.src, "-vf", vf.join(","), ...v, "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", "-y", out];
    let ff; try { ff = spawn(FFMPEG, args, { stdio: ["ignore", "pipe", "pipe"], cwd: dir, ...NOWIN }); } catch (e) { note("failed", { err: e.message }); return res(); }
    try { os.setPriority(ff.pid, os.constants.priority.PRIORITY_LOW); } catch {}   // lowest priority: everything else goes first
    job.ff = ff; note("cutting", { pct: 0, out });
    let err = ""; ff.stderr.on("data", c => { err += c; if (err.length > 4000) err = err.slice(-2000); });
    ff.stdout.on("data", c => { const m = String(c).match(/out_time_(?:us|ms)=(\d+)/g); if (m) { const us = +m[m.length - 1].split("=")[1]; job.pct = Math.max(0, Math.min(99, Math.round(100 * us / 1e6 / job.dur))); } });
    ff.on("error", e => { note("failed", { err: e.message }); });
    ff.on("close", code => { try { ass && fs.unlinkSync(ass); } catch {} job.ff = null;
      if (job.cancel) { try { fs.unlinkSync(out); } catch {} note("cancelled"); }
      else if (code === 0 && fs.existsSync(out)) note("ready", { pct: 100, out, size: fs.statSync(out).size });
      else note("failed", { err: err.split(/\n/).filter(Boolean).slice(-2).join(" ") || "ffmpeg stopped (code " + code + ")" });
      res(); });
  });
}
async function clipPump() {
  if (CLIPS.busy) return; CLIPS.busy = true;
  try { for (let j; (j = CLIPS.jobs.find(x => x.state === "queued" || x.state === "waiting")); ) await clipRun(j); } finally { CLIPS.busy = false; }
}
/* ---------------- sermon pack: one folder after the service with the video, an MP3, the transcript, the verses used and the clips ---------------- */
const PACK = { job: null };
function packDir(src) { return path.join(path.dirname(src), path.basename(src).replace(/\.[^.]+$/, "") + " - Sermon pack"); }
function packView() { const j = PACK.job; if (!j) return { job: null }; return { job: { id: j.id, state: j.state, steps: j.steps, dir: j.dir, err: j.err || "" } }; }


/* ---------------- "Test this computer": how fast this computer can make the stream's picture, send it and save it ---------------- */
const BENCH = { job: null };
function benchEnc(name, w, h, fps, secs) { return new Promise(res => {
  const kb = h >= 2160 ? 25000 : h >= 1080 ? 6000 : 4000, t0 = Date.now(); let err = "", speed = 0, p;
  try { p = spawn(FFMPEG, ["-hide_banner", "-nostats", "-progress", "pipe:2", "-f", "lavfi", "-i", `testsrc2=s=${w}x${h}:r=${fps}:d=${secs}`,
    // a moving test picture with grain (like a real camera), made cheaply so the source itself never limits the result (geq made it 0.5× on its own)
    "-vf", "noise=alls=12:allf=t,format=yuv420p", ...encArgs(name, kb, fps, h, {}), "-f", "null", "-"], { stdio: ["ignore", "ignore", "pipe"], ...NOWIN }); }
  catch (e) { return res({ name, ok: false, err: e.message }); }
  p.stderr.on("data", d => { const t = String(d); err = (err + t).slice(-600); const m = /speed=\s*([\d.]+)x/.exec(t); if (m) speed = +m[1]; });
  const tm = setTimeout(() => { try { p.kill(); } catch {} }, secs * 1000 * 4 + 8000);
  p.on("close", c => { clearTimeout(tm); const real = (Date.now() - t0) / 1000; res({ name, ok: c === 0, speed: c === 0 ? +(speed || secs / real).toFixed(2) : 0, err: c === 0 ? "" : err.trim().split("\n").pop() }); });
  p.on("error", e => { clearTimeout(tm); res({ name, ok: false, err: e.message }); }); }); }
async function benchDisk(dir) {
  const f = path.join(dir, ".rs-disk-test-" + Date.now() + ".tmp"), chunk = Buffer.alloc(4 << 20, 7), N = 50;   // 200 MB
  try { fs.mkdirSync(dir, { recursive: true }); const fd = fs.openSync(f, "w"), t0 = Date.now(); for (let i = 0; i < N; i++) fs.writeSync(fd, chunk); fs.fsyncSync(fd); fs.closeSync(fd);
    const mbs = Math.round(N * 4 / ((Date.now() - t0) / 1000)); fs.unlinkSync(f); return { ok: true, mbs }; }
  catch (e) { try { fs.unlinkSync(f); } catch {} return { ok: false, err: e.message }; } }
function benchStart(o) {
  if (BENCH.job && BENCH.job.state === "working") return { ok: true, id: BENCH.job.id };
  if ((session && !session.ended) || native) return { error: "End the stream first: the test needs the whole computer." };
  const job = BENCH.job = { id: Date.now(), state: "working", step: "", res: {} };
  (async () => {
    const R = job.res; R.cores = os.cpus().length; R.cpu = (os.cpus()[0] || {}).model || ""; R.ramGB = Math.round(os.totalmem() / 1073741824); R.freeGB = +(os.freemem() / 1073741824).toFixed(1); R.os = os.platform() + " " + os.release();
    job.step = "encoder"; const hw = await detectHw(); R.hw = hw || "";
    const sw = hasEnc("libx264") ? "libx264" : "libopenh264"; R.sw = sw;
    R.enc = {};
    if (hw) { R.enc.hw1080 = await benchEnc(hw, 1920, 1080, 30, 8); }
    R.enc.sw1080 = await benchEnc(sw, 1920, 1080, 30, 6);
    if (!R.enc.sw1080.ok || R.enc.sw1080.speed < 1.3) R.enc.sw720 = await benchEnc(sw, 1280, 720, 30, 6);
    // 4K: only worth testing when the graphics encoder has plenty of room at 1080p (4K is four times the pixels)
    if (hw && R.enc.hw1080 && R.enc.hw1080.ok && R.enc.hw1080.speed >= 3) R.enc.hw2160 = await benchEnc(hw, 3840, 2160, 30, 4);
    job.step = "upload"; const u = await upMeasure(); R.up = u.ok ? u.mbps : 0; R.upOk = !!u.ok; R.upPartial = !!u.partial;
    job.step = "disk"; R.disk = await benchDisk(o.folder && String(o.folder).trim() ? String(o.folder).trim() : defaultRecDir());
    job.state = "done"; job.step = ""; log(`Test this computer: ${JSON.stringify(R)}`);
  })().catch(e => { job.state = "failed"; job.err = String(e && e.message || e); });
  return { ok: true, id: job.id };
}
/* ---------------- internet backup: watch each network and move the stream when the internet stops ----------------
 * Two ways, used together:
 *  - No gap: when the computer has two connections at once (a network cable and Wi-Fi), each is tested on its own, and the stream's
 *    senders are tied to the one that works (ffmpeg's local_addr). When it stops, the senders start again on the other one (1–2 s).
 *  - With a gap (Windows): when the Wi-Fi network has no internet, Wi-Fi is moved to the backup Wi-Fi network (netsh), which takes
 *    5–15 s. When the stream is on the cable, this happens in the background and the stream does not notice.
 * Rules: a connection counts as down after about 20 s of failed tests (a blip is not enough); while live it never goes back to the
 * main connection by itself unless the one in use fails; off air it goes back after the main one has worked for a minute. */
const NET = { cfg: { on: true, prefer: "lan", wifiA: "", wifiB: "" }, ifs: {}, path: "", wlan: null, ev: null, evId: 0, sw: 0, wifiBusy: false, log: [] };
const NET_FILE = path.join(DATA_DIR, "network.json");
try { Object.assign(NET.cfg, JSON.parse(fs.readFileSync(NET_FILE, "utf8"))); } catch {}
const NET_TEST = !SEAL && process.env.TRMWO_NET_TEST ? (() => { try { return JSON.parse(process.env.TRMWO_NET_TEST); } catch { return null; } })() : null;
const NET_PROBE = !SEAL && process.env.TRMWO_NET_PROBE || "", NET_FAIL = !SEAL && process.env.TRMWO_NET_FAIL || "";
const NET_DOWN_MS = NET_TEST ? 6000 : 20000, NET_BACK_MS = NET_TEST ? 8000 : 60000;
function netIfs() {   // real connections only: no loopback, virtual machines, VPNs or self-assigned addresses
  if (NET_TEST) return NET_TEST;
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (/loopback|vethernet|virtual|vmware|hyper-v|vbox|bluetooth|tailscale|zerotier|wsl|docker|tap|tun|utun|awdl|llw|bridge/i.test(name)) continue;
    const a = (list || []).find(x => x.family === "IPv4" && !x.internal && !/^169\.254\./.test(x.address)); if (!a) continue;
    out.push({ name, ip: a.address, kind: /wi-?fi|wlan|wireless|airport/i.test(name) ? "wifi" : "lan" });
  }
  return out;
}
function netProbe1(ip, host, port) { return new Promise(res => { const t0 = Date.now();
  const c = net.connect({ host, port, localAddress: ip, timeout: 3500 }); const done = ok => { try { c.destroy(); } catch {} res(ok ? Date.now() - t0 : -1); };
  c.on("connect", () => done(true)); c.on("timeout", () => done(false)); c.on("error", () => done(false)); }); }
async function netProbe(i) {
  if (NET_FAIL) { try { if (fs.readFileSync(NET_FAIL, "utf8").split(/\s+/).includes(i.name)) return -1; } catch {} }
  const targets = NET_PROBE ? [NET_PROBE.split(":")] : [["1.1.1.1", 443], ["8.8.8.8", 443], ["a.rtmp.youtube.com", 1935]];
  for (const [h, p] of targets) { const ms = await netProbe1(i.ip, h, +p); if (ms >= 0) return ms; }
  return -1;
}
function netEvent(text, kind) { NET.ev = { id: ++NET.evId, at: Date.now(), text, kind: kind || "info" }; NET.log.unshift(NET.ev); NET.log.length = Math.min(NET.log.length, 20); log("Internet backup: " + text);
  if (session && !session.ended) sjson(session, { type: "net", text, kind: kind || "info" }); }
const isLive = () => !!(session && !session.ended && [...session.dests.values()].some(d => !d.stopping));
const netName = i => i ? (i.kind === "wifi" ? "Wi-Fi" + (NET.wlan && NET.wlan.ssid ? " (" + NET.wlan.ssid + ")" : "") : "the network cable" + (/^ethernet$/i.test(i.name) ? "" : " (" + i.name + ")")) : "";
function netLocalAddr() { if (!NET.cfg.on) return ""; const list = Object.values(NET.ifs); if (list.length < 2) return ""; const i = NET.ifs[NET.path]; return i && i.ok ? i.ip : ""; }
function netRebind(why) {   // move every running sender to the connection now in use
  const s = session; if (!s || s.ended) return;
  for (const d of s.dests.values()) { if (d.stopping || d.swapping || /^srt:/i.test(d.url || "")) continue;
    d.swapping = true; d.lagged = false; d.next = { id: d.id, name: d.name, url: d.url, maxH: d.maxH, akbps: d.akbps, h: d.h, kbps: d.kbps }; clearTimeout(d.retry);
    if (d.proc && !d.closed) { try { d.proc.kill("SIGKILL"); } catch {} } else aqSwap(s, d); }
  log("Internet backup: streams moved (" + why + ")");
}
/* Windows Wi-Fi: what it is on, and moving it to another saved network */
function netsh(args) { return new Promise(res => { if (process.platform !== "win32") return res(""); execFile("netsh", args, { timeout: 8000, windowsHide: true }, (e, out) => res(e ? "" : String(out || ""))); }); }
const field = (txt, k) => { const m = new RegExp("^\\s*" + k + "\\s*:\\s*(.+)$", "mi").exec(txt); return m ? m[1].trim() : ""; };
async function wlanNow() { const t = await netsh(["wlan", "show", "interfaces"]); if (!t) return null;
  return { name: field(t, "Name"), state: field(t, "State"), ssid: field(t, "SSID"), signal: parseInt(field(t, "Signal")) || 0, profile: field(t, "Profile") }; }
async function wlanProfiles() { const t = await netsh(["wlan", "show", "profiles"]); return [...t.matchAll(/^[ \t]{2,}[^:\n]+?[ \t]:[ \t]*([^\n]+?)[ \t]*$/gm)].map(m => m[1]).filter((x, i, a) => x && !/^<None>$/i.test(x) && a.indexOf(x) === i); }   // the indented "All User Profile : name" lines (any language)
async function wlanVisible(ssid) { const t = await netsh(["wlan", "show", "networks"]); return !!ssid && new RegExp("^SSID \\d+\\s*:\\s*" + ssid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$", "mi").test(t); }
async function wlanSwitch(to, why) {
  if (NET.wifiBusy || !to) return false; NET.wifiBusy = true;
  try {
    if (!(await wlanVisible(to))) { netEvent(`The Wi-Fi network "${to}" can't be seen, so Wi-Fi stays where it is.`, "warn"); return false; }
    const wi = Object.values(NET.ifs).find(i => i.kind === "wifi");
    await netsh(["wlan", "connect", "name=" + to, ...(wi ? ["interface=" + (NET.wlan && NET.wlan.name || wi.name)] : [])]);
    netEvent(`Wi-Fi moved to "${to}" (${why}).`, "switch");
    const t0 = Date.now(); while (Date.now() - t0 < 25000) { await new Promise(r => setTimeout(r, 2500)); const w = await wlanNow(); if (w && w.state === "connected" && (w.ssid === to || w.profile === to)) { NET.wlan = w; return true; } }
    netEvent(`Wi-Fi could not join "${to}".`, "warn"); return false;
  } finally { NET.wifiBusy = false; }
}
async function netTick() {
  const now = Date.now(), seen = netIfs(), keep = {};
  for (const i of seen) { const o = NET.ifs[i.name] || { fails: 0, okSince: 0, downSince: 0 }; keep[i.name] = Object.assign(o, i); }
  NET.ifs = keep;
  if (process.platform === "win32" && !NET_TEST) NET.wlan = await wlanNow() || NET.wlan;
  await Promise.all(Object.values(NET.ifs).map(async i => { const ms = await netProbe(i);
    if (ms >= 0) { i.ms = ms; i.ok = true; i.fails = 0; i.downSince = 0; i.okSince = i.okSince || now; }
    else { i.fails++; i.ms = -1; i.okSince = 0; i.downSince = i.downSince || now;
      // on air, when the stream itself is also stuck on this connection, half the wait is enough
      const stuck = i.name === NET.path && session && !session.ended && [...session.dests.values()].some(d => !d.stopping && (d.lagged || d.state === "retrying" || d.slowCount >= 2));
      if (now - i.downSince >= (stuck ? NET_DOWN_MS / 2 : NET_DOWN_MS)) i.ok = false; } }));
  if (!NET.cfg.on) { const any = Object.values(NET.ifs)[0]; NET.path = any ? any.name : ""; return; }
  const list = Object.values(NET.ifs), pref = list.find(i => i.kind === NET.cfg.prefer && i.ok) || list.find(i => i.ok), cur = NET.ifs[NET.path];
  if (!cur) { NET.path = pref ? pref.name : (list[0] ? list[0].name : ""); }
  else if (!cur.ok && pref && pref.name !== cur.name) {   // the connection in use has stopped: move to one that works
    NET.path = pref.name; netEvent(`No internet on ${netName(cur)} for ${Math.round((now - cur.downSince) / 1000)} s: the stream moved to ${netName(pref)}.`, "switch"); if (isLive()) netRebind("failover");
  } else if (!isLive() && cur.ok && cur.kind !== NET.cfg.prefer) {   // off air: back to the main connection once it has worked for a while
    const main = list.find(i => i.kind === NET.cfg.prefer && i.ok && now - i.okSince >= NET_BACK_MS);
    if (main) { NET.path = main.name; netEvent(`Back on ${netName(main)}, the main connection.`, "info"); }
  }
  // Wi-Fi without internet: move Wi-Fi to the backup network (Windows). When the stream is on the cable this changes nothing on air.
  const wi = list.find(i => i.kind === "wifi");
  if (wi && !wi.ok && NET.cfg.wifiB && NET.wlan && NET.wlan.state === "connected" && !NET.wifiBusy) {
    const other = NET.wlan.profile === NET.cfg.wifiB || NET.wlan.ssid === NET.cfg.wifiB ? NET.cfg.wifiA : NET.cfg.wifiB;
    if (other) wlanSwitch(other, `no internet on "${NET.wlan.ssid}" for ${Math.round(NET_DOWN_MS / 1000)} s`).then(ok => { if (ok && isLive() && NET.path === wi.name) netRebind("Wi-Fi network changed"); });
  } else if (wi && wi.ok && NET.cfg.wifiA && NET.wlan && (NET.wlan.profile === NET.cfg.wifiB || NET.wlan.ssid === NET.cfg.wifiB) && !isLive() && !NET.wifiBusy && now - wi.okSince > NET_BACK_MS * 2 && now - (NET.backTry || 0) > 300000) {
    NET.backTry = now; wlanSwitch(NET.cfg.wifiA, "going back to the main Wi-Fi while off air");
  }
}
function netView() { return { on: NET.cfg.on, prefer: NET.cfg.prefer, wifiA: NET.cfg.wifiA, wifiB: NET.cfg.wifiB, path: NET.path, win: process.platform === "win32",
  ifs: Object.values(NET.ifs).map(i => ({ name: i.name, kind: i.kind, ok: !!i.ok && i.fails === 0, down: !i.ok, ms: i.ms, testing: i.fails > 0 && i.ok })),
  wlan: NET.wlan ? { ssid: NET.wlan.ssid, signal: NET.wlan.signal, state: NET.wlan.state } : null, ev: NET.ev, log: NET.log.slice(0, 8) }; }
let netRunning = false; setInterval(() => { if (netRunning) return; netRunning = true; netTick().catch(() => {}).finally(() => { netRunning = false; }); }, NET_TEST ? 2000 : 5000);
/* ---------------- thumbnail: frames taken from the recording for the app to choose the best picture of the preacher ---------------- */
const THUMB = { job: null };
function ffDur(src) { return new Promise(res => { let e = ""; let ff; try { ff = spawn(FFMPEG, ["-hide_banner", "-i", src], { stdio: ["ignore", "ignore", "pipe"], ...NOWIN }); } catch { return res(0); }
  ff.stderr.on("data", d => { e += d; }); ff.on("close", () => { const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(e); res(m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : 0); }); ff.on("error", () => res(0)); }); }
function ffFrame(src, t, out, w) { return new Promise(res => { let ff; try { ff = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(Math.max(0, t).toFixed(2)), "-i", src, "-frames:v", "1", "-vf", `scale=${w}:-2`, "-q:v", "3", out], { stdio: "ignore", ...NOWIN }); } catch { return res(false); }
  ff.on("close", c => res(c === 0 && fs.existsSync(out))); ff.on("error", () => res(false)); }); }
function thumbView() { const j = THUMB.job; return j ? { job: { id: j.id, state: j.state, dur: j.dur, frames: j.frames.map(f => ({ i: f.i, t: f.t, ok: f.ok })), err: j.err || "" } } : { job: null }; }
function thumbStart(o) {
  const src = String(o.src || ""); if (!src || !fs.existsSync(src)) return { error: "The recording file wasn't found." };
  if (THUMB.job && THUMB.job.state === "working" && THUMB.job.src === src) return { ok: true, id: THUMB.job.id };
  const n = Math.max(6, Math.min(40, +o.n || 24)), dir = path.join(os.tmpdir(), "rs-thumb-" + Date.now());
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return { error: e.message }; }
  if (THUMB.job && THUMB.job.dir) try { fs.rmSync(THUMB.job.dir, { recursive: true, force: true }); } catch {}
  const job = THUMB.job = { id: Date.now(), src, dir, state: "working", frames: [], dur: 0 };
  (async () => {
    job.dur = await ffDur(src); if (!job.dur) { job.state = "failed"; job.err = "Couldn't read the recording's length."; return; }
    const a = Math.min(job.dur * .05, 60), b = job.dur - Math.min(job.dur * .05, 30);
    for (let k = 0; k < n; k++) { if (THUMB.job !== job) return; const t = a + (b - a) * (k + .5) / n, f = { i: k, t, ok: false, file: path.join(dir, k + ".jpg") }; job.frames.push(f); f.ok = await ffFrame(src, t, f.file, 640); }
    job.state = "done";
  })();
  return { ok: true, id: job.id };
}
function thumbFile(i, full) { const j = THUMB.job; if (!j) return null; const f = j.frames.find(x => x.i === i && x.ok); if (!f) return null;
  if (!full) return Promise.resolve(f.file);
  const out = path.join(j.dir, i + "-full.jpg"); return fs.existsSync(out) ? Promise.resolve(out) : ffFrame(j.src, f.t, out, 1920).then(ok => ok ? out : null); }
function thumbSave(o) { const src = String(o.src || ""), m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(String(o.data || "")); if (!src || !m) return { error: "Nothing to save." };
  const dir = packDir(src); try { fs.mkdirSync(dir, { recursive: true }); const out = path.join(dir, "Thumbnail." + (m[1] === "png" ? "png" : "jpg")); fs.writeFileSync(out, Buffer.from(m[2], "base64")); log("Thumbnail saved: " + out); return { ok: true, file: out, dir }; }
  catch (e) { return { error: e.message }; } }
function packStart(o) {
  const src = String(o.src || ""); if (!src || !fs.existsSync(src)) return { error: "The recording file wasn't found. The sermon pack is made from a recording made with the built-in recorder." };
  if (PACK.job && PACK.job.state === "working") return { error: "A sermon pack is already being made." };
  const dir = packDir(src), base = path.basename(src).replace(/\.[^.]+$/, "");
  const steps = [{ k: "video", t: "Full video", s: "waiting" }, { k: "mp3", t: "Sound only (MP3)", s: "waiting" }, { k: "text", t: "Transcript and verses", s: "waiting" }];
  const job = PACK.job = { id: Date.now(), state: "working", steps, dir };
  const set = (k, st, extra) => Object.assign(steps.find(x => x.k === k), { s: st }, extra || {});
  const safe = t => String(t || "").replace(/\r/g, "");
  (async () => {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { job.state = "failed"; job.err = "Can't make the folder: " + e.message; return; }
    // 1. the full video: a second name for the same file when it is on the same drive (instant, no extra space), else a copy
    set("video", "working");
    const vOut = path.join(dir, base + path.extname(src));
    try { if (!fs.existsSync(vOut)) { try { fs.linkSync(src, vOut); } catch { await fs.promises.copyFile(src, vOut); } } set("video", "done", { file: path.basename(vOut) }); }
    catch (e) { set("video", "failed", { err: e.message }); }
    // 2. sound only: from the lossless sound file when the recorder made one, made even in loudness for podcasts (-16 LUFS)
    set("mp3", "working");
    const flac = path.join(path.dirname(src), base + " (sound, lossless).flac"), aSrc = fs.existsSync(flac) ? flac : src;
    const mp3 = hasEnc("libmp3lame"), aOut = path.join(dir, base + (mp3 ? ".mp3" : ".m4a"));
    await new Promise(res => {
      let ff; try { ff = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-i", aSrc, "-vn", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", "-ac", "2", ...(mp3 ? ["-c:a", "libmp3lame", "-b:a", "128k"] : ["-c:a", "aac", "-b:a", "128k"]), aOut], { stdio: ["ignore", "ignore", "pipe"], ...NOWIN }); }
      catch (e) { set("mp3", "failed", { err: e.message }); return res(); }
      let err = ""; ff.stderr.on("data", d => { err = (err + d).slice(-400); }); job.ff = ff; trackProc(ff, "Sermon pack: sound");
      ff.on("close", c => { job.ff = null; if (c === 0) set("mp3", "done", { file: path.basename(aOut) }); else set("mp3", "failed", { err: err.trim().split("\n").pop() || "code " + c }); res(); });
      ff.on("error", e => { set("mp3", "failed", { err: e.message }); res(); });
    });
    // 3. the words: transcript (plain and subtitles) and the verses shown, with the time into the video
    set("text", "working");
    try {
      if (o.txt) fs.writeFileSync(path.join(dir, "Transcript.txt"), safe(o.txt), "utf8");
      if (o.srt) fs.writeFileSync(path.join(dir, "Transcript (subtitles).srt"), safe(o.srt), "utf8");
      const vs = (Array.isArray(o.verses) ? o.verses : []).slice(0, 500).map(v => `${String(v.at || "").slice(0, 12)}  ${String(v.text || "").slice(0, 200)}`);
      fs.writeFileSync(path.join(dir, "Verses used.txt"), (vs.length ? "Verses shown during the service (time into the video)\r\n\r\n" + vs.join("\r\n") : "No verses were shown on screen during this recording.") + "\r\n", "utf8");
      set("text", "done", { file: o.txt ? "Transcript.txt" : "" });
    } catch (e) { set("text", "failed", { err: e.message }); }
    job.state = steps.some(x => x.s === "failed") ? "partly" : "done";
    log(`Sermon pack made in ${dir}${job.state === "partly" ? " (some parts failed)" : ""}`);
  })();
  return { ok: true, dir };
}
function clipAdd(o) {
  const src = String(o.src || ""); if (!src || !fs.existsSync(src)) return { error: "The recording file wasn't found. Clips are cut from the recording made with the built-in recorder." };
  const dur = Math.max(5, Math.min(3600, +o.dur || 45)), start = Math.max(0, +o.start || 0);
  const name = String(o.name || "Clip").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "Clip";
  const caps = (Array.isArray(o.caps) ? o.caps : []).slice(0, 2000).map(c => ({ s: +c.s || 0, e: +c.e || 0, t: String(c.t || "").slice(0, 300) }));
  const track = (Array.isArray(o.track) ? o.track : []).slice(0, 4000).map(q => [+q[0], +q[1]]).filter(q => isFinite(q[0]) && isFinite(q[1]));
  const job = { pack: !!o.pack, track, id: ++CLIPS.seq, src, start, dur, name, state: "queued", pct: 0, vertical: o.vertical !== false, captions: o.captions !== false, title: String(o.title || "").slice(0, 80), ref: String(o.ref || "").slice(0, 80), style: String(o.style || "clean"), enc: o.enc === "hardware" || o.enc === "software" ? o.enc : "auto", caps, at: Date.now() };
  CLIPS.jobs.push(job); if (CLIPS.jobs.length > 60) CLIPS.jobs = CLIPS.jobs.filter(j => j.state === "queued" || j.state === "waiting" || j.state === "cutting" || j === job).slice(-60);
  clipPump(); return { id: job.id };
}
/* ---------------- sections: cut a marked part out of the recording (the Mark button) ---------------- */
/* A section cut from a recording that is still being written: wait until the engine has written past the section's end (plus 2 s),
   then cut, then check the section has sound as long as its picture (cut it again exactly if not). Never touches the main recording. */
const sleepMs = ms => new Promise(r => setTimeout(r, ms));
function streamSecs(file, kind) {   // seconds in the first sound ("a") or picture ("v") stream, by its packets; 0 when there is none
  return new Promise(res => { let err = ""; let ff; try { ff = spawn(FFMPEG, ["-hide_banner", "-i", file, "-map", "0:" + kind + ":0", "-c", "copy", "-f", "null", "-"], { stdio: ["ignore", "ignore", "pipe"], ...NOWIN }); } catch { return res(0); }
    ff.stderr.on("data", c => { err += c; if (err.length > 20000) err = err.slice(-10000); }); ff.on("error", () => res(0));
    ff.on("close", () => { const m = [...err.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].pop(); res(m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0); }); });
}
async function waitRecWritten(src, endSec) {
  const r = NATIVE_RECS.get(src); if (!r || r.ended) return 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 20000 && !r.ended) {
    const s = await ENGINE.cmd({ cmd: "stats" }), x = ((s && s.outputs) || []).find(y => y.id === r.id);
    if (x && x.writtenMs >= (endSec + 2) * 1000) break;
    await sleepMs(400);
  }
  return Date.now() - t0;
}
async function sectionCut(o) {
  const src = String(o.src || ""), end = Math.max(0, +o.start || 0) + Math.max(1, +o.dur || 0);
  let waited = 0; try { waited = await waitRecWritten(src, end); } catch {}
  let r = await sectionCut0(o);
  if (r.ok) {
    const check = async f => { const v = await streamSecs(f, "v"), a = await streamSecs(f, "a"); return { v, a, gap: v - a }; };
    let c = await check(r.out);
    log(`Section ${path.basename(r.out)}: picture ${c.v.toFixed(1)} s, sound ${c.a.toFixed(1)} s (waited ${(waited / 1000).toFixed(1)} s for the recording to be written)`);
    if (c.a === 0 || c.gap > 0.3) {   // short of sound: cut it again, exactly
      try { fs.unlinkSync(r.out); } catch {}
      const r2 = await sectionCut0({ ...o, exact: true });
      if (r2.ok) { r = r2; c = await check(r.out); log(`Section cut again exactly: picture ${c.v.toFixed(1)} s, sound ${c.a.toFixed(1)} s`); }
      if (c.a === 0 || c.gap > 0.3) r.warn = c.a === 0 ? "The section was saved, but it has no sound." : `The section was saved, but its sound is ${c.gap.toFixed(1)} s short.`;
    }
  }
  return r;
}
function sectionCut0(o) {
  return new Promise((resolve, reject) => {
    const src = String(o.src || ""); if (!src || !fs.existsSync(src)) return resolve({ error: "The recording file wasn't found. Sections are cut from the recording made with the built-in recorder." });
    const start = Math.max(0, +o.start || 0), dur = Math.max(1, Math.min(14400, +o.dur || 0));
    const ext = path.extname(src) || ".mp4", dir = path.join(path.dirname(src), "Sections");
    const base = String(o.name || "Section").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Section";
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return resolve({ error: "Couldn't make the Sections folder: " + e.message }); }
    let out = path.join(dir, base + ext), n = 1; while (fs.existsSync(out)) out = path.join(dir, base + " (" + (++n) + ")" + ext);
    const run = (args, last) => { let err = ""; let ff; try { ff = spawn(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"], ...NOWIN }); try { os.setPriority(ff.pid, os.constants.priority.PRIORITY_LOW); } catch {} } catch (e) { return reject(e); }
      ff.stderr.on("data", c => { err += c; if (err.length > 4000) err = err.slice(-2000); }); ff.on("error", e => reject(e));
      ff.on("close", async code => { if (code === 0 && fs.existsSync(out) && fs.statSync(out).size > 1000) {
          if (last) return resolve({ ok: true, out, dir });
          const got = await anaDuration(out);   // a straight copy starts at the keyframe before the mark: if that adds more than ~2.5 s, cut it exactly instead
          if (!got || got <= dur + 2.5) return resolve({ ok: true, out, dir });
        }
        try { fs.unlinkSync(out); } catch {}
        if (!last) return run(["-hide_banner", "-loglevel", "error", "-y", "-ss", String(start), "-i", src, "-t", String(dur), "-c:v", "libx264", "-preset", "fast", "-crf", "14", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out], true);
        resolve({ error: "Couldn't cut the section. " + err.split("\n").filter(Boolean).slice(-1)[0] }); }); };
    if (o.exact) run(["-hide_banner", "-loglevel", "error", "-y", "-ss", String(start), "-i", src, "-t", String(dur), "-c:v", "libx264", "-preset", "fast", "-crf", "14", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out], true);
    else run(["-hide_banner", "-loglevel", "error", "-y", "-ss", String(start), "-i", src, "-t", String(dur), "-c", "copy", "-avoid_negative_ts", "make_zero", out], false);
  });
}
const clipView = () => CLIPS.jobs.map(j => ({ id: j.id, name: j.name, state: j.state, pct: j.pct, why: j.why || "", err: j.err || "", note: j.note || "", out: j.out || "", dur: j.dur, vertical: j.vertical, size: j.size || 0 }));

/* ---------- smart clips: analyse a video file or a downloaded link ---------- */
const ANA = { jobs: new Map(), seq: 0 };
function anaBin(name) { return path.join(DATA_DIR, "bin", name + (process.platform === "win32" ? ".exe" : "")); }
function anaDuration(file) {
  return new Promise(res => { let err = ""; let ff; try { ff = spawn(FFMPEG, ["-hide_banner", "-i", file], { stdio: ["ignore", "ignore", "pipe"], ...NOWIN }); } catch { return res(0); }
    ff.stderr.on("data", c => err += c); ff.on("error", () => res(0));
    ff.on("close", () => { const m = err.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/); res(m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0); }); });
}
function anaLevels(job) {   // loudness for every second of the file (decoded quietly at the lowest priority)
  return new Promise(res => {
    let ff; try { ff = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-i", job.path, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"], { stdio: ["ignore", "pipe", "ignore"], ...NOWIN }); } catch { return res(false); }
    try { os.setPriority(ff.pid, os.constants.priority.PRIORITY_LOW); } catch {}
    job.ff = ff; const lv = []; let acc = 0, n = 0, left = Buffer.alloc(0);
    ff.stdout.on("data", c => { let b = left.length ? Buffer.concat([left, c]) : c; const cnt = b.length >> 1;
      for (let i = 0; i < cnt; i++) { const v = b.readInt16LE(i * 2) / 32768; acc += v * v; if (++n >= 8000) { const r = Math.sqrt(acc / n); lv.push(r > 1e-5 ? Math.round(20 * Math.log10(r) * 10) / 10 : -90); acc = 0; n = 0; } }
      left = b.subarray(cnt * 2); if (job.dur) job.pct = Math.min(99, Math.round(100 * lv.length / job.dur)); });
    ff.on("error", () => res(false)); ff.on("close", code => { job.ff = null; if (n > 2000) lv.push(Math.round(20 * Math.log10(Math.sqrt(acc / n) + 1e-9) * 10) / 10); job.levels = lv; res(code === 0 || lv.length > 0); });
  });
}
async function anaDownload(job, url) {
  let bin = anaBin("yt-dlp");
  if (!fs.existsSync(bin)) {
    job.stage = "Getting the download tool (once)…";
    const name = process.platform === "win32" ? "yt-dlp.exe" : process.platform === "darwin" ? "yt-dlp_macos" : "yt-dlp_linux";
    const ok = await new Promise(res => { const get = (u, hops) => { https.get(u, { headers: { "user-agent": "TRMWO Service App" }, timeout: 20000 }, r => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && hops < 6) { r.resume(); return get(r.headers.location, hops + 1); }
      if (r.statusCode !== 200) { r.resume(); return res(false); }
      try { fs.mkdirSync(path.dirname(bin), { recursive: true }); } catch {}
      const tmp = bin + ".part", w = fs.createWriteStream(tmp); r.pipe(w); w.on("finish", () => { try { fs.renameSync(tmp, bin); fs.chmodSync(bin, 0o755); res(true); } catch { res(false); } }); w.on("error", () => res(false));
    }).on("error", () => res(false)).on("timeout", function () { this.destroy(); res(false); }); }; get("https://github.com/yt-dlp/yt-dlp/releases/latest/download/" + name, 0); });
    if (!ok) throw new Error("Couldn't get the download tool (needs internet). You can also download the video yourself and choose the file.");
  }
  const dir = path.join(DATA_DIR, "downloads"); fs.mkdirSync(dir, { recursive: true });
  job.stage = "Downloading the video…";
  return new Promise((res, rej) => {
    const args = ["--no-playlist", "--no-warnings", "--newline", "-f", "bv*[height<=720]+ba/b[height<=720]/b", "--merge-output-format", "mp4", ...(path.dirname(FFMPEG) === "." ? [] : ["--ffmpeg-location", FFMPEG]), "-o", path.join(dir, "%(title).80B [%(id)s].%(ext)s"), "--print", "after_move:filepath", "--", url];
    let ff; try { ff = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], ...NOWIN }); } catch (e) { return rej(e); }
    job.ff = ff; let out = "", err = "";
    ff.stdout.on("data", c => { const t = String(c); for (const l of t.split(/\r?\n/)) { const m = l.match(/\[download\]\s+([\d.]+)%/); if (m) job.pct = Math.min(99, Math.round(+m[1])); else if (l.trim() && !l.startsWith("[")) out = l.trim(); } });
    ff.stderr.on("data", c => { err += c; if (err.length > 3000) err = err.slice(-1500); });
    ff.on("error", rej);
    ff.on("close", code => { job.ff = null; if (job.cancel) return rej(new Error("Cancelled")); if (code === 0 && out && fs.existsSync(out)) return res(out);
      rej(new Error((err.split(/\n/).filter(Boolean).pop() || "The download failed.").replace(/^ERROR:\s*/, "").slice(0, 200))); });
  });
}
async function anaRun(job, url, words, lang) {
  try {
    if (url) { job.path = await anaDownload(job, url); job.pct = 0; }
    job.stage = "Listening to the sound…"; job.state = "working"; job.dur = await anaDuration(job.path);
    if (!job.dur) throw new Error("This file couldn't be read as a video.");
    if (!await anaLevels(job)) throw new Error("This file has no sound track to analyse.");
    job.dur = Math.max(job.dur, job.levels.length);
    if (words) { job.state = "working"; await anaWords(job, lang); }
    job.state = "ready"; job.pct = 100; job.stage = "Ready";
  } catch (e) { job.state = job.cancel ? "cancelled" : "failed"; job.err = String(e.message || e); }
}
// ---- reading the words of an uploaded video (Whisper on this computer) ----
function anaPcm(file, s, t) {   // one stretch of the file as 16 kHz mono WAV, for Whisper
  return new Promise(res => {
    let ff; try { ff = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-ss", String(s), "-t", String(t), "-i", file, "-vn", "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"], { stdio: ["ignore", "pipe", "ignore"], ...NOWIN }); } catch { return res(null); }
    try { os.setPriority(ff.pid, os.constants.priority.PRIORITY_LOW); } catch {}
    const bufs = []; ff.stdout.on("data", c => bufs.push(c)); ff.on("error", () => res(null));
    ff.on("close", () => { const b = Buffer.concat(bufs); res(b.length > 4000 ? b : null); });
    res.ff = ff; });
}
function anaInfer(wav, prompt, lang) {   // the engine, asked for timed sentences
  return new Promise(resolve => {
    if (!WH.proc || WH.proc.exitCode != null) return resolve({ ok: false, error: "not-running" });
    const b = "----trmwo" + Date.now().toString(16), parts = [];
    const field = (k, v) => parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
    parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: audio/wav\r\n\r\n`), wav, Buffer.from("\r\n"));
    field("response_format", "verbose_json"); field("temperature", "0.0"); field("temperature_inc", "0.2"); field("suppress_non_speech", "false"); if (prompt) field("prompt", prompt);
    parts.push(Buffer.from(`--${b}--\r\n`));
    const body = Buffer.concat(parts);
    const q = http.request({ host: "127.0.0.1", port: WH.port, path: "/inference", method: "POST", headers: { "content-type": "multipart/form-data; boundary=" + b, "content-length": body.length }, timeout: 600000 }, rs => {
      let d = ""; rs.setEncoding("utf8"); rs.on("data", c => d += c);
      rs.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} resolve(j && Array.isArray(j.segments) ? { ok: true, segs: j.segments } : j && typeof j.text === "string" ? { ok: true, segs: [{ start: 0, end: 0, text: j.text }] } : { ok: false, error: "no answer" }); }); });
    q.on("timeout", () => q.destroy(new Error("timeout"))); q.on("error", e => { const out = { ok: false, error: e.message }; whDiag(out, wav.length); resolve(out); });
    q.end(body);
  });
}
const ANA_JUNK = /^(thank you\.?|thanks for watching\.?|you|bye\.?|\.+|please subscribe\.?)$/i;
function anaClean(raw, off, out) {
  for (const g of raw) {
    let x = String(g.text || "").replace(/\s+/g, " ").trim(); if (!x) continue;
    let kind = ""; const low = x.toLowerCase();
    if (/^[\[(*♪\s]*(music|singing|instrumental|song|humming)[\])*♪\s.]*$/.test(low) || /^[♪♫\s]+$/.test(x) || /^[♪♫]/.test(x)) kind = "music";
    else if (/^[\[(*\s]*(applause|clapping|cheering|laughter|audience)[\])*\s.]*$/.test(low)) kind = "applause";
    else if (/^[\[(*].*[\])*]$/.test(x) && x.length < 40) continue;      // other sound notes: skip
    if (!kind && ANA_JUNK.test(x)) continue;
    const s0 = off + (+g.start || 0), e0 = off + (+g.end || 0);
    const prev = out[out.length - 1];
    if (!kind && prev && !prev.k && prev.x === x && x.length > 14) continue;               // the same line twice in a row is a stutter of the engine
    out.push({ s: Math.round(s0 * 10) / 10, e: Math.round(Math.max(e0, s0 + 0.5) * 10) / 10, x: kind ? "" : x, k: kind || undefined });
  }
}
async function anaWords(job, lang) {
  job.stage = "Preparing Whisper…"; job.pct = 0;
  const st = whisperState();
  if (!st.available) throw new Error("The Whisper engine isn't part of this installation, so the words can't be read. Untick “Read the words” to use the sound only.");
  let ownEngine = false;
  if (!(WH.proc && WH.proc.exitCode == null)) {
    const pref = ["small.en-q5_1", "small.en", "small-q5_1", "small", "base.en-q5_1", "base.en", "base-q5_1", "base", "medium.en-q5_0", "medium-q5_0", "medium.en", "medium", "large-v3-turbo-q5_0"];
    let m = pref.find(x => st.models[x] && st.models[x].have);
    if (!m) {
      m = "small.en-q5_1"; job.stage = "Getting the Whisper model (once, about 180 MB)…";
      whisperDownload(m);
      while (WH.dl && WH.dl.m === m && !WH.dl.done && !WH.dl.error) { if (job.cancel) throw new Error("Cancelled"); job.pct = WH.dl.pct; await new Promise(r => setTimeout(r, 500)); }
      if (!whisperState().models[m].have) throw new Error("Couldn't get the Whisper model" + (WH.dl && WH.dl.error ? " (" + WH.dl.error + ")" : "") + ". It needs internet once; or copy a model into the Whisper folder.");
    }
    job.stage = "Starting Whisper…"; job.pct = 0;
    const gpuW = !!WHISPER_GPU_BIN && !onAirNow();
    log("Virality: reading the words with Whisper on the " + (gpuW ? "graphics card (the processor if it can't start there)" : WHISPER_GPU_BIN ? "processor (you're live or recording: the graphics card is left to the stream)" : "processor"));
    const r = await whisperStart(m, lang || "en", gpuW);
    if (!r.ok) throw new Error("Whisper didn't start: " + r.error);
    ownEngine = true;
  }
  try {
    const lv = job.levels || [], total = Math.floor(job.dur), segs = [], CH = 120;
    let pos = 0, n = 0; const t0 = Date.now();
    while (pos < total - 1) {
      if (job.cancel) throw new Error("Cancelled");
      let end = Math.min(total, pos + CH);                                  // cut at the quietest second near the end of the piece
      if (end < total - 20 && lv.length > end + 20) { let best = end, bv = 1e9; for (let i = end - 20; i <= end + 20; i++) if (lv[i] != null && lv[i] < bv) { bv = lv[i]; best = i; } end = best; }
      if (end - pos < 5) end = Math.min(total, pos + CH);
      job.stage = "Reading the words… " + hmsShort(pos) + " of " + hmsShort(total) + (n >= 1 ? " · about " + Math.max(1, Math.round((Date.now() - t0) / 60000 * (total - pos) / Math.max(pos, 1))) + " min left" : "");
      job.pct = Math.min(99, Math.round(100 * pos / total));
      const pend = anaPcm(job.path, pos, end - pos); const wav = await pend; if (!wav) { pos = end; n++; continue; }
      const prompt = segs.slice(-3).map(x => x.x).filter(Boolean).join(" ").slice(-400) || "A church service: a sermon with scripture, worship and testimonies.";
      let r = await anaInfer(wav, prompt, lang);
      if (!r.ok && WH.want == null && (!WH.proc || WH.proc.exitCode != null)) throw new Error("Whisper stopped while reading the words.");
      if (!r.ok) { log("Analysis: a stretch couldn't be read (" + r.error + ")"); } else anaClean(r.segs, pos, segs);
      pos = end; n++;
    }
    job.segs = segs;
  } finally { if (ownEngine && !WH.want) whisperStop(); }
}
function hmsShort(t) { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60); return h ? h + ":" + String(m).padStart(2, "0") + " h" : m + " min"; }
function anaFrames(src, s, e) {   // stills for the face finder: one every 1.5 s of the chosen stretch, small
  return new Promise(res => {
    const id = "f" + (++ANA.seq) + "-" + Date.now().toString(36), dir = path.join(DATA_DIR, "frames", id); try { fs.mkdirSync(dir, { recursive: true }); } catch { return res(null); }
    let ff; try { ff = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", ...gpuDecode(), "-ss", String(Math.max(0, s)), "-t", String(Math.max(2, e - s)), "-i", src, "-an", "-vf", "fps=1/1.5,scale=384:216:force_original_aspect_ratio=decrease,pad=384:216:(ow-iw)/2:(oh-ih)/2", "-q:v", "6", path.join(dir, "f%04d.jpg")], { stdio: "ignore", ...NOWIN }); } catch { return res(null); }
    try { os.setPriority(ff.pid, os.constants.priority.PRIORITY_LOW); } catch {}
    ff.on("error", () => res(null)); ff.on("close", () => { let n = 0; try { n = fs.readdirSync(dir).filter(f => /\.jpg$/.test(f)).length; } catch {} res({ id, n, dir }); });
  });
}
const ANA_FR = new Map();
function pickVideoFile() {
  return new Promise(res => { const { execFile } = require("child_process");
    if (process.platform === "win32") execFile("powershell.exe", ["-NoProfile", "-STA", "-Command", "Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.OpenFileDialog; $f.Filter='Video files|*.mp4;*.mov;*.mkv;*.webm;*.avi;*.m4v;*.ts|All files|*.*'; if($f.ShowDialog() -eq 'OK'){ $f.FileName }"], { timeout: 600000, ...NOWIN }, (e, out) => res(e ? null : String(out).trim() || null));
    else if (process.platform === "darwin") execFile("/usr/bin/osascript", ["-e", 'POSIX path of (choose file with prompt "Choose a video to analyse")'], { timeout: 600000 }, (e, out) => res(e ? null : String(out).trim() || null));
    else execFile("zenity", ["--file-selection"], { timeout: 600000 }, (e, out) => res(e ? null : String(out).trim() || null)); });
}
function anaRoute(p, req, res) {
  const o = req.headers.origin || "", okOrigin = !o || o === "null" || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o);
  const cors = okOrigin && o ? { "access-control-allow-origin": o, "access-control-allow-headers": "content-type, x-trmwo", "access-control-allow-methods": "POST, GET, OPTIONS" } : {};
  const send = (code, j) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", ...cors }); res.end(JSON.stringify(j)); };
  if (req.method === "OPTIONS") { res.writeHead(okOrigin ? 204 : 403, cors); return res.end(); }
  if (!okOrigin || req.headers["x-trmwo"] !== "analyse") return send(403, { error: "no" });
  if (!ACTIVE()) return send(403, { error: "This computer isn't approved yet." });
  const q = new URL(req.url, "http://x").searchParams;
  if (p === "/ana-state") { const j = ANA.jobs.get(q.get("id")); if (!j) return send(404, { error: "Not found" }); return send(200, { state: j.state, pct: j.pct || 0, stage: j.stage || "", err: j.err || "", dur: j.dur || 0, path: j.path || "", name: j.path ? path.basename(j.path) : "", levels: j.state === "ready" && q.get("levels") === "1" ? j.levels : undefined, segs: j.state === "ready" && q.get("levels") === "1" ? j.segs : undefined, words: !!j.segs }); }
  if (p === "/ana-frame") { const f = ANA_FR.get(q.get("id")); const i = Math.max(1, +q.get("i") || 1); if (!f) { res.writeHead(404, cors); return res.end(); }
    const file = path.join(f.dir, "f" + String(i).padStart(4, "0") + ".jpg"); fs.readFile(file, (e, b) => { if (e) { res.writeHead(404, cors); return res.end(); } res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store", ...cors }); res.end(b); }); return; }
  if (req.method !== "POST") return send(403, { error: "no" });
  let body = ""; req.on("data", c => { body += c; if (body.length > 1e5) req.destroy(); });
  req.on("end", async () => { let j = {}; try { j = JSON.parse(body || "{}"); } catch {}
    if (p === "/ana-pick") return send(200, { path: await pickVideoFile() });
    if (p === "/ana-info") { const f = String(j.path || "").trim().replace(/^["']|["']$/g, ""); if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(200, { error: "That file wasn't found." }); return send(200, { name: path.basename(f), dur: await anaDuration(f) }); }
    if (p === "/ana-file") { const f = String(j.path || "").trim().replace(/^["']|["']$/g, ""); if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(200, { error: "That file wasn't found." });
      const job = { id: "a" + (++ANA.seq), state: "working", pct: 0, stage: "Starting…", path: f }; ANA.jobs.set(job.id, job); anaRun(job, null, !!j.words, String(j.lang || "en").slice(0, 8)); return send(200, { id: job.id }); }
    if (p === "/ana-url") { const u = String(j.url || "").trim(); if (!/^https?:\/\/[^\s]+$/i.test(u)) return send(200, { error: "Paste a full link that starts with http." });
      const job = { id: "a" + (++ANA.seq), state: "working", pct: 0, stage: "Starting…", path: "" }; ANA.jobs.set(job.id, job); anaRun(job, u, !!j.words, String(j.lang || "en").slice(0, 8)); return send(200, { id: job.id }); }
    if (p === "/ana-cancel") { const job = ANA.jobs.get(String(j.id)); if (job) { job.cancel = true; if (job.ff) try { job.ff.kill(); } catch {} } return send(200, { ok: true }); }
    if (p === "/ana-frames") { const src = String(j.src || ""); if (!src || !fs.existsSync(src)) return send(200, { error: "no file" });
      const r = await anaFrames(src, +j.s || 0, +j.e || 0); if (!r) return send(200, { error: "frames failed" }); ANA_FR.set(r.id, r); if (ANA_FR.size > 24) { const k = ANA_FR.keys().next().value; const old = ANA_FR.get(k); try { fs.rmSync(old.dir, { recursive: true, force: true }); } catch {} ANA_FR.delete(k); }
      return send(200, { id: r.id, n: r.n }); }
    send(404, { error: "Not found" }); });
}

// a folder picker from the system, for "Save recordings in"
function pickFolder() {
  return new Promise(res => {
    const { execFile } = require("child_process");
    if (process.platform === "win32") execFile("powershell.exe", ["-NoProfile", "-STA", "-Command", "Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description='Where should TRMWO save recordings?'; $f.ShowNewFolderButton=$true; $w=New-Object System.Windows.Forms.Form; $w.TopMost=$true; if($f.ShowDialog($w) -eq 'OK'){ [Console]::Out.Write($f.SelectedPath) }"], { windowsHide: true, timeout: 600000 }, (e, out) => res(e ? null : String(out).trim() || null));
    else if (process.platform === "darwin") execFile("/usr/bin/osascript", ["-e", 'POSIX path of (choose folder with prompt "Where should TRMWO save recordings?")'], { timeout: 600000 }, (e, out) => res(e ? null : String(out).trim().replace(/\/$/, "") || null));
    else execFile("zenity", ["--file-selection", "--directory"], { timeout: 600000 }, (e, out) => res(e ? null : String(out).trim() || null));
  });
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
let remoteOn = false, extOn = false;   // phone remote / optional external control (GoStream Duet via Companion); both off until switched on in the app
const EXT_ACTIONS = new Set(["cut", "auto", "preview", "take", "goLive", "endLive", "rec", "fadeAll", "mic", "ov", "nmNext", "nmPrev", "verseNext", "versePrev", "verseClear", "lyNext", "lyPrev", "ptNext", "ptPrev", "tmPlay", "tmReset", "tmNext", "tmPrev", "snd", "gfx", "congregation", "follow", "clock", "timerOnScreen"]);
const remotes = new Set();
const fails = new Map();             // ip -> { n, until }
function remoteInfo(extra) {
  return { type: "remote-info", relay: relayInfo(), on: !!lan && remoteOn, ext: !!lan && extOn, port: lanPort, ips: lan ? lanIps() : [], code: loadCode(), count: remotes.size, ...extra };
}
function tellHost(o) { if (hostWs && !hostWs.closed) hostWs.json(o); }
const REMOTE_FILES = { "/": "remote.html", "/remote.html": "remote.html", "/remote.webmanifest": "remote.webmanifest",
  "/icon-192.png": "icon-192.png", "/icon-512.png": "icon-512.png", "/apple-touch-icon.png": "apple-touch-icon.png" };
// optional external control: GET/POST http://<this computer>:<port>/ext/<action>[/<number>]?key=<pairing code>
// (used by Bitfocus Companion, so a GoStream Duet's buttons can drive TRMWO). Off unless switched on in the app.
function extHandler(req, res, u) {
  const send = (code, o) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
  if (!extOn) return send(403, { ok: false, error: "Duet / external control is switched off in TRMWO." });
  const ip = (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
  let f = fails.get(ip);
  if (f && f.until && f.until <= Date.now()) { fails.delete(ip); f = null; }
  if (f && f.until > Date.now()) return send(429, { ok: false, error: "Too many wrong codes; wait a few minutes." });
  const key = u.searchParams.get("key") || req.headers["x-trmwo-key"];
  if (!sameCode(key, loadCode())) {
    const now = Date.now(), rec = f && now - f.t < 600000 ? f : { n: 0, t: now, until: 0 };
    const n = ++rec.n; rec.t = now; if (n >= 8) rec.until = now + 300000; fails.set(ip, rec);
    log(`External control: wrong code from ${ip} (${n})`);
    return send(401, { ok: false, error: "Wrong pairing code." });
  }
  fails.delete(ip);
  const parts = u.pathname.split("/").filter(Boolean).slice(1).map(decodeURIComponent);
  const action = parts[0] || "", arg = parts[1] !== undefined ? parts[1] : u.searchParams.get("arg");
  if (!EXT_ACTIONS.has(action)) return send(400, { ok: false, error: "Unknown action '" + action.slice(0, 20) + "'." });
  if (!(hostWs && !hostWs.closed)) return send(503, { ok: false, error: "The TRMWO window isn't open." });
  hostWs.json({ type: "cmd", action, arg: arg === null ? undefined : String(arg).slice(0, 40), ext: true, from: "ext:" + ip });
  send(200, { ok: true, action, arg });
}
/* ---- GoStream Duet, direct (no Companion): its own TCP protocol on port 19010 ----
 * Packet: EB A6 00 <len LE16 = bytes after the 5-byte header> <JSON {id,type,value}> <CRC16-Modbus LE of everything before it>
 * Commands used (the same ones Bitfocus Companion's open-source module sends): pgmIndex, pvwIndex, cutTransition, autoTransition, ftb.
 * Off until switched on in TRMWO. Local network only; the Duet has no password, so only use it on the church network. */
const GS = { on: false, host: "", port: 19010, sock: null, ok: false, pgm: null, pvw: null, err: "", buf: Buffer.alloc(0), timer: null, last: "", model: "", raw: false };
function crc16m(b) { let c = 0xFFFF; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0xA001 : c >> 1; } return c & 0xFFFF; }
function gsPack(o) { const d = Buffer.from(JSON.stringify(o), "utf8"), n = d.length + 7, p = Buffer.alloc(n); p[0] = 0xEB; p[1] = 0xA6; p[2] = 0; p.writeUInt16LE(n - 5, 3); d.copy(p, 5); p.writeUInt16LE(crc16m(p.subarray(0, n - 2)), n - 2); return p; }
function gsSend(id, type, value) { if (!GS.sock || !GS.ok) return false; try { GS.sock.write(gsPack(value === undefined ? { id, type } : { id, type, value })); return true; } catch { return false; } }
function gsTell() { tellHost({ type: "gs", on: GS.on, ok: GS.ok, host: GS.host, pgm: GS.pgm, pvw: GS.pvw, err: GS.err, model: GS.model }); }
const gsSeen = new Map(); let gsBurst = [0, 0];
function gsEvent(j) {   // every other thing the Duet reports (button presses, macros, keyers, stream, record...) goes to the app, which maps it to actions
  const t = Date.now(), k = j.id + JSON.stringify(j.value), last = gsSeen.get(k) || 0; gsSeen.set(k, t); if (gsSeen.size > 600) gsSeen.clear();
  if (t - last < 150) return;
  if (t - gsBurst[0] > 1000) gsBurst = [t, 0]; if (++gsBurst[1] > 40) return;   // a flood (meters) is not a button press
  tellHost({ type: "gs-ev", id: String(j.id).slice(0, 60), value: j.value.slice(0, 6).map(v => typeof v === "number" ? v : String(v).slice(0, 40)) });
}
function gsData(chunk) {
  GS.buf = Buffer.concat([GS.buf, chunk]); if (GS.buf.length > 1 << 20) GS.buf = Buffer.alloc(0);
  for (;;) {
    const i = GS.buf.indexOf(Buffer.from([0xEB, 0xA6])); if (i < 0) { GS.buf = Buffer.alloc(0); return; } if (i > 0) GS.buf = GS.buf.subarray(i);
    if (GS.buf.length < 5) return; const len = GS.buf.readUInt16LE(3), total = 5 + len; if (len < 2 || len > 8192) { GS.buf = GS.buf.subarray(2); continue; }
    if (GS.buf.length < total) return; const pk = GS.buf.subarray(0, total); GS.buf = GS.buf.subarray(total);
    if (crc16m(pk.subarray(0, total - 2)) !== pk.readUInt16LE(total - 2)) continue;
    let j; try { j = JSON.parse(pk.subarray(5, total - 2).toString("utf8")); } catch { continue; }
    if (!j || typeof j.id !== "string" || !Array.isArray(j.value)) continue;
    if (GS.raw) tellHost({ type: "gs-ev", raw: 1, id: String(j.id).slice(0, 60), value: j.value.slice(0, 8).map(v => typeof v === "number" ? v : String(v).slice(0, 60)) });
    if (j.id === "pgmIndex") { const v = Number(j.value[0]); if (v !== GS.pgm) { GS.pgm = v; GS.last = "Program " + v; gsTell(); } }
    else if (j.id === "pvwIndex") { const v = Number(j.value[0]); if (v !== GS.pvw) { GS.pvw = v; gsTell(); } }
    else if (j.id === "deviceName" || j.id === "deviceModel") GS.model = String(j.value[0] || "").slice(0, 40);
    else gsEvent(j);
  }
}
function gsConnect() {
  clearTimeout(GS.timer); if (!GS.on || !GS.host || GS.sock) return;
  const s = net.connect({ host: GS.host, port: GS.port, timeout: 6000 }); GS.sock = s; GS.err = "";
  s.setNoDelay(true);
  s.on("connect", () => { s.setTimeout(0); GS.ok = true; GS.err = ""; GS.buf = Buffer.alloc(0); log("GoStream Duet connected: " + GS.host);
    for (const id of ["deviceName", "pgmIndex", "pvwIndex"]) gsSend(id, "get"); gsTell(); });
  s.on("data", gsData);
  const gone = e => { if (GS.sock !== s) return; GS.sock = null; const was = GS.ok; GS.ok = false; GS.pgm = null; GS.pvw = null; GS.err = e ? (e.code === "ECONNREFUSED" ? "The Duet refused the connection. Check its address." : e.code === "EHOSTUNREACH" || e.code === "ENETUNREACH" ? "Can't reach that address. Is the Duet on the same network?" : e.code === "ETIMEDOUT" ? "No answer from that address." : String(e.message || e.code)) : (was ? "Connection to the Duet was lost." : ""); try { s.destroy(); } catch {} gsTell(); if (GS.on) GS.timer = setTimeout(gsConnect, 3000); };
  s.on("error", gone); s.on("close", () => gone(null)); s.on("timeout", () => gone({ code: "ETIMEDOUT" }));
}
function gsSet(m) {
  const host = String(m.host || "").trim(); const okHost = /^[A-Za-z0-9.\-]{1,100}$/.test(host);
  const wasOn = GS.on; GS.on = !!m.on && okHost; if (m.on && !okHost) GS.err = "Type the Duet's address, for example 192.168.1.50.";
  const changed = host !== GS.host || (+m.port || 19010) !== GS.port; GS.host = host; GS.port = Math.min(65535, Math.max(1, +m.port || 19010));
  if (!GS.on || changed) { clearTimeout(GS.timer); if (GS.sock) { const s = GS.sock; GS.sock = null; GS.ok = false; try { s.destroy(); } catch {} } GS.pgm = GS.pvw = null; }
  if (GS.on) { GS.err = ""; gsConnect(); } else if (!m.on) GS.err = ""; log("GoStream Duet link " + (GS.on ? "on: " + GS.host : "off")); void wasOn; gsTell();
}
function gsDo(m) {
  const n = Math.round(+m.arg), a = String(m.act || "");
  if (a === "cut") return gsSend("cutTransition", "set");
  if (a === "auto") return gsSend("autoTransition", "set");
  if (a === "ftb") return gsSend("ftb", "set");
  if ((a === "pgm" || a === "pvw") && n >= 0 && n <= 99999) return gsSend(a === "pgm" ? "pgmIndex" : "pvwIndex", "set", [n]);
  return false;
}
function lanHandler(req, res) {
  const u0 = new URL(req.url, "http://x"), p = u0.pathname, f = REMOTE_FILES[p];
  if (!req.socket.encrypted && !(p === "/ext" || p.startsWith("/ext/"))) {   // the phone remote only over the encrypted connection
    const h = String(req.headers.host || "").replace(/[^\w.\-:\[\]]/g, "");
    res.writeHead(301, { location: "https://" + h + u0.pathname + u0.search, "cache-control": "no-store" }); return res.end();
  }
  if (p === "/ext" || p.startsWith("/ext/")) { if (!ACTIVE()) { res.writeHead(403, { "content-type": "text/plain" }); return res.end("Not activated."); } return extHandler(req, res, u0); }
  if (!ACTIVE()) { res.writeHead(403, { "content-type": "text/plain; charset=utf-8" }); return res.end("Revival Studio isn't activated on this computer yet."); }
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
  /* The phone remote is encrypted: HTTPS and WSS, with the same home-made certificate as the phone camera (the phone asks once to
     accept it), so the pairing code and the commands can't be read by others on the Wi-Fi. One port takes both kinds of connection:
     one that starts like TLS goes to the secure server. Plain HTTP is answered only for Bitfocus Companion's /ext links (Companion
     can't check a home-made certificate); any other plain request is sent to https, and the control link is refused on it. */
  let cert; try { cert = camCert(); } catch (e) { return cb(e); }
  const plain = http.createServer(lanHandler), tls = https.createServer(cert, lanHandler);
  plain.on("upgrade", (req, socket) => socket.destroy());
  const srv = net.createServer(sock => {
    sock.on("error", () => {}); sock.setTimeout(15000, () => sock.destroy());
    sock.once("data", b => { sock.setTimeout(0); sock.pause(); sock.unshift(b); (b[0] === 0x16 ? tls : plain).emit("connection", sock); process.nextTick(() => sock.resume()); });
  });
  tls.on("upgrade", (req, socket) => {
    const u = new URL(req.url, "http://x"), ip = (socket.remoteAddress || "").replace(/^::ffff:/, "");
    if (u.pathname !== "/ctl" || !remoteOn) { socket.destroy(); return; }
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
function stopLan(force) {
  if (!force && (remoteOn || extOn)) return;
  for (const r of remotes) { try { r.ws.json({ type: "bye", reason: "off" }); r.ws.s.end(); } catch {} }
  remotes.clear();
  if (lan) { try { lan.close(); } catch {} lan = null; lanPort = 0; log("Phone remote / external control off"); }
}
/* ---------------- phone as camera ----------------
 * A phone opens a page over secure HTTPS (phones only allow the camera on secure pages, so the helper makes its own certificate;
 * the phone shows a one-time warning to accept) and sends its camera to the app over WebRTC. The helper only passes the
 * small connection messages between the phone and the app; the video goes straight from the phone to the app on the same network. */
const CAM = { on: false, srv: null, port: 0, phones: new Map() };
const camHostMsg = o => tellHost(o);
function der(tag, ...parts) { const b = Buffer.concat(parts.map(p => Buffer.isBuffer(p) ? p : Buffer.from(p))); const n = b.length; const len = n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]); return Buffer.concat([Buffer.from([tag]), len, b]); }
const derOid = s => { const a = s.split(".").map(Number), o = [a[0] * 40 + a[1]]; for (const v of a.slice(2)) { const st = []; let x = v; st.unshift(x & 127); x >>= 7; while (x) { st.unshift((x & 127) | 128); x >>= 7; } o.push(...st); } return der(6, Buffer.from(o)); };
function makeCertDer() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const alg = der(0x30, derOid("1.2.840.113549.1.1.11"), Buffer.from([5, 0]));
  const name = der(0x30, der(0x31, der(0x30, derOid("2.5.4.3"), der(0x0c, "Revival Studio"))));
  const ut = d => der(0x17, d.toISOString().replace(/[-:T]/g, "").replace(/\.\d+Z$/, "Z").slice(2));
  const nb = new Date(Date.now() - 864e5), na = new Date(Date.now() + 3650 * 864e5);
  const serial = crypto.randomBytes(8); serial[0] = (serial[0] & 0x7f) | 0x01;
  const san = der(0xa3, der(0x30, der(0x30, derOid("2.5.29.17"), der(4, der(0x30, der(0x82, "trmwo.local"))))));
  const tbs = der(0x30, der(0xa0, der(2, Buffer.from([2]))), der(2, serial), alg, name, der(0x30, ut(nb), ut(na)), name, publicKey.export({ type: "spki", format: "der" }), san);
  const sig = crypto.sign("sha256", tbs, privateKey);
  const cert = der(0x30, tbs, alg, der(3, Buffer.concat([Buffer.from([0]), sig])));
  return { cert: "-----BEGIN CERTIFICATE-----\n" + cert.toString("base64").replace(/(.{64})/g, "$1\n") + "\n-----END CERTIFICATE-----\n", key: privateKey.export({ type: "pkcs8", format: "pem" }) };
}
function camCert() {
  const cf = path.join(DATA_DIR, "cam-cert.pem"), kf = path.join(DATA_DIR, "cam-key.pem");
  try { const c = fs.readFileSync(cf), k = fs.readFileSync(kf); new crypto.X509Certificate(c); return { cert: c, key: k }; } catch {}
  const g = makeCertDer(); try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(cf, g.cert); fs.writeFileSync(kf, g.key, { mode: 0o600 }); } catch {}
  return g;
}
function camHandler(req, res) {
  const p = new URL(req.url, "http://x").pathname;
  if (!ACTIVE()) { res.writeHead(403, { "content-type": "text/plain; charset=utf-8" }); return res.end("Revival Studio isn't activated on this computer yet."); }
  if (p !== "/" && p !== "/camera.html") { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found"); }
  fs.readFile(path.join(ROOT, "camera.html"), (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" }); res.end(data);
  });
}
function camInfo(extra) { return { type: "cam-info", on: CAM.on, port: CAM.port, ips: CAM.on ? lanIps() : [], code: loadCode(), phones: [...CAM.phones.values()].map(p => ({ id: p.id, name: p.name })), ...extra }; }
function startCam(cb) {
  if (CAM.srv) return cb(null);
  loadCode(); let opts; try { opts = camCert(); } catch (e) { return cb(e); }
  const srv = https.createServer(opts, camHandler);
  srv.on("upgrade", (req, socket) => {
    const u = new URL(req.url, "https://x"), ip = (socket.remoteAddress || "").replace(/^::ffff:/, "");
    if (u.pathname !== "/camws" || !CAM.on) { socket.destroy(); return; }
    let f = fails.get(ip); if (f && f.until && f.until <= Date.now()) { fails.delete(ip); f = null; }
    const deny = (reason, wait) => acceptWs(req, socket, ws => { ws.json({ type: "denied", reason, wait: wait || 0 }); setTimeout(() => socket.end(), 300); });
    if (f && f.until > Date.now()) return deny("locked", Math.ceil((f.until - Date.now()) / 1000));
    if (!sameCode(u.searchParams.get("key"), loadCode())) { const now = Date.now(), rec = f && now - f.t < 600000 ? f : { n: 0, t: now, until: 0 }; const n = ++rec.n; rec.t = now; if (n >= 8) rec.until = now + 300000; fails.set(ip, rec); log(`Phone camera: wrong code from ${ip} (${n})`); return deny(n >= 8 ? "locked" : "code", n >= 8 ? 300 : 0); }
    fails.delete(ip);
    if (!hostWs || hostWs.closed) return deny("nohost");
    acceptWs(req, socket, ws => {
      const ph = { ws, ip, id: crypto.randomBytes(4).toString("hex"), name: (u.searchParams.get("name") || "Phone").replace(/[^\w .\-]+/g, "").slice(0, 30) || "Phone" };
      CAM.phones.set(ph.id, ph); log(`Phone camera connected: ${ph.name} (${ip})`);
      ws.json({ type: "hello", id: ph.id });
      camHostMsg({ type: "cam-join", id: ph.id, name: ph.name }); camHostMsg(camInfo());
      ws.onMessage = (data, isText) => { if (!isText || data.length > 2e5) return; let m; try { m = JSON.parse(data.toString("utf8")); } catch { return; } if (m.type === "sig") camHostMsg({ type: "cam-sig", id: ph.id, data: m.data }); };
      ws.onClose = () => { CAM.phones.delete(ph.id); camHostMsg({ type: "cam-leave", id: ph.id }); camHostMsg(camInfo()); };
    });
  });
  let port = 8443;
  const go = () => { srv.once("error", e => { if (e.code === "EADDRINUSE" && port < 8452) { port++; go(); } else { log("Phone camera couldn't start: " + e.message); cb(e); } }); srv.listen(port, "0.0.0.0", () => { CAM.srv = srv; CAM.port = port; log(`Phone camera on, port ${port}: ${lanIps().join(", ") || "no network found"}`); cb(null); }); };
  go();
}
function stopCam() { for (const p of CAM.phones.values()) { try { p.ws.json({ type: "bye" }); p.ws.s.end(); } catch {} } CAM.phones.clear(); if (CAM.srv) { try { CAM.srv.close(); } catch {} CAM.srv = null; CAM.port = 0; log("Phone camera off"); } }
function broadcast(text) {
  const buf = Buffer.from(text); for (const r of remotes) if (!r.ws.closed && r.ws.s.writableLength < 2e6) r.ws.send(buf, 0x1);
  if (RELAY.ws && RELAY.ws.readyState === 1) { const th = text.slice(0, 24).includes('"thumb"'); if (!th || Date.now() - RELAY.lastThumb > 1000) { if (th) RELAY.lastThumb = Date.now(); try { RELAY.ws.send(text); } catch {} } }
}
/* ---------------- remote relay (optional, off until switched on) ----------------
 * Reaches the phone remote from another network through a small relay server the church runs (see relay/relay-server.js).
 * The helper connects OUT to the relay, so no router settings are needed. */
const RELAY = { on: false, url: "", token: "", ws: null, t: 0, tries: 0, remotes: 0, state: "off", lastThumb: 0 };
function relayInfo() { return { on: RELAY.on, state: RELAY.state, remotes: RELAY.remotes }; }
function relayTell() { tellHost({ type: "relay-info", ...relayInfo() }); }
function relayStop() { clearTimeout(RELAY.t); const w = RELAY.ws; RELAY.ws = null; RELAY.remotes = 0; if (w) { try { w.onclose = null; w.close(); } catch {} } }
function relayConnect() {
  clearTimeout(RELAY.t); if (!RELAY.on || RELAY.ws) return;
  if (!ACTIVE()) { RELAY.state = "This computer isn't approved yet."; relayTell(); return; }
  if (typeof WebSocket === "undefined") { RELAY.state = "This version can't use the relay."; relayTell(); return; }
  if (!/^(wss?|https?):\/\//i.test(RELAY.url)) { RELAY.state = "Type the relay address first (wss://…)."; relayTell(); return; }
  let ws; try { ws = new WebSocket(RELAY.url.replace(/^http/i, "ws").replace(/\/+$/, "") + "/host?key=" + encodeURIComponent(loadCode()) + "&token=" + encodeURIComponent(RELAY.token)); } catch (e) { RELAY.state = "Bad relay address."; relayTell(); return; }
  RELAY.ws = ws; RELAY.state = "connecting"; relayTell();
  ws.onopen = () => { RELAY.state = "connected"; RELAY.tries = 0; log("Remote relay connected"); relayTell(); };
  ws.onmessage = e => { let m; try { m = JSON.parse(String(e.data)); } catch { return; }
    if (m.type === "cmd" && typeof m.action === "string") { if (hostWs && !hostWs.closed) hostWs.json({ type: "cmd", action: m.action.slice(0, 40), arg: m.arg, from: "relay" }); }
    else if (m.type === "relay-remote") { RELAY.remotes = m.count || 0; relayTell(); if (m.joined) tellHost({ type: "remote-info", ...remoteInfo(), joined: m.joined + " (relay)" }); }
    else if (m.type === "ready") { RELAY.remotes = m.remotes || 0; relayTell(); }
    else if (m.type === "denied") { RELAY.state = m.reason === "token" ? "The relay refused the token." : "The relay refused this connection."; RELAY.on = false; relayStop(); relayTell(); }
    else if (m.type === "replaced") { RELAY.state = "Another app took this relay room."; RELAY.on = false; relayStop(); relayTell(); } };
  ws.onclose = () => { RELAY.ws = null; RELAY.remotes = 0; if (!RELAY.on) return; RELAY.state = "reconnecting"; relayTell(); RELAY.t = setTimeout(relayConnect, Math.min(30000, 1500 * ++RELAY.tries)); };
  ws.onerror = () => {};
}

// accept a WebSocket upgrade and hand back the connection
function acceptWs(req, socket, ready) {
  const key = req.headers["sec-websocket-key"];
  if (!key || (req.headers.upgrade || "").toLowerCase() !== "websocket") { socket.destroy(); return; }
  socket.setNoDelay(true);
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + wsAccept(key) + "\r\n\r\n");
  const ws = new WsConn(socket, () => {}, () => {});   // the caller replaces these with its own handlers
  ready(ws);
}
// Only the app itself may use the local control and stream links, not other websites open in the browser.
function trustedOrigin(req) {
  if (!hostOk(req)) return false;
  const o = req.headers.origin;
  if (!o || o === "null") return true;                       // the app opened from a file, or a local tool
  try { const u = new URL(o); return (u.hostname === "localhost" || u.hostname === "127.0.0.1") && String(u.port || 80) === String(PORT); } catch { return false; }
}

/* ---------------- NDI (desktop apps; needs NDI Tools installed on this computer) ----------------
   The NDI runtime that NDI Tools installs is loaded when asked for. If it is not there, everything here simply says so.
   TRMWO_NDI_FAKE=1 swaps in a pretend NDI network so the app side can be tried without NDI Tools. */
const NDI = { tried: false, ok: false, why: "", lib: null, koffi: null, fake: !!process.env.TRMWO_NDI_FAKE, fn: {}, T: {}, finder: null };
function ndiLibPath() {
  const env = process.env;
  if (process.platform === "win32") {
    for (const f of [path.join(ROOT, "engine", "Processing.NDI.Lib.x64.dll"), path.join(ROOT, "Processing.NDI.Lib.x64.dll")]) if (fs.existsSync(f)) return f;  // the copy that comes with Revival Studio
    for (const k of ["NDI_RUNTIME_DIR_V6", "NDI_RUNTIME_DIR_V5", "NDI_RUNTIME_DIR_V4"]) if (env[k]) { const f = path.join(env[k], "Processing.NDI.Lib.x64.dll"); if (fs.existsSync(f)) return f; }
    return "Processing.NDI.Lib.x64.dll";
  }
  const c = [];
  for (const f of [path.join(ROOT, "engine", "libndi.dylib"), path.join(ROOT, "libndi.dylib")]) if (fs.existsSync(f)) c.push(f);  // the copy that comes with Revival Studio
  for (const k of ["NDI_RUNTIME_DIR_V6", "NDI_RUNTIME_DIR_V5", "NDI_RUNTIME_DIR_V4"]) if (env[k]) c.push(path.join(env[k], "libndi.dylib"));
  c.push("/usr/local/lib/libndi.dylib", "/Library/NDI SDK for Apple/lib/macOS/libndi.dylib", "libndi.dylib");
  return c.find(f => !f.includes("/") || fs.existsSync(f));
}
function ndiLoad() {
  if (NDI.tried) return NDI.ok; NDI.tried = true;
  if (NDI.fake) { NDI.ok = true; return true; }
  try {
    const koffi = require("koffi"); NDI.koffi = koffi;
    const lib = koffi.load(ndiLibPath()); NDI.lib = lib;
    const T = NDI.T;
    T.Source = koffi.struct("NDIlib_source_t", { p_ndi_name: "const char *", p_url_address: "const char *" });
    T.FindCreate = koffi.struct("NDIlib_find_create_t", { show_local_sources: "bool", p_groups: "const char *", p_extra_ips: "const char *" });
    T.RecvCreate = koffi.struct("NDIlib_recv_create_v3_t", { source_to_connect_to: T.Source, color_format: "int", bandwidth: "int", allow_video_fields: "bool", p_ndi_recv_name: "const char *" });
    T.SendCreate = koffi.struct("NDIlib_send_create_t", { p_ndi_name: "const char *", p_groups: "const char *", clock_video: "bool", clock_audio: "bool" });
    T.Video = koffi.struct("NDIlib_video_frame_v2_t", { xres: "int", yres: "int", FourCC: "uint32", frame_rate_N: "int", frame_rate_D: "int", picture_aspect_ratio: "float", frame_format_type: "int", timecode: "int64", p_data: "void *", line_stride_in_bytes: "int", p_metadata: "const char *", timestamp: "int64" });
    T.Audio = koffi.struct("NDIlib_audio_frame_v3_t", { sample_rate: "int", no_channels: "int", no_samples: "int", timecode: "int64", FourCC: "uint32", p_data: "void *", channel_stride_in_bytes: "int", p_metadata: "const char *", timestamp: "int64" });
    const f = NDI.fn;
    f.init = lib.func("bool NDIlib_initialize()");
    f.findCreate = lib.func("void *NDIlib_find_create_v2(const NDIlib_find_create_t *s)");
    f.findWait = lib.func("bool NDIlib_find_wait_for_sources(void *i, uint32_t ms)");
    f.findGet = lib.func("void *NDIlib_find_get_current_sources(void *i, _Out_ uint32_t *n)");
    f.recvCreate = lib.func("void *NDIlib_recv_create_v3(const NDIlib_recv_create_v3_t *s)");
    f.recvDestroy = lib.func("void NDIlib_recv_destroy(void *i)");
    f.recvCapture = lib.func("int NDIlib_recv_capture_v3(void *i, _Inout_ NDIlib_video_frame_v2_t *v, _Inout_ NDIlib_audio_frame_v3_t *a, void *m, uint32_t ms)");
    f.freeVideo = lib.func("void NDIlib_recv_free_video_v2(void *i, const NDIlib_video_frame_v2_t *v)");
    f.freeAudio = lib.func("void NDIlib_recv_free_audio_v3(void *i, const NDIlib_audio_frame_v3_t *a)");
    f.sendCreate = lib.func("void *NDIlib_send_create(const NDIlib_send_create_t *s)");
    f.sendDestroy = lib.func("void NDIlib_send_destroy(void *i)");
    f.sendVideo = lib.func("void NDIlib_send_send_video_v2(void *i, const NDIlib_video_frame_v2_t *v)");
    f.sendAudio = lib.func("void NDIlib_send_send_audio_v3(void *i, const NDIlib_audio_frame_v3_t *a)");
    if (!f.init()) throw new Error("This computer's processor is not supported by NDI");
    NDI.ok = true;
  } catch (e) {
    NDI.ok = false;
    NDI.why = /koffi/.test(e.message) && /Cannot find module/.test(e.message) ? "The NDI add-on is not part of this copy of the app." : /Processing\.NDI|libndi|dlopen|load/i.test(e.message) ? "NDI Tools is not installed on this computer. Install it (free, from ndi.video/tools), then restart the app." : e.message;
    log("NDI not available: " + e.message);
  }
  return NDI.ok;
}
function ndiStatus() { ndiLoad(); return { ok: NDI.ok, why: NDI.why, fake: NDI.fake, desktop: !!DESKTOP }; }
const FAKE_SOURCES = ["STUDIO-PC (Camera 1)", "STUDIO-PC (Slides)", "IPHONE (Back Camera)"];
async function ndiFind() {
  if (!ndiLoad()) return { ok: false, why: NDI.why, sources: [] };
  if (NDI.fake) return { ok: true, sources: FAKE_SOURCES.map(n => ({ name: n, url: "" })) };
  try {
    if (!NDI.finder) NDI.finder = NDI.fn.findCreate({ show_local_sources: true, p_groups: null, p_extra_ips: null });
    await new Promise(r => NDI.fn.findWait.async(NDI.finder, 1500, () => r()));
    const n = [0], p = NDI.fn.findGet(NDI.finder, n);
    const list = n[0] ? NDI.koffi.decode(p, NDI.koffi.array(NDI.T.Source, n[0])) : [];
    return { ok: true, sources: list.map(s => ({ name: s.p_ndi_name, url: s.p_url_address || "" })) };
  } catch (e) { return { ok: false, why: e.message, sources: [] }; }
}
// sending: the app pushes picture (RGBA) and sound (planar float) over a WebSocket; each message starts with 1 byte: 1 = picture, 2 = sound
function ndiOutConn(ws, name) {
  let send = null, cfg = { w: 1280, h: 720, fps: 30, rate: 48000, ch: 2 }, frames = 0, last = 0;
  ws.onMessage = (data, isText) => {
    if (isText) {
      let m; try { m = JSON.parse(data.toString("utf8")); } catch { return; }
      if (m.type !== "start") return;
      cfg = { ...cfg, w: Math.min(3840, +m.w || 1280), h: Math.min(2160, +m.h || 720), fps: Math.min(60, +m.fps || 30), rate: +m.rate || 48000, ch: Math.max(1, Math.min(8, +m.ch || 2)) };
      const nm = String(m.name || "TRMWO Program").replace(/[^\w .\-()]/g, "").slice(0, 60) || "TRMWO Program";
      if (!ndiLoad()) { ws.json({ type: "error", message: NDI.why }); return; }
      try {
        if (!NDI.fake) send = NDI.fn.sendCreate({ p_ndi_name: nm, p_groups: null, clock_video: false, clock_audio: false });
        else send = { fake: true };
        ws.json({ type: "ready", name: nm }); log("NDI output \"" + nm + "\" started"); cfg.name = nm;
      } catch (e) { ws.json({ type: "error", message: e.message }); }
      return;
    }
    if (!send || !data.length) return;
    const kind = data[0], body = data.subarray(1);
    try {
      if (kind === 1 && body.length >= cfg.w * cfg.h * 4) {
        frames++; last = Date.now();
        if (send.fake) { if (frames % 60 === 1) ws.json({ type: "stats", frames }); return; }
        NDI.fn.sendVideo(send, { xres: cfg.w, yres: cfg.h, FourCC: 0x41424752, frame_rate_N: cfg.fps * 1000, frame_rate_D: 1000, picture_aspect_ratio: cfg.w / cfg.h, frame_format_type: 1, timecode: 0x7fffffffffffffffn, p_data: body, line_stride_in_bytes: cfg.w * 4, p_metadata: null, timestamp: 0 });
        if (frames % 60 === 1) ws.json({ type: "stats", frames });
      } else if (kind === 2 && !send.fake) {
        const ns = Math.floor(body.length / 4 / cfg.ch); if (!ns) return;
        NDI.fn.sendAudio(send, { sample_rate: cfg.rate, no_channels: cfg.ch, no_samples: ns, timecode: 0x7fffffffffffffffn, FourCC: 0x70544c46, p_data: body, channel_stride_in_bytes: ns * 4, p_metadata: null, timestamp: 0 });
      }
    } catch (e) { log("NDI output problem: " + e.message); }
  };
  ws.onClose = () => { if (send && !send.fake) { try { NDI.fn.sendDestroy(send); } catch {} } if (cfg.name) log("NDI output \"" + cfg.name + "\" stopped"); send = null; };
}
// receiving: the helper pushes picture (RGBA) and sound (planar float) to the app. Message: 1 byte kind, then
//   picture: int32 width, int32 height, pixels;  sound: int32 rate, int32 channels, int32 samples, planar floats
function ndiInConn(ws) {
  let recv = null, stop = false, fakeT = null;
  const cleanup = () => { stop = true; clearInterval(fakeT); if (recv && !recv.fake) { const r = recv; recv = null; try { NDI.fn.recvDestroy(r); } catch {} } recv = null; };
  ws.onClose = cleanup;
  ws.onMessage = (data, isText) => {
    if (!isText) return; let m; try { m = JSON.parse(data.toString("utf8")); } catch { return; }
    if (m.type !== "start") return;
    if (!ndiLoad()) { ws.json({ type: "error", message: NDI.why }); return; }
    const name = String(m.source || "");
    if (NDI.fake) {   // a moving test picture and a quiet tone
      recv = { fake: true }; let n = 0; const W = 640, H = 360;
      ws.json({ type: "ready", source: name });
      fakeT = setInterval(() => {
        if (ws.s.writableLength > 8e6) return; n++;
        const b = Buffer.alloc(9 + W * H * 4); b[0] = 1; b.writeInt32LE(W, 1); b.writeInt32LE(H, 5);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = 9 + (y * W + x) * 4; b[o] = (x + n * 6) & 255; b[o + 1] = y & 255; b[o + 2] = 120; b[o + 3] = 255; }
        ws.send(b, 0x2);
        const ns = 1600, a = Buffer.alloc(13 + ns * 8); a[0] = 2; a.writeInt32LE(48000, 1); a.writeInt32LE(2, 5); a.writeInt32LE(ns, 9);
        for (let c = 0; c < 2; c++) for (let i = 0; i < ns; i++) a.writeFloatLE(.1 * Math.sin((n * ns + i) * 2 * Math.PI * 440 / 48000), 13 + (c * ns + i) * 4);
        ws.send(a, 0x2);
      }, 33); return;
    }
    try {
      const T = NDI.T, f = NDI.fn;
      recv = f.recvCreate({ source_to_connect_to: { p_ndi_name: name, p_url_address: null }, color_format: 2, bandwidth: 100, allow_video_fields: false, p_ndi_recv_name: "Revival Studio" });
      if (!recv) throw new Error("Could not connect to that NDI source");
      ws.json({ type: "ready", source: name }); log("NDI input \"" + name + "\" connected");
      const v = {}, a = {}; const koffi = NDI.koffi;
      const loop = () => {
        if (stop || !recv) return;
        f.recvCapture.async(recv, v, a, null, 100, (err, type) => {
          if (stop || !recv) return;
          try {
            if (!err && type === 1 && v.p_data) {
              const w = v.xres, h = v.yres, stride = v.line_stride_in_bytes, view = Buffer.from(koffi.view(v.p_data, stride * h));
              if (ws.s.writableLength < 12e6) {
                const b = Buffer.alloc(9 + w * h * 4); b[0] = 1; b.writeInt32LE(w, 1); b.writeInt32LE(h, 5);
                if (stride === w * 4) view.copy(b, 9, 0, w * h * 4); else for (let y = 0; y < h; y++) view.copy(b, 9 + y * w * 4, y * stride, y * stride + w * 4);
                ws.send(b, 0x2);
              }
              f.freeVideo(recv, v);
            } else if (!err && type === 2 && a.p_data) {
              const ns = a.no_samples, ch = Math.min(a.no_channels, 8), cs = a.channel_stride_in_bytes, view = Buffer.from(koffi.view(a.p_data, cs * ch));
              const b = Buffer.alloc(13 + ns * ch * 4); b[0] = 2; b.writeInt32LE(a.sample_rate, 1); b.writeInt32LE(ch, 5); b.writeInt32LE(ns, 9);
              for (let c = 0; c < ch; c++) view.copy(b, 13 + c * ns * 4, c * cs, c * cs + ns * 4);
              ws.send(b, 0x2); f.freeAudio(recv, a);
            }
          } catch (e) { log("NDI input problem: " + e.message); }
          setImmediate(loop);
        });
      };
      loop();
    } catch (e) { ws.json({ type: "error", message: e.message }); }
  };
}

server.on("upgrade", (req, socket) => {
  if (!trustedOrigin(req)) { log("Refused a connection from " + req.headers.origin); socket.destroy(); return; }
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/ndi-out") { acceptWs(req, socket, ws => ndiOutConn(ws, u.searchParams.get("name"))); return; }
  if (u.pathname === "/ndi-in") { acceptWs(req, socket, ws => ndiInConn(ws)); return; }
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
        else if (msg.type === "remote" || msg.type === "ext") {
          if (msg.type === "remote") remoteOn = !!msg.on; else { extOn = !!msg.on; log("External control (Duet / Companion) " + (extOn ? "on" : "off")); }
          if (msg.on) startLan(err => ws.json(remoteInfo(err ? { error: err.code === "EADDRINUSE" ? "The remote's network ports (8091–8099) are all in use." : err.message } : {})));
          else {
            if (msg.type === "remote") { for (const r of remotes) { try { r.ws.json({ type: "bye", reason: "off" }); r.ws.s.end(); } catch {} } remotes.clear(); }
            stopLan(); ws.json(remoteInfo());
          }
        } else if (msg.type === "pair-new") {   // a new pairing code: phones (remote and camera) and Companion using the old one are disconnected
          saveCode(newCode()); log("A new pairing code was made: phones and Companion using the old one are disconnected");
          for (const r of remotes) { try { r.ws.json({ type: "bye", reason: "code" }); r.ws.s.end(); } catch {} } remotes.clear();
          for (const ph of [...CAM.phones.values()]) { try { ph.ws.json({ type: "bye", reason: "code" }); ph.ws.s.end(); } catch {} }
          ws.json(remoteInfo({ newCode: true })); camHostMsg(camInfo());
        } else if (msg.type === "gs") { gsSet(msg); }
        else if (msg.type === "gs-raw") { GS.raw = !!msg.on; }
        else if (msg.type === "gs-do") { const ok = gsDo(msg); ws.json({ type: "gs-ack", ok, act: msg.act }); }
        else if (msg.type === "relay") {
          RELAY.on = !!msg.on; if (typeof msg.url === "string") RELAY.url = msg.url.trim().slice(0, 200); if (typeof msg.token === "string") RELAY.token = msg.token.slice(0, 100);
          relayStop(); if (RELAY.on) { RELAY.tries = 0; relayConnect(); } else RELAY.state = "off"; relayTell();
        } else if (msg.type === "cam") {
          CAM.on = !!msg.on;
          if (msg.on) startCam(err => ws.json(camInfo(err ? { error: err.code === "EADDRINUSE" ? "The camera's network ports (8443–8452) are all in use." : err.message } : {})));
          else { stopCam(); ws.json(camInfo()); }
        } else if (msg.type === "cam-to") { const ph = CAM.phones.get(String(msg.id)); if (ph) ph.ws.json({ type: "sig", data: msg.data }); }
        else if (msg.type === "cam-tally") { const ph = CAM.phones.get(String(msg.id)); if (ph) ph.ws.json({ type: "tally", on: !!msg.on }); }
        else if (msg.type === "cam-note") { const t = String(msg.text || "").slice(0, 120); for (const ph of CAM.phones.values()) if (msg.id === "*" || String(msg.id) === ph.id) ph.ws.json({ type: "note", text: t }); }
        else if (msg.type === "cam-kick") { const ph = CAM.phones.get(String(msg.id)); if (ph) { try { ph.ws.json({ type: "bye" }); ph.ws.s.end(); } catch {} } }
        else if (msg.type === "newcode") {
          saveCode(newCode());
          for (const r of remotes) { try { r.ws.json({ type: "bye", reason: "code" }); r.ws.s.end(); } catch {} }
          remotes.clear(); log("Phone remote: new code, all phones disconnected"); if (RELAY.on) { relayStop(); setTimeout(relayConnect, 400); }
          ws.json(remoteInfo());
        } else if (msg.type === "info") { ws.json(remoteInfo()); if (CAM.on) ws.json(camInfo()); }
      };
      ws.onClose = () => { if (hostWs === ws) { hostWs = null; for (const r of remotes) r.ws.json({ type: "hello", app: "TRMWO Service App", hostOnline: false }); } };
    });
    return;
  }
  const key = req.headers["sec-websocket-key"];
  if (!key || (req.headers.upgrade || "").toLowerCase() !== "websocket") { socket.destroy(); return; }
  socket.setNoDelay(true);
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + wsAccept(key) + "\r\n\r\n");
  let mine = null, recS = null, bakS = null;
  const ws = new WsConn(socket, (data, isText) => {
    if (isText) {
      let msg; try { msg = JSON.parse(data.toString("utf8")); } catch { return; }
      if ((msg.type === "engine-sub" || msg.type === "engine" || msg.type === "engine-quit") && ACTIVE()) { engineWsMessage(ws, msg); return; }
      if (msg.type === "start" && msg.native && ACTIVE()) { startNative(ws, msg); return; }
      if (native && (msg.type === "stop" || msg.type === "resume" || msg.type === "dest")) {
        if (msg.type === "stop") stopNative();
        else if (msg.type === "resume") { native.ws = ws; ws.json({ type: "resumed", native: true, started: native.started, dests: [...native.dests].map(([id, d]) => ({ id, name: d.name, state: d.state, health: d.health, note: d.note || "" })) }); }
        else if (msg.action === "start") nativeDestStart(msg); else if (msg.action === "stop") { ENGINE.cmd({ cmd: "dest.stop", id: String(msg.id) }); const d = native.dests.get(String(msg.id)); if (d) d.state = "stopped"; nativeSend({ type: "dest", id: String(msg.id), state: "stopped" }); }
        return;
      }
      if (msg.type === "hello") ws.json({ type: "hello", version: 2, busy: !!session || !!native, live: !!(session && !session.ended) || !!native, started: session ? session.started : native ? native.started : 0, native: !!native });
      else if ((msg.type === "start" || msg.type === "resume" || msg.type === "rec-start" || msg.type === "bak-start") && !ACTIVE()) ws.json({ type: "error", message: "This computer isn't approved yet. Open the app from its icon to activate it." });
      else if (msg.type === "start") { startSession(ws, msg).then(() => { mine = session && session.ws === ws ? session : null; }); }
      else if (msg.type === "resume") { if (session && !session.ended && !session.stopping) { mine = session; resumeSession(session, ws); } else ws.json({ type: "ended", code: 0, message: "" }); }
      else if (msg.type === "stop") { stopSession(mine || session); }
      else if (msg.type === "dest" && mine && !mine.ended) { if (msg.action === "start") { const s0 = mine; vaultFill(normOutput(msg)).then(f => { if (!f || s0.ended) return; if (f.vaultMiss) ws.json({ type: "dest", id: f.id, state: "error", message: `The saved stream key for ${f.name || f.id} can't be opened on this computer. Paste it again in Stream settings.` }); else startDest(s0, f); }); } else if (msg.action === "stop") stopDest(mine, String(msg.id)); }
      else if (msg.type === "rec-start") { recS = engineMode && ENGINE.running() ? startNativeRecording(ws, msg) : startRecording(ws, msg); }
      else if (msg.type === "rec-stop") { if (recS && recS.native) stopNativeRecording(recS); else stopRecording(recS); }
      else if (msg.type === "bak-start") { bakS = startBackup(ws, msg); }
      else if (msg.type === "bak-stop") { stopBackup(bakS); }
      return;
    }
    if (ws.engineSub) { ENGINE.rawFromApp(data); return; }
    if (bakS) { if (!bakS.ended && !bakS.stopping) { try { bakS.ff.stdin.write(data); } catch {} } return; }
    if (recS) { if (!recS.native) recData(recS, data); return; }
    if (mine && !mine.ended && mine.ws === ws) {
      if (mine.o.direct) { const pay = data.subarray(1); if (data[0] === 1) { if (!(mine.mixer && mine.mixer.ok && !mine.mixer.dead)) sessionAudio(mine, pay); } else sessionData(mine, pay); }   // direct route: first byte 0 = picture, 1 = sound
      else sessionData(mine, data);
    }
  }, () => {
    if (ws.engineUnsub) ws.engineUnsub();
    if (native && native.ws === ws) native.ws = null;   // a stream through the engine carries on as it is
    // the app window went away: the stream carries on until the app comes back or Stop is pressed
    if (mine && mine.ws === ws) { mine.ws = null; if (mine.enc) { const e = mine.enc; mine.encGen++; mine.enc = null; try { e.stdin.end(); } catch {} } }
    if (recS && !recS.native) stopRecording(recS);   // an engine recording carries on (the engine has the picture and sound itself)
    if (bakS) stopBackup(bakS);
  });
});

let logFile = null;
if (DESKTOP) {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); logFile = path.join(DATA_DIR, "helper.log");
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1e6) fs.renameSync(logFile, logFile + ".old"); } catch { logFile = null; }
}


/* ---------------- maintenance: show what can be cleared safely, clear it, and tidy by itself ----------------
 * Only temporary and rebuildable things are ever touched: picture frames made for Virality analysis, analysis downloads,
 * caches of the speech window and of the app window, old copies of the log, and (only when asked) unused Whisper models.
 * Settings, saved looks, pictures, licence, recordings, Bible and the active Whisper model are never touched. */
const MAINT_FILE = path.join(DATA_DIR, "maint.json");
function maintCfg() { try { return Object.assign({ auto: true }, JSON.parse(fs.readFileSync(MAINT_FILE, "utf8"))); } catch { return { auto: true }; } }
function dirSize(d, depth) { let n = 0; depth = depth || 0; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); try { if (e.isDirectory()) { if (depth < 8) n += dirSize(f, depth + 1); } else if (e.isFile()) n += fs.statSync(f).size; } catch {} } } catch {} return n; }
function maintBusy() { return !!(onAirNow() || [...ANA.jobs.values()].some(j => j && j.status !== "done" && j.status !== "error")); }
const CACHE_NAMES = ["Cache", "Code Cache", "GPUCache", "DawnCache", "GrShaderCache", "ShaderCache", "GraphiteDawnCache", "component_crx_cache"];
function cacheDirs(root) { const out = []; for (const base of [root, path.join(root, "Default")]) for (const n of CACHE_NAMES) { const d = path.join(base, n); try { if (fs.statSync(d).isDirectory()) out.push(d); } catch {} } return out; }
const EL = (() => { try { return require("electron"); } catch { return null; } })();
const elUser = () => { try { return EL && EL.app ? EL.app.getPath("userData") : null; } catch { return null; } };
function modelFiles() { try { return fs.readdirSync(whisperDir()).filter(f => /^ggml-.*\.bin$/.test(f)).map(f => ({ f, bytes: fs.statSync(path.join(whisperDir(), f)).size })); } catch { return []; } }
async function maintItems() {
  const items = [];
  const dd = n => path.join(DATA_DIR, n);
  items.push({ id: "frames", name: "Virality picture frames", note: "Small pictures made while Virality looks for the best moments. Made again when needed.", bytes: dirSize(dd("frames")), def: true });
  items.push({ id: "downloads", name: "Downloaded videos for analysis", note: "Copies of videos fetched for Virality analysis. Your recordings are not here.", bytes: dirSize(dd("downloads")), def: true });
  items.push({ id: "speechcache", name: "Speech window cache", note: "Temporary files of the online speech window. Rebuilt on its own.", bytes: [dd("SpeechBrowser"), dd("Browser")].reduce((a, r) => a + cacheDirs(r).reduce((x, d) => x + dirSize(d), 0), 0), def: true });
  let ec = 0; try { if (EL && EL.session) ec = await EL.session.defaultSession.getCacheSize(); } catch {}
  const ud = elUser(); if (ud) ec += cacheDirs(ud).reduce((x, d) => x + dirSize(d), 0);
  items.push({ id: "appcache", name: "App window cache", note: "Temporary pictures, scripts and graphics-card caches kept by the app window. Rebuilt on its own; the first start after clearing can take a second longer.", bytes: ec, def: true });
  let lg = 0; try { lg += fs.statSync(logFile).size; } catch {} try { lg += fs.statSync(logFile + ".old").size; } catch {}
  items.push({ id: "applog", name: "Helper log (history of what the app did)", note: "The old copy is deleted and the current one is cut down to its newest part. Keep it if you are about to send me a problem report.", bytes: lg, def: false });
  const act = WH.model ? "ggml-" + WH.model + ".bin" : "";
  for (const m of modelFiles()) if (m.f !== act) items.push({ id: "model:" + m.f, name: "Whisper model " + m.f.replace(/^ggml-|\.bin$/g, ""), note: "Not in use right now. You can download it again later.", bytes: m.bytes, def: false });
  return items;
}
async function maintClean(ids, olderDays) {
  const r = { freed: 0, done: [], skipped: [] };
  if (maintBusy()) { r.skipped.push("A stream, recording or analysis is running. Cleaning waits until it is finished."); return r; }
  const cut = olderDays ? Date.now() - olderDays * 864e5 : 0;
  const wipe = (d, keepRoot) => { let n = 0; try { for (const e of fs.readdirSync(d)) { const f = path.join(d, e); try { const st = fs.statSync(f); if (cut && st.mtimeMs > cut) continue; const sz = st.isDirectory() ? dirSize(f) : st.size; fs.rmSync(f, { recursive: true, force: true }); n += sz; } catch {} } } catch {} return n; };
  for (const id of ids) {
    let n = 0;
    if (id === "frames") n = wipe(path.join(DATA_DIR, "frames"));
    else if (id === "downloads") n = wipe(path.join(DATA_DIR, "downloads"));
    else if (id === "speechcache") { for (const root of [path.join(DATA_DIR, "SpeechBrowser"), path.join(DATA_DIR, "Browser")]) for (const d of cacheDirs(root)) { const sz = dirSize(d); try { fs.rmSync(d, { recursive: true, force: true }); n += sz; } catch {} } }
    else if (id === "appcache") { let before = 0; try { if (EL && EL.session) { before = await EL.session.defaultSession.getCacheSize(); await EL.session.defaultSession.clearCache(); try { await EL.session.defaultSession.clearCodeCaches({}); } catch {} } } catch {} n += before;
      const ud = elUser(); if (ud) for (const d of cacheDirs(ud)) { const sz = dirSize(d); try { fs.rmSync(d, { recursive: true, force: true }); n += Math.max(0, sz - dirSize(d)); } catch {} } }
    else if (id === "applog") { try { n += fs.statSync(logFile + ".old").size; fs.rmSync(logFile + ".old", { force: true }); } catch {}
      try { const st = fs.statSync(logFile); if (st.size > 150000) { const fd = fs.openSync(logFile, "r"), b = Buffer.alloc(100000); fs.readSync(fd, b, 0, 100000, st.size - 100000); fs.closeSync(fd); const t = b.toString("utf8"); fs.writeFileSync(logFile, t.slice(t.indexOf("\n") + 1)); n += st.size - 100000; } } catch {} }
    else if (id.startsWith("model:")) { const f = id.slice(6); if (/^ggml-[\w.\-]+\.bin$/.test(f) && f !== (WH.model ? "ggml-" + WH.model + ".bin" : "")) { try { const sz = fs.statSync(path.join(whisperDir(), f)).size; fs.rmSync(path.join(whisperDir(), f), { force: true }); n += sz; } catch {} } }
    else continue;
    r.freed += n; r.done.push(id);
  }
  return r;
}
let tidyT = null;
function maintAuto() {
  if (!DESKTOP || !maintCfg().auto || maintBusy()) return;
  maintItems().then(async items => { const big = items.find(i => i.id === "appcache"), ids = ["frames", "downloads"]; if (big && big.bytes > 200e6) ids.push("appcache");
    const a = await maintClean(ids, 3); const b = await maintClean(["speechcache"], 0);
    const mb = Math.round((a.freed + b.freed) / 1048576); if (mb > 0) log("Automatic tidy-up: cleared " + mb + " MB of temporary files"); }).catch(() => {});
}
if (DESKTOP) { setTimeout(maintAuto, 120000); setInterval(maintAuto, 6 * 3600 * 1000).unref?.(); }

// quick upload + ping test against Cloudflare's public speed endpoint (used by the pre-service check)
function speedTest() {
  return new Promise(done => {
    const t0 = Date.now(), N = 3e6, body = Buffer.alloc(N, 1); let ping = null, fin = false;
    const end = r => { if (!fin) { fin = true; done(r); } };
    const pr = https.request({ host: "speed.cloudflare.com", path: "/__down?bytes=0", method: "GET", timeout: 5000 }, rs => { rs.resume(); rs.on("end", () => { ping = Date.now() - t0; }); });
    pr.on("error", () => {}); pr.on("timeout", () => pr.destroy()); pr.end();
    setTimeout(() => {
      const t1 = Date.now();
      const rq = https.request({ host: "speed.cloudflare.com", path: "/__up", method: "POST", timeout: 9000, headers: { "content-type": "application/octet-stream", "content-length": N } }, rs => { rs.resume(); rs.on("end", () => end({ ok: true, mbps: +(N * 8 / 1e6 / ((Date.now() - t1) / 1000)).toFixed(1), ping })); });
      rq.on("error", () => end({ ok: false, ping })); rq.on("timeout", () => { rq.destroy(); end({ ok: false, ping }); }); rq.end(body);
    }, 600);
  });
}
// a stream key is never written to the log (ffmpeg's own error text can contain the whole address): rtmp(s)://host/app/KEY → rtmp(s)://host/app/****
const maskKeys = t => String(t).replace(/\b(rtmps?:\/\/[^\s\/]+\/[^\s\/]+\/)[^\s"'<>]+/gi, "$1****");
function log(m) {
  const line = new Date().toLocaleString() + "  " + maskKeys(m);
  if (logFile) { try { fs.appendFileSync(logFile, line + os.EOL); } catch {} } else console.log(line);
}
// a stray error is written to the log and the app carries on (no pop-up for every one; streams and recordings keep running)
let lastErrAt = 0;
function strayError(kind, e) {
  log(kind + ": " + (e && e.stack || e));
  try { if (typeof noteIssue === "function") noteIssue("helper", String(e && e.message || e).slice(0, 200)); } catch {}
  // only a repeated burst of errors gets a message, at most once every 10 minutes
  const t = Date.now(); strayError.n = (strayError.n || []).filter(x => t - x < 60000); strayError.n.push(t);
  if (DESKTOP && strayError.n.length >= 8 && t - lastErrAt > 600000) { lastErrAt = t; alertBox("Revival Studio hit repeated errors. It keeps running; if something stops working, close and open the app. Details are in helper.log."); }
}
process.on("uncaughtException", e => strayError("Unexpected error", e));
process.on("unhandledRejection", e => strayError("Unhandled promise error", e));
/* ---------------- desktop window ---------------- */
let lastAlive = 0;
function alertBox(msg) {
  log("Message: " + msg.replace(/\n/g, " "));
  if (process.platform === "darwin") {
    const s = String(msg).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    try { spawn("/usr/bin/osascript", ["-e", `display dialog "${s}" buttons {"OK"} default button "OK" with title "Revival Studio" with icon note`], { stdio: "ignore", detached: true }).unref(); } catch {}
    return;
  }
  if (process.platform !== "win32") { console.error(msg); return; }
  const ps = "Add-Type -AssemblyName PresentationFramework;[System.Windows.MessageBox]::Show('" + String(msg).replace(/'/g, "''") + "','Revival Studio') | Out-Null";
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
/* ---------------- monitors plugged in, as the system sees them (names; mirrored ones count separately) ---------------- */
const PHYS = { at: 0, list: null, busy: null };
function physicalMonitors(fresh) {
  if (!fresh && PHYS.list && Date.now() - PHYS.at < 15000) return Promise.resolve(PHYS.list);
  if (PHYS.busy) return PHYS.busy;
  const run = (cmd, args) => new Promise(r => { let out = ""; let p; try { p = spawn(cmd, args, { stdio: ["ignore", "pipe", "ignore"], ...NOWIN }); } catch { return r(""); }
    const t = setTimeout(() => { try { p.kill(); } catch {} }, 8000); p.stdout.on("data", d => out += d); p.on("close", () => { clearTimeout(t); r(out); }); p.on("error", () => { clearTimeout(t); r(""); }); });
  PHYS.busy = (async () => {
    let list = null;
    try {
      if (process.platform === "win32") {
        const ps = "Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID -ErrorAction SilentlyContinue | ForEach-Object { $n=($_.UserFriendlyName | Where-Object {$_ -ne 0} | ForEach-Object {[char]$_}) -join ''; $m=($_.ManufacturerName | Where-Object {$_ -ne 0} | ForEach-Object {[char]$_}) -join ''; if(-not $n){$n=$m}; $n }";
        const out = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps]);
        list = out.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(name => ({ name }));
      } else if (process.platform === "darwin") {
        const out = await run("/usr/sbin/system_profiler", ["SPDisplaysDataType", "-json"]);
        const j = JSON.parse(out || "{}"); list = [];
        for (const g of j.SPDisplaysDataType || []) for (const d of g.spdisplays_ndrvs || []) list.push({ name: d._name || "Display", mirror: /on/i.test(String(d.spdisplays_mirror || "")), main: /yes/i.test(String(d.spdisplays_main || "")), res: d._spdisplays_resolution || d.spdisplays_resolution || "" });
      }
    } catch { list = null; }
    PHYS.list = list; PHYS.at = Date.now(); PHYS.busy = null; return list;
  })();
  return PHYS.busy;
}
/* ---------------- Whisper (whisper.cpp server): offline speech, more accurate than the light engine ---------------- */
const WHISPER_BIN = (() => { const p = path.join(ROOT, "whisper", process.platform === "win32" ? "whisper-server.exe" : "whisper-server"); return fs.existsSync(p) ? p : null; })();
// MB. The "-q5" files are compressed copies of the same models: about a third of the size, quicker, and as accurate in practice.
// large-v3-turbo is the newest and most accurate Whisper that is still fast (best on a strong computer).
const WHISPER_MODELS = { "base.en-q5_1": 57, "base-q5_1": 57, "small.en-q5_1": 181, "medium.en-q5_0": 514, "small-q5_1": 181, "medium-q5_0": 514, "large-v3-turbo-q5_0": 574,
  "base.en": 148, "small.en": 488, "medium.en": 1533, "base": 148, "small": 488, "medium": 1533 };
const WH = { proc: null, model: "", gpu: false, started: null, port: 8092, dl: null, busy: false, want: null, restarting: null, rs: [] };
const whisperDir = () => path.join(DATA_DIR, "whisper-models");
const whisperFile = m => path.join(whisperDir(), "ggml-" + m + ".bin");
function whisperState() {
  const models = {}; for (const [m, mb] of Object.entries(WHISPER_MODELS)) { let have = false; try { have = fs.statSync(whisperFile(m)).size > 1e5; } catch {} models[m] = { have, mb }; }
  return { available: !!WHISPER_BIN, gpu: !!WHISPER_GPU_BIN, gpuOn: !!(WH.gpu && WH.proc && WH.proc.exitCode == null), models, running: !!(WH.proc && WH.proc.exitCode == null), model: WH.model, download: WH.dl ? { m: WH.dl.m, pct: WH.dl.pct, error: WH.dl.error || "" } : null };
}
function whisperDownload(m) {
  if (WH.dl && !WH.dl.done && !WH.dl.error) return;
  try { fs.mkdirSync(whisperDir(), { recursive: true }); } catch {}
  const dl = WH.dl = { m, pct: 0, done: false, error: "" }, dest = whisperFile(m), part = dest + ".part";
  const get = (u, hops) => {
    const g = https.get(u, { headers: { "user-agent": "TRMWO Service App" }, timeout: 30000 }, rs => {
      if (rs.statusCode >= 300 && rs.statusCode < 400 && rs.headers.location && hops < 6) { rs.resume(); return get(new URL(rs.headers.location, u).href, hops + 1); }
      if (rs.statusCode !== 200) { rs.resume(); dl.error = "the download server answered " + rs.statusCode; return; }
      const total = +rs.headers["content-length"] || WHISPER_MODELS[m] * 1e6; let got = 0;
      const out = fs.createWriteStream(part); rs.on("data", c => { got += c.length; dl.pct = Math.min(99, Math.round(got / total * 100)); }); rs.pipe(out);
      out.on("finish", () => { try { fs.renameSync(part, dest); dl.pct = 100; dl.done = true; log("Whisper model " + m + " downloaded"); } catch (e) { dl.error = e.message; } });
      rs.on("error", e => { dl.error = e.message; }); out.on("error", e => { dl.error = e.message; });
    });
    g.on("timeout", () => g.destroy(new Error("the download timed out"))); g.on("error", e => { dl.error = e.message; });
  };
  get("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-" + m + ".bin", 0);
}
function whisperStop(keep) { if (!keep) WH.want = null; const p = WH.proc; WH.proc = null; WH.model = ""; if (p) try { p.kill(); } catch {} }
// Optional second engine built for the graphics card (Vulkan: NVIDIA, AMD and Intel). It is only used when the operator turns it on, and
// if it can't start the normal engine takes over, so a graphics-card problem never leaves the app without Whisper.
const WHISPER_GPU_BIN = (() => { const p = path.join(ROOT, "whisper-gpu", process.platform === "win32" ? "whisper-server.exe" : "whisper-server"); return fs.existsSync(p) ? p : null; })();
async function whisperStart(m, lang, gpu) {
  if (!WHISPER_BIN) return { ok: false, error: "The Whisper engine isn't part of this installation." };
  if (!whisperState().models[m].have) return { ok: false, error: "need-model" };
  const wantGpu = !!(gpu && WHISPER_GPU_BIN);
  if (WH.proc && WH.proc.exitCode == null && WH.model === m && !!WH.gpu === wantGpu) return { ok: true, running: true, gpu: WH.gpu };
  // a model copied by hand can be cut short by an interrupted download: say so instead of waiting for a crash
  try { const sz = fs.statSync(whisperFile(m)).size, want = WHISPER_MODELS[m] * 1e6;
    if (sz < want * 0.8) { const e = "The model file " + path.basename(whisperFile(m)) + " is incomplete (" + Math.round(sz / 1e6) + " MB, it should be about " + WHISPER_MODELS[m] + " MB). Download it again."; log("Whisper: " + e); return { ok: false, error: e }; } } catch {}
  whisperStop(true); WH.want = { m, lang, gpu: !!gpu };
  const tries = []; if (wantGpu) tries.push({ bin: WHISPER_GPU_BIN, fa: false, gpu: true }); tries.push({ bin: WHISPER_BIN, fa: true, gpu: false }, { bin: WHISPER_BIN, fa: false, gpu: false });
  let gpuFailed = "", r = null;
  for (let i = 0; i < tries.length; i++) {
    const t = tries[i]; r = await whisperSpawn(m, lang, t);
    if (r.ok) return { ok: true, gpu: t.gpu, gpuFailed };
    if (t.gpu) { gpuFailed = r.error; log("Whisper: the graphics-card engine didn't start, using the normal one. " + r.error); continue; }
    if (r.timeout || r.spawnErr) break;                    // the same thing would happen again
  }
  return { ok: false, error: r.error, gpuFailed };
}
async function whisperSpawn(m, lang, t) {
  const threads = Math.max(2, Math.min(12, Math.floor((os.cpus() || []).length * 0.6)));   // strong computers get more threads; the app keeps the rest
  const args = ["-m", whisperFile(m), "--host", "127.0.0.1", "--port", String(WH.port), "-t", String(threads)];
  if (t.fa) args.push("-fa");                              // flash attention: quicker on the processor (retried without if this engine refuses it)
  if (!/\.en(-q\d_\d)?$/.test(m)) args.push("-l", lang || "en");
  log("Whisper: starting " + (t.gpu ? "the graphics-card engine" : "the engine") + (t.fa ? " (fast attention)" : "") + " with " + path.basename(whisperFile(m)));
  let p; try { p = spawn(t.bin, args, { stdio: ["ignore", "pipe", "pipe"], cwd: path.dirname(t.bin), ...NOWIN }); } catch (e) { log("Whisper: couldn't start the engine: " + e.message); return { ok: false, spawnErr: true, error: "couldn't start the engine program: " + e.message }; }
  WH.proc = p; WH.model = m; WH.gpu = !!t.gpu; let errTail = "", spawnErr = "", code = null;
  const grab = d => { errTail = (errTail + d).slice(-1500); };
  p.stderr.on("data", grab); p.stdout.on("data", grab);
  p.on("error", e => { spawnErr = e.message; if (WH.proc === p) { WH.proc = null; WH.model = ""; } });
  p.on("exit", c => { code = c; if (WH.proc === p) { WH.proc = null; WH.model = ""; log("Whisper engine stopped" + (c ? " (code " + c + "): " + errTail.split("\n").filter(Boolean).slice(-3).join(" ") : "")); if (WH.started === p) whisperAutoRestart(); } });
  const why = () => {
    const tail = errTail.split("\n").map(x => x.trim()).filter(Boolean).slice(-2).join(" ").slice(0, 300);
    if (spawnErr) return "the engine program couldn't run (" + spawnErr + "). Antivirus may be blocking whisper-server.exe in the app folder";
    if (code === 3221225781 || code === -1073741515) return "Windows reports a missing system file for the engine (code " + code + "). Install the Microsoft Visual C++ Redistributable (x64) and try again";
    if (code === 3221225501 || code === -1073741795) return "this computer's processor can't run the engine (code " + code + ")";
    return "the engine stopped while starting" + (code != null ? " (code " + code + ")" : "") + (tail ? ": " + tail : ". The model file may be damaged; download it again");
  };
  // ready when it answers (loading a model takes a few seconds; the biggest ones on a slow disk up to a minute or two)
  for (let i = 0; i < 240; i++) { await new Promise(r => setTimeout(r, 500)); if (WH.proc !== p) { const e = why(); log("Whisper: " + e); return { ok: false, spawnErr: !!spawnErr, error: e }; }
    const up = await new Promise(r => { const q = http.get({ host: "127.0.0.1", port: WH.port, path: "/health", timeout: 800 }, rs => { rs.resume(); r(rs.statusCode === 200); }); q.on("error", () => r(false)); q.on("timeout", () => { q.destroy(); r(false); }); });
    if (up) { WH.started = p; log("Whisper engine ready (" + m + ", " + threads + " threads" + (t.gpu ? ", graphics card" : "") + ")"); return { ok: true }; } }
  log("Whisper: no answer after 2 minutes. " + errTail.split("\n").filter(Boolean).slice(-2).join(" "));
  try { p.kill(); } catch {}
  return { ok: false, timeout: true, error: "the engine didn't answer within 2 minutes" + (errTail ? ": " + errTail.split("\n").filter(Boolean).slice(-1)[0].slice(0, 200) : "") };
}
// the engine stopped by itself (not because listening was stopped): start it again, up to 5 times in 5 minutes
function whisperAutoRestart() {
  if (!WH.want || WH.restarting) return;
  const t = Date.now(); WH.rs = WH.rs.filter(x => t - x < 300000);
  if (WH.rs.length >= 5) { log("The Whisper engine keeps stopping; it is not restarted again for a while"); return; }
  WH.rs.push(t); const w = WH.want;
  WH.restarting = whisperStart(w.m, w.lang, w.gpu).then(r => { log("Whisper engine restart: " + (r.ok ? "ok" : r.error)); return r; }).catch(() => ({ ok: false })).finally(() => { WH.restarting = null; });
}
// what Whisper answered, in the log, so a "hears sound but writes nothing" problem can be seen (one line a minute at most)
const WHD = { ok: 0, empty: 0, err: 0, at: 0 };
function whDiag(r, bytes) {
  if (r.ok && r.text) { WHD.ok++; return; }
  if (r.ok) WHD.empty++; else WHD.err++;
  if (Date.now() - WHD.at < 60000) return; WHD.at = Date.now();
  log("Whisper: " + (r.ok ? "no words in a piece of " + (Math.max(0, bytes - 44) / 32000).toFixed(1) + " s; the engine answered " + JSON.stringify(r.raw || "") : "the engine gave an error: " + r.error) + " (words " + WHD.ok + ", empty " + WHD.empty + ", errors " + WHD.err + ", model " + (WH.model || "?") + ", " + (WH.gpu ? "graphics card" : "processor") + ")");
}
async function whisperTranscribe(wav, prompt, beam) {
  let r = await whisperTranscribeOnce(wav, prompt, beam);
  if (!r.ok && WH.want && (r.error === "not-running" || /ECONNREFUSED|ECONNRESET|socket hang up/i.test(String(r.error)))) {
    if (!WH.restarting) { WH.proc = null; whisperAutoRestart(); }
    if (WH.restarting) { const rr = await WH.restarting; if (rr && rr.ok) r = await whisperTranscribeOnce(wav, prompt, beam); }
  }
  return r;
}
function whisperTranscribeOnce(wav, prompt, beam) {
  return new Promise(resolve => {
    if (!WH.proc || WH.proc.exitCode != null) return resolve({ ok: false, error: "not-running" });
    const b = "----trmwo" + Date.now().toString(16), parts = [];
    const field = (k, v) => parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
    parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="speech.wav"\r\nContent-Type: audio/wav\r\n\r\n`), wav, Buffer.from("\r\n"));
    field("response_format", "json"); field("temperature", "0.0"); field("temperature_inc", "0.2"); field("suppress_non_speech", "true"); if (beam >= 2 && beam <= 8) field("beam_size", String(beam)); if (prompt) field("prompt", prompt);
    parts.push(Buffer.from(`--${b}--\r\n`));
    const body = Buffer.concat(parts), t0 = Date.now();
    const q = http.request({ host: "127.0.0.1", port: WH.port, path: "/inference", method: "POST", headers: { "content-type": "multipart/form-data; boundary=" + b, "content-length": body.length }, timeout: 60000 }, rs => {
      let d = ""; rs.setEncoding("utf8"); rs.on("data", c => d += c);
      rs.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} const ok = j && typeof j.text === "string"; const out = ok ? { ok: true, text: j.text.replace(/\[[A-Z _]+\]|\([a-z ]+\)/gi, " ").replace(/\s+/g, " ").trim(), raw: j.text.trim().slice(0, 80), ms: Date.now() - t0 } : { ok: false, error: (j && j.error) || ("bad answer (HTTP " + rs.statusCode + ")") }; whDiag(out, wav.length); resolve(out); });
    });
    q.on("timeout", () => q.destroy(new Error("timeout"))); q.on("error", e => resolve({ ok: false, error: e.message }));
    q.end(body);
  });
}
process.on("exit", () => { try { WH.proc && WH.proc.kill(); } catch {} });
/* ---------------- online speech bridge (desktop app) ---------------- */
const SPEECH = { proc: null, lang: "", clients: new Set(), state: "", idle: null, seq: 0, buf: [], beat: 0, since: 0, ends: 0, errs: {}, restarts: 0 };
/* every word message gets a number and is kept for 15 s, so a listener whose connection blinked gets what it missed (Last-Event-ID or ?last=) */
function speechSend(m) {
  if (m && m.state === "beat") return;
  if (m && m.text != null) { m.id = ++SPEECH.seq; SPEECH.buf.push({ id: m.id, t: Date.now(), m }); while (SPEECH.buf.length && Date.now() - SPEECH.buf[0].t > 15000) SPEECH.buf.shift(); }
  const d = (m && m.id ? "id: " + m.id + "\n" : "") + "data: " + JSON.stringify(m) + "\n\n"; for (const c of SPEECH.clients) { try { c.write(d); } catch {} }
}
function speechReplay(res, last) { for (const e of SPEECH.buf) if (e.id > last && e.m.final) { try { res.write("id: " + e.id + "\ndata: " + JSON.stringify(e.m) + "\n\n"); } catch {} } }
function speechStop(why) { const p = SPEECH.proc; SPEECH.proc = null; SPEECH.state = ""; if (p) { try { p.kill(); } catch {} log("Online speech window closed" + (why ? " (" + why + ")" : "")); } }
function speechStart(lang) {
  if (SPEECH.proc && SPEECH.lang === lang && SPEECH.proc.exitCode == null) return { ok: true, running: true };
  speechStop("restarting it");
  const exe = findBrowser();
  if (!exe) return { ok: false, error: process.platform === "darwin" ? "Google Chrome isn't installed. Install it (google.com/chrome) to use online speech in the desktop app." : "Microsoft Edge or Google Chrome wasn't found on this computer." };
  const profile = path.join(DATA_DIR, "SpeechBrowser");
  try { fs.mkdirSync(profile, { recursive: true }); } catch {}
  grantPermissions(profile);
  const args = [`--app=http://localhost:${PORT}/speech-bridge?lang=${encodeURIComponent(lang)}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--window-size=420,180", "--window-position=-3200,-3200", "--hide-crash-restore-bubble", "--disable-translate",
    "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling",
    "--disable-features=Translate,msEdgeTranslate,CalculateNativeWinOcclusion,IntensiveWakeUpThrottling"];
  if (process.env.TRMWO_BROWSER_ARGS) args.push(...process.env.TRMWO_BROWSER_ARGS.split(" ").filter(Boolean));
  let p; try { p = spawn(exe, args, { stdio: "ignore", ...NOWIN }); } catch (e) { return { ok: false, error: e.message }; }
  SPEECH.proc = p; SPEECH.lang = lang; SPEECH.state = "starting"; SPEECH.beat = SPEECH.since = Date.now();
  p.on("error", e => { log("Online speech window failed: " + e.message); speechSend({ state: "error", error: "browser" }); });
  p.on("exit", code => { if (SPEECH.proc === p) { SPEECH.proc = null; SPEECH.state = ""; log("Online speech window ended by itself (exit code " + code + ")"); speechSend({ state: "closed" }); } });
  log("Online speech window opened with " + path.basename(exe) + " (" + lang + ")");
  return { ok: true, browser: path.basename(exe) };
}
process.on("exit", () => { try { SPEECH.proc && SPEECH.proc.kill(); } catch {} });
/* the listening window sends a sign of life every 4 s. No sign for 20 s = it is stuck: open a new one. Once a minute the log says how
   often the speech service ended its own session and which errors it gave, so a missed verse can be traced. */
setInterval(() => {
  const p = SPEECH.proc;
  if (p && p.exitCode == null && Date.now() - SPEECH.beat > 20000 && Date.now() - SPEECH.since > 25000) {
    log("Online speech window gave no sign of life for 20 s; opening a new one"); SPEECH.restarts++;
    const lang = SPEECH.lang; speechStop("not responding"); speechStart(lang);
  }
}, 5000).unref();
setInterval(() => {
  const e = Object.entries(SPEECH.errs).map(([k, v]) => k + " ×" + v).join(", ");
  if (SPEECH.proc && (SPEECH.ends > 3 || e)) log("Online speech, last minute: the speech service ended its session " + SPEECH.ends + " time(s)" + (e ? "; errors: " + e : ""));
  SPEECH.ends = 0; SPEECH.errs = {};
}, 60000).unref();
const SPEECH_PAGE = `<!doctype html><meta charset="utf-8"><title>TRMWO online speech</title><meta name="viewport" content="width=device-width">
<style>body{margin:0;font:14px system-ui,sans-serif;background:#0b0f14;color:#e7ebf1;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center}b{color:#f2b134}</style>
<div><b>Revival Studio</b><br>Online speech is listening. Keep this window open;<br>it closes by itself when listening stops.<div id="s" style="margin-top:6px;color:#8c96a6"></div></div>
<script>
const lang=new URLSearchParams(location.search).get("lang")||"en-US",SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const post=o=>fetch("/speech/push",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(o)}).catch(()=>{});
const st=t=>{document.getElementById("s").textContent=t;};
let fails=0;
function go(){
  if(!SR){post({state:"error",error:"no-speech"});st("This browser has no online speech.");return;}
  const r=new SR();r.lang=lang;r.continuous=true;r.interimResults=true;r.maxAlternatives=4;
  r.onstart=()=>{post({state:"listening"});st("Listening ("+lang+")");};
  r.onresult=e=>{fails=0;let interim="";
    for(let i=e.resultIndex;i<e.results.length;i++){const x=e.results[i];
      if(x.isFinal){const alts=[];for(let k=0;k<x.length;k++)alts.push(x[k].transcript);post({final:true,text:x[0].transcript,alts});}
      else interim+=" "+x[0].transcript;}
    if(interim.trim())post({final:false,text:interim.trim()});};
  r.onerror=e=>{if(e.error==="no-speech"||e.error==="aborted")return;fails++;post({state:"error",error:e.error});st("Problem: "+e.error);};
  r.onend=()=>{post({state:"ended"});setTimeout(go,fails>3?5000:250);};
  try{r.start();}catch(e){setTimeout(go,1000);}
}
go();
setInterval(()=>post({state:"beat"}),4000);
</script>`;
let browserGone = false, browserStarted = 0;
function openAppWindow(url, opt = {}) {
  if (ELECTRON) { browserGone = false; browserStarted = Date.now(); ELECTRON.openWindow(url); return; }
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
  grantPermissions(profile);
  const args = [`--app=${url}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--start-maximized", "--autoplay-policy=no-user-gesture-required", "--hide-crash-restore-bubble", "--disable-translate", "--overscroll-history-navigation=0",
    // keep the app running at full speed when an output window covers it, it is behind another window or minimised
    "--disable-popup-blocking",   // output windows and "All screens" open without the pop-up prompt
    // draw on the graphics card, and on a laptop with two graphics chips use the stronger one
    "--force_high_performance_gpu", "--enable-gpu-rasterization", "--enable-zero-copy",
    "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-background-media-suspend",
    "--disable-features=msEdgeSidebarV2,msUndersideButton,Translate,msEdgeTranslate,msShoppingExp,msEdgeShoppingUI,HardwareMediaKeyHandling,CalculateNativeWinOcclusion,IntensiveWakeUpThrottling"];
  if (process.env.TRMWO_BROWSER_ARGS) args.push(...process.env.TRMWO_BROWSER_ARGS.split(" ").filter(Boolean));
  // a private line to the browser (no network port): it tells us when the app page crashes or its window really closes
  const watch = opt.watch !== false;
  if (watch) args.push("--remote-debugging-pipe");
  log(`Opening the app window with ${exe}`);
  const b = appBrowser = spawn(exe, args, { stdio: watch ? ["ignore", "ignore", "ignore", "pipe", "pipe"] : "ignore" });
  b.on("error", e => { log("Couldn't open the app window: " + e.message); browserGone = true; });
  b.on("exit", (code, sig) => { browserGone = true; log("App window closed" + (code ? " (browser exit code " + code + ")" : sig ? " (" + sig + ")" : "")); });
  if (watch) { try { cdp = cdpStart(b); } catch (e) { log("Window watch not available: " + e.message); cdp = null; } }
}
/* ---------------- permissions, approved in the app's own browser profile ----------------
   The app window uses a private profile, so the app itself can approve what it needs for its own page (and nothing else):
   camera, microphone, all screens, pop-ups for output windows, saving files, sound playing by itself. */
function grantPermissions(profile) {
  try {
    const dir = path.join(profile, "Default"), file = path.join(dir, "Preferences");
    fs.mkdirSync(dir, { recursive: true });
    let pref = {}; try { pref = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
    const ex = (((pref.profile = pref.profile || {}).content_settings = pref.profile.content_settings || {}).exceptions = pref.profile.content_settings.exceptions || {});
    const origins = [`http://localhost:${PORT},*`, `http://127.0.0.1:${PORT},*`], now = String(Date.now() * 1000 + 11644473600000000);
    const kinds = ["media_stream_camera", "media_stream_mic", "window_placement", "window_management", "popups", "automatic_downloads", "sound", "clipboard", "local_fonts", "file_system_write_guard", "file_system_read_guard", "notifications", "background_sync", "idle_detection"];
    let changed = false;
    for (const k of kinds) { const m = ex[k] = ex[k] || {}; for (const o of origins) if (!m[o] || m[o].setting !== 1) { m[o] = { last_modified: now, setting: 1 }; changed = true; } }
    if (changed) { fs.writeFileSync(file, JSON.stringify(pref)); log("Approved camera, microphone, screens and pop-ups for the app window"); }
  } catch (e) { log("Couldn't pre-approve permissions: " + e.message); }
}
/* ---------------- start with the computer ---------------- */
const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", RUN_NAME = "TRMWO Service App helper";
const LAUNCH_AGENT = () => path.join(os.homedir(), "Library", "LaunchAgents", "org.trmwo.serviceapp.helper.plist");
const LINUX_AUTOSTART = () => path.join(os.homedir(), ".config", "autostart", "trmwo-helper.desktop");
const startCmd = () => [process.execPath, path.join(ROOT, "stream-helper.js"), "--background"];
const autostartSupported = () => ["win32", "darwin", "linux"].includes(process.platform);
let autoCache = null;
function startWithComputer() {
  if (ELECTRON) return ELECTRON.getLogin();
  if (autoCache !== null) return autoCache;
  try {
    if (process.platform === "win32") { const r = require("child_process").spawnSync("reg", ["query", RUN_KEY, "/v", RUN_NAME], { ...NOWIN, encoding: "utf8" }); autoCache = r.status === 0; }
    else if (process.platform === "darwin") autoCache = fs.existsSync(LAUNCH_AGENT());
    else autoCache = fs.existsSync(LINUX_AUTOSTART());
  } catch { autoCache = false; }
  return autoCache;
}
function setStartWithComputer(on) {
  if (ELECTRON) { ELECTRON.setLogin(on); log("Start with the computer: " + (on ? "on" : "off")); return Promise.resolve(true); }
  return new Promise(resolve => {
    autoCache = null;
    const [exe, script, flag] = startCmd(), fin = ok => { autoCache = null; log((on ? "Start with the computer: on" : "Start with the computer: off") + (ok ? "" : " (failed)")); resolve(ok); };
    try {
      if (process.platform === "win32") {
        const args = on ? ["add", RUN_KEY, "/v", RUN_NAME, "/t", "REG_SZ", "/d", `"${exe}" "${script}" ${flag}`, "/f"] : ["delete", RUN_KEY, "/v", RUN_NAME, "/f"];
        execFile("reg", args, { ...NOWIN }, e => fin(!e || !on));
      } else if (process.platform === "darwin") {
        if (on) { fs.mkdirSync(path.dirname(LAUNCH_AGENT()), { recursive: true });
          const x = v => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;");
          fs.writeFileSync(LAUNCH_AGENT(), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>Label</key><string>org.trmwo.serviceapp.helper</string><key>ProgramArguments</key><array><string>${x(exe)}</string><string>${x(script)}</string><string>${flag}</string></array><key>RunAtLoad</key><true/><key>WorkingDirectory</key><string>${x(ROOT)}</string></dict></plist>\n`); }
        else { try { fs.unlinkSync(LAUNCH_AGENT()); } catch {} }
        fin(true);
      } else {
        if (on) { fs.mkdirSync(path.dirname(LINUX_AUTOSTART()), { recursive: true }); fs.writeFileSync(LINUX_AUTOSTART(), `[Desktop Entry]\nType=Application\nName=TRMWO Service App helper\nExec="${exe}" "${script}" ${flag}\nX-GNOME-Autostart-enabled=true\n`); }
        else { try { fs.unlinkSync(LINUX_AUTOSTART()); } catch {} }
        fin(true);
      }
    } catch (e) { fin(false); }
  });
}
/* ---------------- watching the app window (Chrome DevTools protocol over the pipe) ---------------- */
let cdp = null, lastRecover = 0;
const oursUrl = u => !!u && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(u) && !/\/remote/.test(u);
function cdpStart(proc) {
  const out = proc.stdio[3], inp = proc.stdio[4]; if (!out || !inp) return null;
  const c = { id: 0, wait: new Map(), pages: new Map(), ok: false, seen: false, closed: false };
  let buf = "";
  inp.on("data", d => { buf += d.toString("utf8"); let i; while ((i = buf.indexOf("\0")) >= 0) { const m = buf.slice(0, i); buf = buf.slice(i + 1); let j; try { j = JSON.parse(m); } catch { continue; } cdpMsg(c, j); } });
  const gone = () => { c.ok = false; c.closed = true; };
  inp.on("error", gone); inp.on("close", gone); out.on("error", gone);
  c.send = (method, params = {}, sessionId) => new Promise(res => {
    if (c.closed) return res(null);
    const id = ++c.id; c.wait.set(id, res);
    try { out.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0"); } catch { c.wait.delete(id); return res(null); }
    setTimeout(() => { if (c.wait.has(id)) { c.wait.delete(id); res(null); } }, 5000);
  });
  c.send("Target.setDiscoverTargets", { discover: true }).then(r => { c.ok = !!r && !r.error; log(c.ok ? "Watching the app window for crashes" : "Window watch not available (the window is checked by its heartbeat only)"); });
  return c;
}
function cdpMsg(c, j) {
  if (j.id) { const w = c.wait.get(j.id); if (w) { c.wait.delete(j.id); w(j.error ? { error: j.error } : (j.result || {})); } return; }
  const p = j.params || {};
  if (j.method === "Target.targetCreated" || j.method === "Target.targetInfoChanged") {
    const t = p.targetInfo; if (t && t.type === "page") { if (oursUrl(t.url)) { c.pages.set(t.targetId, t); c.seen = true; } else c.pages.delete(t.targetId); }
  } else if (j.method === "Target.targetDestroyed") c.pages.delete(p.targetId);
  else if (j.method === "Target.targetCrashed" && c.pages.has(p.targetId)) {
    const why = crashWhy(p.status, p.errorCode);
    log("The app page crashed: " + why + ". Reloading it (streams and recordings keep running).");
    noteIssue("crash", why); cdpReload(c, p.targetId);
  }
}
function crashWhy(status, code) {
  const s = String(status || "");
  if (/oom/i.test(s) || code === -536870904 || code === -1073741801) return "the computer ran out of memory";
  if (/kill/i.test(s)) return "the page was stopped by the computer";
  return "the page crashed" + (s ? " (" + s + (code != null ? ", code " + code : "") + ")" : "");
}
async function cdpReload(c, targetId) {
  lastAlive = Date.now(); lastRecover = Date.now();
  const a = await c.send("Target.attachToTarget", { targetId, flatten: true });
  if (a && a.sessionId) { await c.send("Page.reload", { ignoreCache: false }, a.sessionId); c.send("Target.detachFromTarget", { sessionId: a.sessionId }); }
}
/* what went wrong, kept so the app can say so when it opens again */
const ISSUE_FILE = () => path.join(DATA_DIR, "last-run.json");
let thisRun = { started: new Date().toISOString(), state: "running", issues: [] }, prevRun = null;
function saveRun() { if (!DESKTOP) return; try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(ISSUE_FILE(), JSON.stringify(thisRun)); } catch {} }
function noteIssue(kind, why) { thisRun.issues.push({ at: new Date().toISOString(), kind, why }); thisRun.issues = thisRun.issues.slice(-20); saveRun(); }
function endRun(why) { thisRun.state = "closed"; thisRun.ended = new Date().toISOString(); thisRun.why = why; saveRun(); }
if (DESKTOP) {
  try { prevRun = JSON.parse(fs.readFileSync(ISSUE_FILE(), "utf8")); } catch {}
  if (prevRun && prevRun.state === "running") log("The last run did not close normally (started " + prevRun.started + ")");
  saveRun();
}
function issueReport() {
  const out = [];
  if (prevRun && prevRun.state === "running") out.push({ at: prevRun.started, kind: "unexpected", why: "Last time the app stopped without being closed (the computer may have shut down, slept for a long time, or the program was stopped)." });
  if (prevRun && prevRun.issues) for (const i of prevRun.issues.slice(-3)) out.push({ ...i, prev: true });
  for (const i of thisRun.issues) out.push(i);
  return out;
}
// Quit when the app page has stopped checking in (its window was closed) and nothing is streaming.
// The page checks in every 5 s from a background worker, so a minimised window still counts as open.
// On a Mac the browser keeps running after its last window closes, so our private browser is closed too.
let appBrowser = null, goneSince = 0;
function watchForExit() {
  if (ELECTRON) return;
  setInterval(() => {
    const t = Date.now(), busy = onAirNow(), silent = lastAlive ? t - lastAlive : 0;
    const quit = why => { if (BACKGROUND || startWithComputer()) { if (!quit.said) { log("The app window is closed (" + why + "); the helper keeps running in the background"); quit.said = true; } return; }
      log("Closing: " + why); endRun(why); if (appBrowser && !browserGone) { try { appBrowser.kill(); } catch {} } setTimeout(() => process.exit(0), 300); };
    if (cdp && cdp.ok && cdp.pages.size) quit.said = false;
    if (cdp && cdp.ok) {
      // the browser tells us exactly whether the app window is open
      if (cdp.seen && cdp.pages.size === 0) { if (!busy) { goneSince = goneSince || t; if (t - goneSince > 30000) quit("the app window was closed"); } return; }
      goneSince = 0;
      if (cdp.pages.size && silent > 90000 && t - lastRecover > 120000) {
        log(`The app page has not answered for ${Math.round(silent / 1000)} s; reloading it`); noteIssue("frozen", "the page stopped responding for " + Math.round(silent / 1000) + " seconds");
        for (const id of cdp.pages.keys()) cdpReload(cdp, id);
      }
      return;
    }
    if (busy) return;
    if (!lastAlive && browserGone && t - browserStarted > 60000) return quit("the app window never opened");
    if (lastAlive && silent > 120000) return quit("the app window stopped answering for 2 minutes (closed)");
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
        if (BACKGROUND) { process.exit(0); return; }      // started with the computer or by a link while it already runs: nothing to do
        if (h.aliveAgo != null && h.aliveAgo < 12000 && !h.background) alertBox("Revival Studio is already open. Look for its window on the taskbar.");
        else {
          const asked = await new Promise(r => { const q = http.request({ host: "127.0.0.1", port: PORT, path: "/open-window", method: "POST", headers: { "x-trmwo": "open" }, timeout: 3000 }, rs => { rs.resume(); r(rs.statusCode === 200); }); q.on("error", () => r(false)); q.on("timeout", () => { q.destroy(); r(false); }); q.end(); });
          if (!asked) openAppWindow(`http://localhost:${PORT}/`, { watch: false });
        }
        setTimeout(() => process.exit(0), 1500); return;
      }
      alertBox(`Another program is using port ${PORT}, which Revival Studio needs. Close that program, or restart the computer, then try again.`);
      setTimeout(() => process.exit(1), 1500); return;
    }
    console.error(`Port ${PORT} is busy. The helper may already be running, or set another port: PORT=8091 node stream-helper.js`);
  }
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  if (DESKTOP) {
    log(`Revival Studio started (${process.platform}${BACKGROUND ? ", in the background" : ""}), serving ${ROOT} on http://localhost:${PORT}, ffmpeg: ${FFMPEG}`);
    if (!BACKGROUND || /trmwo:\/\/(open|app)/i.test(URL_ARG)) openAppWindow(`http://localhost:${PORT}/`);
    watchForExit();
    detectHw().then(n => log(n ? `Video encoding: ${HW_NAMES[n]}` : "Video encoding: browser pass-through or processor (no graphics-card encoder found)"));
    return;
  }
  console.log("");
  console.log("  Revival Studio – stream helper is running");
  console.log(`  Open the app here:  http://localhost:${PORT}`);
  console.log("  Keep this window open while you stream. Press Ctrl+C to stop.");
  console.log("");
  const chk = spawn(FFMPEG, ["-hide_banner", "-version"], { stdio: "ignore", ...NOWIN });
  chk.on("error", () => console.log("  WARNING: ffmpeg was not found. Streaming will not work until ffmpeg is installed.\n"));
  chk.on("close", c => { if (c === 0) detectHw().then(n => console.log(n ? `  Video encoding: ${HW_NAMES[n]} (light on the processor)\n` : "  Video encoding: processor (no graphics-card encoder found)\n")); });
});
module.exports = { buildArgs, senderArgs, streamPlan, teeEscape, feed, keyAt, soundOf };
