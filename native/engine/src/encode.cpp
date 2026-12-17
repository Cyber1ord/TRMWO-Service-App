#include "encode.hpp"

extern "C" {
#include <libavutil/opt.h>
}
#include <cmath>
#include <cstring>

namespace rs {

// ---------------------------------------------------------------- which encoders work here
static std::mutex probeM;
static std::map<std::string, bool> probed;

static bool probeVideo(const std::string& name) {
  { std::lock_guard<std::mutex> l(probeM); auto it = probed.find(name); if (it != probed.end()) return it->second; }
  bool ok = false;
  const AVCodec* c = avcodec_find_encoder_by_name(name.c_str());
  if (c) {
    AVCodecContext* x = avcodec_alloc_context3(c);
    x->width = 640; x->height = 360; x->time_base = {1, 30}; x->framerate = {30, 1}; x->bit_rate = 1000000; x->gop_size = 30;
    x->pix_fmt = AV_PIX_FMT_YUV420P;
    const enum AVPixelFormat* pf = nullptr;
#if LIBAVCODEC_VERSION_INT >= AV_VERSION_INT(61, 13, 100)
    avcodec_get_supported_config(x, c, AV_CODEC_CONFIG_PIX_FORMAT, 0, (const void**)&pf, nullptr);
#else
    pf = c->pix_fmts;
#endif
    if (pf) { bool has = false; for (auto p = pf; *p != AV_PIX_FMT_NONE; p++) if (*p == AV_PIX_FMT_YUV420P) has = true; if (!has) x->pix_fmt = pf[0]; }
    if (avcodec_open2(x, c, nullptr) >= 0) {
      auto f = newVideoFrame(640, 360, x->pix_fmt);
      AVPacket* p = av_packet_alloc(); int got = 0;
      for (int i = 0; i < 3 && f; i++) {
        av_frame_make_writable(f.get());
        for (int pl = 0; pl < 4 && f->data[pl]; pl++) memset(f->data[pl], pl ? 128 : 16, (size_t)f->linesize[pl] * (pl ? 180 : 360));
        f->pts = i; if (avcodec_send_frame(x, f.get()) < 0) break;
        while (avcodec_receive_packet(x, p) >= 0) { got++; av_packet_unref(p); }
      }
      avcodec_send_frame(x, nullptr); while (avcodec_receive_packet(x, p) >= 0) { got++; av_packet_unref(p); }
      av_packet_free(&p); ok = got > 0;
    }
    avcodec_free_context(&x);
  }
  std::lock_guard<std::mutex> l(probeM); probed[name] = ok; return ok;
}

static std::vector<std::string> hwList(const std::string& codec) {
  const std::string b = codec == "hevc" ? "hevc" : codec == "av1" ? "av1" : "h264";
#ifdef __APPLE__
  return {b + "_videotoolbox"};
#else
  return {b + "_nvenc", b + "_qsv", b + "_amf"};
#endif
}
static std::vector<std::string> swList(const std::string& codec) {
  if (codec == "hevc") return {"libx265"};
  if (codec == "av1") return {"libsvtav1", "libaom-av1"};
  if (codec == "prores") return {"prores_ks", "prores"};
  if (codec == "dnxhr") return {"dnxhd"};
  if (codec == "mpeg4") return {"mpeg4"};
  return {"libx264", "libopenh264"};
}
static const std::map<std::string, std::string> HW_NAMES = {
    {"nvenc", "NVIDIA graphics card"}, {"qsv", "Intel Quick Sync"}, {"amf", "AMD graphics card"}, {"videotoolbox", "Mac hardware encoder"}};

std::string bestVideoEncoder(const std::string& codec, const std::string& mode, std::string* hwName) {
  if (mode != "software") for (auto& n : hwList(codec)) if (probeVideo(n)) {
    if (hwName) for (auto& kv : HW_NAMES) if (n.find(kv.first) != std::string::npos) *hwName = kv.second;
    return n;
  }
  for (auto& n : swList(codec)) if (probeVideo(n)) { if (hwName) *hwName = ""; return n; }
  return "";
}

std::string bestAudioEncoder(const std::string& codec) {
  if (codec == "pcm") return "pcm_s16le";
  if (codec == "mp3") return avcodec_find_encoder_by_name("libmp3lame") ? "libmp3lame" : "";
  if (codec == "opus") return avcodec_find_encoder_by_name("libopus") ? "libopus" : "opus";
  // the computer's own AAC (Windows Media Foundation, Apple) sounds a little better than FFmpeg's at the same rate; FFmpeg's is the fallback
#ifdef _WIN32
  if (avcodec_find_encoder_by_name("aac_mf")) return "aac_mf";
#elif defined(__APPLE__)
  if (avcodec_find_encoder_by_name("aac_at")) return "aac_at";
#endif
  return "aac";
}

Json encoderReport() {
  Json j = Json::object(); std::string hw;
  j["h264"] = bestVideoEncoder("h264", "auto", &hw); j["hw"] = hw;
  j["hevc"] = bestVideoEncoder("hevc", "auto"); j["software"] = bestVideoEncoder("h264", "software"); j["aac"] = bestAudioEncoder("aac");
  return j;
}

// ---------------------------------------------------------------- video
static void setOpts(AVCodecContext* c, const std::string& n, const VideoCfg& v) {
  auto o = [&](const char* k, const char* val) { av_opt_set(c->priv_data, k, val, 0); };
  const int fps = (v.fpsN + v.fpsD - 1) / v.fpsD;
  if (n.find("nvenc") != std::string::npos) { o("preset", "p4"); o("tune", "ll"); o("rc", "cbr"); if (n.rfind("h264", 0) == 0) o("profile", "high"); c->max_b_frames = 2; }
  else if (n.find("qsv") != std::string::npos) { o("preset", "veryfast"); av_opt_set_int(c->priv_data, "look_ahead", 0, 0); if (n.rfind("h264", 0) == 0) o("profile", "high"); }
  else if (n.find("amf") != std::string::npos) { o("usage", "lowlatency"); o("quality", "speed"); o("rc", "cbr"); if (n.rfind("h264", 0) == 0) o("profile", "high"); }
  else if (n.find("videotoolbox") != std::string::npos) { av_opt_set_int(c->priv_data, "realtime", 1, 0); if (n.rfind("h264", 0) == 0) o("profile", "high"); }
  else if (n == "libx264") {
    const std::string pr = !v.preset.empty() ? v.preset : v.h >= 2160 ? "ultrafast" : v.h >= 1440 ? "superfast" : fps > 30 ? "faster" : "veryfast";
    o("preset", pr.c_str()); o("tune", "zerolatency"); o("profile", "high");
    o("x264-params", "nal-hrd=cbr:force-cfr=1:scenecut=0");   // steady rate, as YouTube and Facebook ask
    c->keyint_min = fps * 2;
  } else if (n == "libx265") { o("preset", "veryfast"); o("tune", "zerolatency"); }
  else if (n.rfind("prores", 0) == 0) { av_opt_set_int(c->priv_data, "profile", 2, 0); }   // 422
  else if (n == "dnxhd") { o("profile", "dnxhr_hq"); }
}

bool VideoPipe::open(std::string* err) {
  const AVCodec* codec = avcodec_find_encoder_by_name(cfg_.encoder.c_str());
  if (!codec) { if (err) *err = "encoder " + cfg_.encoder + " is missing"; return false; }
  c_ = avcodec_alloc_context3(codec);
  c_->width = cfg_.w & ~1; c_->height = cfg_.h & ~1;
  c_->time_base = {cfg_.fpsD, cfg_.fpsN}; c_->framerate = {cfg_.fpsN, cfg_.fpsD};
  c_->gop_size = 2 * cfg_.fpsN / cfg_.fpsD;   // a key picture every 2 s (what the platforms ask)
  const bool intraOnly = cfg_.encoder.rfind("prores", 0) == 0 || cfg_.encoder == "dnxhd";
  if (!intraOnly) { c_->bit_rate = (int64_t)cfg_.kbps * 1000; c_->rc_max_rate = c_->bit_rate; c_->rc_buffer_size = (int)(c_->bit_rate * 2); }
  c_->flags |= AV_CODEC_FLAG_GLOBAL_HEADER;   // FLV and MP4 want the setup in the header
  c_->thread_count = 0;
  c_->color_range = AVCOL_RANGE_MPEG; c_->colorspace = cfg_.h >= 720 ? AVCOL_SPC_BT709 : AVCOL_SPC_SMPTE170M;
  c_->color_primaries = cfg_.h >= 720 ? AVCOL_PRI_BT709 : AVCOL_PRI_SMPTE170M; c_->color_trc = cfg_.h >= 720 ? AVCOL_TRC_BT709 : AVCOL_TRC_SMPTE170M;
  const enum AVPixelFormat* pf = nullptr;
#if LIBAVCODEC_VERSION_INT >= AV_VERSION_INT(61, 13, 100)
  avcodec_get_supported_config(c_, codec, AV_CODEC_CONFIG_PIX_FORMAT, 0, (const void**)&pf, nullptr);
#else
  pf = codec->pix_fmts;
#endif
  inFmt_ = AV_PIX_FMT_YUV420P;
  if (pf) { bool has = false; for (auto p = pf; *p != AV_PIX_FMT_NONE; p++) if (*p == AV_PIX_FMT_YUV420P) has = true; if (!has) inFmt_ = pf[0]; }
  if (cfg_.encoder.find("qsv") != std::string::npos || cfg_.encoder.find("amf") != std::string::npos) inFmt_ = AV_PIX_FMT_NV12;
  c_->pix_fmt = inFmt_;
  setOpts(c_, cfg_.encoder, cfg_);
  // opened from a lowered thread: the encoder's own helper threads (x264 starts them here) are lowered with it, so they never
  // starve the sound
  int r = 0; std::thread([&] { setThreadPrio(Prio::Background); r = avcodec_open2(c_, codec, nullptr); }).join();
  if (r < 0) { if (err) *err = cfg_.encoder + ": " + averr(r); avcodec_free_context(&c_); return false; }
  run_ = true; th_ = std::thread([this] { loop(); });
  LOGI("Video encoder %s: %dx%d at %d kbps", cfg_.encoder.c_str(), c_->width, c_->height, cfg_.kbps);
  return true;
}

void VideoPipe::push(FrameRef f, int64_t n) {
  if (!run_) return;
  if (q_.size() >= 6) dropped++;   // behind: the oldest waiting picture goes
  q_.pushDropOldest({std::move(f), n});
}

void VideoPipe::stop() {
  if (!run_ && !th_.joinable()) { if (c_) avcodec_free_context(&c_); return; }
  run_ = false; q_.close(); if (th_.joinable()) th_.join();
  if (c_) avcodec_free_context(&c_);
}

void VideoPipe::send(AVPacket* p) {
  Packet k; k.pkt = sharePacket(av_packet_clone(p)); k.kind = 0; k.tb = c_->time_base; k.key = p->flags & AV_PKT_FLAG_KEY;
  k.us = t0Us + av_rescale_q(p->dts == AV_NOPTS_VALUE ? p->pts : p->dts, c_->time_base, AVRational{1, 1000000});
  std::map<std::string, PacketSink> s; { std::lock_guard<std::mutex> l(subM_); s = subs_; }
  for (auto& kv : s) kv.second(k);
}

void VideoPipe::loop() {
  setThreadPrio(Prio::Background);   // its helper threads (x264's) start from here and are lowered too
  AVPacket* p = av_packet_alloc();
  double avg = 0;
  while (run_) {
    std::pair<FrameRef, int64_t> it;
    if (!q_.pop(it, 200000)) continue;
    if (!it.first) continue;
    const int64_t t0 = nowUs();
    FrameRef f = it.first;
    if (f->width != c_->width || f->height != c_->height || f->format != inFmt_) {   // a smaller size, or the encoder wants NV12
      auto g = newVideoFrame(c_->width, c_->height, inFmt_);
      if (!g || !sc_.run(f.get(), g.get(), f->width != c_->width ? SWS_BICUBIC : SWS_POINT)) { dropped++; continue; }
      f = g;
    } else {   // the compositor shares its picture: the encoder gets its own reference
      AVFrame* c = av_frame_alloc(); av_frame_ref(c, f.get()); f = shareFrame(c);
    }
    f->pts = it.second;
    f->pict_type = forceKey_.exchange(false) ? AV_PICTURE_TYPE_I : AV_PICTURE_TYPE_NONE;
    if (f->pict_type == AV_PICTURE_TYPE_I) f->flags |= AV_FRAME_FLAG_KEY;
    int r = avcodec_send_frame(c_, f.get());
    if (r < 0 && r != AVERROR(EAGAIN)) { LOGW("Video encoder: %s", averr(r).c_str()); continue; }
    while (avcodec_receive_packet(c_, p) >= 0) { send(p); av_packet_unref(p); encoded++; }
    const double ms = (nowUs() - t0) / 1000.0; avg = avg ? avg * 0.95 + ms * 0.05 : ms; msPerFrame = avg;
  }
  avcodec_send_frame(c_, nullptr);
  while (avcodec_receive_packet(c_, p) >= 0) { send(p); av_packet_unref(p); }
  av_packet_free(&p);
}

// ---------------------------------------------------------------- audio
bool AudioPipe::open(std::string* err) {
  // Windows' own AAC (aac_mf) only offers 96 to 192 kbps; above that FFmpeg's AAC is used
  if (cfg_.encoder == "aac_mf" && cfg_.kbps > 192 && avcodec_find_encoder_by_name("aac")) cfg_.encoder = "aac";
  const AVCodec* codec = avcodec_find_encoder_by_name(cfg_.encoder.c_str());
  if (!codec) { if (err) *err = "audio encoder " + cfg_.encoder + " is missing"; return false; }
  c_ = avcodec_alloc_context3(codec);
  c_->sample_rate = SR; AVChannelLayout st = AV_CHANNEL_LAYOUT_STEREO; av_channel_layout_copy(&c_->ch_layout, &st);
  c_->time_base = {1, SR}; c_->bit_rate = (int64_t)cfg_.kbps * 1000; c_->flags |= AV_CODEC_FLAG_GLOBAL_HEADER;
  const enum AVSampleFormat* sf = nullptr;
#if LIBAVCODEC_VERSION_INT >= AV_VERSION_INT(61, 13, 100)
  avcodec_get_supported_config(c_, codec, AV_CODEC_CONFIG_SAMPLE_FORMAT, 0, (const void**)&sf, nullptr);
#else
  sf = codec->sample_fmts;
#endif
  c_->sample_fmt = sf ? sf[0] : AV_SAMPLE_FMT_FLTP;
  if (sf) for (auto s = sf; *s != AV_SAMPLE_FMT_NONE; s++) if (*s == AV_SAMPLE_FMT_FLTP) c_->sample_fmt = AV_SAMPLE_FMT_FLTP;
  if (cfg_.encoder == "aac") av_opt_set(c_->priv_data, "aac_coder", "twoloop", 0);
  if (cfg_.encoder == "aac_at") { av_opt_set(c_->priv_data, "aac_at_mode", "cbr", 0); av_opt_set_int(c_->priv_data, "aac_at_quality", 0, 0); }
  const int r = avcodec_open2(c_, codec, nullptr);
  if (r < 0) { if (err) *err = cfg_.encoder + ": " + averr(r); avcodec_free_context(&c_); return false; }
  run_ = true; th_ = std::thread([this] { loop(); });
  LOGI("Sound encoder %s at %d kbps", cfg_.encoder.c_str(), cfg_.kbps);
  return true;
}
void AudioPipe::push(const AudioChunk& c) { if (run_ && !q_.push(c)) LOGW("Sound encoder is behind; 10 ms dropped"); }
void AudioPipe::stop() {
  if (!run_ && !th_.joinable()) { if (c_) avcodec_free_context(&c_); return; }
  run_ = false; q_.close(); if (th_.joinable()) th_.join(); if (c_) avcodec_free_context(&c_);
}

void AudioPipe::loop() {
  setThreadPrio(Prio::Program);
  const int fs = c_->frame_size > 0 ? c_->frame_size : 1024;
  std::vector<float> fifo; int64_t next = -1;
  AVPacket* p = av_packet_alloc(); AVFrame* f = av_frame_alloc();
  auto deliver = [&] {
    while (avcodec_receive_packet(c_, p) >= 0) {
      Packet k; k.pkt = sharePacket(av_packet_clone(p)); k.kind = 1; k.tb = c_->time_base; k.key = true;
      k.us = t0Us + av_rescale_q(p->pts, c_->time_base, AVRational{1, 1000000});
      std::map<std::string, PacketSink> s; { std::lock_guard<std::mutex> l(subM_); s = subs_; }
      for (auto& kv : s) kv.second(k);
      av_packet_unref(p);
    }
  };
  while (run_) {
    AudioChunk ch;
    if (!q_.pop(ch, 200000)) continue;
    if (next < 0) next = ch.pts;
    fifo.insert(fifo.end(), ch.s.begin(), ch.s.end());
    while ((int)fifo.size() >= fs * 2) {
      f->nb_samples = fs; f->format = c_->sample_fmt; av_channel_layout_copy(&f->ch_layout, &c_->ch_layout); f->sample_rate = SR;
      if (av_frame_get_buffer(f, 0) < 0) break;
      const float* s = fifo.data();
      switch (c_->sample_fmt) {
        case AV_SAMPLE_FMT_FLTP: for (int i = 0; i < fs; i++) { ((float*)f->data[0])[i] = s[i * 2]; ((float*)f->data[1])[i] = s[i * 2 + 1]; } break;
        case AV_SAMPLE_FMT_FLT: memcpy(f->data[0], s, (size_t)fs * 8); break;
        case AV_SAMPLE_FMT_S16: for (int i = 0; i < fs * 2; i++) ((int16_t*)f->data[0])[i] = (int16_t)std::lrint(clampd(s[i], -1, 1) * 32767); break;
        case AV_SAMPLE_FMT_S16P: for (int i = 0; i < fs; i++) { ((int16_t*)f->data[0])[i] = (int16_t)std::lrint(clampd(s[i * 2], -1, 1) * 32767); ((int16_t*)f->data[1])[i] = (int16_t)std::lrint(clampd(s[i * 2 + 1], -1, 1) * 32767); } break;
        case AV_SAMPLE_FMT_S32: for (int i = 0; i < fs * 2; i++) ((int32_t*)f->data[0])[i] = (int32_t)std::llrint(clampd(s[i], -1, 1) * 2147483647.0); break;
        default: break;
      }
      f->pts = next; next += fs;
      if (avcodec_send_frame(c_, f) >= 0) deliver();
      av_frame_unref(f);
      fifo.erase(fifo.begin(), fifo.begin() + fs * 2);
    }
  }
  avcodec_send_frame(c_, nullptr); deliver();
  av_packet_free(&p); av_frame_free(&f);
}

}  // namespace rs
