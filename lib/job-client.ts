'use client';

import {
  isTerminalStatus,
  type JobFormat,
  type PublicJobState,
} from './job-types';

/** İş kuyruğu istemci yardımcıları (POST /api/jobs + SSE + result indirme). */

export interface CreateJobBody {
  format: JobFormat;
  html?: string;
  udf?: string;
  title?: string;
  margins?: { top?: number; right?: number; bottom?: number; left?: number };
  items?: Array<{ name: string; udf: string }>;
}

async function errorMessageFrom(response: Response, fallback: string): Promise<string> {
  const detail = (await response.json().catch(() => ({}))) as { error?: string };
  return detail.error ?? fallback;
}

export async function createJob(body: CreateJobBody): Promise<string> {
  const response = await fetch('/api/jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(await errorMessageFrom(response, 'Dönüştürme başlatılamadı.'));
  }
  const data = (await response.json()) as { jobId?: string };
  if (!data.jobId) throw new Error('Dönüştürme başlatılamadı.');
  return data.jobId;
}

export interface WatchJobHandlers {
  onState: (state: PublicJobState) => void;
  onTerminal: (state: PublicJobState) => void;
  onFailed?: (message: string) => void;
}

/**
 * İş durumunu SSE (`/api/jobs/[id]/events`) üzerinden dinler.
 *
 * Terminal olayında (`done`/`error`/`cancelled`) bağlantı kapatılır ve
 * `onTerminal` bir kez çağrılır. `EventSource` yoksa kısa aralıklı polling'e
 * düşer. Dönen fonksiyon dinlemeyi iptal eder.
 */
export function watchJob(jobId: string, handlers: WatchJobHandlers): () => void {
  let finished = false;
  let stopImpl: () => void = () => undefined;

  const finish = (state: PublicJobState) => {
    if (finished) return;
    finished = true;
    stopImpl();
    handlers.onTerminal(state);
  };
  const fail = (message: string) => {
    if (finished) return;
    finished = true;
    stopImpl();
    handlers.onFailed?.(message);
  };

  if (typeof EventSource === 'undefined') {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    const poll = async () => {
      if (cancelled || finished) return;
      try {
        const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
          cache: 'no-store',
        });
        if (response.status === 404) {
          fail('İş bulunamadı.');
          return;
        }
        if (response.ok) {
          const state = (await response.json()) as PublicJobState;
          if (isTerminalStatus(state.status)) {
            finish(state);
            return;
          }
          handlers.onState(state);
        }
      } catch {
        /* geçici ağ hatası: tekrar dene */
      }
      if (!cancelled && !finished) timer = setTimeout(() => void poll(), 500);
    };
    void poll();
    stopImpl = () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    return stopImpl;
  }

  const source = new EventSource(
    `/api/jobs/${encodeURIComponent(jobId)}/events`,
  );
  stopImpl = () => source.close();

  source.addEventListener('state', (event) => {
    if (finished || !(event instanceof MessageEvent)) return;
    try {
      const state = JSON.parse(event.data as string) as PublicJobState;
      if (isTerminalStatus(state.status)) finish(state);
      else handlers.onState(state);
    } catch {
      /* geçersiz veri */
    }
  });

  for (const kind of ['done', 'error', 'cancelled'] as const) {
    source.addEventListener(kind, (event) => {
      if (finished || !(event instanceof MessageEvent)) return;
      try {
        const state = JSON.parse(event.data as string) as PublicJobState;
        finish(state);
      } catch {
        /* geçersiz veri */
      }
    });
  }

  source.addEventListener('error', (event) => {
    if (finished) return;
    // Sunucudan gelen `event: error` bir MessageEvent'tir; ağ hatası düz Event.
    if (event instanceof MessageEvent) {
      try {
        finish(JSON.parse(event.data as string) as PublicJobState);
      } catch {
        /* geçersiz veri */
      }
      return;
    }
    // Bağlantı koptu: EventSource yeniden bağlanır; iş yoksa hata ile bitir.
    void fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (finished) return;
        if (response.status === 404) {
          fail('İş bulunamadı.');
          return;
        }
        if (response.ok) {
          const state = (await response.json()) as PublicJobState;
          if (isTerminalStatus(state.status)) finish(state);
          else handlers.onState(state);
        }
      })
      .catch(() => undefined);
  });

  return () => {
    finished = true;
    source.close();
  };
}

export async function fetchJobResult(jobId: string): Promise<Blob> {
  const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/result`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(await errorMessageFrom(response, 'Sonuç indirilemedi.'));
  }
  return response.blob();
}

export async function cancelJob(jobId: string): Promise<PublicJobState> {
  const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await errorMessageFrom(response, 'İş iptal edilemedi.'));
  }
  return (await response.json()) as PublicJobState;
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
