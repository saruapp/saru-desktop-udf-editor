'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelJob,
  createJob,
  fetchJobResult,
  watchJob,
  type CreateJobBody,
} from './job-client';
import type { JobStatus, PublicJobState } from './job-types';

export type OverlayStage = JobStatus;

export interface OverlayProgress {
  done: number;
  total: number;
  currentName: string | null;
}

export interface ConversionOverlayState {
  stage: OverlayStage;
  progress: OverlayProgress;
  position?: number;
  ahead?: number;
  message?: string | null;
  ocr?: boolean;
  canCancel?: boolean;
  jobId?: string | null;
}

export interface BrowserProgress {
  done: number;
  total: number;
  currentName: string | null;
}

export interface ConversionResult {
  blob: Blob;
  fileName: string;
}

/** Tarayıcıda dönüştürme kaynağı (PDF→UDF, DOCX→UDF). */
export type BrowserSource = 'pdf' | 'docx';

/**
 * Sayfa kapanırken/terk edilirken aktif işi sunucuda iptal eder.
 * `keepalive` sayesinde tarayıcı sekmesi kapansa bile DELETE isteği tamamlanır.
 */
function cancelJobOnLeave(jobId: string): void {
  try {
    void fetch(`/api/jobs/${encodeURIComponent(jobId)}?force=1`, {
      method: 'DELETE',
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* ağ ortamı yoksa yapılacak bir şey yok */
  }
}

function stateToOverlay(state: PublicJobState): ConversionOverlayState {
  return {
    stage: state.status,
    progress: state.progress,
    position: state.position,
    ahead: state.ahead,
    message:
      state.status === 'error'
        ? (state.error?.message ?? 'Dönüştürme başarısız.')
        : null,
    canCancel: state.status === 'queued',
    jobId: state.id,
  };
}

/**
 * Dönüştürme işlerini çalıştırır ve kilitli bekleme overlay durumunu yönetir.
 *
 * - `runServer`: `POST /api/jobs` + SSE; kuyrukta sıra/ilerleme, iptal, sonuç.
 * - `runClient`: PDF→UDF Web Worker (worker yoksa ana thread fallback) veya
 *   DOCX→UDF tarayıcıda (`js-udf-tools/docx-read`).
 * - Aktif iş boyunca `beforeunload` uyarısı eklenir.
 */
export function useJobConversion() {
  const [overlay, setOverlay] = useState<ConversionOverlayState | null>(null);
  const overlayRef = useRef<ConversionOverlayState | null>(null);
  /** `cancel()` iş kimliğini state efektini beklemeden okur (tıklama erken gelebilir). */
  const jobIdRef = useRef<string | null>(null);
  const stopWatcherRef = useRef<(() => void) | null>(null);
  const leaveCancelJobRef = useRef<string | null>(null);
  const leaveRequestedRef = useRef(false);

  useEffect(() => {
    overlayRef.current = overlay;
  }, [overlay]);

  /** Aktif iş varken sayfadan ayrılma/unmount: sunucudaki işi iptal et. */
  const cancelOnLeave = useCallback(() => {
    const current = overlayRef.current;
    if (
      !current ||
      (current.stage !== 'queued' && current.stage !== 'running')
    ) {
      return;
    }
    leaveRequestedRef.current = true;
    stopWatcherRef.current?.();
    stopWatcherRef.current = null;
    const jobId = current.jobId;
    if (!jobId || leaveCancelJobRef.current === jobId) return;
    leaveCancelJobRef.current = jobId;
    cancelJobOnLeave(jobId);
  }, []);

  const active =
    overlay !== null &&
    (overlay.stage === 'queued' || overlay.stage === 'running');

  useEffect(() => {
    if (!active) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    // beforeunload yalnızca uyarıdır; kullanıcı yine de ayrılırsa pagehide
    // gerçekleşir ve iş burada iptal edilir.
    const onPageHide = () => cancelOnLeave();
    window.addEventListener('beforeunload', handler);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('beforeunload', handler);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [active, cancelOnLeave]);

  useEffect(
    () => () => {
      cancelOnLeave();
      stopWatcherRef.current?.();
      stopWatcherRef.current = null;
    },
    [cancelOnLeave],
  );

  const runServer = useCallback(
    async (body: CreateJobBody): Promise<ConversionResult> => {
      const total = body.items?.length ?? 1;
      leaveRequestedRef.current = false;
      leaveCancelJobRef.current = null;
      jobIdRef.current = null;
      setOverlay({
        stage: 'queued',
        progress: { done: 0, total, currentName: null },
        position: 1,
        ahead: 0,
        canCancel: false,
        jobId: null,
      });
      let jobId: string | null = null;
      try {
        jobId = await createJob(body);
        const currentJobId = jobId;
        jobIdRef.current = currentJobId;
        if (leaveRequestedRef.current) {
          leaveCancelJobRef.current = currentJobId;
          cancelJobOnLeave(currentJobId);
          throw new Error('Dönüştürme iptal edildi.');
        }
        setOverlay((previous) =>
          previous ? { ...previous, jobId: currentJobId } : previous,
        );
        const terminal = await new Promise<PublicJobState>((resolve, reject) => {
          stopWatcherRef.current = watchJob(currentJobId, {
            onState: (state) => {
              setOverlay(stateToOverlay(state));
            },
            onTerminal: (state) => {
              stopWatcherRef.current = null;
              resolve(state);
            },
            onFailed: (message) => {
              stopWatcherRef.current = null;
              reject(new Error(message));
            },
          });
        });
        if (terminal.status === 'cancelled') {
          setOverlay(stateToOverlay(terminal));
          throw new Error('Dönüştürme iptal edildi.');
        }
        if (terminal.status === 'error') {
          setOverlay(stateToOverlay(terminal));
          throw new Error(terminal.error?.message ?? 'Dönüştürme başarısız.');
        }
        const blob = await fetchJobResult(currentJobId);
        setOverlay(stateToOverlay(terminal));
        return { blob, fileName: terminal.result?.fileName ?? 'belge' };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Dönüştürme başarısız.';
        setOverlay((previous) => {
          if (
            previous &&
            (previous.stage === 'error' ||
              previous.stage === 'cancelled' ||
              previous.stage === 'done')
          ) {
            return previous;
          }
          return {
            stage: 'error',
            progress: previous?.progress ?? {
              done: 0,
              total,
              currentName: null,
            },
            message,
            canCancel: false,
            jobId,
          };
        });
        throw error;
      }
    },
    [],
  );

  const runClient = useCallback(
    async (
      files: File[],
      ocr: boolean,
      source: BrowserSource = 'pdf',
    ): Promise<ConversionResult> => {
      leaveRequestedRef.current = false;
      leaveCancelJobRef.current = null;
      jobIdRef.current = null;
      setOverlay({
        stage: 'running',
        ocr,
        progress: {
          done: 0,
          total: files.length,
          currentName: files[0]?.name ?? null,
        },
        canCancel: false,
        jobId: null,
      });
      try {
        const onProgress = (progress: BrowserProgress) => {
          setOverlay((previous) =>
            previous
              ? { ...previous, stage: 'running', progress }
              : previous,
          );
        };
        const result =
          source === 'docx'
            ? await (await import('./docx-to-udf-client')).convertDocxInBrowser(
                files,
                onProgress,
              )
            : await (await import('./pdf-to-udf-client')).convertPdfsInBrowser(
                files,
                ocr,
                onProgress,
              );
        setOverlay({
          stage: 'done',
          ocr,
          progress: { done: files.length, total: files.length, currentName: null },
          message:
            source === 'docx'
              ? "DOCX'ler UDF'e çevrildi."
              : ocr
                ? "PDF'ler OCR ile UDF'e çevrildi."
                : "PDF'ler UDF'e çevrildi.",
          canCancel: false,
          jobId: null,
        });
        return result;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Dönüştürme başarısız.';
        setOverlay((previous) => ({
          stage: 'error',
          ocr,
          progress: previous?.progress ?? {
            done: 0,
            total: files.length,
            currentName: null,
          },
          message,
          canCancel: false,
          jobId: null,
        }));
        throw error;
      }
    },
    [],
  );

  const cancel = useCallback(async () => {
    const jobId = jobIdRef.current;
    if (!jobId) return;
    try {
      const state = await cancelJob(jobId);
      if (state.status === 'cancelled') {
        stopWatcherRef.current?.();
        stopWatcherRef.current = null;
        setOverlay(stateToOverlay(state));
      }
    } catch {
      /* çalışmaya başlamış iş iptal edilemez; SSE güncellemesini bekler */
    }
  }, []);

  const closeOverlay = useCallback(() => {
    const current = overlayRef.current;
    if (
      current &&
      (current.stage === 'queued' || current.stage === 'running')
    ) {
      return;
    }
    jobIdRef.current = null;
    setOverlay(null);
  }, []);

  return { overlay, runServer, runClient, cancel, closeOverlay };
}
