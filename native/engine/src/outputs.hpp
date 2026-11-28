// Revival Studio engine: where the encoded stream goes. Each destination (YouTube, Facebook, a recording file, SRT…) has its own thread and
// its own queue of packets, so one slow or broken destination never holds up the others or the program.
//  - A destination starts at a key picture, so viewers get a clean start.
//  - When its line is too slow and more than ~3 s waits in its queue, it skips ahead to the newest key picture (a jump for viewers on
//    that platform only, instead of the delay growing until the platform drops the stream).
//  - When the connection breaks it connects again by itself (2, 4, 8 … up to 30 s), starting at the next key picture.
//  - Recordings never skip: they get a big queue; if the disk is that slow it is reported.
#pragma once
#include <atomic>
#include <memory>
#include <mutex>
#include <string>
#include <thread>

#include "encode.hpp"

namespace rs {

struct OutputSpec {
  std::string id, name, url;        // rtmp(s)://…/key, srt://…, or a file path
  std::string format;               // flv, mpegts, mp4, matroska, mov … (empty: from the address)
  bool record = false;              // a file: never skips, finishes the file properly on stop
  int maxQueueMs = 3000;
};

class Output {
 public:
  Output(OutputSpec s, const AVCodecContext* v, const AVCodecContext* a) : spec_(std::move(s)), v_(v), a_(a) {}
  ~Output() { stop(); }
  void start();
  void stop();                      // finishes what is queued (recordings: closes the file properly)
  void feed(const Packet& p);       // from the encoder threads; never waits
  // starting with what happened before (Mark: the last 30 s): new packets are held while the earlier ones go in first
  void beginHold();
  void prefill(const std::vector<Packet>& before);
  void endHold();
  Json status();
  const OutputSpec& spec() const { return spec_; }
  std::atomic<bool> ended{false};

 private:
  OutputSpec spec_;
  const AVCodecContext *v_, *a_;
  Queue<Packet> q_{0};
  std::thread th_; std::atomic<bool> run_{false}, stopping_{false};
  std::mutex stM_;
  std::string state_ = "starting", health_ = "good", note_, err_;
  std::atomic<int64_t> bytes_{0}, sent_{0}, skips_{0}, reconnects_{0};
  std::atomic<int64_t> queuedUs_{0};
  std::atomic<int64_t> wMsV_{-1}, wMsA_{-1};   // how far (ms from the start of this output) the picture and the sound have been handed to the file
  double kbps_ = 0; int64_t kbT_ = 0, kbB_ = 0;
  std::atomic<int64_t> base_{-1};
  std::atomic<int64_t> stopAtUs_{0}, lastVideoUs_{0};
  std::mutex holdM_; bool holding_ = false; std::vector<Packet> hold_; int64_t lastPre_[2] = {-1, -1};
  void feedNow(const Packet& p);   // engine time (us) that is 0 in this output
  void loop();
  void setState(const std::string& s, const std::string& note = "");
  bool openMux(AVFormatContext** oc, std::string* err);
  void trimIfBehind();
};

std::string guessFormat(const std::string& url);

}  // namespace rs
