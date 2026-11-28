#include "outputs.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace rs {

std::string guessFormat(const std::string& u) {
  auto ends = [&](const char* e) { const size_t n = strlen(e); return u.size() >= n && u.compare(u.size() - n, n, e) == 0; };
  if (u.rfind("rtmp", 0) == 0) return "flv";
  if (u.rfind("srt://", 0) == 0 || u.rfind("udp://", 0) == 0 || ends(".ts")) return "mpegts";
  if (ends(".mp4")) return "mp4";
  if (ends(".mkv")) return "matroska";
  if (ends(".mov")) return "mov";
  if (ends(".mxf")) return "mxf";
  if (ends(".flv")) return "flv";
  if (ends(".avi")) return "avi";
  return "";
}

void Output::setState(const std::string& s, const std::string& note) {
  bool changed;
  { std::lock_guard<std::mutex> l(stM_); changed = s != state_ || note != note_; state_ = s; note_ = note; }
  if (changed) { Json j = status(); j["type"] = "dest"; emit(j); }
}

void Output::start() { run_ = true; th_ = std::thread([this] { loop(); }); }
void Output::stop() {
  if (!th_.joinable()) return;
  // both end at the same moment: the stop time is now; pictures still being encoded (up to ~0.4 s) are waited for, sound after the
  // stop time is left out
  const int64_t at = nowUs(); stopAtUs_ = at;
  for (int i = 0; i < 40 && lastVideoUs_ < at - 40000; i++) std::this_thread::sleep_for(std::chrono::milliseconds(10));
  stopping_ = true; q_.close();
  // a stream stops at once; a recording writes what is queued first (normally almost nothing)
  if (!spec_.record) run_ = false;
  th_.join(); run_ = false;
}

void Output::beginHold() { std::lock_guard<std::mutex> l(holdM_); holding_ = true; }
void Output::prefill(const std::vector<Packet>& v) {
  for (const Packet& p : v) { feedNow(p); lastPre_[p.kind ? 1 : 0] = std::max(lastPre_[p.kind ? 1 : 0], p.us); }
}
void Output::endHold() {
  std::lock_guard<std::mutex> l(holdM_);
  for (const Packet& p : hold_) if (p.us > lastPre_[p.kind ? 1 : 0]) feedNow(p);   // what came meanwhile, without what the earlier part already had
  hold_.clear(); holding_ = false;
}
void Output::feed(const Packet& p) {
  { std::lock_guard<std::mutex> l(holdM_); if (holding_) { hold_.push_back(p); return; } }
  feedNow(p);
}
void Output::feedNow(const Packet& p) {
  if (!run_ || stopping_) return;
  if (p.kind == 0) lastVideoUs_ = std::max<int64_t>(lastVideoUs_, p.us);
  if (stopAtUs_ && p.us > stopAtUs_) return;
  if (base_ < 0) {   // start at a key picture, sound from the same moment
    if (p.kind != 0 || !p.key) return;
    base_ = p.us;
  }
  if (p.us < base_) return;
  q_.push(p);
  trimIfBehind();
}

// too much waiting (a slow line): everything before the newest key picture goes
void Output::trimIfBehind() {
  if (spec_.record) return;
  bool skipped = false; int64_t span = 0;
  q_.withLock([&](std::deque<Packet>& q) {
    if (q.size() < 2) { span = 0; return; }
    span = q.back().us - q.front().us;
    if (span <= (int64_t)spec_.maxQueueMs * 1000) return;
    size_t k = q.size();
    for (size_t i = q.size(); i-- > 1;) if (q[i].kind == 0 && q[i].key) { k = i; break; }
    if (k >= q.size() || k == 0) return;
    const int64_t kus = q[k].us;
    std::deque<Packet> keep;
    for (size_t i = 0; i < q.size(); i++) if (i >= k || (q[i].kind == 1 && q[i].us >= kus)) keep.push_back(q[i]);
    q.swap(keep); skipped = true;
    span = q.back().us - q.front().us;
  });
  queuedUs_ = span;
  if (skipped) { skips_++; LOGW("%s: the line is too slow; skipped ahead to keep it live", spec_.name.c_str()); }
}

