/* The Receiver's saved settings: what to look for (typed-in IP addresses) and which windows to open (each shows one NDI source, or a grid of up to 4). */
const { cleanIps } = require("./ndi.js");
const clip = (s, n) => String(s == null ? "" : s).slice(0, n);
function source(x) { if (!x || typeof x !== "object" || !x.name) return null; return { name: clip(x.name, 200), url: clip(x.url, 100) }; }
function windowCfg(w, i) {
  w = w && typeof w === "object" ? w : {};
  const tiles = (Array.isArray(w.tiles) ? w.tiles : []).slice(0, 4).map(t => ({ source: source(t && t.source) }));
  if (!tiles.length) tiles.push({ source: null });
  return { id: clip(w.id || "w" + (i + 1), 20).replace(/[^\w\-]/g, ""), name: clip(w.name || "Screen " + (i + 1), 40) || "Screen " + (i + 1), tiles,
    display: clip(w.display || "auto", 20), mode: w.mode === "window" ? "window" : "fullscreen", audio: w.audio !== false, audioDevice: clip(w.audioDevice, 200), open: w.open !== false };
}
function normalize(c) {
  c = c && typeof c === "object" ? c : {};
  const wins = (Array.isArray(c.windows) ? c.windows : []).slice(0, 8).map(windowCfg);
  const seen = new Set(); for (const w of wins) { let id = w.id || "w", n = 1; while (seen.has(id)) id = w.id + "-" + (++n); w.id = id; seen.add(id); }
  return { extraIps: cleanIps(c.extraIps), windows: wins, autoStart: c.autoStart !== false, openAtLogin: !!c.openAtLogin };
}
const grid = n => n <= 1 ? [1, 1] : n === 2 ? [2, 1] : [2, 2];   // columns, rows
module.exports = { normalize, grid, windowCfg };
