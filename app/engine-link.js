/* Revival Studio: the link from the helper to the native engine (rs-engine).
 * The engine is a separate program that does the heavy work (cameras, sound, mixing the program, encoding, sending). The helper starts it
 * when the app asks for it, talks to it over one local connection (127.0.0.1, a fresh secret each start) and passes messages between
 * the app and the engine. If the engine stops unexpectedly it is started again and the app is told, so it can send its setup again.
 * Messages on the line: 4 bytes length, 1 byte kind (0 JSON, 1 overlay picture, 2 preview JPEG, 3 picture for a page input), then the body. */
"use strict";
const { spawn } = require("child_process");
const net = require("net");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

function findEngine(root) {
  if (process.env.RS_ENGINE) return process.env.RS_ENGINE;
  const exe = process.platform === "win32" ? "rs-engine.exe" : "rs-engine";
  for (const p of [path.join(root, "engine", exe), path.join(root, exe)]) if (fs.existsSync(p)) return p;
  return null;
}

function createEngineLink({ root, log, stateFile }) {
  const L = { proc: null, sock: null, ready: null, rid: 0, wait: new Map(), subs: new Set(), restarts: 0, stopping: false, bin: findEngine(root), version: "" };
  const say = m => { try { log && log(m); } catch {} };

  function frame(kind, body) { const h = Buffer.alloc(5); h.writeUInt32LE(body.length + 1, 0); h[4] = kind; return Buffer.concat([h, body]); }
  function withHeader(header, data) { const hj = Buffer.from(JSON.stringify(header)); const l = Buffer.alloc(4); l.writeUInt32LE(hj.length, 0); return Buffer.concat([l, hj, data || Buffer.alloc(0)]); }

  function onEvent(ev) { for (const fn of L.subs) { try { fn(ev); } catch {} } }

  // the line to an engine: reads its messages; resolves with its hello
  function attach(s, token) {
    return new Promise((resolve, reject) => {
      let buf = Buffer.alloc(0);
      s.on("data", d2 => {
        buf = buf.length ? Buffer.concat([buf, d2]) : d2;
        while (buf.length >= 5) {
          const len = buf.readUInt32LE(0); if (buf.length < 4 + len) break;
          const kind = buf[4], body = buf.subarray(5, 4 + len); buf = buf.subarray(4 + len);
          if (kind === 0) { let j; try { j = JSON.parse(body.toString("utf8")); } catch { continue; }
            if (j.type === "reply" && j.rid != null && L.wait.has(j.rid)) { const w = L.wait.get(j.rid); L.wait.delete(j.rid); w(j); }
            else onEvent(j); }
          else if (kind === 2) { const hl = body.readUInt32LE(0); let h; try { h = JSON.parse(body.subarray(4, 4 + hl).toString("utf8")); } catch { continue; }
            onEvent({ type: "preview", header: h, jpeg: Buffer.from(body.subarray(4 + hl)) }); }
        }
      });
      s.on("error", () => {});
      s.on("close", () => { const was = L.sock === s; if (was) L.sock = null; for (const w of L.wait.values()) w({ ok: false, error: "the engine connection closed" }); L.wait.clear();
        if (was && L.adopted && !L.stopping) { L.adopted = false; L.ready = null; onEvent({ type: "engine-stopped", code: -1 }); setTimeout(() => start().then(() => onEvent({ type: "engine-restarted" }), e => onEvent({ type: "engine-failed", message: e.message })), 500); } });
      s.setNoDelay(true); L.sock = s;
      request({ cmd: "hello", token }).then(r => r.ok ? resolve(r) : reject(new Error(r.error || "engine refused")), reject);
    });
  }
  // an engine still running from before (the app closed or stopped while live): take it over
  function adopt() {
    return new Promise(res => {
      let st; try { st = JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch { return res(null); }
      if (!st || !st.port) return res(null);
      const s = net.connect({ host: "127.0.0.1", port: st.port });
      const t = setTimeout(() => { try { s.destroy(); } catch {} res(null); }, 3000);
      s.on("error", () => { clearTimeout(t); res(null); });
      s.on("connect", () => { clearTimeout(t); attach(s, st.token || "").then(r => { L.adopted = true; L.version = r.version; say(`Took over the native engine that was still running (${r.version})`); res(r); }, () => { try { s.destroy(); } catch {} res(null); }); });
    });
  }

  function start() {
    if (L.ready) return L.ready;
    if (!L.bin) return Promise.reject(new Error("The native engine is not installed with this copy of the app."));
    L.stopping = false;
    const token = crypto.randomBytes(16).toString("hex");
    L.ready = (stateFile ? adopt() : Promise.resolve(null)).then(r => r || spawnNew(token));
    return L.ready;
  }
  function spawnNew(token) {
    return new Promise((resolve, reject) => {
      let p;
      if (stateFile) try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); } catch {}
      try { p = spawn(L.bin, ["--port", "0", ...(stateFile ? ["--state", stateFile] : [])], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, RS_ENGINE_TOKEN: token }, windowsHide: true }); }
      catch (e) { L.ready = null; return reject(e); }
      L.proc = p;
      try { require("os").setPriority(p.pid, require("os").constants.priority.PRIORITY_HIGH); } catch {}
      let out = "", done = false;
      const fail = e => { if (done) return; done = true; L.ready = null; reject(e); };
      const t = setTimeout(() => fail(new Error("The native engine didn't start in time.")), 15000);
      p.stdout.on("data", d => {
        out += d; const m = out.match(/RS-ENGINE READY (\d+)/); if (!m || done) return;
        const port = +m[1];
        const s = net.connect({ host: "127.0.0.1", port }, () => {
          attach(s, token).then(r => { clearTimeout(t); done = true; L.version = r.version; say(`Native engine ${r.version} started (${r.encoders && r.encoders.hw ? r.encoders.hw : r.encoders && r.encoders.h264 || "no H.264 encoder"})`); resolve(r); }, fail);
        });
        s.on("error", e => fail(e));
      });
      let errTail = "";
      p.stderr.on("data", d => { errTail = (errTail + d).slice(-2000); for (const l of String(d).split(/\r?\n/)) if (/\[(warn|error)\]|\[info\] (Recording|Destination|Mark:|Sound encoder)/.test(l)) say("Engine: " + l.replace(/^\[\w+\]\s*/, "")); });
      p.on("error", e => fail(e));
      p.on("exit", code => {
        clearTimeout(t); L.proc = null; L.sock = null; const was = L.ready; L.ready = null;
        if (!done) fail(new Error("The native engine stopped at start (" + (errTail.trim().split(/\n/).pop() || code) + ")"));
        if (L.stopping || !was) return;
        // it stopped by itself: start it again and let the app set it up again
        L.restarts++; say(`The native engine stopped (code ${code}); starting it again`);
        onEvent({ type: "engine-stopped", code });
        if (L.restarts <= 20) setTimeout(() => start().then(() => onEvent({ type: "engine-restarted" }), e => onEvent({ type: "engine-failed", message: e.message })), 500);
      });
    });
  }

  function request(cmd) {
    return new Promise(res => {
      if (!L.sock) return res({ ok: false, error: "the engine is not running" });
      const rid = ++L.rid; L.wait.set(rid, res);
      try { L.sock.write(frame(0, Buffer.from(JSON.stringify({ ...cmd, rid })))); } catch (e) { L.wait.delete(rid); res({ ok: false, error: e.message }); }
      setTimeout(() => { if (L.wait.has(rid)) { L.wait.delete(rid); res({ ok: false, error: "the engine didn't answer" }); } }, 20000);
    });
  }
  async function cmd(c) { try { await start(); } catch (e) { return { ok: false, error: e.message }; } return request(c); }
  // overlays are picture patches: one that cannot be sent because the engine is not keeping up is dropped (never queued without limit,
  // which grew the helper's memory until it stopped answering) and the app is told to send its whole overlay again
  function ovBusy() { if (L.sock.writableLength > 24e6) { if (!L.ovLost) { L.ovLost = true; say("The engine is not keeping up: overlay pictures are skipped until it does"); } onEvent({ type: "overlay-resync" }); return true; } L.ovLost = false; return false; }
  function overlay(header, rgba) { if (L.sock && !ovBusy()) L.sock.write(frame(1, withHeader(header, rgba))); }
  function pageFrame(header, jpeg) { if (L.sock && L.sock.writableLength < 8e6) L.sock.write(frame(3, withHeader(header, jpeg))); }   // a slow engine: pictures are skipped, never queued up
  // a raw message from the app (first byte: 1 overlay, 3 page picture; then the same body the engine takes)
  function rawFromApp(buf) { if (!L.sock || buf.length < 5) return; const k = buf[0]; if (k !== 1 && k !== 3 && k !== 4) return; if (k === 3 && L.sock.writableLength > 8e6) return; if (k === 1 && ovBusy()) return; if (k === 4 && L.sock.writableLength > 4e6) return; L.sock.write(frame(k, buf.subarray(1))); }
  function subscribe(fn) { L.subs.add(fn); return () => L.subs.delete(fn); }
  function stop() { L.stopping = true; if (L.sock) { try { L.sock.write(frame(0, Buffer.from(JSON.stringify({ cmd: "quit", rid: 0 })))); } catch {} } const p = L.proc; setTimeout(() => { try { p && p.kill(); } catch {} }, 3000); L.ready = null; }
  function kill() {   // the app is closing: the engine goes too (also one taken over from before)
    L.stopping = true;
    try { if (L.proc) L.proc.kill(); else if (L.adopted && stateFile) { const st = JSON.parse(fs.readFileSync(stateFile, "utf8")); if (st.pid) process.kill(st.pid); } } catch {}
    if (stateFile) { try { fs.unlinkSync(stateFile); } catch {} }
  }
  return { start, cmd, kill, overlay, pageFrame, rawFromApp, subscribe, stop, available: () => !!L.bin, running: () => !!L.sock, info: () => ({ bin: L.bin, version: L.version, restarts: L.restarts, running: !!L.sock, adopted: !!L.adopted }) };
}

module.exports = { createEngineLink, findEngine };
