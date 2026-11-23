// Revival Studio engine: an input's look — framing (zoom, move, crop, rotate, soften, vignette, see-through), turning (mirror, flip, 90°)
// and colour (exposure, brightness, contrast, gamma, saturation, temperature, tint, hue, lift, gain, sharpen, LUTs). The same settings and
// the same maths as the app's own (index.html drawFramed, js/grading.js), so a look looks the same whichever does the work.
// Colour is done once per new camera picture with a 3D table (33 steps a side) built from the settings, so it costs the same whatever
// is switched on; turning and framing happen while the program is put together.
#pragma once
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include "core.hpp"

namespace rs {

struct Grade {
  bool on = false;
  double exp = 0, bri = 0, con = 0, sat = 0, gam = 0, temp = 0, tint = 0, hue = 0, lift = 0, gain = 0, sharp = 0, lutMix = 100;
  std::string lut;
  bool active() const { return on && (exp || bri || con || sat || gam || temp || tint || hue || lift || gain || sharp || (!lut.empty() && lutMix)); }
  bool colourActive() const { return on && (exp || bri || con || sat || gam || temp || tint || hue || lift || gain || (!lut.empty() && lutMix)); }
  std::string key() const;
};
struct Framing {
  double zoom = 100, zx = 1, zy = 1, px = 0, py = 0, cl = 0, cr = 0, ct = 0, cb = 0, rot = 0, blur = 0, vig = 0, alpha = 1;
  bool active() const { return zoom != 100 || zx != 1 || zy != 1 || px || py || cl || cr || ct || cb || rot || blur || vig || alpha != 1; }
};
struct Look {
  std::string orient = "normal";   // normal, mirror, flip, rot180, rot90, rot270
  Framing f;
  Grade g;
  bool fill = false;               // cover the box (true) or fit inside it (false, as the app does)
  static Look fromJson(const Json& j);
  bool plain() const { return orient == "normal" && !f.active() && !g.active(); }
};

// LUTs the app sent (built-in looks and .cube files), by id: n points a side, RGB 0..255 in the app's order (r fastest, then b, then g rows)
struct Lut3 { int n = 0; std::vector<uint8_t> rgba; };
void lutPut(const std::string& id, int n, std::vector<uint8_t> rgba);
std::shared_ptr<Lut3> lutGet(const std::string& id);

// the colour of one picture: a new 4:2:0 picture (the input's own is never changed)
class Grader {
 public:
  FrameRef apply(const FrameRef& in, const Grade& g);
 private:
  std::string key_; int lutN_ = 0; std::vector<uint16_t> table_;   // Y,U,V -> Y',U',V' (x256), 33^3
  const AVFrame* lastIn_ = nullptr; FrameRef lastOut_; std::string lastKey_;
  void build(const Grade& g, bool hd);
};

// a picture turned: mirror, flip, upside down, a quarter turn either way
FrameRef orientFrame(const AVFrame* in, const std::string& orient);

// the framed picture into the box x,y,w,h of dst (only inside the box), as the app's drawFramed does
void drawFramed(AVFrame* dst, int bx, int by, int bw, int bh, const AVFrame* src, const Framing& f, bool fill, Scaler& sc, double opacity);

void boxBlur(AVFrame* f, int x, int y, int w, int h, int radius);
void vignette(AVFrame* f, int x, int y, int w, int h, double amount);   // amount 0..100

}  // namespace rs
