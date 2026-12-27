import { IS_DESKTOP_BUILD } from './desktop';

/**
 * PDF → UDF ve OCR'nin çalışma anında yüklediği yardımcı dosyalar
 * (docs/UDF_EDITOR.md §13).
 *
 * - **Web:** jsDelivr (değişmedi).
 * - **Masaüstü:** uygulamayla gelen `/vendor` kopyası; internete çıkılmaz.
 *   Dosyaları `desktop/scripts/offline-assets.mjs` yerleştirir.
 */

/** Blob içindeki worker göreli adres çözemediği için tam adres üretilir. */
function vendorUrl(path: string): string {
  return `${globalThis.location.origin}/vendor/${path}`;
}

/** pdfjs worker adresi; `version` kütüphanenin sürümüyle birebir aynı olmalıdır. */
export function pdfWorkerSrc(version: string): string {
  return IS_DESKTOP_BUILD
    ? vendorUrl('pdfjs/pdf.worker.min.js')
    : `https://cdn.jsdelivr.net/npm/pdfjs-dist@${version}/build/pdf.worker.min.js`;
}

/** Görselden Türkçe metin okur (OCR). */
export async function recognizeImageText(png: string): Promise<string> {
  const { recognizeText } = await import('js-udf-tools/ocr');
  if (!IS_DESKTOP_BUILD) return recognizeText(png);

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('tur', undefined, {
    workerPath: vendorUrl('tesseract/worker.min.js'),
    // `recognizeText` motor (core) yolunu almadığı için motor burada doğrudan açılır.
    corePath: vendorUrl('tesseract'),
    langPath: vendorUrl('tesseract'),
    // Dil verisi zaten bilgisayarda; ikinci kopyası saklanmaz.
    cacheMethod: 'none',
  });
  try {
    const { data } = await worker.recognize(png);
    return data.text.replace(/\r\n/g, '\n').trim();
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}
