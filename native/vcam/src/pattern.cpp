// Revival Studio Camera - test pattern generator (plain C++).
//
// Picture (1920x1080):
//   top two thirds : 7 colour bars (white, yellow, cyan, green, magenta, red, blue)
//                    with a white vertical bar sliding left to right (about 4 s per pass)
//   bottom third   : dark blue panel with "REVIVAL STUDIO CAMERA", a frame counter and
//                    clock "FRAME 000123  00:00:04", a bar that fills once per second and
//                    a square that flips black/white every frame.
#include "pattern.h"
#include "feedproto.h"
#include <cstdio>
#include <cstddef>
#include <cstring>

namespace
{
    // 5x7 block font. Each glyph is 7 rows, 5 bits per row (bit 4 = leftmost pixel).
    struct Glyph { char ch; uint8_t rows[7]; };
    const Glyph kFont[] = {
        {'0', {0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E}},
        {'1', {0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E}},
        {'2', {0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F}},
        {'3', {0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E}},
        {'4', {0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02}},
        {'5', {0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E}},
        {'6', {0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E}},
        {'7', {0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08}},
        {'8', {0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E}},
        {'9', {0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C}},
        {'A', {0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11}},
        {'C', {0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E}},
        {'D', {0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E}},
        {'E', {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F}},
        {'F', {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10}},
        {'I', {0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E}},
        {'L', {0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F}},
        {'M', {0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11}},
        {'N', {0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11}},
        {'O', {0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}},
        {'P', {0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10}},
        {'R', {0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11}},
        {'S', {0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E}},
        {'T', {0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04}},
        {'U', {0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}},
        {'V', {0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04}},
        {':', {0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x0C, 0x00}},
    };

    const uint8_t* FindGlyph(char c)
    {
        for (const auto& g : kFont)
            if (g.ch == c)
                return g.rows;
        return nullptr; // space / unknown = blank
    }

    // 0x00RRGGBB; in memory (little endian) this is B,G,R,X = MFVideoFormat_RGB32.
    constexpr uint32_t Rgb(uint32_t r, uint32_t g, uint32_t b) { return (r << 16) | (g << 8) | b; }

    const uint32_t kBars[7] = {
        Rgb(191, 191, 191), // white (75%)
        Rgb(191, 191, 0),   // yellow
        Rgb(0, 191, 191),   // cyan
        Rgb(0, 191, 0),     // green
        Rgb(191, 0, 191),   // magenta
        Rgb(191, 0, 0),     // red
        Rgb(0, 0, 191),     // blue
    };
    const uint32_t kPanel = Rgb(16, 24, 56);
    const uint32_t kWhite = Rgb(255, 255, 255);
    const uint32_t kBlack = Rgb(0, 0, 0);
    const uint32_t kGold = Rgb(255, 196, 0);

