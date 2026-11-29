// Revival Studio Camera - COM media source loaded by the Windows Frame Server.
#pragma once
#include "attributes.h"
#include "pattern.h"
#include "feed.h"

extern volatile LONG g_dllObjects;   // live COM objects (for DllCanUnloadNow)

class AutoLock
{
public:
    explicit AutoLock(SRWLOCK& l) : _l(l) { AcquireSRWLockExclusive(&_l); }
    ~AutoLock() { ReleaseSRWLockExclusive(&_l); }
    AutoLock(const AutoLock&) = delete;
    AutoLock& operator=(const AutoLock&) = delete;
private:
    SRWLOCK& _l;
};

// ---------------------------------------------------------------------------
class MediaStream final : public AttributesImpl<IMFAttributes>, public IMFMediaStream2, public IKsControl
{
public:
    MediaStream();
    ~MediaStream();

    // IUnknown
    STDMETHODIMP QueryInterface(REFIID riid, void** ppv) override;
    STDMETHODIMP_(ULONG) AddRef() override;
    STDMETHODIMP_(ULONG) Release() override;

    // IMFMediaEventGenerator
    STDMETHODIMP BeginGetEvent(IMFAsyncCallback* cb, IUnknown* state) override;
    STDMETHODIMP EndGetEvent(IMFAsyncResult* result, IMFMediaEvent** ev) override;
    STDMETHODIMP GetEvent(DWORD flags, IMFMediaEvent** ev) override;
    STDMETHODIMP QueueEvent(MediaEventType met, REFGUID ext, HRESULT status, const PROPVARIANT* value) override;

    // IMFMediaStream
    STDMETHODIMP GetMediaSource(IMFMediaSource** source) override;
    STDMETHODIMP GetStreamDescriptor(IMFStreamDescriptor** desc) override;
    STDMETHODIMP RequestSample(IUnknown* token) override;

    // IMFMediaStream2
    STDMETHODIMP SetStreamState(MF_STREAM_STATE value) override;
    STDMETHODIMP GetStreamState(MF_STREAM_STATE* value) override;

    // IKsControl
    STDMETHODIMP KsProperty(PKSPROPERTY p, ULONG pl, LPVOID d, ULONG dl, ULONG* ret) override;
    STDMETHODIMP KsMethod(PKSMETHOD m, ULONG ml, LPVOID d, ULONG dl, ULONG* ret) override;
    STDMETHODIMP KsEvent(PKSEVENT e, ULONG el, LPVOID d, ULONG dl, ULONG* ret) override;

    // used by MediaSource
    HRESULT Initialize(IMFMediaSource* source, DWORD id);
    HRESULT Start(IMFMediaType* type);
    HRESULT Stop();
    void Shutdown();
    HRESULT SetAllocator(IUnknown* allocator);
    bool IsActive();

private:
    HRESULT StartLocked(IMFMediaType* type);
    HRESULT StopLocked();
    HRESULT WriteFrame(IMFSample* sample);

    volatile LONG _ref = 1;
    SRWLOCK _lock = SRWLOCK_INIT;
    DWORD _id = 0;
    MF_STREAM_STATE _state = MF_STREAM_STATE_STOPPED;
    ComPtr<IMFMediaEventQueue> _queue;
    ComPtr<IMFStreamDescriptor> _desc;
    ComPtr<IMFMediaSource> _source;          // released in Shutdown (breaks the cycle)
    ComPtr<IMFVideoSampleAllocatorEx> _allocator;
    bool _allocatorReady = false;
    ComPtr<IMFMediaType> _type;
    GUID _subtype = GUID_NULL;
    UINT32 _width = RSVCAM_WIDTH;
    UINT32 _height = RSVCAM_HEIGHT;
    TestPattern _pattern;
    FeedClient _feed;        // live picture from the receiver app (NDI)
    LONGLONG _startTime = 0;
    LONGLONG _nextDue = 0;     // when the next frame may go out (30 fps pacing)
    unsigned long long _samples = 0;
    unsigned _errors = 0;
    bool _layoutLogged = false;
};

