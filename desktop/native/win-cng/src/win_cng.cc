// Windows sertifika mağazası (CurrentUser\MY) listeleme + CNG/CAPI imza.
//
// UYAP Döküman Editörü davranışı: sertifikalar Windows mağazasından okunur,
// özel anahtar CAPI/CNG (minidriver/KSP/CSP) üzerinden kullanılır; DLL yolu
// sorulmaz, PIN'i Windows sağlayıcının kendi penceresi sorar.
//
// N-API (NAPI_VERSION=8): Node 18+ ve Electron 33 ABI uyumlu.

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <node_api.h>
#include <windows.h>
#include <wincrypt.h>
#include <ncrypt.h>
#include <bcrypt.h>

#include <cstring>
#include <string>
#include <vector>

#include "win_cng.h"

#pragma comment(lib, "crypt32.lib")
#pragma comment(lib, "ncrypt.lib")
#pragma comment(lib, "bcrypt.lib")

namespace {

const char* const OID_RSA = "1.2.840.113549.1.1.1";
const char* const OID_EC = "1.2.840.10045.2.1";

std::string WideToUtf8(const wchar_t* input) {
  if (!input) return std::string();
  int len = WideCharToMultiByte(CP_UTF8, 0, input, -1, nullptr, 0, nullptr, nullptr);
  if (len <= 0) return std::string();
  std::string out(static_cast<size_t>(len - 1), '\0');
  if (len > 1) {
    WideCharToMultiByte(CP_UTF8, 0, input, -1, out.data(), len, nullptr, nullptr);
  }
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
  if (text.empty()) {
    return "kod " + std::to_string(code);
  }
  return text + " (kod " + std::to_string(code) + ")";
}

void ThrowWin32Error(napi_env env, const char* prefix, DWORD code) {
  ThrowError(env, std::string(prefix) + ": " + Win32ErrorText(code));
}

std::string HexLower(const BYTE* data, DWORD length) {
  static const char* digits = "0123456789abcdef";
  std::string out;
  out.reserve(static_cast<size_t>(length) * 2);
  for (DWORD i = 0; i < length; i += 1) {
    out.push_back(digits[(data[i] >> 4) & 0x0f]);
    out.push_back(digits[data[i] & 0x0f]);
  }
  return out;
}

bool Thumbprint(PCCERT_CONTEXT cert, std::string& out) {
  BYTE hash[20];
  DWORD cb = sizeof(hash);
  if (!CertGetCertificateContextProperty(cert, CERT_SHA1_HASH_PROP_ID, hash, &cb)) {
    return false;
  }
  out = HexLower(hash, cb);
  return true;
}

const char* KeyTypeOf(PCCERT_CONTEXT cert) {
  // SPKI zaten çözülmüş CERT_INFO içinde; tüm sertifikayı X509_PUBLIC_KEY_INFO
  // olarak çözmeye çalışmak yanlıştı (girdi sertifika DER'i, SPKI değil).
  const char* oid = cert->pCertInfo->SubjectPublicKeyInfo.Algorithm.pszObjId;
  if (!oid) return nullptr;
  if (std::strcmp(oid, OID_RSA) == 0) return "rsa";
  if (std::strcmp(oid, OID_EC) == 0) return "ec";
  return nullptr;
}

std::string SubjectOf(PCCERT_CONTEXT cert) {
  DWORD chars = CertGetNameStringW(cert, CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, nullptr, nullptr, 0);
  if (chars <= 1) return std::string();
  std::wstring buffer(chars, L'\0');
  DWORD copied = CertGetNameStringW(cert, CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, nullptr,
                                    buffer.data(), chars);
  if (copied <= 1) return std::string();
  return WideToUtf8(buffer.c_str());
}

std::string SerialOf(PCCERT_CONTEXT cert) {
  const CRYPT_INTEGER_BLOB& serial = cert->pCertInfo->SerialNumber;
  if (!serial.cbData || !serial.pbData) return std::string();
  std::vector<BYTE> bytes(serial.cbData);
  for (DWORD i = 0; i < serial.cbData; i += 1) {
    bytes[i] = serial.pbData[serial.cbData - 1 - i];
  }
  return HexLower(bytes.data(), static_cast<DWORD>(bytes.size()));
}

HCERTSTORE OpenMyStore() {
  return CertOpenStore(CERT_STORE_PROV_SYSTEM_W, 0, 0,
                       CERT_SYSTEM_STORE_CURRENT_USER | CERT_STORE_READONLY_FLAG |
                           CERT_STORE_OPEN_EXISTING_FLAG,
                       L"MY");
}

void SetString(napi_env env, napi_value object, const char* key, const std::string& value) {
  napi_value v;
  if (napi_create_string_utf8(env, value.c_str(), value.size(), &v) == napi_ok) {
    napi_set_named_property(env, object, key, v);
  }
}

napi_value CertificateToJs(napi_env env, PCCERT_CONTEXT cert, const char* keyType,
                           const std::string& thumbprint) {
  napi_value object;
  if (napi_create_object(env, &object) != napi_ok) return nullptr;
  SetString(env, object, "id", thumbprint);
  SetString(env, object, "subject", SubjectOf(cert));
  SetString(env, object, "serialNumber", SerialOf(cert));
  SetString(env, object, "keyType", keyType);

  napi_value certBuffer;
  void* copied = nullptr;
  if (napi_create_buffer_copy(env, cert->cbCertEncoded, cert->pbCertEncoded, &copied,
                              &certBuffer) == napi_ok) {
    napi_set_named_property(env, object, "certificate", certBuffer);
  }
  return object;
}

// listCertificates() -> [{ id, subject, serialNumber, certificate: Buffer, keyType }]
napi_value ListCertificates(napi_env env, napi_callback_info /*info*/) {
  napi_value result;
  if (napi_create_array(env, &result) != napi_ok) return nullptr;

  HCERTSTORE store = OpenMyStore();
  if (!store) {
    ThrowWin32Error(env, "Sertifika mağazası açılamadı", GetLastError());
    return nullptr;
  }

  uint32_t index = 0;
  PCCERT_CONTEXT cert = nullptr;
  while ((cert = CertEnumCertificatesInStore(store, cert)) != nullptr) {
    if (CertVerifyTimeValidity(nullptr, cert->pCertInfo) != 0) continue;
    // Kendinden imzalı (ör. Microsoft Software KSP GUID) sertifikaları ele:
    // e-imza kişisel sertifikaları bir ESHS kökünden gelir.
    if (CertCompareCertificateName(X509_ASN_ENCODING, &cert->pCertInfo->Issuer,
                                   &cert->pCertInfo->Subject)) {
      continue;
    }
    // Boyut sorgusu (pvData = NULL) TRUE değil FALSE + ERROR_MORE_DATA döner.
    DWORD provCb = 0;
    BOOL hasProv = CertGetCertificateContextProperty(cert, CERT_KEY_PROV_INFO_PROP_ID, nullptr,
                                                     &provCb);
    if ((!hasProv && GetLastError() != ERROR_MORE_DATA) || provCb == 0) continue;
    const char* keyType = KeyTypeOf(cert);
    if (!keyType) continue;
    std::string thumb;
    if (!Thumbprint(cert, thumb)) continue;

    napi_value object = CertificateToJs(env, cert, keyType, thumb);
    if (object) {
      napi_set_element(env, result, index, object);
      index += 1;
    }
  }

  CertCloseStore(store, 0);
  return result;
}

bool MapHashAlgorithm(const std::string& name, ALG_ID& calg, const wchar_t*& bcryptAlg,
                      DWORD& digestLength) {
  if (name == "SHA-256") {
    calg = CALG_SHA_256;
    bcryptAlg = BCRYPT_SHA256_ALGORITHM;
    digestLength = 32;
    return true;
  }
  if (name == "SHA-384") {
    calg = CALG_SHA_384;
    bcryptAlg = BCRYPT_SHA384_ALGORITHM;
    digestLength = 48;
    return true;
  }
  if (name == "SHA-512") {
    calg = CALG_SHA_512;
    bcryptAlg = BCRYPT_SHA512_ALGORITHM;
    digestLength = 64;
    return true;
  }
  return false;
}

bool ComputeDigest(const wchar_t* bcryptAlg, const BYTE* data, ULONG dataLength, BYTE* out,
                   DWORD expectedLength) {
  BCRYPT_ALG_HANDLE alg = nullptr;
  BCRYPT_HASH_HANDLE hash = nullptr;
  bool ok = false;
  if (BCryptOpenAlgorithmProvider(&alg, bcryptAlg, nullptr, 0) != 0) return false;
  if (BCryptCreateHash(alg, &hash, nullptr, 0, nullptr, 0, 0) == 0) {
    if (BCryptHashData(hash, const_cast<PUCHAR>(data), dataLength, 0) == 0 &&
        BCryptFinishHash(hash, out, expectedLength, 0) == 0) {
      ok = true;
    }
    BCryptDestroyHash(hash);
  }
  BCryptCloseAlgorithmProvider(alg, 0);
  return ok;
}

PCCERT_CONTEXT FindCertificate(HCERTSTORE store, const std::string& id) {
  PCCERT_CONTEXT cert = nullptr;
  while ((cert = CertEnumCertificatesInStore(store, cert)) != nullptr) {
    std::string thumb;
    if (Thumbprint(cert, thumb) && _stricmp(thumb.c_str(), id.c_str()) == 0) {
      return cert;
    }
  }
  return nullptr;
}

// signCertificate(certificateId, hashAlgorithm, data: Buffer) -> Buffer (imza baytları)
napi_value SignCertificate(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 3) {
    ThrowError(env, "certificateId, hashAlgorithm ve data zorunlu");
    return nullptr;
  }

