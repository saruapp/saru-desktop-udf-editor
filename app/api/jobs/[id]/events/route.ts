import { getJobPublic, subscribeJob } from '@/lib/job-queue';
import { isTerminalStatus, terminalEventName } from '@/lib/job-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const HEARTBEAT_MS = 15_000;

/** GET /api/jobs/[id]/events — iş durumu/ilerleme SSE akışı. */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params;
  const initial = getJobPublic(id);
  if (!initial) {
    return Response.json({ error: 'İş bulunamadı.' }, { status: 404 });
  }

  const encoder = new TextEncoder();
  let cleanup: () => void = () => undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let unsubscribe: (() => void) | null = null;
      let heartbeat: ReturnType<typeof setInterval> | null = null;

      const finish = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        unsubscribe?.();
        try {
          controller.close();
        } catch {
          /* akış zaten kapalı */
        }
      };
      cleanup = finish;

      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          finish();
        }
      };

      const current = getJobPublic(id) ?? initial;
      send('state', current);
      if (isTerminalStatus(current.status)) {
        send(terminalEventName(current.status), current);
        finish();
        return;
      }

      unsubscribe = subscribeJob(id, (event) => {
        if (event.type === 'state') {
          send('state', event.state);
          return;
        }
        send(event.type, event.state);
        finish();
      });

      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(': ping\n\n'));
        } catch {
          finish();
        }
      }, HEARTBEAT_MS);
      heartbeat.unref?.();

      // Abonelikten hemen önce terminal olmuşsa (teorik yarış) kapat.
      const afterSubscribe = getJobPublic(id);
      if (afterSubscribe && isTerminalStatus(afterSubscribe.status)) {
        send(terminalEventName(afterSubscribe.status), afterSubscribe);
        finish();
      }
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
