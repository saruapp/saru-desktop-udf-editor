import { udfToHtml } from 'js-udf-tools/browser';
import { marginsFromDocumentHtml, bodyOfDocument } from 'udf-editor/udf-html';
import { isRateLimited, tooManyRequests } from '@/lib/rate-limit';

const MAX_BYTES = 10 * 1024 * 1024;

/** POST /api/udf/parse — .udf baytları → düzenlenebilir gövde + marjlar. */
export async function POST(request: Request): Promise<Response> {
  if (isRateLimited(request)) return tooManyRequests();

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
    return Response.json(
      { error: 'Dosya boş veya 10 MB sınırını aşıyor.' },
      { status: 400 },
    );
  }

  try {
    const html = await udfToHtml(new Uint8Array(buffer));
    return Response.json({
      html: bodyOfDocument(html),
      margins: marginsFromDocumentHtml(html),
    });
  } catch {
    return Response.json(
      { error: 'Geçerli bir UDF dosyası değil.' },
      { status: 400 },
    );
  }
}