// ---------------------------------------------------------------------------
class MediaSource final : public AttributesImpl<IMFAttributes>, public IMFMediaSourceEx, public IMFGetService,
                          public IKsControl, public IMFSampleAllocatorControl
{
public:
    MediaSource();
    ~MediaSource();

    HRESULT Initialize(IMFAttributes* activatorAttributes);
    bool IsShutdown();

    // IUnknown
    STDMETHODIMP QueryInterface(REFIID riid, void** ppv) override;
    STDMETHODIMP_(ULONG) AddRef() override;
    STDMETHODIMP_(ULONG) Release() override;

    // IMFMediaEventGenerator
    STDMETHODIMP BeginGetEvent(IMFAsyncCallback* cb, IUnknown* state) override;
    STDMETHODIMP EndGetEvent(IMFAsyncResult* result, IMFMediaEvent** ev) override;
    STDMETHODIMP GetEvent(DWORD flags, IMFMediaEvent** ev) override;
    STDMETHODIMP QueueEvent(MediaEventType met, REFGUID ext, HRESULT status, const PROPVARIANT* value) override;

    // IMFMediaSource
    STDMETHODIMP CreatePresentationDescriptor(IMFPresentationDescriptor** pd) override;
    STDMETHODIMP GetCharacteristics(DWORD* characteristics) override;
    STDMETHODIMP Pause() override;
    STDMETHODIMP Shutdown() override;
    STDMETHODIMP Start(IMFPresentationDescriptor* pd, const GUID* timeFormat, const PROPVARIANT* startPos) override;
    STDMETHODIMP Stop() override;

    // IMFMediaSourceEx
    STDMETHODIMP GetSourceAttributes(IMFAttributes** attributes) override;
    STDMETHODIMP GetStreamAttributes(DWORD streamId, IMFAttributes** attributes) override;
    STDMETHODIMP SetD3DManager(IUnknown* manager) override;

    // IMFGetService
    STDMETHODIMP GetService(REFGUID service, REFIID riid, LPVOID* ppv) override;

    // IMFSampleAllocatorControl
    STDMETHODIMP SetDefaultAllocator(DWORD outputStreamId, IUnknown* allocator) override;
    STDMETHODIMP GetAllocatorUsage(DWORD outputStreamId, DWORD* inputStreamId, MFSampleAllocatorUsage* usage) override;

    // IKsControl
    STDMETHODIMP KsProperty(PKSPROPERTY p, ULONG pl, LPVOID d, ULONG dl, ULONG* ret) override;
    STDMETHODIMP KsMethod(PKSMETHOD m, ULONG ml, LPVOID d, ULONG dl, ULONG* ret) override;
    STDMETHODIMP KsEvent(PKSEVENT e, ULONG el, LPVOID d, ULONG dl, ULONG* ret) override;

private:
    volatile LONG _ref = 1;
    SRWLOCK _lock = SRWLOCK_INIT;
    bool _shutdown = false;
    ComPtr<IMFMediaEventQueue> _queue;
    ComPtr<IMFPresentationDescriptor> _pd;
    ComPtr<MediaStream> _stream;     // one video stream, id 0
    unsigned _ksLogged = 0;
};

// ---------------------------------------------------------------------------
// What the class factory hands out. The Frame Server reads its attributes and
// calls ActivateObject to get the media source.
class Activator final : public AttributesImpl<IMFActivate>
{
public:
    Activator();
    ~Activator();
    HRESULT Initialize();

    // IUnknown
    STDMETHODIMP QueryInterface(REFIID riid, void** ppv) override;
    STDMETHODIMP_(ULONG) AddRef() override;
    STDMETHODIMP_(ULONG) Release() override;

    // IMFActivate
    STDMETHODIMP ActivateObject(REFIID riid, void** ppv) override;
    STDMETHODIMP ShutdownObject() override;
    STDMETHODIMP DetachObject() override;

private:
    volatile LONG _ref = 1;
    SRWLOCK _lock = SRWLOCK_INIT;
    ComPtr<MediaSource> _source;
};
