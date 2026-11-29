#include "dshow_out.h"
#include "../src/pattern.h"

DShowOut::DShowOut(NdiReceiver* rx) : _rx(rx)
{
    InitializeCriticalSection(&_cs);
}

DShowOut::~DShowOut()
{
    Stop();
    DeleteCriticalSection(&_cs);
}

void DShowOut::SetStatus(const std::wstring& s)
{
    EnterCriticalSection(&_cs);
    if (_status != s) { _status = s; Log(L"Camera: %s", s.c_str()); }
    LeaveCriticalSection(&_cs);
}

std::wstring DShowOut::Status()
{
    EnterCriticalSection(&_cs);
    std::wstring s = _status;
    LeaveCriticalSection(&_cs);
    return s;
}

bool DShowOut::Start()
{
    if (_thread) return true;
    wchar_t p[MAX_PATH] = {};
    DWORD n = GetModuleFileNameW(nullptr, p, MAX_PATH);
    std::wstring dir(p, n < MAX_PATH ? n : 0);
    size_t k = dir.find_last_of(L"\\/");
    dir = k == std::wstring::npos ? L"" : dir.substr(0, k);
    std::wstring dll = dir + L"\\rsvcam-dshow.dll";
    _dll = LoadLibraryExW(dll.c_str(), nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
    if (!_dll)
    {
        SetStatus(L"Camera (Windows 10/11): rsvcam-dshow.dll not found next to this program");
        return false;
    }
    *(void**)&_create = (void*)GetProcAddress(_dll, "scCreateCamera");
    *(void**)&_delete = (void*)GetProcAddress(_dll, "scDeleteCamera");
    *(void**)&_send = (void*)GetProcAddress(_dll, "scSendFrame");
    *(void**)&_wait = (void*)GetProcAddress(_dll, "scWaitForConnection");
    if (!_create || !_delete || !_send || !_wait)
    {
        SetStatus(L"Camera (Windows 10/11): rsvcam-dshow.dll is the wrong version");
        return false;
    }
    _cam = _create(kFeedW, kFeedH, 30.0f);
    if (!_cam)
    {
        SetStatus(L"Camera (Windows 10/11): cannot start (another program is already using the camera feed)");
        return false;
    }
    _stop = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    _thread = CreateThread(nullptr, 0, ThreadMain, this, 0, nullptr);
    SetStatus(L"Camera (Windows 10/11): ready - no app is using it yet");
    return _thread != nullptr;
}

void DShowOut::Stop()
{
    if (_thread)
    {
        SetEvent(_stop);
        WaitForSingleObject(_thread, 5000);
        CloseHandle(_thread);
        CloseHandle(_stop);
        _thread = nullptr;
        _stop = nullptr;
    }
    if (_cam && _delete) _delete(_cam);
    _cam = nullptr;
    // the DLL stays loaded until the program ends (the camera filter code may still be running inside it)
}

DWORD WINAPI DShowOut::ThreadMain(LPVOID self)
{
    static_cast<DShowOut*>(self)->Run();
    return 0;
}

void DShowOut::Run()
{
    const size_t N = (size_t)kFeedW * kFeedH;
    std::vector<uint32_t> px(N);
    std::vector<uint8_t> bgr(N * 3);
    TestPattern tp;
    tp.Init(kFeedW, kFeedH);
    unsigned long long frame = 0;
    bool wasLive = false;

    while (WaitForSingleObject(_stop, 0) != WAIT_OBJECT_0)
    {
        if (!_wait(_cam, 0.25f))      // nobody has the camera open: do no work
        {
            _inUse = false;
            SetStatus(L"Camera (Windows 10/11): ready - no app is using it yet");
            continue;
        }
        _inUse = true;
        if (_rx) _rx->NeedPicture();
        const uint32_t* src = nullptr;
        bool live = _rx && _rx->CopyLatest(px.data());
        if (live) src = px.data();
        else { tp.Render(frame); src = tp.Pixels(); }
        if (live != wasLive || frame == 0)
        {
            SetStatus(live ? L"Camera (Windows 10/11): an app is using it - showing the NDI picture"
                           : L"Camera (Windows 10/11): an app is using it - showing the test picture");
            wasLive = live;
        }
        // BGRX (4 bytes) -> BGR (3 bytes), top row first
        const uint8_t* s = (const uint8_t*)src;
        uint8_t* d = bgr.data();
        for (size_t i = 0; i < N; i++, s += 4, d += 3) { d[0] = s[0]; d[1] = s[1]; d[2] = s[2]; }
        _send(_cam, bgr.data());      // waits for the right moment (30 fps) by itself
        frame++;
    }
}
