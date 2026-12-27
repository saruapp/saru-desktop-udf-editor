import {
  DOCUMENT_SPACING,
  htmlToUdfBytes,
  udfToHtml,
  wrapA4Html,
} from 'js-udf-tools/browser';
import { renderHtmlToDocx } from 'js-udf-tools/docx';
import { PdfUnavailableError, renderPdf } from '@/lib/pdf';

export class ConversionError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export interface ConvertMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ConvertInput {
  format: 'udf' | 'pdf' | 'docx';
  /** Düzenlenebilir gövde HTML'i. */
  html?: string;
  /** Kaynak UDF baytları (varsa HTML yerine kullanılır). */
  udf?: Uint8Array;
  title?: string;
  /** Kenar boşlukları (cm) — editörde seçilen değerler korunur. */
  margins?: ConvertMargins;
}

export interface ConvertOutput {
  bytes: Uint8Array;
  mimeType: string;
  extension: string;
}

const MIME: Record<
  ConvertInput['format'],
  { mimeType: string; extension: string }
> = {
  udf: { mimeType: 'application/udf', extension: 'udf' },
  pdf: { mimeType: 'application/pdf', extension: 'pdf' },
  docx: {
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
  },
};

/**
 * Tek belge dönüştürme.
 *
 * `udf` girdisi varsa önce HTML'e çevrilir (UDF→PDF/DOCX); `html` girdisi
 * varsa doğrudan hedef formata üretilir (HTML→UDF/PDF/DOCX).
 *
 * Dönüşümlerin hepsi `js-udf-tools`'tadır (`/browser` + `/docx`); uygulama
 * yalnız PDF motorunu (Chromium) sağlar.
 */
export async function convertDocument(
  input: ConvertInput,
  signal?: AbortSignal,
): Promise<ConvertOutput> {
  if (signal?.aborted) throw new Error('Dönüştürme iptal edildi.');
  if (!input.html?.trim() && !input.udf?.length) {
    throw new ConversionError('Dönüştürülecek içerik boş.');
  }

  const sourceHtml = input.udf?.length
    ? await udfToHtml(input.udf)
    : wrapA4Html(input.html!, {
        ...(input.margins ? { margins: input.margins } : {}),
        ...DOCUMENT_SPACING,
      });
  if (signal?.aborted) throw new Error('Dönüştürme iptal edildi.');

  const marginsOption = input.margins ? { margins: input.margins } : {};

  switch (input.format) {
    case 'udf': {
      const bytes = input.udf?.length
        ? input.udf
        : await htmlToUdfBytes(sourceHtml, marginsOption);
      return { bytes, ...MIME.udf };
    }
    case 'pdf': {
      try {
        const bytes = await renderPdf(sourceHtml, signal);
        return { bytes: new Uint8Array(bytes), ...MIME.pdf };
      } catch (error) {
        if (signal?.aborted) throw new Error('Dönüştürme iptal edildi.');
        if (error instanceof PdfUnavailableError) {
          throw new ConversionError(error.message, 501);
        }
        throw new ConversionError(
          process.env.NODE_ENV === 'production'
            ? 'PDF oluşturulamadı.'
            : `PDF oluşturulamadı: ${(error as Error).message}`,
          500,
        );
      }
    }
    case 'docx': {
      try {
        const bytes = await renderHtmlToDocx(sourceHtml, {
          ...marginsOption,
          ...(input.title ? { title: input.title } : {}),
        });
        return { bytes, ...MIME.docx };
      } catch (error) {
        if (signal?.aborted) throw new Error('Dönüştürme iptal edildi.');
        throw new ConversionError(
          process.env.NODE_ENV === 'production'
            ? 'DOCX oluşturulamadı.'
            : `DOCX oluşturulamadı: ${(error as Error).message}`,
          500,
        );
      }
    }
    default:
      throw new ConversionError('Geçersiz format.');
  }
}
