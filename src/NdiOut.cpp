#include "NdiOut.h"
#include <QCoreApplication>
#include <QDir>
#include <cstdint>
#ifdef _WIN32
#include <windows.h>
#endif

// the few parts of the NDI SDK used here, declared locally so the SDK is not needed to build
namespace {
struct NDIlib_send_create_t { const char* p_ndi_name; const char* p_groups; bool clock_video, clock_audio; };
struct NDIlib_video_frame_v2_t {
  int xres, yres; uint32_t FourCC; int frame_rate_N, frame_rate_D; float picture_aspect_ratio; int frame_format_type;
  int64_t timecode; uint8_t* p_data; int line_stride_in_bytes; const char* p_metadata; int64_t timestamp;
};
constexpr uint32_t FCC(char a, char b, char c, char d) { return (uint32_t)a | (uint32_t)b << 8 | (uint32_t)c << 16 | (uint32_t)d << 24; }
struct Lib {
  bool tried = false, ok = false;
  QString why;
  bool (*initialize)() = nullptr;
  void* (*send_create)(const NDIlib_send_create_t*) = nullptr;
  void (*send_video)(void*, const NDIlib_video_frame_v2_t*) = nullptr;
  void (*send_destroy)(void*) = nullptr;
};
Lib& lib() {
  static Lib L;
  if (L.tried) return L;
  L.tried = true;
#ifdef _WIN32
  const QString dll = QCoreApplication::applicationDirPath() + "/Processing.NDI.Lib.x64.dll";
  HMODULE h = LoadLibraryW((const wchar_t*)QDir::toNativeSeparators(dll).utf16());
  if (!h) h = LoadLibraryA("Processing.NDI.Lib.x64.dll");   // an NDI install on this computer
  if (!h) { L.why = "The NDI runtime was not found next to the program."; return L; }
  L.initialize = (bool (*)())GetProcAddress(h, "NDIlib_initialize");
  L.send_create = (void* (*)(const NDIlib_send_create_t*))GetProcAddress(h, "NDIlib_send_create");
  L.send_video = (void (*)(void*, const NDIlib_video_frame_v2_t*))GetProcAddress(h, "NDIlib_send_send_video_v2");
  L.send_destroy = (void (*)(void*))GetProcAddress(h, "NDIlib_send_destroy");
  if (!L.initialize || !L.send_create || !L.send_video || !L.send_destroy) { L.why = "The NDI runtime is too old."; return L; }
  if (!L.initialize()) { L.why = "NDI can't start on this computer."; return L; }
  L.ok = true;
#else
  L.why = "NDI output is built for Windows.";
#endif
  return L;
}
}  // namespace

bool NdiOut::start(const QString& name) {
  stop();
  Lib& L = lib();
  if (!L.ok) { why_ = L.why; return false; }
  const QByteArray n = name.toUtf8();
  NDIlib_send_create_t c{n.constData(), nullptr, false, false};
  sender_ = L.send_create(&c);
  if (!sender_) { why_ = "NDI could not start the output."; return false; }
  why_.clear();
  return true;
}

void NdiOut::stop() {
  if (sender_) { lib().send_destroy(sender_); sender_ = nullptr; }
}

void NdiOut::send(const QImage& img) {
  if (!sender_ || img.isNull()) return;
  NDIlib_video_frame_v2_t v{};
  v.xres = img.width(); v.yres = img.height();
  v.FourCC = FCC('B', 'G', 'R', 'A');
  v.frame_rate_N = 15; v.frame_rate_D = 1;
  v.picture_aspect_ratio = (float)img.width() / img.height();
  v.frame_format_type = 1;   // progressive
  v.timecode = INT64_MAX;    // let NDI stamp it
  v.p_data = const_cast<uint8_t*>(img.constBits());
  v.line_stride_in_bytes = (int)img.bytesPerLine();
  lib().send_video(sender_, &v);
}
