// Revival Studio engine: sound.
// Every sound input (the mixer's USB, a camera's sound, NDI, a file) fills its own buffer at its own clock. The mixer thread takes exactly
// 48 000 samples a second by the engine's clock from each buffer, stretching or squeezing each input very slightly (at most 0.1 %, not
// audible) so its buffer stays at the same fill: that is the clock lock that keeps sound and picture together for hours. A gap in an input
// (the USB missing a moment) is covered by repeating the last few milliseconds softly instead of a click. Then each input's volume, mute
// and delay, the master volume and a limiter (never over -1 dBFS), and the meters.
#pragma once
#include <atomic>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "core.hpp"
#include "fx.hpp"
struct SwrContext;

namespace rs {

constexpr int SR = 48000;      // the engine's sound rate
constexpr int CHUNK = 480;     // 10 ms per mixer step

struct AudioChunk {            // 10 ms of the final mix, stereo interleaved, pts counted in samples from the start
  int64_t pts = 0;
  std::vector<float> s;        // CHUNK * 2
};

class AudioSource {
 public:
  explicit AudioSource(std::string id, std::string name) : id_(std::move(id)), name_(std::move(name)) {}
  const std::string& id() const { return id_; }
  const std::string& name() const { return name_; }
  // from the capture thread: stereo interleaved float at 48 kHz (converted before)
  void write(const float* s, int frames);
  // from the mixer: `frames` samples at the locked rate into out (stereo), added with this input's volume. Returns false when silent/absent.
  bool readMix(float* out, int frames, float masterLin);
  void setFx(const FxCfg& c, bool pure);

  // settings (any thread)
  std::atomic<float> gainDb{0}, pan{0};
  std::atomic<bool> mute{false}, toProgram{true};
  std::atomic<int> delayMs{0};
  // meters (after volume), and health
  std::atomic<float> peakL{0}, peakR{0}, rmsL{0}, rmsR{0};
  std::atomic<int> covers{0}, ppm{0}, driftPpm{0}, fillMs{0};
  std::atomic<bool> live{false};

 private:
  std::string id_, name_;
  std::mutex m_;
  std::vector<float> buf_;     // ring buffer, stereo
  size_t rd_ = 0, wr_ = 0, n_ = 0;   // n_ = frames held
  double pos_ = 0, step_ = 1, I_ = 0;
  double fillSum_ = 0; int fillN_ = 0;
  int64_t written_ = 0, rateW0_ = 0, rateT0_ = 0; std::vector<double> rates_; double drift_ = 0;
  int64_t lastAdj_ = 0, lastWrite_ = 0;
  bool started_ = false;
  float lastL_[CHUNK], lastR_[CHUNK];
  int coverRun_ = 0;
  float pL_ = 0, pR_ = 0, rL_ = 0, rR_ = 0;
  int meterN_ = 0;
  float fade_ = 1;
  FxChain fx_;
  std::vector<float> tmp_;
  int targetFrames() const { return SR * 50 / 1000 + SR * delayMs.load() / 1000; }   // 50 ms of room + the chosen delay
  float at(size_t i, int ch) const { return buf_[((rd_ + i) % (buf_.size() / 2)) * 2 + ch]; }
};

class AudioMixer {
 public:
  using Sink = std::function<void(const AudioChunk&)>;
  ~AudioMixer() { stop(); }
  std::shared_ptr<AudioSource> add(const std::string& id, const std::string& name);
  void remove(const std::string& id);
  std::shared_ptr<AudioSource> get(const std::string& id);
  std::vector<std::shared_ptr<AudioSource>> list();
  void start(int64_t t0Us);          // t0: the engine time that is sample 0
  void stop();
  void setSink(Sink s) { std::lock_guard<std::mutex> l(sinkM_); sink_ = std::move(s); }
  std::atomic<float> masterDb{0};
  std::atomic<bool> limiter{true};
  std::atomic<float> ceilingDb{-1};
  std::atomic<float> mPeakL{0}, mPeakR{0}, gr{0};   // master meters, limiter reduction in dB
  int64_t samplesOut() const { return out_; }
  Json meters();
  void setFx(const FxCfg& c, bool pure);

 private:
  std::mutex m_, sinkM_;
  std::map<std::string, std::shared_ptr<AudioSource>> src_;
  std::thread th_;
  std::atomic<bool> run_{false};
  int64_t t0_ = 0;
  std::atomic<int64_t> out_{0};
  Sink sink_;
  float env_ = 1;                     // limiter gain
  std::mutex fxM_; FxChain mfx_;
  void loop();
};

// captures sound from a device or address with the FFmpeg libraries and writes it into an AudioSource
class AudioCapture {
 public:
  AudioCapture(std::shared_ptr<AudioSource> dst, std::string format, std::string url, std::map<std::string, std::string> opts)
      : dst_(std::move(dst)), fmt_(std::move(format)), url_(std::move(url)), opts_(std::move(opts)) {}
  ~AudioCapture() { stop(); }
  void start();
  void stop();
  std::string error() { std::lock_guard<std::mutex> l(m_); return err_; }
  std::atomic<bool> running{false};

 private:
  std::shared_ptr<AudioSource> dst_;
  std::string fmt_, url_; std::map<std::string, std::string> opts_;
  std::thread th_; std::atomic<bool> stop_{false};
  std::mutex m_; std::string err_;
  int way_ = 0;   // which way of opening a Windows sound device worked last (see audio.cpp)
  void loop();
};

// turns any decoded sound into 48 kHz stereo float for an AudioSource
class Resampler {
 public:
  ~Resampler();
  // returns frames written into out (resized as needed)
  int run(const AVFrame* in, std::vector<float>& out);

 private:
  ::SwrContext* c_ = nullptr;
  int inRate_ = 0, inFmt_ = -1; uint64_t inLayoutKey_ = 0;
};

}  // namespace rs
