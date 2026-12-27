import JSZip from 'jszip';
import { convertDocument, type ConvertMargins } from './convert';
import {
  conversionDelayMs,
  enqueueJob,
  type EnqueueResult,
  type JobRunner,
} from './job-queue';
import type { JobFormat } from './job-types';

export interface SingleConversionInput {
  format: JobFormat;
  html?: string;
  udf?: Uint8Array;
  title?: string;
  margins?: ConvertMargins;
}

export interface BatchConversionItem {
  name: string;
  udf: Uint8Array;
}

export interface BatchConversionInput {
  format: JobFormat;
  items: BatchConversionItem[];
}

function abortError(): Error {
  return new Error('Dönüştürme iptal edildi.');
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw abortError();
}

/** Test kancası: her belge işlemeden önce `UDF_CONVERT_DELAY_MS` kadar bekler. */
async function delayBeforeDocument(signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  const ms = conversionDelayMs();
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
  throwIfAborted(signal);
}

/** Tek belge dönüşümünü kuyruğa ekler. */
export function enqueueSingleConversion(
  input: SingleConversionInput,
): EnqueueResult {
  const runner: JobRunner = async (context) => {
    context.setProgress(0, 1, 'belge');
    await delayBeforeDocument(context.signal);
    const result = await convertDocument(
      {
        format: input.format,
        ...(input.html !== undefined ? { html: input.html } : {}),
        ...(input.udf ? { udf: input.udf } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.margins ? { margins: input.margins } : {}),
      },
      context.signal,
    );
    throwIfAborted(context.signal);
    context.setProgress(1, 1, null);
    return {
      bytes: result.bytes,
      mimeType: result.mimeType,
      fileName: `belge.${result.extension}`,
    };
  };
  return enqueueJob(runner, { total: 1 });
}

/** Toplu UDF → PDF/DOCX/UDF (tek ZIP) işini kuyruğa ekler. */
export function enqueueBatchConversion(
  input: BatchConversionInput,
): EnqueueResult {
  const total = input.items.length;
  const runner: JobRunner = async (context) => {
    const zip = new JSZip();
    const usedNames = new Set<string>();
    for (let index = 0; index < input.items.length; index += 1) {
      throwIfAborted(context.signal);
      const item = input.items[index];
      context.setProgress(index, total, item.name);
      await delayBeforeDocument(context.signal);
      const result = await convertDocument(
        {
          format: input.format,
          udf: item.udf,
        },
        context.signal,
      );
      throwIfAborted(context.signal);
      const base = item.name.replace(/\.udf$/i, '') || 'belge';
      let fileName = `${base}.${result.extension}`;
      let counter = 2;
      while (usedNames.has(fileName.toLocaleLowerCase('tr-TR'))) {
        fileName = `${base} (${counter}).${result.extension}`;
        counter += 1;
      }
      usedNames.add(fileName.toLocaleLowerCase('tr-TR'));
      zip.file(fileName, result.bytes);
      context.setProgress(index + 1, total, null);
    }
    throwIfAborted(context.signal);
    const archive = await zip.generateAsync({ type: 'uint8array' });
    return {
      bytes: archive,
      mimeType: 'application/zip',
      fileName: `udf-${input.format}.zip`,
    };
  };
  return enqueueJob(runner, { total });
}
