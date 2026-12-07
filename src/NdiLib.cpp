#include "NdiLib.h"
#include <QCoreApplication>
#include <QDir>
#ifdef _WIN32
#include <windows.h>
#endif

NdiLib& ndiLib() {
  static NdiLib L;
  static bool tried = false;
  if (tried) return L;
  tried = true;
#ifdef _WIN32
  const QString dll = QDir::toNativeSeparators(QCoreApplication::applicationDirPath() + "/Processing.NDI.Lib.x64.dll");
  HMODULE h = LoadLibraryW((const wchar_t*)dll.utf16());
  if (!h) h = LoadLibraryA("Processing.NDI.Lib.x64.dll");   // an NDI install on this computer
  if (!h) { L.why = "The NDI runtime was not found next to the program."; return L; }
#define S(f, n) *(void**)&L.f = (void*)GetProcAddress(h, n)
  S(initialize, "NDIlib_initialize"); S(send_create, "NDIlib_send_create"); S(send_video, "NDIlib_send_send_video_v2"); S(send_destroy, "NDIlib_send_destroy");
  S(find_create_v2, "NDIlib_find_create_v2"); S(find_wait, "NDIlib_find_wait_for_sources"); S(find_sources, "NDIlib_find_get_current_sources"); S(find_destroy, "NDIlib_find_destroy");
  S(recv_create, "NDIlib_recv_create_v3"); S(recv_capture, "NDIlib_recv_capture_v2"); S(recv_free_video, "NDIlib_recv_free_video_v2");
  S(recv_free_audio, "NDIlib_recv_free_audio_v2"); S(recv_free_meta, "NDIlib_recv_free_metadata"); S(recv_destroy, "NDIlib_recv_destroy");
#undef S
  if (!L.initialize || !L.send_create || !L.send_video || !L.send_destroy || !L.find_create_v2 || !L.recv_create || !L.recv_capture) { L.why = "The NDI runtime is too old."; return L; }
  if (!L.initialize()) { L.why = "NDI can't start on this computer."; return L; }
  L.ok = true;
#else
  L.why = "NDI is built for Windows.";
#endif
  return L;
}
