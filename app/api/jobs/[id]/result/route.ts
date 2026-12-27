import { getJobResult } from '@/lib/job-queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/jobs/[id]/result — tamamlanan işin dosya/ZIP baytları. */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params;
  const lookup = getJobResult(id);
  if (!lookup.ok) {
    if (lookup.reason === 'not_found') {
      return Response.json({ error: 'İş bulunamadı.' }, { status: 404 });
    }
    return Response.json(
      { error: 'İş henüz tamamlanmadı.' },
      { status: 409 },
    );
  }
  const { result } = lookup;
  return new Response(result.bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      'content-type': result.mimeType,
      'content-disposition': `attachment; filename="${result.fileName}"`,
      'content-length': String(result.bytes.byteLength),
      'cache-control': 'no-store',
    },
  });
}
