// rsvcam-ctl.exe - turns the Revival Studio Camera on/off.
//
//   rsvcam-ctl install    copy files, register the DLL, create + start the camera,
//                         self-test it, then keep it on until this window is closed
//                         (this is also what happens when you just double-click it)
//   rsvcam-ctl uninstall  remove the registration and the installed files
//   rsvcam-ctl status     show what is installed and which cameras Windows sees
//   rsvcam-ctl test       open the running camera like an app would and read pictures
//
// The exe asks for administrator rights (manifest) because the camera's COM
// registration has to live in HKEY_LOCAL_MACHINE for the Windows Frame Server.
#include "../src/common.h"
#include <mfreadwrite.h>
#include <shlobj.h>
#include <knownfolders.h>
#include <aclapi.h>
#include <sddl.h>
#include <cstdarg>
#include <cstdio>
#include <cwchar>
#include <vector>

#pragma comment(lib, "delayimp.lib")

typedef HRESULT(WINAPI* PFN_MFCreateVirtualCamera)(MFVirtualCameraType, MFVirtualCameraLifetime, MFVirtualCameraAccess,
                                                   LPCWSTR, LPCWSTR, const GUID*, ULONG, IMFVirtualCamera**);
typedef HRESULT(WINAPI* PFN_MFIsVirtualCameraTypeSupported)(MFVirtualCameraType, BOOL*);
typedef LONG(WINAPI* PFN_RtlGetVersion)(OSVERSIONINFOW*);

static bool g_interactive = false;
static HANDLE g_stopEvent = nullptr;
static HANDLE g_doneEvent = nullptr;

// ---------------------------------------------------------------------------
// output: every line goes to the console and the log file
static void Say(const wchar_t* fmt, ...)
{
    wchar_t msg[1024];
    va_list args;
    va_start(args, fmt);
    _vsnwprintf_s(msg, _countof(msg), _TRUNCATE, fmt, args);
    va_end(args);
    wprintf(L"%s\n", msg);
    fflush(stdout);
    Log(L"%s", msg);
}

static void PauseIfInteractive()
{
    if (!g_interactive)
        return;
    wprintf(L"\nPress Enter to close this window.\n");
    fflush(stdout);
    wchar_t line[16];
    fgetws(line, _countof(line), stdin);
}

// ---------------------------------------------------------------------------
static DWORD WindowsBuild()
{
    OSVERSIONINFOW v = {sizeof(v)};
    auto fn = (PFN_RtlGetVersion)GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "RtlGetVersion");
    if (fn && fn(&v) == 0)
        return v.dwBuildNumber;
    return 0;
}

static bool IsElevated()
{
    HANDLE token = nullptr;
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token))
        return false;
    TOKEN_ELEVATION e = {};
    DWORD size = 0;
    bool elevated = GetTokenInformation(token, TokenElevation, &e, sizeof(e), &size) && e.TokenIsElevated;
    CloseHandle(token);
    return elevated;
}

static std::wstring ExeDir()
{
    wchar_t path[MAX_PATH] = {};
    GetModuleFileNameW(nullptr, path, MAX_PATH);
    std::wstring s = path;
    return s.substr(0, s.find_last_of(L'\\'));
}

static std::wstring InstallDir()
{
    PWSTR pf = nullptr;
    std::wstring dir = L"C:\\Program Files";
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_ProgramFiles, 0, nullptr, &pf)) && pf)
        dir = pf;
    if (pf)
        CoTaskMemFree(pf);
    return dir + L"\\Revival Studio Camera";
}

static bool FileExists(const std::wstring& p)
{
    DWORD a = GetFileAttributesW(p.c_str());
    return a != INVALID_FILE_ATTRIBUTES && !(a & FILE_ATTRIBUTE_DIRECTORY);
}

static bool SamePath(const std::wstring& a, const std::wstring& b)
{
    wchar_t fa[MAX_PATH] = {}, fb[MAX_PATH] = {};
    GetFullPathNameW(a.c_str(), MAX_PATH, fa, nullptr);
    GetFullPathNameW(b.c_str(), MAX_PATH, fb, nullptr);
    return _wcsicmp(fa, fb) == 0;
}

static std::wstring Win32Text(DWORD err)
{
    return HrToText(HRESULT_FROM_WIN32(err));
}

