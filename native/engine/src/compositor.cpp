#include "compositor.hpp"
#include "look.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace rs {

Scene Scene::fromJson(const Json& j) {
  Scene s;
  const Json& bs = j.isArr() ? j : j["boxes"];
  if (j.isStr()) { Box b; b.input = j.str(); s.boxes.push_back(b); return s; }   // just an input id: that input full screen
  if (j["input"].isStr() && !j.has("boxes")) { Box b; b.input = j["input"].str(); s.boxes.push_back(b); return s; }
  for (auto& x : bs.items()) {
    Box b; b.input = x["input"].str();
    b.x = x["x"].num(0); b.y = x["y"].num(0); b.w = x["w"].num(1); b.h = x["h"].num(1);
    b.cx = x["cx"].num(0); b.cy = x["cy"].num(0); b.cw = x["cw"].num(1); b.ch = x["ch"].num(1);
    b.opacity = clampd(x["opacity"].num(1), 0, 1); b.fit = x["fit"].boolean(true);
    if (!b.input.empty() && b.w > 0 && b.h > 0) s.boxes.push_back(b);
  }
  return s;
}
Json Scene::toJson() const {
  Json a = Json::array();
  for (auto& b : boxes) {
    Json o = Json::object(); o["input"] = b.input; o["x"] = b.x; o["y"] = b.y; o["w"] = b.w; o["h"] = b.h;
    if (b.cx || b.cy || b.cw != 1 || b.ch != 1) { o["cx"] = b.cx; o["cy"] = b.cy; o["cw"] = b.cw; o["ch"] = b.ch; }
    if (b.opacity != 1) o["opacity"] = b.opacity;
    a.push(o);
  }
  return a;
}

void fillBlack(AVFrame* f) { fillBlackFrame(f); }

void blendFrames(AVFrame* dst, const AVFrame* top, double a) {
  const int A = (int)std::lround(clampd(a, 0, 1) * 256), B = 256 - A;
  for (int p = 0; p < 3; p++) {
    const int w = p ? dst->width / 2 : dst->width, h = p ? dst->height / 2 : dst->height;
    for (int y = 0; y < h; y++) {
      uint8_t* d = dst->data[p] + y * dst->linesize[p]; const uint8_t* t = top->data[p] + y * top->linesize[p];
      for (int x = 0; x < w; x++) d[x] = (uint8_t)((d[x] * B + t[x] * A) >> 8);
    }
  }
}

void Compositor::configure(int w, int h, int fpsN, int fpsD) {
  std::lock_guard<std::mutex> l(m_);
  W_ = std::max(64, w & ~1); H_ = std::max(64, h & ~1); fN_ = fpsN > 0 ? fpsN : 30; fD_ = fpsD > 0 ? fpsD : 1;
  scalers_.clear();
}

void Compositor::start(int64_t t0Us) {
  if (run_) return;
  t0_ = t0Us; frames = 0; late = 0; run_ = true;
  th_ = std::thread([this] { loop(); });
}
void Compositor::stop() { run_ = false; if (th_.joinable()) th_.join(); }

void Compositor::addSink(const std::string& n, Sink s) { std::lock_guard<std::mutex> l(sinkM_); sinks_[n] = std::move(s); }
void Compositor::removeSink(const std::string& n) { std::lock_guard<std::mutex> l(sinkM_); sinks_.erase(n); }

void Compositor::setProgram(const Scene& s) { std::lock_guard<std::mutex> l(m_); prog_ = s; trKind_ = 0; }
void Compositor::transition(const Scene& to, const std::string& kind, int ms) {
  std::lock_guard<std::mutex> l(m_);
  if (kind == "cut" || ms <= 0) { prog_ = to; trKind_ = 0; return; }
  from_ = prog_; prog_ = to; trKind_ = 1; trStart_ = nowUs(); trMs_ = std::min(ms, 10000);
}
void Compositor::fadeToBlack(bool on, int ms) { std::lock_guard<std::mutex> l(m_); ftbTarget_ = on ? 1 : 0; ftbMs_ = std::max(1, ms); }

