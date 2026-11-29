// Revival Studio Camera receiver - tray program.
// Pick an NDI source from the tray menu: its picture appears in the "Revival Studio Camera"
// (Zoom, Teams, Meet...) and its sound plays into the virtual microphone (VB-Cable).
#include "core.h"
#include "dshow_out.h"
#include <shellapi.h>
#include <shlobj.h>
#include <cstdio>

#define WM_TRAY (WM_APP + 1)
#define ID_QUIT 1
#define ID_AUTOSTART 2
#define ID_LOG 3
#define ID_SOURCE0 1000

static FeedServer* g_feed;
static AudioOut* g_audio;
static NdiReceiver* g_rx;
static DShowOut* g_cam;
static NOTIFYICONDATAW g_nid;
static UINT g_taskbarCreated;
static std::vector<std::string> g_menuSources;

static std::wstring Wide(const std::string& s)
{
    if (s.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
    std::wstring w(n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), &w[0], n);
    return w;
}

static std::string Utf8(const std::wstring& w)
{
    if (w.empty()) return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
    std::string s(n, '\0');
    WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), &s[0], n, nullptr, nullptr);
    return s;
}

// ---- settings: %APPDATA%\RevivalStudioCamera\receiver.ini, one line "source=NAME" -----------------------
static std::wstring IniPath()
{
    wchar_t p[MAX_PATH] = {};
    if (FAILED(SHGetFolderPathW(nullptr, CSIDL_APPDATA, nullptr, 0, p))) return L"";
    std::wstring dir = std::wstring(p) + L"\\RevivalStudioCamera";
    CreateDirectoryW(dir.c_str(), nullptr);
    return dir + L"\\receiver.ini";
}

static std::string LoadSource()
{
    std::wstring ini = IniPath();
    if (ini.empty()) return "";
    FILE* f = nullptr;
    if (_wfopen_s(&f, ini.c_str(), L"rb") != 0 || !f) return "";
    char line[1024] = {};
    std::string out;
    while (fgets(line, sizeof(line), f))
    {
        std::string s = line;
        while (!s.empty() && (s.back() == '\n' || s.back() == '\r')) s.pop_back();
        if (s.rfind("source=", 0) == 0) out = s.substr(7);
    }
    fclose(f);
    return out;
}

static void SaveSource(const std::string& name)
{
    std::wstring ini = IniPath();
    if (ini.empty()) return;
    FILE* f = nullptr;
    if (_wfopen_s(&f, ini.c_str(), L"wb") != 0 || !f) return;
    fprintf(f, "source=%s\r\n", name.c_str());
    fclose(f);
}

// ---- start with Windows ----------------------------------------------------------------------------------
static const wchar_t* kRunKey = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
static const wchar_t* kRunName = L"RevivalStudioCameraReceiver";

static bool AutoStartOn()
{
    return RegGetValueW(HKEY_CURRENT_USER, kRunKey, kRunName, RRF_RT_REG_SZ, nullptr, nullptr, nullptr) == ERROR_SUCCESS;
}

static void SetAutoStart(bool on)
{
    HKEY k;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, kRunKey, 0, KEY_SET_VALUE, &k) != ERROR_SUCCESS) return;
    if (on)
    {
        wchar_t exe[MAX_PATH] = {};
        GetModuleFileNameW(nullptr, exe, MAX_PATH);
        std::wstring v = L"\"" + std::wstring(exe) + L"\"";
        RegSetValueExW(k, kRunName, 0, REG_SZ, (const BYTE*)v.c_str(), (DWORD)((v.size() + 1) * sizeof(wchar_t)));
    }
    else RegDeleteValueW(k, kRunName);
    RegCloseKey(k);
}

// ---- tray -----------------------------------------------------------------------------------------------
static std::wstring TipText()
{
    std::string sel = g_rx->Selected();
    std::wstring t = L"Revival Studio Camera";
    if (sel.empty()) t += L": choose an NDI source";
    else if (g_rx->Receiving()) t += L": " + Wide(sel) + L" (" + std::to_wstring(g_rx->Fps()) + L" fps)";
    else t += L": waiting for " + Wide(sel);
    return t;
}

static void UpdateTip()
{
    std::wstring t = TipText();
    wcsncpy_s(g_nid.szTip, t.c_str(), _TRUNCATE);
    g_nid.uFlags = NIF_TIP;
    Shell_NotifyIconW(NIM_MODIFY, &g_nid);
}

