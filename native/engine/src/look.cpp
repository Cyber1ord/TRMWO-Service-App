#include "look.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <sstream>
#include <thread>

namespace rs {

// ---------------------------------------------------------------- settings
Look Look::fromJson(const Json& j) {
  Look L;
  L.orient = j["orient"].str("normal");
  const Json& f = j["frame"];
  L.f.zoom = f["zoom"].num(100); L.f.zx = f["zx"].num(1); L.f.zy = f["zy"].num(1); L.f.px = f["px"].num(0); L.f.py = f["py"].num(0);
  L.f.cl = clampd(f["cl"].num(0), 0, 45); L.f.cr = clampd(f["cr"].num(0), 0, 45); L.f.ct = clampd(f["ct"].num(0), 0, 45); L.f.cb = clampd(f["cb"].num(0), 0, 45);
  L.f.rot = f["rot"].num(0); L.f.blur = clampd(f["blur"].num(0), 0, 60); L.f.vig = clampd(f["vig"].num(0), 0, 100); L.f.alpha = f["alpha"].isNull() ? 1 : clampd(f["alpha"].num(1), 0, 1);
  if (L.f.zoom < 10) L.f.zoom = 10;
  const Json& g = j["grade"];
  L.g.on = g["on"].boolean(false);
  L.g.exp = g["exp"].num(0); L.g.bri = g["bri"].num(0); L.g.con = g["con"].num(0); L.g.sat = g["sat"].num(0); L.g.gam = g["gam"].num(0);
  L.g.temp = g["temp"].num(0); L.g.tint = g["tint"].num(0); L.g.hue = g["hue"].num(0); L.g.lift = g["lift"].num(0); L.g.gain = g["gain"].num(0);
  L.g.sharp = g["sharp"].num(0); L.g.lut = g["lut"].str(); L.g.lutMix = g["lutMix"].num(100);
  L.fill = j["fill"].boolean(false);
  return L;
}
std::string Grade::key() const {
  std::ostringstream s; s << exp << '|' << bri << '|' << con << '|' << sat << '|' << gam << '|' << temp << '|' << tint << '|' << hue << '|' << lift << '|' << gain << '|' << lut << '|' << lutMix;
  if (!lut.empty()) { auto L = lutGet(lut); s << '|' << (L ? L->n : 0); }
  return s.str();
}

static std::mutex lutM;
static std::map<std::string, std::shared_ptr<Lut3>> luts;
void lutPut(const std::string& id, int n, std::vector<uint8_t> rgba) {
  if (n < 2 || n > 65 || rgba.size() < (size_t)n * n * n * 4) return;
  auto L = std::make_shared<Lut3>(); L->n = n; L->rgba = std::move(rgba);
  std::lock_guard<std::mutex> l(lutM); luts[id] = L;
}
std::shared_ptr<Lut3> lutGet(const std::string& id) { std::lock_guard<std::mutex> l(lutM); auto it = luts.find(id); return it == luts.end() ? nullptr : it->second; }

// ---------------------------------------------------------------- colour (the app's shader, on the processor)
static void gradeRgb(const Grade& g, const Lut3* L, double& r, double& gg, double& b) {
  const double ex = g.exp, br = g.bri / 200, co = g.con / 100, sa = g.sat / 100, ga = g.gam / 100, te = g.temp / 100, ti = g.tint / 100, hu = g.hue / 180;
  const double li = g.lift / 250, gn = g.gain / 100, lm = L && !g.lut.empty() ? g.lutMix / 100 : 0;
  double c[3] = {r, gg, b};
  const double e = std::exp2(ex), wb[3] = {1 + te * .14, 1 - ti * .12, 1 - te * .14};
  for (int i = 0; i < 3; i++) {
    double x = c[i] * e * wb[i];
    x = x * (1 + gn) + li * (1 - x);
    x += br;
    x = (x - .5) * (1 + co) + .5;
    x = std::pow(std::max(x, 0.0), 1 / std::exp2(ga));
    c[i] = x;
  }
  const double l = .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
  for (int i = 0; i < 3; i++) c[i] = l + (c[i] - l) * (1 + sa);
  if (hu != 0) {   // the shader's YIQ rotation (GLSL matrices are column-major: toY*c means rows .299 .587 .114 / .596 -.274 -.322 / .211 -.523 .312)
    const double y = .299 * c[0] + .587 * c[1] + .114 * c[2], i0 = .596 * c[0] - .274 * c[1] - .322 * c[2], q0 = .211 * c[0] - .523 * c[1] + .312 * c[2];
    const double a = hu * M_PI, cs = std::cos(a), sn = std::sin(a), i1 = i0 * cs - q0 * sn, q1 = i0 * sn + q0 * cs;
    c[0] = y + .956 * i1 + .621 * q1; c[1] = y - .272 * i1 - .647 * q1; c[2] = y - 1.106 * i1 + 1.703 * q1;
  }
  for (int i = 0; i < 3; i++) c[i] = clampd(c[i], 0, 1);
  if (lm > 0 && L) {   // the LUT (trilinear), mixed in
    const int n = L->n; double o[3] = {0, 0, 0};
    const double fr = c[0] * (n - 1), fg = c[1] * (n - 1), fb = c[2] * (n - 1);
    const int r0 = std::min((int)fr, n - 2), g0 = std::min((int)fg, n - 2), b0 = std::min((int)fb, n - 2);
    const double ar = fr - r0, ag = fg - g0, ab = fb - b0;
    for (int dg = 0; dg < 2; dg++) for (int db = 0; db < 2; db++) for (int dr = 0; dr < 2; dr++) {
      const double w = (dr ? ar : 1 - ar) * (dg ? ag : 1 - ag) * (db ? ab : 1 - ab);
      const uint8_t* p = &L->rgba[(((size_t)(g0 + dg) * n * n) + (size_t)(b0 + db) * n + (r0 + dr)) * 4];
      for (int k = 0; k < 3; k++) o[k] += w * p[k] / 255.0;
    }
    for (int i = 0; i < 3; i++) c[i] = c[i] + (o[i] - c[i]) * lm;
  }
  r = c[0]; gg = c[1]; b = c[2];
}

constexpr int TN = 33;
void Grader::build(const Grade& g, bool hd) {
  auto L = g.lut.empty() ? nullptr : lutGet(g.lut);
  table_.assign((size_t)TN * TN * TN * 3, 0);
  // limited-range video: BT.709 for HD pictures, BT.601 for smaller ones
  const double kr = hd ? 1.793 : 1.596, kgu = hd ? .213 : .392, kgv = hd ? .533 : .813, kb = hd ? 2.112 : 2.017;
  for (int yi = 0; yi < TN; yi++) for (int ui = 0; ui < TN; ui++) for (int vi = 0; vi < TN; vi++) {
    const double Y = yi * 255.0 / (TN - 1), U = ui * 255.0 / (TN - 1) - 128, V = vi * 255.0 / (TN - 1) - 128, yy = 1.164 * (Y - 16);
    double r = clampd((yy + kr * V) / 255, 0, 1), gg = clampd((yy - kgu * U - kgv * V) / 255, 0, 1), b = clampd((yy + kb * U) / 255, 0, 1);
    gradeRgb(g, L.get(), r, gg, b);
    r *= 255; gg *= 255; b *= 255;
    double Yo, Uo, Vo;
    if (hd) { Yo = 16 + .183 * r + .614 * gg + .062 * b; Uo = 128 - .101 * r - .339 * gg + .439 * b; Vo = 128 + .439 * r - .399 * gg - .040 * b; }
    else { Yo = 16 + .257 * r + .504 * gg + .098 * b; Uo = 128 - .148 * r - .291 * gg + .439 * b; Vo = 128 + .439 * r - .368 * gg - .071 * b; }
    uint16_t* t = &table_[(((size_t)yi * TN + ui) * TN + vi) * 3];
    t[0] = (uint16_t)std::lround(clampd(Yo, 0, 255) * 64); t[1] = (uint16_t)std::lround(clampd(Uo, 0, 255) * 64); t[2] = (uint16_t)std::lround(clampd(Vo, 0, 255) * 64);
  }
  lutN_ = L ? L->n : 0;
}

FrameRef Grader::apply(const FrameRef& in, const Grade& g) {
  if (!in || !g.active()) return in;
  const std::string k = g.key() + (in->height >= 720 ? "H" : "S");
  if (in.get() == lastIn_ && k == lastKey_ && lastOut_) return lastOut_;   // the same picture again (a held frame): already done
  if (g.colourActive() && k != key_) { build(g, in->height >= 720); key_ = k; }
  const int W = in->width & ~1, H = in->height & ~1;
  auto out = newVideoFrame(W, H); if (!out) return in;
  // index and weight for every 0..255 value on the 33-step table
  static int idx[256], wt[256];
  static bool once = [] { for (int v = 0; v < 256; v++) { const double p = v * (TN - 1) / 255.0; idx[v] = std::min((int)p, TN - 2); wt[v] = (int)std::lround((p - idx[v]) * 256); } return true; }();
  (void)once;
  const uint16_t* T = table_.data();
  auto lookup = [&](int y, int u, int v, int ch) {
    const int y0 = idx[y], u0 = idx[u], v0 = idx[v], wy = wt[y], wu = wt[u], wv = wt[v];
    auto at = [&](int a, int b, int c) { return (int)T[(((size_t)a * TN + b) * TN + c) * 3 + ch]; };
    const int c00 = at(y0, u0, v0) * (256 - wv) + at(y0, u0, v0 + 1) * wv, c01 = at(y0, u0 + 1, v0) * (256 - wv) + at(y0, u0 + 1, v0 + 1) * wv;
    const int c10 = at(y0 + 1, u0, v0) * (256 - wv) + at(y0 + 1, u0, v0 + 1) * wv, c11 = at(y0 + 1, u0 + 1, v0) * (256 - wv) + at(y0 + 1, u0 + 1, v0 + 1) * wv;
    const int64_t c0 = (int64_t)c00 * (256 - wu) + (int64_t)c01 * wu, c1 = (int64_t)c10 * (256 - wu) + (int64_t)c11 * wu;
    const int64_t r = c0 * (256 - wy) + c1 * wy;   // x 64 x 2^24
    return (int)std::min<int64_t>(255, (r + (1LL << 29)) >> 30);
  };
  const bool col = g.colourActive();
  auto rows = [&](int r0, int r1) {   // in pairs of rows (one row of colour)
    for (int cy = r0; cy < r1; cy++) {
      const uint8_t* Y0 = in->data[0] + (cy * 2) * in->linesize[0]; const uint8_t* Y1 = Y0 + in->linesize[0];
      const uint8_t* Us = in->data[1] + cy * in->linesize[1]; const uint8_t* Vs = in->data[2] + cy * in->linesize[2];
      uint8_t* o0 = out->data[0] + (cy * 2) * out->linesize[0]; uint8_t* o1 = o0 + out->linesize[0];
      uint8_t* ou = out->data[1] + cy * out->linesize[1]; uint8_t* ov = out->data[2] + cy * out->linesize[2];
      if (!col) { memcpy(o0, Y0, W); memcpy(o1, Y1, W); memcpy(ou, Us, W / 2); memcpy(ov, Vs, W / 2); continue; }
      for (int cx = 0; cx < W / 2; cx++) {
        const int u = Us[cx], v = Vs[cx];
        const int a = Y0[cx * 2], b = Y0[cx * 2 + 1], c = Y1[cx * 2], d = Y1[cx * 2 + 1];
        o0[cx * 2] = (uint8_t)lookup(a, u, v, 0); o0[cx * 2 + 1] = (uint8_t)lookup(b, u, v, 0);
        o1[cx * 2] = (uint8_t)lookup(c, u, v, 0); o1[cx * 2 + 1] = (uint8_t)lookup(d, u, v, 0);
        const int m = (a + b + c + d + 2) >> 2;
        ou[cx] = (uint8_t)lookup(m, u, v, 1); ov[cx] = (uint8_t)lookup(m, u, v, 2);
      }
    }
  };
  const int CH = H / 2, T_ = std::max(1, std::min(4, (int)std::thread::hardware_concurrency()));
  if (T_ == 1 || CH < 64) rows(0, CH);
  else { std::vector<std::thread> th; for (int t = 0; t < T_; t++) th.emplace_back(rows, CH * t / T_, CH * (t + 1) / T_); for (auto& x : th) x.join(); }
  if (g.on && g.sharp > 0) {   // sharpen: the picture minus its blur, on brightness
    const int k = (int)std::lround(g.sharp / 100 * 2.5 * 256);
    std::vector<uint8_t> prev(W), cur(W);
    memcpy(prev.data(), out->data[0], W);
    for (int y = 1; y < H - 1; y++) {
      uint8_t* row = out->data[0] + y * out->linesize[0]; const uint8_t* next = row + out->linesize[0];
      memcpy(cur.data(), row, W);
      for (int x = 1; x < W - 1; x++) { const int c = cur[x], bl = (cur[x - 1] + cur[x + 1] + prev[x] + next[x] + 2) >> 2; row[x] = (uint8_t)std::clamp(c + (((c - bl) * k) >> 8), 0, 255); }
      prev.swap(cur);
    }
  }
  lastIn_ = in.get(); lastKey_ = k; lastOut_ = out;
  return out;
}

// ---------------------------------------------------------------- turning
FrameRef orientFrame(const AVFrame* in, const std::string& o) {
  const bool q = o == "rot90" || o == "rot270";
  const int W = in->width & ~1, H = in->height & ~1;
  auto out = newVideoFrame(q ? H : W, q ? W : H); if (!out) return nullptr;
  for (int p = 0; p < 3; p++) {
    const int w = p ? W / 2 : W, h = p ? H / 2 : H, sl = in->linesize[p], dl = out->linesize[p];
    const uint8_t* s = in->data[p]; uint8_t* d = out->data[p];
    if (o == "mirror") for (int y = 0; y < h; y++) { const uint8_t* a = s + y * sl; uint8_t* b = d + y * dl; for (int x = 0; x < w; x++) b[x] = a[w - 1 - x]; }
    else if (o == "flip") for (int y = 0; y < h; y++) memcpy(d + y * dl, s + (h - 1 - y) * sl, w);
    else if (o == "rot180") for (int y = 0; y < h; y++) { const uint8_t* a = s + (h - 1 - y) * sl; uint8_t* b = d + y * dl; for (int x = 0; x < w; x++) b[x] = a[w - 1 - x]; }
    else if (o == "rot90") for (int y = 0; y < w; y++) { uint8_t* b = d + y * dl; for (int x = 0; x < h; x++) b[x] = s[(h - 1 - x) * sl + y]; }   // a quarter turn clockwise
    else if (o == "rot270") for (int y = 0; y < w; y++) { uint8_t* b = d + y * dl; for (int x = 0; x < h; x++) b[x] = s[x * sl + (w - 1 - y)]; }
    else for (int y = 0; y < h; y++) memcpy(d + y * dl, s + y * sl, w);
  }
  return out;
}

// ---------------------------------------------------------------- framing
static void blendRegion(AVFrame* dst, const AVFrame* top, int x, int y, int w, int h, double a) {   // top is the size of the region
  const int A = (int)std::lround(clampd(a, 0, 1) * 256), B = 256 - A;
  for (int p = 0; p < 3; p++) {
    const int s = p ? 1 : 0, ww = w >> s, hh = h >> s, xx = x >> s, yy = y >> s;
    for (int r = 0; r < hh; r++) { uint8_t* d = dst->data[p] + (yy + r) * dst->linesize[p] + xx; const uint8_t* t = top->data[p] + r * top->linesize[p]; for (int c = 0; c < ww; c++) d[c] = (uint8_t)((d[c] * B + t[c] * A) >> 8); }
  }
}
// part of src (pixel rectangle, may be fractional) scaled into an even rectangle of dst
static bool scaleRect(const AVFrame* src, double sx, double sy, double sw, double sh, AVFrame* dst, int dx, int dy, int dw, int dh, Scaler& sc) {
  return sc.runInto(src, sx / src->width, sy / src->height, sw / src->width, sh / src->height, dst, dx, dy, dw, dh);
}

void drawFramed(AVFrame* dst, int bx, int by, int bw, int bh, const AVFrame* src, const Framing& f, bool fill, Scaler& sc, double opacity) {
  // the box, inside the picture
  const int X0 = std::max(0, bx) & ~1, Y0 = std::max(0, by) & ~1, X1 = std::min(dst->width, bx + bw) & ~1, Y1 = std::min(dst->height, by + bh) & ~1;
  if (X1 - X0 < 2 || Y1 - Y0 < 2) return;
  const double op = clampd(opacity * f.alpha, 0, 1); if (op <= 0.001) return;
  const int iw = src->width, ih = src->height;
  const double sx = iw * f.cl / 100, sy = ih * f.ct / 100, sw = std::max(8.0, iw * (1 - (f.cl + f.cr) / 100)), sh = std::max(8.0, ih * (1 - (f.ct + f.cb) / 100));
  const double s0 = fill ? std::max(bw / sw, bh / sh) : std::min(bw / sw, bh / sh), z = f.zoom / 100, scl = s0 * z;
  const double dw = sw * scl * f.zx, dh = sh * scl * f.zy, cx = bx + bw / 2.0 + f.px / 100 * bw, cy = by + bh / 2.0 + f.py / 100 * bh;
  // the work is done on a copy of the box (black first, as the app starts each input on black), then put in (mixed when see-through)
  auto T = newVideoFrame(X1 - X0, Y1 - Y0); if (!T) return;
  fillBlackFrame(T.get());
  if (std::fabs(f.rot) < 0.01) {
    // the drawn rectangle, cut to the box; the matching part of the source
    const double l = cx - dw / 2, t = cy - dh / 2, r = l + dw, b = t + dh;
    const double cl = std::max(l, (double)X0), ct = std::max(t, (double)Y0), cr = std::min(r, (double)X1), cb = std::min(b, (double)Y1);
    if (cr - cl >= 2 && cb - ct >= 2) {
      const double fx = sw / dw, fy = sh / dh;
      scaleRect(src, sx + (cl - l) * fx, sy + (ct - t) * fy, (cr - cl) * fx, (cb - ct) * fy, T.get(), (int)std::lround(cl - X0), (int)std::lround(ct - Y0), (int)std::lround(cr - cl), (int)std::lround(cb - ct), sc);
    }
  } else {
    // turned by an angle: the framed picture is made at its size, then each box pixel looks up where it comes from
    const int mw = std::max(2, std::min(4096, (int)std::lround(dw)) & ~1), mh = std::max(2, std::min(4096, (int)std::lround(dh)) & ~1);
    auto M = newVideoFrame(mw, mh); if (!M) return;
    scaleRect(src, sx, sy, sw, sh, M.get(), 0, 0, mw, mh, sc);
    const double a = -f.rot * M_PI / 180, ca = std::cos(a), sa = std::sin(a), kx = mw / dw, ky = mh / dh;
    for (int p = 0; p < 3; p++) {
      const int s = p ? 1 : 0, tw = T->width >> s, th = T->height >> s, msw = mw >> s, msh = mh >> s;
      for (int y = 0; y < th; y++) {
        uint8_t* d = T->data[p] + y * T->linesize[p];
        for (int x = 0; x < tw; x++) {
          const double px = ((x << s) + X0 + .5) - cx, py = ((y << s) + Y0 + .5) - cy;
          const double ux = (px * ca - py * sa) * kx + mw / 2.0, uy = (px * sa + py * ca) * ky + mh / 2.0;
          const double qx = ux / (1 << s) - .5, qy = uy / (1 << s) - .5;
          if (qx < 0 || qy < 0 || qx >= msw - 1 || qy >= msh - 1) continue;
          const int ix = (int)qx, iy = (int)qy; const double fx = qx - ix, fy = qy - iy;
          const uint8_t* m0 = M->data[p] + iy * M->linesize[p] + ix; const uint8_t* m1 = m0 + M->linesize[p];
          d[x] = (uint8_t)std::lround((m0[0] * (1 - fx) + m0[1] * fx) * (1 - fy) + (m1[0] * (1 - fx) + m1[1] * fx) * fy);
        }
      }
    }
  }
  if (f.blur > 0) boxBlur(T.get(), 0, 0, T->width, T->height, (int)std::lround(f.blur * bw / 1280.0));
  if (f.vig > 0) vignette(T.get(), bx - X0, by - Y0, bw, bh, f.vig);
  if (op >= 0.999) { for (int p = 0; p < 3; p++) { const int s = p ? 1 : 0; for (int r = 0; r < (T->height >> s); r++) memcpy(dst->data[p] + ((Y0 >> s) + r) * dst->linesize[p] + (X0 >> s), T->data[p] + r * T->linesize[p], T->width >> s); } }
  else blendRegion(dst, T.get(), X0, Y0, T->width, T->height, op);
}

void boxBlur(AVFrame* f, int x, int y, int w, int h, int radius) {
  if (radius < 1) return;
  for (int p = 0; p < 3; p++) {
    const int s = p ? 1 : 0, r = std::max(1, radius >> s), X = x >> s, Y = y >> s, W = w >> s, H = h >> s;
    std::vector<int> line(std::max(W, H));
    for (int pass = 0; pass < 3; pass++) {   // three box blurs: close to the soft (Gaussian) blur the app uses
      for (int yy = 0; yy < H; yy++) {
        uint8_t* row = f->data[p] + (Y + yy) * f->linesize[p] + X; int acc = 0;
        for (int i = -r; i <= r; i++) acc += row[std::clamp(i, 0, W - 1)];
        for (int xx = 0; xx < W; xx++) { line[xx] = acc / (2 * r + 1); acc += row[std::min(W - 1, xx + r + 1)] - row[std::max(0, xx - r)]; }
        for (int xx = 0; xx < W; xx++) row[xx] = (uint8_t)line[xx];
      }
      for (int xx = 0; xx < W; xx++) {
        uint8_t* col = f->data[p] + Y * f->linesize[p] + X + xx; const int ls = f->linesize[p]; int acc = 0;
        for (int i = -r; i <= r; i++) acc += col[std::clamp(i, 0, H - 1) * ls];
        for (int yy = 0; yy < H; yy++) { line[yy] = acc / (2 * r + 1); acc += col[std::min(H - 1, yy + r + 1) * ls] - col[std::max(0, yy - r) * ls]; }
        for (int yy = 0; yy < H; yy++) col[yy * ls] = (uint8_t)line[yy];
      }
    }
  }
}

// dark edges: the app's radial gradient (clear inside 35 % of the short side, darkest at 72 % of the long side), over the box at x,y,w,h
void vignette(AVFrame* f, int x, int y, int w, int h, double amount) {
  const double r0 = std::min(w, h) * .35, r1 = std::max(w, h) * .72, mx = amount / 100 * .9, cx = x + w / 2.0, cy = y + h / 2.0;
  for (int p = 0; p < 3; p++) {
    const int s = p ? 1 : 0, base = p ? 128 : 16, W = f->width >> s, H = f->height >> s;
    for (int yy = 0; yy < H; yy++) {
      uint8_t* row = f->data[p] + yy * f->linesize[p];
      const double dy = ((yy << s) + .5) - cy;
      for (int xx = 0; xx < W; xx++) {
        const double dx = ((xx << s) + .5) - cx, r = std::sqrt(dx * dx + dy * dy);
        if (r <= r0) continue;
        const double a = std::min(1.0, (r - r0) / (r1 - r0)) * mx;
        row[xx] = (uint8_t)std::lround(base + (row[xx] - base) * (1 - a));
      }
    }
  }
}

}  // namespace rs
