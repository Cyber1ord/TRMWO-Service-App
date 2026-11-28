// Revival Studio Camera - shared log file writer.
#include "common.h"
#include <cstdarg>
#include <cstdio>
#include <cwchar>

namespace
{
    wchar_t g_component[16] = L"?";
    wchar_t g_exe[64] = L"";

    void InitExeName()
    {
        if (g_exe[0])
            return;
        wchar_t path[MAX_PATH] = {};
        GetModuleFileNameW(nullptr, path, MAX_PATH);
        const wchar_t* name = wcsrchr(path, L'\\');
        name = name ? name + 1 : path;
        wcsncpy_s(g_exe, name, _TRUNCATE);
    }
}

void LogSetComponent(const wchar_t* component)
{
    wcsncpy_s(g_component, component, _TRUNCATE);
}

std::wstring LogFolder()
{
    wchar_t buf[MAX_PATH] = {};
    DWORD n = GetEnvironmentVariableW(L"ProgramData", buf, MAX_PATH);
    std::wstring base = (n > 0 && n < MAX_PATH) ? std::wstring(buf) : std::wstring(L"C:\\ProgramData");
    return base + L"\\RevivalStudioCamera";
}

std::wstring LogFilePath()
{
    return LogFolder() + L"\\vcam.log";
}

void Log(const wchar_t* fmt, ...)
{
    InitExeName();
    wchar_t msg[1024];
    va_list args;
    va_start(args, fmt);
    _vsnwprintf_s(msg, _countof(msg), _TRUNCATE, fmt, args);
    va_end(args);

    SYSTEMTIME st;
    GetLocalTime(&st);
    wchar_t line[1300];
    _snwprintf_s(line, _countof(line), _TRUNCATE, L"%04u-%02u-%02u %02u:%02u:%02u.%03u [%s pid %lu %s] %s\r\n",
                 st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond, st.wMilliseconds,
                 g_component, GetCurrentProcessId(), g_exe, msg);
    OutputDebugStringW(line);

    char utf8[4000];
    int len = WideCharToMultiByte(CP_UTF8, 0, line, -1, utf8, sizeof(utf8), nullptr, nullptr);
    if (len <= 1)
        return;

    HANDLE h = CreateFileW(LogFilePath().c_str(), FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                           nullptr, OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (h == INVALID_HANDLE_VALUE)
        return;
    LARGE_INTEGER size = {};
    // safety valve: stop writing past 20 MB (the ctl tool rotates the log at install)
    if (GetFileSizeEx(h, &size) && size.QuadPart < 20LL * 1024 * 1024)
    {
        DWORD written = 0;
        WriteFile(h, utf8, (DWORD)(len - 1), &written, nullptr);
    }
    CloseHandle(h);
}

std::wstring HrToText(HRESULT hr)
{
    wchar_t* text = nullptr;
    DWORD n = FormatMessageW(FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS,
                             nullptr, (DWORD)hr, 0, (LPWSTR)&text, 0, nullptr);
    if (n == 0)
    {
        // Media Foundation errors live in mferror's message table (mfplat.dll)
        HMODULE mf = GetModuleHandleW(L"mfplat.dll");
        if (mf)
            n = FormatMessageW(FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_HMODULE | FORMAT_MESSAGE_IGNORE_INSERTS,
                               mf, (DWORD)hr, 0, (LPWSTR)&text, 0, nullptr);
    }
    wchar_t code[32];
    swprintf_s(code, L"0x%08X", (unsigned)hr);
    std::wstring result = code;
    if (n && text)
    {
        std::wstring t(text);
        while (!t.empty() && (t.back() == L'\r' || t.back() == L'\n' || t.back() == L' ' || t.back() == L'.'))
            t.pop_back();
        result += L" (" + t + L")";
    }
    if (text)
        LocalFree(text);
    return result;
}

std::wstring GuidToString(REFGUID g)
{
    wchar_t buf[64] = {};
    StringFromGUID2(g, buf, _countof(buf));
    return buf;
}

std::wstring SubtypeName(REFGUID g)
{
    if (g == MFVideoFormat_NV12) return L"NV12";
    if (g == MFVideoFormat_RGB32) return L"RGB32";
    if (g == MFVideoFormat_YUY2) return L"YUY2";
    if (g == MFVideoFormat_MJPG) return L"MJPG";
    if (g == MFVideoFormat_ARGB32) return L"ARGB32";
    return GuidToString(g);
}
