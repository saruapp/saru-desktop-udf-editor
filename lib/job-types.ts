/** İş kuyruğu ortak tipleri (sunucu + istemci; Node bağımlılığı yok). */

export type JobFormat = 'udf' | 'pdf' | 'docx';

export type JobStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled';

export interface JobProgress {
  done: number;
  total: number;
  currentName: string | null;
}

export interface JobResultInfo {
  fileName: string;
  mimeType: string;
}

export interface PublicJobState {
  id: string;
  status: JobStatus;
  /** Kuyruktaki sıra (1 = sıradaki); yalnız `queued` iken > 0. */
  position: number;
  /** Önündeki queued iş sayısı. */
  ahead: number;
  progress: JobProgress;
  result: JobResultInfo | null;
  error: { message: string; status: number } | null;
  createdAt: number;
  expiresAt: number;
}

export function isTerminalStatus(status: JobStatus): boolean {
  return status === 'done' || status === 'error' || status === 'cancelled';
}

export function terminalEventName(
  status: JobStatus,
): 'done' | 'error' | 'cancelled' {
  if (status === 'done') return 'done';
  if (status === 'cancelled') return 'cancelled';
  return 'error';
}
