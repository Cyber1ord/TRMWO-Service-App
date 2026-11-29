// Revival Studio Camera - test pattern generator.
// Plain C++ only (no Windows headers) so it can be unit tested on any OS.
#pragma once
#include <cstdint>
#include <vector>

class TestPattern
{
public:
    void Init(int width, int height);

    // Draws frame number `frame` into the internal BGRX buffer (does nothing
    // if that frame is already drawn). 30 frames = 1 second.
    void Render(uint64_t frame);

    // Copies the current frame out as NV12 (BT.601 limited range).
    // dstY: first luma row, pitch: bytes per row (>= width), dstUV: first chroma row
    // (same pitch). Returns false on bad arguments.
    bool ToNV12(uint8_t* dstY, int pitch, uint8_t* dstUV) const;

    // Copies the current frame out as RGB32 (bytes B,G,R,X). dst = top row; a negative
    // pitch means the rows go upwards in memory (bottom-up buffer).
    bool ToRGB32(uint8_t* dst, int pitch) const;

    // Puts a live BGRX picture (any size, packed rows) in place of the drawn pattern.
    // Other sizes are scaled to fit. The next Render() draws the pattern again.
    void LoadBGRX(const uint32_t* px, int w, int h);

    int Width() const { return _w; }
    int Height() const { return _h; }
    const uint32_t* Pixels() const { return _frame.data(); }

private:
    void FillRect(int x, int y, int w, int h, uint32_t bgrx);
    void DrawText(int x, int y, int scale, const char* text, uint32_t bgrx);

    int _w = 0;
    int _h = 0;
    uint64_t _drawn = ~0ull;
    std::vector<uint32_t> _background;
    std::vector<uint32_t> _frame;
};
