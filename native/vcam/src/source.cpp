// Revival Studio Camera - media source, stream and activator.
#include "source.h"

namespace
{
    const LONGLONG kFrameDuration = 10000000LL / RSVCAM_FPS; // 100-ns units (333333)

    PROPVARIANT TimeVariant()
    {
        PROPVARIANT v;
        PropVariantInit(&v);
        v.vt = VT_I8;
        v.hVal.QuadPart = MFGetSystemTime();
        return v;
    }

    HRESULT MakeVideoType(REFGUID subtype, IMFMediaType** out)
    {
        ComPtr<IMFMediaType> t;
        HRESULT hr = MFCreateMediaType(&t);
        if (FAILED(hr)) return hr;
        const UINT32 w = RSVCAM_WIDTH, h = RSVCAM_HEIGHT;
        const bool nv12 = subtype == MFVideoFormat_NV12;
        const UINT32 stride = nv12 ? w : w * 4;
        const UINT32 sampleSize = nv12 ? w * h * 3 / 2 : w * h * 4;
        t->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
        t->SetGUID(MF_MT_SUBTYPE, subtype);
        MFSetAttributeSize(t.Get(), MF_MT_FRAME_SIZE, w, h);
        MFSetAttributeRatio(t.Get(), MF_MT_FRAME_RATE, RSVCAM_FPS, 1);
        MFSetAttributeRatio(t.Get(), MF_MT_FRAME_RATE_RANGE_MAX, RSVCAM_FPS, 1);
        MFSetAttributeRatio(t.Get(), MF_MT_FRAME_RATE_RANGE_MIN, RSVCAM_FPS, 1);
        MFSetAttributeRatio(t.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
        t->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
        t->SetUINT32(MF_MT_ALL_SAMPLES_INDEPENDENT, TRUE);
        t->SetUINT32(MF_MT_FIXED_SIZE_SAMPLES, TRUE);
        t->SetUINT32(MF_MT_SAMPLE_SIZE, sampleSize);
        t->SetUINT32(MF_MT_DEFAULT_STRIDE, stride);
        t->SetUINT32(MF_MT_AVG_BITRATE, sampleSize * 8 * RSVCAM_FPS);
        *out = t.Detach();
        return S_OK;
    }

    // waits `hns` 100-ns units with ~1 ms accuracy (plain Sleep is ~15 ms)
    void PreciseWait(LONGLONG hns)
    {
        HANDLE timer = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
        if (!timer)
        {
            Sleep((DWORD)(hns / 10000));
            return;
        }
        LARGE_INTEGER due;
        due.QuadPart = -hns; // relative
        if (SetWaitableTimer(timer, &due, 0, nullptr, nullptr, FALSE))
            WaitForSingleObject(timer, 1000);
        CloseHandle(timer);
    }

    template <class T> HRESULT ReturnIface(T* p, void** ppv)
    {
        *ppv = p;
        p->AddRef();
        return S_OK;
    }
}

#define RETURN_IF_FAILED_LOG(expr)                                                     \
    do {                                                                               \
        HRESULT hr_ = (expr);                                                          \
        if (FAILED(hr_)) {                                                             \
            Log(L"%S failed: %s (line %d)", #expr, HrToText(hr_).c_str(), __LINE__);   \
            return hr_;                                                                \
        }                                                                              \
    } while (0)

// ===========================================================================
// MediaStream
// ===========================================================================
MediaStream::MediaStream() { InterlockedIncrement(&g_dllObjects); }
MediaStream::~MediaStream() { InterlockedDecrement(&g_dllObjects); }

STDMETHODIMP MediaStream::QueryInterface(REFIID riid, void** ppv)
{
    if (!ppv) return E_POINTER;
    *ppv = nullptr;
    if (riid == IID_IUnknown || riid == __uuidof(IMFMediaEventGenerator) || riid == __uuidof(IMFMediaStream) ||
        riid == __uuidof(IMFMediaStream2))
        return ReturnIface(static_cast<IMFMediaStream2*>(this), ppv);
    if (riid == __uuidof(IMFAttributes))
        return ReturnIface(static_cast<IMFAttributes*>(this), ppv);
    if (riid == __uuidof(IKsControl))
        return ReturnIface(static_cast<IKsControl*>(this), ppv);
    return E_NOINTERFACE;
}
STDMETHODIMP_(ULONG) MediaStream::AddRef() { return InterlockedIncrement(&_ref); }
STDMETHODIMP_(ULONG) MediaStream::Release()
{
    ULONG r = InterlockedDecrement(&_ref);
    if (r == 0) delete this;
    return r;
}

HRESULT MediaStream::Initialize(IMFMediaSource* source, DWORD id)
{
    if (!source) return E_POINTER;
    _source = source;
    _id = id;
    RETURN_IF_FAILED_LOG(InitAttributes());
    RETURN_IF_FAILED_LOG(SetGUID(MF_DEVICESTREAM_STREAM_CATEGORY, PINNAME_VIDEO_CAPTURE));
    RETURN_IF_FAILED_LOG(SetUINT32(MF_DEVICESTREAM_STREAM_ID, id));
    RETURN_IF_FAILED_LOG(SetUINT32(MF_DEVICESTREAM_FRAMESERVER_SHARED, 1));
    RETURN_IF_FAILED_LOG(SetUINT32(MF_DEVICESTREAM_ATTRIBUTE_FRAMESOURCE_TYPES, MFFrameSourceTypes_Color));
    RETURN_IF_FAILED_LOG(MFCreateEventQueue(&_queue));

    // NV12 first (what most camera apps want), RGB32 second.
    IMFMediaType* types[2] = {};
    RETURN_IF_FAILED_LOG(MakeVideoType(MFVideoFormat_NV12, &types[0]));
    HRESULT hr = MakeVideoType(MFVideoFormat_RGB32, &types[1]);
    if (SUCCEEDED(hr))
        hr = MFCreateStreamDescriptor(id, 2, types, &_desc);
    if (SUCCEEDED(hr))
    {
        ComPtr<IMFMediaTypeHandler> handler;
        hr = _desc->GetMediaTypeHandler(&handler);
        if (SUCCEEDED(hr))
            hr = handler->SetCurrentMediaType(types[0]);
    }
    for (auto t : types)
        if (t) t->Release();
    if (FAILED(hr))
        Log(L"MediaStream::Initialize failed: %s", HrToText(hr).c_str());
    return hr;
}

bool MediaStream::IsActive()
{
    AutoLock lock(_lock);
    return _state != MF_STREAM_STATE_STOPPED;
}

HRESULT MediaStream::SetAllocator(IUnknown* allocator)
{
    if (!allocator) return E_POINTER;
    AutoLock lock(_lock);
    _allocator.Reset();
    _allocatorReady = false;
    HRESULT hr = allocator->QueryInterface(IID_PPV_ARGS(&_allocator));
    Log(L"Stream: SetAllocator -> %s", HrToText(hr).c_str());
    return hr;
}

HRESULT MediaStream::Start(IMFMediaType* type)
{
    AutoLock lock(_lock);
    return StartLocked(type);
}

HRESULT MediaStream::StartLocked(IMFMediaType* type)
{
    if (!_queue) return MF_E_SHUTDOWN;
    if (type)
        _type = type;
    if (!_type)
    {
        ComPtr<IMFMediaTypeHandler> handler;
        RETURN_IF_FAILED_LOG(_desc->GetMediaTypeHandler(&handler));
        RETURN_IF_FAILED_LOG(handler->GetCurrentMediaType(&_type));
    }
    _type->GetGUID(MF_MT_SUBTYPE, &_subtype);
    if (_subtype != MFVideoFormat_NV12 && _subtype != MFVideoFormat_RGB32)
    {
        Log(L"Stream: app asked for unsupported format %s, using NV12", SubtypeName(_subtype).c_str());
        _subtype = MFVideoFormat_NV12;
    }
    UINT32 w = 0, h = 0;
    if (FAILED(MFGetAttributeSize(_type.Get(), MF_MT_FRAME_SIZE, &w, &h)) || w == 0 || h == 0 || (w & 1) || (h & 1))
    {
        w = RSVCAM_WIDTH;
        h = RSVCAM_HEIGHT;
    }
    if (w != _width || h != _height || _pattern.Width() == 0)
    {
        _width = w;
        _height = h;
        _pattern.Init((int)w, (int)h);
    }

    if (_allocator)
    {
        if (_allocatorReady)
            _allocator->UninitializeSampleAllocator();
        HRESULT hr = _allocator->InitializeSampleAllocator(10, _type.Get());
        _allocatorReady = SUCCEEDED(hr);
        if (FAILED(hr))
            Log(L"Stream: InitializeSampleAllocator failed %s - using own buffers", HrToText(hr).c_str());
    }
    else
    {
        Log(L"Stream: no allocator was given - using own buffers");
    }

    _startTime = MFGetSystemTime();
    _nextDue = 0;
    _samples = 0;
    _errors = 0;
    _layoutLogged = false;
    _state = MF_STREAM_STATE_RUNNING;
    _feed.Start();
    Log(L"Stream: started %ux%u %s (allocator %s)", _width, _height, SubtypeName(_subtype).c_str(),
        _allocatorReady ? L"from Frame Server" : L"own");
    return _queue->QueueEventParamVar(MEStreamStarted, GUID_NULL, S_OK, nullptr);
}

HRESULT MediaStream::Stop()
{
    AutoLock lock(_lock);
    return StopLocked();
}

HRESULT MediaStream::StopLocked()
{
    if (!_queue) return MF_E_SHUTDOWN;
    if (_allocatorReady && _allocator)
        _allocator->UninitializeSampleAllocator();
    _allocatorReady = false;
    _state = MF_STREAM_STATE_STOPPED;
    _feed.Stop();
    Log(L"Stream: stopped after %llu frames", _samples);
    return _queue->QueueEventParamVar(MEStreamStopped, GUID_NULL, S_OK, nullptr);
}

void MediaStream::Shutdown()
{
    AutoLock lock(_lock);
    if (_queue)
        _queue->Shutdown();
    _queue.Reset();
    if (_allocatorReady && _allocator)
        _allocator->UninitializeSampleAllocator();
    _allocatorReady = false;
    _allocator.Reset();
    _desc.Reset();
    _source.Reset();
    _state = MF_STREAM_STATE_STOPPED;
    _feed.Stop();
}

HRESULT MediaStream::WriteFrame(IMFSample* sample)
{
    ComPtr<IMFMediaBuffer> buffer;
    RETURN_IF_FAILED_LOG(sample->GetBufferByIndex(0, &buffer));

    const bool nv12 = _subtype == MFVideoFormat_NV12;
    const LONG w = (LONG)_width, h = (LONG)_height;
    BYTE* scan0 = nullptr;
    LONG pitch = 0;
    HRESULT hr = S_OK;
    bool ok = false;

    ComPtr<IMF2DBuffer2> b2;
    ComPtr<IMF2DBuffer> b1;
    if (SUCCEEDED(buffer.As(&b2)))
    {
        BYTE* start = nullptr;
        DWORD len = 0;
        RETURN_IF_FAILED_LOG(b2->Lock2DSize(MF2DBuffer_LockFlags_Write, &scan0, &pitch, &start, &len));
        LONGLONG offset = scan0 - start;
        LONGLONG need = nv12 ? offset + (LONGLONG)pitch * (h + h / 2 - 1) + w : offset + (LONGLONG)pitch * (h - 1) + w * 4;
        if (!_layoutLogged)
            Log(L"Stream: 2D buffer pitch %ld length %lu offset %lld need %lld", pitch, len, offset, need);
        if (pitch > 0 && need <= (LONGLONG)len)
            ok = nv12 ? _pattern.ToNV12(scan0, pitch, scan0 + (LONGLONG)pitch * h) : _pattern.ToRGB32(scan0, pitch);
        else if (pitch < 0 && !nv12)
            ok = _pattern.ToRGB32(scan0, pitch);
        b2->Unlock2D();
    }
    else if (SUCCEEDED(buffer.As(&b1)))
    {
        RETURN_IF_FAILED_LOG(b1->Lock2D(&scan0, &pitch));
        if (!_layoutLogged)
            Log(L"Stream: 2D buffer (v1) pitch %ld", pitch);
        if (nv12 && pitch >= w)
            ok = _pattern.ToNV12(scan0, pitch, scan0 + (LONGLONG)pitch * h);
        else if (!nv12)
            ok = _pattern.ToRGB32(scan0, pitch);
        b1->Unlock2D();
    }
    else
    {
        BYTE* data = nullptr;
        DWORD maxLen = 0;
        pitch = nv12 ? w : w * 4;
        DWORD size = nv12 ? (DWORD)(w * h * 3 / 2) : (DWORD)(w * h * 4);
        RETURN_IF_FAILED_LOG(buffer->Lock(&data, &maxLen, nullptr));
        if (!_layoutLogged)
            Log(L"Stream: plain buffer max length %lu need %lu", maxLen, size);
        if (maxLen >= size)
            ok = nv12 ? _pattern.ToNV12(data, pitch, data + (LONGLONG)pitch * h) : _pattern.ToRGB32(data, pitch);
        buffer->Unlock();
        if (ok)
            buffer->SetCurrentLength(size);
    }
    _layoutLogged = true;
    if (!ok)
        hr = MF_E_BUFFERTOOSMALL;
    return hr;
}

// IMFMediaEventGenerator ----------------------------------------------------
STDMETHODIMP MediaStream::BeginGetEvent(IMFAsyncCallback* cb, IUnknown* state)
{
    AutoLock lock(_lock);
    return _queue ? _queue->BeginGetEvent(cb, state) : MF_E_SHUTDOWN;
}
STDMETHODIMP MediaStream::EndGetEvent(IMFAsyncResult* result, IMFMediaEvent** ev)
{
    if (!ev) return E_POINTER;
    *ev = nullptr;
    AutoLock lock(_lock);
    return _queue ? _queue->EndGetEvent(result, ev) : MF_E_SHUTDOWN;
}
STDMETHODIMP MediaStream::GetEvent(DWORD flags, IMFMediaEvent** ev)
{
    if (!ev) return E_POINTER;
    *ev = nullptr;
    ComPtr<IMFMediaEventQueue> q;
    {
        AutoLock lock(_lock);
        q = _queue;
    }
    // do not hold the lock: GetEvent may block
    return q ? q->GetEvent(flags, ev) : MF_E_SHUTDOWN;
}
STDMETHODIMP MediaStream::QueueEvent(MediaEventType met, REFGUID ext, HRESULT status, const PROPVARIANT* value)
{
    AutoLock lock(_lock);
    return _queue ? _queue->QueueEventParamVar(met, ext, status, value) : MF_E_SHUTDOWN;
}

// IMFMediaStream --------------------------------------------------------------
STDMETHODIMP MediaStream::GetMediaSource(IMFMediaSource** source)
{
    if (!source) return E_POINTER;
    *source = nullptr;
    AutoLock lock(_lock);
    if (!_source) return MF_E_SHUTDOWN;
    *source = _source.Get();
    (*source)->AddRef();
    return S_OK;
}
STDMETHODIMP MediaStream::GetStreamDescriptor(IMFStreamDescriptor** desc)
{
    if (!desc) return E_POINTER;
    *desc = nullptr;
    AutoLock lock(_lock);
    if (!_desc) return MF_E_SHUTDOWN;
    *desc = _desc.Get();
    (*desc)->AddRef();
    return S_OK;
}

STDMETHODIMP MediaStream::RequestSample(IUnknown* token)
{
    // Pace delivery to 30 fps like a real camera. Without this, an app that asks for
    // the next frame straight away gets hundreds of frames a second (and burns CPU).
    LONGLONG wait = 0;
    {
        AutoLock lock(_lock);
        if (!_queue) return MF_E_SHUTDOWN;
        LONGLONG now = MFGetSystemTime();
        if (_nextDue == 0 || _nextDue < now - 2 * kFrameDuration)
            _nextDue = now; // first frame, or the app paused for a while
        wait = _nextDue - now;
        _nextDue += kFrameDuration;
    }
    if (wait > 0)
        PreciseWait(wait);

    AutoLock lock(_lock);
    if (!_queue) return MF_E_SHUTDOWN;
    if (_state == MF_STREAM_STATE_STOPPED) return MF_E_MEDIA_SOURCE_WRONGSTATE;

    ComPtr<IMFSample> sample;
    HRESULT hr = S_OK;
    if (_allocatorReady)
    {
        hr = _allocator->AllocateSample(&sample);
    }
    else
    {
        ComPtr<IMFMediaBuffer> buffer;
        hr = MFCreateSample(&sample);
        if (SUCCEEDED(hr))
            hr = MFCreate2DMediaBuffer(_width, _height, _subtype.Data1, FALSE, &buffer);
        if (SUCCEEDED(hr))
            hr = sample->AddBuffer(buffer.Get());
    }
    if (SUCCEEDED(hr))
    {
        LONGLONG now = MFGetSystemTime();
        // frame number comes from the clock, so the picture moves at the right
        // speed whatever rate the app pulls frames at
        unsigned long long frame = (unsigned long long)((now - _startTime) / kFrameDuration);
        if (!_feed.Fetch(_pattern))   // live NDI picture if the receiver is sending one
            _pattern.Render(frame);
        hr = WriteFrame(sample.Get());
        if (SUCCEEDED(hr)) hr = sample->SetSampleTime(now);
        if (SUCCEEDED(hr)) hr = sample->SetSampleDuration(kFrameDuration);
        if (SUCCEEDED(hr) && token) hr = sample->SetUnknown(MFSampleExtension_Token, token);
        if (SUCCEEDED(hr)) hr = _queue->QueueEventParamUnk(MEMediaSample, GUID_NULL, S_OK, sample.Get());
    }

    if (FAILED(hr))
    {
        if (_errors++ < 20)
            Log(L"Stream: RequestSample failed %s", HrToText(hr).c_str());
        return hr;
    }
    _samples++;
    if (_samples == 1 || _samples % 900 == 0)
        Log(L"Stream: delivered %llu frames (%s %ux%u)", _samples, SubtypeName(_subtype).c_str(), _width, _height);
    return S_OK;
}

// IMFMediaStream2 -------------------------------------------------------------
STDMETHODIMP MediaStream::SetStreamState(MF_STREAM_STATE value)
{
    AutoLock lock(_lock);
    Log(L"Stream: SetStreamState %d -> %d", (int)_state, (int)value);
    if (value == _state)
        return S_OK;
    switch (value)
    {
    case MF_STREAM_STATE_PAUSED:
        if (_state != MF_STREAM_STATE_RUNNING)
            return MF_E_INVALID_STATE_TRANSITION;
        _state = MF_STREAM_STATE_PAUSED;
        return S_OK;
    case MF_STREAM_STATE_RUNNING:
        if (_state == MF_STREAM_STATE_PAUSED)
        {
            _state = MF_STREAM_STATE_RUNNING;
            return S_OK;
        }
        return StartLocked(nullptr); // re-uses the last media type
    case MF_STREAM_STATE_STOPPED:
        return StopLocked();
    default:
        return MF_E_INVALID_STATE_TRANSITION;
    }
}
STDMETHODIMP MediaStream::GetStreamState(MF_STREAM_STATE* value)
{
    if (!value) return E_POINTER;
    AutoLock lock(_lock);
    *value = _state;
    return S_OK;
}

// IKsControl: no camera controls exposed --------------------------------------
STDMETHODIMP MediaStream::KsProperty(PKSPROPERTY, ULONG, LPVOID, ULONG, ULONG* ret)
{
    if (ret) *ret = 0;
    return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}
STDMETHODIMP MediaStream::KsMethod(PKSMETHOD, ULONG, LPVOID, ULONG, ULONG* ret)
{
    if (ret) *ret = 0;
    return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}
STDMETHODIMP MediaStream::KsEvent(PKSEVENT, ULONG, LPVOID, ULONG, ULONG* ret)
{
    if (ret) *ret = 0;
    return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}

// ===========================================================================
// MediaSource
// ===========================================================================
MediaSource::MediaSource() { InterlockedIncrement(&g_dllObjects); }
MediaSource::~MediaSource() { InterlockedDecrement(&g_dllObjects); }

STDMETHODIMP MediaSource::QueryInterface(REFIID riid, void** ppv)
{
    if (!ppv) return E_POINTER;
    *ppv = nullptr;
    if (riid == IID_IUnknown || riid == __uuidof(IMFMediaEventGenerator) || riid == __uuidof(IMFMediaSource) ||
        riid == __uuidof(IMFMediaSourceEx))
        return ReturnIface(static_cast<IMFMediaSourceEx*>(this), ppv);
    if (riid == __uuidof(IMFAttributes))
        return ReturnIface(static_cast<IMFAttributes*>(this), ppv);
    if (riid == __uuidof(IMFGetService))
        return ReturnIface(static_cast<IMFGetService*>(this), ppv);
    if (riid == __uuidof(IKsControl))
        return ReturnIface(static_cast<IKsControl*>(this), ppv);
    if (riid == __uuidof(IMFSampleAllocatorControl))
        return ReturnIface(static_cast<IMFSampleAllocatorControl*>(this), ppv);
    return E_NOINTERFACE;
}
STDMETHODIMP_(ULONG) MediaSource::AddRef() { return InterlockedIncrement(&_ref); }
STDMETHODIMP_(ULONG) MediaSource::Release()
{
    ULONG r = InterlockedDecrement(&_ref);
    if (r == 0) delete this;
    return r;
}

HRESULT MediaSource::Initialize(IMFAttributes* activatorAttributes)
{
    RETURN_IF_FAILED_LOG(InitAttributes());
    if (activatorAttributes)
        RETURN_IF_FAILED_LOG(activatorAttributes->CopyAllItems(_attrs.Get()));

    // Sensor profiles (optional; mfsensorgroup.dll is delay-loaded, so check it exists first).
    if (HMODULE sg = LoadLibraryExW(L"mfsensorgroup.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32))
    {
        ComPtr<IMFSensorProfileCollection> collection;
        ComPtr<IMFSensorProfile> profile;
        HRESULT hr = MFCreateSensorProfileCollection(&collection);
        if (SUCCEEDED(hr)) hr = MFCreateSensorProfile(KSCAMERAPROFILE_Legacy, 0, nullptr, &profile);
        if (SUCCEEDED(hr)) hr = profile->AddProfileFilter(0, L"((RES==;FRT<=30,1;SUT==))");
        if (SUCCEEDED(hr)) hr = collection->AddProfile(profile.Get());
        if (SUCCEEDED(hr)) hr = SetUnknown(MF_DEVICEMFT_SENSORPROFILE_COLLECTION, collection.Get());
        if (FAILED(hr))
            Log(L"Source: sensor profile setup failed %s (continuing)", HrToText(hr).c_str());
        FreeLibrary(sg);
    }

    _stream.Attach(new (std::nothrow) MediaStream());
    if (!_stream) return E_OUTOFMEMORY;
    RETURN_IF_FAILED_LOG(_stream->Initialize(static_cast<IMFMediaSourceEx*>(this), 0));

    ComPtr<IMFStreamDescriptor> sd;
    RETURN_IF_FAILED_LOG(_stream->GetStreamDescriptor(&sd));
    IMFStreamDescriptor* sds[1] = {sd.Get()};
    RETURN_IF_FAILED_LOG(MFCreatePresentationDescriptor(1, sds, &_pd));
    RETURN_IF_FAILED_LOG(MFCreateEventQueue(&_queue));
    Log(L"Source: created");
    return S_OK;
}

bool MediaSource::IsShutdown()
{
    AutoLock lock(_lock);
    return _shutdown;
}

// IMFMediaEventGenerator ----------------------------------------------------
STDMETHODIMP MediaSource::BeginGetEvent(IMFAsyncCallback* cb, IUnknown* state)
{
    AutoLock lock(_lock);
    return _queue ? _queue->BeginGetEvent(cb, state) : MF_E_SHUTDOWN;
}
STDMETHODIMP MediaSource::EndGetEvent(IMFAsyncResult* result, IMFMediaEvent** ev)
{
    if (!ev) return E_POINTER;
    *ev = nullptr;
    AutoLock lock(_lock);
    return _queue ? _queue->EndGetEvent(result, ev) : MF_E_SHUTDOWN;
}
STDMETHODIMP MediaSource::GetEvent(DWORD flags, IMFMediaEvent** ev)
{
    if (!ev) return E_POINTER;
    *ev = nullptr;
    ComPtr<IMFMediaEventQueue> q;
    {
        AutoLock lock(_lock);
        q = _queue;
    }
    return q ? q->GetEvent(flags, ev) : MF_E_SHUTDOWN;
}
STDMETHODIMP MediaSource::QueueEvent(MediaEventType met, REFGUID ext, HRESULT status, const PROPVARIANT* value)
{
    AutoLock lock(_lock);
    return _queue ? _queue->QueueEventParamVar(met, ext, status, value) : MF_E_SHUTDOWN;
}

// IMFMediaSource ------------------------------------------------------------
STDMETHODIMP MediaSource::CreatePresentationDescriptor(IMFPresentationDescriptor** pd)
{
    if (!pd) return E_POINTER;
    *pd = nullptr;
    AutoLock lock(_lock);
    if (_shutdown || !_pd) return MF_E_SHUTDOWN;
    return _pd->Clone(pd);
}
STDMETHODIMP MediaSource::GetCharacteristics(DWORD* characteristics)
{
    if (!characteristics) return E_POINTER;
    *characteristics = MFMEDIASOURCE_IS_LIVE;
    return S_OK;
}
STDMETHODIMP MediaSource::Pause()
{
    return MF_E_INVALID_STATE_TRANSITION; // live source: no pause
}

STDMETHODIMP MediaSource::Shutdown()
{
    Log(L"Source: Shutdown");
    ComPtr<MediaStream> stream;
    {
        AutoLock lock(_lock);
        if (_shutdown) return MF_E_SHUTDOWN;
        _shutdown = true;
        if (_queue) _queue->Shutdown();
        _queue.Reset();
        _pd.Reset();
        stream = _stream;
        _stream.Reset();
    }
    if (stream) stream->Shutdown();
    return S_OK;
}

STDMETHODIMP MediaSource::Start(IMFPresentationDescriptor* pd, const GUID* timeFormat, const PROPVARIANT* startPos)
{
    if (!pd || !startPos) return E_POINTER;
    if (timeFormat && *timeFormat != GUID_NULL) return MF_E_UNSUPPORTED_TIME_FORMAT;
    AutoLock lock(_lock);
    if (_shutdown || !_queue || !_pd || !_stream) return MF_E_SHUTDOWN;

    DWORD count = 0;
    RETURN_IF_FAILED_LOG(pd->GetStreamDescriptorCount(&count));
    for (DWORD i = 0; i < count; i++)
    {
        BOOL selected = FALSE;
        ComPtr<IMFStreamDescriptor> desc;
        RETURN_IF_FAILED_LOG(pd->GetStreamDescriptorByIndex(i, &selected, &desc));
        DWORD id = 0;
        RETURN_IF_FAILED_LOG(desc->GetStreamIdentifier(&id));
        if (id != 0)
        {
            Log(L"Source: Start with unknown stream id %lu", id);
            return MF_E_INVALIDSTREAMNUMBER;
        }

        bool wasActive = _stream->IsActive();
        if (selected)
        {
            RETURN_IF_FAILED_LOG(_pd->SelectStream(0));
            ComPtr<IUnknown> unk;
            _stream->QueryInterface(IID_PPV_ARGS(&unk));
            RETURN_IF_FAILED_LOG(_queue->QueueEventParamUnk(wasActive ? MEUpdatedStream : MENewStream, GUID_NULL, S_OK, unk.Get()));

            ComPtr<IMFMediaTypeHandler> handler;
            ComPtr<IMFMediaType> type;
            if (SUCCEEDED(desc->GetMediaTypeHandler(&handler)))
                handler->GetCurrentMediaType(&type);
            RETURN_IF_FAILED_LOG(_stream->Start(type.Get()));
        }
        else
        {
            _pd->DeselectStream(0);
            if (wasActive)
                RETURN_IF_FAILED_LOG(_stream->Stop());
        }
    }

    PROPVARIANT time = TimeVariant();
    HRESULT hr = _queue->QueueEventParamVar(MESourceStarted, GUID_NULL, S_OK, &time);
    PropVariantClear(&time);
    Log(L"Source: started (%s)", HrToText(hr).c_str());
    return hr;
}

STDMETHODIMP MediaSource::Stop()
{
    AutoLock lock(_lock);
    if (_shutdown || !_queue || !_pd || !_stream) return MF_E_SHUTDOWN;
    if (_stream->IsActive())
        _stream->Stop();
    _pd->DeselectStream(0);
    PROPVARIANT time = TimeVariant();
    HRESULT hr = _queue->QueueEventParamVar(MESourceStopped, GUID_NULL, S_OK, &time);
    PropVariantClear(&time);
    Log(L"Source: stopped");
    return hr;
}

// IMFMediaSourceEx ----------------------------------------------------------
STDMETHODIMP MediaSource::GetSourceAttributes(IMFAttributes** attributes)
{
    if (!attributes) return E_POINTER;
    return QueryInterface(IID_PPV_ARGS(attributes));
}
STDMETHODIMP MediaSource::GetStreamAttributes(DWORD streamId, IMFAttributes** attributes)
{
    if (!attributes) return E_POINTER;
    *attributes = nullptr;
    AutoLock lock(_lock);
    if (_shutdown || !_stream) return MF_E_SHUTDOWN;
    if (streamId != 0) return MF_E_INVALIDSTREAMNUMBER;
    return _stream->QueryInterface(IID_PPV_ARGS(attributes));
}
STDMETHODIMP MediaSource::SetD3DManager(IUnknown* manager)
{
    // CPU-only on purpose: we never hand the D3D manager to the allocator, so samples
    // stay in system memory, which every app (Zoom, Teams, browsers) can read.
    Log(L"Source: SetD3DManager %p (ignored, CPU frames)", manager);
    return S_OK;
}

// IMFGetService ---------------------------------------------------------------
STDMETHODIMP MediaSource::GetService(REFGUID, REFIID, LPVOID* ppv)
{
    if (ppv) *ppv = nullptr;
    return MF_E_UNSUPPORTED_SERVICE;
}

// IMFSampleAllocatorControl -----------------------------------------------------
STDMETHODIMP MediaSource::SetDefaultAllocator(DWORD outputStreamId, IUnknown* allocator)
{
    if (!allocator) return E_POINTER;
    ComPtr<MediaStream> stream;
    {
        AutoLock lock(_lock);
        if (_shutdown || !_stream) return MF_E_SHUTDOWN;
        if (outputStreamId != 0) return MF_E_INVALIDSTREAMNUMBER;
        stream = _stream;
    }
    return stream->SetAllocator(allocator);
}
STDMETHODIMP MediaSource::GetAllocatorUsage(DWORD outputStreamId, DWORD* inputStreamId, MFSampleAllocatorUsage* usage)
{
    if (!inputStreamId || !usage) return E_POINTER;
    if (outputStreamId != 0) return MF_E_INVALIDSTREAMNUMBER;
    *inputStreamId = outputStreamId;
    *usage = MFSampleAllocatorUsage_UsesProvidedAllocator;
    return S_OK;
}

// IKsControl: no camera controls exposed ----------------------------------------
STDMETHODIMP MediaSource::KsProperty(PKSPROPERTY p, ULONG, LPVOID, ULONG, ULONG* ret)
{
    if (ret) *ret = 0;
    if (p && _ksLogged < 10)
    {
        _ksLogged++;
        Log(L"Source: KsProperty %s id %lu (not supported)", GuidToString(p->Set).c_str(), p->Id);
    }
    return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}
STDMETHODIMP MediaSource::KsMethod(PKSMETHOD, ULONG, LPVOID, ULONG, ULONG* ret)
{
    if (ret) *ret = 0;
    return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}
STDMETHODIMP MediaSource::KsEvent(PKSEVENT, ULONG, LPVOID, ULONG, ULONG* ret)
{
    if (ret) *ret = 0;
    return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}

// ===========================================================================
// Activator
// ===========================================================================
Activator::Activator() { InterlockedIncrement(&g_dllObjects); }
Activator::~Activator() { InterlockedDecrement(&g_dllObjects); }

STDMETHODIMP Activator::QueryInterface(REFIID riid, void** ppv)
{
    if (!ppv) return E_POINTER;
    *ppv = nullptr;
    if (riid == IID_IUnknown || riid == __uuidof(IMFAttributes) || riid == __uuidof(IMFActivate))
        return ReturnIface(static_cast<IMFActivate*>(this), ppv);
    return E_NOINTERFACE;
}
STDMETHODIMP_(ULONG) Activator::AddRef() { return InterlockedIncrement(&_ref); }
STDMETHODIMP_(ULONG) Activator::Release()
{
    ULONG r = InterlockedDecrement(&_ref);
    if (r == 0) delete this;
    return r;
}

HRESULT Activator::Initialize()
{
    RETURN_IF_FAILED_LOG(InitAttributes());
    RETURN_IF_FAILED_LOG(SetUINT32(MF_VIRTUALCAMERA_PROVIDE_ASSOCIATED_CAMERA_SOURCES, 1));
    RETURN_IF_FAILED_LOG(SetGUID(MFT_TRANSFORM_CLSID_Attribute, CLSID_RevivalStudioCamera));
    return S_OK;
}

STDMETHODIMP Activator::ActivateObject(REFIID riid, void** ppv)
{
    if (!ppv) return E_POINTER;
    *ppv = nullptr;
    AutoLock lock(_lock);
    if (!_source || _source->IsShutdown())
    {
        _source.Reset();
        ComPtr<MediaSource> source;
        source.Attach(new (std::nothrow) MediaSource());
        if (!source) return E_OUTOFMEMORY;
        RETURN_IF_FAILED_LOG(source->Initialize(_attrs.Get()));
        _source = source;
    }
    HRESULT hr = _source->QueryInterface(riid, ppv);
    Log(L"Activator: ActivateObject %s -> %s", GuidToString(riid).c_str(), HrToText(hr).c_str());
    return hr;
}
STDMETHODIMP Activator::ShutdownObject()
{
    Log(L"Activator: ShutdownObject");
    return S_OK;
}
STDMETHODIMP Activator::DetachObject()
{
    Log(L"Activator: DetachObject");
    AutoLock lock(_lock);
    _source.Reset();
    return S_OK;
}