// one look into dst (already black). Each box's input is fitted into the box keeping its shape, unless the box says stretch.
void Compositor::drawScene(const Scene& s, AVFrame* dst, const std::string& tag) {
  int i = 0;
  for (const Box& b : s.boxes) {
    VideoInput* in = find_(b.input);
    FrameRef f = in ? in->latest() : nullptr;
    i++;
    if (!f) continue;
    double bx = b.x * dst->width, by = b.y * dst->height, bw = b.w * dst->width, bh = b.h * dst->height;
    const double srcW = f->width * b.cw, srcH = f->height * b.ch;
    if (b.fit && srcW > 0 && srcH > 0) {
      const double ar = srcW / srcH, boxAr = bw / bh;
      if (std::fabs(ar - boxAr) > 0.01) {
        if (ar > boxAr) { const double nh = bw / ar; by += (bh - nh) / 2; bh = nh; } else { const double nw = bh * ar; bx += (bw - nw) / 2; bw = nw; }
      }
    }
    const std::string key = tag + "|" + std::to_string(i) + "|" + b.input;
    auto& sc = scalers_[key]; if (!sc) sc = std::make_unique<Scaler>();
    const Look lk = in->look();
    if (!lk.plain()) {   // the input's own look: colour, turning, framing (as the app does it)
      auto& gr = graders_[tag + "|" + b.input]; if (!gr) gr = std::make_unique<Grader>();
      FrameRef g = gr->apply(f, lk.g);
      Framing fr = lk.f;
      if (lk.orient != "normal") {
        auto& oc = oriented_[tag + "|" + b.input];
        if (oc.first != g.get() || oc.second.orient != lk.orient) { oc.first = g.get(); oc.second.orient = lk.orient; oc.second.f = orientFrame(g.get(), lk.orient); }
        if (oc.second.f) g = oc.second.f;
        // the crop is set on the camera's own picture: after turning, its sides are elsewhere
        const Framing o = fr;
        if (lk.orient == "mirror") { fr.cl = o.cr; fr.cr = o.cl; }
        else if (lk.orient == "flip") { fr.ct = o.cb; fr.cb = o.ct; }
        else if (lk.orient == "rot180") { fr.cl = o.cr; fr.cr = o.cl; fr.ct = o.cb; fr.cb = o.ct; }
        else if (lk.orient == "rot90") { fr.ct = o.cl; fr.cr = o.ct; fr.cb = o.cr; fr.cl = o.cb; fr.zx = o.zy; fr.zy = o.zx; }
        else if (lk.orient == "rot270") { fr.cb = o.cl; fr.cl = o.ct; fr.ct = o.cr; fr.cr = o.cb; fr.zx = o.zy; fr.zy = o.zx; }
      }
      const int X = (int)std::lround(b.x * dst->width), Y = (int)std::lround(b.y * dst->height), W = (int)std::lround(b.w * dst->width), H = (int)std::lround(b.h * dst->height);
      // the crop of the box itself (rarely used with a look) is added to the look's crop
      fr.cl += b.cx * 100; fr.ct += b.cy * 100; fr.cr += (1 - b.cx - b.cw) * 100; fr.cb += (1 - b.cy - b.ch) * 100;
      drawFramed(dst, X, Y, W, H, g.get(), fr, lk.fill || !b.fit, *sc, b.opacity);
      continue;
    }
    if (b.opacity >= 0.999) {
      sc->runInto(f.get(), b.cx, b.cy, b.cw, b.ch, dst, (int)std::lround(bx), (int)std::lround(by), (int)std::lround(bw), (int)std::lround(bh));
    } else if (b.opacity > 0.001) {   // see-through box: drawn into a copy, then mixed in
      auto tmp = newVideoFrame(dst->width, dst->height); av_frame_copy(tmp.get(), dst);
      sc->runInto(f.get(), b.cx, b.cy, b.cw, b.ch, tmp.get(), (int)std::lround(bx), (int)std::lround(by), (int)std::lround(bw), (int)std::lround(bh));
      blendFrames(dst, tmp.get(), b.opacity);
    }
  }
}

