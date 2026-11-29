#include "audio_out.h"
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <functiondiscoverykeys_devpkey.h>
#include <propsys.h>
#include <cmath>
#include <cwctype>

namespace
{
    const int kRate = 48000;
    const size_t kRingFrames = kRate * 2;          // 2 seconds
    const unsigned long long kMaxLatency = kRate / 4;   // never more than 250 ms waiting to play
    const unsigned long long kPrime = kRate / 25;       // start playing once 40 ms are in

    bool ContainsNoCase(const std::wstring& hay, const wchar_t* needle)
    {
        std::wstring a = hay, b = needle;
        for (auto& c : a) c = (wchar_t)towlower(c);
        for (auto& c : b) c = (wchar_t)towlower(c);
        return a.find(b) != std::wstring::npos;
    }

    // finds the render device whose name contains `needle`
    HRESULT FindDevice(IMMDeviceEnumerator* en, const wchar_t* needle, IMMDevice** out, std::wstring* nameOut)
    {
        ComPtr<IMMDeviceCollection> col;
        HRESULT hr = en->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, &col);
        if (FAILED(hr)) return hr;
        UINT n = 0;
        col->GetCount(&n);
        for (UINT i = 0; i < n; i++)
        {
            ComPtr<IMMDevice> dev;
            if (FAILED(col->Item(i, &dev))) continue;
            ComPtr<IPropertyStore> ps;
            if (FAILED(dev->OpenPropertyStore(STGM_READ, &ps))) continue;
            PROPVARIANT v;
            PropVariantInit(&v);
            if (SUCCEEDED(ps->GetValue(PKEY_Device_FriendlyName, &v)) && v.vt == VT_LPWSTR && v.pwszVal)
            {
                std::wstring name = v.pwszVal;
                if (!needle || ContainsNoCase(name, needle))
                {
                    if (nameOut) *nameOut = name;
                    PropVariantClear(&v);
                    *out = dev.Detach();
                    return S_OK;
                }
            }
            PropVariantClear(&v);
        }
        return HRESULT_FROM_WIN32(ERROR_NOT_FOUND);
    }
}

AudioOut::AudioOut()
{
    InitializeCriticalSection(&_cs);
    _ring.assign(kRingFrames * 2, 0.f);
}

AudioOut::~AudioOut()
{
    Stop();
    DeleteCriticalSection(&_cs);
}

void AudioOut::Start()
{
    if (_thread) return;
    _stop = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    _thread = CreateThread(nullptr, 0, ThreadMain, this, 0, nullptr);
}

void AudioOut::Stop()
{
    if (!_thread) return;
    SetEvent(_stop);
    WaitForSingleObject(_thread, 5000);
    CloseHandle(_thread);
    CloseHandle(_stop);
    _thread = nullptr;
    _stop = nullptr;
}

std::wstring AudioOut::Status()
{
    EnterCriticalSection(&_cs);
    std::wstring s = _status;
    LeaveCriticalSection(&_cs);
    return s;
}

std::vector<std::wstring> AudioOut::RenderDeviceNames()
{
    std::vector<std::wstring> names;
    HRESULT co = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    {   // every COM object is released inside this block, before CoUninitialize
        ComPtr<IMMDeviceEnumerator> en;
        if (SUCCEEDED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&en))))
        {
            ComPtr<IMMDeviceCollection> col;
            UINT n = 0;
            if (SUCCEEDED(en->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, &col)) && SUCCEEDED(col->GetCount(&n)))
                for (UINT i = 0; i < n; i++)
                {
                    ComPtr<IMMDevice> dev;
                    ComPtr<IPropertyStore> ps;
                    PROPVARIANT v;
                    PropVariantInit(&v);
                    if (SUCCEEDED(col->Item(i, &dev)) && SUCCEEDED(dev->OpenPropertyStore(STGM_READ, &ps)) &&
                        SUCCEEDED(ps->GetValue(PKEY_Device_FriendlyName, &v)) && v.vt == VT_LPWSTR && v.pwszVal)
                        names.push_back(v.pwszVal);
                    PropVariantClear(&v);
                }
        }
    }
    if (SUCCEEDED(co)) CoUninitialize();
    return names;
}

