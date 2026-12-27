'use client';

import type { PdfJsModule } from 'js-udf-tools/pdf';
import type { BrowserProgress, ConversionResult } from './use-job-conversion';
import type {
  WorkerConvertRequest,
  WorkerConvertResponse,
} from './pdf-worker-protocol';

export const MAX_PDF_BYTES = 10 * 1024 * 1024;

function createConverterWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('../workers/pdf-to-udf.worker.ts', import.meta.url));
  } catch {
    return null;
  }
}

function convertWithWorker(
  worker: Worker,
  files: File[],
  ocr: boolean,
  onProgress: (progress: BrowserProgress) => void,
): Promise<ConversionResult> {
  return new Promise((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<WorkerConvertResponse>) => {
      const message = event.data;
      if (message.type === 'progress') {
        onProgress({
          done: message.done,
          total: message.total,
          currentName: message.currentName,
        });
        return;
      }
      worker.terminate();
      if (message.type === 'done') {
        resolve({
          blob: new Blob([message.bytes], { type: message.mimeType }),
          fileName: message.fileName,
        });
        return;
      }
      reject(new Error(message.message));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('PDF dönüştürücü çalıştırılamadı.'));
    };
    void Promise.all(
      files.map(async (file) => ({
        name: file.name,
        bytes: await file.arrayBuffer(),
      })),
    )
      .then((buffers) => {
        const request: WorkerConvertRequest = {
          type: 'convert',
          files: buffers,
          ocr,
        };
        worker.postMessage(
          request,
          buffers.map((item) => item.bytes),
        );
      })
      .catch((error: unknown) => {
        worker.terminate();
        reject(
          error instanceof Error ? error : new Error('Dosyalar okunamadı.'),
        );
      });
  });
}

function uniqueUdfName(fileName: string, used: Set<string>): string {
  const base = fileName.replace(/\.pdf$/i, '') || 'belge';
  let candidate = `${base}.udf`;
  let counter = 2;
  while (used.has(candidate.toLocaleLowerCase('tr-TR'))) {
    candidate = `${base} (${counter}).udf`;
    counter += 1;
  }
  used.add(candidate.toLocaleLowerCase('tr-TR'));
  return candidate;
}

/** Worker yoksa aynı dönüşüm ana thread'de (fallback). */
async function convertOnMainThread(
  files: File[],
  ocr: boolean,
  onProgress: (progress: BrowserProgress) => void,
): Promise<ConversionResult> {
  const [{ pdfToUdf }, { recognizeImageText }, { pdfjsLib }, JsZipModule] =
    await Promise.all([
      import('js-udf-tools/pdf'),
      import('./offline-assets'),
      import('./pdfjs'),
      import('jszip'),
    ]);
  const JSZip = JsZipModule.default;
  const single = files.length === 1;
  const used = new Set<string>();
  const zip = single ? null : new JSZip();
  const total = files.length;
  let singleFile: { fileName: string; bytes: Uint8Array } | null = null;

  for (let index = 0; index < total; index += 1) {
    const file = files[index];
    onProgress({ done: index, total, currentName: file.name });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const udf = await pdfToUdf(bytes, {
      pdfjs: pdfjsLib as unknown as PdfJsModule,
      ...(ocr ? { ocr: recognizeImageText } : {}),
    });
    const fileName = uniqueUdfName(file.name, used);
    if (single) singleFile = { fileName, bytes: udf };
    else zip!.file(fileName, udf);
    onProgress({ done: index + 1, total, currentName: null });
  }

  if (single && singleFile) {
    return {
      blob: new Blob([new Uint8Array(singleFile.bytes)], {
        type: 'application/udf',
      }),
      fileName: singleFile.fileName,
    };
  }
  const archive = await zip!.generateAsync({ type: 'blob' });
  return {
    blob: archive,
    fileName: 'pdf-udf.zip',
  };
}

/**
 * PDF → UDF (tarayıcıda).
 *
 * Öncelik Web Worker'dır (ana thread bloklanmaz); `Worker` yoksa veya
 * oluşturulamazsa ana-thread fallback aynı sonucu verir.
 */
export async function convertPdfsInBrowser(
  files: File[],
  ocr: boolean,
  onProgress: (progress: BrowserProgress) => void,
): Promise<ConversionResult> {
  for (const file of files) {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(`${file.name}: 10 MB sınırı aşıldı.`);
    }
  }
  const worker = createConverterWorker();
  if (worker) {
    return convertWithWorker(worker, files, ocr, onProgress);
  }
  return convertOnMainThread(files, ocr, onProgress);
}
