// rsvcam-smoke.exe - loads rsvcam.dll in-process (no Frame Server, no virtual camera)
// and drives the media source the way the Frame Server does: activate, set an
// allocator, start, request samples, check the pictures, stop, shut down.
// Also checks DllRegisterServer/DllUnregisterServer when run as administrator.
//
//   rsvcam-smoke <path\to\rsvcam.dll> [output-folder-for-bmp]
//
// Exit 0 = passed (or SKIPPED when Media Foundation is not installed), 1 = failed.
#include "../src/common.h"
#include <cstdio>
#include <vector>

#pragma comment(lib, "delayimp.lib")

static int g_fail = 0;
#define CHECK(cond, ...) do { if (!(cond)) { wprintf(L"FAIL: " __VA_ARGS__); wprintf(L"\n"); g_fail++; } } while (0)
#define CHECK_HR(expr) do { HRESULT h_ = (expr); if (FAILED(h_)) { wprintf(L"FAIL: %S -> 0x%08X (line %d)\n", #expr, (unsigned)h_, __LINE__); g_fail++; return false; } } while (0)

static void WriteBmp(const std::wstring& path, int w, int h, const std::vector<uint8_t>& bgr)
{
    FILE* f = nullptr;
    if (_wfopen_s(&f, path.c_str(), L"wb") || !f)
        return;
    int rowSize = (w * 3 + 3) & ~3;
    BITMAPFILEHEADER fh = {};
    BITMAPINFOHEADER ih = {};
    fh.bfType = 0x4D42;
    fh.bfOffBits = sizeof(fh) + sizeof(ih);
    fh.bfSize = fh.bfOffBits + rowSize * h;
    ih.biSize = sizeof(ih);
    ih.biWidth = w;
    ih.biHeight = h; // bottom-up
    ih.biPlanes = 1;
    ih.biBitCount = 24;
    fwrite(&fh, sizeof(fh), 1, f);
    fwrite(&ih, sizeof(ih), 1, f);
    std::vector<uint8_t> row(rowSize, 0);
    for (int y = h - 1; y >= 0; y--)
    {
        memcpy(row.data(), &bgr[(size_t)y * w * 3], (size_t)w * 3);
        fwrite(row.data(), 1, rowSize, f);
    }
    fclose(f);
    wprintf(L"  wrote %s\n", path.c_str());
}

static uint8_t Clamp(int v) { return (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v); }

static bool NextEvent(IMFMediaEventGenerator* gen, MediaEventType expected, IMFMediaEvent** out = nullptr)
{
    ComPtr<IMFMediaEvent> ev;
    HRESULT hr = gen->GetEvent(MF_EVENT_FLAG_NO_WAIT, &ev);
    if (FAILED(hr))
    {
        wprintf(L"FAIL: expected event %lu, GetEvent -> 0x%08X\n", (unsigned long)expected, (unsigned)hr);
        g_fail++;
        return false;
    }
    MediaEventType type = MEUnknown;
    ev->GetType(&type);
    HRESULT status = S_OK;
    ev->GetStatus(&status);
    if (type != expected || FAILED(status))
    {
        wprintf(L"FAIL: expected event %lu, got %lu status 0x%08X\n", (unsigned long)expected, (unsigned long)type, (unsigned)status);
        g_fail++;
        return false;
    }
    if (out)
        *out = ev.Detach();
    return true;
}

