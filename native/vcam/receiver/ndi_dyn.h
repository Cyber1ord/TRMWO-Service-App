// Revival Studio Camera receiver - the small part of the NDI SDK it needs, loaded from the
// NDI runtime DLL when the program starts (the DLL comes with the app; an NDI install is the fallback).
#pragma once
#include <windows.h>
#include <cstdint>
#include <string>

namespace ndi
{
    struct Source { const char* p_ndi_name; const char* p_url_address; };
    struct FindCreate { bool show_local_sources; const char* p_groups; const char* p_extra_ips; };
    struct RecvCreateV3 { Source source_to_connect_to; int color_format; int bandwidth; bool allow_video_fields; const char* p_ndi_recv_name; };
    struct VideoFrame
    {
        int xres, yres; uint32_t FourCC; int frame_rate_N, frame_rate_D; float picture_aspect_ratio; int frame_format_type;
        int64_t timecode; uint8_t* p_data; int line_stride_in_bytes; const char* p_metadata; int64_t timestamp;
    };
    struct AudioFrame { int sample_rate, no_channels, no_samples; int64_t timecode; float* p_data; int channel_stride_in_bytes; const char* p_metadata; int64_t timestamp; };
    struct MetaFrame { int length; int64_t timecode; char* p_data; };
    struct SendCreate { const char* p_ndi_name; const char* p_groups; bool clock_video, clock_audio; };

    enum { FrameNone = 0, FrameVideo = 1, FrameAudio = 2, FrameMeta = 3, FrameError = 4 };
    enum { ColorBGRX_BGRA = 0 };      // always 4 bytes per pixel, the runtime converts
    enum { BandwidthHighest = 100 };
    enum { Progressive = 1 };
    constexpr uint32_t FourCC(char a, char b, char c, char d) { return (uint32_t)(uint8_t)a | (uint32_t)(uint8_t)b << 8 | (uint32_t)(uint8_t)c << 16 | (uint32_t)(uint8_t)d << 24; }

    struct Lib
    {
        bool ok = false;
        std::wstring from;     // which file was loaded
        std::wstring why;      // why not, if not
        bool (*initialize)() = nullptr;
        void* (*find_create_v2)(const FindCreate*) = nullptr;
        bool (*find_wait_for_sources)(void*, uint32_t) = nullptr;
        const Source* (*find_get_current_sources)(void*, uint32_t*) = nullptr;
        void (*find_destroy)(void*) = nullptr;
        void* (*recv_create_v3)(const RecvCreateV3*) = nullptr;
        int (*recv_capture_v2)(void*, VideoFrame*, AudioFrame*, MetaFrame*, uint32_t) = nullptr;
        void (*recv_free_video_v2)(void*, const VideoFrame*) = nullptr;
        void (*recv_free_audio_v2)(void*, const AudioFrame*) = nullptr;
        void (*recv_destroy)(void*) = nullptr;
        void* (*send_create)(const SendCreate*) = nullptr;
        void (*send_send_video_v2)(void*, const VideoFrame*) = nullptr;
        void (*send_send_audio_v2)(void*, const AudioFrame*) = nullptr;
        void (*send_destroy)(void*) = nullptr;

        bool Load();
    };

    Lib& Get();    // loaded once
}