// ---------------------------------------------------------------------------
// %PROGRAMDATA%\RevivalStudioCamera with an ACL that lets the Frame Server
// (LOCAL SERVICE), normal users and app containers write the log.
static void PrepareLogFolder()
{
    std::wstring folder = LogFolder();
    PSECURITY_DESCRIPTOR sd = nullptr;
    const wchar_t* sddl =
        L"D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;0x1301bf;;;BU)(A;OICI;0x1301bf;;;LS)"
        L"(A;OICI;0x1301bf;;;NS)(A;OICI;0x1301bf;;;AC)";
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, SDDL_REVISION_1, &sd, nullptr))
    {
        CreateDirectoryW(folder.c_str(), nullptr);
        return;
    }
    SECURITY_ATTRIBUTES sa = {sizeof(sa), sd, FALSE};
    CreateDirectoryW(folder.c_str(), &sa);
    BOOL present = FALSE, defaulted = FALSE;
    PACL dacl = nullptr;
    if (GetSecurityDescriptorDacl(sd, &present, &dacl, &defaulted) && present)
    {
        std::vector<wchar_t> path(folder.begin(), folder.end());
        path.push_back(0);
        DWORD err = SetNamedSecurityInfoW(path.data(), SE_FILE_OBJECT,
                                          DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
                                          nullptr, nullptr, dacl, nullptr);
        if (err != ERROR_SUCCESS)
            wprintf(L"Note: could not set permissions on %s (%s)\n", folder.c_str(), Win32Text(err).c_str());
    }
    LocalFree(sd);

    // keep the log small: start a new one when it passes 5 MB
    WIN32_FILE_ATTRIBUTE_DATA fad = {};
    std::wstring log = LogFilePath();
    if (GetFileAttributesExW(log.c_str(), GetFileExInfoStandard, &fad) && (fad.nFileSizeHigh > 0 || fad.nFileSizeLow > 5u * 1024 * 1024))
        MoveFileExW(log.c_str(), (folder + L"\\vcam.old.log").c_str(), MOVEFILE_REPLACE_EXISTING);
}

// Copy a file, coping with the old copy still being loaded by the Frame Server.
static bool InstallFile(const std::wstring& src, const std::wstring& dst)
{
    if (SamePath(src, dst))
        return true;
    if (!CopyFileW(src.c_str(), dst.c_str(), FALSE))
    {
        DWORD err = GetLastError();
        if (err == ERROR_SHARING_VIOLATION || err == ERROR_ACCESS_DENIED || err == ERROR_USER_MAPPED_FILE)
        {
            // In use: move the old one aside (allowed even while loaded) and delete it at next restart.
            wchar_t suffix[32];
            swprintf_s(suffix, L".old%lu", GetTickCount());
            std::wstring old = dst + suffix;
            if (MoveFileExW(dst.c_str(), old.c_str(), MOVEFILE_REPLACE_EXISTING))
            {
                MoveFileExW(old.c_str(), nullptr, MOVEFILE_DELAY_UNTIL_REBOOT);
                Log(L"%s was in use; moved it to %s", dst.c_str(), old.c_str());
                if (CopyFileW(src.c_str(), dst.c_str(), FALSE))
                    err = ERROR_SUCCESS;
                else
                    err = GetLastError();
            }
        }
        if (err != ERROR_SUCCESS)
        {
            Say(L"ERROR: could not copy %s to %s: %s", src.c_str(), dst.c_str(), Win32Text(err).c_str());
            return false;
        }
    }
    // Remove "downloaded from the internet" mark so Windows services will load it.
    DeleteFileW((dst + L":Zone.Identifier").c_str());
    return true;
}

static std::wstring RegisteredDllPath()
{
    wchar_t buf[MAX_PATH * 2] = {};
    DWORD size = sizeof(buf);
    LSTATUS st = RegGetValueW(HKEY_LOCAL_MACHINE, L"Software\\Classes\\CLSID\\" RSVCAM_CLSID_STRING L"\\InprocServer32",
                              nullptr, RRF_RT_REG_SZ, nullptr, buf, &size);
    return st == ERROR_SUCCESS ? std::wstring(buf) : std::wstring();
}

