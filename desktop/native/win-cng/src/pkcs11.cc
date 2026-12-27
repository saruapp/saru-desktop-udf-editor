// PKCS#11 (akisp11.dll / OpenSC vb.) listeleme + imza — CAPI/CNG mağazası boşsa
// veya sertifika yoksa UYAP dışı kurulumlarda (yalnız akisp11.dll) fallback.
//
// Doğrudan C_GetFunctionList tablosunu kullanır; pkcs11js'e bağımlı değildir.
// AKİS C_Initialize(NULL) ister (boş struct adresi CKR_ARGUMENTS_BAD verir).
// İmza: özet burada hesaplanır; RSA'da PKCS#1 v1.5 DigestInfo + CKM_RSA_PKCS,
// ECDSA'da ham özet + CKM_ECDSA (kartta birleşik CKM_SHA* mekanizmaları yok).

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <node_api.h>
#include <windows.h>
#include <wincrypt.h>
#include <bcrypt.h>

#include <cstring>
#include <string>
#include <vector>

#include "win_cng.h"

#pragma comment(lib, "bcrypt.lib")

namespace {

typedef unsigned char CK_BYTE;
typedef unsigned char CK_BBOOL;
typedef unsigned long CK_ULONG;
typedef CK_ULONG CK_RV;
typedef CK_ULONG CK_SLOT_ID;
typedef CK_ULONG CK_SESSION_HANDLE;
typedef CK_ULONG CK_OBJECT_HANDLE;
typedef CK_ULONG CK_OBJECT_CLASS;
typedef CK_ULONG CK_ATTRIBUTE_TYPE;
typedef CK_ULONG CK_MECHANISM_TYPE;
typedef unsigned char CK_UTF8CHAR;
typedef void* CK_VOID_PTR;

#pragma pack(push, cryptoki, 1)
struct CK_VERSION {
  CK_BYTE major;
  CK_BYTE minor;
};
struct CK_ATTRIBUTE {
  CK_ATTRIBUTE_TYPE type;
  CK_VOID_PTR pValue;
  CK_ULONG ulValueLen;
};
struct CK_MECHANISM {
  CK_MECHANISM_TYPE mechanism;
  CK_VOID_PTR pParameter;
  CK_ULONG ulParameterLen;
};
#pragma pack(pop, cryptoki)

const CK_BBOOL CK_TRUE_VALUE = 1;
const CK_ULONG CKF_SERIAL_SESSION = 0x00000004;
const CK_ULONG CKA_CLASS = 0x00000000;
const CK_ULONG CKA_VALUE = 0x00000011;
const CK_ULONG CKA_LABEL = 0x00000003;
const CK_ULONG CKA_ID = 0x00000102;
const CK_ULONG CKO_CERTIFICATE = 0x00000001;
const CK_ULONG CKO_PRIVATE_KEY = 0x00000003;
const CK_ULONG CKU_USER = 1;
const CK_ULONG CKM_RSA_PKCS = 0x00000001;
const CK_ULONG CKM_ECDSA = 0x00001041;
const CK_ULONG CKR_OK = 0;
const CK_ULONG CKR_BUFFER_TOO_SMALL = 0x00000150;

typedef CK_RV (*C_InitializeFn)(CK_VOID_PTR);
typedef CK_RV (*C_FinalizeFn)(CK_VOID_PTR);
typedef CK_RV (*C_GetFunctionListFn)(void**);
typedef CK_RV (*C_GetSlotListFn)(CK_BBOOL, CK_SLOT_ID*, CK_ULONG*);
typedef CK_RV (*C_OpenSessionFn)(CK_SLOT_ID, CK_ULONG, CK_VOID_PTR, void*, CK_SESSION_HANDLE*);
typedef CK_RV (*C_CloseSessionFn)(CK_SESSION_HANDLE);
typedef CK_RV (*C_LoginFn)(CK_SESSION_HANDLE, CK_ULONG, CK_UTF8CHAR*, CK_ULONG);
typedef CK_RV (*C_LogoutFn)(CK_SESSION_HANDLE);
typedef CK_RV (*C_FindObjectsInitFn)(CK_SESSION_HANDLE, CK_ATTRIBUTE*, CK_ULONG);
typedef CK_RV (*C_FindObjectsFn)(CK_SESSION_HANDLE, CK_OBJECT_HANDLE*, CK_ULONG, CK_ULONG*);
typedef CK_RV (*C_FindObjectsFinalFn)(CK_SESSION_HANDLE);
typedef CK_RV (*C_GetAttributeValueFn)(CK_SESSION_HANDLE, CK_OBJECT_HANDLE, CK_ATTRIBUTE*,
                                       CK_ULONG);
typedef CK_RV (*C_SignInitFn)(CK_SESSION_HANDLE, CK_MECHANISM*, CK_OBJECT_HANDLE);
typedef CK_RV (*C_SignFn)(CK_SESSION_HANDLE, CK_BYTE*, CK_ULONG, CK_BYTE*, CK_ULONG*);

enum FunctionIndex {
  FN_INITIALIZE = 0,
  FN_FINALIZE = 1,
  FN_GET_SLOT_LIST = 4,
  FN_OPEN_SESSION = 12,
  FN_CLOSE_SESSION = 13,
  FN_LOGIN = 18,
  FN_LOGOUT = 19,
  FN_GET_ATTRIBUTE_VALUE = 24,
  FN_FIND_OBJECTS_INIT = 26,
  FN_FIND_OBJECTS = 27,
  FN_FIND_OBJECTS_FINAL = 28,
  FN_SIGN_INIT = 42,
  FN_SIGN = 43,
};

void* FunctionAt(void* table, int index) {
  void* fn = nullptr;
  std::memcpy(&fn, static_cast<unsigned char*>(table) + 2 + static_cast<size_t>(index) * 8,
              sizeof(fn));
  return fn;
}

struct Pkcs11Functions {
  HMODULE dll = nullptr;
  void* table = nullptr;
  C_InitializeFn Initialize = nullptr;
  C_FinalizeFn Finalize = nullptr;
  C_GetSlotListFn GetSlotList = nullptr;
  C_OpenSessionFn OpenSession = nullptr;
  C_CloseSessionFn CloseSession = nullptr;
  C_LoginFn Login = nullptr;
  C_LogoutFn Logout = nullptr;
  C_GetAttributeValueFn GetAttributeValue = nullptr;
  C_FindObjectsInitFn FindObjectsInit = nullptr;
  C_FindObjectsFn FindObjects = nullptr;
  C_FindObjectsFinalFn FindObjectsFinal = nullptr;
  C_SignInitFn SignInit = nullptr;
  C_SignFn Sign = nullptr;
  bool initialized = false;

