/// <reference lib="webworker" />
import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import {
  pdfToUdf,
  type PdfJsModule,
  type PdfPageLike,
  type PdfRasterImage,
  type PdfRasterizer,
} from 'js-udf-tools/pdf';
import { pdfWorkerSrc, recognizeImageText } from '../lib/offline-assets';
import type {
  WorkerConvertRequest,
  WorkerConvertResponse,
} from '../lib/pdf-worker-protocol';

/**
 * PDF → UDF Web Worker'ı.
 *
 * pdfjs + (isteğe bağlı) tesseract ana thread'i bloklamaz; dosyalar seri
 * işlenir (eşzamanlılık 1). Worker'da `document` yoktur; rasterleştirme
 * `OffscreenCanvas` ile yapılır. İlerleme `progress` mesajlarıyla akar.
 */

// pdfjs `window.location` bekler (worker içinde `window` yoktur); aynı-origin
// kontrolü + CDN wrapper'ı için worker global'ini `window` olarak da sun.
const workerGlobal = self as unknown as { window?: unknown };
if (typeof workerGlobal.window === 'undefined') {
  workerGlobal.window = self;
}

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerSrc(pdfjsLib.version);

const scope = self as unknown as DedicatedWorkerGlobalScope;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Görsel kodlanamadı.'));
    reader.readAsDataURL(blob);
  });
}

function toRgba(image: PdfRasterImage): Uint8ClampedArray {
  const count = image.width * image.height;
  const source = image.data;
  if (image.kind === 3) return new Uint8ClampedArray(source);
  const rgba = new Uint8ClampedArray(count * 4);
  if (image.kind === 2) {
    for (let i = 0; i < count; i += 1) {
      rgba[i * 4] = source[i * 3] ?? 0;
      rgba[i * 4 + 1] = source[i * 3 + 1] ?? 0;
      rgba[i * 4 + 2] = source[i * 3 + 2] ?? 0;
      rgba[i * 4 + 3] = 255;
    }
    return rgba;
  }
  for (let i = 0; i < count; i += 1) {
    const byte = source[i >> 3] ?? 0;
    const bit = (byte >> (7 - (i & 7))) & 1;
    const value = bit ? 255 : 0;
    rgba[i * 4] = value;
    rgba[i * 4 + 1] = value;
    rgba[i * 4 + 2] = value;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

function createOffscreenRasterizer(): PdfRasterizer {
  return {
    async imageToDataUrl(image) {
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('2D bağlamı oluşturulamadı.');
      const imageData = context.createImageData(image.width, image.height);
      imageData.data.set(toRgba(image));
      context.putImageData(imageData, 0, 0);
      return blobToDataUrl(await canvas.convertToBlob({ type: 'image/png' }));
    },
    async pageToDataUrl(page: PdfPageLike) {
      const viewport = page.getViewport({ scale: 2 }) as {
        width: number;
        height: number;
      };
      const canvas = new OffscreenCanvas(
        Math.ceil(viewport.width),
        Math.ceil(viewport.height),
      );
      const context = canvas.getContext('2d');
      if (!context) throw new Error('2D bağlamı oluşturulamadı.');
      const output = page.render({
        canvasContext: context,
        viewport,
      }) as { promise?: Promise<void> } | void;
      if (output && output.promise) await output.promise;
      return blobToDataUrl(await canvas.convertToBlob({ type: 'image/png' }));
    },
  };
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

function toTransferable(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

function post(message: WorkerConvertResponse, transfer?: Transferable[]): void {
  scope.postMessage(message, transfer ?? []);
}

scope.onmessage = async (event: MessageEvent<WorkerConvertRequest>) => {
  const request = event.data;
  if (!request || request.type !== 'convert') return;
  const total = request.files.length;
  try {
    const single = total === 1;
    const used = new Set<string>();
    const zip = single ? null : new JSZip();
    const results: Array<{ fileName: string; bytes: Uint8Array }> = [];

    for (let index = 0; index < total; index += 1) {
      const file = request.files[index];
      post({ type: 'progress', done: index, total, currentName: file.name });
      const udf = await pdfToUdf(new Uint8Array(file.bytes), {
        pdfjs: pdfjsLib as unknown as PdfJsModule,
        rasterizer: createOffscreenRasterizer(),
        ...(request.ocr
          ? { ocr: recognizeImageText }
          : {}),
      });
      const fileName = uniqueUdfName(file.name, used);
      if (single) results.push({ fileName, bytes: udf });
      else zip!.file(fileName, udf);
      post({ type: 'progress', done: index + 1, total, currentName: null });
    }

    if (single) {
      const only = results[0];
      const bytes = toTransferable(only.bytes);
      post(
        {
          type: 'done',
          fileName: only.fileName,
          mimeType: 'application/udf',
          bytes,
        },
        [bytes],
      );
      return;
    }

    const archive = await zip!.generateAsync({ type: 'uint8array' });
    const bytes = toTransferable(archive);
    post(
      {
        type: 'done',
        fileName: 'pdf-udf.zip',
        mimeType: 'application/zip',
        bytes,
      },
      [bytes],
    );
  } catch (error) {
    post({
      type: 'error',
      message:
        error instanceof Error ? error.message : 'PDF dönüştürülemedi.',
    });
  }
};