static HRESULT CallDllExport(const std::wstring& dll, const char* name)
{
    HMODULE h = LoadLibraryExW(dll.c_str(), nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
    if (!h)
        return HRESULT_FROM_WIN32(GetLastError());
    typedef HRESULT(STDAPICALLTYPE * PFN)();
    auto fn = (PFN)GetProcAddress(h, name);
    HRESULT hr = fn ? fn() : HRESULT_FROM_WIN32(ERROR_PROC_NOT_FOUND);
    FreeLibrary(h);
    return hr;
}

static std::wstring FrameServerState()
{
    SC_HANDLE scm = OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT);
    if (!scm)
        return L"unknown (cannot open service manager)";
    std::wstring result = L"not found";
    SC_HANDLE svc = OpenServiceW(scm, L"FrameServer", SERVICE_QUERY_STATUS | SERVICE_QUERY_CONFIG);
    if (svc)
    {
        SERVICE_STATUS ss = {};
        result = QueryServiceStatus(svc, &ss) ? (ss.dwCurrentState == SERVICE_RUNNING ? L"running" : L"not running (starts by itself when a camera is opened)")
                                              : L"unknown";
        alignas(8) BYTE buf[8192];
        DWORD needed = 0;
        auto cfg = reinterpret_cast<QUERY_SERVICE_CONFIGW*>(buf);
        if (QueryServiceConfigW(svc, cfg, sizeof(buf), &needed) && cfg->dwStartType == SERVICE_DISABLED)
            result += L", but DISABLED - the camera cannot work until 'Windows Camera Frame Server' is set to Manual";
        CloseServiceHandle(svc);
    }
    CloseServiceHandle(scm);
    return result;
}

// ---------------------------------------------------------------------------
// camera enumeration (what apps see)
struct CameraInfo
{
    std::wstring name;
    std::wstring link;
    ComPtr<IMFActivate> activate;
};

// device interface categories (ksmedia.h names, defined here to avoid header differences)
DEFINE_GUID(RSV_KSCATEGORY_VIDEO_CAMERA, 0xe5323777, 0xf976, 0x4f5b, 0x9b, 0x55, 0xb9, 0x46, 0x99, 0xc4, 0x6e, 0x44);
DEFINE_GUID(RSV_KSCATEGORY_SENSOR_CAMERA, 0x24e552d7, 0x6523, 0x47f7, 0xa6, 0x47, 0xd3, 0x46, 0x5b, 0xf1, 0xf5, 0xca);

// category == nullptr: Media Foundation's default list (what most apps use)
static std::vector<CameraInfo> ListCameras(const GUID* category = nullptr)
{
    std::vector<CameraInfo> result;
    ComPtr<IMFAttributes> attrs;
    if (FAILED(MFCreateAttributes(&attrs, 2)))
        return result;
    attrs->SetGUID(MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE, MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_GUID);
    if (category)
        attrs->SetGUID(MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_CATEGORY, *category);
    IMFActivate** devices = nullptr;
    UINT32 count = 0;
    if (FAILED(MFEnumDeviceSources(attrs.Get(), &devices, &count)))
        return result;
    for (UINT32 i = 0; i < count; i++)
    {
        CameraInfo info;
        WCHAR* s = nullptr;
        UINT32 len = 0;
        if (SUCCEEDED(devices[i]->GetAllocatedString(MF_DEVSOURCE_ATTRIBUTE_FRIENDLY_NAME, &s, &len)))
        {
            info.name = s;
            CoTaskMemFree(s);
        }
        if (SUCCEEDED(devices[i]->GetAllocatedString(MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_SYMBOLIC_LINK, &s, &len)))
        {
            info.link = s;
            CoTaskMemFree(s);
        }
        info.activate = devices[i];
        devices[i]->Release();
        result.push_back(info);
    }
    CoTaskMemFree(devices);
    return result;
}

static bool IsOurCamera(const CameraInfo& c)
{
    // Windows lists it as "Revival Studio Camera (Windows Virtual Camera)"
    const size_t n = wcslen(RSVCAM_FRIENDLY_NAME);
    return c.name.size() >= n && _wcsnicmp(c.name.c_str(), RSVCAM_FRIENDLY_NAME, n) == 0;
}

// ---------------------------------------------------------------------------
// self-test: open the camera like an app would and read a few frames
struct SelfTest
{
    IMFVirtualCamera* vcam = nullptr;   // fallback source if Windows does not list the camera
    bool pass = false;
    bool listed = false;
    std::wstring listedHow;
    std::wstring detail;
};

