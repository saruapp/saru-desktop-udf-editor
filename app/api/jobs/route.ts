import {
  enqueueBatchConversion,
  enqueueSingleConversion,
  type BatchConversionItem,
} from '@/lib/conversion-jobs';
import { batchMaxItems } from '@/lib/job-queue';
import type { JobFormat } from '@/lib/job-types';
import { isRateLimited, tooManyRequests } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_HTML = 2_000_000;
const MAX_BASE64 = 4_000_000;

interface JobRequestBody {
  format?: string;
  html?: string;
  title?: string;
  udf?: string;
  margins?: { top?: number; right?: number; bottom?: number; left?: number };
  items?: Array<{ name?: string; udf?: string }>;
}

function queueFullResponse(): Response {
  return Response.json(
    { error: 'Sunucu kuyruğu dolu. Lütfen kısa süre sonra tekrar deneyin.' },
    { status: 429 },
  );
}

/** POST /api/jobs — tek veya toplu dönüşüm işini kuyruğa ekler (202). */
export async function POST(request: Request): Promise<Response> {
  if (isRateLimited(request)) return tooManyRequests();

  let body: JobRequestBody;
  try {
    body = (await request.json()) as JobRequestBody;
  } catch {
    return Response.json({ error: 'Geçersiz JSON.' }, { status: 400 });
  }

  const isBatch = Array.isArray(body.items);
  const format = body.format ?? (isBatch ? 'pdf' : 'udf');
  if (!['udf', 'pdf', 'docx'].includes(format)) {
    return Response.json({ error: 'Geçersiz format.' }, { status: 400 });
  }

  if (isBatch) {
    const items = body.items ?? [];
    const maxItems = batchMaxItems();
    if (items.length === 0 || items.length > maxItems) {
      return Response.json(
        { error: `1–${maxItems} arasında belge gönderin.` },
        { status: 400 },
      );
    }
    const parsed: BatchConversionItem[] = [];
    for (const item of items) {
      if (
        !item ||
        typeof item.udf !== 'string' ||
        item.udf.length === 0 ||
        item.udf.length > MAX_BASE64
      ) {
        return Response.json(
          { error: `Geçersiz dosya: ${typeof item?.name === 'string' ? item.name : 'belge'}` },
          { status: 400 },
        );
      }
      parsed.push({
        name: typeof item.name === 'string' && item.name ? item.name : 'belge.udf',
        udf: Uint8Array.from(Buffer.from(item.udf, 'base64')),
      });
    }
    const queued = enqueueBatchConversion({
      format: format as JobFormat,
      items: parsed,
    });
    if (!queued.ok) return queueFullResponse();
    return Response.json({ jobId: queued.job.id }, { status: 202 });
  }

  const hasUdf = Boolean(body.udf);
  if (
    hasUdf &&
    (typeof body.udf !== 'string' ||
      body.udf.length > MAX_BASE64 ||
      body.udf.length === 0)
  ) {
    return Response.json(
      { error: 'Belge çok büyük (4 MB sınırı).' },
      { status: 400 },
    );
  }
  if (
    !hasUdf &&
    (!body.html || typeof body.html !== 'string' || body.html.length > MAX_HTML)
  ) {
    return Response.json(
      { error: 'Belge içeriği boş veya çok büyük (2 MB sınırı).' },
      { status: 400 },
    );
  }

  const queued = enqueueSingleConversion({
    format: format as JobFormat,
    ...(hasUdf
      ? { udf: Uint8Array.from(Buffer.from(body.udf!, 'base64')) }
      : { html: body.html! }),
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.margins
      ? {
          margins: {
            top: Number(body.margins.top) || 0,
            right: Number(body.margins.right) || 0,
            bottom: Number(body.margins.bottom) || 0,
            left: Number(body.margins.left) || 0,
          },
        }
      : {}),
  });
  if (!queued.ok) return queueFullResponse();
  return Response.json({ jobId: queued.job.id }, { status: 202 });
}
