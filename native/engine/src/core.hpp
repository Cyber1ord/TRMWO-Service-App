// Revival Studio engine: shared pieces (clock, frames, packets, queues, log).
#pragma once
extern "C" {
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/frame.h>
#include <libavutil/imgutils.h>
#include <libswscale/swscale.h>
}
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdarg>
#include <deque>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <thread>

#include "json.hpp"

namespace rs {

// ---------- time: one clock for picture and sound (microseconds since the engine started) ----------
extern std::atomic<int64_t> testClockUs;   // tests only: a made-up clock (when not 0)
inline int64_t nowUs() {
  if (const int64_t tc = testClockUs.load(std::memory_order_relaxed)) return tc;
  static const auto t0 = std::chrono::steady_clock::now();
  return std::chrono::duration_cast<std::chrono::microseconds>(std::chrono::steady_clock::now() - t0).count();
}
inline void sleepUntilUs(int64_t t) {
  int64_t d = t - nowUs();
  if (d > 0) std::this_thread::sleep_for(std::chrono::microseconds(d));
}

// ---------- log and events to the app ----------
// The engine sends everything the app should know as JSON events (see Engine::emit). The log goes the same way, and to stderr.
using EmitFn = std::function<void(const Json&)>;
void setEmitter(EmitFn f);
void emit(const Json& j);
void logf(const char* level, const char* fmt, ...);
#define LOGI(...) ::rs::logf("info", __VA_ARGS__)
#define LOGW(...) ::rs::logf("warn", __VA_ARGS__)
#define LOGE(...) ::rs::logf("error", __VA_ARGS__)
std::string averr(int e);
// FFmpeg's log goes through one engine callback (it forwards every line to FFmpeg's own log as before). It also notes, for the thread
// that is listening, that a caller named the wrong stream key or app: FFmpeg only warns about that, so the phone input checks the flag.
void installFfmpegLog();
inline bool& rtmpWrongKey() { static thread_local bool b = false; return b; }

// ---------- frames and packets ----------
struct FrameDel { void operator()(AVFrame* f) const { av_frame_free(&f); } };
using FramePtr = std::unique_ptr<AVFrame, FrameDel>;
using FrameRef = std::shared_ptr<AVFrame>;   // a picture shared between threads (never written after it is shared)
inline FrameRef shareFrame(AVFrame* f) { return FrameRef(f, [](AVFrame* x) { av_frame_free(&x); }); }
FrameRef newVideoFrame(int w, int h, AVPixelFormat fmt = AV_PIX_FMT_YUV420P);

struct PacketDel { void operator()(AVPacket* p) const { av_packet_free(&p); } };
using PacketRef = std::shared_ptr<AVPacket>;  // an encoded packet, shared by every destination
inline PacketRef sharePacket(AVPacket* p) { return PacketRef(p, [](AVPacket* x) { av_packet_free(&x); }); }

// ---------- a queue between threads ----------
template <class T>
class Queue {
 public:
  explicit Queue(size_t max = 0) : max_(max) {}
  // false when full (the caller decides what to drop)
  bool push(T v) {
    std::lock_guard<std::mutex> l(m_);
    if (closed_ || (max_ && q_.size() >= max_)) return false;
    q_.push_back(std::move(v)); cv_.notify_one(); return true;
  }
  void pushDropOldest(T v) {
    std::lock_guard<std::mutex> l(m_);
    if (closed_) return;
    if (max_ && q_.size() >= max_) q_.pop_front();
    q_.push_back(std::move(v)); cv_.notify_one();
  }
  // waits up to `us`; false on timeout or when closed and empty
  bool pop(T& out, int64_t us) {
    std::unique_lock<std::mutex> l(m_);
    if (!cv_.wait_for(l, std::chrono::microseconds(us), [&] { return !q_.empty() || closed_; })) return false;
    if (q_.empty()) return false;
    out = std::move(q_.front()); q_.pop_front(); return true;
  }
  bool tryPop(T& out) { std::lock_guard<std::mutex> l(m_); if (q_.empty()) return false; out = std::move(q_.front()); q_.pop_front(); return true; }
  size_t size() { std::lock_guard<std::mutex> l(m_); return q_.size(); }
  void close() { std::lock_guard<std::mutex> l(m_); closed_ = true; cv_.notify_all(); }
  void clear() { std::lock_guard<std::mutex> l(m_); q_.clear(); }
  template <class F> void withLock(F f) { std::lock_guard<std::mutex> l(m_); f(q_); }

 private:
  std::mutex m_; std::condition_variable cv_; std::deque<T> q_; size_t max_; bool closed_ = false;
};

// ---------- a picture converter that remembers its setup ----------
class Scaler {
 public:
  ~Scaler() { if (c_) sws_freeContext(c_); }
  // converts src into dst (both already allocated); rebuilds itself when sizes or formats change
  bool run(const AVFrame* src, AVFrame* dst, int flags = SWS_BILINEAR);
  // converts the part of src given by the crop (0..1 of the picture) into the rectangle dx,dy,dw,dh of dst
  bool runInto(const AVFrame* src, double cx, double cy, double cw, double ch, AVFrame* dst, int dx, int dy, int dw, int dh, int flags = SWS_BILINEAR);

 private:
  SwsContext* c_ = nullptr; int sw_ = 0, sh_ = 0, sf_ = -1, dw_ = 0, dh_ = 0, df_ = -1, fl_ = 0;
  bool setup(int sw, int sh, int sf, int dw, int dh, int df, int flags);
};

std::string fourccName(uint32_t f);
void fillBlackFrame(AVFrame* f);
// thread priority: sound first (it can't wait), then the program, then encoders and previews (they can be a moment late)
enum class Prio { Sound, Program, Background };
void setThreadPrio(Prio p);   // 4:2:0 black (16,128,128)
inline double clampd(double v, double a, double b) { return v < a ? a : v > b ? b : v; }

}  // namespace rs
