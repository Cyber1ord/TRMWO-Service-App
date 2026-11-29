// Revival Studio Camera receiver - sends the live picture to the camera over a local pipe.
#pragma once
#include "../src/common.h"
#include "../src/feedproto.h"
#include <vector>

class FeedServer
{
public:
    FeedServer();
    ~FeedServer();
    bool Start();                       // false if another receiver already owns the pipe
    void Stop();
    // newest picture: kFeedW x kFeedH BGRX, packed
    void Publish(const uint32_t* px);
    // the NDI source went away: tell the camera so it shows the test pattern again
    void NoSignal();
    bool Connected() const { return _connected; }

private:
    static DWORD WINAPI ThreadMain(LPVOID self);
    void Run();
    bool WriteAll(HANDLE pipe, const void* data, DWORD size);

    HANDLE _thread = nullptr;
    HANDLE _stop = nullptr;
    HANDLE _newFrame = nullptr;
    HANDLE _pipe = INVALID_HANDLE_VALUE;
    CRITICAL_SECTION _cs;
    std::vector<uint32_t> _latest;
    unsigned _seq = 0;
    bool _have = false;
    volatile bool _connected = false;
    volatile bool _failed = false;
};