  ~Pkcs11Functions() { Close(); }

  void Close() {
    if (initialized && Finalize) {
      Finalize(nullptr);
      initialized = false;
    }
    if (dll) {
      FreeLibrary(dll);
      dll = nullptr;
    }
    table = nullptr;
  }
};

/* ------------------------------- yardımcılar ------------------------------- */

std::string WideToUtf8(const wchar_t* input) {
  if (!input) return std::string();
  int len = WideCharToMultiByte(CP_UTF8, 0, input, -1, nullptr, 0, nullptr, nullptr);
  if (len <= 0) return std::string();
  std::string out(static_cast<size_t>(len - 1), '\0');
  if (len > 1) WideCharToMultiByte(CP_UTF8, 0, input, -1, out.data(), len, nullptr, nullptr);
  return out;
}

std::wstring Utf8ToWide(const std::string& input) {
  int len = MultiByteToWideChar(CP_UTF8, 0, input.c_str(), -1, nullptr, 0);
  if (len <= 0) return std::wstring();
  std::wstring out(static_cast<size_t>(len - 1), L'\0');
  if (len > 1) MultiByteToWideChar(CP_UTF8, 0, input.c_str(), -1, out.data(), len);
  return out;
}

std::string Utf8FromJs(napi_env env, napi_value value) {
  size_t len = 0;
  if (napi_get_value_string_utf8(env, value, nullptr, 0, &len) != napi_ok) return std::string();
  std::vector<char> buffer(len + 1, '\0');
  if (napi_get_value_string_utf8(env, value, buffer.data(), len + 1, &len) != napi_ok) {
    return std::string();
  }
  return std::string(buffer.data(), len);
}

bool BufferFromJs(napi_env env, napi_value value, void** data, size_t* length) {
  bool isBuffer = false;
  if (napi_is_buffer(env, value, &isBuffer) != napi_ok || !isBuffer) return false;
  return napi_get_buffer_info(env, value, data, length) == napi_ok;
}

void ThrowError(napi_env env, const std::string& message) {
  napi_throw_error(env, nullptr, message.c_str());
}

std::string Win32ErrorText(DWORD code) {
  wchar_t* buffer = nullptr;
  DWORD len = FormatMessageW(
      FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM |
          FORMAT_MESSAGE_IGNORE_INSERTS,
      nullptr, code, MAKELANGID(LANG_NEUTRAL, SUBLANG_DEFAULT),
      reinterpret_cast<LPWSTR>(&buffer), 0, nullptr);
  std::string text;
  if (len > 0 && buffer) {
    text = WideToUtf8(buffer);
    while (!text.empty() && (text.back() == '\r' || text.back() == '\n' || text.back() == ' ')) {
      text.pop_back();
    }
  }
  if (buffer) LocalFree(buffer);
  if (text.empty()) return "kod " + std::to_string(code);
  return text + " (kod " + std::to_string(code) + ")";
}

std::string HexLower(const BYTE* data, size_t length) {
  static const char* digits = "0123456789abcdef";
  std::string out;
  out.reserve(length * 2);
  for (size_t i = 0; i < length; i += 1) {
    out.push_back(digits[(data[i] >> 4) & 0x0f]);
    out.push_back(digits[data[i] & 0x0f]);
  }
  return out;
}

bool Sha1Hex(const BYTE* data, DWORD length, std::string& out) {
  BCRYPT_ALG_HANDLE alg = nullptr;
  BCRYPT_HASH_HANDLE hash = nullptr;
  bool ok = false;
  BYTE digest[20];
  if (BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA1_ALGORITHM, nullptr, 0) == 0) {
    if (BCryptCreateHash(alg, &hash, nullptr, 0, nullptr, 0, 0) == 0) {
      if (BCryptHashData(hash, const_cast<PUCHAR>(data), length, 0) == 0 &&
          BCryptFinishHash(hash, digest, sizeof(digest), 0) == 0) {
        out = HexLower(digest, sizeof(digest));
        ok = true;
      }
      BCryptDestroyHash(hash);
    }
    BCryptCloseAlgorithmProvider(alg, 0);
  }
  return ok;
}