// overlays: straight alpha over the program, only where they are drawn
void Compositor::drawOverlays(AVFrame* dst, double sx, double sy) {
  std::lock_guard<std::mutex> l(ovM_);
  std::vector<Overlay*> list;
  for (auto& kv : ov_) if (kv.second.opacity > 0.001 && kv.second.yuva) list.push_back(&kv.second);
  std::sort(list.begin(), list.end(), [](Overlay* a, Overlay* b) { return a->z < b->z; });
  for (Overlay* o : list) {
    const AVFrame* t = o->yuva.get();
    FrameRef scaled;
    if (t->width != dst->width || t->height != dst->height) {   // a small copy (multiview): scale the overlay to it
      scaled = newVideoFrame(dst->width, dst->height, AV_PIX_FMT_YUVA420P);
      auto& sc = ovScalers_[std::to_string((intptr_t)o) + "@" + std::to_string(dst->width)]; if (!sc) sc = std::make_unique<Scaler>();
      if (!sc->run(t, scaled.get(), SWS_FAST_BILINEAR)) continue;
      t = scaled.get();
    }
    const int op = (int)std::lround(o->opacity * 256);
    const int x0 = std::max(0, (int)(o->bx0 * sx) & ~1), y0 = std::max(0, (int)(o->by0 * sy) & ~1);
    const int x1 = std::min(dst->width, (int)std::ceil(o->bx1 * sx) + 2), y1 = std::min(dst->height, (int)std::ceil(o->by1 * sy) + 2);
    for (int y = y0; y < y1; y++) {
      uint8_t* d = dst->data[0] + y * dst->linesize[0]; const uint8_t* s = t->data[0] + y * t->linesize[0]; const uint8_t* a = t->data[3] + y * t->linesize[3];
      for (int x = x0; x < x1; x++) { const int A = a[x] * op >> 8; if (A) d[x] = (uint8_t)((d[x] * (255 - A) + s[x] * A + 127) / 255); }
    }
    for (int y = y0 / 2; y < y1 / 2; y++) {
      const uint8_t* a0 = t->data[3] + (y * 2) * t->linesize[3]; const uint8_t* a1 = a0 + t->linesize[3];
      for (int p = 1; p < 3; p++) {
        uint8_t* d = dst->data[p] + y * dst->linesize[p]; const uint8_t* s = t->data[p] + y * t->linesize[p];
        for (int x = x0 / 2; x < x1 / 2; x++) {
          const int A = ((a0[x * 2] + a0[x * 2 + 1] + a1[x * 2] + a1[x * 2 + 1]) >> 2) * op >> 8;
          if (A) d[x] = (uint8_t)((d[x] * (255 - A) + s[x] * A + 127) / 255);
        }
      }
    }
  }
}

