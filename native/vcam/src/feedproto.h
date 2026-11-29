// Revival Studio Camera - the picture feed between the receiver app and the camera.
// The receiver (user session) is the pipe server and the camera DLL (Frame Server) reads.
// Plain C++ here (no Windows headers) so it can be unit tested on any OS.
#pragma once
#include <cstdint>
#include <cstddef>

#define RSFEED_PIPE_NAME L"\\\\.\\pipe\\RevivalStudioCameraFeed"

constexpr uint32_t kFeedMagic = 0x43565352u;   // "RSVC"
constexpr uint32_t kFeedVersion = 1;
constexpr int kFeedW = 1920;
constexpr int kFeedH = 1080;
constexpr uint32_t kFeedLive = 1;              // flag: a picture follows

// 32 bytes, then (if live) width*height*4 bytes of BGRX, top row first.
struct FeedHeader
{
    uint32_t magic;
    uint32_t version;
    uint32_t width;
    uint32_t height;
    uint32_t seq;
    uint32_t flags;
    uint32_t payload;     // bytes that follow
    uint32_t reserved;
};

bool FeedHeaderValid(const FeedHeader& h);

// Copies a BGRX picture (sw x sh, `sstride` bytes per row) into dst (dw x dh, packed).
// Same size: plain copy. Different size: scaled to fit and centred (black bars), nearest pixel.
void FeedFit(const uint8_t* src, int sw, int sh, int sstride, uint32_t* dst, int dw, int dh);
