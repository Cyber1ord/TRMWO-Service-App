#include "fx.hpp"

#include <algorithm>
#include <cmath>

namespace rs {

FxCfg FxCfg::fromJson(const Json& j) {
  FxCfg c;
  c.on = j["on"].boolean(true); c.gate = j["gate"].boolean(false); c.comp = j["comp"].boolean(false); c.lim = j["lim"].boolean(false);
  c.trim = j["trim"].num(0); c.hp = j["hp"].num(0); c.lo = j["lo"].num(0); c.mid = j["mid"].num(0); c.midF = j["midF"].num(1000); c.hi = j["hi"].num(0);
  c.gTh = j["gTh"].num(-50); c.gRel = j["gRel"].num(150); c.cTh = j["cTh"].num(-20); c.cR = j["cR"].num(3); c.cA = j["cA"].num(10); c.cRel = j["cRel"].num(200);
  c.mk = j["mk"].num(0); c.dly = clampd(j["dly"].num(0), 0, 1000); c.rev = clampd(j["rev"].num(0), 0, 100); c.revS = clampd(j["revS"].num(1.6), .3, 6);
  c.echo = clampd(j["echo"].num(0), 0, 100); c.eT = clampd(j["eT"].num(350), 20, 2000); c.eF = clampd(j["eF"].num(30), 0, 85); c.limC = clampd(j["limC"].num(-1), -24, 0);
  return c;
}

// the RBJ cookbook filters, as the browser's BiquadFilterNode (shelves with slope 1)
void Biquad::set(Kind k, double f, double q, double g, double sr) {
  f = clampd(f, 10, sr / 2 - 100);
  const double w = 2 * M_PI * f / sr, cs = std::cos(w), sn = std::sin(w), A = std::pow(10, g / 40);
  double B0, B1, B2, A0, A1, A2;
  if (k == HP) { const double al = sn / (2 * q); B0 = (1 + cs) / 2; B1 = -(1 + cs); B2 = (1 + cs) / 2; A0 = 1 + al; A1 = -2 * cs; A2 = 1 - al; }
  else if (k == PEAK) { const double al = sn / (2 * q); B0 = 1 + al * A; B1 = -2 * cs; B2 = 1 - al * A; A0 = 1 + al / A; A1 = -2 * cs; A2 = 1 - al / A; }
  else {
    const double al = sn / 2 * std::sqrt(2.0), sa = 2 * std::sqrt(A) * al;   // S = 1
    if (k == LOSHELF) { B0 = A * ((A + 1) - (A - 1) * cs + sa); B1 = 2 * A * ((A - 1) - (A + 1) * cs); B2 = A * ((A + 1) - (A - 1) * cs - sa); A0 = (A + 1) + (A - 1) * cs + sa; A1 = -2 * ((A - 1) + (A + 1) * cs); A2 = (A + 1) + (A - 1) * cs - sa; }
    else { B0 = A * ((A + 1) + (A - 1) * cs + sa); B1 = -2 * A * ((A - 1) + (A + 1) * cs); B2 = A * ((A + 1) + (A - 1) * cs - sa); A0 = (A + 1) - (A - 1) * cs + sa; A1 = 2 * ((A - 1) - (A + 1) * cs); A2 = (A + 1) - (A - 1) * cs - sa; }
  }
  b0 = B0 / A0; b1 = B1 / A0; b2 = B2 / A0; a1 = A1 / A0; a2 = A2 / A0;
}

void Dyn::set(double t, double k, double r, double a, double rl, double sr, bool autoMakeup) {
  th = t; knee = k; ratio = std::max(1.0, r); att = 1 - std::exp(-1 / (std::max(.0005, a) * sr)); rel = 1 - std::exp(-1 / (std::max(.005, rl) * sr));
  // the browser's automatic make-up: (1 / gain at full scale) ^ 0.6
  const double full = curve(0); makeup = autoMakeup ? std::pow(10, -full * .6 / 20) : 1;
  laN = (int)(.006 * sr); if (la.size() != (size_t)laN * 2) { la.assign((size_t)laN * 2, 0.f); lp = 0; }
}
double Dyn::curve(double x) const {   // output level minus input level (dB) for an input level x (dB)
  const double lo = th - knee / 2, hi = th + knee / 2;
  if (x <= lo) return 0;
  if (knee > 0 && x < hi) { const double d = x - lo; return (1 / ratio - 1) * d * d / (2 * knee); }
  return (th + (x - th) / ratio) - x;
}
void Dyn::run(float* s, int n) {
  for (int i = 0; i < n; i++) {
    const float L = s[i * 2], R = s[i * 2 + 1], pk = std::max(std::fabs(L), std::fabs(R));
    env += (pk > env ? att : rel) * (pk - env);
    const double db = env > 1e-6 ? 20 * std::log10(env) : -120, g = std::pow(10, curve(db) / 20) * makeup;
    // the sound goes out 6 ms late, so the gain is already down when a peak arrives
    const float oL = la[lp * 2], oR = la[lp * 2 + 1]; la[lp * 2] = L; la[lp * 2 + 1] = R; lp = (lp + 1) % laN;
    s[i * 2] = (float)(oL * g); s[i * 2 + 1] = (float)(oR * g);
  }
}

void FxChain::buildReverb(double secs) {
  static const int CT[8] = {1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617}, AT[4] = {556, 441, 341, 225};
  const double k = sr_ / 44100;
  for (int ch = 0; ch < 2; ch++) {
    for (int i = 0; i < 8; i++) { auto& c = cb_[ch][i]; c.b.assign((size_t)((CT[i] + ch * 23) * k), 0.f); c.p = 0; c.st = 0;
      const double t = c.b.size() / sr_; c.fb = (float)std::pow(10, -3 * t / secs); c.damp = .25f; }   // each comb dies away in `secs` (RT60)
    for (int i = 0; i < 4; i++) { auto& a = ap_[ch][i]; a.b.assign((size_t)((AT[i] + ch * 23) * k), 0.f); a.p = 0; }
  }
  revS_ = secs;
}

void FxChain::set(const FxCfg& c, bool pure) {
  c_ = c; act_ = !pure && c.active();
  if (!act_) return;
  trim_ = (float)std::pow(10, c.trim / 20); mk_ = (float)std::pow(10, c.mk / 20);
  if (c.hp) hp_.set(Biquad::HP, c.hp, .707, 0, sr_); else hp_.flat();
  lo_.set(Biquad::LOSHELF, 120, .707, c.lo, sr_); mid_.set(Biquad::PEAK, c.midF ? c.midF : 1000, 1, c.mid, sr_); hi_.set(Biquad::HISHELF, 8000, .707, c.hi, sr_);
  comp_.active = c.comp; if (c.comp) comp_.set(c.cTh, 6, c.cR, c.cA / 1000, c.cRel / 1000, sr_);
  lim_.active = c.lim; if (c.lim) lim_.set(c.limC, 0, 20, .001, .08, sr_, false);   // a limiter holds its ceiling (no make-up on top)
  dN_ = (int)std::lround(c.dly / 1000 * sr_); if (dN_ > 0 && dl_.size() != (size_t)sr_ * 2 + 2) { dl_.assign((size_t)sr_ * 2 + 2, 0.f); dp_ = 0; }
  eN_ = (int)std::lround(c.eT / 1000 * sr_); if (c.echo > 0 && ec_.size() != (size_t)sr_ * 4 + 2) { ec_.assign((size_t)sr_ * 4 + 2, 0.f); ep_ = 0; }
  if (c.rev > 0 && std::fabs(revS_ - c.revS) > .01) buildReverb(c.revS);
}

void FxChain::run(float* s, int n) {
  if (!act_) return;
  const FxCfg& c = c_;
  // gate settings (the app's worklet: 10 ms peak hold-off, 80 ms hold, 1 ms open, release as set, closed = -30 dB)
  const double gth = std::pow(10, c.gTh / 20), gdec = std::exp(-1 / (.01 * sr_)), gatk = 1 - std::exp(-1 / (.001 * sr_)), grel = 1 - std::exp(-1 / (std::max(.02, c.gRel / 1000) * sr_));
  for (int i = 0; i < n; i++) {
    float L = s[i * 2] * trim_, R = s[i * 2 + 1] * trim_;
    if (c.hp) { L = hp_.run(L, 0); R = hp_.run(R, 1); }
    L = hi_.run(mid_.run(lo_.run(L, 0), 0), 0); R = hi_.run(mid_.run(lo_.run(R, 1), 1), 1);
    if (c.gate) {
      const double m = std::max(std::fabs(L), std::fabs(R));
      gEnv_ = m > gEnv_ ? m : gEnv_ * gdec; if (gEnv_ > gth) gHold_ = .08 * sr_; else if (gHold_ > 0) gHold_--;
      const double t = gHold_ > 0 ? 1 : .03; gG_ += (t - gG_) * (t > gG_ ? gatk : grel);
      L = (float)(L * gG_); R = (float)(R * gG_);
    }
    s[i * 2] = L; s[i * 2 + 1] = R;
  }
  if (comp_.active) comp_.run(s, n);
  for (int i = 0; i < n; i++) {
    float L = s[i * 2] * mk_, R = s[i * 2 + 1] * mk_;
    if (dN_ > 0) { const size_t cap = dl_.size() / 2, rp = (dp_ + cap - dN_) % cap; dl_[dp_ * 2] = L; dl_[dp_ * 2 + 1] = R; L = dl_[rp * 2]; R = dl_[rp * 2 + 1]; dp_ = (dp_ + 1) % cap; }
    float oL = L, oR = R;
    if (c.rev > 0) {   // the room: what goes in is the channel's sound, out comes its reverb, added
      const float in = (L + R) * .5f * .015f, w = (float)(c.rev / 100 * .9);
      for (int ch = 0; ch < 2; ch++) {
        float acc = 0;
        for (auto& cm : cb_[ch]) { const float y = cm.b[cm.p]; cm.st = y * (1 - cm.damp) + cm.st * cm.damp; cm.b[cm.p] = in + cm.st * cm.fb; cm.p = (cm.p + 1) % cm.b.size(); acc += y; }
        for (auto& a : ap_[ch]) { const float bo = a.b[a.p]; a.b[a.p] = acc + bo * .5f; acc = bo - acc; a.p = (a.p + 1) % a.b.size(); }
        (ch ? oR : oL) += acc * w * 3;
      }
    }
    if (c.echo > 0) {
      const size_t cap = ec_.size() / 2, rp = (ep_ + cap - eN_) % cap; const float eL = ec_[rp * 2], eR = ec_[rp * 2 + 1], fb = (float)(c.eF / 100), snd = (float)(c.echo / 100);
      ec_[ep_ * 2] = L * snd + eL * fb; ec_[ep_ * 2 + 1] = R * snd + eR * fb; ep_ = (ep_ + 1) % cap;
      oL += eL; oR += eR;
    }
    s[i * 2] = oL; s[i * 2 + 1] = oR;
  }
  if (lim_.active) lim_.run(s, n);
}

}  // namespace rs
