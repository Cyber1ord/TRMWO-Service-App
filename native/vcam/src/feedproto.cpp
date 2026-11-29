#include "feedproto.h"
#include <cstring>

bool FeedHeaderValid(const FeedHeader& h)
{
    if (h.magic != kFeedMagic || h.version != kFeedVersion) return false;
    if (h.flags & kFeedLive)
    {
        if (h.width != (uint32_t)kFeedW || h.height != (uint32_t)kFeedH) return false;
        if (h.payload != (uint32_t)kFeedW * kFeedH * 4) return false;
    }
    else if (h.payload != 0) return false;
    return true;
}

void FeedFit(const uint8_t* src, int sw, int sh, int sstride, uint32_t* dst, int dw, int dh)
{
    if (!src || !dst || sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return;
    if (sw == dw && sh == dh)
    {
        for (int y = 0; y < dh; y++)
            memcpy(dst + (size_t)y * dw, src + (size_t)y * sstride, (size_t)dw * 4);
        return;
    }
    // fit inside dw x dh, keep the shape
    long long tw = dw, th = (long long)sh * dw / sw;
    if (th > dh) { th = dh; tw = (long long)sw * dh / sh; }
    if (tw < 1) tw = 1;
    if (th < 1) th = 1;
    const int x0 = (int)((dw - tw) / 2), y0 = (int)((dh - th) / 2);
    const uint32_t black = 0xFF000000u;
    for (size_t i = 0; i < (size_t)dw * dh; i++) dst[i] = black;
    for (int y = 0; y < (int)th; y++)
    {
        const int sy = (int)((long long)y * sh / th);
        const uint32_t* srow = (const uint32_t*)(src + (size_t)sy * sstride);
        uint32_t* drow = dst + (size_t)(y0 + y) * dw + x0;
        for (int x = 0; x < (int)tw; x++)
            drow[x] = srow[(int)((long long)x * sw / tw)];
    }
}