bool Compositor::overlayPut(const std::string& id, int x, int y, int w, int h, int fullW, int fullH, const uint8_t* rgba, size_t n) {
  if (w <= 0 || h <= 0 || fullW <= 0 || fullH <= 0 || n < (size_t)w * h * 4 || x < 0 || y < 0 || x + w > fullW || y + h > fullH) return false;
  int W, H; { std::lock_guard<std::mutex> l(m_); W = W_; H = H_; }
  // the app's drawing as a picture, then into program size YUVA (only the rectangle that changed)
  AVFrame* src = av_frame_alloc(); src->format = AV_PIX_FMT_RGBA; src->width = w; src->height = h; src->data[0] = (uint8_t*)rgba; src->linesize[0] = w * 4;
  const double sx = (double)W / fullW, sy = (double)H / fullH;
  const int dx = ((int)std::floor(x * sx)) & ~1, dy = ((int)std::floor(y * sy)) & ~1;
  int dw = (((int)std::ceil((x + w) * sx) + 1) & ~1) - dx, dh = (((int)std::ceil((y + h) * sy) + 1) & ~1) - dy;
  dw = std::min(dw, W - dx); dh = std::min(dh, H - dy);
  // a fully see-through update is just "clear this part"
  bool any = false; for (size_t i = 3; i < (size_t)w * h * 4; i += 4) if (rgba[i]) { any = true; break; }
  std::lock_guard<std::mutex> l(ovM_);
  Overlay& o = ov_[id];
  if (!o.yuva || o.yuva->width != W || o.yuva->height != H) {
    o.yuva = newVideoFrame(W, H, AV_PIX_FMT_YUVA420P);
    for (int r = 0; r < H; r++) { memset(o.yuva->data[0] + r * o.yuva->linesize[0], 16, W); memset(o.yuva->data[3] + r * o.yuva->linesize[3], 0, W); }
    for (int r = 0; r < H / 2; r++) { memset(o.yuva->data[1] + r * o.yuva->linesize[1], 128, W / 2); memset(o.yuva->data[2] + r * o.yuva->linesize[2], 128, W / 2); }
    o.bx0 = o.by0 = o.bx1 = o.by1 = 0;
  } else if (o.yuva.use_count() > 1) {   // the compositor may be reading it: change a copy
    auto c = newVideoFrame(W, H, AV_PIX_FMT_YUVA420P); av_frame_copy(c.get(), o.yuva.get()); o.yuva = c;
  }
  bool ok = true;
  if (dw >= 2 && dh >= 2) {
    if (any) {
      auto& sc = ovScalers_["put:" + id]; if (!sc) sc = std::make_unique<Scaler>();
      uint8_t* dp[4]; int ls[4];
      for (int p = 0; p < 4; p++) { const bool c = p == 1 || p == 2; dp[p] = o.yuva->data[p] + (c ? dy / 2 : dy) * o.yuva->linesize[p] + (c ? dx / 2 : dx); ls[p] = o.yuva->linesize[p]; }
      AVFrame* d = av_frame_alloc(); d->format = AV_PIX_FMT_YUVA420P; d->width = dw; d->height = dh;
      for (int p = 0; p < 4; p++) { d->data[p] = dp[p]; d->linesize[p] = ls[p]; }
      ok = sc->run(src, d, SWS_BICUBIC | SWS_FULL_CHR_H_INP | SWS_ACCURATE_RND);
      av_frame_free(&d);
    } else {
      for (int r = dy; r < dy + dh; r++) memset(o.yuva->data[3] + r * o.yuva->linesize[3], 0, dw);
    }
  }
  av_frame_free(&src);
  // the drawn part again (bounding box of everything not see-through)
  int x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (int r = 0; r < H; r++) {
    const uint8_t* a = o.yuva->data[3] + r * o.yuva->linesize[3];
    const uint8_t* p = a; const uint8_t* e = a + W;
    while (p < e && !*p) p++;
    if (p == e) continue;
    const uint8_t* q = e - 1; while (q > p && !*q) q--;
    x0 = std::min<int>(x0, (int)(p - a)); x1 = std::max<int>(x1, (int)(q - a) + 1); y0 = std::min(y0, r); y1 = r + 1;
  }
  if (x1 <= x0) { o.bx0 = o.by0 = o.bx1 = o.by1 = 0; } else { o.bx0 = x0; o.by0 = y0; o.bx1 = x1; o.by1 = y1; }
  return ok;
}
void Compositor::overlayShow(const std::string& id, bool on, int fadeMs, int z) {
  std::lock_guard<std::mutex> l(ovM_);
  Overlay& o = ov_[id]; o.target = on ? 1 : 0; o.fadeMs = std::max(0, fadeMs); o.z = z;
  if (!fadeMs) o.opacity = o.target;
}
void Compositor::overlayClear(const std::string& id) { std::lock_guard<std::mutex> l(ovM_); ov_.erase(id); }
void Compositor::overlayClearAll() { std::lock_guard<std::mutex> l(ovM_); ov_.clear(); }

