#include "ndi.hpp"

#include <cstring>
#include <mutex>
#ifdef _WIN32
#include <windows.h>
#else
#include <dlfcn.h>
#endif

namespace rs {

// ---- the parts of the NDI SDK (v5/v6) the engine uses, declared here so the SDK is not needed to build ----
struct NDIlib_source_t { const char* p_ndi_name; const char* p_url_address; };
struct NDIlib_find_create_t { bool show_local_sources; const char* p_groups; const char* p_extra_ips; };
struct NDIlib_recv_create_v3_t { NDIlib_source_t source_to_connect_to; int color_format; int bandwidth; bool allow_video_fields; const char* p_ndi_recv_name; };
struct NDIlib_video_frame_v2_t {
  int xres, yres; uint32_t FourCC; int frame_rate_N, frame_rate_D; float picture_aspect_ratio; int frame_format_type;
  int64_t timecode; uint8_t* p_data; int line_stride_in_bytes; const char* p_metadata; int64_t timestamp;
};
struct NDIlib_audio_frame_v2_t { int sample_rate, no_channels, no_samples; int64_t timecode; float* p_data; int channel_stride_in_bytes; const char* p_metadata; int64_t timestamp; };
struct NDIlib_metadata_frame_t { int length; int64_t timecode; char* p_data; };
struct NDIlib_send_create_t { const char* p_ndi_name; const char* p_groups; bool clock_video, clock_audio; };
constexpr uint32_t FCC(char a, char b, char c, char d) { return (uint32_t)a | (uint32_t)b << 8 | (uint32_t)c << 16 | (uint32_t)d << 24; }
enum { NDI_NONE = 0, NDI_VIDEO = 1, NDI_AUDIO = 2, NDI_META = 3, NDI_ERROR = 4 };
enum { NDI_COLOR_UYVY_BGRA = 1, NDI_BW_HIGHEST = 100, NDI_PROGRESSIVE = 1 };

struct NdiLib {
  bool ok = false; std::string why;
  bool (*initialize)();
  void* (*find_create_v2)(const NDIlib_find_create_t*);
  bool (*find_wait_for_sources)(void*, uint32_t);
  const NDIlib_source_t* (*find_get_current_sources)(void*, uint32_t*);
  void (*find_destroy)(void*);
  void* (*recv_create_v3)(const NDIlib_recv_create_v3_t*);
  int (*recv_capture_v2)(void*, NDIlib_video_frame_v2_t*, NDIlib_audio_frame_v2_t*, NDIlib_metadata_frame_t*, uint32_t);
  void (*recv_free_video_v2)(void*, const NDIlib_video_frame_v2_t*);
  void (*recv_free_audio_v2)(void*, const NDIlib_audio_frame_v2_t*);
  void (*recv_free_metadata)(void*, const NDIlib_metadata_frame_t*);
  void (*recv_destroy)(void*);
  void* (*send_create)(const NDIlib_send_create_t*);
  void (*send_send_video_v2)(void*, const NDIlib_video_frame_v2_t*);
  void (*send_send_audio_v2)(void*, const NDIlib_audio_frame_v2_t*);
  void (*send_destroy)(void*);
};

static NdiLib& lib() {
  static NdiLib L; static std::once_flag once;
  std::call_once(once, [] {
    void* h = nullptr;
#ifdef _WIN32
    // the copy that comes with RS (next to rs-engine.exe) first, then any NDI install on this computer
    char me[MAX_PATH] = {0}; DWORD len = GetModuleFileNameA(nullptr, me, MAX_PATH);
    if (len > 0 && len < MAX_PATH) { std::string d(me); size_t k = d.find_last_of("\\/"); if (k != std::string::npos) h = (void*)LoadLibraryA((d.substr(0, k) + "\\Processing.NDI.Lib.x64.dll").c_str()); }
    if (!h) {
      const char* env = getenv("NDI_RUNTIME_DIR_V6"); if (!env) env = getenv("NDI_RUNTIME_DIR_V5");
      std::string p = env ? std::string(env) + "\\Processing.NDI.Lib.x64.dll" : "Processing.NDI.Lib.x64.dll";
      h = (void*)LoadLibraryA(p.c_str()); if (!h) h = (void*)LoadLibraryA("Processing.NDI.Lib.x64.dll");
    }
    auto sym = [&](const char* n) { return (void*)GetProcAddress((HMODULE)h, n); };
#else
    for (const char* n : {"libndi.dylib", "/usr/local/lib/libndi.dylib", "/Library/NDI SDK for Apple/lib/macOS/libndi.dylib", "libndi.so.6", "libndi.so.5", "libndi.so"}) { h = dlopen(n, RTLD_NOW); if (h) break; }
    auto sym = [&](const char* n) { return dlsym(h, n); };
#endif
    if (!h) { L.why = "The NDI runtime was not found (it normally comes with Revival Studio)."; return; }
#define S(f, n) *(void**)&L.f = sym(n)
    S(initialize, "NDIlib_initialize"); S(find_create_v2, "NDIlib_find_create_v2"); S(find_wait_for_sources, "NDIlib_find_wait_for_sources");
    S(find_get_current_sources, "NDIlib_find_get_current_sources"); S(find_destroy, "NDIlib_find_destroy"); S(recv_create_v3, "NDIlib_recv_create_v3");
    S(recv_capture_v2, "NDIlib_recv_capture_v2"); S(recv_free_video_v2, "NDIlib_recv_free_video_v2"); S(recv_free_audio_v2, "NDIlib_recv_free_audio_v2");
    S(recv_free_metadata, "NDIlib_recv_free_metadata"); S(recv_destroy, "NDIlib_recv_destroy"); S(send_create, "NDIlib_send_create");
    S(send_send_video_v2, "NDIlib_send_send_video_v2"); S(send_send_audio_v2, "NDIlib_send_send_audio_v2"); S(send_destroy, "NDIlib_send_destroy");
#undef S
    if (!L.initialize || !L.recv_create_v3 || !L.recv_capture_v2 || !L.send_create) { L.why = "The NDI runtime is too old."; return; }
    if (!L.initialize()) { L.why = "NDI can't start on this computer (its processor is not supported)."; return; }
    L.ok = true;
  });
  return L;
}

bool ndiAvailable(std::string* why) { auto& L = lib(); if (why) *why = L.why; return L.ok; }

Json ndiSources(int waitMs) {
  Json a = Json::array(); auto& L = lib();
  if (!L.ok || !L.find_create_v2) return a;
  NDIlib_find_create_t fc{true, nullptr, nullptr};
  void* f = L.find_create_v2(&fc); if (!f) return a;
  L.find_wait_for_sources(f, (uint32_t)waitMs);
  uint32_t n = 0; const NDIlib_source_t* s = L.find_get_current_sources(f, &n);
  for (uint32_t i = 0; i < n; i++) { Json o = Json::object(); o["id"] = s[i].p_ndi_name ? s[i].p_ndi_name : ""; o["name"] = o["id"]; a.push(o); }
  L.find_destroy(f);
  return a;
}

class NdiInput : public VideoInput {
 public:
  using VideoInput::VideoInput;
 protected:
  void loop() override {
    auto& L = lib();
    if (!L.ok) { setError(L.why); LOGW("NDI \"%s\": %s", spec_.name.c_str(), L.why.c_str()); return; }
    NDIlib_recv_create_v3_t rc{}; rc.source_to_connect_to.p_ndi_name = spec_.url.c_str(); rc.color_format = NDI_COLOR_UYVY_BGRA;
    rc.bandwidth = NDI_BW_HIGHEST; rc.allow_video_fields = false; rc.p_ndi_recv_name = "Revival Studio";
    void* rv = L.recv_create_v3(&rc);
    if (!rv) { setError("can't connect"); return; }
    std::shared_ptr<AudioSource> as;
    std::vector<float> st;
    Scaler sc;
    int64_t lastVid = 0;
    while (!stop_) {
      NDIlib_video_frame_v2_t v{}; NDIlib_audio_frame_v2_t a{}; NDIlib_metadata_frame_t m{};
      const int t = L.recv_capture_v2(rv, &v, &a, &m, 200);
      if (t == NDI_VIDEO) {
        AVFrame* src = av_frame_alloc(); src->width = v.xres; src->height = v.yres;
        src->format = v.FourCC == FCC('B', 'G', 'R', 'A') || v.FourCC == FCC('B', 'G', 'R', 'X') ? AV_PIX_FMT_BGRA : v.FourCC == FCC('R', 'G', 'B', 'A') || v.FourCC == FCC('R', 'G', 'B', 'X') ? AV_PIX_FMT_RGBA : AV_PIX_FMT_UYVY422;
        src->data[0] = v.p_data; src->linesize[0] = v.line_stride_in_bytes;
        auto out = newVideoFrame(v.xres & ~1, v.yres & ~1);
        if (out && sc.run(src, out.get())) { w = out->width; h = out->height; connected = true; publish(out); }
        av_frame_free(&src);
        L.recv_free_video_v2(rv, &v); lastVid = nowUs();
      } else if (t == NDI_AUDIO) {
        if (spec_.audio && mix_ && a.no_samples > 0 && a.sample_rate == SR) {   // NDI sound is 48 kHz planar float almost always
          if (!as) as = mix_->add(spec_.id, spec_.name);
          st.resize((size_t)a.no_samples * 2);
          const float* l = a.p_data; const float* r = a.no_channels > 1 ? (const float*)((const uint8_t*)a.p_data + a.channel_stride_in_bytes) : l;
          for (int i = 0; i < a.no_samples; i++) { st[i * 2] = l[i]; st[i * 2 + 1] = r[i]; }
          as->write(st.data(), a.no_samples);
        }
        L.recv_free_audio_v2(rv, &a);
      } else if (t == NDI_META) {
        L.recv_free_metadata(rv, &m);
      }
      if (lastVid && nowUs() - lastVid > 3000000) connected = false;
    }
    L.recv_destroy(rv);
    if (as) mix_->remove(spec_.id);
  }
};

std::unique_ptr<VideoInput> makeNdiInput(const InputSpec& s, AudioMixer* mix) { return std::make_unique<NdiInput>(s, mix); }

NdiSender::NdiSender(const std::string& name) {
  auto& L = lib(); if (!L.ok) return;
  NDIlib_send_create_t c{name.c_str(), nullptr, false, false};
  send_ = L.send_create(&c);
}
NdiSender::~NdiSender() { if (send_) lib().send_destroy(send_); }
void NdiSender::video(const AVFrame* f, int fpsN, int fpsD) {
  if (!send_) return;
  if (!uyvy_ || uyvy_->width != f->width || uyvy_->height != f->height) uyvy_ = newVideoFrame(f->width, f->height, AV_PIX_FMT_UYVY422);
  if (!uyvy_ || !sc_.run(f, uyvy_.get(), SWS_POINT)) return;
  NDIlib_video_frame_v2_t v{}; v.xres = f->width; v.yres = f->height; v.FourCC = FCC('U', 'Y', 'V', 'Y'); v.frame_rate_N = fpsN; v.frame_rate_D = fpsD;
  v.picture_aspect_ratio = (float)f->width / f->height; v.frame_format_type = NDI_PROGRESSIVE; v.timecode = INT64_MAX; v.p_data = uyvy_->data[0];
  v.line_stride_in_bytes = uyvy_->linesize[0];
  lib().send_send_video_v2(send_, &v);
}
void NdiSender::audio(const float* s, int frames) {
  if (!send_) return;
  planar_.resize((size_t)frames * 2);
  for (int i = 0; i < frames; i++) { planar_[i] = s[i * 2]; planar_[frames + i] = s[i * 2 + 1]; }
  NDIlib_audio_frame_v2_t a{}; a.sample_rate = SR; a.no_channels = 2; a.no_samples = frames; a.timecode = INT64_MAX; a.p_data = planar_.data(); a.channel_stride_in_bytes = frames * 4;
  lib().send_send_audio_v2(send_, &a);
}

}  // namespace rs

