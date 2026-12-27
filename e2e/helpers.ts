import { randomUUID } from 'node:crypto';
import {
  expect,
  type APIRequestContext,
  type APIResponse,
} from '@playwright/test';

/** Her test isteği için ayrı istemci IP'si (yerel hız limiti havuzu paylaşılmasın). */
export function clientIp(): string {
  const n = Number.parseInt(randomUUID().replace(/-/g, '').slice(0, 8), 16);
  return `10.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
}

export interface JobState {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled';
  position: number;
  ahead: number;
  progress: { done: number; total: number; currentName: string | null };
  result?: { fileName: string; mimeType: string } | null;
  error?: { message: string; status: number } | null;
}

export async function createJob(
  request: APIRequestContext,
  data: Record<string, unknown>,
): Promise<string> {
  const response = await request.post('/api/jobs', {
    data,
    headers: { 'x-forwarded-for': clientIp() },
  });
  expect(response.status()).toBe(202);
  const payload = (await response.json()) as { jobId?: string };
  expect(typeof payload.jobId).toBe('string');
  return payload.jobId!;
}

export async function getJob(
  request: APIRequestContext,
  jobId: string,
): Promise<JobState> {
  const response = await request.get(`/api/jobs/${jobId}`);
  expect(response.status()).toBe(200);
  return (await response.json()) as JobState;
}

export async function waitForJob(
  request: APIRequestContext,
  jobId: string,
  timeoutMs = 90_000,
): Promise<JobState> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await getJob(request, jobId);
    if (['done', 'error', 'cancelled'].includes(state.status)) return state;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`İş zaman aşımı: ${jobId}`);
}

/** Eski senkron uçların yerine iş kuyruğu: /api/jobs → bekle → /result. */
export async function convertApi(
  request: APIRequestContext,
  data: Record<string, unknown>,
): Promise<APIResponse> {
  const jobId = await createJob(request, data);
  const state = await waitForJob(request, jobId);
  expect(state.status).toBe('done');
  const result = await request.get(`/api/jobs/${jobId}/result`);
  expect(result.status()).toBe(200);
  return result;
}

export async function makeUdfBase64(
  request: APIRequestContext,
  html = '<p>Yavaş dönüşüm</p>',
): Promise<string> {
  const response = await convertApi(request, { format: 'udf', html });
  return Buffer.from(await response.body()).toString('base64');
}

/** Chromium'da ölçülebilir süre harcayan büyük HTML (PDF render'ı yavaşlatır). */
function heavyHtml(targetBytes = 700 * 1024): string {
  const paragraph = `<p>${'Arabuluculuk tutanak metni, taraflar ve görüşme kayıtları. '.repeat(16)}</p>`;
  const count = Math.max(1, Math.floor(targetBytes / paragraph.length));
  return paragraph.repeat(count);
}

/**
 * Kuyruğu mesgul eden uzun süreli PDF batch işi başlatır ve `running`
 * olduğunu doğruladıktan sonra job id'sini döner.
 */
export async function startBlockerJob(
  request: APIRequestContext,
  itemsCount = 4,
): Promise<string> {
  const udf = await makeUdfBase64(request, heavyHtml());
  const jobId = await createJob(request, {
    format: 'pdf',
    items: Array.from({ length: itemsCount }, (_, index) => ({
      name: `blok-${index + 1}.udf`,
      udf,
    })),
  });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const state = await getJob(request, jobId);
    if (state.status === 'running') return jobId;
    if (state.status !== 'queued') {
      throw new Error(`Blocker işi beklenen duruma gelmedi: ${state.status}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Blocker işi çalışmaya başlamadı.');
}
