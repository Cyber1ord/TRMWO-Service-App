#include "audio.hpp"

extern "C" {
#include <libavdevice/avdevice.h>
#include <libswresample/swresample.h>
}
#include <algorithm>
#include <cmath>
#include <cstring>
#include <deque>

namespace rs {

static inline float dbLin(float db) { return std::pow(10.f, db / 20.f); }
static inline float linDb(float l) { return l > 1e-9f ? 20.f * std::log10(l) : -120.f; }

// The lock trims an input's speed by a few parts per million. A 32-point windowed-sinc filter does it (the same as the app's own sound route):
// a straight line between two samples roughens the high notes ("s" sounds, cymbals) in a slowly changing way.
static constexpr int RTAPS = 32, RPH = 256;
static const std::vector<float>& sincTable() {
  static const std::vector<float> T = [] {
    const double PI = 3.14159265358979323846, FC = 0.94, BETA = 9, H = RTAPS / 2.0;
    auto I0 = [](double x) { double s = 1, t = 1; for (int k = 1; k < 26; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; } return s; };
    std::vector<float> v((size_t)(RPH + 1) * RTAPS);
    for (int p = 0; p <= RPH; p++) {
      const double f = (double)p / RPH; double sum = 0, c[RTAPS];
      for (int t = 0; t < RTAPS; t++) {
        const double x = t - (H - 1) - f, u = x / H, w = std::fabs(u) < 1 ? I0(BETA * std::sqrt(1 - u * u)) / I0(BETA) : 0;
        c[t] = (std::fabs(x) < 1e-9 ? FC : std::sin(PI * FC * x) / (PI * x)) * w; sum += c[t];
      }
      for (int t = 0; t < RTAPS; t++) v[(size_t)p * RTAPS + t] = (float)(c[t] / sum);
    }
    return v;
  }();
  return T;
}

// ---------------------------------------------------------------- AudioSource
void AudioSource::write(const float* s, int frames) {
  std::lock_guard<std::mutex> l(m_);
  if (buf_.empty()) buf_.assign((size_t)SR * 4 * 2, 0.f);   // 4 seconds of room (delays up to 2 s + slack)
  const size_t cap = buf_.size() / 2;
  for (int i = 0; i < frames; i++) {
    if (n_ == cap) { rd_ = (rd_ + 1) % cap; n_--; }   // full: the oldest goes (only if the mixer stopped taking)
    buf_[wr_ * 2] = s[i * 2]; buf_[wr_ * 2 + 1] = s[i * 2 + 1];
    wr_ = (wr_ + 1) % cap; n_++;
  }
  written_ += frames; lastWrite_ = nowUs(); live = true;
}

bool AudioSource::readMix(float* out, int frames, float masterLin) {
  std::lock_guard<std::mutex> l(m_);
  const int64_t t = nowUs();
  if (buf_.empty() || t - lastWrite_ > 1000000) {   // nothing for a second: this input is gone (unplugged, stopped)
    if (live) { live = false; started_ = false; }
    peakL = peakR = 0; return false;
  }
  const size_t cap = buf_.size() / 2;
  const int target = targetFrames();
  if (!started_) {   // fill up to the target first (50 ms + delay), so there is room for the lock and for gaps
    if ((int)n_ < target) { fillMs = (int)(n_ * 1000 / SR); return false; }
    while ((int)n_ > target) { rd_ = (rd_ + 1) % cap; n_--; }
    started_ = true; pos_ = 0; step_ = 1 + drift_; lastAdj_ = t; fade_ = 0;
  }
  // the lock: a gentle, well-damped control on the buffer's fill (averaged over each half second, so the input's bursty arrival doesn't
  // move it). It settles to the input's real clock in a minute or two and then hardly moves: the speed changes by a few ppm, never a
  // wobble you could hear. Limits ±1000 ppm (0.1 %). Far off (a burst, or the delay was changed) it is set straight once.
  if (t - lastAdj_ >= 500000) {
    const double dt = (t - lastAdj_) / 1e6; lastAdj_ = t;
    const double avg = fillN_ ? fillSum_ / fillN_ : (double)n_; fillSum_ = 0; fillN_ = 0;
    const double e = (avg - target) / SR;   // seconds too full (+) or too empty (-)
    if (e > 0.25) { const int drop = (int)n_ - target; rd_ = (rd_ + drop) % cap; n_ -= drop; I_ = drift_; }
    else {
      I_ = clampd(I_ + 0.0006 * e * dt, -0.001, 0.001);   // the input's clock, learned slowly
      drift_ = I_;
      step_ = 1 + clampd(I_ + 0.05 * e, -0.001, 0.001);
    }
    ppm = (int)std::lround((step_ - 1) * 1e6); driftPpm = (int)std::lround(drift_ * 1e6); fillMs = (int)(avg * 1000 / SR);
  }
  fillSum_ += (double)n_; fillN_++;
  const float g = mute ? 0.f : dbLin(gainDb) * masterLin;
  const float pn = pan, gl = g * (pn > 0 ? 1 - pn : 1), gr = g * (pn < 0 ? 1 + pn : 1);
  const double need = pos_ + frames * step_ + RTAPS + 1;
  float pkL = 0, pkR = 0;
  if ((double)n_ < need) {
    // a gap: the last 10 ms again, fading away; if the gap lasts, silence. When sound comes back it fades in.
    if (coverRun_ == 0) covers++;
    if (coverRun_ >= 3) { started_ = false; coverRun_ = 0; fade_ = 0; return false; }   // a long gap: fill up to the target again, then fade in
    const float a0 = coverRun_ == 0 ? 1.f : coverRun_ == 1 ? 0.5f : 0.f, a1 = coverRun_ == 0 ? 0.5f : 0.f;
    coverRun_++;
    tmp_.assign((size_t)frames * 2, 0.f);
    for (int i = 0; i < frames && i < CHUNK; i++) { const float a = a0 + (a1 - a0) * i / frames; tmp_[i * 2] = lastL_[i] * a; tmp_[i * 2 + 1] = lastR_[i] * a; }
    fx_.run(tmp_.data(), frames);   // the effects keep running (a reverb tail, an echo) through the gap
    for (int i = 0; i < frames; i++) { out[i * 2] += tmp_[i * 2] * gl; out[i * 2 + 1] += tmp_[i * 2 + 1] * gr; }
    fade_ = 0; return true;
  }
  coverRun_ = 0;
  double p = pos_; const float* tab = sincTable().data();
  tmp_.resize((size_t)frames * 2);
  for (int i = 0; i < frames; i++, p += step_) {
    const size_t k = (size_t)p; const float fr = (float)(p - k);
    const float pf = fr * RPH; const int p0 = std::min((int)pf, RPH - 1); const float w = pf - p0;
    const float* c0 = tab + (size_t)p0 * RTAPS; const float* c1 = c0 + RTAPS; float L = 0, R = 0;
    for (int t = 0; t < RTAPS; t++) { const float c = c0[t] * (1 - w) + c1[t] * w; size_t q = rd_ + k + t; if (q >= cap) q -= cap; L += buf_[q * 2] * c; R += buf_[q * 2 + 1] * c; }
    float f = 1.f; if (fade_ < 1.f) { fade_ += 1.f / 240.f; if (fade_ > 1.f) fade_ = 1.f; f = fade_; }
    if (i < CHUNK) { lastL_[i] = L; lastR_[i] = R; }
    tmp_[i * 2] = L * f; tmp_[i * 2 + 1] = R * f;
  }
  fx_.run(tmp_.data(), frames);   // the channel's effects (EQ, gate, compressor…), before its volume and balance as in the app
  for (int i = 0; i < frames; i++) {
    const float oL = tmp_[i * 2] * gl, oR = tmp_[i * 2 + 1] * gr;
    out[i * 2] += oL; out[i * 2 + 1] += oR;
    pkL = std::max(pkL, std::fabs(oL)); pkR = std::max(pkR, std::fabs(oR));
    rL_ += oL * oL; rR_ += oR * oR;
  }
  { const size_t used = (size_t)p; rd_ = (rd_ + used) % cap; n_ -= used; pos_ = p - used; }
  pL_ = std::max(pL_ * 0.9f, pkL); pR_ = std::max(pR_ * 0.9f, pkR); meterN_ += frames;
  if (meterN_ >= SR / 10) {   // meters 10 times a second
    peakL = pL_; peakR = pR_; rmsL = std::sqrt(rL_ / meterN_); rmsR = std::sqrt(rR_ / meterN_);
    rL_ = rR_ = 0; meterN_ = 0;
  }
  return true;
}

void AudioSource::setFx(const FxCfg& c, bool pure) { std::lock_guard<std::mutex> l(m_); fx_.set(c, pure); }

// ---------------------------------------------------------------- AudioMixer
std::shared_ptr<AudioSource> AudioMixer::add(const std::string& id, const std::string& name) {
  std::lock_guard<std::mutex> l(m_);
  auto& s = src_[id];
  if (!s) s = std::make_shared<AudioSource>(id, name);
  return s;
}
void AudioMixer::remove(const std::string& id) { std::lock_guard<std::mutex> l(m_); src_.erase(id); }
std::shared_ptr<AudioSource> AudioMixer::get(const std::string& id) { std::lock_guard<std::mutex> l(m_); auto it = src_.find(id); return it == src_.end() ? nullptr : it->second; }
std::vector<std::shared_ptr<AudioSource>> AudioMixer::list() { std::lock_guard<std::mutex> l(m_); std::vector<std::shared_ptr<AudioSource>> v; for (auto& kv : src_) v.push_back(kv.second); return v; }

void AudioMixer::start(int64_t t0Us) {
  if (run_) return;
  t0_ = t0Us; out_ = 0; run_ = true;
  th_ = std::thread([this] { loop(); });
}
void AudioMixer::stop() { run_ = false; if (th_.joinable()) th_.join(); }

void AudioMixer::loop() {
  setThreadPrio(Prio::Sound);
  // the limiter looks 5 ms ahead: the sound goes out 5 ms late so the volume is already down when a peak arrives
  constexpr int LA = 240;
  std::vector<float> delay((size_t)LA * 2, 0.f), req(LA, 1.f);
  size_t dpos = 0;
  std::deque<std::pair<int64_t, float>> mins;   // the smallest gain needed over the next LA samples
  int64_t idx = 0;
  const float rel = 1.f - std::exp(-1.f / (0.25f * SR)), att = 1.f - std::exp(-1.f / (0.0008f * SR));
  std::vector<float> mix((size_t)CHUNK * 2);
  // notes for the log (distorted or silent sound is hard to trace afterwards): every 30 s if the limiter cut peaks, and once when the program sound goes silent while sources are on it
  int chunks = 0, cutChunks = 0, silentRun = 0; float worstGr = 0; bool silentSaid = false;
  while (run_) {
    const int64_t want = (nowUs() - t0_) * SR / 1000000;
    if (want - out_ > SR) out_ = want - CHUNK;   // more than a second behind (the computer stalled): skip ahead rather than rush
    while (run_ && out_ + CHUNK <= want) {
      std::fill(mix.begin(), mix.end(), 0.f);
      const float master = dbLin(masterDb);
      for (auto& s : list()) if (s->toProgram) s->readMix(mix.data(), CHUNK, master);
      { std::lock_guard<std::mutex> l(fxM_); mfx_.run(mix.data(), CHUNK); }   // the master's effects, then the stream limiter
      const float ceil = dbLin(ceilingDb), lim = limiter ? ceil : 1e9f;
      float pkL = 0, pkR = 0, minEnv = 1;
      AudioChunk c; c.pts = out_; c.s.resize((size_t)CHUNK * 2);
      for (int i = 0; i < CHUNK; i++, idx++) {
        const float L = mix[i * 2], R = mix[i * 2 + 1], pk = std::max(std::fabs(L), std::fabs(R));
        const float r = pk > lim ? lim / pk : 1.f;
        while (!mins.empty() && mins.back().second >= r) mins.pop_back();
        mins.emplace_back(idx, r);
        while (mins.front().first < idx - LA) mins.pop_front();
        const float need = mins.front().second;   // the lowest gain needed from the sample going out now to the newest one
        env_ += need < env_ ? (need - env_) * att : (need - env_) * rel;
        if (env_ > req[dpos]) env_ = req[dpos];   // never more than the sample going out allows
        // out: the sample from LA ago, times the gain
        float oL = delay[dpos * 2] * env_, oR = delay[dpos * 2 + 1] * env_;
        delay[dpos * 2] = L; delay[dpos * 2 + 1] = R; req[dpos] = r; dpos = (dpos + 1) % LA;
        if (limiter) { oL = clampd(oL, -ceil, ceil); oR = clampd(oR, -ceil, ceil); }   // the last guard
        c.s[i * 2] = oL; c.s[i * 2 + 1] = oR;
        pkL = std::max(pkL, std::fabs(oL)); pkR = std::max(pkR, std::fabs(oR)); minEnv = std::min(minEnv, env_);
      }
      mPeakL = std::max(mPeakL * 0.9f, pkL); mPeakR = std::max(mPeakR * 0.9f, pkR); gr = -linDb(minEnv);
      chunks++; if (-linDb(minEnv) > 3.f) { cutChunks++; worstGr = std::max(worstGr, -linDb(minEnv)); }
      if (std::max(pkL, pkR) < 1e-4f) silentRun++; else { silentRun = 0; if (silentSaid) { silentSaid = false; LOGW("Program sound is back."); } }
      if (silentRun == 2000 && !silentSaid) {
        int on = 0; for (auto& s : list()) if (s->toProgram && s->live) on++;
        if (on > 0) { silentSaid = true; LOGW("Program sound has been silent for 20 s while %d sound source(s) are on the program (check each source's level, mute and the master).", on); }
      }
      if (chunks >= 3000) {
        if (cutChunks > 30) LOGW("Program sound: the limiter pulled the volume down by up to %.0f dB for %d%% of the last 30 s. The sound is too loud before the limiter: lower the master or the inputs (this is the distortion).", worstGr, cutChunks * 100 / chunks);
        chunks = cutChunks = 0; worstGr = 0;
      }
      { std::lock_guard<std::mutex> l(sinkM_); if (sink_) sink_(c); }
      out_ += CHUNK;
    }
    std::this_thread::sleep_for(std::chrono::milliseconds(4));
  }
}

void AudioMixer::setFx(const FxCfg& c, bool pure) { std::lock_guard<std::mutex> l(fxM_); mfx_.set(c, pure); }

Json AudioMixer::meters() {
  Json j = Json::object(); j["type"] = "levels";
  j["master"] = Json::array(); j["master"].push(linDb(mPeakL)); j["master"].push(linDb(mPeakR)); j["gr"] = (double)gr;
  Json in = Json::array();
  for (auto& s : list()) {
    Json o = Json::object(); o["id"] = s->id(); o["peak"] = Json::array(); o["peak"].push(linDb(s->peakL)); o["peak"].push(linDb(s->peakR));
    o["rms"] = Json::array(); o["rms"].push(linDb(s->rmsL)); o["rms"].push(linDb(s->rmsR));
    o["live"] = (bool)s->live; o["covers"] = (int)s->covers; o["ppm"] = (int)s->ppm; o["fillMs"] = (int)s->fillMs;
    in.push(o);
  }
  j["inputs"] = in; return j;
}

// ---------------------------------------------------------------- Resampler
Resampler::~Resampler() { if (c_) swr_free(&c_); }
int Resampler::run(const AVFrame* in, std::vector<float>& out) {
  const uint64_t key = (uint64_t)in->ch_layout.nb_channels << 56 ^ in->ch_layout.u.mask;
  if (!c_ || in->sample_rate != inRate_ || in->format != inFmt_ || key != inLayoutKey_) {
    if (c_) swr_free(&c_);
    AVChannelLayout st = AV_CHANNEL_LAYOUT_STEREO, il;
    if (av_channel_layout_copy(&il, &in->ch_layout) < 0 || il.nb_channels == 0) av_channel_layout_default(&il, in->ch_layout.nb_channels ? in->ch_layout.nb_channels : 2);
    if (swr_alloc_set_opts2(&c_, &st, AV_SAMPLE_FMT_FLT, SR, &il, (AVSampleFormat)in->format, in->sample_rate, 0, nullptr) < 0 || swr_init(c_) < 0) {
      av_channel_layout_uninit(&il); if (c_) swr_free(&c_); return 0;
    }
    av_channel_layout_uninit(&il);
    inRate_ = in->sample_rate; inFmt_ = in->format; inLayoutKey_ = key;
  }
  const int maxOut = swr_get_out_samples(c_, in->nb_samples) + 32;
  out.resize((size_t)maxOut * 2);
  uint8_t* o[1] = {(uint8_t*)out.data()};
  const int n = swr_convert(c_, o, maxOut, (const uint8_t**)in->extended_data, in->nb_samples);
  return n < 0 ? 0 : n;
}

// ---------------------------------------------------------------- AudioCapture
static int interruptCb(void* p) { return ((std::atomic<bool>*)p)->load() ? 1 : 0; }

void AudioCapture::start() { stop_ = false; th_ = std::thread([this] { loop(); }); }
void AudioCapture::stop() { stop_ = true; if (th_.joinable()) th_.join(); running = false; }

void AudioCapture::loop() {
  setThreadPrio(Prio::Background);   // opening a device (and trying again when it won't open) must never compete with the program; the sound priority is taken only while sound flows
  int tries = 0, waysTried = 0;
  while (!stop_) {
    AVFormatContext* fc = avformat_alloc_context();
    fc->interrupt_callback.callback = interruptCb; fc->interrupt_callback.opaque = &stop_;
    AVDictionary* d = nullptr; for (auto& kv : opts_) av_dict_set(&d, kv.first.c_str(), kv.second.c_str(), 0);
    // A Windows sound device (a USB sound card, a mixer's USB output) that is not told what to deliver sends its own default, which can be a
    // narrow one (16 kHz, or mono) that sounds thin. So it is asked for 48 kHz stereo first, then with its default format, and the way that works is kept.
    // A format chosen by the operator (sample_rate / channels / sample_size in the opts) is tried first; if the device refuses it, the ways below follow.
    const bool dshowWays = fmt_ == "dshow";
    const bool userFmt = dshowWays && (opts_.count("sample_rate") || opts_.count("channels") || opts_.count("sample_size"));
    const int kWays = userFmt ? 5 : 4;   // (userFmt: 0 is the chosen format) then: 48 kHz stereo + 20 ms buffer; 48 kHz stereo; the device's own format + 20 ms buffer; the device's own format
    const int w = userFmt ? way_ - 1 : way_;
    if (dshowWays && w >= 0) {
      av_dict_set(&d, "sample_rate", nullptr, 0); av_dict_set(&d, "channels", nullptr, 0); av_dict_set(&d, "sample_size", nullptr, 0);
      if (w <= 1) { av_dict_set(&d, "sample_rate", "48000", 0); av_dict_set(&d, "channels", "2", 0); }
      if (w == 0 || w == 2) av_dict_set(&d, "audio_buffer_size", "20", 0);
    }
    const AVInputFormat* f = fmt_.empty() ? nullptr : av_find_input_format(fmt_.c_str());
    int r = avformat_open_input(&fc, url_.c_str(), f, &d);
    av_dict_free(&d);
    AVCodecContext* dc = nullptr; int si = -1;
    if (r >= 0) r = avformat_find_stream_info(fc, nullptr);
    if (r >= 0) { si = av_find_best_stream(fc, AVMEDIA_TYPE_AUDIO, -1, -1, nullptr, 0); if (si < 0) r = si; }
    if (r >= 0) {
      const AVCodec* c = avcodec_find_decoder(fc->streams[si]->codecpar->codec_id);
      dc = c ? avcodec_alloc_context3(c) : nullptr;
      if (!dc) r = AVERROR_DECODER_NOT_FOUND;
      else { avcodec_parameters_to_context(dc, fc->streams[si]->codecpar); r = avcodec_open2(dc, c, nullptr); }
    }
    if (r < 0) {
      { std::lock_guard<std::mutex> l(m_); err_ = averr(r); }
      if (dshowWays && waysTried < kWays - 1) {   // the next way of opening it, straight away
        if (dc) avcodec_free_context(&dc);
        avformat_close_input(&fc); waysTried++; way_ = (way_ + 1) % kWays; continue; }
      waysTried = 0;   // every way was tried: wait, then go round again
      if (tries++ == 0) LOGW("Sound input \"%s\" can't be opened (%s); trying again every 2 s", dst_->name().c_str(), averr(r).c_str());
      if (dc) avcodec_free_context(&dc);
      avformat_close_input(&fc);
      for (int i = 0, n = tries < 10 ? 20 : 100; i < n && !stop_; i++) std::this_thread::sleep_for(std::chrono::milliseconds(100));   // 2 s at first, then every 10 s
      continue;
    }
    setThreadPrio(Prio::Sound);
    if (tries) LOGI("Sound input \"%s\" is back", dst_->name().c_str());
    tries = 0; waysTried = 0; running = true; { std::lock_guard<std::mutex> l(m_); err_.clear(); }
    LOGI("Sound input \"%s\": %d Hz, %d channels%s", dst_->name().c_str(), dc->sample_rate, dc->ch_layout.nb_channels, dshowWays ? (w < 0 ? " (the format you chose)" : w <= 1 ? " (asked for 48 kHz stereo)" : " (the device's own format)") : "");
    Resampler rs; std::vector<float> tmp;
    AVPacket* pk = av_packet_alloc(); AVFrame* fr = av_frame_alloc();
    const bool realtimeFile = fmt_ == "lavfi" || fmt_.empty();   // a test tone or a file is read at its own speed
    const int64_t t0 = nowUs(); int64_t samples = 0;
    while (!stop_) {
      r = av_read_frame(fc, pk);
      if (r == AVERROR(EAGAIN)) { std::this_thread::sleep_for(std::chrono::milliseconds(2)); continue; }
      if (r < 0) break;
      if (pk->stream_index == si && avcodec_send_packet(dc, pk) >= 0) {
        while (avcodec_receive_frame(dc, fr) >= 0) {
          const int n = rs.run(fr, tmp);
          if (n > 0) {
            if (realtimeFile) { samples += n; sleepUntilUs(t0 + samples * 1000000 / SR - 20000); }
            dst_->write(tmp.data(), n);
          }
        }
      }
      av_packet_unref(pk);
    }
    av_packet_free(&pk); av_frame_free(&fr); avcodec_free_context(&dc); avformat_close_input(&fc);
    running = false; setThreadPrio(Prio::Background);
    if (!stop_) { LOGW("Sound input \"%s\" stopped (%s); trying again", dst_->name().c_str(), averr(r).c_str()); std::this_thread::sleep_for(std::chrono::milliseconds(500)); }
  }
}

}  // namespace rs
