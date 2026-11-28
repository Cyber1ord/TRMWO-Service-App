// Revival Studio engine: the control line to the helper (one local TCP connection).
// Each message: 4 bytes length (little endian, counts kind + body), 1 byte kind, then the body.
//   kind 0: JSON text (commands from the app, events from the engine)
//   kind 1: an overlay picture from the app: u32 header length, JSON header {layer,x,y,w,h,W,H}, then RGBA (w*h*4, straight alpha)
//   kind 2: a preview picture from the engine: u32 header length, JSON header {src,w,h}, then a JPEG
//   kind 3: a picture for a "page" input from the app (sources only the app has): u32 header length, JSON header {input}, then a JPEG
//   kind 4: sound from the app (its own videos, songs and sound effects): u32 header length, JSON header {id,rate}, then stereo float32 (little endian) at 48000 Hz
#pragma once
#include <cstdint>
#include <functional>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace rs {

enum MsgKind : uint8_t { MSG_JSON = 0, MSG_OVERLAY = 1, MSG_PREVIEW = 2, MSG_FRAME = 3, MSG_PCM = 4 };

class Control {
 public:
  using OnMsg = std::function<void(uint8_t kind, const std::vector<uint8_t>& body)>;
  ~Control();
  // listens on 127.0.0.1 only; port 0 picks a free port. Returns the port, or -1.
  int listen(int port);
  // accepts one connection at a time and reads messages until it closes; calls onConnect/onClose around it
  void serve(OnMsg onMsg, std::function<void()> onConnect, std::function<void()> onClose);
  bool send(uint8_t kind, const void* data, size_t n);
  bool sendText(const std::string& s) { return send(MSG_JSON, s.data(), s.size()); }
  bool sendWithHeader(uint8_t kind, const std::string& header, const void* data, size_t n);
  void stop();
  bool connected() const { return client_ >= 0; }

 private:
  intptr_t server_ = -1;
  volatile intptr_t client_ = -1;
  std::mutex sendM_;
  bool stop_ = false;
  bool readAll(intptr_t s, void* b, size_t n);
};

void netInit();

}  // namespace rs