static int interruptCb(void* p) { return ((std::atomic<bool>*)p)->load() ? 0 : 1; }   // stop when run_ goes false

bool Output::openMux(AVFormatContext** ocp, std::string* err) {
  const std::string fmt = spec_.format.empty() ? guessFormat(spec_.url) : spec_.format;
  AVFormatContext* oc = nullptr;
  int r = avformat_alloc_output_context2(&oc, nullptr, fmt.empty() ? nullptr : fmt.c_str(), spec_.url.c_str());
  if (r < 0 || !oc) { *err = "unknown output type"; return false; }
  oc->interrupt_callback.callback = interruptCb; oc->interrupt_callback.opaque = &run_;
  for (const AVCodecContext* c : {v_, a_}) {
    if (!c) continue;
    AVStream* s = avformat_new_stream(oc, nullptr);
    avcodec_parameters_from_context(s->codecpar, c);
    s->time_base = c->time_base;
    if (c->codec_type == AVMEDIA_TYPE_VIDEO) s->avg_frame_rate = c->framerate;
  }
  AVDictionary* d = nullptr;
  if (spec_.url.rfind("rtmp", 0) == 0) { av_dict_set(&d, "rw_timeout", "15000000", 0); av_dict_set(&d, "tcp_nodelay", "1", 0); }
  if (spec_.url.rfind("srt", 0) == 0) av_dict_set(&d, "timeout", "10000000", 0);
  if (!(oc->oformat->flags & AVFMT_NOFILE)) {
    r = avio_open2(&oc->pb, spec_.url.c_str(), AVIO_FLAG_WRITE, &oc->interrupt_callback, &d);
    if (r < 0) { av_dict_free(&d); *err = averr(r); avformat_free_context(oc); return false; }
  }
  av_dict_free(&d);
  AVDictionary* mo = nullptr;
  if (fmt == "mp4" || fmt == "mov") av_dict_set(&mo, "movflags", "+frag_keyframe+empty_moov+default_base_moof", 0);   // still playable if the power fails
  if (fmt == "flv") av_dict_set(&mo, "flvflags", "no_duration_filesize", 0);
  r = avformat_write_header(oc, &mo);
  av_dict_free(&mo);
  if (r < 0) { *err = averr(r); if (oc->pb && !(oc->oformat->flags & AVFMT_NOFILE)) avio_closep(&oc->pb); avformat_free_context(oc); return false; }
  *ocp = oc; return true;
}

