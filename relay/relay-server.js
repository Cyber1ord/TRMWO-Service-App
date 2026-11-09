#!/usr/bin/env node
/* TRMWO remote relay: lets the phone remote reach the app from ANOTHER network (for example from home or a different building).
 *
 * How to use (optional, off by default in the app):
 *   1. Put this file and remote.html (and the icon files next to it, if you like) on any small Node host with https (Render, Railway, Fly.io, a VPS behind Caddy/Nginx...).
 *   2. Start it:  node relay-server.js        (PORT is read from the environment, default 8080)
 *      Optional: set TRMWO_RELAY_TOKEN to a secret word; then only your app (which sends the same word) can host a room.
 *   3. In TRMWO: Remote panel → "Remote relay": type the relay address (wss://your-host) and the token, switch it on.
 *   4. On the phone open  https://your-host/#<pairing code>  (the app shows this link and a QR code).
 *
 * The relay only passes small control messages and the phone's preview pictures between the app and the phone.
 * It never touches the video or sound. Wrong codes are rate-limited per address.
 * No packages are needed: this file uses only what Node.js already includes.
 */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = +process.env.PORT || 8080, TOKEN = process.env.TRMWO_RELAY_TOKEN || "";
const FILES = { "/": "remote.html", "/remote.html": "remote.html", "/remote.webmanifest": "remote.webmanifest", "/icon-192.png": "icon-192.png", "/icon-512.png": "icon-512.png", "/apple-touch-icon.png": "apple-touch-icon.png" };
const TYPES = { ".html": "text/html; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json" };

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
function acceptWs(req, socket, ready) {
  const key = req.headers["sec-websocket-key"];
  if (!key || (req.headers.upgrade || "").toLowerCase() !== "websocket") { socket.destroy(); return; }
  socket.setNoDelay(true);
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + wsAccept(key) + "\r\n\r\n");
  const ws = new WsConn(socket, () => {}, () => {});   // the caller replaces these with its own handlers
  ready(ws);
}

const rooms = new Map();      // pairing code -> { host, remotes:Set }
const fails = new Map();      // ip -> { n, until, t }
const norm = s => String(s || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 9);
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const ipOf = (req, socket) => String(req.headers["x-forwarded-for"] || socket.remoteAddress || "").split(",")[0].trim().replace(/^::ffff:/, "");
const server = http.createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname, f = FILES[p];
  if (p === "/health") { res.writeHead(200, { "content-type": "text/plain" }); return res.end("ok"); }
  if (!f) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found"); }
  fs.readFile(path.join(__dirname, f), (e, d) => { if (e) { res.writeHead(404); return res.end("Not found"); } res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" }); res.end(d); });
});
server.on("upgrade", (req, socket) => {
  const u = new URL(req.url, "http://x"), ip = ipOf(req, socket), key = norm(u.searchParams.get("key"));
  const deny = (reason, wait) => acceptWs(req, socket, ws => { ws.json({ type: "denied", reason, wait: wait || 0 }); setTimeout(() => socket.end(), 300); });
  if (u.pathname === "/host") {
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)) return socket.destroy();
    if (TOKEN && !same(String(u.searchParams.get("token") || ""), TOKEN)) return deny("token");
    acceptWs(req, socket, ws => {
      let room = rooms.get(key); if (room && room.host) { try { room.host.json({ type: "replaced" }); room.host.s.end(); } catch {} }
      if (!room) rooms.set(key, room = { host: null, remotes: new Set() });
      room.host = ws; ws.json({ type: "ready", remotes: room.remotes.size });
      for (const r of room.remotes) r.ws.json({ type: "hello", app: "TRMWO Service App", hostOnline: true });
      ws.onMessage = (data, isText) => { if (!isText || data.length > 2e6) return; for (const r of room.remotes) if (!r.ws.closed && r.ws.s.writableLength < 2e6) r.ws.send(data, 0x1); };
      ws.onClose = () => { if (room.host === ws) { room.host = null; for (const r of room.remotes) r.ws.json({ type: "hello", app: "TRMWO Service App", hostOnline: false }); if (!room.remotes.size) rooms.delete(key); } };
    });
    return;
  }
  if (u.pathname === "/ctl") {
    let f = fails.get(ip); if (f && f.until && f.until <= Date.now()) { fails.delete(ip); f = null; }
    if (f && f.until > Date.now()) return deny("locked", Math.ceil((f.until - Date.now()) / 1000));
    const room = rooms.get(key);
    if (!room || !room.host) { const now = Date.now(), rec = f && now - f.t < 600000 ? f : { n: 0, t: now, until: 0 }; const n = ++rec.n; rec.t = now; if (n >= 8) rec.until = now + 300000; fails.set(ip, rec); return deny(n >= 8 ? "locked" : room ? "nohost" : "code", n >= 8 ? 300 : 0); }
    fails.delete(ip);
    acceptWs(req, socket, ws => {
      const r = { ws, id: crypto.randomBytes(4).toString("hex"), name: String(u.searchParams.get("name") || "").slice(0, 40) };
      room.remotes.add(r); ws.json({ type: "hello", app: "TRMWO Service App", hostOnline: !!(room.host && !room.host.closed) });
      room.host && room.host.json({ type: "relay-remote", count: room.remotes.size, joined: r.name || "phone" });
      ws.onMessage = (data, isText) => { if (!isText || data.length > 4000) return; let m; try { m = JSON.parse(data.toString("utf8")); } catch { return; }
        if (m.type === "cmd" && typeof m.action === "string") { if (room.host && !room.host.closed) room.host.json({ type: "cmd", action: m.action.slice(0, 40), arg: m.arg, from: r.id }); else ws.json({ type: "nohost" }); } else if (m.type === "ping") ws.json({ type: "pong" }); };
      ws.onClose = () => { room.remotes.delete(r); room.host && room.host.json({ type: "relay-remote", count: room.remotes.size }); if (!room.host && !room.remotes.size) rooms.delete(key); };
    });
    return;
  }
  socket.destroy();
});
setInterval(() => { const n = Date.now(); for (const [ip, f] of fails) if (n - f.t > 900000 && (!f.until || f.until < n)) fails.delete(ip); }, 60000).unref();
server.listen(PORT, () => console.log("TRMWO relay listening on port " + PORT + (TOKEN ? " (token required to host)" : " (no token set)")));
