// Revival Studio Camera - DLL entry points (COM in-proc server).
#include "source.h"

volatile LONG g_dllObjects = 0;
static volatile LONG g_serverLocks = 0;
static HMODULE g_module = nullptr;
static volatile LONG g_loggedLoad = 0;

BOOL APIENTRY DllMain(HMODULE module, DWORD reason, LPVOID)
{
    if (reason == DLL_PROCESS_ATTACH)
    {
        g_module = module;
        DisableThreadLibraryCalls(module);
        LogSetComponent(L"dll");
    }
    return TRUE;
}

namespace
{
    class ClassFactory final : public IClassFactory
    {
    public:
        STDMETHODIMP QueryInterface(REFIID riid, void** ppv) override
        {
            if (!ppv) return E_POINTER;
            *ppv = nullptr;
            if (riid == IID_IUnknown || riid == IID_IClassFactory)
            {
                *ppv = static_cast<IClassFactory*>(this);
                AddRef();
                return S_OK;
            }
            return E_NOINTERFACE;
        }
        STDMETHODIMP_(ULONG) AddRef() override { return 2; }   // static object
        STDMETHODIMP_(ULONG) Release() override { return 1; }

        STDMETHODIMP CreateInstance(IUnknown* outer, REFIID riid, void** ppv) override
        {
            if (!ppv) return E_POINTER;
            *ppv = nullptr;
            if (outer) return CLASS_E_NOAGGREGATION;
            Activator* act = new (std::nothrow) Activator();
            if (!act) return E_OUTOFMEMORY;
            HRESULT hr = act->Initialize();
            if (SUCCEEDED(hr))
                hr = act->QueryInterface(riid, ppv);
            act->Release();
            Log(L"ClassFactory: CreateInstance %s -> %s", GuidToString(riid).c_str(), HrToText(hr).c_str());
            return hr;
        }
        STDMETHODIMP LockServer(BOOL lock) override
        {
            if (lock) InterlockedIncrement(&g_serverLocks);
            else InterlockedDecrement(&g_serverLocks);
            return S_OK;
        }
    };
    ClassFactory g_factory;

    std::wstring ModulePath()
    {
        wchar_t path[MAX_PATH] = {};
        GetModuleFileNameW(g_module, path, MAX_PATH);
        return path;
    }

    LSTATUS SetStringValue(HKEY key, const wchar_t* name, const std::wstring& value)
    {
        return RegSetValueExW(key, name, 0, REG_SZ, reinterpret_cast<const BYTE*>(value.c_str()),
                              (DWORD)((value.size() + 1) * sizeof(wchar_t)));
    }
}

STDAPI DllCanUnloadNow()
{
    return (g_dllObjects == 0 && g_serverLocks == 0) ? S_OK : S_FALSE;
}

_Check_return_
STDAPI DllGetClassObject(_In_ REFCLSID clsid, _In_ REFIID riid, _Outptr_ LPVOID* ppv)
{
    if (!ppv) return E_POINTER;
    *ppv = nullptr;
    if (InterlockedExchange(&g_loggedLoad, 1) == 0)
        Log(L"DLL loaded from %s", ModulePath().c_str());
    if (clsid != CLSID_RevivalStudioCamera)
        return CLASS_E_CLASSNOTAVAILABLE;
    return g_factory.QueryInterface(riid, ppv);
}

// Must be HKLM (not HKCU): the Frame Server service loads us, not the user.
STDAPI DllRegisterServer()
{
    std::wstring dll = ModulePath();
    std::wstring keyPath = L"Software\\Classes\\CLSID\\" RSVCAM_CLSID_STRING;
    HKEY key = nullptr;
    LSTATUS st = RegCreateKeyExW(HKEY_LOCAL_MACHINE, keyPath.c_str(), 0, nullptr, 0, KEY_WRITE, nullptr, &key, nullptr);
    if (st != ERROR_SUCCESS)
    {
        Log(L"DllRegisterServer: cannot create HKLM key (%s)", HrToText(HRESULT_FROM_WIN32(st)).c_str());
        return HRESULT_FROM_WIN32(st);
    }
    SetStringValue(key, nullptr, RSVCAM_FRIENDLY_NAME L" Source");
    HKEY inproc = nullptr;
    st = RegCreateKeyExW(key, L"InprocServer32", 0, nullptr, 0, KEY_WRITE, nullptr, &inproc, nullptr);
    if (st == ERROR_SUCCESS)
    {
        st = SetStringValue(inproc, nullptr, dll);
        if (st == ERROR_SUCCESS)
            st = SetStringValue(inproc, L"ThreadingModel", L"Both");
        RegCloseKey(inproc);
    }
    RegCloseKey(key);
    Log(L"DllRegisterServer: %s -> %s", dll.c_str(), HrToText(HRESULT_FROM_WIN32(st)).c_str());
    return HRESULT_FROM_WIN32(st);
}

STDAPI DllUnregisterServer()
{
    LSTATUS st = RegDeleteTreeW(HKEY_LOCAL_MACHINE, L"Software\\Classes\\CLSID\\" RSVCAM_CLSID_STRING);
    if (st == ERROR_FILE_NOT_FOUND)
        st = ERROR_SUCCESS;
    Log(L"DllUnregisterServer -> %s", HrToText(HRESULT_FROM_WIN32(st)).c_str());
    return HRESULT_FROM_WIN32(st);
}
