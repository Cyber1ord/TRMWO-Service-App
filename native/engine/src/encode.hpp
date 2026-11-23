// Revival Studio engine: encoding once.
// The program picture is encoded ONE time (graphics card when there is one: NVIDIA, Intel Quick Sync, AMD, Mac; else x264) and the sound
// ONE time (AAC), and every destination and the recording take the same packets. A destination that needs a smaller picture (e.g. a
// weak line at 720p) gets one extra encoder at that size, shared by all destinations wanting that size. Nothing is encoded twice.
#pragma once
#include <atomic>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "audio.hpp"
#include "core.hpp"

namespace rs {

struct Packet {                    // an encoded packet and where it came from
  PacketRef pkt;
  int kind = 0;                    // 0 video, 1 audio
  AVRational tb{1, 1};
  int64_t us = 0;                  // its time on the engine clock (for queue lengths and starting outputs together)
  bool key = false;
};
using PacketSink = std::function<void(const Packet&)>;

struct VideoCfg { std::string codec = "h264"; std::string encoder; int w = 1920, h = 1080, fpsN = 30, fpsD = 1, kbps = 6000; std::string preset; };
struct AudioCfg { std::string codec = "aac"; std::string encoder; int kbps = 160; };

// which encoders work on this computer: tried once with a tiny test picture (like the helper did)
std::string bestVideoEncoder(const std::string& codec, const std::string& mode, std::string* hwName = nullptr);
std::string bestAudioEncoder(const std::string& codec);
Json encoderReport();

class VideoPipe {                  // one size of picture, one encoder, its own thread
 public:
  VideoPipe(VideoCfg c) : cfg_(std::move(c)) {}
  ~VideoPipe() { stop(); }
  bool open(std::string* err);
  void push(FrameRef f, int64_t frameNo);   // from the compositor (never waits)
  void stop();
  void subscribe(const std::string& id, PacketSink s) { std::lock_guard<std::mutex> l(subM_); subs_[id] = std::move(s); }
  void unsubscribe(const std::string& id) { std::lock_guard<std::mutex> l(subM_); subs_.erase(id); }
  size_t subscribers() { std::lock_guard<std::mutex> l(subM_); return subs_.size(); }
  const AVCodecContext* ctx() const { return c_; }
  const VideoCfg& cfg() const { return cfg_; }
  void forceKey() { forceKey_ = true; }
  std::atomic<int64_t> encoded{0}, dropped{0};
  std::atomic<double> msPerFrame{0};
  std::string encoderName() const { return c_ && c_->codec ? c_->codec->name : ""; }
  int64_t t0Us = 0;                // engine time of frame 0

 private:
  VideoCfg cfg_;
  AVCodecContext* c_ = nullptr;
  Queue<std::pair<FrameRef, int64_t>> q_{6};
  std::thread th_; std::atomic<bool> run_{false};
  std::mutex subM_; std::map<std::string, PacketSink> subs_;
  Scaler sc_;
  std::atomic<bool> forceKey_{false};
  AVPixelFormat inFmt_ = AV_PIX_FMT_YUV420P;
  void loop();
  void send(AVPacket* p);
};

class AudioPipe {                  // the program sound into AAC (or PCM/MP3 for recordings)
 public:
  AudioPipe(AudioCfg c) : cfg_(std::move(c)) {}
  ~AudioPipe() { stop(); }
  bool open(std::string* err);
  void push(const AudioChunk& c);  // from the sound mixer thread
  void stop();
  void subscribe(const std::string& id, PacketSink s) { std::lock_guard<std::mutex> l(subM_); subs_[id] = std::move(s); }
  void unsubscribe(const std::string& id) { std::lock_guard<std::mutex> l(subM_); subs_.erase(id); }
  size_t subscribers() { std::lock_guard<std::mutex> l(subM_); return subs_.size(); }
  const AVCodecContext* ctx() const { return c_; }
  const AudioCfg& cfg() const { return cfg_; }
  int64_t t0Us = 0;

 private:
  AudioCfg cfg_;
  AVCodecContext* c_ = nullptr;
  Queue<AudioChunk> q_{400};
  std::thread th_; std::atomic<bool> run_{false};
  std::mutex subM_; std::map<std::string, PacketSink> subs_;
  void loop();
};

}  // namespace rs
