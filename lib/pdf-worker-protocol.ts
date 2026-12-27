/** Ana thread ↔ PDF→UDF Web Worker mesaj protokolü. */

export interface WorkerPdfFile {
  name: string;
  bytes: ArrayBuffer;
}

export interface WorkerConvertRequest {
  type: 'convert';
  files: WorkerPdfFile[];
  ocr: boolean;
}

export type WorkerConvertResponse =
  | { type: 'progress'; done: number; total: number; currentName: string | null }
  | { type: 'done'; fileName: string; mimeType: string; bytes: ArrayBuffer }
  | { type: 'error'; message: string };