  std::string id = Utf8FromJs(env, args[0]);
  std::string hashName = Utf8FromJs(env, args[1]);
  if (id.empty()) {
    ThrowError(env, "certificateId zorunlu");
    return nullptr;
  }

  ALG_ID calg = 0;
  const wchar_t* bcryptAlg = nullptr;
  DWORD digestLength = 0;
  if (!MapHashAlgorithm(hashName, calg, bcryptAlg, digestLength)) {
    ThrowError(env, "Desteklenmeyen özet algoritması: " + hashName);
    return nullptr;
  }

  bool isBuffer = false;
  if (napi_is_buffer(env, args[2], &isBuffer) != napi_ok || !isBuffer) {
    ThrowError(env, "data bir Buffer olmalı");
    return nullptr;
  }
  void* dataPtr = nullptr;
  size_t dataSize = 0;
  if (napi_get_buffer_info(env, args[2], &dataPtr, &dataSize) != napi_ok ||
      dataSize > 0x7fffffff) {
    ThrowError(env, "data okunamadı");
    return nullptr;
  }

  BYTE digest[64] = {0};
  if (!ComputeDigest(bcryptAlg, static_cast<const BYTE*>(dataPtr),
                     static_cast<ULONG>(dataSize), digest, digestLength)) {
    ThrowError(env, "Özet hesaplanamadı");
    return nullptr;
  }