bool MapHash(const std::string& name, const wchar_t*& bcryptAlg, DWORD& digestLength) {
  if (name == "SHA-256") {
    bcryptAlg = BCRYPT_SHA256_ALGORITHM;
    digestLength = 32;
    return true;
  }
  if (name == "SHA-384") {
    bcryptAlg = BCRYPT_SHA384_ALGORITHM;
    digestLength = 48;
    return true;
  }
  if (name == "SHA-512") {
    bcryptAlg = BCRYPT_SHA512_ALGORITHM;
    digestLength = 64;
    return true;
  }
  return false;
}

bool ComputeDigest(const wchar_t* algName, const BYTE* data, ULONG length, BYTE* out,
                   DWORD expectedLength) {
  BCRYPT_ALG_HANDLE alg = nullptr;
  BCRYPT_HASH_HANDLE hash = nullptr;
  bool ok = false;
  if (BCryptOpenAlgorithmProvider(&alg, algName, nullptr, 0) != 0) return false;
  if (BCryptCreateHash(alg, &hash, nullptr, 0, nullptr, 0, 0) == 0) {
    if (BCryptHashData(hash, const_cast<PUCHAR>(data), length, 0) == 0 &&
        BCryptFinishHash(hash, out, expectedLength, 0) == 0) {
      ok = true;
    }
    BCryptDestroyHash(hash);
  }
  BCryptCloseAlgorithmProvider(alg, 0);
  return ok;
}

std::string SubjectOfCert(PCCERT_CONTEXT cert) {
  DWORD chars = CertGetNameStringW(cert, CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, nullptr, nullptr, 0);
  if (chars <= 1) return std::string();
  std::wstring buffer(chars, L'\0');
  DWORD copied =
      CertGetNameStringW(cert, CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, nullptr, buffer.data(), chars);
  if (copied <= 1) return std::string();
  return WideToUtf8(buffer.c_str());
}

std::string SerialOfCert(PCCERT_CONTEXT cert) {
  const CRYPT_INTEGER_BLOB& serial = cert->pCertInfo->SerialNumber;
  if (!serial.cbData || !serial.pbData) return std::string();
  std::vector<BYTE> bytes(serial.cbData);
  for (DWORD i = 0; i < serial.cbData; i += 1) {
    bytes[i] = serial.pbData[serial.cbData - 1 - i];
  }
  return HexLower(bytes.data(), bytes.size());
}