namespace rs {

NdiBackend makeNdiBackend(const std::string& name, std::string* err) {
  NdiBackend b;
  std::string why;
  if (!ndiAvailable(&why)) { *err = why.empty() ? "The NDI runtime was not found (it normally comes with Revival Studio)." : why; return b; }
  auto s = std::make_shared<NdiSender>(name);
  if (!s->ok()) { *err = "NDI output can't start (the NDI runtime refused to open a sender)."; return b; }
  b.video = [s](const AVFrame* f, int n, int d) { s->video(f, n, d); };
  b.audio = [s](const float* a, int frames) { s->audio(a, frames); };
  return b;
}

NdiOut::NdiOut(NdiBackend b) : b_(std::move(b)) {
  vTh_ = std::thread([this] { setThreadPrio(Prio::Background); vLoop(); });
  aTh_ = std::thread([this] { setThreadPrio(Prio::Background); aLoop(); });
}
NdiOut::~NdiOut() {
  stop_ = true;
  { std::lock_guard<std::mutex> l(vm_); vcv_.notify_all(); }
  { std::lock_guard<std::mutex> l(am_); acv_.notify_all(); }
  if (vTh_.joinable()) vTh_.join();
  if (aTh_.joinable()) aTh_.join();
}
void NdiOut::pushVideo(const FrameRef& f, int fpsN, int fpsD) {
  std::lock_guard<std::mutex> l(vm_);
  if (vPend_) vDropped++;   // the sender hasn't taken the last one yet: the newest replaces it
  vPend_ = f; fN_ = fpsN; fD_ = fpsD; vcv_.notify_one();
}
void NdiOut::pushAudio(const float* s, int frames) {
  std::lock_guard<std::mutex> l(am_);
  if (aq_.size() >= 30) { aq_.pop_front(); aDropped++; }   // 0.3 s of sound waiting: NDI is stuck, keep the newest (so the sound stays in step with the picture)
  aq_.emplace_back(s, s + (size_t)frames * 2); acv_.notify_one();
}
void NdiOut::vLoop() {
  while (!stop_) {
    FrameRef f; int n, d;
    {
      std::unique_lock<std::mutex> l(vm_);
      vcv_.wait(l, [&] { return stop_ || vPend_; });
      if (stop_) return;
      f = std::move(vPend_); vPend_.reset(); n = fN_; d = fD_;
    }
    w = f->width; h = f->height;   // always the program's own size
    if (b_.video) b_.video(f.get(), n, d);
    vSent++;
    // for the log: what is NDI getting? (a black picture is the program being black, not NDI). Said once after 3 s, then only when it turns black or comes back.
    if (vSent % 30 == 5 && f->data[0] && (f->format == AV_PIX_FMT_YUV420P || f->format == AV_PIX_FMT_NV12 || f->format == AV_PIX_FMT_YUVJ420P)) {
      int64_t sum = 0, cnt = 0; for (int y = 0; y < f->height; y += 16) for (int x = 0; x < f->width; x += 16) { sum += f->data[0][(size_t)y * f->linesize[0] + x]; cnt++; }
      const int br = cnt ? (int)(sum / cnt) : 0; const bool blk = br < 20;   // limited range black is 16
      if (!said_) { said_ = true; blk_ = blk; LOGW("NDI is sending %dx%d at %d fps. Picture brightness %d of 255%s", f->width, f->height, d ? n / d : n, br, blk ? ": the picture is BLACK (the program itself is black: check the cameras and the program)." : "."); }
      else if (blk != blk_) { blk_ = blk; LOGW(blk ? "NDI picture turned black (the program is black, brightness %d)." : "NDI picture is back (brightness %d).", br); }
    }
  }
}
void NdiOut::aLoop() {
  while (!stop_) {
    std::vector<float> a;
    {
      std::unique_lock<std::mutex> l(am_);
      acv_.wait(l, [&] { return stop_ || !aq_.empty(); });
      if (stop_) return;
      a = std::move(aq_.front()); aq_.pop_front();
    }
    if (b_.audio) b_.audio(a.data(), (int)(a.size() / 2));
    aSent++;
  }
}

}  // namespace rs