static DWORD WINAPI SelfTestThread(LPVOID param)
{
    auto* t = static_cast<SelfTest*>(param);
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    [&]() {
        ComPtr<IMFActivate> act;
        const GUID* categories[3] = {nullptr, &RSV_KSCATEGORY_VIDEO_CAMERA, &RSV_KSCATEGORY_SENSOR_CAMERA};
        const wchar_t* categoryNames[3] = {L"default camera list", L"KSCATEGORY_VIDEO_CAMERA", L"KSCATEGORY_SENSOR_CAMERA"};
        for (int tries = 0; tries < 20 && !act; tries++)
        {
            for (int c = 0; c < 3 && !act; c++)
            {
                auto cams = ListCameras(categories[c]);
                if (tries == 0 || tries == 19)
                {
                    std::wstring names;
                    for (auto& cam : cams)
                        names += L" [" + cam.name + L"]";
                    Log(L"self-test: %s has %u camera(s):%s", categoryNames[c], (unsigned)cams.size(), names.c_str());
                }
                for (auto& cam : cams)
                    if (IsOurCamera(cam))
                    {
                        act = cam.activate;
                        t->listedHow = categoryNames[c];
                        Log(L"self-test: found in %s: %s", categoryNames[c], cam.link.c_str());
                    }
            }
            if (!act)
                Sleep(500);
        }
        t->listed = act != nullptr;

        ComPtr<IMFMediaSource> source;
        HRESULT hr = S_OK;
        if (act)
        {
            hr = act->ActivateObject(IID_PPV_ARGS(&source));
            if (FAILED(hr))
            {
                t->detail = L"the camera is listed but could not be opened: " + HrToText(hr);
                return;
            }
        }
        else
        {
            // Not listed for apps: still check the camera makes pictures, straight
            // through the virtual camera object.
            hr = t->vcam ? t->vcam->GetMediaSource(&source) : E_POINTER;
            Log(L"self-test: camera not listed; IMFVirtualCamera::GetMediaSource -> %s", HrToText(hr).c_str());
            if (FAILED(hr))
            {
                t->detail = L"Windows does not list the camera, and it could not be opened directly: " + HrToText(hr);
                return;
            }
        }
        ComPtr<IMFSourceReader> reader;
        hr = MFCreateSourceReaderFromMediaSource(source.Get(), nullptr, &reader);
        if (FAILED(hr))
        {
            t->detail = L"could not create a reader: " + HrToText(hr);
            source->Shutdown();
            return;
        }
        ComPtr<IMFMediaType> type;
        GUID subtype = GUID_NULL;
        UINT32 w = 0, h = 0;
        if (SUCCEEDED(reader->GetCurrentMediaType((DWORD)MF_SOURCE_READER_FIRST_VIDEO_STREAM, &type)))
        {
            type->GetGUID(MF_MT_SUBTYPE, &subtype);
            MFGetAttributeSize(type.Get(), MF_MT_FRAME_SIZE, &w, &h);
        }
        int frames = 0;
        LARGE_INTEGER f, t0 = {}, t1 = {};
        QueryPerformanceFrequency(&f);
        DWORD length = 0;
        int whiteBarLuma = -1;
        for (int i = 0; i < 100 && frames < 31; i++)
        {
            DWORD stream = 0, flags = 0;
            LONGLONG ts = 0;
            ComPtr<IMFSample> sample;
            hr = reader->ReadSample((DWORD)MF_SOURCE_READER_FIRST_VIDEO_STREAM, 0, &stream, &flags, &ts, &sample);
            if (FAILED(hr) || (flags & MF_SOURCE_READERF_ERROR))
            {
                t->detail = L"reading a picture failed: " + HrToText(FAILED(hr) ? hr : E_FAIL);
                break;
            }
            if (!sample)
                continue;
            if (frames == 0)
            {
                QueryPerformanceCounter(&t0);
                ComPtr<IMFMediaBuffer> buf;
                if (SUCCEEDED(sample->ConvertToContiguousBuffer(&buf)))
                {
                    BYTE* data = nullptr;
                    DWORD max = 0;
                    if (SUCCEEDED(buf->Lock(&data, &max, &length)))
                    {
                        // luma of the left (white) bar, row 300 - should be about 180
                        if (subtype == MFVideoFormat_NV12 && w && length >= w * h * 3 / 2)
                            whiteBarLuma = data[300 * w + w / 14];
                        buf->Unlock();
                    }
                }
            }
            frames++;
            QueryPerformanceCounter(&t1);
        }
        double secs = frames > 1 ? (double)(t1.QuadPart - t0.QuadPart) / f.QuadPart : 0;
        double fps = secs > 0 ? (frames - 1) / secs : 0;
        wchar_t text[512];
        swprintf_s(text, L"%d frames, %ux%u %s, %lu bytes per frame, about %.1f frames per second, white bar brightness %d (expected about 180)",
                   frames, w, h, SubtypeName(subtype).c_str(), length, fps, whiteBarLuma);
        if (frames >= 2)
        {
            t->pass = true;
            t->detail = text;
        }
        else if (t->detail.empty())
        {
            t->detail = std::wstring(L"no pictures arrived. ") + text;
        }
        reader.Reset();
        source->Shutdown();
        if (act)
            act->ShutdownObject();
    }();
    CoUninitialize();
    return 0;
}