const char* KeyTypeOfCert(PCCERT_CONTEXT cert) {
  const char* oid = cert->pCertInfo->SubjectPublicKeyInfo.Algorithm.pszObjId;
  if (!oid) return nullptr;
  if (std::strcmp(oid, "1.2.840.113549.1.1.1") == 0) return "rsa";
  if (std::strcmp(oid, "1.2.840.10045.2.1") == 0) return "ec";
  return nullptr;
}

/* --------------------------------- modül ---------------------------------- */

bool LoadModule(Pkcs11Functions& mod, const std::wstring& path, std::string& error) {
  mod.dll = LoadLibraryW(path.c_str());
  if (!mod.dll) {
    error = "PKCS#11 modülü açılamadı: " + WideToUtf8(path.c_str()) + " (" +
            Win32ErrorText(GetLastError()) + ")";
    return false;
  }
  auto getFunctionList =
      reinterpret_cast<C_GetFunctionListFn>(GetProcAddress(mod.dll, "C_GetFunctionList"));
  if (!getFunctionList) {
    error = "PKCS#11 modülünde C_GetFunctionList yok";
    return false;
  }
  CK_RV rv = getFunctionList(&mod.table);
  if (rv != CKR_OK || !mod.table) {
    error = "PKCS#11 C_GetFunctionList başarısız (0x" + HexLower(reinterpret_cast<BYTE*>(&rv),
                                                                   sizeof(rv)) + ")";
    return false;
  }
  mod.Initialize = reinterpret_cast<C_InitializeFn>(FunctionAt(mod.table, FN_INITIALIZE));
  mod.Finalize = reinterpret_cast<C_FinalizeFn>(FunctionAt(mod.table, FN_FINALIZE));
  mod.GetSlotList = reinterpret_cast<C_GetSlotListFn>(FunctionAt(mod.table, FN_GET_SLOT_LIST));
  mod.OpenSession = reinterpret_cast<C_OpenSessionFn>(FunctionAt(mod.table, FN_OPEN_SESSION));
  mod.CloseSession = reinterpret_cast<C_CloseSessionFn>(FunctionAt(mod.table, FN_CLOSE_SESSION));
  mod.Login = reinterpret_cast<C_LoginFn>(FunctionAt(mod.table, FN_LOGIN));
  mod.Logout = reinterpret_cast<C_LogoutFn>(FunctionAt(mod.table, FN_LOGOUT));
  mod.GetAttributeValue = reinterpret_cast<C_GetAttributeValueFn>(
      FunctionAt(mod.table, FN_GET_ATTRIBUTE_VALUE));
  mod.FindObjectsInit =
      reinterpret_cast<C_FindObjectsInitFn>(FunctionAt(mod.table, FN_FIND_OBJECTS_INIT));
  mod.FindObjects =
      reinterpret_cast<C_FindObjectsFn>(FunctionAt(mod.table, FN_FIND_OBJECTS));
  mod.FindObjectsFinal =
      reinterpret_cast<C_FindObjectsFinalFn>(FunctionAt(mod.table, FN_FIND_OBJECTS_FINAL));
  mod.SignInit = reinterpret_cast<C_SignInitFn>(FunctionAt(mod.table, FN_SIGN_INIT));
  mod.Sign = reinterpret_cast<C_SignFn>(FunctionAt(mod.table, FN_SIGN));

  if (!mod.Initialize || !mod.Finalize || !mod.GetSlotList || !mod.OpenSession ||
      !mod.CloseSession || !mod.Login || !mod.Logout || !mod.GetAttributeValue ||
      !mod.FindObjectsInit || !mod.FindObjects || !mod.FindObjectsFinal || !mod.SignInit ||
      !mod.Sign) {
    error = "PKCS#11 modülü gerekli işlevleri sağlamıyor";
    return false;
  }
  // AKİS ve standart modüller NULL ister; NULL dışı argüman AKİS'te CKR_ARGUMENTS_BAD.
  rv = mod.Initialize(nullptr);
  if (rv != CKR_OK) {
    error = "PKCS#11 C_Initialize başarısız (0x" + std::to_string(rv) + ")";
    return false;
  }
  mod.initialized = true;
  return true;
}

