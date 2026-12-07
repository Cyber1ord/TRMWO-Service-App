#include "NdiOut.h"
#include "NdiLib.h"

bool NdiOut::start(const QString& name) {
  stop();
  NdiLib& L = ndiLib();
  if (!L.ok) { why_ = L.why; return false; }
  const QByteArray n = name.toUtf8();
  NDIlib_send_create_t c{n.constData(), nullptr, false, false};
  sender_ = L.send_create(&c);
  if (!sender_) { why_ = "NDI could not start the output."; return false; }
  why_.clear();
  return true;
}

void NdiOut::stop() {
  if (sender_) { ndiLib().send_destroy(sender_); sender_ = nullptr; }
}

void NdiOut::send(const QImage& img) {
  if (!sender_ || img.isNull()) return;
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