static bool RunFormat(IMFActivate* act, DWORD typeIndex, const std::wstring& outDir)
{
    ComPtr<IMFMediaSource> source;
    CHECK_HR(act->ActivateObject(IID_PPV_ARGS(&source)));

    ComPtr<IMFPresentationDescriptor> pd;
    CHECK_HR(source->CreatePresentationDescriptor(&pd));
    BOOL selected = FALSE;
    ComPtr<IMFStreamDescriptor> sd;
    CHECK_HR(pd->GetStreamDescriptorByIndex(0, &selected, &sd));
    ComPtr<IMFMediaTypeHandler> handler;
    CHECK_HR(sd->GetMediaTypeHandler(&handler));
    ComPtr<IMFMediaType> type;
    CHECK_HR(handler->GetMediaTypeByIndex(typeIndex, &type));
    CHECK_HR(handler->SetCurrentMediaType(type.Get()));
    CHECK_HR(pd->SelectStream(0));
    GUID subtype = GUID_NULL;
    UINT32 w = 0, h = 0;
    type->GetGUID(MF_MT_SUBTYPE, &subtype);
    MFGetAttributeSize(type.Get(), MF_MT_FRAME_SIZE, &w, &h);
    UINT32 num = 0, den = 0;
    MFGetAttributeRatio(type.Get(), MF_MT_FRAME_RATE, &num, &den);
    const bool nv12 = subtype == MFVideoFormat_NV12;
    wprintf(L"Format %lu: %s %ux%u @ %u/%u\n", typeIndex, SubtypeName(subtype).c_str(), w, h, num, den);
    CHECK(w == 1920 && h == 1080, L"frame size %ux%u", w, h);
    CHECK(num == 30 && den == 1, L"frame rate %u/%u", num, den);

    // allocator, like the Frame Server
    ComPtr<IMFSampleAllocatorControl> allocCtl;
    CHECK_HR(source.As(&allocCtl));
    DWORD inId = 99;
    MFSampleAllocatorUsage usage = MFSampleAllocatorUsage_DoesNotAllocate;
    CHECK_HR(allocCtl->GetAllocatorUsage(0, &inId, &usage));
    CHECK(usage == MFSampleAllocatorUsage_UsesProvidedAllocator, L"allocator usage %d", (int)usage);
    ComPtr<IMFVideoSampleAllocatorEx> allocator;
    CHECK_HR(MFCreateVideoSampleAllocatorEx(IID_PPV_ARGS(&allocator)));
    CHECK_HR(allocCtl->SetDefaultAllocator(0, allocator.Get()));

    PROPVARIANT start;
    PropVariantInit(&start);
    CHECK_HR(source->Start(pd.Get(), nullptr, &start));
    ComPtr<IMFMediaEvent> ev;
    if (!NextEvent(source.Get(), MENewStream, &ev))
        return false;
    PROPVARIANT v;
    PropVariantInit(&v);
    CHECK_HR(ev->GetValue(&v));
    ComPtr<IMFMediaStream> stream;
    if (v.vt == VT_UNKNOWN && v.punkVal)
        v.punkVal->QueryInterface(IID_PPV_ARGS(&stream));
    PropVariantClear(&v);
    CHECK(stream != nullptr, L"MENewStream carried no stream");
    if (!stream)
        return false;
    if (!NextEvent(source.Get(), MESourceStarted))
        return false;
    if (!NextEvent(stream.Get(), MEStreamStarted))
        return false;

    ComPtr<IMFMediaStream2> stream2;
    CHECK(SUCCEEDED(stream.As(&stream2)), L"stream lacks IMFMediaStream2");
    ComPtr<IMFAttributes> streamAttrs;
    CHECK(SUCCEEDED(stream.As(&streamAttrs)), L"stream lacks IMFAttributes");

    // pull a few frames spaced over ~1 second
    const int kFrames = 4;
    LONGLONG firstTime = 0, lastTime = 0;
    for (int i = 0; i < kFrames; i++)
    {
        if (i)
            Sleep(300);
        CHECK_HR(stream->RequestSample(nullptr));
        ComPtr<IMFMediaEvent> sev;
        if (!NextEvent(stream.Get(), MEMediaSample, &sev))
            return false;
        PROPVARIANT sv;
        PropVariantInit(&sv);
        CHECK_HR(sev->GetValue(&sv));
        ComPtr<IMFSample> sample;
        if (sv.vt == VT_UNKNOWN && sv.punkVal)
            sv.punkVal->QueryInterface(IID_PPV_ARGS(&sample));
        PropVariantClear(&sv);
        CHECK(sample != nullptr, L"MEMediaSample carried no sample");
        if (!sample)
            return false;
        LONGLONG t = 0, d = 0;
        sample->GetSampleTime(&t);
        sample->GetSampleDuration(&d);
        CHECK(d == 333333, L"sample duration %lld", d);
        if (i == 0) firstTime = t;
        lastTime = t;

        ComPtr<IMFMediaBuffer> buf;
        CHECK_HR(sample->ConvertToContiguousBuffer(&buf));
        BYTE* data = nullptr;
        DWORD maxLen = 0, len = 0;
        CHECK_HR(buf->Lock(&data, &maxLen, &len));
        DWORD expected = nv12 ? w * h * 3 / 2 : w * h * 4;
        CHECK(len >= expected, L"frame %d: %lu bytes, expected %lu", i, len, expected);
        if (len >= expected)
        {
            // left (white 75%) bar at row 300
            size_t x = w / 14;
            if (nv12)
            {
                // (235 / 16 = the sliding white bar or its black centre line passing over)
                int y = data[300 * w + x];
                CHECK((y >= 176 && y <= 184) || y == 235 || y == 16, L"white bar luma %d (expected ~180)", y);
                int blueY = data[300 * w + (w * 6 / 7 + w / 14)];
                CHECK((blueY >= 30 && blueY <= 40) || blueY == 235 || blueY == 16, L"blue bar luma %d (expected ~35)", blueY);
            }
            else
            {
                auto sliding = [](const BYTE* q) { return (q[0] == 255 && q[1] == 255 && q[2] == 255) || (q[0] == 0 && q[1] == 0 && q[2] == 0); };
                const BYTE* p = data + (300 * w + x) * 4;
                CHECK((p[0] == 191 && p[1] == 191 && p[2] == 191) || sliding(p), L"white bar BGR %d,%d,%d", p[0], p[1], p[2]);
                const BYTE* b = data + (300 * w + (w * 6 / 7 + w / 14)) * 4;
                CHECK((b[0] == 191 && b[1] == 0 && b[2] == 0) || sliding(b), L"blue bar BGR %d,%d,%d", b[0], b[1], b[2]);
            }
            if (i == kFrames - 1 && !outDir.empty())
            {
                std::vector<uint8_t> bgr((size_t)w * h * 3);
                for (UINT32 yy = 0; yy < h; yy++)
                    for (UINT32 xx = 0; xx < w; xx++)
                    {
                        uint8_t* o = &bgr[((size_t)yy * w + xx) * 3];
                        if (nv12)
                        {
                            int Y = data[yy * w + xx] - 16;
                            const BYTE* uv = data + w * h + (yy / 2) * w + (xx & ~1u);
                            int U = uv[0] - 128, V = uv[1] - 128;
                            o[0] = Clamp((298 * Y + 516 * U + 128) >> 8);
                            o[1] = Clamp((298 * Y - 100 * U - 208 * V + 128) >> 8);
                            o[2] = Clamp((298 * Y + 409 * V + 128) >> 8);
                        }
                        else
                        {
                            const BYTE* p = data + ((size_t)yy * w + xx) * 4;
                            o[0] = p[0]; o[1] = p[1]; o[2] = p[2];
                        }
                    }
                WriteBmp(outDir + L"\\frame-" + SubtypeName(subtype) + L".bmp", (int)w, (int)h, bgr);
            }
        }
        buf->Unlock();
    }
    CHECK(lastTime > firstTime, L"sample times do not advance");

    // pause/resume through IMFMediaStream2, as the Frame Server does
    if (stream2)
    {
        CHECK(SUCCEEDED(stream2->SetStreamState(MF_STREAM_STATE_PAUSED)), L"pause failed");
        CHECK(SUCCEEDED(stream2->SetStreamState(MF_STREAM_STATE_RUNNING)), L"resume failed");
        MF_STREAM_STATE st = MF_STREAM_STATE_STOPPED;
        stream2->GetStreamState(&st);
        CHECK(st == MF_STREAM_STATE_RUNNING, L"state after resume %d", (int)st);
    }

    CHECK_HR(source->Stop());
    if (!NextEvent(stream.Get(), MEStreamStopped)) return false;
    if (!NextEvent(source.Get(), MESourceStopped)) return false;
    CHECK_HR(source->Shutdown());
    return true;
}

