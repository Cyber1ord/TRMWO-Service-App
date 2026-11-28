// IMFAttributes implementation that forwards every call to an inner MF attribute
// store. Used by the activator, the media source and the stream.
// IUnknown is NOT implemented here: the most-derived class implements it once.
#pragma once
#include "common.h"

template <class Base = IMFAttributes>
class AttributesImpl : public Base
{
protected:
    ComPtr<IMFAttributes> _attrs;

    HRESULT InitAttributes()
    {
        return _attrs ? S_OK : MFCreateAttributes(&_attrs, 8);
    }

#define RSV_FWD(call) return _attrs ? _attrs->call : MF_E_SHUTDOWN

public:
    STDMETHODIMP GetItem(REFGUID k, PROPVARIANT* v) override { RSV_FWD(GetItem(k, v)); }
    STDMETHODIMP GetItemType(REFGUID k, MF_ATTRIBUTE_TYPE* t) override { RSV_FWD(GetItemType(k, t)); }
    STDMETHODIMP CompareItem(REFGUID k, REFPROPVARIANT v, BOOL* r) override { RSV_FWD(CompareItem(k, v, r)); }
    STDMETHODIMP Compare(IMFAttributes* a, MF_ATTRIBUTES_MATCH_TYPE m, BOOL* r) override { RSV_FWD(Compare(a, m, r)); }
    STDMETHODIMP GetUINT32(REFGUID k, UINT32* v) override { RSV_FWD(GetUINT32(k, v)); }
    STDMETHODIMP GetUINT64(REFGUID k, UINT64* v) override { RSV_FWD(GetUINT64(k, v)); }
    STDMETHODIMP GetDouble(REFGUID k, double* v) override { RSV_FWD(GetDouble(k, v)); }
    STDMETHODIMP GetGUID(REFGUID k, GUID* v) override { RSV_FWD(GetGUID(k, v)); }
    STDMETHODIMP GetStringLength(REFGUID k, UINT32* l) override { RSV_FWD(GetStringLength(k, l)); }
    STDMETHODIMP GetString(REFGUID k, LPWSTR s, UINT32 cch, UINT32* l) override { RSV_FWD(GetString(k, s, cch, l)); }
    STDMETHODIMP GetAllocatedString(REFGUID k, LPWSTR* s, UINT32* l) override { RSV_FWD(GetAllocatedString(k, s, l)); }
    STDMETHODIMP GetBlobSize(REFGUID k, UINT32* s) override { RSV_FWD(GetBlobSize(k, s)); }
    STDMETHODIMP GetBlob(REFGUID k, UINT8* b, UINT32 cb, UINT32* s) override { RSV_FWD(GetBlob(k, b, cb, s)); }
    STDMETHODIMP GetAllocatedBlob(REFGUID k, UINT8** b, UINT32* s) override { RSV_FWD(GetAllocatedBlob(k, b, s)); }
    STDMETHODIMP GetUnknown(REFGUID k, REFIID riid, LPVOID* ppv) override { RSV_FWD(GetUnknown(k, riid, ppv)); }
    STDMETHODIMP SetItem(REFGUID k, REFPROPVARIANT v) override { RSV_FWD(SetItem(k, v)); }
    STDMETHODIMP DeleteItem(REFGUID k) override { RSV_FWD(DeleteItem(k)); }
    STDMETHODIMP DeleteAllItems() override { RSV_FWD(DeleteAllItems()); }
    STDMETHODIMP SetUINT32(REFGUID k, UINT32 v) override { RSV_FWD(SetUINT32(k, v)); }
    STDMETHODIMP SetUINT64(REFGUID k, UINT64 v) override { RSV_FWD(SetUINT64(k, v)); }
    STDMETHODIMP SetDouble(REFGUID k, double v) override { RSV_FWD(SetDouble(k, v)); }
    STDMETHODIMP SetGUID(REFGUID k, REFGUID v) override { RSV_FWD(SetGUID(k, v)); }
    STDMETHODIMP SetString(REFGUID k, LPCWSTR v) override { RSV_FWD(SetString(k, v)); }
    STDMETHODIMP SetBlob(REFGUID k, const UINT8* b, UINT32 cb) override { RSV_FWD(SetBlob(k, b, cb)); }
    STDMETHODIMP SetUnknown(REFGUID k, IUnknown* u) override { RSV_FWD(SetUnknown(k, u)); }
    STDMETHODIMP LockStore() override { RSV_FWD(LockStore()); }
    STDMETHODIMP UnlockStore() override { RSV_FWD(UnlockStore()); }
    STDMETHODIMP GetCount(UINT32* c) override { RSV_FWD(GetCount(c)); }
    STDMETHODIMP GetItemByIndex(UINT32 i, GUID* k, PROPVARIANT* v) override { RSV_FWD(GetItemByIndex(i, k, v)); }
    STDMETHODIMP CopyAllItems(IMFAttributes* dest) override { RSV_FWD(CopyAllItems(dest)); }

#undef RSV_FWD
};
