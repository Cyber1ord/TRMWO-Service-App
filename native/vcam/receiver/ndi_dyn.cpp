#include "ndi_dyn.h"
#include "../src/common.h"
#include <vector>

namespace ndi
{
    static std::wstring ExeFolder()
    {
        wchar_t p[MAX_PATH] = {};
        DWORD n = GetModuleFileNameW(nullptr, p, MAX_PATH);
        if (n == 0 || n >= MAX_PATH) return L"";
        std::wstring s(p);
        size_t k = s.find_last_of(L"\\/");
        return k == std::wstring::npos ? L"" : s.substr(0, k);
    }

    bool Lib::Load()
    {
        std::vector<std::wstring> tries;
        std::wstring dir = ExeFolder();
        if (!dir.empty()) tries.push_back(dir + L"\\Processing.NDI.Lib.x64.dll");   // the copy that comes with the app
        for (const wchar_t* e : { L"NDI_RUNTIME_DIR_V6", L"NDI_RUNTIME_DIR_V5", L"NDI_RUNTIME_DIR_V4" })
        {
            wchar_t buf[MAX_PATH] = {};
            DWORD n = GetEnvironmentVariableW(e, buf, MAX_PATH);
            if (n > 0 && n < MAX_PATH) tries.push_back(std::wstring(buf) + L"\\Processing.NDI.Lib.x64.dll");
        }
        tries.push_back(L"Processing.NDI.Lib.x64.dll");

        HMODULE h = nullptr;
        for (auto& t : tries)
        {
            h = LoadLibraryW(t.c_str());
            if (h) { from = t; break; }
        }
        if (!h) { why = L"The NDI runtime (Processing.NDI.Lib.x64.dll) was not found next to this program."; return false; }

#define S(f, n) *(void**)&f = (void*)GetProcAddress(h, n)
        S(initialize, "NDIlib_initialize");
        S(find_create_v2, "NDIlib_find_create_v2");
        S(find_wait_for_sources, "NDIlib_find_wait_for_sources");
        S(find_get_current_sources, "NDIlib_find_get_current_sources");
        S(find_destroy, "NDIlib_find_destroy");
        S(recv_create_v3, "NDIlib_recv_create_v3");
        S(recv_capture_v2, "NDIlib_recv_capture_v2");
        S(recv_free_video_v2, "NDIlib_recv_free_video_v2");
        S(recv_free_audio_v2, "NDIlib_recv_free_audio_v2");
        S(recv_destroy, "NDIlib_recv_destroy");
        S(send_create, "NDIlib_send_create");
        S(send_send_video_v2, "NDIlib_send_send_video_v2");
        S(send_send_audio_v2, "NDIlib_send_send_audio_v2");
        S(send_destroy, "NDIlib_send_destroy");
#undef S
        if (!initialize || !find_create_v2 || !find_get_current_sources || !recv_create_v3 || !recv_capture_v2 ||
            !recv_free_video_v2 || !recv_free_audio_v2 || !recv_destroy)
        { why = L"The NDI runtime is too old."; return false; }
        if (!initialize()) { why = L"NDI cannot start on this computer (its processor is not supported)."; return false; }
        ok = true;
        return true;
    }

    Lib& Get()
    {
        static Lib L;
        static bool once = false;
        if (!once) { once = true; L.Load(); }
        return L;
    }
}