FrameRef Compositor::renderScene(const Scene& s, int w, int h, bool withOverlays) {
  auto f = newVideoFrame(w & ~1, h & ~1); if (!f) return nullptr;
  fillBlack(f.get());
  { std::lock_guard<std::mutex> l(m_); drawScene(s, f.get(), "mv" + std::to_string(w)); }
  if (withOverlays) { int W, H; { std::lock_guard<std::mutex> l(m_); W = W_; H = H_; } drawOverlays(f.get(), (double)f->width / W, (double)f->height / H); }
  return f;
}

void Compositor::loop() {
  setThreadPrio(Prio::Program);
  int64_t n = 0;
  double avg = 0;
  while (run_) {
    int W, H, fN, fD;
    { std::lock_guard<std::mutex> l(m_); W = W_; H = H_; fN = fN_; fD = fD_; }
    const int64_t due = t0_ + n * 1000000LL * fD / fN;
    const int64_t t = nowUs();
    if (t < due) { sleepUntilUs(due); continue; }
    if (t - due > 3 * 1000000LL * fD / fN) {   // far behind (the computer stalled): skip to now; the encoder sees a gap, not a rush
      const int64_t skip = (t - due) * fN / (1000000LL * fD);
      n += skip; late += skip; continue;
    }
    const int64_t c0 = nowUs();
    auto f = newVideoFrame(W, H);
    if (!f) { n++; continue; }
    fillBlack(f.get());
    double trA = -1, ftb;
    {
      std::lock_guard<std::mutex> l(m_);
      drawScene(prog_, f.get(), "pgm");
      if (trKind_ == 1) {
        trA = (double)(nowUs() - trStart_) / (trMs_ * 1000.0);
        if (trA >= 1) { trKind_ = 0; trA = -1; }
      }
      if (trA >= 0) {   // a fade: the old look under, the new one mixed in more each frame
        auto old = newVideoFrame(W, H); fillBlack(old.get()); drawScene(from_, old.get(), "from");
        blendFrames(old.get(), f.get(), trA); f = old;
      }
      const double stepF = (double)fD / fN * 1000.0 / ftbMs_;
      ftb_ = ftb_ < ftbTarget_ ? std::min(ftbTarget_, ftb_ + stepF) : std::max(ftbTarget_, ftb_ - stepF);
      ftb = ftb_;
    }
    {   // overlay fades move one frame on
      std::lock_guard<std::mutex> l(ovM_);
      for (auto& kv : ov_) { Overlay& o = kv.second; if (o.opacity != o.target) { const double st = o.fadeMs > 0 ? (double)fD / fN * 1000.0 / o.fadeMs : 1; o.opacity = o.opacity < o.target ? std::min(o.target, o.opacity + st) : std::max(o.target, o.opacity - st); } }
    }
    drawOverlays(f.get(), 1, 1);
    if (ftb > 0) { auto blk = newVideoFrame(W, H); fillBlack(blk.get()); blendFrames(f.get(), blk.get(), ftb); }
    f->pts = n;
    const double ms = (nowUs() - c0) / 1000.0; avg = avg ? avg * 0.95 + ms * 0.05 : ms; msPerFrame = avg;
    std::map<std::string, Sink> sinks; { std::lock_guard<std::mutex> l(sinkM_); sinks = sinks_; }
    for (auto& kv : sinks) kv.second(f, n);
    frames++; n++;
  }
}

Json Compositor::stats() {
  Json j = Json::object(); j["frames"] = (int64_t)frames; j["late"] = (int64_t)late; j["ms"] = std::round(msPerFrame.load() * 10) / 10;
  std::lock_guard<std::mutex> l(m_); j["w"] = W_; j["h"] = H_; j["fps"] = (double)fN_ / fD_; j["program"] = prog_.toJson(); j["transition"] = trKind_ != 0;
  return j;
}

}  // namespace rs
