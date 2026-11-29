// Unit test for the picture feed rules (header check, fit/letterbox). Plain C++, runs on any OS.
#include "../src/feedproto.h"
#include "../src/pattern.h"
#include <cstdio>
#include <vector>

static int g_fail = 0;
#define CHECK(cond, ...) do { if (!(cond)) { printf("FAIL: " __VA_ARGS__); printf("\n"); g_fail++; } } while (0)

static void Fill(std::vector<uint32_t>& v, int w, int h)
{
    v.resize((size_t)w * h);
    for (int y = 0; y < h; y++)
        for (int x = 0; x < w; x++)
            v[(size_t)y * w + x] = 0xFF000000u | (uint32_t)(x & 255) << 16 | (uint32_t)(y & 255) << 8 | 9u;
}

int main()
{
    // header rules
    FeedHeader h = { kFeedMagic, kFeedVersion, kFeedW, kFeedH, 1, kFeedLive, (uint32_t)kFeedW * kFeedH * 4, 0 };
    CHECK(sizeof(FeedHeader) == 32, "header is 32 bytes (%d)", (int)sizeof(FeedHeader));
    CHECK(FeedHeaderValid(h), "good live header");
    FeedHeader n = { kFeedMagic, kFeedVersion, kFeedW, kFeedH, 2, 0, 0, 0 };
    CHECK(FeedHeaderValid(n), "good no-signal header");
    FeedHeader bad = h; bad.magic = 1; CHECK(!FeedHeaderValid(bad), "wrong magic");
    bad = h; bad.payload = 5; CHECK(!FeedHeaderValid(bad), "wrong payload");
    bad = h; bad.width = 1280; CHECK(!FeedHeaderValid(bad), "wrong width");
    bad = n; bad.payload = 4; CHECK(!FeedHeaderValid(bad), "no-signal with payload");

    // same size: plain copy, with a row stride wider than the picture
    {
        std::vector<uint32_t> src, dst((size_t)64 * 36);
        Fill(src, 64, 36);
        std::vector<uint32_t> padded((size_t)80 * 36, 0xDEADBEEF);
        for (int y = 0; y < 36; y++) for (int x = 0; x < 64; x++) padded[(size_t)y * 80 + x] = src[(size_t)y * 64 + x];
        FeedFit((const uint8_t*)padded.data(), 64, 36, 80 * 4, dst.data(), 64, 36);
        CHECK(dst == src, "same size copies exactly (stride 80 -> 64)");
    }
    // 16:9 into 16:9 bigger: fills everything, picks the right source pixel
    {
        std::vector<uint32_t> src, dst((size_t)1920 * 1080);
        Fill(src, 640, 360);
        FeedFit((const uint8_t*)src.data(), 640, 360, 640 * 4, dst.data(), 1920, 1080);
        CHECK(dst[0] == src[0], "top-left");
        CHECK(dst[(size_t)1079 * 1920 + 1919] == src[(size_t)359 * 640 + 639], "bottom-right");
        CHECK(dst[(size_t)540 * 1920 + 960] == src[(size_t)180 * 640 + 320], "middle");
    }
    // 4:3 into 16:9: black bars left and right, picture centred
    {
        std::vector<uint32_t> src, dst((size_t)1920 * 1080);
        Fill(src, 640, 480);
        FeedFit((const uint8_t*)src.data(), 640, 480, 640 * 4, dst.data(), 1920, 1080);
        // scaled width = 640 * 1080 / 480 = 1440, bars of 240
        CHECK(dst[(size_t)500 * 1920 + 10] == 0xFF000000u, "left bar is black");
        CHECK(dst[(size_t)500 * 1920 + 1915] == 0xFF000000u, "right bar is black");
        CHECK(dst[(size_t)500 * 1920 + 240] == src[(size_t)(500 * 480 / 1080) * 640 + 0], "picture starts at x=240");
        CHECK(dst[(size_t)0 * 1920 + 960] == src[0 * 640 + 320], "top row is picture");
    }
    // wide source into 16:9: bars top and bottom
    {
        std::vector<uint32_t> src, dst((size_t)1920 * 1080);
        Fill(src, 1000, 200);
        FeedFit((const uint8_t*)src.data(), 1000, 200, 1000 * 4, dst.data(), 1920, 1080);
        // scaled height = 200 * 1920 / 1000 = 384, bars of 348
        CHECK(dst[(size_t)10 * 1920 + 960] == 0xFF000000u, "top bar is black");
        CHECK(dst[(size_t)1070 * 1920 + 960] == 0xFF000000u, "bottom bar is black");
        CHECK(dst[(size_t)540 * 1920 + 960] != 0xFF000000u, "picture in the middle");
    }
    // junk in: nothing happens, no crash
    {
        std::vector<uint32_t> dst(16, 7);
        FeedFit(nullptr, 4, 4, 16, dst.data(), 4, 4);
        FeedFit((const uint8_t*)dst.data(), 0, 4, 16, dst.data(), 4, 4);
        CHECK(dst[0] == 7, "bad arguments leave the target alone");
    }
    // the pattern takes a live picture, then draws itself again
    {
        TestPattern p;
        p.Init(1920, 1080);
        p.Render(0);
        uint32_t drawn = p.Pixels()[(size_t)300 * 1920 + 100];
        std::vector<uint32_t> live((size_t)640 * 360, 0xFF112233u);
        p.LoadBGRX(live.data(), 640, 360);
        CHECK(p.Pixels()[(size_t)300 * 1920 + 100] == 0xFF112233u, "live picture replaces the pattern (scaled)");
        p.Render(0);
        CHECK(p.Pixels()[(size_t)300 * 1920 + 100] == drawn, "pattern is drawn again afterwards");
    }
    printf(g_fail ? "feed_test: %d FAILED\n" : "feed_test: all passed\n", g_fail);
    return g_fail ? 1 : 0;
}