std::vector<CK_SLOT_ID> TokenSlots(Pkcs11Functions& mod) {
  std::vector<CK_SLOT_ID> slots;
  CK_ULONG count = 0;
  if (mod.GetSlotList(CK_TRUE_VALUE, nullptr, &count) != CKR_OK || count == 0) return slots;
  slots.resize(count);
  if (mod.GetSlotList(CK_TRUE_VALUE, slots.data(), &count) != CKR_OK) return std::vector<CK_SLOT_ID>();
  slots.resize(count);
  return slots;
}

CK_ULONG GetAttr(Pkcs11Functions& mod, CK_SESSION_HANDLE session, CK_OBJECT_HANDLE object,
                 CK_ATTRIBUTE_TYPE type, void* buffer, CK_ULONG capacity) {
  CK_ATTRIBUTE attr = {type, buffer, capacity};
  CK_RV rv = mod.GetAttributeValue(session, object, &attr, 1);
  if (rv != CKR_OK) return static_cast<CK_ULONG>(-1);
  return attr.ulValueLen;
}

bool FindCertById(Pkcs11Functions& mod, CK_SESSION_HANDLE session, const std::string& thumbprint,
                  std::vector<BYTE>& certValue, std::vector<BYTE>& keyId, std::string& keyType) {
  CK_OBJECT_CLASS cls = CKO_CERTIFICATE;
  CK_ATTRIBUTE tpl = {CKA_CLASS, &cls, sizeof(cls)};
  if (mod.FindObjectsInit(session, &tpl, 1) != CKR_OK) return false;
  bool found = false;
  for (;;) {
    CK_OBJECT_HANDLE object = 0;
    CK_ULONG count = 0;
    if (mod.FindObjects(session, &object, 1, &count) != CKR_OK || count == 0) break;
    std::vector<BYTE> value(8192);
    CK_ULONG valueLen = GetAttr(mod, session, object, CKA_VALUE, value.data(), 8192);
    if (valueLen == static_cast<CK_ULONG>(-1) || valueLen == 0 || valueLen > 8192) continue;
    value.resize(valueLen);
    std::string candidate;
    if (!Sha1Hex(value.data(), static_cast<DWORD>(value.size()), candidate)) continue;
    if (candidate != thumbprint) continue;
    PCCERT_CONTEXT cert = CertCreateCertificateContext(X509_ASN_ENCODING, value.data(),
                                                        static_cast<DWORD>(value.size()));
    if (!cert) continue;
    const char* type = KeyTypeOfCert(cert);
    CertFreeCertificateContext(cert);
    if (!type) continue;
    std::vector<BYTE> id(64);
    CK_ULONG idLen = GetAttr(mod, session, object, CKA_ID, id.data(), 64);
    if (idLen == static_cast<CK_ULONG>(-1) || idLen == 0 || idLen > 64) continue;
    id.resize(idLen);
    certValue = value;
    keyId = id;
    keyType = type;
    found = true;
    break;
  }
  mod.FindObjectsFinal(session);
  return found;
}

/* ------------------------------ N-API girişleri ---------------------------- */

