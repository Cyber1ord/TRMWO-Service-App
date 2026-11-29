#include "feed_server.h"
#include <sddl.h>

namespace
{
    // who may read the picture: the user running the receiver, the Frame Server (local service), the system and administrators
    std::wstring MakeSddl()
    {
        std::wstring sddl = L"D:(A;;GA;;;SY)(A;;GA;;;LS)(A;;GA;;;BA)";
        HANDLE tok = nullptr;
        if (OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &tok))
        {
            DWORD n = 0;
            GetTokenInformation(tok, TokenUser, nullptr, 0, &n);
            std::vector<BYTE> buf(n ? n : 1);
            if (n && GetTokenInformation(tok, TokenUser, buf.data(), n, &n))
            {
                LPWSTR s = nullptr;
                if (ConvertSidToStringSidW(((TOKEN_USER*)buf.data())->User.Sid, &s))
                {
                    sddl += L"(A;;GA;;;" + std::wstring(s) + L")";
                    LocalFree(s);
                }
            }
            CloseHandle(tok);
        }
        return sddl;
    }
}

FeedServer::FeedServer()
{
    InitializeCriticalSection(&_cs);
}

FeedServer::~FeedServer()
{
    Stop();
    DeleteCriticalSection(&_cs);
}

bool FeedServer::Start()
{
    if (_thread) return true;
    std::wstring sddl = MakeSddl();
    SECURITY_ATTRIBUTES sa = { sizeof(sa), nullptr, FALSE };
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.c_str(), SDDL_REVISION_1, &sa.lpSecurityDescriptor, nullptr))
    {
        Log(L"Feed: cannot make the pipe's access list: %s", HrToText(HRESULT_FROM_WIN32(GetLastError())).c_str());
        return false;
    }
    _pipe = CreateNamedPipeW(RSFEED_PIPE_NAME,
                             PIPE_ACCESS_OUTBOUND | FILE_FLAG_OVERLAPPED | FILE_FLAG_FIRST_PIPE_INSTANCE,
                             PIPE_TYPE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                             1, 4 * 1024 * 1024, 0, 0, &sa);
    DWORD err = GetLastError();
    LocalFree(sa.lpSecurityDescriptor);
    if (_pipe == INVALID_HANDLE_VALUE)
    {
        Log(L"Feed: cannot open the pipe (another receiver running?): %s", HrToText(HRESULT_FROM_WIN32(err)).c_str());
        return false;
    }
    _stop = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    _newFrame = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    _latest.assign((size_t)kFeedW * kFeedH, 0);
    _thread = CreateThread(nullptr, 0, ThreadMain, this, 0, nullptr);
    if (!_thread)
    {
        CloseHandle(_pipe); _pipe = INVALID_HANDLE_VALUE;
        return false;
    }
    Log(L"Feed: the camera feed is ready (pipe open)");
    return true;
}

void FeedServer::Stop()
{
    if (!_thread) return;
    SetEvent(_stop);
    WaitForSingleObject(_thread, 5000);
    CloseHandle(_thread);
    _thread = nullptr;
    if (_pipe != INVALID_HANDLE_VALUE) CloseHandle(_pipe);
    _pipe = INVALID_HANDLE_VALUE;
    CloseHandle(_stop); _stop = nullptr;
    CloseHandle(_newFrame); _newFrame = nullptr;
}

void FeedServer::Publish(const uint32_t* px)
{
    if (!_thread || !_connected) return;     // nobody is looking: do not copy 8 MB for nothing
    EnterCriticalSection(&_cs);
    memcpy(_latest.data(), px, (size_t)kFeedW * kFeedH * 4);
    _have = true;
    _seq++;
    LeaveCriticalSection(&_cs);
    SetEvent(_newFrame);
}

void FeedServer::NoSignal()
{
    if (!_thread) return;
    EnterCriticalSection(&_cs);
    _have = false;
    _seq++;
    LeaveCriticalSection(&_cs);
    SetEvent(_newFrame);
}

DWORD WINAPI FeedServer::ThreadMain(LPVOID self)
{
    static_cast<FeedServer*>(self)->Run();
    return 0;
}

