/* NDI for the Receiver: find sources (also on computers typed in by IP address) and receive picture + sound.
   TRMWO_NDI_FAKE=1 swaps in a pretend network (three sources, a moving picture and a tone) so everything can be tried without NDI. */
const fs = require("fs"), path = require("path");

// "192.168.1.20", "192.168.1.20:5961", "studio-pc.local": the places NDI is asked to look for sources, besides automatic discovery
function cleanIps(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : String(list || "").split(/[\s,;]+/)) {
    const s = String(raw || "").trim().toLowerCase();
    if (!s || s.length > 100 || !/^[a-z0-9]([a-z0-9.\-]*[a-z0-9])?(:\d{1,5})?$/.test(s)) continue;
    const p = s.split(":")[1]; if (p && (+p < 1 || +p > 65535)) continue;
    if (!out.includes(s)) out.push(s);
  }
  return out.slice(0, 20);
}

function libPath(root) {
  const env = process.env;
  if (process.platform === "win32") {
    for (const f of [path.join(root || "", "Processing.NDI.Lib.x64.dll"), path.join(root || "", "ndi", "Processing.NDI.Lib.x64.dll")]) if (fs.existsSync(f)) return f;
    for (const k of ["NDI_RUNTIME_DIR_V6", "NDI_RUNTIME_DIR_V5", "NDI_RUNTIME_DIR_V4"]) if (env[k]) { const f = path.join(env[k], "Processing.NDI.Lib.x64.dll"); if (fs.existsSync(f)) return f; }
    return "Processing.NDI.Lib.x64.dll";
  }
  const c = [path.join(root || "", "libndi.dylib"), "/usr/local/lib/libndi.dylib", "/Library/NDI SDK for Apple/lib/macOS/libndi.dylib", "/usr/lib/libndi.so.6", "libndi.dylib"];
  return c.find(f => !f.includes("/") || fs.existsSync(f));
}

const FAKE_SOURCES = ["STUDIO-PC (TRMWO Program)", "STUDIO-PC (TRMWO Preview)", "STUDIO-PC (TRMWO Camera 1)"];