  HCERTSTORE store = OpenMyStore();
  if (!store) {
    ThrowWin32Error(env, "Sertifika mağazası açılamadı", GetLastError());
    return nullptr;
  }
  PCCERT_CONTEXT cert = FindCertificate(store, id);
  CertCloseStore(store, 0);
  if (!cert) {
    ThrowError(env, "Sertifika bulunamadı: " + id);
    return nullptr;
  }

  const char* keyType = KeyTypeOf(cert);
  if (!keyType) {
    CertFreeCertificateContext(cert);
    ThrowError(env, "Desteklenmeyen sertifika anahtar türü");
    return nullptr;
  }
  const bool isRsa = std::strcmp(keyType, "rsa") == 0;

  DWORD keySpec = 0;
  BOOL freeKey = FALSE;
  HCRYPTPROV_OR_NCRYPT_KEY_HANDLE key = 0;
  if (!CryptAcquireCertificatePrivateKey(cert, CRYPT_ACQUIRE_PREFER_NCRYPT_KEY_FLAG, nullptr, &key,
                                         &keySpec, &freeKey)) {
    DWORD code = GetLastError();
    CertFreeCertificateContext(cert);
    ThrowWin32Error(env, "Özel anahtara erişilemedi", code);
    return nullptr;
  }

  std::vector<BYTE> signature;
  std::string failure;

