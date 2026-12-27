import { randomUUID } from 'node:crypto';
import {
  isTerminalStatus,
  terminalEventName,
  type JobResultInfo,
  type JobStatus,
  type PublicJobState,
} from './job-types';

/**
 * Sunucu tarafı in-process dönüştürme kuyruğu (FIFO).
 *
 * - Eşzamanlılık: `UDF_CONVERT_CONCURRENCY` (varsayılan 1 — Raspi RAM/CPU).
 * - Kuyruk kapasitesi: `UDF_QUEUE_MAX` (varsayılan 8; doluysa yeni iş reddedilir).
 * - Terminal iş TTL'i: `UDF_JOB_TTL_MS` (varsayılan 15 dk) — süre sonunda kayıt
 *   ve sonuç baytları bellekten silinir.
 * - Test gecikmesi: `UDF_CONVERT_DELAY_MS` (varsayılan 0).
 *
 * Durum `globalThis` üzerinde tutulur; Next dev HMR'de kuyruk kaybolmaz.
 * Restart'ta kuyruk sıfırlanır (bilinçli tercih — SPEC §6.9).
 */

export interface JobResult extends JobResultInfo {
  bytes: Uint8Array;
}

export interface JobRunnerContext {
  /** İş iptal edildiğinde (kuyruktan çıkarılma veya sayfa kapanışı) tetiklenir. */
  signal: AbortSignal;
  /** İlerlemeyi günceller ve tüm SSE dinleyicilerine `state` yayınlar. */
  setProgress(done: number, total: number, currentName?: string | null): void;
}

export type JobRunner = (context: JobRunnerContext) => Promise<JobResult>;

export type JobEventType = 'state' | 'done' | 'error' | 'cancelled';

export interface JobEvent {
  type: JobEventType;
  state: PublicJobState;
}

interface InternalJob {
  id: string;
  status: JobStatus;
  done: number;
  total: number;
  currentName: string | null;
  result: JobResult | null;
  error: { message: string; status: number } | null;
  createdAt: number;
  expiresAt: number;
  run: JobRunner;
  abort: AbortController;
  finalized: boolean;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

interface QueueState {
  jobs: Map<string, InternalJob>;
  pending: string[];
  active: number;
  listeners: Map<string, Set<(event: JobEvent) => void>>;
}

type GlobalWithQueue = typeof globalThis & { __udfJobQueue?: QueueState };

function parseEnvInt(name: string, fallback: number, min: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value >= min ? value : fallback;
}

export function queueConcurrency(): number {
  return Math.max(1, parseEnvInt('UDF_CONVERT_CONCURRENCY', 1, 1));
}

export function queueMax(): number {
  return Math.max(1, parseEnvInt('UDF_QUEUE_MAX', 8, 1));
}

export function jobTtlMs(): number {
  return Math.max(1000, parseEnvInt('UDF_JOB_TTL_MS', 900_000, 1000));
}

export function conversionDelayMs(): number {
  return parseEnvInt('UDF_CONVERT_DELAY_MS', 0, 0);
}

export function batchMaxItems(): number {
  return Math.max(1, parseEnvInt('UDF_BATCH_MAX_ITEMS', 10, 1));
}

function queueState(): QueueState {
  const globalState = globalThis as GlobalWithQueue;
  if (!globalState.__udfJobQueue) {
    globalState.__udfJobQueue = {
      jobs: new Map(),
      pending: [],
      active: 0,
      listeners: new Map(),
    };
  }
  return globalState.__udfJobQueue;
}

function toPublic(job: InternalJob): PublicJobState {
  const queue = queueState();
  const pendingIndex = job.status === 'queued' ? queue.pending.indexOf(job.id) : -1;
  const position = pendingIndex >= 0 ? pendingIndex + 1 : 0;
  return {
    id: job.id,
    status: job.status,
    position,
    ahead: position > 0 ? position - 1 : 0,
    progress: {
      done: job.done,
      total: job.total,
      currentName: job.currentName,
    },
    result: job.result
      ? { fileName: job.result.fileName, mimeType: job.result.mimeType }
      : null,
    error: job.error ? { ...job.error } : null,
    createdAt: job.createdAt,
    expiresAt: job.expiresAt,
  };
}

function emit(job: InternalJob, type: JobEventType): void {
  const queue = queueState();
  const listeners = queue.listeners.get(job.id);
  if (!listeners || listeners.size === 0) {
    if (type !== 'state') queue.listeners.delete(job.id);
    return;
  }
  const event: JobEvent = { type, state: toPublic(job) };
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch {
      /* dinleyici hatası kuyruğu etkilemez */
    }
  }
  if (type !== 'state') queue.listeners.delete(job.id);
}

/** Kuyruktaki tüm işlerin sıra/önündeki bilgisi değiştiğinde güncelleme yayar. */
function broadcastQueuedPositions(): void {
  const queue = queueState();
  for (const id of queue.pending) {
    const job = queue.jobs.get(id);
    if (job && job.status === 'queued') emit(job, 'state');
  }
}

function clearCleanup(job: InternalJob): void {
  if (job.cleanupTimer) {
    clearTimeout(job.cleanupTimer);
    job.cleanupTimer = null;
  }
}

function removeJob(id: string): void {
  const queue = queueState();
  const job = queue.jobs.get(id);
  if (job) clearCleanup(job);
  queue.jobs.delete(id);
  queue.pending = queue.pending.filter((pendingId) => pendingId !== id);
  queue.listeners.delete(id);
}