int wmain(int argc, wchar_t** argv)
{
    LogSetComponent(L"smoke");
    if (argc < 2)
    {
        wprintf(L"usage: rsvcam-smoke <rsvcam.dll> [output-folder]\n");
        return 1;
    }
    std::wstring dllPath = argv[1];
    std::wstring outDir = argc > 2 ? argv[2] : L"";

    if (!LoadLibraryExW(L"mfplat.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32))
    {
        wprintf(L"SKIPPED: Media Foundation (mfplat.dll) is not installed on this machine.\n");
        return 0;
    }
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    if (FAILED(MFStartup(MF_VERSION)))
    {
        wprintf(L"SKIPPED: MFStartup failed on this machine.\n");
        return 0;
    }

    HMODULE dll = LoadLibraryExW(dllPath.c_str(), nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
    if (!dll)
    {
        wprintf(L"FAIL: cannot load %s: %s\n", dllPath.c_str(), HrToText(HRESULT_FROM_WIN32(GetLastError())).c_str());
        return 1;
    }
    typedef HRESULT(STDAPICALLTYPE * PFN_GetClassObject)(REFCLSID, REFIID, LPVOID*);
    typedef HRESULT(STDAPICALLTYPE * PFN_Simple)();
    auto getClassObject = (PFN_GetClassObject)GetProcAddress(dll, "DllGetClassObject");
    auto canUnload = (PFN_Simple)GetProcAddress(dll, "DllCanUnloadNow");
    auto reg = (PFN_Simple)GetProcAddress(dll, "DllRegisterServer");
    auto unreg = (PFN_Simple)GetProcAddress(dll, "DllUnregisterServer");
    CHECK(getClassObject && canUnload && reg && unreg, L"missing exports");
    if (!getClassObject)
        return 1;

    {
        ComPtr<IClassFactory> factory;
        HRESULT hr = getClassObject(CLSID_RevivalStudioCamera, IID_PPV_ARGS(&factory));
        CHECK(SUCCEEDED(hr), L"DllGetClassObject 0x%08X", (unsigned)hr);
        ComPtr<IClassFactory> bogus;
        CHECK(FAILED(getClassObject(GUID_NULL, IID_PPV_ARGS(&bogus))), L"DllGetClassObject accepted a wrong CLSID");
        if (factory)
        {
            ComPtr<IMFActivate> act;
            hr = factory->CreateInstance(nullptr, IID_PPV_ARGS(&act));
            CHECK(SUCCEEDED(hr), L"CreateInstance(IMFActivate) 0x%08X", (unsigned)hr);
            if (act)
            {
                GUID clsid = GUID_NULL;
                act->GetGUID(MFT_TRANSFORM_CLSID_Attribute, &clsid);
                CHECK(clsid == CLSID_RevivalStudioCamera, L"activator CLSID attribute");

                // interfaces the Frame Server needs
                ComPtr<IMFMediaSource> source;
                CHECK(SUCCEEDED(act->ActivateObject(IID_PPV_ARGS(&source))), L"ActivateObject");
                if (source)
                {
                    ComPtr<IMFMediaSourceEx> ex;
                    ComPtr<IMFGetService> gs;
                    ComPtr<IKsControl> ks;
                    ComPtr<IMFSampleAllocatorControl> ac;
                    ComPtr<IMFAttributes> at;
                    CHECK(SUCCEEDED(source.As(&ex)), L"no IMFMediaSourceEx");
                    CHECK(SUCCEEDED(source.As(&gs)), L"no IMFGetService");
                    CHECK(SUCCEEDED(source.As(&ks)), L"no IKsControl");
                    CHECK(SUCCEEDED(source.As(&ac)), L"no IMFSampleAllocatorControl");
                    CHECK(SUCCEEDED(source.As(&at)), L"no IMFAttributes");
                    if (ex)
                    {
                        ComPtr<IMFAttributes> sa;
                        CHECK(SUCCEEDED(ex->GetStreamAttributes(0, &sa)), L"GetStreamAttributes");
                        if (sa)
                        {
                            UINT32 types = 0, shared = 0;
                            sa->GetUINT32(MF_DEVICESTREAM_ATTRIBUTE_FRAMESOURCE_TYPES, &types);
                            sa->GetUINT32(MF_DEVICESTREAM_FRAMESERVER_SHARED, &shared);
                            CHECK(types == MFFrameSourceTypes_Color, L"FRAMESOURCE_TYPES %u", types);
                            CHECK(shared == 1, L"FRAMESERVER_SHARED %u", shared);
                        }
                        ComPtr<IMFAttributes> srcAttrs;
                        CHECK(SUCCEEDED(ex->GetSourceAttributes(&srcAttrs)), L"GetSourceAttributes");
                        UINT32 assoc = 0;
                        if (srcAttrs)
                            srcAttrs->GetUINT32(MF_VIRTUALCAMERA_PROVIDE_ASSOCIATED_CAMERA_SOURCES, &assoc);
                        CHECK(assoc == 1, L"source missing PROVIDE_ASSOCIATED_CAMERA_SOURCES");
                    }
                    source->Shutdown();
                }

                // a fresh source is made after Shutdown; run both formats
                RunFormat(act.Get(), 0, outDir);
                RunFormat(act.Get(), 1, outDir);
                act->DetachObject();
            }
        }
    }
    CHECK(canUnload() == S_OK, L"DllCanUnloadNow says objects are still alive (leak)");

    // registration (needs admin, which CI runners have)
    HRESULT hr = reg();
    if (hr == E_ACCESSDENIED || hr == HRESULT_FROM_WIN32(ERROR_ACCESS_DENIED))
    {
        wprintf(L"note: not admin, registration check skipped\n");
    }
    else
    {
        CHECK(SUCCEEDED(hr), L"DllRegisterServer 0x%08X", (unsigned)hr);
        wchar_t buf[MAX_PATH * 2] = {};
        DWORD size = sizeof(buf);
        LSTATUS st = RegGetValueW(HKEY_LOCAL_MACHINE, L"Software\\Classes\\CLSID\\" RSVCAM_CLSID_STRING L"\\InprocServer32",
                                  L"ThreadingModel", RRF_RT_REG_SZ, nullptr, buf, &size);
        CHECK(st == ERROR_SUCCESS && wcscmp(buf, L"Both") == 0, L"ThreadingModel not 'Both'");
        CHECK(SUCCEEDED(unreg()), L"DllUnregisterServer");
        HKEY k = nullptr;
        CHECK(RegOpenKeyExW(HKEY_LOCAL_MACHINE, L"Software\\Classes\\CLSID\\" RSVCAM_CLSID_STRING, 0, KEY_READ, &k) != ERROR_SUCCESS,
              L"registry key still there after DllUnregisterServer");
        if (k) RegCloseKey(k);
    }

    MFShutdown();
    CoUninitialize();
    if (g_fail)
    {
        wprintf(L"rsvcam-smoke: %d check(s) FAILED\n", g_fail);
        return 1;
    }
    wprintf(L"rsvcam-smoke: all checks passed\n");
    return 0;
}
