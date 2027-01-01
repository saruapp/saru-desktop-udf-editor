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
  /** Ön uyarı (PDF.js worker kurulumu) başarılı; bundan sonraki hatalar belge hatasıdır. */
  | { type: 'ready' }
  /** PDF.js worker kurulamadı (başlatma/kurulum hatası) → ana-thread fallback. */
  | { type: 'setup-error'; message: string }
  | { type: 'progress'; done: number; total: number; currentName: string | null }
  | { type: 'done'; fileName: string; mimeType: string; bytes: ArrayBuffer }
  | { type: 'error'; message: string };