bool FeedServer::WriteAll(HANDLE pipe, const void* data, DWORD size)
{
    HANDLE ev = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (!ev) return false;
    bool ok = true;
    const BYTE* p = (const BYTE*)data;
    DWORD sent = 0;
    while (sent < size)
    {
        OVERLAPPED ov = {};
        ov.hEvent = ev;
        ResetEvent(ev);
        DWORD n = 0;
        if (!WriteFile(pipe, p + sent, size - sent, &n, &ov))
        {
            if (GetLastError() != ERROR_IO_PENDING) { ok = false; break; }
            HANDLE h[2] = { ev, _stop };
            if (WaitForMultipleObjects(2, h, FALSE, 5000) != WAIT_OBJECT_0)
            {
                CancelIoEx(pipe, &ov);
                GetOverlappedResult(pipe, &ov, &n, TRUE);
                ok = false;   // stop asked, or the camera stopped reading for 5 s
                break;
            }
            if (!GetOverlappedResult(pipe, &ov, &n, FALSE)) { ok = false; break; }
        }
        sent += n;
    }
    CloseHandle(ev);
    return ok;
}

void FeedServer::Run()
{
    HANDLE connEv = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    std::vector<uint32_t> out((size_t)kFeedW * kFeedH);
    while (WaitForSingleObject(_stop, 0) != WAIT_OBJECT_0)
    {
        // wait for the camera to open the pipe
        OVERLAPPED ov = {};
        ov.hEvent = connEv;
        ResetEvent(connEv);
        BOOL ok = ConnectNamedPipe(_pipe, &ov);
        DWORD e = GetLastError();
        if (!ok && e == ERROR_IO_PENDING)
        {
            HANDLE h[2] = { connEv, _stop };
            if (WaitForMultipleObjects(2, h, FALSE, INFINITE) != WAIT_OBJECT_0)
            {
                CancelIoEx(_pipe, &ov);
                break;
            }
        }
        else if (!ok && e != ERROR_PIPE_CONNECTED)
        {
            Log(L"Feed: ConnectNamedPipe failed %s", HrToText(HRESULT_FROM_WIN32(e)).c_str());
            if (WaitForSingleObject(_stop, 1000) == WAIT_OBJECT_0) break;
            DisconnectNamedPipe(_pipe);
            continue;
        }
        _connected = true;
        Log(L"Feed: the camera is looking at the feed");

        unsigned lastSeq = 0;
        bool wasLive = false;
        ULONGLONG lastSend = GetTickCount64();
        bool announcedNoSignal = false;
        for (;;)
        {
            HANDLE h[2] = { _newFrame, _stop };
            DWORD w = WaitForMultipleObjects(2, h, FALSE, 500);
            if (w == WAIT_OBJECT_0 + 1) break;
            bool live = false, send = false;
            unsigned seq = 0;
            EnterCriticalSection(&_cs);
            seq = _seq;
            if (w == WAIT_OBJECT_0 && seq != lastSeq)
            {
                live = _have;
                if (live) memcpy(out.data(), _latest.data(), (size_t)kFeedW * kFeedH * 4);
                send = true;
            }
            LeaveCriticalSection(&_cs);
            if (!send)
            {
                // no new picture for a second: say so once, so the camera does not freeze on the last one
                if (GetTickCount64() - lastSend > 1000 && !announcedNoSignal) { live = false; send = true; }
                else continue;
            }
            lastSeq = seq;
            FeedHeader hd = { kFeedMagic, kFeedVersion, kFeedW, kFeedH, seq, live ? kFeedLive : 0u, live ? (uint32_t)kFeedW * kFeedH * 4 : 0u, 0 };
            if (!WriteAll(_pipe, &hd, sizeof(hd))) break;
            if (live && !WriteAll(_pipe, out.data(), hd.payload)) break;
            lastSend = GetTickCount64();
            announcedNoSignal = !live;
            wasLive = live;
        }
        (void)wasLive;
        _connected = false;
        DisconnectNamedPipe(_pipe);
        Log(L"Feed: the camera closed the feed");
    }
    CloseHandle(connEv);
}
