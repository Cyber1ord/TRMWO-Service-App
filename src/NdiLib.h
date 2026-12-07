#pragma once
#include <QString>
#include <cstdint>

// The parts of the NDI SDK this program uses, declared here so the SDK is not needed to build.
// The runtime (Processing.NDI.Lib.x64.dll) is loaded from the program's folder. NDI(R) is a registered trademark of Vizrt Group.
struct NDIlib_source_t { const char* p_ndi_name; const char* p_url_address; };
struct NDIlib_find_create_t { bool show_local_sources; const char* p_groups; const char* p_extra_ips; };
struct NDIlib_recv_create_v3_t { NDIlib_source_t source_to_connect_to; int color_format; int bandwidth; bool allow_video_fields; const char* p_ndi_recv_name; };
struct NDIlib_send_create_t { const char* p_ndi_name; const char* p_groups; bool clock_video, clock_audio; };
struct NDIlib_video_frame_v2_t {
  int xres, yres; uint32_t FourCC; int frame_rate_N, frame_rate_D; float picture_aspect_ratio; int frame_format_type;
  int64_t timecode; uint8_t* p_data; int line_stride_in_bytes; const char* p_metadata; int64_t timestamp;
};
struct NDIlib_audio_frame_v2_t { int sample_rate, no_channels, no_samples; int64_t timecode; float* p_data; int channel_stride_in_bytes; const char* p_metadata; int64_t timestamp; };
struct NDIlib_metadata_frame_t { int length; int64_t timecode; char* p_data; };
constexpr uint32_t NDI_FCC(char a, char b, char c, char d) { return (uint32_t)a | (uint32_t)b << 8 | (uint32_t)c << 16 | (uint32_t)d << 24; }

struct NdiLib {
  bool ok = false;
  QString why;
  bool (*initialize)() = nullptr;
  void* (*send_create)(const NDIlib_send_create_t*) = nullptr;
  void (*send_video)(void*, const NDIlib_video_frame_v2_t*) = nullptr;
  void (*send_destroy)(void*) = nullptr;
  void* (*find_create_v2)(const NDIlib_find_create_t*) = nullptr;
  bool (*find_wait)(void*, uint32_t) = nullptr;
  const NDIlib_source_t* (*find_sources)(void*, uint32_t*) = nullptr;
  void (*find_destroy)(void*) = nullptr;
  void* (*recv_create)(const NDIlib_recv_create_v3_t*) = nullptr;
  int (*recv_capture)(void*, NDIlib_video_frame_v2_t*, NDIlib_audio_frame_v2_t*, NDIlib_metadata_frame_t*, uint32_t) = nullptr;
  void (*recv_free_video)(void*, const NDIlib_video_frame_v2_t*) = nullptr;
  void (*recv_free_audio)(void*, const NDIlib_audio_frame_v2_t*) = nullptr;
  void (*recv_free_meta)(void*, const NDIlib_metadata_frame_t*) = nullptr;
  void (*recv_destroy)(void*) = nullptr;
};
NdiLib& ndiLib();
