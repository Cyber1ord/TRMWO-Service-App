#include "NdiIn.h"
#include "NdiLib.h"
#include <QMutexLocker>
#include <chrono>
#include <cstring>
#include <map>
#include <string>

bool NdiIn::start() {
  if (th_.joinable()) return true;
  NdiLib& L = ndiLib();
  if (!L.ok || !L.find_create_v2) { why_ = L.why.isEmpty() ? "NDI is not available." : L.why; return false; }
  quit_ = false;
  th_ = std::thread([this] { run(); });
  return true;
}

void NdiIn::stop() {
  quit_ = true;
  if (th_.joinable()) th_.join();
  QMutexLocker l(&m_);
  img_ = QImage();
  state_ = "off";
}

void NdiIn::choose(const QString& name) { QMutexLocker l(&m_); want_ = name; if (name.isEmpty()) { img_ = QImage(); state_ = "searching"; } }
QStringList NdiIn::sources() { QMutexLocker l(&m_); return found_; }
QImage NdiIn::frame() { QMutexLocker l(&m_); return img_; }   // QImage copies are cheap (shared) and the worker makes a fresh one each time
QString NdiIn::state() { QMutexLocker l(&m_); return state_; }

void NdiIn::run() {
  NdiLib& L = ndiLib();
  NDIlib_find_create_t fc{true, nullptr, nullptr};
  void* find = L.find_create_v2(&fc);
  void* recv = nullptr;
  std::string connected;
  int64_t lastFrame = 0;
  int ticks = 0;
  { QMutexLocker l(&m_); state_ = "searching"; }
  while (!quit_) {
    // the list of sources, now and then
    if (find && (ticks++ % 10 == 0)) {
      L.find_wait(find, 0);
      uint32_t n = 0;
      const NDIlib_source_t* s = L.find_sources(find, &n);
      QStringList names;
      static thread_local std::map<std::string, std::string> urls;
      urls.clear();
      for (uint32_t i = 0; i < n; ++i) { names << QString::fromUtf8(s[i].p_ndi_name); urls[s[i].p_ndi_name] = s[i].p_url_address ? s[i].p_url_address : ""; }
      QString want;
      { QMutexLocker l(&m_); found_ = names; want = want_; }
      const std::string w = want.toStdString();
      if (w != connected) {
        if (recv) { L.recv_destroy(recv); recv = nullptr; }
        connected.clear();
        if (!w.empty() && urls.count(w)) {
          static thread_local std::string nm, url;
          nm = w; url = urls[w];
          NDIlib_recv_create_v3_t rc{{nm.c_str(), url.c_str()}, 0 /* BGRX_BGRA */, 100 /* highest */, false, "Revival Studio Timer"};
          recv = L.recv_create(&rc);
          if (recv) { connected = w; lastFrame = 0; }
        }
      }
    }
    if (!recv) { QMutexLocker l(&m_); state_ = want_.isEmpty() ? "searching" : "waiting for the source"; std::this_thread::sleep_for(std::chrono::milliseconds(50)); continue; }
    NDIlib_video_frame_v2_t v{};
    const int type = L.recv_capture(recv, &v, nullptr, nullptr, 60);
    if (type == 1 && v.p_data && v.xres > 0 && v.yres > 0) {   // video
      QImage img(v.xres, v.yres, QImage::Format_RGB32);
      for (int y = 0; y < v.yres; ++y) memcpy(img.scanLine(y), v.p_data + (size_t)y * v.line_stride_in_bytes, (size_t)v.xres * 4);
      L.recv_free_video(recv, &v);
      QMutexLocker l(&m_);
      img_ = img; state_ = "receiving"; lastFrame = 0;
    } else if (type == 0) {   // nothing arrived in 60 ms
      if (++lastFrame > 50) { QMutexLocker l(&m_); state_ = "no picture (lost?)"; }
    }
  }
  if (recv) L.recv_destroy(recv);
  if (find) L.find_destroy(find);
}
