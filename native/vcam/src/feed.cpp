#include "feed.h"

FeedClient::FeedClient()
{
    InitializeSRWLock(&_lock);
}

FeedClient::~FeedClient()
{
    Stop();
}

void FeedClient::Start()
{
    if (_thread) return;
    _stop = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (!_stop) return;
    _thread = CreateThread(nullptr, 0, ThreadMain, this, 0, nullptr);
    if (!_thread) { CloseHandle(_stop); _stop = nullptr; }
}

void FeedClient::Stop()
{
    if (!_thread) return;
    SetEvent(_stop);
    WaitForSingleObject(_thread, 5000);
    CloseHandle(_thread);
    CloseHandle(_stop);
    _thread = nullptr;
    _stop = nullptr;
    SetLive(false);
}

DWORD WINAPI FeedClient::ThreadMain(LPVOID self)
{
    static_cast<FeedClient*>(self)->Run();
    return 0;
}

void FeedClient::SetLive(bool live)
{
    AcquireSRWLockExclusive(&_lock);
    _live = live;
    ReleaseSRWLockExclusive(&_lock);
}

unsigned FeedClient::Seq()
{
    AcquireSRWLockExclusive(&_lock);
    unsigned s = _seq;
    ReleaseSRWLockExclusive(&_lock);
    return s;
}

bool FeedClient::Fetch(TestPattern& p)
{
    AcquireSRWLockExclusive(&_lock);
    bool ok = _live && !_front.empty() && (GetTickCount64() - _frameTick) < 1000;
    if (ok)
        p.LoadBGRX(_front.data(), kFeedW, kFeedH);
    bool changed = ok != _loggedLive;
    _loggedLive = ok;
    ReleaseSRWLockExclusive(&_lock);
    if (changed)
        Log(ok ? L"Feed: live picture from the receiver is showing" : L"Feed: no live picture, showing the test pattern");
    return ok;
}

// Reads exactly `size` bytes. Returns false on error, closed pipe or stop.
bool FeedClient::ReadAll(HANDLE pipe, void* buf, DWORD size)
{
    HANDLE ev = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (!ev) return false;
    bool ok = true;
    BYTE* p = (BYTE*)buf;
    DWORD got = 0;
    while (got < size)
    {
        OVERLAPPED ov = {};
        ov.hEvent = ev;
        ResetEvent(ev);
        DWORD n = 0;
        BOOL r = ReadFile(pipe, p + got, size - got, &n, &ov);
        if (!r)
        {
            if (GetLastError() != ERROR_IO_PENDING) { ok = false; break; }
            HANDLE h[2] = { ev, _stop };
            DWORD w = WaitForMultipleObjects(2, h, FALSE, INFINITE);
            if (w != WAIT_OBJECT_0)
            {
                CancelIoEx(pipe, &ov);
                GetOverlappedResult(pipe, &ov, &n, TRUE);
                ok = false;
                break;
            }
            if (!GetOverlappedResult(pipe, &ov, &n, FALSE)) { ok = false; break; }
        }
        if (n == 0) { ok = false; break; }
        got += n;
    }
    CloseHandle(ev);
    return ok;
}

void FeedClient::Run()
{
    _back.assign((size_t)kFeedW * kFeedH, 0);
    ULONGLONG lastErrLog = 0;
    DWORD lastErr = 0;
    while (WaitForSingleObject(_stop, 0) != WAIT_OBJECT_0)
    {
        HANDLE pipe = CreateFileW(RSFEED_PIPE_NAME, GENERIC_READ, 0, nullptr, OPEN_EXISTING,
                                  FILE_FLAG_OVERLAPPED | SECURITY_SQOS_PRESENT | SECURITY_ANONYMOUS, nullptr);
        if (pipe == INVALID_HANDLE_VALUE)
        {
            DWORD e = GetLastError();
            // not running (file not found) is normal; anything else is worth a line, now and then
            if (e != ERROR_FILE_NOT_FOUND && (e != lastErr || GetTickCount64() - lastErrLog > 60000))
            {
                Log(L"Feed: cannot open the receiver's pipe: %s", HrToText(HRESULT_FROM_WIN32(e)).c_str());
                lastErr = e;
                lastErrLog = GetTickCount64();
            }
            if (e == ERROR_PIPE_BUSY) WaitNamedPipeW(RSFEED_PIPE_NAME, 500);
            else if (WaitForSingleObject(_stop, 500) == WAIT_OBJECT_0) break;
            continue;
        }
        Log(L"Feed: connected to the receiver");
        lastErr = 0;
        for (;;)
        {
            FeedHeader h = {};
            if (!ReadAll(pipe, &h, sizeof(h))) break;
            if (!FeedHeaderValid(h)) { Log(L"Feed: bad data from the receiver, reconnecting"); break; }
            if (h.flags & kFeedLive)
            {
                if (!ReadAll(pipe, _back.data(), h.payload)) break;
                AcquireSRWLockExclusive(&_lock);
                _front.swap(_back);
                if (_back.size() != (size_t)kFeedW * kFeedH) _back.assign((size_t)kFeedW * kFeedH, 0);
                _live = true;
                _frameTick = GetTickCount64();
                _seq = h.seq;
                ReleaseSRWLockExclusive(&_lock);
            }
            else
            {
                SetLive(false);   // the receiver says the NDI source is gone
            }
        }
        CloseHandle(pipe);
        SetLive(false);
        Log(L"Feed: receiver disconnected");
    }
}
