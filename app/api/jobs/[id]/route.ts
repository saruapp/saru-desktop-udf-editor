import { cancelJob, getJobPublic } from '@/lib/job-queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/jobs/[id] — güncel iş durumu (result baytları hariç). */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params;
  const job = getJobPublic(id);
  if (!job) {
    return Response.json({ error: 'İş bulunamadı.' }, { status: 404 });
  }
  return Response.json(job, {
    headers: { 'cache-control': 'no-store' },
  });
}

/** DELETE /api/jobs/[id] — kuyruktaki işi iptal eder; `?force=1` çalışanı da durdurur. */
export async function DELETE(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params;
  const force = new URL(request.url).searchParams.get('force') === '1';
  const result = cancelJob(id, { allowRunning: force });
  if (!result.ok) {
    if (result.reason === 'not_found') {
      return Response.json({ error: 'İş bulunamadı.' }, { status: 404 });
    }
    return Response.json(
      { error: 'İş zaten çalışıyor veya tamamlandı; iptal edilemez.', state: result.state },
      { status: 409 },
    );
  }
  return Response.json(result.state, {
    headers: { 'cache-control': 'no-store' },
  });
}
