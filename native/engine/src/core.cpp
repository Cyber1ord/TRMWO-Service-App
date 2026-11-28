#include "core.hpp"

#ifdef _WIN32
#include <windows.h>
#else
#include <pthread.h>
#include <sys/resource.h>
#include <unistd.h>
#include <cerrno>
#include <algorithm>
#if defined(__linux__)
#include <sys/syscall.h>
#endif
#endif

#include <cstdio>
#include <cstring>

namespace rs {

std::atomic<int64_t> testClockUs{0};

static std::mutex emitM;
static EmitFn emitter;
void setEmitter(EmitFn f) { std::lock_guard<std::mutex> l(emitM); emitter = std::move(f); }
void emit(const Json& j) {
  EmitFn f;
  { std::lock_guard<std::mutex> l(emitM); f = emitter; }
  if (f) f(j);
}
void logf(const char* level, const char* fmt, ...) {
  char b[1024]; va_list a; va_start(a, fmt); vsnprintf(b, sizeof b, fmt, a); va_end(a);
  fprintf(stderr, "[%s] %s\n", level, b); fflush(stderr);
  Json j = Json::object(); j["type"] = "log"; j["level"] = level; j["message"] = b; emit(j);
}
std::string averr(int e) { char b[AV_ERROR_MAX_STRING_SIZE] = {0}; av_strerror(e, b, sizeof b); return b; }

static void ffLogCb(void* p, int level, const char* fmt, va_list vl) {
  if (level == AV_LOG_WARNING && fmt && (strstr(fmt, "Unexpected stream") || strstr(fmt, "App field don't match"))) rtmpWrongKey() = true;
  va_list c; va_copy(c, vl); av_log_default_callback(p, level, fmt, c); va_end(c);
}
void installFfmpegLog() { av_log_set_callback(ffLogCb); }

FrameRef newVideoFrame(int w, int h, AVPixelFormat fmt) {
  AVFrame* f = av_frame_alloc();
  f->width = w; f->height = h; f->format = fmt;
  if (av_frame_get_buffer(f, 32) < 0) { av_frame_free(&f); return nullptr; }
  return shareFrame(f);
}

bool Scaler::setup(int sw, int sh, int sf, int dw, int dh, int df, int flags) {
  if (c_ && sw == sw_ && sh == sh_ && sf == sf_ && dw == dw_ && dh == dh_ && df == df_ && flags == fl_) return true;
  if (c_) sws_freeContext(c_);
  c_ = sws_getContext(sw, sh, (AVPixelFormat)sf, dw, dh, (AVPixelFormat)df, flags, nullptr, nullptr, nullptr);
  sw_ = sw; sh_ = sh; sf_ = sf; dw_ = dw; dh_ = dh; df_ = df; fl_ = flags;
  return c_ != nullptr;
}
bool Scaler::run(const AVFrame* src, AVFrame* dst, int flags) {
  if (!setup(src->width, src->height, src->format, dst->width, dst->height, dst->format, flags)) return false;
  return sws_scale(c_, src->data, src->linesize, 0, src->height, dst->data, dst->linesize) > 0;
}
// part of the source into a rectangle of the destination. Both are planar YUV (inputs are kept as 4:2:0); plane pointers are moved to the
// corners, at even positions so the colour planes line up.
bool Scaler::runInto(const AVFrame* src, double cx, double cy, double cw, double ch, AVFrame* dst, int dx, int dy, int dw, int dh, int flags) {
  const AVPixFmtDescriptor* sd = av_pix_fmt_desc_get((AVPixelFormat)src->format);
  const AVPixFmtDescriptor* dd = av_pix_fmt_desc_get((AVPixelFormat)dst->format);
  if (!sd || !dd || !(sd->flags & AV_PIX_FMT_FLAG_PLANAR) || !(dd->flags & AV_PIX_FMT_FLAG_PLANAR)) return false;
  int sx = ((int)(clampd(cx, 0, 1) * src->width)) & ~1, sy = ((int)(clampd(cy, 0, 1) * src->height)) & ~1;
  int sw = ((int)(clampd(cw, 0, 1) * src->width)) & ~1, sh = ((int)(clampd(ch, 0, 1) * src->height)) & ~1;
  if (sx + sw > src->width) sw = (src->width - sx) & ~1;
  if (sy + sh > src->height) sh = (src->height - sy) & ~1;
  // the part of the box that is inside the picture (a box can hang over the edge)
  dx &= ~1; dy &= ~1; dw &= ~1; dh &= ~1;
  if (sw < 2 || sh < 2 || dw < 2 || dh < 2) return false;
  if (dx < 0 || dy < 0 || dx + dw > dst->width || dy + dh > dst->height) {
    int x0 = dx < 0 ? 0 : dx, y0 = dy < 0 ? 0 : dy, x1 = dx + dw > dst->width ? dst->width : dx + dw, y1 = dy + dh > dst->height ? dst->height : dy + dh;
    if (x1 - x0 < 2 || y1 - y0 < 2) return false;
    double fx = (double)sw / dw, fy = (double)sh / dh;
    sx += ((int)((x0 - dx) * fx)) & ~1; sy += ((int)((y0 - dy) * fy)) & ~1; sw = ((int)((x1 - x0) * fx)) & ~1; sh = ((int)((y1 - y0) * fy)) & ~1;
    dx = x0 & ~1; dy = y0 & ~1; dw = (x1 - x0) & ~1; dh = (y1 - y0) & ~1;
    if (sw < 2 || sh < 2 || dw < 2 || dh < 2) return false;
  }
  const uint8_t* sp[4] = {0}; uint8_t* dp[4] = {0};
  for (int i = 0; i < 4 && src->data[i]; i++) { bool c = i == 1 || i == 2; sp[i] = src->data[i] + (c ? sy >> sd->log2_chroma_h : sy) * src->linesize[i] + (c ? sx >> sd->log2_chroma_w : sx); }
  for (int i = 0; i < 4 && dst->data[i]; i++) { bool c = i == 1 || i == 2; dp[i] = dst->data[i] + (c ? dy >> dd->log2_chroma_h : dy) * dst->linesize[i] + (c ? dx >> dd->log2_chroma_w : dx); }
  if (!setup(sw, sh, src->format, dw, dh, dst->format, flags)) return false;
  return sws_scale(c_, sp, src->linesize, 0, sh, dp, dst->linesize) > 0;
}

void setThreadPrio(Prio p) {
#ifdef _WIN32
  SetThreadPriority(GetCurrentThread(), p == Prio::Sound ? THREAD_PRIORITY_TIME_CRITICAL : p == Prio::Program ? THREAD_PRIORITY_ABOVE_NORMAL : THREAD_PRIORITY_BELOW_NORMAL);
#elif defined(__APPLE__)
  pthread_set_qos_class_self_np(p == Prio::Sound ? QOS_CLASS_USER_INTERACTIVE : p == Prio::Program ? QOS_CLASS_USER_INTERACTIVE : QOS_CLASS_USER_INITIATED, 0);
#else
  if (p == Prio::Sound) { sched_param sp{}; sp.sched_priority = 10; if (pthread_setschedparam(pthread_self(), SCHED_FIFO, &sp) == 0) return; }
  // without rights to raise a thread, the others are lowered instead (always allowed), which gives sound the same lead
  // the encoders a little below the engine's own sound and program, but still at least as high as ordinary programs
  if (p == Prio::Background) { errno = 0; const int base = getpriority(PRIO_PROCESS, 0); if (errno == 0) setpriority(PRIO_PROCESS, (id_t)syscall(SYS_gettid), std::min(base + 5, 0)); }
#endif
}
void fillBlackFrame(AVFrame* f) {
  for (int y = 0; y < f->height; y++) memset(f->data[0] + y * f->linesize[0], 16, f->width);
  for (int p = 1; p < 3; p++) for (int y = 0; y < f->height / 2; y++) memset(f->data[p] + y * f->linesize[p], 128, f->width / 2);
}
std::string fourccName(uint32_t f) { std::string s(4, ' '); for (int i = 0; i < 4; i++) s[i] = (char)((f >> (8 * i)) & 255); return s; }

}  // namespace rs
