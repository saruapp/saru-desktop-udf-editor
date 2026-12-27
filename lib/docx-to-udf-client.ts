'use client';

import type { BrowserProgress, ConversionResult } from './use-job-conversion';

/** İstemci DOCX→UDF dönüşümü (tarayıcıda; dosya sunucuya gitmez). */

export const MAX_DOCX_BYTES = 10 * 1024 * 1024;

function uniqueUdfName(fileName: string, used: Set<string>): string {
  const base = fileName.replace(/\.docx$/i, '') || 'belge';
  let candidate = `${base}.udf`;
  let counter = 2;
  while (used.has(candidate.toLocaleLowerCase('tr-TR'))) {
    candidate = `${base} (${counter}).udf`;
    counter += 1;
  }
  used.add(candidate.toLocaleLowerCase('tr-TR'));
  return candidate;
}

/**
 * DOCX → UDF (tarayıcıda).
 *
 * `js-udf-tools/docx-read` (JSZip + OOXML yürüyücü) yalnız istemcide çalışır;
 * paragraflar, kalın/italik/altı çizili, `w:tabs` tab durakları ve temel
 * tablolar UDF'e taşınır. Tek dosyada doğrudan `.udf`, çokluda `docx-udf.zip`.
 */
export async function convertDocxInBrowser(
  files: File[],
  onProgress: (progress: BrowserProgress) => void,
): Promise<ConversionResult> {
  for (const file of files) {
    if (file.size > MAX_DOCX_BYTES) {
      throw new Error(`${file.name}: 10 MB sınırı aşıldı.`);
    }
  }
  const [{ docxToUdf }, JsZipModule] = await Promise.all([
    import('js-udf-tools/docx-read'),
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
    const udf = await docxToUdf(bytes);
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
    fileName: 'docx-udf.zip',
  };
}
