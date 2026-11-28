// Revival Studio Camera - shared Windows includes and constants.
//
// The media source design follows the open-source VCamSample by Simon Mourier
// (https://github.com/smourier/VCamSample, MIT licence), rewritten in plain COM
// (no WIL / C++/WinRT / Direct2D) with a CPU-only frame path.
#pragma once

// NOTE: do not define _WIN32_WINNT / WINVER here. Doing so lowers NTDDI_VERSION and
// hides MFCreateVirtualCamera and the sensor-profile APIs (Windows 11 SDK only).
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <initguid.h>
#include <propvarutil.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfvirtualcamera.h>
#include <mferror.h>
#include <mfcaptureengine.h>
#include <ks.h>
#include <ksproxy.h>
#include <ksmedia.h>
#include <uuids.h>
#include <wrl/client.h>

#include <new>
#include <string>

using Microsoft::WRL::ComPtr;

// {A0BEB1C2-ED94-42AE-A293-00DBF419E339}  Revival Studio Camera media source
DEFINE_GUID(CLSID_RevivalStudioCamera, 0xa0beb1c2, 0xed94, 0x42ae, 0xa2, 0x93, 0x00, 0xdb, 0xf4, 0x19, 0xe3, 0x39);

#define RSVCAM_CLSID_STRING L"{A0BEB1C2-ED94-42AE-A293-00DBF419E339}"
#define RSVCAM_FRIENDLY_NAME L"Revival Studio Camera"
#define RSVCAM_WIDTH 1920
#define RSVCAM_HEIGHT 1080
#define RSVCAM_FPS 30

// ---- logging (log.cpp) ----------------------------------------------------
// Writes to %PROGRAMDATA%\RevivalStudioCamera\vcam.log. Never fails loudly:
// if the file cannot be opened the line only goes to OutputDebugString.
void LogSetComponent(const wchar_t* component);
void Log(const wchar_t* fmt, ...);
std::wstring LogFolder();
std::wstring LogFilePath();
std::wstring HrToText(HRESULT hr);
std::wstring GuidToString(REFGUID g);
std::wstring SubtypeName(REFGUID g);