function createNdi({ root, fake = !!process.env.TRMWO_NDI_FAKE, log = () => {} } = {}) {
  const N = { ok: false, why: "", fake, tried: false, lib: null, koffi: null, fn: {}, T: {}, finder: null, finderIps: "" };
  function load() {
    if (N.tried) return N.ok; N.tried = true;
    if (fake) { N.ok = true; return true; }
    try {
      const koffi = require("koffi"); N.koffi = koffi;
      const lib = koffi.load(libPath(root)); N.lib = lib; const T = N.T;
      T.Source = koffi.struct("NDIlib_source_t", { p_ndi_name: "const char *", p_url_address: "const char *" });
      T.FindCreate = koffi.struct("NDIlib_find_create_t", { show_local_sources: "bool", p_groups: "const char *", p_extra_ips: "const char *" });
      T.RecvCreate = koffi.struct("NDIlib_recv_create_v3_t", { source_to_connect_to: T.Source, color_format: "int", bandwidth: "int", allow_video_fields: "bool", p_ndi_recv_name: "const char *" });
      T.Video = koffi.struct("NDIlib_video_frame_v2_t", { xres: "int", yres: "int", FourCC: "uint32", frame_rate_N: "int", frame_rate_D: "int", picture_aspect_ratio: "float", frame_format_type: "int", timecode: "int64", p_data: "void *", line_stride_in_bytes: "int", p_metadata: "const char *", timestamp: "int64" });
      T.Audio = koffi.struct("NDIlib_audio_frame_v3_t", { sample_rate: "int", no_channels: "int", no_samples: "int", timecode: "int64", FourCC: "uint32", p_data: "void *", channel_stride_in_bytes: "int", p_metadata: "const char *", timestamp: "int64" });
      const f = N.fn;
      f.init = lib.func("bool NDIlib_initialize()");
      f.findCreate = lib.func("void *NDIlib_find_create_v2(const NDIlib_find_create_t *s)");
      f.findDestroy = lib.func("void NDIlib_find_destroy(void *i)");
      f.findWait = lib.func("bool NDIlib_find_wait_for_sources(void *i, uint32_t ms)");
      f.findGet = lib.func("void *NDIlib_find_get_current_sources(void *i, _Out_ uint32_t *n)");
      f.recvCreate = lib.func("void *NDIlib_recv_create_v3(const NDIlib_recv_create_v3_t *s)");
      f.recvDestroy = lib.func("void NDIlib_recv_destroy(void *i)");
      f.recvCapture = lib.func("int NDIlib_recv_capture_v3(void *i, _Inout_ NDIlib_video_frame_v2_t *v, _Inout_ NDIlib_audio_frame_v3_t *a, void *m, uint32_t ms)");
      f.freeVideo = lib.func("void NDIlib_recv_free_video_v2(void *i, const NDIlib_video_frame_v2_t *v)");
      f.freeAudio = lib.func("void NDIlib_recv_free_audio_v3(void *i, const NDIlib_audio_frame_v3_t *a)");
      if (!f.init()) throw new Error("This computer's processor is not supported by NDI");
      N.ok = true;
    } catch (e) {
      N.ok = false;
      N.why = /Cannot find module/.test(e.message) ? "The NDI add-on is not part of this copy of the app." : /Processing\.NDI|libndi|dlopen|load/i.test(e.message) ? "The NDI runtime was not found. Install NDI Tools (ndi.video/tools) on this computer." : e.message;
      log("NDI not available: " + e.message);
    }
    return N.ok;
  }

  // sources on the network and on the typed-in computers. A new finder is made when the list of IP addresses changes.
  async function find(extraIps) {
    if (!load()) return { ok: false, why: N.why, sources: [] };
    const ips = cleanIps(extraIps);
    if (fake) {
      const list = FAKE_SOURCES.map(n => ({ name: n, url: "" }));
      for (const ip of ips) list.push({ name: ip.split(":")[0].toUpperCase() + " (TRMWO Program)", url: ip.includes(":") ? ip : ip + ":5961" });
      return { ok: true, sources: list };
    }
    try {
      const key = ips.join(",");
      if (N.finder && N.finderIps !== key) { try { N.fn.findDestroy(N.finder); } catch {} N.finder = null; }
      if (!N.finder) { N.finder = N.fn.findCreate({ show_local_sources: true, p_groups: null, p_extra_ips: ips.length ? key : null }); N.finderIps = key; }
      await new Promise(r => N.fn.findWait.async(N.finder, 1500, () => r()));
      const n = [0], p = N.fn.findGet(N.finder, n);
      const list = n[0] ? N.koffi.decode(p, N.koffi.array(N.T.Source, n[0])) : [];
      return { ok: true, sources: list.map(s => ({ name: s.p_ndi_name, url: s.p_url_address || "" })) };
    } catch (e) { return { ok: false, why: e.message, sources: [] }; }
  }

  /* receive one source. onVideo({w,h,rgba:Buffer}) and onAudio({rate,ch,ns,data:Buffer planar float}) are called for each frame.
     lowBandwidth asks the sender for the small preview stream (used by the multiview tiles). Returns {stop()}. */
  function receive(src, { onVideo, onAudio, onState, lowBandwidth = false, name = "Revival Studio Receiver" } = {}) {
    if (!load()) { onState && onState({ state: "error", why: N.why }); return { stop() {} }; }
    let stop = false, recv = null, timer = null;
    const state = (s, extra) => { try { onState && onState({ state: s, ...extra }); } catch {} };
    if (fake) {
      let n = 0; const W = 640, H = 360;
      state("connected");
      timer = setInterval(() => {
        n++; const b = Buffer.alloc(W * H * 4);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; b[o] = (x + n * 6) & 255; b[o + 1] = y & 255; b[o + 2] = 120; b[o + 3] = 255; }
        onVideo && onVideo({ w: W, h: H, rgba: b });
        const ns = 1600, a = Buffer.alloc(ns * 8);
        for (let c = 0; c < 2; c++) for (let i = 0; i < ns; i++) a.writeFloatLE(.1 * Math.sin((n * ns + i) * 2 * Math.PI * 440 / 48000), (c * ns + i) * 4);
        onAudio && onAudio({ rate: 48000, ch: 2, ns, data: a });
      }, 33);
      return { stop() { stop = true; clearInterval(timer); } };
    }
    const f = N.fn, koffi = N.koffi;
    const connect = () => {
      if (stop) return;
      recv = f.recvCreate({ source_to_connect_to: { p_ndi_name: src.name, p_url_address: src.url || null }, color_format: 2, bandwidth: lowBandwidth ? 0 : 100, allow_video_fields: false, p_ndi_recv_name: name });
      if (!recv) { state("waiting", { why: "Could not connect to that NDI source" }); timer = setTimeout(connect, 3000); return; }
      state("connecting");
      const v = {}, a = {}; let stamp = Date.now(), gotPic = false;
      const loop = () => {
        if (stop || !recv) return;
        f.recvCapture.async(recv, v, a, null, 100, (err, type) => {
          if (stop || !recv) return;
          try {
            if (!err && type === 1 && v.p_data) {
              const w = v.xres, h = v.yres, stride = v.line_stride_in_bytes, view = Buffer.from(koffi.view(v.p_data, stride * h));
              const b = Buffer.alloc(w * h * 4);
              if (stride === w * 4) view.copy(b, 0, 0, w * h * 4); else for (let y = 0; y < h; y++) view.copy(b, y * w * 4, y * stride, y * stride + w * 4);
              f.freeVideo(recv, v); stamp = Date.now(); if (!gotPic) { gotPic = true; state("connected"); }
              onVideo && onVideo({ w, h, rgba: b });
            } else if (!err && type === 2 && a.p_data) {
              const ns = a.no_samples, ch = Math.min(a.no_channels, 8), cs = a.channel_stride_in_bytes, view = Buffer.from(koffi.view(a.p_data, cs * ch));
              const b = Buffer.alloc(ns * ch * 4); for (let c = 0; c < ch; c++) view.copy(b, c * ns * 4, c * cs, c * cs + ns * 4);
              f.freeAudio(recv, a); onAudio && onAudio({ rate: a.sample_rate, ch, ns, data: b });
            }
          } catch (e) { log("NDI receive problem: " + e.message); }
          setImmediate(loop);
        });
      };
      loop();
      // no picture for 6 seconds: the sender went away or restarted. Say so and reconnect.
      timer = setInterval(() => { if (stop) return; if (Date.now() - stamp > 6000) { state("waiting", { why: "No picture from the sender. Reconnecting…" }); try { const r = recv; recv = null; f.recvDestroy(r); } catch {} clearInterval(timer); connect(); } }, 1500);
    };
    connect();
    return { stop() { stop = true; clearInterval(timer); clearTimeout(timer); if (recv) { const r = recv; recv = null; setTimeout(() => { try { f.recvDestroy(r); } catch {} }, 150); } } };
  }
  return { load, find, receive, status: () => ({ ok: load(), why: N.why, fake }) };
}
module.exports = { createNdi, cleanIps, FAKE_SOURCES };
