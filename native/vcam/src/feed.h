// Revival Studio Camera - reads the live picture from the receiver app (pipe client).
// Used inside the camera (Frame Server) and in the receiver's self-test.
#pragma once
#include "common.h"
#include "feedproto.h"
#include "pattern.h"
#include <vector>

class FeedClient
{
public:
    FeedClient();
    ~FeedClient();
    void Start();
    void Stop();
    // If a live picture arrived in the last second, puts it in `p` and returns true.
    bool Fetch(TestPattern& p);
    // seq of the newest picture received (0 = none yet)
    unsigned Seq();

private:
    static DWORD WINAPI ThreadMain(LPVOID self);
    void Run();
    bool ReadAll(HANDLE pipe, void* buf, DWORD size);
    void SetLive(bool live);

    HANDLE _thread = nullptr;
    HANDLE _stop = nullptr;
    SRWLOCK _lock = SRWLOCK_INIT;
    std::vector<uint32_t> _front;   // newest complete picture
    std::vector<uint32_t> _back;    // being received
    bool _live = false;
    ULONGLONG _frameTick = 0;
    unsigned _seq = 0;
    bool _loggedLive = false;
};
