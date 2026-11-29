// Revival Studio Camera receiver - finds NDI sources and receives the chosen one:
// the picture goes to the camera (FeedServer), the sound to the virtual microphone (AudioOut).
#pragma once
#include "ndi_dyn.h"
#include "feed_server.h"
#include "audio_out.h"
#include <string>
#include <vector>

struct SourceInfo { std::string name, url; };   // UTF-8, as NDI gives them

class NdiReceiver
{
public:
    NdiReceiver(FeedServer& feed, AudioOut& audio);
    ~NdiReceiver();
    bool Start();                     // false if the NDI runtime cannot be loaded (see Why())
    void Stop();
    std::wstring Why() const { return _why; }

    // other computers to look at directly (comma separated IP addresses or names), for networks where
    // the automatic search does not reach them. Takes effect within a second.
    void SetExtraIps(const std::string& csv);
    std::string ExtraIps();
    int SourceCount();

    void Select(const std::string& name);       // "" = receive nothing
    std::string Selected();
    std::vector<SourceInfo> Sources();

    // numbers for the tooltip / self-test
    bool Receiving() const { return _receiving; }                     // a picture arrived in the last 1.5 s
    unsigned long long VideoFrames() const { return _videoFrames; }
    unsigned long long AudioSamples() const { return _audioSamples; }
    int Fps() const { return _fps; }
    void ConvertAlways(bool on) { _always = on; }                     // self-test: convert even if the camera is not looking
    uint32_t Probe(int x, int y);                                     // pixel of the last converted picture
    void NeedPicture() { _needUntil = GetTickCount64() + 1500; }      // a camera output wants pictures for the next 1.5 s
    bool CopyLatest(uint32_t* dst);                                   // newest picture (kFeedW x kFeedH BGRX); false if nothing is live

private:
    static DWORD WINAPI FindMain(LPVOID self);
    static DWORD WINAPI RecvMain(LPVOID self);
    void FindLoop();
    void RecvLoop();

    FeedServer& _feed;
    AudioOut& _audio;
    HANDLE _find = nullptr, _recv = nullptr, _stop = nullptr;
    CRITICAL_SECTION _cs;
    std::vector<SourceInfo> _sources;
    std::string _selected;
    std::string _extraIps;
    volatile LONG _ipsVersion = 0;
    std::vector<uint32_t> _scratch;
    std::wstring _why;
    volatile bool _receiving = false;
    volatile bool _always = false;
    volatile ULONGLONG _needUntil = 0;
    volatile unsigned long long _videoFrames = 0, _audioSamples = 0;
    volatile int _fps = 0;
};

int RunSelfTest();     // selftest.cpp
