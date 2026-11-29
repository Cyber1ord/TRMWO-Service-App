// Revival Studio Camera receiver - feeds the DirectShow camera (works on Windows 10 and 11).
// The camera itself is rsvcam-dshow.dll (registered once with the install script); this program
// loads the same DLL and sends it the pictures: the NDI picture when one is live, otherwise the test pattern.
#pragma once
#include "core.h"

class DShowOut
{
public:
    explicit DShowOut(NdiReceiver* rx);
    ~DShowOut();
    bool Start();            // false: rsvcam-dshow.dll missing, or another program already owns the camera
    void Stop();
    std::wstring Status();   // one line for the menu
    bool InUse() const { return _inUse; }

private:
    static DWORD WINAPI ThreadMain(LPVOID self);
    void Run();
    void SetStatus(const std::wstring& s);

    NdiReceiver* _rx;
    HMODULE _dll = nullptr;
    void* _cam = nullptr;
    void* (__cdecl* _create)(int, int, float) = nullptr;
    void (__cdecl* _delete)(void*) = nullptr;
    void (__cdecl* _send)(void*, const void*) = nullptr;
    bool (__cdecl* _wait)(void*, float) = nullptr;
    HANDLE _thread = nullptr, _stop = nullptr;
    CRITICAL_SECTION _cs;
    std::wstring _status = L"Camera: starting";
    volatile bool _inUse = false;
};
