# UDF Editör Masaüstü (Windows ve Linux)

UDF Editör web uygulamasını (deponun kökü) Electron kabuğunda çalıştırır ve
**Windows sertifika mağazası + CAPI/CNG** ile e-imza atar (UYAP Döküman Editörü
davranışı). Linux'ta kartı, kullanıcının kurduğu PKCS#11 sürücüsünden (ör. AKİS) okur.
Ayrı `saru-eimza-bridge` kurulumu gerekmez.

## Mimari

- **`src/main.cjs`** — Electron ana süreç:
  - Editörü başlatır: geliştirmede `next dev`, pakette `resources/udf-editor` içindeki
    Next üretim sunucusu (`next start`, `ELECTRON_RUN_AS_NODE=1`).
  - `127.0.0.1:18725` üzerinde yerel imza köprüsünü açar (eimza-bridge HTTP sözleşmesi:
    `GET /health`, `GET /certificates`, `POST /sign`). Port doluysa (ör. eski
    `saru-eimza-bridge` açık) boş bir porta geçer ve URL'yi preload ile sayfaya verir.
- **`src/bridge-server.cjs`** — CORS + origin kısıtlı yerel köprü sunucusu.
- **`src/win-cng-provider.cjs`** — native eklenti sarmalayıcısı.
- **`native/win-cng/`** — N-API (v8) C++ eklentisi:
  - `listCertificates()`: `CurrentUser\MY` mağazasından süresi geçmemiş, özel anahtarı
    olan RSA/EC sertifikaları (`id` = SHA-1 parmak izi, `subject`, `serialNumber`,
    DER `certificate`, `keyType`).
  - `signCertificate(id, hashAlgorithm, data)`: özeti hesaplayıp `CryptAcquireCertificatePrivateKey`
    + `NCryptSignHash` (CNG KSP; RSA PKCS#1 v1.5 / ECDSA ham r‖s) veya eski CSP
    (`CryptSignHash`) ile imzalar. **PIN'i Windows sağlayıcının kendi penceresi sorar.**
- **`src/preload.cjs`** — `window.saruDesktop` (`udfEditor`, `platform`, `bridgeUrl`).

## Geliştirme

```bash
npm run dev                        # web editörü (3100) ayrı terminalde
npm --prefix desktop run dev    # Electron kabuğu (Next dev'i kendisi başlatır)
```

## Linux

- `src/linux-provider.cjs`: AKİS, TürkTrust, E-Tuğra, SafeNet ve OpenSC sürücülerini bilinen
  yerlerinde arar (`src/linux-drivers.cjs`; `SARU_PKCS11_MODULE` ile ezilebilir), PIN'i
  uygulamanın penceresinde sorar.
- `scripts/build-linux-signer.mjs`: `pkcs11js`'i yamalayıp derler, editörün `node_modules`'una koyar.
- `npm --prefix desktop run package:linux`: `release/udf-editor-linux-x64.AppImage` ve `.deb`.
- `test/smoke-linux.mjs`: paketi açar, belge yazar, indirir ve SoftHSM ile imzalar.

## Yayın

`.github/workflows/ci.yml` her push'ta testleri koşar ve paketleri derler. `main`'de
`desktop/package.json` sürümü yükseldiyse Linux paketlerini GitHub sürümü olarak yayınlar.

## Paketleme

```bash
npm --prefix desktop run build:native   # win-cng (VS Build Tools + node-gyp 13)
npm --prefix desktop run package:nsis   # release/udf-editor-windows-x64.exe
npm --prefix desktop run package:store  # Store paketi (imzasız; Store kendisi imzalar)
```

- `prepare-editor.mjs`: `next build` (üretim) → `.next`, `public`, `next.config.mjs` ve
  `npm ci --omit=dev` ile üretim `node_modules`'u `resources/udf-editor`'a koyar.
- `offline-assets.mjs`: PDF→UDF ve OCR'nin yardımcı dosyalarını (`public/vendor`) ve Türkçe
  yazım sözlüğünü (`resources/dictionaries`) pakete koyar; uygulama bunlar için internete
  çıkmaz. OCR dil verisi npm'den, sözlük Electron sürüm sayfasından iner, SHA-256 ile
  doğrulanır ve `resources/offline-cache` altında saklanır.
- `package.mjs`: native eklentiyi derler, editörü hazırlar, electron-builder'ı çalıştırır.
- `after-pack.cjs`: Windows'ta `set-exe-icon.cjs`'i, Linux'ta korumalı alan (sandbox) başlatıcısını çalıştırır.
- `set-exe-icon.cjs`: paketlenen exe'ye SARU simgesini (`src/icon.ico`) koyar. Store kutucukları
  `assets/appx` içindedir.
- Yerel imzasız build'de `win.signAndEditExecutable: false` (winCodeSign 7z symlink
  ayrıcalığı gerektirmez). Store kimliği
  `electron-builder.store.yml` içindedir. Store, ilk bölümü 0 olan sürümü kabul etmez.

## E-imza yolu (öncelik sırası)

1. **CAPI/CNG (Windows mağazası, UYAP yolu):** `CurrentUser\MY` içinde süresi geçmemiş,
   kendinden imzalı olmayan, özel anahtarlı RSA/EC sertifikaları (`win-cng`) listelenir.
   İmzada PIN'i Windows sağlayıcının kendi penceresi sorar.
2. **PKCS#11 fallback (`akisp11.dll` / OpenSC / SafeNet / TürkTrust / E-Tuğra):**
   Mağazada uygun sertifika yoksa makinede kurulu PKCS#11 modülü otomatik tespit edilir
   (`SARU_PKCS11_MODULE` ile ezilebilir). Sertifikalar `pkcs11-<sha1>` kimliğiyle listelenir;
   imzada PIN köprünün kendi onay penceresinde (`src/renderer/pin.html`) sorulur; özet
   istemcide hesaplanır (RSA'da PKCS#1 v1.5 DigestInfo + `CKM_RSA_PKCS`, ECDSA'da ham
   özet + `CKM_ECDSA`). `akisp11.dll` yeterlidir — ek minidriver gerekmez.
3. **Hiçbiri yoksa:** UI "kullanılabilir imza sertifikası bulunamadı" + **Sürücü kurulumu**
   (resmî Kamu SM Sürücü Yükleme Servisi) bağlantısı gösterir.

Windows mağazası yolu için kart sürücüsünün **resmî AKİS Yönetici (minidriver/CSP)** bileşeni
kurulu olmalıdır; yalnız `akisp11.dll` varsa 2. yol devrededir (ek kurulum istemez).

## Testler

```bash
npm --prefix desktop test   # köprü, sağlayıcı, yazım sözlüğü ve simge (node --test)
```

Native eklenti imzası Windows'ta manuel/entegrasyon ile doğrulanır:
`signCertificate` çıktısı `crypto.verify` ile (ECDSA ieee-p1363 / RSA PKCS#1 v1.5)
doğrulanabilir.
