// Unit test for the test pattern + NV12 conversion. Plain C++, runs on any OS.
// Usage: pattern_test [out.ppm]   (optionally writes frame 45 as a PPM picture)
#include "../src/pattern.h"
#include <cstdio>
#include <cstdlib>
#include <vector>

static int g_fail = 0;
#define CHECK(cond, ...) do { if (!(cond)) { printf("FAIL: " __VA_ARGS__); printf("\n"); g_fail++; } } while (0)

static bool Near(int a, int b, int tol) { return a >= b - tol && a <= b + tol; }

int main(int argc, char** argv)
{
    const int W = 1920, H = 1080;
    TestPattern p;
    p.Init(W, H);
    p.Render(0);

    const int pitch = 2048; // deliberately wider than the picture, like a real MF buffer
    std::vector<uint8_t> nv12((size_t)pitch * H * 3 / 2, 0xEE);
    uint8_t* Y = nv12.data();
    uint8_t* UV = Y + (size_t)pitch * H;
    CHECK(p.ToNV12(Y, pitch, UV), "ToNV12 returned false");

    // sample the middle of each bar, away from the moving bar (frame 0: x = -48)
    const int expectY[7] = {180, 162, 131, 112, 84, 65, 35}; // BT.601 limited for 75% bars
    for (int i = 0; i < 7; i++)
    {
        int x = W * i / 7 + W / 14, y = 300;
        int v = Y[(size_t)y * pitch + x];
        CHECK(Near(v, expectY[i], 2), "bar %d luma %d, expected about %d", i, v, expectY[i]);
    }
    // padding past the picture width must be untouched
    CHECK(Y[(size_t)10 * pitch + W] == 0xEE, "wrote past row width");
    // blue bar: U high, V low-ish
    {
        int x = W * 6 / 7 + W / 14, y = 300;
        int u = UV[(size_t)(y / 2) * pitch + (x & ~1)], v = UV[(size_t)(y / 2) * pitch + (x & ~1) + 1];
        CHECK(u > 180 && v < 128, "blue bar chroma u=%d v=%d", u, v);
    }

    // the moving bar moves: luma at a point changes between frames
    p.Render(20); // bar x = 20*16-48 = 272..320
    std::vector<uint8_t> nv12b(nv12.size());
    p.ToNV12(nv12b.data(), pitch, nv12b.data() + (size_t)pitch * H);
    CHECK(nv12b[(size_t)300 * pitch + 280] == 235, "moving bar not white at frame 20 (got %d)", nv12b[(size_t)300 * pitch + 280]);
    CHECK(nv12[(size_t)300 * pitch + 280] != 235, "moving bar should not be there at frame 0");

    // counter region differs between frames 0 and 20
    bool diff = false;
    for (int y = 880; y < 950 && !diff; y++)
        for (int x = 0; x < W; x++)
            if (nv12[(size_t)y * pitch + x] != nv12b[(size_t)y * pitch + x]) { diff = true; break; }
    CHECK(diff, "frame counter text did not change");

    // RGB32 copy
    std::vector<uint8_t> rgb((size_t)W * 4 * H);
    CHECK(p.ToRGB32(rgb.data(), W * 4), "ToRGB32 returned false");
    CHECK(!p.ToNV12(Y, W - 2, UV), "ToNV12 accepted a pitch smaller than width");

    if (argc > 1)
    {
        p.Render(45);
        FILE* f = fopen(argv[1], "wb");
        if (f)
        {
            fprintf(f, "P6\n%d %d\n255\n", W, H);
            for (int i = 0; i < W * H; i++)
            {
                uint32_t px = p.Pixels()[i];
                unsigned char c[3] = {(unsigned char)(px >> 16), (unsigned char)(px >> 8), (unsigned char)px};
                fwrite(c, 1, 3, f);
            }
            fclose(f);
            printf("wrote %s\n", argv[1]);
        }
    }

    if (g_fail)
    {
        printf("pattern_test: %d check(s) FAILED\n", g_fail);
        return 1;
    }
    printf("pattern_test: all checks passed\n");
    return 0;
}