// listPkcs11Certificates(modulePath) -> [{ id: "pkcs11-<sha1>", subject, serialNumber,
//   certificate: Buffer, keyType }]
napi_value ListPkcs11CertificatesImpl(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    ThrowError(env, "modulePath zorunlu");
    return nullptr;
  }
  std::string modulePath = Utf8FromJs(env, args[0]);
  if (modulePath.empty()) {
    ThrowError(env, "modulePath zorunlu");
    return nullptr;
  }

  Pkcs11Functions mod;
  std::string error;
  if (!LoadModule(mod, Utf8ToWide(modulePath), error)) {
    ThrowError(env, error);
    return nullptr;
  }

  napi_value result;
  napi_create_array(env, &result);
  uint32_t index = 0;

  for (CK_SLOT_ID slot : TokenSlots(mod)) {
    CK_SESSION_HANDLE session = 0;
    if (mod.OpenSession(slot, CKF_SERIAL_SESSION, nullptr, nullptr, &session) != CKR_OK) continue;
    CK_OBJECT_CLASS cls = CKO_CERTIFICATE;
    CK_ATTRIBUTE tpl = {CKA_CLASS, &cls, sizeof(cls)};
    if (mod.FindObjectsInit(session, &tpl, 1) == CKR_OK) {
      for (;;) {
        CK_OBJECT_HANDLE object = 0;
        CK_ULONG count = 0;
        if (mod.FindObjects(session, &object, 1, &count) != CKR_OK || count == 0) break;
        std::vector<BYTE> value(8192);
        CK_ULONG valueLen = GetAttr(mod, session, object, CKA_VALUE, value.data(), 8192);
        if (valueLen == static_cast<CK_ULONG>(-1) || valueLen == 0 || valueLen > 8192) continue;
        value.resize(valueLen);
        PCCERT_CONTEXT cert = CertCreateCertificateContext(
            X509_ASN_ENCODING, value.data(), static_cast<DWORD>(value.size()));
        if (!cert) continue;
        const char* keyType = KeyTypeOfCert(cert);
        std::string subject = SubjectOfCert(cert);
        std::string serial = SerialOfCert(cert);
        CertFreeCertificateContext(cert);
        if (!keyType) continue;
        std::string thumbprint;
        if (!Sha1Hex(value.data(), static_cast<DWORD>(value.size()), thumbprint)) continue;

        napi_value obj;
        napi_create_object(env, &obj);
        auto setStr = [&](const char* key, const std::string& text) {
          napi_value v;
          napi_create_string_utf8(env, text.c_str(), text.size(), &v);
          napi_set_named_property(env, obj, key, v);
        };
        setStr("id", "pkcs11-" + thumbprint);
        setStr("subject", subject);
        setStr("serialNumber", serial);
        setStr("keyType", keyType);
        napi_value certBuffer;
        void* copied = nullptr;
        if (napi_create_buffer_copy(env, value.size(), value.data(), &copied, &certBuffer) ==
            napi_ok) {
          napi_set_named_property(env, obj, "certificate", certBuffer);
        }
        napi_set_element(env, result, index, obj);
        index += 1;
      }
      mod.FindObjectsFinal(session);
    }
    mod.CloseSession(session);
  }
  mod.Close();
  return result;
}