static void AddTray(HWND hwnd)
{
    ZeroMemory(&g_nid, sizeof(g_nid));
    g_nid.cbSize = sizeof(g_nid);
    g_nid.hWnd = hwnd;
    g_nid.uID = 1;
    g_nid.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
    g_nid.uCallbackMessage = WM_TRAY;
    g_nid.hIcon = LoadIconW(nullptr, IDI_APPLICATION);
    std::wstring t = TipText();
    wcsncpy_s(g_nid.szTip, t.c_str(), _TRUNCATE);
    Shell_NotifyIconW(NIM_ADD, &g_nid);
}

static void ShowMenu(HWND hwnd)
{
    HMENU m = CreatePopupMenu();
    AppendMenuW(m, MF_STRING | MF_DISABLED, 0, L"Revival Studio Camera - NDI receiver");
    AppendMenuW(m, MF_SEPARATOR, 0, nullptr);

    g_menuSources.clear();
    std::string sel = g_rx->Selected();
    auto sources = g_rx->Sources();
    for (auto& s : sources)
    {
        UINT flags = MF_STRING | (s.name == sel ? MF_CHECKED : 0);
        AppendMenuW(m, flags, ID_SOURCE0 + (UINT)g_menuSources.size(), Wide(s.name).c_str());
        g_menuSources.push_back(s.name);
    }
    if (!sel.empty())
    {
        bool listed = false;
        for (auto& s : sources) listed |= s.name == sel;
        if (!listed)   // chosen before, not on the network right now
        {
            AppendMenuW(m, MF_STRING | MF_CHECKED, ID_SOURCE0 + (UINT)g_menuSources.size(), (Wide(sel) + L" (not found now)").c_str());
            g_menuSources.push_back(sel);
        }
    }
    if (g_menuSources.empty()) AppendMenuW(m, MF_STRING | MF_DISABLED, 0, L"(no NDI sources found yet)");
    AppendMenuW(m, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(m, MF_STRING | MF_DISABLED, 0, g_cam->Status().c_str());
    AppendMenuW(m, MF_STRING | MF_DISABLED, 0, g_audio->Status().c_str());
    AppendMenuW(m, MF_STRING | (AutoStartOn() ? MF_CHECKED : 0), ID_AUTOSTART, L"Start with Windows");
    AppendMenuW(m, MF_STRING, ID_LOG, L"Open the log file");
    AppendMenuW(m, MF_STRING, ID_QUIT, L"Quit");

    POINT pt;
    GetCursorPos(&pt);
    SetForegroundWindow(hwnd);
    UINT cmd = TrackPopupMenu(m, TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_NONOTIFY, pt.x, pt.y, 0, hwnd, nullptr);
    DestroyMenu(m);
    if (cmd == ID_QUIT) DestroyWindow(hwnd);
    else if (cmd == ID_AUTOSTART) SetAutoStart(!AutoStartOn());
    else if (cmd == ID_LOG) ShellExecuteW(nullptr, L"open", LogFilePath().c_str(), nullptr, nullptr, SW_SHOWNORMAL);
    else if (cmd >= ID_SOURCE0 && cmd - ID_SOURCE0 < g_menuSources.size())
    {
        const std::string& name = g_menuSources[cmd - ID_SOURCE0];
        // choosing the one that is on already turns it off
        std::string now = g_rx->Selected();
        std::string next = (name == now) ? std::string() : name;
        g_rx->Select(next);
        SaveSource(next);
        Log(L"Source chosen: \"%S\"", next.c_str());
        UpdateTip();
    }
}

static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp)
{
    if (msg == g_taskbarCreated && msg != 0) { AddTray(hwnd); return 0; }
    switch (msg)
    {
    case WM_CREATE:
        AddTray(hwnd);
        SetTimer(hwnd, 1, 1000, nullptr);
        return 0;
    case WM_TIMER:
        UpdateTip();
        return 0;
    case WM_TRAY:
        if (lp == WM_RBUTTONUP || lp == WM_LBUTTONUP || lp == WM_CONTEXTMENU) ShowMenu(hwnd);
        return 0;
    case WM_DESTROY:
        KillTimer(hwnd, 1);
        Shell_NotifyIconW(NIM_DELETE, &g_nid);
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

static void ConsoleOn()
{
    // already redirected to a file or pipe (CI, "> out.txt")? then keep that
    HANDLE out = GetStdHandle(STD_OUTPUT_HANDLE);
    if (out && out != INVALID_HANDLE_VALUE && GetFileType(out) != FILE_TYPE_UNKNOWN) return;
    if (!AttachConsole(ATTACH_PARENT_PROCESS)) AllocConsole();
    FILE* f;
    freopen_s(&f, "CONOUT$", "w", stdout);
    freopen_s(&f, "CONOUT$", "w", stderr);
}

static LONG WINAPI CrashLog(EXCEPTION_POINTERS* ep)
{
    Log(L"CRASH: exception %08X at %p", ep->ExceptionRecord->ExceptionCode, ep->ExceptionRecord->ExceptionAddress);
    fprintf(stdout, "CRASH: exception %08X at %p\n", ep->ExceptionRecord->ExceptionCode, ep->ExceptionRecord->ExceptionAddress);
    fflush(stdout);
    return EXCEPTION_CONTINUE_SEARCH;
}

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, PWSTR, int)
{
    LogSetComponent(L"receiver");
    SetUnhandledExceptionFilter(CrashLog);
    std::wstring cmdline = GetCommandLineW();
    if (cmdline.find(L"--selftest") != std::wstring::npos)
    {
        ConsoleOn();
        return RunSelfTest();
    }

    size_t dt = cmdline.find(L"--dshow-test");
    if (dt != std::wstring::npos)
    {
        ConsoleOn();
        int secs = _wtoi(cmdline.c_str() + dt + 12);
        if (secs < 5) secs = 30;
        FeedServer feed; AudioOut audio; NdiReceiver rx(feed, audio);
        DShowOut cam(&rx);
        bool ok = cam.Start();
        printf("camera output: %s (%ls)\n", ok ? "started" : "NOT started", cam.Status().c_str());
        fflush(stdout);
        if (!ok) return 1;
        Sleep(secs * 1000);
        printf("camera output: %ls\n", cam.Status().c_str());
        cam.Stop();
        return 0;
    }

    HANDLE once = CreateMutexW(nullptr, TRUE, L"Local\\RevivalStudioCameraReceiver");
    if (GetLastError() == ERROR_ALREADY_EXISTS)
    {
        MessageBoxW(nullptr, L"The Revival Studio Camera receiver is already running (look for its icon near the clock).",
                    L"Revival Studio Camera", MB_OK | MB_ICONINFORMATION);
        return 0;
    }
    HRESULT co = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    Log(L"Receiver started");

    FeedServer feed;
    AudioOut audio;
    NdiReceiver rx(feed, audio);
    DShowOut cam(&rx);
    g_feed = &feed; g_audio = &audio; g_rx = &rx; g_cam = &cam;

    if (!rx.Start())
    {
        std::wstring m = rx.Why() + L"\n\nPut Processing.NDI.Lib.x64.dll in the same folder as this program, or install the free NDI Tools.";
        MessageBoxW(nullptr, m.c_str(), L"Revival Studio Camera", MB_OK | MB_ICONERROR);
        return 1;
    }
    if (!feed.Start())
        MessageBoxW(nullptr, L"The camera feed could not start (is another receiver open?). The picture will not reach the camera.",
                    L"Revival Studio Camera", MB_OK | MB_ICONWARNING);
    audio.Start();
    cam.Start();          // the Windows 10/11 camera; fine if it is not installed (the status line says so)
    rx.Select(LoadSource());

    g_taskbarCreated = RegisterWindowMessageW(L"TaskbarCreated");
    WNDCLASSW wc = {};
    wc.lpfnWndProc = WndProc;
    wc.hInstance = inst;
    wc.lpszClassName = L"RSVCamReceiverWnd";
    RegisterClassW(&wc);
    HWND hwnd = CreateWindowW(wc.lpszClassName, L"Revival Studio Camera receiver", 0, 0, 0, 0, 0, nullptr, nullptr, inst, nullptr);
    if (!hwnd) return 1;

    MSG msg;
    while (GetMessageW(&msg, nullptr, 0, 0) > 0)
    {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    cam.Stop();
    rx.Stop();
    audio.Stop();
    feed.Stop();
    Log(L"Receiver stopped");
    if (SUCCEEDED(co)) CoUninitialize();
    if (once) CloseHandle(once);
    return 0;
}
