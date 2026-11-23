// Revival Studio engine: NDI (network video), in and out. The NDI runtime (free from ndi.video, "NDI Tools") is loaded when present;
// without it NDI is simply not offered. Nothing from NDI is built into the engine.
#pragma once
#include <memory>
#include <string>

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

}  // namespace rs
