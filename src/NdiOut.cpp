#include "NdiOut.h"
#include "NdiLib.h"
#include <chrono>

bool NdiOut::start(const QString& name) {
  stop();
  NdiLib& L = ndiLib();
  if (!L.ok) { why_ = L.why; return false; }
  const QByteArray n = name.toUtf8();
  NDIlib_send_create_t c{n.constData(), nullptr, false, false};
  sender_ = L.send_create(&c);
  if (!sender_) { why_ = "NDI could not start the output."; return false; }
  why_.clear();
  quit_ = false;
  th_ = std::thread([this] { run(); });
  return true;
}

void NdiOut::stop() {
  quit_ = true;
  if (th_.joinable()) th_.join();
  if (sender_) { ndiLib().send_destroy(sender_); sender_ = nullptr; }
  std::lock_guard<std::mutex> l(m_);
  latest_ = QImage();
}

void NdiOut::send(const QImage& img) {
  if (!sender_ || img.isNull()) return;
  std::lock_guard<std::mutex> l(m_);
  latest_ = img;   // shared copy; the painter always makes a fresh image
}

// 15 pictures a second, the same one again when nothing changed, so the source never drops out in Revival Studio.
void NdiOut::run() {
  auto next = std::chrono::steady_clock::now();
  while (!quit_) {
    QImage img;
    { std::lock_guard<std::mutex> l(m_); img = latest_; }
    if (!img.isNull()) {
      NDIlib_video_frame_v2_t v{};
      v.xres = img.width(); v.yres = img.height();
      v.FourCC = NDI_FCC('B', 'G', 'R', 'A');
      v.frame_rate_N = 15; v.frame_rate_D = 1;
      v.picture_aspect_ratio = (float)img.width() / img.height();
      v.frame_format_type = 1;   // progressive
      v.timecode = INT64_MAX;    // let NDI stamp it
      v.p_data = const_cast<uint8_t*>(img.constBits());
      v.line_stride_in_bytes = (int)img.bytesPerLine();
      ndiLib().send_video(sender_, &v);
    }
    next += std::chrono::milliseconds(66);
    std::this_thread::sleep_until(next);
  }
}