void AudioOut::Push(const float* planar, int channels, int samples, int strideFloats, int rate)
{
    if (!planar || channels < 1 || samples < 1 || rate < 8000) return;
    const float* L = planar;
    const float* R = channels > 1 ? planar + strideFloats : planar;   // mono -> both sides
    EnterCriticalSection(&_cs);
    const double step = (double)rate / kRate;     // input samples per output sample
    if (rate == kRate)
    {
        for (int i = 0; i < samples; i++)
        {
            size_t at = (size_t)(_wr % kRingFrames) * 2;
            _ring[at] = L[i]; _ring[at + 1] = R[i];
            _wr++;
        }
    }
    else
    {
        // plain linear resampling (rare: NDI is almost always 48000)
        if (_resPos < 0) _resPos = 0;
        while (_resPos < samples)
        {
            int i0 = (int)_resPos;
            double f = _resPos - i0;
            float l0 = i0 < 0 ? _lastL : L[i0], r0 = i0 < 0 ? _lastR : R[i0];
            int i1 = i0 + 1 < samples ? i0 + 1 : i0;
            size_t at = (size_t)(_wr % kRingFrames) * 2;
            _ring[at] = (float)(l0 + (L[i1] - l0) * f);
            _ring[at + 1] = (float)(r0 + (R[i1] - r0) * f);
            _wr++;
            _resPos += step;
        }
        _resPos -= samples;
    }
    _lastL = L[samples - 1]; _lastR = R[samples - 1];
    _samplesIn += samples;
    // keep the delay small: if the sound piles up, throw the oldest away
    if (Fill() > kMaxLatency) _rd = _wr - kMaxLatency / 2;
    LeaveCriticalSection(&_cs);
}

DWORD WINAPI AudioOut::ThreadMain(LPVOID self)
{
    static_cast<AudioOut*>(self)->Run();
    return 0;
}

void AudioOut::Run()
{
    HRESULT co = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    auto setStatus = [&](const std::wstring& s)
    {
        EnterCriticalSection(&_cs);
        if (_status != s) { _status = s; Log(L"Sound: %s", s.c_str()); }
        LeaveCriticalSection(&_cs);
    };
    HANDLE evt = CreateEventW(nullptr, FALSE, FALSE, nullptr);

    while (WaitForSingleObject(_stop, 0) != WAIT_OBJECT_0)
    {
        ComPtr<IMMDeviceEnumerator> en;
        ComPtr<IMMDevice> dev;
        std::wstring devName;
        HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&en));
        if (SUCCEEDED(hr)) hr = FindDevice(en.Get(), L"CABLE Input", &dev, &devName);
        if (FAILED(hr))
        {
            setStatus(L"Sound: virtual microphone not found (install the free VB-Cable, then restart this program)");
            if (WaitForSingleObject(_stop, 5000) == WAIT_OBJECT_0) break;   // look again in 5 s
            continue;
        }

        ComPtr<IAudioClient> client;
        hr = dev->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, (void**)&client);
        WAVEFORMATEX fmt = {};
        fmt.wFormatTag = WAVE_FORMAT_IEEE_FLOAT;
        fmt.nChannels = 2;
        fmt.nSamplesPerSec = kRate;
        fmt.wBitsPerSample = 32;
        fmt.nBlockAlign = 8;
        fmt.nAvgBytesPerSec = kRate * 8;
        if (SUCCEEDED(hr))
            hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED,
                                    AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
                                    1000000, 0, &fmt, nullptr);   // 100 ms
        UINT32 bufFrames = 0;
        ComPtr<IAudioRenderClient> render;
        if (SUCCEEDED(hr)) hr = client->SetEventHandle(evt);
        if (SUCCEEDED(hr)) hr = client->GetBufferSize(&bufFrames);
        if (SUCCEEDED(hr)) hr = client->GetService(__uuidof(IAudioRenderClient), (void**)&render);
        if (SUCCEEDED(hr)) hr = client->Start();
        if (FAILED(hr))
        {
            setStatus(L"Sound: cannot open " + devName + L" (" + HrToText(hr) + L")");
            if (WaitForSingleObject(_stop, 5000) == WAIT_OBJECT_0) break;
            continue;
        }
        setStatus(L"Sound: playing into " + devName);

        bool primed = false;
        for (;;)
        {
            HANDLE h[2] = { evt, _stop };
            DWORD w = WaitForMultipleObjects(2, h, FALSE, 200);
            if (w == WAIT_OBJECT_0 + 1) break;
            UINT32 pad = 0;
            if (FAILED(client->GetCurrentPadding(&pad)))
            {
                setStatus(L"Sound: the virtual microphone went away, looking for it again");
                break;
            }
            UINT32 room = bufFrames - pad;
            if (room == 0) continue;
            BYTE* data = nullptr;
            if (FAILED(render->GetBuffer(room, &data))) break;
            float* out = (float*)data;
            EnterCriticalSection(&_cs);
            if (!primed && Fill() >= kPrime) primed = true;
            UINT32 i = 0;
            if (primed)
                for (; i < room && _rd < _wr; i++, _rd++)
                {
                    size_t at = (size_t)(_rd % kRingFrames) * 2;
                    out[i * 2] = _ring[at];
                    out[i * 2 + 1] = _ring[at + 1];
                }
            if (primed && i < room) primed = false;     // ran dry: wait for a little more sound
            LeaveCriticalSection(&_cs);
            for (; i < room; i++) { out[i * 2] = 0.f; out[i * 2 + 1] = 0.f; }
            render->ReleaseBuffer(room, 0);
            _playing = primed;
        }
        client->Stop();
        _playing = false;
    }
    CloseHandle(evt);
    if (SUCCEEDED(co)) CoUninitialize();
}
