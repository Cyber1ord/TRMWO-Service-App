// Revival Studio engine: picture inputs.
// Each input runs on its own thread: it opens the camera (or file, stream address, NDI source, test pattern), decodes, and keeps only the
// newest picture as 4:2:0 YUV. The compositor takes the newest picture when it needs one, so a slow or stuck input never holds up the
// program: it just shows its last picture (and is reported as frozen). A camera that is unplugged is tried again every 2 seconds.
// Sound in the same input goes into the sound mixer under the same id.
#pragma once
#include <atomic>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>

#include "audio.hpp"
#include "core.hpp"
#include "look.hpp"

namespace rs {

struct InputSpec {
  std::string id, name;
  std::string kind;        // "device" (camera or capture card), "url" (file, rtmp/srt/rtsp/http), "lavfi" (test), "image", "color", "ndi",
                           // "listen" (the phone: the engine waits at an rtmp address and the phone sends to it)
  std::string format;      // FFmpeg input format: dshow, avfoundation, v4l2, lavfi … (empty: guess)
  std::string url;         // the address or device name (e.g. "video=HD Pro Webcam C920")
  std::map<std::string, std::string> opts;   // video_size, framerate, pixel_format, rtbufsize …
  bool loop = false;       // files: start again at the end
  bool audio = true;       // use the input's sound
  bool realtime = false;   // read files at their own speed (true for files and tests)
  std::string color;       // kind "color": #rrggbb
};

class VideoInput {
 public:
  VideoInput(InputSpec s, AudioMixer* mix) : spec_(std::move(s)), mix_(mix) {}
  virtual ~VideoInput() { stop(); }
  virtual void start();
  virtual void stop();
  const InputSpec& spec() const { return spec_; }
  // the newest picture (shared, never changed after it is made); null before the first
  FrameRef latest(int64_t* atUs = nullptr) { std::lock_guard<std::mutex> l(m_); if (atUs) *atUs = at_; return frame_; }
  Json status();
  Look look() { std::lock_guard<std::mutex> l(m_); return look_; }
  void setLook(const Look& k) { std::lock_guard<std::mutex> l(m_); look_ = k; }
  std::atomic<int> w{0}, h{0};
  std::atomic<double> fps{0};
  std::atomic<bool> connected{false};
  std::atomic<int64_t> frames{0}, drops{0};
  // "listen" inputs: 0 not a listener, 1 waiting for the phone, 2 receiving, 3 refused a wrong key
  std::atomic<int> listenState{0};
  std::atomic<int64_t> lastRefusedMs{0};   // when (computer clock, ms) a wrong key was last refused

 protected:
  InputSpec spec_;
  AudioMixer* mix_;
  std::thread th_;
  std::atomic<bool> stop_{false};
  std::mutex m_;
  FrameRef frame_;
  int64_t at_ = 0;
  std::string err_;
  Look look_;
  void publish(FrameRef f);
  void setError(const std::string& e) { std::lock_guard<std::mutex> l(m_); err_ = e; }
  virtual void loop();
 private:
  int64_t fpsT0_ = 0, fpsN_ = 0;
};

// an input whose pictures come from the app (JPEG over the control line): phone cameras, browser sources, anything the engine can't open
class PageInput : public VideoInput {
 public:
  using VideoInput::VideoInput;
  ~PageInput() override;
  void start() override { connected = false; }
  void stop() override {}
  bool putJpeg(const uint8_t* d, size_t n);
 private:
  AVCodecContext* dec_ = nullptr;
  Scaler sc_;
};

std::unique_ptr<VideoInput> makeInput(const InputSpec& s, AudioMixer* mix);
InputSpec specFromJson(const Json& j);
// the cameras, capture cards and sound devices this computer has (by the FFmpeg device libraries)
Json listDevices();

}  // namespace rs
