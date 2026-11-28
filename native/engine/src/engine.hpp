// Revival Studio engine: everything together, and the commands from the app.
#pragma once
#include <deque>
#include <map>
#include <memory>
#include <mutex>
#include <string>

#include "audio.hpp"
#include "compositor.hpp"
#include "encode.hpp"
#include "inputs.hpp"
#include "ndi.hpp"
#include "net.hpp"
#include "outputs.hpp"

namespace rs {

constexpr const char* ENGINE_VERSION = "0.1.0";

class Engine {
 public:
  Engine();
  ~Engine();
  int run(int port, const std::string& token, bool exitWhenAlone, const std::string& stateFile = "");
  // one command (also used by the tests without a connection); returns the reply
  Json command(const Json& c);
  void overlayBinary(const std::vector<uint8_t>& body);
  void frameBinary(const std::vector<uint8_t>& body);
  void pcmBinary(const std::vector<uint8_t>& body);   // sound from the app: [u32 header length][{id,rate}][stereo float32]
  // where the screen pictures go (the control line when unset). Tests put their own here to count the pictures.
  using ScreenSend = std::function<bool(const std::string& header, const uint8_t* jpeg, size_t n)>;
  // tests only: send NDI to this made-up backend instead of the NDI runtime
  void setNdiBackendForTest(NdiBackend b) { std::lock_guard<std::mutex> l(ndiM_); ndiTest_ = true; ndiTestB_ = std::move(b); }
  bool ndiThreadsRunning() { std::lock_guard<std::mutex> l(ndiM_); return ndi_ && ndi_->threadsRunning(); }
  void setScreenSend(ScreenSend s) { std::lock_guard<std::mutex> l(scM_); scSend_ = std::move(s); }

 private:
  int64_t t0_;
  Control ctl_;
  std::string token_; bool authed_ = false;
  AudioMixer mix_;
  std::mutex inM_;
  std::map<std::string, std::unique_ptr<VideoInput>> inputs_;
  std::map<std::string, std::unique_ptr<AudioCapture>> sounds_;
  Compositor comp_;
  std::mutex pipeM_;
  std::map<std::string, std::shared_ptr<VideoPipe>> vpipes_;   // key: codec:encoder:w x h:kbps
  std::map<std::string, std::shared_ptr<AudioPipe>> apipes_;   // key: codec:kbps
  std::map<std::string, std::shared_ptr<Output>> outs_;
  std::map<std::string, std::pair<std::string, std::string>> outPipes_;   // output id -> (video pipe key, audio pipe key)
  Json streamCfg_ = Json::object();
  std::string hwName_;
  // NDI out: the program and sound threads only look at ndiOn_ (and hand over); the sending is on NdiOut's own threads
  std::shared_ptr<NdiOut> ndi_;
  std::mutex ndiM_;
  std::atomic<bool> ndiOn_{false};
  std::string ndiName_, ndiError_;
  bool ndiTest_ = false; NdiBackend ndiTestB_;
  Json ndiStatus();
  // preview pictures for the app
  std::thread prevTh_; std::atomic<bool> prevRun_{false}; Json prevCfg_; std::mutex prevM_;
  std::thread statTh_; std::atomic<bool> statRun_{false};
  std::atomic<int64_t> lastSeen_{0};
  // Mark: the program of the last seconds, already encoded, kept so a recording can start before the click
  std::mutex prM_; std::deque<Packet> pr_; int prSecs_ = 0, prW_ = 0, prH_ = 0; std::string prV_, prA_;
  Json prerollSet(bool on, int secs);

  VideoInput* findInput(const std::string& id);
  std::shared_ptr<VideoPipe> videoPipe(const VideoCfg& c, std::string* key, std::string* err);
  std::shared_ptr<AudioPipe> audioPipe(const AudioCfg& c, std::string* key, std::string* err);
  Json startOutput(const Json& o, bool record);
  void stopOutput(const std::string& id);
  void dropUnusedPipes();
  void previewLoop();
  // full-size pictures for the app's screen windows ("screen.set"): the program as it goes out, or one input with its look
  struct ScreenFeed { std::string id; int w = 0, h = 0, fps = 30, q = 4; };
  std::mutex scM_; std::vector<ScreenFeed> scCfg_; ScreenSend scSend_; Json scStats_ = Json::array();
  std::mutex scFrameM_; FrameRef scLatest_; int64_t scLatestN_ = 0;
  std::thread scTh_; std::atomic<bool> scRun_{false};
  Json screenSet(const Json& c);
  void screenLoop();
  void statsLoop();
  void encodeLoad();
  std::map<std::string, int> slowSecs_;
  Json status();
};

}  // namespace rs