    inline void RgbToYuv(uint32_t p, int& y, int& u, int& v)
    {
        int r = (p >> 16) & 0xFF, g = (p >> 8) & 0xFF, b = p & 0xFF;
        y = ((66 * r + 129 * g + 25 * b + 128) >> 8) + 16;
        u = ((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128;
        v = ((112 * r - 94 * g - 18 * b + 128) >> 8) + 128;
    }
}

void TestPattern::Init(int width, int height)
{
    _w = width;
    _h = height;
    _drawn = ~0ull;
    _frame.assign((size_t)width * height, 0);

    // static background: bars on top, panel below
    int barsH = height * 2 / 3;
    for (int i = 0; i < 7; i++)
    {
        int x0 = width * i / 7, x1 = width * (i + 1) / 7;
        FillRect(x0, 0, x1 - x0, barsH, kBars[i]);
    }
    FillRect(0, barsH, width, height - barsH, kPanel);
    int s = height / 180 > 0 ? height / 180 : 1; // 6 at 1080p
    DrawText(width / 32, barsH + height / 27, s, "REVIVAL STUDIO CAMERA  TEST PATTERN", kWhite);
    _background = _frame;
}

void TestPattern::FillRect(int x, int y, int w, int h, uint32_t c)
{
    if (x < 0) { w += x; x = 0; }
    if (y < 0) { h += y; y = 0; }
    if (x + w > _w) w = _w - x;
    if (y + h > _h) h = _h - y;
    if (w <= 0 || h <= 0)
        return;
    for (int j = y; j < y + h; j++)
    {
        uint32_t* row = &_frame[(size_t)j * _w + x];
        for (int i = 0; i < w; i++)
            row[i] = c;
    }
}

void TestPattern::DrawText(int x, int y, int scale, const char* text, uint32_t c)
{
    for (const char* p = text; *p; p++, x += 6 * scale)
    {
        const uint8_t* rows = FindGlyph(*p);
        if (!rows)
            continue;
        for (int r = 0; r < 7; r++)
            for (int col = 0; col < 5; col++)
                if (rows[r] & (0x10 >> col))
                    FillRect(x + col * scale, y + r * scale, scale, scale, c);
    }
}

void TestPattern::Render(uint64_t frame)
{
    if (_w <= 0 || frame == _drawn)
        return;
    _drawn = frame;
    _frame = _background;

    int barsH = _h * 2 / 3;

    // moving bar across the colour bars
    int barW = _w / 40;                 // 48 px
    int step = _w / 120;                // 16 px per frame -> ~4 s per pass
    int x = (int)((frame * (uint64_t)step) % (uint64_t)(_w + barW)) - barW;
    FillRect(x, 0, barW, barsH, kWhite);
    FillRect(x + barW / 2 - 2, 0, 4, barsH, kBlack); // thin centre line shows tearing

    // frame counter + clock
    uint64_t secs = frame / 30;
    char text[64];
    snprintf(text, sizeof(text), "FRAME %06llu  %02llu:%02llu:%02llu",
             (unsigned long long)(frame % 1000000ull),
             (unsigned long long)(secs / 3600 % 100),
             (unsigned long long)(secs / 60 % 60),
             (unsigned long long)(secs % 60));
    int s = _h / 120 > 0 ? _h / 120 : 1;   // 9 at 1080p
    int textY = barsH + _h * 15 / 100;
    DrawText(_w / 32, textY, s, text, kGold);

    // bar that fills once per second
    int progY = textY + 9 * s;
    int progW = _w / 2;
    FillRect(_w / 32, progY, progW, s * 2, kBlack);
    FillRect(_w / 32, progY, (int)(progW * ((frame % 30) + 1) / 30), s * 2, kGold);

    // square that flips every frame (dropped frames show as a steady colour)
    int sq = _h / 9;
    FillRect(_w - sq - _w / 32, barsH + (_h - barsH - sq) / 2, sq, sq, (frame & 1) ? kWhite : kBlack);
}

bool TestPattern::ToNV12(uint8_t* dstY, int pitch, uint8_t* dstUV) const
{
    if (!dstY || !dstUV || pitch < _w || _w <= 0 || (_w & 1) || (_h & 1))
        return false;
    for (int j = 0; j < _h; j += 2)
    {
        const uint32_t* s0 = &_frame[(size_t)j * _w];
        const uint32_t* s1 = s0 + _w;
        uint8_t* y0 = dstY + (ptrdiff_t)j * pitch;
        uint8_t* y1 = y0 + pitch;
        uint8_t* uv = dstUV + (ptrdiff_t)(j / 2) * pitch;
        for (int i = 0; i < _w; i += 2)
        {
            int ya, yb, yc, yd, ua, ub, uc, ud, va, vb, vc, vd;
            RgbToYuv(s0[i], ya, ua, va);
            RgbToYuv(s0[i + 1], yb, ub, vb);
            RgbToYuv(s1[i], yc, uc, vc);
            RgbToYuv(s1[i + 1], yd, ud, vd);
            y0[i] = (uint8_t)ya;
            y0[i + 1] = (uint8_t)yb;
            y1[i] = (uint8_t)yc;
            y1[i + 1] = (uint8_t)yd;
            uv[i] = (uint8_t)((ua + ub + uc + ud + 2) >> 2);
            uv[i + 1] = (uint8_t)((va + vb + vc + vd + 2) >> 2);
        }
    }
    return true;
}

bool TestPattern::ToRGB32(uint8_t* dst, int pitch) const
{
    if (!dst || (pitch < _w * 4 && pitch > -_w * 4) || _w <= 0)
        return false;
    for (int j = 0; j < _h; j++)
        memcpy(dst + (ptrdiff_t)j * pitch, &_frame[(size_t)j * _w], (size_t)_w * 4);
    return true;
}

void TestPattern::LoadBGRX(const uint32_t* px, int w, int h)
{
    if (!px || _w <= 0 || _h <= 0 || _frame.size() < (size_t)_w * _h) return;
    FeedFit((const uint8_t*)px, w, h, w * 4, _frame.data(), _w, _h);
    _drawn = ~0ull;   // the pattern has to be drawn again next time
}
