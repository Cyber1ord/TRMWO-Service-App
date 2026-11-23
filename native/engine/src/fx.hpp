// Revival Studio engine: sound effects on a channel or the master — the same settings as the app's mixer (index.html FX_DEF):
// trim, low cut, low / mid / high EQ, gate, compressor (with make-up), delay, reverb, echo, limiter. Off = a straight wire.
// The filters are the same (the RBJ cookbook filters the browser uses); the compressor and limiter work like the browser's (soft knee,
// automatic make-up); the gate is the app's own; the reverb is a classic room (combs and all-passes) of the same length as the app's.
#pragma once
#include <vector>

#include "core.hpp"

namespace rs {

struct FxCfg {
  bool on = true, gate = false, comp = false, lim = false;
  double trim = 0, hp = 0, lo = 0, mid = 0, midF = 1000, hi = 0, gTh = -50, gRel = 150, cTh = -20, cR = 3, cA = 10, cRel = 200, mk = 0, dly = 0, rev = 0, revS = 1.6,
         echo = 0, eT = 350, eF = 30, limC = -1;
  bool active() const { return on && (trim || hp || lo || mid || hi || gate || comp || mk || dly || rev || echo || lim); }
  static FxCfg fromJson(const Json& j);
};

class Biquad {
 public:
  enum Kind { HP, LOSHELF, PEAK, HISHELF };
  void set(Kind k, double f, double q, double gainDb, double sr);
  void flat() { b0 = 1; b1 = b2 = a1 = a2 = 0; }
  inline float run(float x, int c) { const double y = b0 * x + z1[c]; z1[c] = b1 * x - a1 * y + z2[c]; z2[c] = b2 * x - a2 * y; return (float)y; }
 private:
  double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, z1[2] = {0, 0}, z2[2] = {0, 0};
};

class Dyn {   // compressor / limiter like the browser's DynamicsCompressorNode (6 ms look-ahead, soft knee, automatic make-up)
 public:
  void set(double thDb, double kneeDb, double ratio, double attackS, double releaseS, double sr, bool autoMakeup = true);
  void run(float* s, int n);
  bool active = false;
 private:
  double th = 0, knee = 0, ratio = 1, att = 0, rel = 0, env = 0, makeup = 1; std::vector<float> la; size_t lp = 0; int laN = 288;
  double curve(double inDb) const;
};

class FxChain {
 public:
  void set(const FxCfg& c, bool pure);
  void run(float* s, int frames);   // stereo interleaved, in place
  bool active() const { return act_; }
 private:
  FxCfg c_; bool act_ = false; double sr_ = 48000;
  Biquad hp_, lo_, mid_, hi_;
  Dyn comp_, lim_;
  float trim_ = 1, mk_ = 1;
  // gate (the app's worklet)
  double gEnv_ = 0, gG_ = 1, gHold_ = 0;
  // delay, echo
  std::vector<float> dl_; size_t dp_ = 0; int dN_ = 0;
  std::vector<float> ec_; size_t ep_ = 0; int eN_ = 0;
  // reverb: 8 combs + 4 all-passes per side
  struct Comb { std::vector<float> b; size_t p = 0; float fb = .84f, damp = .2f, st = 0; };
  struct AP { std::vector<float> b; size_t p = 0; };
  Comb cb_[2][8]; AP ap_[2][4]; double revS_ = -1;
  void buildReverb(double secs);
};

}  // namespace rs
