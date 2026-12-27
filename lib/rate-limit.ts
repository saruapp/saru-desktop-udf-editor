/** IP başına basit sabit pencere hız limiti (kimliksiz uçlar için). */
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;

const hits = new Map<string, { count: number; resetAt: number }>();

export function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || 'local';
}

/** Limit aşıldıysa `true`. */
export function isRateLimited(request: Request): boolean {
  const key = clientKey(request);
  const now = Date.now();
  const current = hits.get(key);
  if (!current || current.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  current.count += 1;
  return current.count > MAX_REQUESTS;
}

export function tooManyRequests(): Response {
  return new Response(
    JSON.stringify({ error: 'Çok fazla istek. Lütfen bir dakika sonra deneyin.' }),
    { status: 429, headers: { 'content-type': 'application/json' } },
  );
}