void Output::loop() {
  setThreadPrio(Prio::Program);
  int backoff = 2;
  while (run_) {
    setState(reconnects_ ? "reconnecting" : "connecting");
    AVFormatContext* oc = nullptr; std::string err;
    if (!openMux(&oc, &err)) {
      { std::lock_guard<std::mutex> l(stM_); err_ = err; }
      if (spec_.record) { setState("error", "Can't write the file: " + err); LOGE("Recording %s: %s", spec_.url.c_str(), err.c_str()); break; }
      setState("reconnecting", "Can't connect (" + err + "); trying again in " + std::to_string(backoff) + " s");
      LOGW("%s: can't connect (%s); trying again in %d s", spec_.name.c_str(), err.c_str(), backoff);
      for (int i = 0; i < backoff * 10 && run_; i++) std::this_thread::sleep_for(std::chrono::milliseconds(100));
      backoff = std::min(30, backoff * 2);
      q_.clear(); base_ = -1;   // start fresh at the next key picture
      continue;
    }
    setState("live"); backoff = 2;
    { std::lock_guard<std::mutex> l(stM_); err_.clear(); }
    if (reconnects_) LOGI("%s: connected again", spec_.name.c_str()); else LOGI("%s: live", spec_.name.c_str());
    int64_t myBase = -1;
    bool broke = false;
    int64_t lastV = -1, lastA = -1;
    while (run_ || (spec_.record && q_.size())) {
      Packet p;
      if (!q_.pop(p, 200000)) {
        if (stopping_ && !q_.size()) break;
        continue;
      }
      AVPacket* k = av_packet_clone(p.pkt.get());
      const int si = p.kind == 0 ? 0 : (v_ ? 1 : 0);
      if (p.kind == 0 && !v_) { av_packet_free(&k); continue; }
      if (p.kind == 1 && !a_) { av_packet_free(&k); continue; }
      AVStream* st = oc->streams[si];
      // times count from the engine start; this output counts from its own first key picture, so every destination starts at 0
      if (myBase < 0) myBase = base_;
      k->stream_index = si;
      const int64_t ts = k->dts != AV_NOPTS_VALUE ? k->dts : k->pts;
      const int64_t pipeT0 = p.us - av_rescale_q(ts, p.tb, AVRational{1, 1000000});
      const int64_t sub = av_rescale_q(myBase - pipeT0, AVRational{1, 1000000}, p.tb);
      if (k->pts != AV_NOPTS_VALUE) k->pts -= sub;
      if (k->dts != AV_NOPTS_VALUE) k->dts -= sub;
      av_packet_rescale_ts(k, p.tb, st->time_base);
      int64_t& last = p.kind == 0 ? lastV : lastA;
      if (k->dts != AV_NOPTS_VALUE) { if (last >= 0 && k->dts <= last) k->dts = last + 1; if (k->pts != AV_NOPTS_VALUE && k->pts < k->dts) k->pts = k->dts; last = k->dts; }
      if (k->dts != AV_NOPTS_VALUE && k->dts < 0 && p.kind == 1) { av_packet_free(&k); continue; }
      const int sz = k->size;
      const int64_t wms = av_rescale_q(k->dts != AV_NOPTS_VALUE ? k->dts : k->pts, st->time_base, AVRational{1, 1000});
      const int r = av_interleaved_write_frame(oc, k);
      av_packet_free(&k);
      if (r >= 0) (p.kind == 0 ? wMsV_ : wMsA_) = wms;
      if (r < 0) {
        if (!run_) break;
        { std::lock_guard<std::mutex> l(stM_); err_ = averr(r); }
        LOGW("%s: the connection broke (%s); connecting again", spec_.name.c_str(), averr(r).c_str());
        broke = true; break;
      }
      bytes_ += sz; sent_++;
      const int64_t t = nowUs(); if (!kbT_) kbT_ = t;
      if (t - kbT_ >= 1000000) { kbps_ = (bytes_ - kbB_) * 8.0 / (t - kbT_) * 1000; kbB_ = bytes_; kbT_ = t; }
      // health: how much is waiting
      int64_t span = 0; q_.withLock([&](std::deque<Packet>& q) { span = q.size() > 1 ? q.back().us - q.front().us : 0; });
      queuedUs_ = span;
      const std::string h = span > 2000000 ? "bad" : span > 800000 ? "weak" : "good";
      bool ch; { std::lock_guard<std::mutex> l(stM_); ch = h != health_; health_ = h; }
      if (ch) { Json j = status(); j["type"] = "dest"; emit(j); }
    }
    if (oc) {
      if (!broke) av_write_trailer(oc);
      if (oc->pb && !(oc->oformat->flags & AVFMT_NOFILE)) avio_closep(&oc->pb);
      avformat_free_context(oc);
    }
    if (!broke) break;
    if (spec_.record) { setState("error", "The disk stopped taking the recording"); break; }
    reconnects_++; q_.clear(); base_ = -1;
    for (int i = 0; i < 10 && run_; i++) std::this_thread::sleep_for(std::chrono::milliseconds(100));
  }
  ended = true;
  setState("ended");
}

Json Output::status() {
  Json j = Json::object();
  std::lock_guard<std::mutex> l(stM_);
  j["id"] = spec_.id; j["name"] = spec_.name; j["state"] = state_; j["health"] = health_;
  if (!note_.empty()) j["note"] = note_;
  if (!err_.empty()) j["error"] = err_;
  j["kbps"] = std::round(kbps_); j["bytes"] = (int64_t)bytes_; j["queuedMs"] = (int64_t)(queuedUs_ / 1000);
  { const int64_t v = wMsV_, a = wMsA_; j["writtenMs"] = (v < 0 || a < 0) ? (int64_t)0 : std::min(v, a); }   // the picture and the sound are both in the file up to here
  j["skips"] = (int64_t)skips_; j["reconnects"] = (int64_t)reconnects_; j["record"] = spec_.record;
  return j;
}

}  // namespace rs
