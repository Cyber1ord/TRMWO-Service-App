// Revival Studio engine: the program picture.
// A thread ticks at the program rate (30 fps etc.) on the engine clock. Each tick it builds the program from the newest picture of each
// input: the main input full-screen (fitted, black bars if the shape differs), boxes on top (picture-in-picture, side by side…), then the
// overlays the app drew (verses, lyrics, lower thirds, logos), then the fade or cut between two looks. The finished picture goes to the
// encoder, NDI and the preview. Everything is 4:2:0 YUV, as the encoder wants, so nothing is converted twice.
#pragma once
#include <atomic>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "core.hpp"
#include "inputs.hpp"
#include "look.hpp"

namespace rs {

struct Box {                       // a picture in the program, all in parts of the program (0..1)
  std::string input;
  double x = 0, y = 0, w = 1, h = 1;
  double cx = 0, cy = 0, cw = 1, ch = 1;   // crop of the input
  double opacity = 1;
  bool fit = true;                 // keep the input's shape inside the box (bars) instead of stretching
};
struct Scene {                     // a look: boxes from bottom to top (the first is usually the full-screen camera)
  std::vector<Box> boxes;
  static Scene fromJson(const Json& j);
  Json toJson() const;
};

struct Overlay {                   // a picture the app drew, at program size, with its own see-through (alpha)
  FrameRef yuva;                   // YUVA 4:2:0
  int bx0 = 0, by0 = 0, bx1 = 0, by1 = 0;   // where it isn't fully see-through (only that part is blended)
  int z = 0;
  double opacity = 0, target = 0;  // shown amount now and where it is going (fades)
  double fadeMs = 0;
};

class Compositor {
 public:
  using Sink = std::function<void(FrameRef, int64_t pts)>;   // pts counted in frames from the start
  Compositor(std::function<VideoInput*(const std::string&)> findInput) : find_(std::move(findInput)) {}
  ~Compositor() { stop(); }
  void configure(int w, int h, int fpsN, int fpsD);
  void start(int64_t t0Us);
  void stop();
  int width() const { return W_; }
  int height() const { return H_; }
  int fpsN() const { return fN_; }
  int fpsD() const { return fD_; }
  void addSink(const std::string& name, Sink s);
  void removeSink(const std::string& name);

  // looks and transitions
  void setProgram(const Scene& s);                                 // a cut
  void transition(const Scene& to, const std::string& kind, int ms);   // "fade" (mix) or "cut"; others fall back to a fade
  void setPreview(const Scene& s) { std::lock_guard<std::mutex> l(m_); preview_ = s; }
  Scene program() { std::lock_guard<std::mutex> l(m_); return prog_; }
  Scene preview() { std::lock_guard<std::mutex> l(m_); return preview_; }
  bool inTransition() { std::lock_guard<std::mutex> l(m_); return trKind_ != 0; }
  void fadeToBlack(bool on, int ms);

  // overlays from the app: straight-alpha RGBA, a rectangle of a W x H picture (the app's canvas size; scaled if it differs)
  bool overlayPut(const std::string& id, int x, int y, int w, int h, int fullW, int fullH, const uint8_t* rgba, size_t n);
  void overlayShow(const std::string& id, bool on, int fadeMs, int z);
  void overlayClear(const std::string& id);
  void overlayClearAll();

  // a small copy of a look (for the multiview); null when nothing to show
  FrameRef renderScene(const Scene& s, int w, int h, bool withOverlays);

  Json stats();
  std::atomic<int64_t> frames{0}, late{0};
  std::atomic<double> msPerFrame{0};

 private:
  std::function<VideoInput*(const std::string&)> find_;
  std::mutex m_;
  int W_ = 1920, H_ = 1080, fN_ = 30, fD_ = 1;
  Scene prog_, preview_, from_;
  int trKind_ = 0; int64_t trStart_ = 0; int trMs_ = 0;   // 0 none, 1 fade
  double ftb_ = 0, ftbTarget_ = 0; int ftbMs_ = 300;
  std::map<std::string, Overlay> ov_;
  std::mutex ovM_;
  std::map<std::string, Sink> sinks_;
  std::mutex sinkM_;
  std::thread th_; std::atomic<bool> run_{false}; int64_t t0_ = 0;
  std::map<std::string, std::unique_ptr<Scaler>> scalers_;   // per box position and input, reused every frame
  std::map<std::string, std::unique_ptr<Scaler>> ovScalers_;
  std::map<std::string, std::unique_ptr<Grader>> graders_;
  struct Oriented { std::string orient; FrameRef f; };
  std::map<std::string, std::pair<const AVFrame*, Oriented>> oriented_;
  void loop();
  void drawScene(const Scene& s, AVFrame* dst, const std::string& tag);
  void drawOverlays(AVFrame* dst, double scaleX, double scaleY);
};

void fillBlack(AVFrame* f);
void blendFrames(AVFrame* dst, const AVFrame* top, double a);   // dst = dst*(1-a) + top*a

}  // namespace rs