// ---------------------------------------------------------------------------
static BOOL WINAPI CtrlHandler(DWORD type)
{
    if (g_stopEvent)
        SetEvent(g_stopEvent);
    if (type == CTRL_CLOSE_EVENT || type == CTRL_LOGOFF_EVENT || type == CTRL_SHUTDOWN_EVENT)
    {
        // give the main thread a moment to remove the camera cleanly
        if (g_doneEvent)
            WaitForSingleObject(g_doneEvent, 4000);
    }
    return TRUE;
}

static DWORD WINAPI StdinThread(LPVOID)
{
    wchar_t line[64];
    while (fgetws(line, _countof(line), stdin))
    {
        if (line[0] == L'q' || line[0] == L'Q')
        {
            SetEvent(g_stopEvent);
            break;
        }
    }
    return 0;
}

static void ExplainStartError(HRESULT hr)
{
    Say(L"ERROR: Windows would not turn the camera on: %s", HrToText(hr).c_str());
    if (hr == E_ACCESSDENIED)
    {
        Say(L"  This usually means the Windows camera service cannot read rsvcam.dll, or the files are");
        Say(L"  marked as 'downloaded from the internet'. Delete the folder you unzipped, right-click the");
        Say(L"  zip > Properties > tick 'Unblock' > OK, unzip again and run this again as administrator.");
        Say(L"  Also check Settings > Privacy & security > Camera: 'Camera access' and");
        Say(L"  'Let desktop apps access your camera' must both be On.");
    }
    else if (hr == REGDB_E_CLASSNOTREG)
    {
        Say(L"  The camera software is not registered. Run this again as administrator.");
    }
    else if (hr == HRESULT_FROM_WIN32(ERROR_NOT_SUPPORTED) || hr == E_NOTIMPL)
    {
        Say(L"  This version of Windows does not support software cameras. It needs Windows 11.");
    }
    Say(L"  Please send the log file to the developer: %s", LogFilePath().c_str());
}

