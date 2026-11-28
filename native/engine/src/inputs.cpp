#include "inputs.hpp"

extern "C" {
#include <libavdevice/avdevice.h>
#include <libavutil/parseutils.h>
}
#include <cstring>
#include <regex>
#include <sstream>

#include "ndi.hpp"

namespace rs {

static int interruptCb(void* p) { return ((std::atomic<bool>*)p)->load() ? 1 : 0; }

// A listening input: one attempt (wait for a caller, the handshake, the first look at the stream) may last at most kListenCapUs, so a caller
// that connects and says nothing can't hold the port; once pictures flow, 5 s without a packet means the phone is gone.
struct ListenGuard {
  std::atomic<bool>* stop; std::atomic<int64_t> deadlineUs{0}, lastPacketUs{0}; std::atomic<bool> capped{false};
};
static const int64_t kListenCapUs = 15 * 1000000, kListenQuietUs = 5 * 1000000;
static int listenInterruptCb(void* p) {
  auto* g = (ListenGuard*)p;
  if (g->stop->load()) return 1;
  const int64_t now = nowUs(), dl = g->deadlineUs.load(), lp = g->lastPacketUs.load();
  if (dl && now > dl) { g->capped = true; return 1; }
  if (lp && now - lp > kListenQuietUs) { g->capped = true; return 1; }
  return 0;
}

InputSpec specFromJson(const Json& j) {
  InputSpec s;
  s.id = j["id"].str(); s.name = j["name"].str(s.id); s.kind = j["kind"].str("device");
  s.format = j["format"].str(); s.url = j["url"].str(); s.loop = j["loop"].boolean(false); s.audio = j["audio"].boolean(true);
  s.color = j["color"].str("#000000");
  if (s.kind == "listen") s.audio = j["audio"].boolean(false);   // the phone's sound is off unless asked for
  for (auto& kv : j["opts"].fields()) s.opts[kv.first] = kv.second.isStr() ? kv.second.str() : kv.second.dump();
  if (s.kind == "device" && s.format.empty()) {
#ifdef _WIN32
    s.format = "dshow";
#elif defined(__APPLE__)
    s.format = "avfoundation";
#else
    s.format = "v4l2";
#endif
  }
  if (s.kind == "lavfi") s.format = "lavfi";
  s.realtime = s.kind == "lavfi" || (s.kind == "url" && j["realtime"].boolean(!(s.url.rfind("rtmp", 0) == 0 || s.url.rfind("srt", 0) == 0 || s.url.rfind("rtsp", 0) == 0 || s.url.rfind("udp", 0) == 0)));
  if (s.kind == "device") {
    if (s.format == "dshow" && !s.opts.count("rtbufsize")) s.opts["rtbufsize"] = "200M";   // dshow drops pictures with its small default buffer
    if (s.format == "avfoundation" && !s.opts.count("framerate")) s.opts["framerate"] = "30";
  }
  return s;
}

void VideoInput::start() { stop_ = false; th_ = std::thread([this] { loop(); }); }
void VideoInput::stop() { stop_ = true; if (th_.joinable()) th_.join(); connected = false; }

void VideoInput::publish(FrameRef f) {
  const int64_t t = nowUs();
  { std::lock_guard<std::mutex> l(m_); frame_ = std::move(f); at_ = t; }
  frames++; fpsN_++;
  if (!fpsT0_) fpsT0_ = t;
  if (t - fpsT0_ >= 1000000) { fps = fpsN_ * 1e6 / (t - fpsT0_); fpsT0_ = t; fpsN_ = 0; }
}

Json VideoInput::status() {
  Json j = Json::object(); int64_t at; FrameRef f = latest(&at);
  j["id"] = spec_.id; j["name"] = spec_.name; j["connected"] = (bool)connected; j["w"] = (int)w; j["h"] = (int)h;
  j["fps"] = std::round(fps.load() * 10) / 10; j["frames"] = (int64_t)frames;
  j["frozen"] = f && nowUs() - at > 1500000 && spec_.kind != "image" && spec_.kind != "color";
  { std::lock_guard<std::mutex> l(m_); if (!err_.empty()) j["error"] = err_; }
  if (const int ls = listenState.load()) {
    j["state"] = ls == 2 ? "receiving" : ls == 3 ? "refused" : "waiting";
    if (lastRefusedMs) j["lastRefusedAt"] = (int64_t)lastRefusedMs;
  }
  return j;
}

static bool parseColor(const std::string& c, uint8_t& r, uint8_t& g, uint8_t& b) {
  uint8_t rgba[4] = {0, 0, 0, 255};
  if (av_parse_color(rgba, c.c_str(), -1, nullptr) < 0) return false;
  r = rgba[0]; g = rgba[1]; b = rgba[2]; return true;
}

void VideoInput::loop() {
  if (spec_.kind == "color") {   // a plain colour: one picture
    uint8_t r = 0, g = 0, b = 0; parseColor(spec_.color, r, g, b);
    auto f = newVideoFrame(1920, 1080);
    const int Y = (66 * r + 129 * g + 25 * b + 128) / 256 + 16, U = (-38 * r - 74 * g + 112 * b + 128) / 256 + 128, V = (112 * r - 94 * g - 18 * b + 128) / 256 + 128;
    for (int y = 0; y < 1080; y++) memset(f->data[0] + y * f->linesize[0], Y, 1920);
    for (int y = 0; y < 540; y++) { memset(f->data[1] + y * f->linesize[1], U, 960); memset(f->data[2] + y * f->linesize[2], V, 960); }
    w = 1920; h = 1080; connected = true; publish(f);
    return;
  }
  std::shared_ptr<AudioSource> as;
  int tries = 0;
  const bool listen = spec_.kind == "listen";
  auto napMs = [&](int ms) { for (int i = 0; i < ms / 100 && !stop_; i++) std::this_thread::sleep_for(std::chrono::milliseconds(100)); };
  while (!stop_) {
    ListenGuard lg; lg.stop = &stop_;
    AVFormatContext* fc = avformat_alloc_context();
    if (listen) {   // wait for the phone: at most kListenCapUs for one attempt, then close the port and listen again
      fc->interrupt_callback.callback = listenInterruptCb; fc->interrupt_callback.opaque = &lg;
      lg.deadlineUs = nowUs() + kListenCapUs; rtmpWrongKey() = false; listenState = 1; connected = false;
    } else { fc->interrupt_callback.callback = interruptCb; fc->interrupt_callback.opaque = &stop_; }
    AVDictionary* d = nullptr; for (auto& kv : spec_.opts) av_dict_set(&d, kv.first.c_str(), kv.second.c_str(), 0);
    if (listen) {   // never "timeout": on rtmp it means seconds of listening
      av_dict_set(&d, "listen", "1", 0);
      if (!spec_.opts.count("probesize")) av_dict_set(&d, "probesize", "1000000", 0);
      if (!spec_.opts.count("analyzeduration")) av_dict_set(&d, "analyzeduration", "2000000", 0);
    }
    if (spec_.kind == "url" && (spec_.url.rfind("rtmp", 0) == 0 || spec_.url.rfind("srt", 0) == 0 || spec_.url.rfind("rtsp", 0) == 0)) av_dict_set(&d, "timeout", "5000000", 0);
    const AVInputFormat* inf = spec_.format.empty() ? nullptr : av_find_input_format(spec_.format.c_str());
    int r = avformat_open_input(&fc, spec_.url.c_str(), inf, &d);
    av_dict_free(&d);
    if (listen && rtmpWrongKey()) {   // FFmpeg only warns about a wrong key; the engine refuses it
      if (fc) avformat_close_input(&fc);
      lastRefusedMs = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
      listenState = 3; connected = false;
      LOGW("Phone input \"%s\": refused a stream with the wrong key", spec_.name.c_str());
      napMs(3000);
      continue;
    }
    if (r >= 0) r = avformat_find_stream_info(fc, nullptr);
    int vi = -1, ai = -1;
    AVCodecContext *vc = nullptr, *ac = nullptr;
    if (r >= 0) {
      vi = av_find_best_stream(fc, AVMEDIA_TYPE_VIDEO, -1, -1, nullptr, 0);
      if (spec_.audio && mix_) ai = av_find_best_stream(fc, AVMEDIA_TYPE_AUDIO, -1, vi, nullptr, 0);
      if (vi < 0) r = vi;
    }
    auto openDec = [&](int si, AVCodecContext*& c) {
      const AVCodec* dec = avcodec_find_decoder(fc->streams[si]->codecpar->codec_id);
      if (!dec) return AVERROR_DECODER_NOT_FOUND;
      c = avcodec_alloc_context3(dec); avcodec_parameters_to_context(c, fc->streams[si]->codecpar);
      c->thread_count = 0;   // as many threads as useful (big pictures, H.264 cameras)
      c->flags |= AV_CODEC_FLAG_LOW_DELAY;
      return avcodec_open2(c, dec, nullptr);
    };
    if (r >= 0) r = openDec(vi, vc);
    if (r >= 0 && ai >= 0 && openDec(ai, ac) < 0) { avcodec_free_context(&ac); ai = -1; }
    if (r < 0 && listen) {   // nobody came within the cap (normal), or the port can't be used
      if (vc) avcodec_free_context(&vc);
      if (ac) avcodec_free_context(&ac);
      avformat_close_input(&fc);
      if (!lg.capped && !stop_) {
        setError(r == AVERROR(EADDRINUSE) ? "The port is already used by another program" : averr(r));
        if (tries++ == 0) LOGW("Phone input \"%s\" can't listen (%s)", spec_.name.c_str(), averr(r).c_str());
        napMs(2000);
      }
      continue;
    }
    if (r < 0) {
      setError(averr(r)); connected = false;
      if (tries++ == 0) LOGW("Input \"%s\" can't be opened (%s); trying again every 2 s", spec_.name.c_str(), averr(r).c_str());
      if (vc) avcodec_free_context(&vc);
      if (ac) avcodec_free_context(&ac);
      avformat_close_input(&fc);
      for (int i = 0; i < 20 && !stop_; i++) std::this_thread::sleep_for(std::chrono::milliseconds(100));
      continue;
    }
    if (tries) LOGI("Input \"%s\" is back", spec_.name.c_str());
    tries = 0; setError("");
    if (listen) { lg.deadlineUs = 0; lg.lastPacketUs = nowUs(); listenState = 2; }
    if (ai >= 0 && !as) as = mix_->add(spec_.id, spec_.name);
    LOGI("Input \"%s\": %dx%d %s%s", spec_.name.c_str(), vc->width, vc->height, avcodec_get_name(vc->codec_id), ai >= 0 ? " + sound" : "");
    connected = true;
    AVPacket* pk = av_packet_alloc(); AVFrame* fr = av_frame_alloc();
    Scaler sc; Resampler rsm; std::vector<float> pcm;
    const AVRational vtb = fc->streams[vi]->time_base;
    int64_t t0 = 0, p0 = AV_NOPTS_VALUE;
    while (!stop_) {
      r = av_read_frame(fc, pk);
      if (r == AVERROR(EAGAIN)) { std::this_thread::sleep_for(std::chrono::milliseconds(2)); continue; }
      if (r == AVERROR_EOF && spec_.loop && spec_.kind != "device") {   // a file played to the end: from the start again
        av_seek_frame(fc, -1, 0, AVSEEK_FLAG_BACKWARD); avcodec_flush_buffers(vc); if (ac) avcodec_flush_buffers(ac);
        t0 = 0; p0 = AV_NOPTS_VALUE; continue;
      }
      if (r < 0) break;
      if (listen) lg.lastPacketUs = nowUs();
      if (pk->stream_index == vi && avcodec_send_packet(vc, pk) >= 0) {
        while (avcodec_receive_frame(vc, fr) >= 0) {
          if (spec_.realtime && fr->best_effort_timestamp != AV_NOPTS_VALUE) {   // files and tests: at their own speed
            const int64_t pts = av_rescale_q(fr->best_effort_timestamp, vtb, AVRational{1, 1000000});
            if (p0 == AV_NOPTS_VALUE) { p0 = pts; t0 = nowUs(); }
            sleepUntilUs(t0 + (pts - p0));
          }
          // keep it as 4:2:0 at its own size (what the compositor works in); already 4:2:0 pictures are shared as they are
          FrameRef out;
          if (fr->format == AV_PIX_FMT_YUV420P || fr->format == AV_PIX_FMT_YUVJ420P) {
            AVFrame* c = av_frame_alloc(); av_frame_ref(c, fr); out = shareFrame(c);
          } else {
            out = newVideoFrame(fr->width & ~1, fr->height & ~1);
            if (!out || !sc.run(fr, out.get())) { drops++; continue; }
          }
          w = out->width; h = out->height;
          publish(std::move(out));
        }
      } else if (pk->stream_index == ai && ac && as && avcodec_send_packet(ac, pk) >= 0) {
        while (avcodec_receive_frame(ac, fr) >= 0) { const int n = rsm.run(fr, pcm); if (n > 0) as->write(pcm.data(), n); }
      }
      av_packet_unref(pk);
    }
    av_packet_free(&pk); av_frame_free(&fr);
    avcodec_free_context(&vc); if (ac) avcodec_free_context(&ac);
    avformat_close_input(&fc);
    connected = false;
    if (listen) {   // the phone stopped (or went quiet): back to waiting, for good
      if (!stop_) { listenState = 1; setError(""); LOGI("Phone input \"%s\": the phone's stream ended; waiting again", spec_.name.c_str()); }
      continue;
    }
    if (!stop_) {
      setError(r == AVERROR_EOF ? "ended" : averr(r));
      if (spec_.kind == "url" && !spec_.loop && r == AVERROR_EOF) { LOGI("Input \"%s\" reached its end", spec_.name.c_str()); break; }
      LOGW("Input \"%s\" stopped (%s); trying again", spec_.name.c_str(), averr(r).c_str());
      std::this_thread::sleep_for(std::chrono::milliseconds(500));
    }
  }
  if (listen) listenState = 1;
  if (as && mix_) mix_->remove(spec_.id);
}

// a still picture: decoded once
class ImageInput : public VideoInput {
 public:
  using VideoInput::VideoInput;
 protected:
  void loop() override {
    AVFormatContext* fc = nullptr;
    int r = avformat_open_input(&fc, spec_.url.c_str(), nullptr, nullptr);
    if (r >= 0) r = avformat_find_stream_info(fc, nullptr);
    if (r < 0) { setError(averr(r)); LOGW("Picture \"%s\" can't be opened (%s)", spec_.name.c_str(), averr(r).c_str()); if (fc) avformat_close_input(&fc); return; }
    const AVCodec* dec = avcodec_find_decoder(fc->streams[0]->codecpar->codec_id);
    AVCodecContext* c = dec ? avcodec_alloc_context3(dec) : nullptr;
    if (c) { avcodec_parameters_to_context(c, fc->streams[0]->codecpar); if (avcodec_open2(c, dec, nullptr) < 0) avcodec_free_context(&c); }
    AVPacket* pk = av_packet_alloc(); AVFrame* fr = av_frame_alloc(); Scaler sc;
    while (c && av_read_frame(fc, pk) >= 0) {
      if (avcodec_send_packet(c, pk) >= 0 && avcodec_receive_frame(c, fr) >= 0) {
        auto out = newVideoFrame(fr->width & ~1, fr->height & ~1);
        if (out && sc.run(fr, out.get())) { w = out->width; h = out->height; connected = true; publish(out); }
        break;
      }
      av_packet_unref(pk);
    }
    av_packet_free(&pk); av_frame_free(&fr); if (c) avcodec_free_context(&c); avformat_close_input(&fc);
  }
};

PageInput::~PageInput() { if (dec_) avcodec_free_context(&dec_); }
bool PageInput::putJpeg(const uint8_t* d, size_t n) {
  if (!dec_) {
    const AVCodec* c = avcodec_find_decoder(AV_CODEC_ID_MJPEG); if (!c) return false;
    dec_ = avcodec_alloc_context3(c); if (avcodec_open2(dec_, c, nullptr) < 0) { avcodec_free_context(&dec_); return false; }
  }
  AVPacket* p = av_packet_alloc(); p->data = (uint8_t*)d; p->size = (int)n;
  bool ok = false; AVFrame* f = av_frame_alloc();
  if (avcodec_send_packet(dec_, p) >= 0 && avcodec_receive_frame(dec_, f) >= 0) {
    FrameRef out;
    if (f->format == AV_PIX_FMT_YUVJ420P || f->format == AV_PIX_FMT_YUV420P) { AVFrame* c = av_frame_alloc(); av_frame_ref(c, f); out = shareFrame(c); }
    else { out = newVideoFrame(f->width & ~1, f->height & ~1); if (out && !sc_.run(f, out.get())) out = nullptr; }
    if (out) { w = out->width; h = out->height; connected = true; publish(out); ok = true; }
  }
  av_frame_free(&f); p->data = nullptr; p->size = 0; av_packet_free(&p);
  return ok;
}

std::unique_ptr<VideoInput> makeInput(const InputSpec& s, AudioMixer* mix) {
  if (s.kind == "page") return std::make_unique<PageInput>(s, mix);
  if (s.kind == "image") return std::make_unique<ImageInput>(s, mix);
  if (s.kind == "ndi") return makeNdiInput(s, mix);
  return std::make_unique<VideoInput>(s, mix);
}

// ---------------------------------------------------------------- devices
// FFmpeg lists dshow / avfoundation devices only in its log, so the log is read for a moment
static std::mutex logCapM;
static std::string logCap;
static void logCapCb(void*, int level, const char* fmt, va_list vl) {
  if (level > AV_LOG_INFO) return;
  char b[1024]; vsnprintf(b, sizeof b, fmt, vl);
  logCap += b;
}

Json listDevices() {
  Json out = Json::object(); Json vids = Json::array(), auds = Json::array();
  auto add = [](Json& arr, const std::string& id, const std::string& name, const std::string& fmt) {
    for (auto& x : arr.items()) if (x["id"].str() == id) return;
    Json o = Json::object(); o["id"] = id; o["name"] = name; o["format"] = fmt; arr.push(o);
  };
#ifdef _WIN32
  const char* fmtName = "dshow"; const char* dummy = "dummy";
#elif defined(__APPLE__)
  const char* fmtName = "avfoundation"; const char* dummy = "";
#else
  const char* fmtName = "v4l2"; const char* dummy = nullptr;
#endif
  const AVInputFormat* f = av_find_input_format(fmtName);
  if (f && dummy) {
    std::lock_guard<std::mutex> l(logCapM);
    logCap.clear();
    av_log_set_callback(logCapCb);
    AVFormatContext* fc = nullptr; AVDictionary* d = nullptr; av_dict_set(&d, "list_devices", "true", 0);
    avformat_open_input(&fc, dummy, f, &d);
    av_dict_free(&d); if (fc) avformat_close_input(&fc);
    installFfmpegLog();
    std::istringstream in(logCap); std::string line; int section = 0;
    std::smatch m;
    while (std::getline(in, line)) {
#ifdef _WIN32
      if (std::regex_search(line, m, std::regex("\"([^\"]+)\"\\s*\\((video|audio)\\)"))) {   // newer FFmpeg: "Name" (video)
        if (m[2] == "video") add(vids, "video=" + m[1].str(), m[1].str(), "dshow"); else add(auds, "audio=" + m[1].str(), m[1].str(), "dshow");
        continue;
      }
      if (line.find("DirectShow video devices") != std::string::npos) { section = 1; continue; }
      if (line.find("DirectShow audio devices") != std::string::npos) { section = 2; continue; }
      if (line.find("Alternative name") != std::string::npos) continue;
      if (section && std::regex_search(line, m, std::regex("\"([^\"]+)\""))) {
        if (section == 1) add(vids, "video=" + m[1].str(), m[1].str(), "dshow"); else add(auds, "audio=" + m[1].str(), m[1].str(), "dshow");
      }
#else
      if (line.find("AVFoundation video devices") != std::string::npos) { section = 1; continue; }
      if (line.find("AVFoundation audio devices") != std::string::npos) { section = 2; continue; }
      if (section && std::regex_search(line, m, std::regex("\\[(\\d+)\\]\\s+(.+)$"))) {
        std::string name = m[2].str(); while (!name.empty() && (name.back() == '\r' || name.back() == ' ')) name.pop_back();
        if (section == 1) add(vids, name, name, "avfoundation"); else add(auds, ":" + name, name, "avfoundation");
      }
#endif
    }
  }
#if !defined(_WIN32) && !defined(__APPLE__)
  if (f) {   // Linux: v4l2 cameras
    AVDeviceInfoList* li = nullptr;
    if (avdevice_list_input_sources(f, nullptr, nullptr, &li) >= 0 && li) {
      for (int i = 0; i < li->nb_devices; i++) add(vids, li->devices[i]->device_name, li->devices[i]->device_description ? li->devices[i]->device_description : li->devices[i]->device_name, "v4l2");
      avdevice_free_list_devices(&li);
    }
  }
#endif
  out["video"] = vids; out["audio"] = auds; out["ndi"] = ndiSources(1500);
  return out;
}

}  // namespace rs
