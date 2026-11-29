// Revival Studio Camera receiver - plays the NDI sound into the virtual microphone (VB-Cable "CABLE Input").
// Zoom then uses "CABLE Output" as its microphone.
#pragma once
#include "../src/common.h"
#include <vector>
#include <string>

class AudioOut
{
public:
    AudioOut();
    ~AudioOut();
    void Start();
    void Stop();
    // planar float sound from NDI (channel c starts at planar + c*strideFloats)
    void Push(const float* planar, int channels, int samples, int strideFloats, int rate);
    std::wstring Status();            // one line for the tray tooltip / menu
    bool Playing() const { return _playing; }
    unsigned long long SamplesIn() const { return _samplesIn; }

    static std::vector<std::wstring> RenderDeviceNames();   // for the log / self-test

private:
    static DWORD WINAPI ThreadMain(LPVOID self);
    void Run();
    size_t Fill() const { return _wr - _rd; }

    HANDLE _thread = nullptr;
    HANDLE _stop = nullptr;
    CRITICAL_SECTION _cs;
    std::vector<float> _ring;          // interleaved stereo, 48000 Hz
    unsigned long long _wr = 0, _rd = 0;   // frames
    double _resPos = 0;                // resampler position when the NDI rate is not 48000
    float _lastL = 0, _lastR = 0;
    std::wstring _status = L"Sound: starting";
    volatile bool _playing = false;
    volatile unsigned long long _samplesIn = 0;
};