// signPkcs11(modulePath, certificateId, pin, hashAlgorithm, data: Buffer) -> Buffer
napi_value SignPkcs11Impl(napi_env env, napi_callback_info info) {
  size_t argc = 5;
  napi_value args[5];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 5) {
    ThrowError(env, "modulePath, certificateId, pin, hashAlgorithm ve data zorunlu");
    return nullptr;
  }
  std::string modulePath = Utf8FromJs(env, args[0]);
  std::string rawId = Utf8FromJs(env, args[1]);
  std::string pin = Utf8FromJs(env, args[2]);
  std::string hashName = Utf8FromJs(env, args[3]);
  if (modulePath.empty() || rawId.empty()) {
    ThrowError(env, "modulePath ve certificateId zorunlu");
    return nullptr;
  }
  if (pin.empty()) {
    ThrowError(env, "PIN gerekli");
    return nullptr;
  }
  std::string thumbprint = rawId.rfind("pkcs11-", 0) == 0 ? rawId.substr(7) : rawId;

  const wchar_t* bcryptAlg = nullptr;
  DWORD digestLength = 0;
  if (!MapHash(hashName, bcryptAlg, digestLength)) {
    ThrowError(env, "Desteklenmeyen özet algoritması: " + hashName);
    return nullptr;
  }
  void* dataPtr = nullptr;
  size_t dataSize = 0;
  if (!BufferFromJs(env, args[4], &dataPtr, &dataSize) || dataSize > 0x7fffffff) {
    ThrowError(env, "data bir Buffer olmalı");
    return nullptr;
  }
  BYTE digest[64] = {0};
  if (!ComputeDigest(bcryptAlg, static_cast<const BYTE*>(dataPtr),
                     static_cast<ULONG>(dataSize), digest, digestLength)) {
    ThrowError(env, "Özet hesaplanamadı");
    return nullptr;
  }

  Pkcs11Functions mod;
  std::string error;
  if (!LoadModule(mod, Utf8ToWide(modulePath), error)) {
    ThrowError(env, error);
    return nullptr;
  }

  std::vector<BYTE> signature;
  std::string failure;
  bool loggedIn = false;

  for (CK_SLOT_ID slot : TokenSlots(mod)) {
    CK_SESSION_HANDLE session = 0;
    if (mod.OpenSession(slot, CKF_SERIAL_SESSION, nullptr, nullptr, &session) != CKR_OK) continue;
    std::vector<BYTE> certValue;
    std::vector<BYTE> keyId;
    std::string keyType;
    if (!FindCertById(mod, session, thumbprint, certValue, keyId, keyType)) {
      mod.CloseSession(session);
      continue;
    }
    const bool isRsa = keyType == "rsa";
    if (!isRsa && keyType != "ec") {
      mod.CloseSession(session);
      continue;
    }

    CK_RV rv = mod.Login(session, CKU_USER, reinterpret_cast<CK_UTF8CHAR*>(pin.data()),
                         static_cast<CK_ULONG>(pin.size()));
    if (rv != CKR_OK) {
      failure = "PKCS#11 PIN doğrulanamadı (0x" + std::to_string(rv) + ")";
      mod.CloseSession(session);
      break;
    }
    loggedIn = true;

    CK_OBJECT_CLASS keyClass = CKO_PRIVATE_KEY;
    CK_ATTRIBUTE tpl[2] = {
        {CKA_CLASS, &keyClass, sizeof(keyClass)},
        {CKA_ID, keyId.data(), static_cast<CK_ULONG>(keyId.size())},
    };
    CK_OBJECT_HANDLE key = 0;
    rv = mod.FindObjectsInit(session, tpl, 2);
    if (rv == CKR_OK) {
      CK_ULONG count = 0;
      if (mod.FindObjects(session, &key, 1, &count) != CKR_OK || count == 0) key = 0;
      mod.FindObjectsFinal(session);
    }
    if (!key) {
      failure = "PKCS#11: özel anahtar bulunamadı";
      mod.Logout(session);
      mod.CloseSession(session);
      loggedIn = false;
      break;
    }

    BYTE signInputStorage[80];
    BYTE* signInput = digest;
    CK_ULONG signInputLen = digestLength;
    if (isRsa) {
      static const BYTE prefix256[] = {0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48,
                                       0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20};
      static const BYTE prefix384[] = {0x30, 0x41, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48,
                                       0x01, 0x65, 0x03, 0x04, 0x02, 0x02, 0x05, 0x00, 0x04, 0x30};
      static const BYTE prefix512[] = {0x30, 0x51, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48,
                                       0x01, 0x65, 0x03, 0x04, 0x02, 0x03, 0x05, 0x00, 0x04, 0x40};
      const BYTE* prefix = hashName == "SHA-256" ? prefix256
                          : hashName == "SHA-384" ? prefix384
                                                  : prefix512;
      std::memcpy(signInputStorage, prefix, 19);
      std::memcpy(signInputStorage + 19, digest, digestLength);
      signInput = signInputStorage;
      signInputLen = 19 + digestLength;
    }

    CK_MECHANISM mechanism = {isRsa ? CKM_RSA_PKCS : CKM_ECDSA, nullptr, 0};
    rv = mod.SignInit(session, &mechanism, key);
    if (rv != CKR_OK) {
      failure = "PKCS#11 imza başlatılamadı (0x" + std::to_string(rv) + ")";
    } else {
      std::vector<BYTE> sig(1024);
      CK_ULONG sigLen = static_cast<CK_ULONG>(sig.size());
      rv = mod.Sign(session, signInput, signInputLen, sig.data(), &sigLen);
      if (rv == CKR_BUFFER_TOO_SMALL && sigLen <= 16384) {
        sig.resize(sigLen);
        rv = mod.Sign(session, signInput, signInputLen, sig.data(), &sigLen);
      }
      if (rv == CKR_OK && sigLen > 0) {
        sig.resize(sigLen);
        signature = sig;
      } else {
        failure = "PKCS#11 imza başarısız (0x" + std::to_string(rv) + ")";
      }
    }
    mod.Logout(session);
    mod.CloseSession(session);
    loggedIn = false;
    break;
  }

  mod.Close();
  if (!failure.empty()) {
    ThrowError(env, failure);
    return nullptr;
  }
  if (signature.empty()) {
    ThrowError(env, "PKCS#11 sertifikası bulunamadı");
    return nullptr;
  }
  napi_value result;
  void* copied = nullptr;
  if (napi_create_buffer_copy(env, signature.size(), signature.data(), &copied, &result) !=
      napi_ok) {
    ThrowError(env, "İmza sonucu oluşturulamadı");
    return nullptr;
  }
  return result;
}

}  // namespace

napi_value ListPkcs11Certificates(napi_env env, napi_callback_info info) {
  return ListPkcs11CertificatesImpl(env, info);
}

napi_value SignPkcs11(napi_env env, napi_callback_info info) {
  return SignPkcs11Impl(env, info);
}
