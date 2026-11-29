#include "core.h"

NdiReceiver::NdiReceiver(FeedServer& feed, AudioOut& audio) : _feed(feed), _audio(audio)
{
    InitializeCriticalSection(&_cs);
    _scratch.assign((size_t)kFeedW * kFeedH, 0);
}

NdiReceiver::~NdiReceiver()
{
    Stop();
    DeleteCriticalSection(&_cs);
}

bool NdiReceiver::Start()
{
    ndi::Lib& L = ndi::Get();
    if (!L.ok) { _why = L.why; Log(L"NDI: %s", L.why.c_str()); return false; }
    Log(L"NDI: runtime loaded from %s", L.from.c_str());
    if (_find) return true;
    _stop = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    _find = CreateThread(nullptr, 0, FindMain, this, 0, nullptr);
    _recv = CreateThread(nullptr, 0, RecvMain, this, 0, nullptr);
    return _find && _recv;
}

void NdiReceiver::Stop()
{
    if (!_find && !_recv) return;
    SetEvent(_stop);
    if (_find) { WaitForSingleObject(_find, 5000); CloseHandle(_find); }
    if (_recv) { WaitForSingleObject(_recv, 5000); CloseHandle(_recv); }
    _find = _recv = nullptr;
    CloseHandle(_stop);
    _stop = nullptr;
}

void NdiReceiver::SetExtraIps(const std::string& csv)
{
    EnterCriticalSection(&_cs);
    _extraIps = csv;
    LeaveCriticalSection(&_cs);
    InterlockedIncrement(&_ipsVersion);
}

std::string NdiReceiver::ExtraIps()
{
    EnterCriticalSection(&_cs);
    std::string s = _extraIps;
    LeaveCriticalSection(&_cs);
    return s;
}

int NdiReceiver::SourceCount()
{
    EnterCriticalSection(&_cs);
    int n = (int)_sources.size();
    LeaveCriticalSection(&_cs);
    return n;
}

void NdiReceiver::Select(const std::string& name)
{
    EnterCriticalSection(&_cs);
    _selected = name;
    LeaveCriticalSection(&_cs);
}

std::string NdiReceiver::Selected()
{
    EnterCriticalSection(&_cs);
    std::string s = _selected;
    LeaveCriticalSection(&_cs);
    return s;
}

std::vector<SourceInfo> NdiReceiver::Sources()
{
    EnterCriticalSection(&_cs);
    auto v = _sources;
    LeaveCriticalSection(&_cs);
    return v;
}

uint32_t NdiReceiver::Probe(int x, int y)
{
    EnterCriticalSection(&_cs);
    uint32_t v = (x >= 0 && x < kFeedW && y >= 0 && y < kFeedH) ? _scratch[(size_t)y * kFeedW + x] : 0;
    LeaveCriticalSection(&_cs);
    return v;
}

bool NdiReceiver::CopyLatest(uint32_t* dst)
{
    if (!_receiving) return false;
    EnterCriticalSection(&_cs);
    memcpy(dst, _scratch.data(), (size_t)kFeedW * kFeedH * 4);
    LeaveCriticalSection(&_cs);
    return true;
}

DWORD WINAPI NdiReceiver::FindMain(LPVOID self) { static_cast<NdiReceiver*>(self)->FindLoop(); return 0; }
DWORD WINAPI NdiReceiver::RecvMain(LPVOID self) { static_cast<NdiReceiver*>(self)->RecvLoop(); return 0; }

void NdiReceiver::FindLoop()
{
    ndi::Lib& L = ndi::Get();
    void* finder = nullptr;
    LONG ver = -1;
    while (WaitForSingleObject(_stop, 0) != WAIT_OBJECT_0)
    {
        if (ver != _ipsVersion || !finder)
        {
            // (re)start the finder; a changed address list needs a new one
            if (finder) { L.find_destroy(finder); finder = nullptr; }
            ver = _ipsVersion;
            std::string ips = ExtraIps();
            ndi::FindCreate fc = { true, nullptr, ips.empty() ? nullptr : ips.c_str() };    // include sources on this computer
            finder = L.find_create_v2(&fc);
            Log(L"NDI: source finder %S (extra addresses: \"%S\")", finder ? "started" : "FAILED to start", ips.c_str());
            if (!finder) { if (WaitForSingleObject(_stop, 2000) == WAIT_OBJECT_0) break; continue; }
            EnterCriticalSection(&_cs); _sources.clear(); LeaveCriticalSection(&_cs);
        }
        if (L.find_wait_for_sources) L.find_wait_for_sources(finder, 1000); else Sleep(1000);
        uint32_t n = 0;
        const ndi::Source* s = L.find_get_current_sources(finder, &n);
        std::vector<SourceInfo> now;
        for (uint32_t i = 0; s && i < n; i++)
            now.push_back({ s[i].p_ndi_name ? s[i].p_ndi_name : "", s[i].p_url_address ? s[i].p_url_address : "" });
        EnterCriticalSection(&_cs);
        bool changed = now.size() != _sources.size();
        for (size_t i = 0; !changed && i < now.size(); i++) changed = now[i].name != _sources[i].name;
        if (changed)
        {
            Log(L"NDI: %u source(s) on the network", (unsigned)now.size());
            for (auto& x : now) Log(L"NDI:   - %S  (%S)", x.name.c_str(), x.url.c_str());
        }
        _sources = std::move(now);
        LeaveCriticalSection(&_cs);
    }
    if (finder) L.find_destroy(finder);
}