static int CmdInstall()
{
    Say(L"Revival Studio Camera - turning the camera on");
    Say(L"------------------------------------------------");

    DWORD build = WindowsBuild();
    Say(L"Windows build: %lu", build);
    if (build < 22000)
    {
        Say(L"ERROR: this needs Windows 11 (build 22000 or newer). This PC has Windows build %lu.", build);
        Say(L"       This (Windows 11) camera type is not available on Windows 10.");
        Say(L"");
        Say(L"  USE THIS INSTEAD on Windows 10: close this window and double-click");
        Say(L"      \"Install camera (Windows 10 and 11).cmd\"");
        Say(L"  in the same folder. It makes the same \"Revival Studio Camera\" with a method");
        Say(L"  that Windows 10 supports.");
        return 2;
    }
    if (build < 22621)
        Say(L"Note: this is an early Windows 11 (before 22H2). If the camera does not work, please run Windows Update first.");
    if (!IsElevated())
    {
        Say(L"ERROR: this must be run as administrator. Right-click rsvcam-ctl.exe and choose 'Run as administrator'.");
        return 3;
    }

    HMODULE sg = LoadLibraryExW(L"mfsensorgroup.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    auto createVcam = sg ? (PFN_MFCreateVirtualCamera)GetProcAddress(sg, "MFCreateVirtualCamera") : nullptr;
    auto isSupported = sg ? (PFN_MFIsVirtualCameraTypeSupported)GetProcAddress(sg, "MFIsVirtualCameraTypeSupported") : nullptr;
    if (!createVcam)
    {
        Say(L"ERROR: this Windows does not have the virtual camera feature (MFCreateVirtualCamera is missing).");
        Say(L"       It needs Windows 11, fully updated.");
        return 2;
    }
    if (isSupported)
    {
        BOOL supported = FALSE;
        HRESULT hr = isSupported(MFVirtualCameraType_SoftwareCameraSource, &supported);
        if (SUCCEEDED(hr) && !supported)
        {
            Say(L"ERROR: Windows says software cameras are not supported on this PC.");
            return 2;
        }
    }

    // 1. copy files
    std::wstring srcDir = ExeDir();
    std::wstring srcDll = srcDir + L"\\rsvcam.dll";
    std::wstring dstDir = InstallDir();
    std::wstring dstDll = dstDir + L"\\rsvcam.dll";
    if (!FileExists(srcDll))
    {
        Say(L"ERROR: rsvcam.dll was not found next to this program (%s).", srcDir.c_str());
        Say(L"       Unzip the whole download into one folder first, then run rsvcam-ctl.exe from there.");
        return 4;
    }
    if (FileExists(srcDll + L":Zone.Identifier"))
        Say(L"Note: the files are marked as downloaded from the internet; the installed copy will be unmarked.");
    Say(L"[1/5] Copying files to %s", dstDir.c_str());
    CreateDirectoryW(dstDir.c_str(), nullptr);
    if (!InstallFile(srcDll, dstDll))
        return 5;
    InstallFile(srcDir + L"\\rsvcam-ctl.exe", dstDir + L"\\rsvcam-ctl.exe");
    if (FileExists(srcDir + L"\\README-TEST.txt"))
        InstallFile(srcDir + L"\\README-TEST.txt", dstDir + L"\\README-TEST.txt");

    // 2. register the COM media source in HKLM
    Say(L"[2/5] Registering the camera software");
    HRESULT hr = CallDllExport(dstDll, "DllRegisterServer");
    if (FAILED(hr))
    {
        Say(L"ERROR: registering rsvcam.dll failed: %s", HrToText(hr).c_str());
        if (hr == HRESULT_FROM_WIN32(ERROR_MOD_NOT_FOUND) || hr == HRESULT_FROM_WIN32(ERROR_BAD_EXE_FORMAT))
            Say(L"       The DLL could not be loaded. This build is for 64-bit Windows 11 only.");
        return 6;
    }
    std::wstring reg = RegisteredDllPath();
    Say(L"      registered: %s", reg.c_str());
    if (!SamePath(reg, dstDll))
        Say(L"WARNING: registry points to '%s' instead of '%s'", reg.c_str(), dstDll.c_str());

    // 3. create the virtual camera
    Say(L"[3/5] Creating \"%s\"", RSVCAM_FRIENDLY_NAME);
    hr = MFStartup(MF_VERSION);
    if (FAILED(hr))
    {
        Say(L"ERROR: Media Foundation would not start: %s", HrToText(hr).c_str());
        Say(L"       On Windows 11 'N' editions install the 'Media Feature Pack' (Settings > Apps > Optional features).");
        return 7;
    }
    ComPtr<IMFVirtualCamera> vcam;
    const wchar_t* mode = L"all users";
    hr = createVcam(MFVirtualCameraType_SoftwareCameraSource, MFVirtualCameraLifetime_Session, MFVirtualCameraAccess_AllUsers,
                    RSVCAM_FRIENDLY_NAME, RSVCAM_CLSID_STRING, nullptr, 0, &vcam);
    Log(L"MFCreateVirtualCamera(Session, AllUsers) -> %s", HrToText(hr).c_str());
    if (FAILED(hr))
    {
        mode = L"current user only";
        hr = createVcam(MFVirtualCameraType_SoftwareCameraSource, MFVirtualCameraLifetime_Session, MFVirtualCameraAccess_CurrentUser,
                        RSVCAM_FRIENDLY_NAME, RSVCAM_CLSID_STRING, nullptr, 0, &vcam);
        Log(L"MFCreateVirtualCamera(Session, CurrentUser) -> %s", HrToText(hr).c_str());
    }
    if (FAILED(hr))
    {
        ExplainStartError(hr);
        MFShutdown();
        return 8;
    }
    Say(L"      created (%s)", mode);

    // 4. start it
    Say(L"[4/5] Starting the camera");
    hr = vcam->Start(nullptr);
    if (FAILED(hr))
    {
        ExplainStartError(hr);
        vcam->Remove();
        vcam.Reset();
        MFShutdown();
        return 9;
    }
    Say(L"      started");

    // 5. self-test
    Say(L"[5/5] Self-test: opening the camera like Zoom would (up to 30 seconds)...");
    // heap-allocated: if the test thread hangs we leave it running with valid memory
    SelfTest* test = new SelfTest();
    test->vcam = vcam.Get();
    vcam->AddRef();
    HANDLE th = CreateThread(nullptr, 0, SelfTestThread, test, 0, nullptr);
    DWORD wait = th ? WaitForSingleObject(th, 30000) : WAIT_FAILED;
    if (wait == WAIT_OBJECT_0)
    {
        if (test->pass && test->listed)
            Say(L"      SELF-TEST PASSED: %s", test->detail.c_str());
        else if (test->pass)
            Say(L"      SELF-TEST HALF PASSED: the camera makes pictures (%s), but Windows did not list it for apps.", test->detail.c_str());
        else
            Say(L"      SELF-TEST FAILED: %s", test->detail.c_str());
        if (test->listed)
            Log(L"self-test: listed via %s", test->listedHow.c_str());
    }
    else
        Say(L"      SELF-TEST FAILED: the camera did not deliver pictures within 30 seconds.");
    // (if the thread is stuck we leave it; it does not stop the camera)

    Say(L"");
    Say(L"================================================================");
    Say(L" The camera \"%s\" is ON.", RSVCAM_FRIENDLY_NAME);
    Say(L" Now open Zoom / Teams / Google Meet / the Windows Camera app and");
    Say(L" choose \"%s\" as the camera.", RSVCAM_FRIENDLY_NAME);
    Say(L"");
    Say(L" KEEP THIS WINDOW OPEN. Closing it turns the camera off.");
    Say(L" To turn it off: type q and press Enter, or close this window.");
    Say(L" Log file: %s", LogFilePath().c_str());
    Say(L"================================================================");

    g_stopEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    g_doneEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    SetConsoleCtrlHandler(CtrlHandler, TRUE);
    HANDLE in = CreateThread(nullptr, 0, StdinThread, nullptr, 0, nullptr);
    if (in)
        CloseHandle(in);
    WaitForSingleObject(g_stopEvent, INFINITE);

    Say(L"Turning the camera off...");
    hr = vcam->Remove();   // note: no Shutdown() first, that breaks Remove (see VCamSample)
    Log(L"IMFVirtualCamera::Remove -> %s", HrToText(hr).c_str());
    vcam.Reset();
    MFShutdown();
    Say(L"Camera is off.");
    SetEvent(g_doneEvent);
    if (th)
    {
        if (WaitForSingleObject(th, 0) == WAIT_OBJECT_0)
        {
            test->vcam->Release();
            delete test;
        }
        CloseHandle(th);
    }
    return 0;
}

static bool RemoveFileOrLater(const std::wstring& path)
{
    if (!FileExists(path))
        return true;
    if (DeleteFileW(path.c_str()))
        return true;
    std::wstring old = path + L".delete";
    if (MoveFileExW(path.c_str(), old.c_str(), MOVEFILE_REPLACE_EXISTING))
    {
        MoveFileExW(old.c_str(), nullptr, MOVEFILE_DELAY_UNTIL_REBOOT);
        return true;
    }
    MoveFileExW(path.c_str(), nullptr, MOVEFILE_DELAY_UNTIL_REBOOT);
    return false;
}

static int CmdUninstall()
{
    Say(L"Revival Studio Camera - uninstall");
    if (!IsElevated())
    {
        Say(L"ERROR: this must be run as administrator. Right-click and choose 'Run as administrator'.");
        return 3;
    }
    if (SUCCEEDED(MFStartup(MF_VERSION)))
    {
        for (auto& c : ListCameras())
            if (IsOurCamera(c))
                Say(L"Note: the camera is still on in another window. Close that window too.");
        MFShutdown();
    }
    LSTATUS st = RegDeleteTreeW(HKEY_LOCAL_MACHINE, L"Software\\Classes\\CLSID\\" RSVCAM_CLSID_STRING);
    if (st == ERROR_SUCCESS || st == ERROR_FILE_NOT_FOUND)
        Say(L"Registration removed.");
    else
        Say(L"ERROR: could not remove the registration: %s", Win32Text(st).c_str());

    std::wstring dir = InstallDir();
    bool allGone = true;
    for (const wchar_t* name : {L"rsvcam.dll", L"rsvcam-ctl.exe", L"README-TEST.txt"})
        allGone &= RemoveFileOrLater(dir + L"\\" + name);
    if (!RemoveDirectoryW(dir.c_str()) && GetFileAttributesW(dir.c_str()) != INVALID_FILE_ATTRIBUTES)
        MoveFileExW(dir.c_str(), nullptr, MOVEFILE_DELAY_UNTIL_REBOOT);
    Say(allGone ? L"Files removed from %s" : L"Some files in %s are in use and will be removed after a restart.", dir.c_str());
    Say(L"The log folder is kept for troubleshooting: %s", LogFolder().c_str());
    return 0;
}

// Opens the (already running) camera as a separate app would and reads frames.
static int CmdTest()
{
    Say(L"Revival Studio Camera - test (the camera must already be on in another window)");
    if (FAILED(MFStartup(MF_VERSION)))
    {
        Say(L"ERROR: Media Foundation would not start.");
        return 7;
    }
    SelfTest* test = new SelfTest();
    HANDLE th = CreateThread(nullptr, 0, SelfTestThread, test, 0, nullptr);
    DWORD wait = th ? WaitForSingleObject(th, 30000) : WAIT_FAILED;
    int rc = 1;
    if (wait != WAIT_OBJECT_0)
        Say(L"TEST FAILED: no pictures within 30 seconds.");
    else if (test->pass && test->listed)
    {
        Say(L"TEST PASSED: %s", test->detail.c_str());
        rc = 0;
    }
    else
        Say(L"TEST FAILED: %s", test->listed ? test->detail.c_str() : L"the camera is not on (Windows does not list it).");
    if (wait == WAIT_OBJECT_0)
        delete test;
    if (th)
        CloseHandle(th);
    MFShutdown();
    return rc;
}

static int CmdStatus()
{
    Say(L"Revival Studio Camera - status");
    DWORD build = WindowsBuild();
    Say(L"Windows build      : %lu %s", build, build >= 22000 ? L"(Windows 11 - OK)" : L"(NOT Windows 11 - camera cannot work)");
    HMODULE sg = LoadLibraryExW(L"mfsensorgroup.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    bool hasApi = sg && GetProcAddress(sg, "MFCreateVirtualCamera");
    Say(L"Virtual camera API: %s", hasApi ? L"present" : L"MISSING");
    Say(L"Administrator      : %s", IsElevated() ? L"yes" : L"no");
    std::wstring dll = InstallDir() + L"\\rsvcam.dll";
    Say(L"Installed DLL      : %s %s", dll.c_str(), FileExists(dll) ? L"(present)" : L"(MISSING)");
    std::wstring reg = RegisteredDllPath();
    Say(L"Registered DLL     : %s", reg.empty() ? L"(not registered)" : reg.c_str());
    Say(L"Frame Server       : %s", FrameServerState().c_str());
    if (SUCCEEDED(MFStartup(MF_VERSION)))
    {
        auto cams = ListCameras();
        Say(L"Cameras Windows sees (%u):", (unsigned)cams.size());
        bool found = false;
        for (auto& c : cams)
        {
            Say(L"  %s %s", IsOurCamera(c) ? L"*" : L"-", c.name.c_str());
            found |= IsOurCamera(c);
        }
        Say(found ? L"\"%s\" is ON." : L"\"%s\" is OFF (run rsvcam-ctl.exe as administrator and keep its window open).", RSVCAM_FRIENDLY_NAME);
        MFShutdown();
    }
    else
    {
        Say(L"Media Foundation could not start (Windows N edition without Media Feature Pack?)");
    }
    Say(L"Log file           : %s", LogFilePath().c_str());
    return 0;
}

int wmain(int argc, wchar_t** argv)
{
    LogSetComponent(L"ctl");
    std::wstring cmd = argc > 1 ? argv[1] : L"install";
    // Pause before exit when we own the console window (double-click, or a UAC
    // prompt opened a fresh window), so the volunteer can read the messages.
    DWORD pids[4];
    g_interactive = GetConsoleProcessList(pids, 4) == 1;
    for (auto& ch : cmd)
        ch = (wchar_t)towlower(ch);
    while (!cmd.empty() && (cmd[0] == L'-' || cmd[0] == L'/'))
        cmd.erase(0, 1);

    if (cmd == L"help" || cmd == L"h" || cmd == L"?")
    {
        wprintf(L"rsvcam-ctl install    turn the Revival Studio Camera on (keep the window open)\n"
                L"rsvcam-ctl uninstall  remove it\n"
                L"rsvcam-ctl status     show what is installed\n"
                L"rsvcam-ctl test       open the running camera like an app and read pictures\n");
        return 0;
    }

    if (IsElevated())
        PrepareLogFolder();
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    // Media Foundation DLLs are delay-loaded; check they exist before calling anything.
    if (!LoadLibraryExW(L"mfplat.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32))
    {
        Say(L"ERROR: Windows Media Foundation is missing on this PC.");
        Say(L"       On Windows 'N' editions install the 'Media Feature Pack' (Settings > Apps > Optional features).");
        PauseIfInteractive();
        return 7;
    }
    Log(L"rsvcam-ctl %s (build %lu)", cmd.c_str(), WindowsBuild());

    int rc;
    if (cmd == L"install" || cmd == L"on" || cmd == L"start")
        rc = CmdInstall();
    else if (cmd == L"uninstall" || cmd == L"remove")
        rc = CmdUninstall();
    else if (cmd == L"test")
        rc = CmdTest();
    else if (cmd == L"status")
        rc = CmdStatus();
    else
    {
        Say(L"Unknown command '%s'. Use install, uninstall or status.", cmd.c_str());
        rc = 1;
    }
    if (rc != 0 || cmd != L"install")
        PauseIfInteractive();
    CoUninitialize();
    return rc;
}
