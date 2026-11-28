// Revival Studio engine: NDI (network video), in and out. The NDI runtime (free from ndi.video, "NDI Tools") is loaded when present;
// without it NDI is simply not offered. Nothing from NDI is built into the engine.
#pragma once
#include <atomic>
#include <condition_variable>
#include <deque>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <thread>

#include "inputs.hpp"

namespace rs {

bool ndiAvailable(std::string* why = nullptr);
Json ndiSources(int waitMs);
std::unique_ptr<VideoInput> makeNdiInput(const InputSpec& s, AudioMixer* mix);

// sends the program (picture and sound) as an NDI source on the network
class NdiSender {
 public:
  explicit NdiSender(const std::string& name);
  ~NdiSender();
  bool ok() const { return send_ != nullptr; }
  void video(const AVFrame* yuv420, int fpsN, int fpsD);
  void audio(const float* stereo, int frames);
 private:
  void* send_ = nullptr;
  FrameRef uyvy_;
  Scaler sc_;
  std::vector<float> planar_;
};

// Where NDI output really goes. The engine uses the NDI runtime; the tests put a made-up (and slow) one here.
struct NdiBackend {
  std::function<void(const AVFrame*, int fpsN, int fpsD)> video;
  std::function<void(const float* stereo, int frames)> audio;
};
// the real NDI sender as a backend; empty video/audio and `err` filled in when the NDI runtime is missing or won't start
NdiBackend makeNdiBackend(const std::string& name, std::string* err);

// The program's picture and sound on their way to NDI. The program and sound threads only hand over (a quick push, never a wait):
// the picture goes on its own thread (newest picture only; a slow NDI drops pictures, never holds the program), the sound on another.
class NdiOut {
 public:
  explicit NdiOut(NdiBackend b);
  ~NdiOut();
  void pushVideo(const FrameRef& f, int fpsN, int fpsD);
  void pushAudio(const float* stereo, int frames);
  bool threadsRunning() const { return vTh_.joinable() || aTh_.joinable(); }
  std::atomic<int64_t> vSent{0}, vDropped{0}, aSent{0}, aDropped{0};
  std::atomic<int> w{0}, h{0};

 private:
  NdiBackend b_;
  std::atomic<bool> stop_{false};
  std::mutex vm_; std::condition_variable vcv_; FrameRef vPend_; int fN_ = 30, fD_ = 1;
  std::mutex am_; std::condition_variable acv_; std::deque<std::vector<float>> aq_;
  std::thread vTh_, aTh_;
  bool said_ = false, blk_ = false;   // video thread only
  void vLoop();
  void aLoop();
};

}  // namespace rs