  if (keySpec == CERT_NCRYPT_KEY_SPEC) {
    NCRYPT_KEY_HANDLE nkey = reinterpret_cast<NCRYPT_KEY_HANDLE>(key);
    BCRYPT_PKCS1_PADDING_INFO pkcs1 = {bcryptAlg};
    void* padding = isRsa ? static_cast<void*>(&pkcs1) : nullptr;
    DWORD flags = isRsa ? NCRYPT_PAD_PKCS1_FLAG : 0;

    DWORD sigLen = 0;
    SECURITY_STATUS st =
        NCryptSignHash(nkey, padding, digest, digestLength, nullptr, 0, &sigLen, flags);
    if (st == ERROR_SUCCESS && sigLen > 0 && sigLen <= 16 * 1024) {
      signature.resize(sigLen);
      st = NCryptSignHash(nkey, padding, digest, digestLength, signature.data(), sigLen, &sigLen,
                          flags);
      if (st == ERROR_SUCCESS) {
        signature.resize(sigLen);
      } else {
        failure = "İmza oluşturulamadı: " + Win32ErrorText(static_cast<DWORD>(st));
      }
    } else {
      failure = "İmza oluşturulamadı: " + Win32ErrorText(static_cast<DWORD>(st));
    }
    if (freeKey) NCryptFreeObject(nkey);
  } else {
    // Eski CSP yolu (CAPI): özeti CSP içinde hesapla ve imzala.
    HCRYPTPROV provider = static_cast<HCRYPTPROV>(key);
    HCRYPTHASH hash = 0;
    if (!CryptCreateHash(provider, calg, 0, 0, &hash)) {
      failure = "Özet bağlamı açılamadı: " + Win32ErrorText(GetLastError());
    } else {
      BOOL hashed = CryptHashData(hash, static_cast<const BYTE*>(dataPtr),
                                  static_cast<DWORD>(dataSize), 0);
      if (!hashed) {
        failure = "Özet hesaplanamadı: " + Win32ErrorText(GetLastError());
      } else {
        DWORD sigLen = 0;
        DWORD dwKeySpec = keySpec == AT_KEYEXCHANGE ? AT_KEYEXCHANGE : AT_SIGNATURE;
        if (!CryptSignHash(hash, dwKeySpec, nullptr, 0, nullptr, &sigLen) || sigLen == 0) {
          failure = "İmza oluşturulamadı: " + Win32ErrorText(GetLastError());
        } else {
          signature.resize(sigLen);
          if (!CryptSignHash(hash, dwKeySpec, nullptr, 0, signature.data(), &sigLen)) {
            failure = "İmza oluşturulamadı: " + Win32ErrorText(GetLastError());
          } else {
            signature.resize(sigLen);
          }
        }
      }
      CryptDestroyHash(hash);
    }
    if (freeKey) CryptReleaseContext(provider, 0);
  }

  CertFreeCertificateContext(cert);

  if (!failure.empty()) {
    ThrowError(env, failure);
    return nullptr;
  }
  if (signature.empty()) {
    ThrowError(env, "İmza sağlayıcısı boş imza döndü");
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

napi_value Init(napi_env env, napi_value exports) {
  napi_property_descriptor properties[] = {
      {"listCertificates", nullptr, ListCertificates, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"signCertificate", nullptr, SignCertificate, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"listPkcs11Certificates", nullptr, ListPkcs11Certificates, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"signPkcs11", nullptr, SignPkcs11, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  napi_define_properties(env, exports, sizeof(properties) / sizeof(properties[0]), properties);
  return exports;
}

}  // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
