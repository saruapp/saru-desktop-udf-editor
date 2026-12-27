# UDF Editör

UYAP belgelerini (`.udf`) açan, düzenleyen, dönüştüren ve e-imza ile imzalayan editör.
Bu depoda iki parça bulunur:

- **Kök klasör:** [editor.saruapp.tech](https://editor.saruapp.tech) sitesinin kodu (Next.js).
- **`desktop/`:** Aynı editörü bilgisayarda çalıştıran masaüstü uygulaması (Electron).
  Belgeler bilgisayardan çıkmaz.

Belge motoru ayrı paketlerdedir: [udf-editor](https://github.com/saruapp/udf-editor) ve
[js-udf-tools](https://github.com/saruapp/js-udf-tools).

## İndirme

Linux (Ubuntu 22.04 ve sonrası, 64 bit):

- [AppImage](https://github.com/saruapp/saru-desktop-udf-editor/releases/latest/download/udf-editor-linux-x64.AppImage)
- [.deb](https://github.com/saruapp/saru-desktop-udf-editor/releases/latest/download/udf-editor-linux-x64.deb)

Windows sürümü Microsoft Store'dan yayınlanacak.

## Geliştirme

Node.js 22 veya üstü gerekir.

```bash
npm ci
npm run dev                    # site: http://localhost:3100

npm --prefix desktop ci
npm --prefix desktop run dev   # masaüstü penceresi
```

## Test

```bash
npm run lint                   # tip kontrolü
npm --prefix desktop test      # masaüstü testleri
npm run test:e2e               # tarayıcı testleri; site çalışıyor olmalı
```

## Windows paketi

```bash
npm --prefix desktop run package:nsis    # kurulum dosyası
npm --prefix desktop run package:store   # Microsoft Store paketi
```

Visual Studio Build Tools (C++) gerekir. Paket `desktop/release` klasörüne çıkar.
Ayrıntılar: [desktop/README.md](desktop/README.md).

## Lisans

[MIT + NO CLAUDE (MITNC-1.0)](LICENSE). Türkçe yazım sözlüğü ve OCR dil verisi derleme
sırasında kaynağından indirilir, bu depoda bulunmaz.
