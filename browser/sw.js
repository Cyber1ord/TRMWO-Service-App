/* Revival Studio – offline support.
 * The app always loads the newest version when online, and the saved copy when offline.
 * Fonts are kept after first use. The Bible, songs and settings are stored by the app itself. */
const CACHE = "trmwo-v2";
// what counts as one of the app's own files
const STATIC = /^\/$|\.(?:html|js|mjs|css|json|webmanifest|png|jpg|jpeg|svg|ico|woff2|wasm|i8|txt|gz)$/i;
const CORE = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "logo.png", "logo-signal.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // the built-in server's status checks must always go to the network
  if (url.origin === location.origin && /^\/(alive|health)$/.test(url.pathname)) return;
  if (url.origin === location.origin) {
    // Only the app's own files are kept for offline use. The helper's live answers (status every two seconds, the speech and
    // ingest streams that never end, clips, frames) must never be saved: saving an endless stream would grow without limit.
    if (!STATIC.test(url.pathname)) return;
    // newest version first, saved copy when offline
    e.respondWith(fetch(req).then(async res => {
      const cc = res.headers.get("cache-control") || "";
      if (res.ok && res.status === 200 && !/no-store/.test(cc)) {
        const len = +res.headers.get("content-length") || 0;
        let same = false;   // a big file that has not changed is not written to disk again on every start
        if (len > 1e6) { try { const old = await caches.match(req); same = !!old && +old.headers.get("content-length") === len; } catch {} }
        if (!same) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
      }
      return res;
    }).catch(() => caches.match(req).then(r => r || (req.mode === "navigate" ? caches.match("index.html") : Response.error()))));
    return;
  }
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    // fonts: saved copy first, refreshed in the background
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(res => { if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