void NdiReceiver::RecvLoop()
{
    ndi::Lib& L = ndi::Get();
    void* recv = nullptr;
    std::string current;
    ULONGLONG lastVideo = 0, fpsStart = GetTickCount64();
    int fpsCount = 0;
    bool wasLive = false;

    while (WaitForSingleObject(_stop, 0) != WAIT_OBJECT_0)
    {
        std::string want = Selected();
        if (want != current)
        {
            if (recv) { L.recv_destroy(recv); recv = nullptr; }
            current = want;
            if (wasLive) { _feed.NoSignal(); wasLive = false; }
            _receiving = false;
        }
        if (!recv && !current.empty())
        {
            std::string url;
            for (auto& s : Sources()) if (s.name == current) { url = s.url; break; }
            ndi::RecvCreateV3 rc = {};
            rc.source_to_connect_to.p_ndi_name = current.c_str();
            rc.source_to_connect_to.p_url_address = url.empty() ? nullptr : url.c_str();
            rc.color_format = ndi::ColorBGRX_BGRA;
            rc.bandwidth = ndi::BandwidthHighest;
            rc.allow_video_fields = false;
            rc.p_ndi_recv_name = "Revival Studio Camera";
            recv = L.recv_create_v3(&rc);
            Log(recv ? L"NDI: receiving \"%S\"" : L"NDI: cannot receive \"%S\"", current.c_str());
        }
        if (!recv) { WaitForSingleObject(_stop, 200); continue; }

        ndi::VideoFrame v = {};
        ndi::AudioFrame a = {};
        int t = L.recv_capture_v2(recv, &v, &a, nullptr, 100);
        if (t == ndi::FrameVideo)
        {
            if (v.p_data && (v.FourCC == ndi::FourCC('B', 'G', 'R', 'X') || v.FourCC == ndi::FourCC('B', 'G', 'R', 'A')))
            {
                _videoFrames++;
                fpsCount++;
                lastVideo = GetTickCount64();
                if (_feed.Connected() || _always || GetTickCount64() < _needUntil)
                {
                    EnterCriticalSection(&_cs);
                    FeedFit(v.p_data, v.xres, v.yres, v.line_stride_in_bytes, _scratch.data(), kFeedW, kFeedH);
                    LeaveCriticalSection(&_cs);
                    _feed.Publish(_scratch.data());
                }
                wasLive = true;
                _receiving = true;
            }
            L.recv_free_video_v2(recv, &v);
        }
        else if (t == ndi::FrameAudio)
        {
            if (a.p_data && a.no_channels > 0 && a.channel_stride_in_bytes >= (int)sizeof(float))
            {
                _audioSamples += a.no_samples;
                _audio.Push(a.p_data, a.no_channels, a.no_samples, a.channel_stride_in_bytes / (int)sizeof(float), a.sample_rate);
            }
            L.recv_free_audio_v2(recv, &a);
        }

        ULONGLONG now = GetTickCount64();
        if (now - fpsStart >= 1000)
        {
            _fps = (int)(fpsCount * 1000 / (now - fpsStart));
            fpsCount = 0;
            fpsStart = now;
        }
        if (wasLive && now - lastVideo > 1500)
        {
            _feed.NoSignal();      // the camera goes back to the test pattern
            wasLive = false;
            _receiving = false;
            _fps = 0;
            Log(L"NDI: no picture from \"%S\" for 1.5 s", current.c_str());
        }
    }
    if (recv) L.recv_destroy(recv);
}