function scheduleCleanup(job: InternalJob): void {
  clearCleanup(job);
  job.expiresAt = Date.now() + jobTtlMs();
  const timer = setTimeout(() => removeJob(job.id), jobTtlMs());
  timer.unref?.();
  job.cleanupTimer = timer;
}

function finalize(job: InternalJob): void {
  if (job.finalized) return;
  job.finalized = true;
  scheduleCleanup(job);
  emit(job, terminalEventName(job.status));
}

function pump(): void {
  const queue = queueState();
  while (queue.active < queueConcurrency() && queue.pending.length > 0) {
    const id = queue.pending.shift();
    if (!id) break;
    const job = queue.jobs.get(id);
    if (!job || job.status !== 'queued') continue;
    job.status = 'running';
    queue.active += 1;
    emit(job, 'state');
    broadcastQueuedPositions();
    void execute(job);
  }
}

async function execute(job: InternalJob): Promise<void> {
  const queue = queueState();
  try {
    const result = await job.run({
      signal: job.abort.signal,
      setProgress(done, total, currentName = null) {
        if (job.status !== 'running') return;
        job.done = Math.max(0, Math.min(done, total));
        job.total = Math.max(1, total);
        job.currentName = currentName;
        emit(job, 'state');
      },
    });
    if (job.status === 'cancelled') return;
    job.result = result;
    job.status = 'done';
  } catch (error) {
    if (job.status === 'cancelled') return;
    const withStatus = error as { message?: unknown; status?: unknown };
    job.status = 'error';
    job.error = {
      message:
        typeof withStatus?.message === 'string'
          ? withStatus.message
          : 'Dönüştürme başarısız.',
      status:
        typeof withStatus?.status === 'number' && withStatus.status >= 400
          ? withStatus.status
          : 500,
    };
  } finally {
    queue.active = Math.max(0, queue.active - 1);
    if (job.status !== 'cancelled') finalize(job);
    pump();
  }
}

export type EnqueueResult =
  | { ok: true; job: PublicJobState }
  | { ok: false; reason: 'queue_full' };

export function enqueueJob(
  run: JobRunner,
  options: { total?: number } = {},
): EnqueueResult {
  const queue = queueState();
  if (queue.pending.length >= queueMax()) {
    return { ok: false, reason: 'queue_full' };
  }
  const now = Date.now();
  const total = Math.max(1, options.total ?? 1);
  const job: InternalJob = {
    id: randomUUID(),
    status: 'queued',
    done: 0,
    total,
    currentName: null,
    result: null,
    error: null,
    createdAt: now,
    expiresAt: now + jobTtlMs(),
    run,
    abort: new AbortController(),
    finalized: false,
    cleanupTimer: null,
  };
  queue.jobs.set(job.id, job);
  queue.pending.push(job.id);
  emit(job, 'state');
  broadcastQueuedPositions();
  pump();
  return { ok: true, job: toPublic(job) };
}

function getLiveJob(id: string): InternalJob | null {
  const queue = queueState();
  const job = queue.jobs.get(id);
  if (!job) return null;
  if (isTerminalStatus(job.status) && job.expiresAt < Date.now()) {
    removeJob(id);
    return null;
  }
  return job;
}

export function getJobPublic(id: string): PublicJobState | null {
  const job = getLiveJob(id);
  return job ? toPublic(job) : null;
}

export type JobResultLookup =
  | { ok: true; result: JobResult }
  | { ok: false; reason: 'not_found' | 'not_ready' };

export function getJobResult(id: string): JobResultLookup {
  const job = getLiveJob(id);
  if (!job) return { ok: false, reason: 'not_found' };
  if (job.status !== 'done' || !job.result) {
    return { ok: false, reason: 'not_ready' };
  }
  return { ok: true, result: job.result };
}

export type CancelResult =
  | { ok: true; state: PublicJobState }
  | { ok: false; reason: 'not_found' }
  | { ok: false; reason: 'conflict'; state: PublicJobState };

export interface CancelOptions {
  /**
   * Sayfa kapanışı gibi terk edilen işlerde çalışan işi de iptal etmeye izin
   * verir. Normal DELETE isteği (kullanıcı iptal düğmesi) çalışan iş için 409
   * döner; `allowRunning` yalnızca güvenilir abandon çağrılarında kullanılır.
   */
  allowRunning?: boolean;
}

export function cancelJob(
  id: string,
  options: CancelOptions = {},
): CancelResult {
  const queue = queueState();
  const job = getLiveJob(id);
  if (!job) return { ok: false, reason: 'not_found' };
  if (job.status === 'queued') {
    queue.pending = queue.pending.filter((pendingId) => pendingId !== id);
    job.status = 'cancelled';
    finalize(job);
    broadcastQueuedPositions();
    return { ok: true, state: toPublic(job) };
  }
  if (job.status === 'running' && options.allowRunning) {
    job.status = 'cancelled';
    job.result = null;
    job.error = null;
    finalize(job);
    job.abort.abort();
    return { ok: true, state: toPublic(job) };
  }
  return { ok: false, reason: 'conflict', state: toPublic(job) };
}

export function subscribeJob(
  id: string,
  listener: (event: JobEvent) => void,
): () => void {
  const queue = queueState();
  let listeners = queue.listeners.get(id);
  if (!listeners) {
    listeners = new Set();
    queue.listeners.set(id, listeners);
  }
  listeners.add(listener);
  return () => {
    listeners?.delete(listener);
    if (listeners && listeners.size === 0) queue.listeners.delete(id);
  };
}
