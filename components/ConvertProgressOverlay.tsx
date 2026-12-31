'use client';

import { useEffect, useRef } from 'react';
import type { ConversionOverlayState } from '@/lib/use-job-conversion';

export interface ConvertProgressOverlayProps {
  state: ConversionOverlayState;
  onCancel?: () => void;
  onClose: () => void;
}

/**
 * Dönüştürme bekleme ekranı (kilitli modal overlay).
 *
 * Kuyruktayken sıra (`Sıra #N · Önünüzde M iş`), çalışırken dosya ilerlemesi
 * (`Dosya i/N · ad`) gösterilir; sayfa kontrolleri arka planda kilitlenir,
 * `Esc`/dış tıklama kapatmaz. İptal yalnız kuyruktayken sunulur; terminal
 * durumda "Kapat" düğmesi çıkar.
 */
export function ConvertProgressOverlay({
  state,
  onCancel,
  onClose,
}: ConvertProgressOverlayProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const terminal =
    state.stage === 'done' ||
    state.stage === 'error' ||
    state.stage === 'cancelled';

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const total = Math.max(1, state.progress.total || 1);
  const done = Math.max(0, Math.min(state.progress.done, total));
  const currentIndex = state.progress.currentName
    ? Math.min(done + 1, total)
    : Math.min(done, total);
  const percent = Math.round((done / total) * 100);

  let title = 'Dönüştürülüyor';
  if (state.stage === 'queued') title = 'Kuyrukta';
  else if (state.stage === 'done') title = 'Tamamlandı';
  else if (state.stage === 'error') title = 'Dönüştürülemedi';
  else if (state.stage === 'cancelled') title = 'İptal edildi';
  else if (state.ocr) title = 'OCR ile dönüştürülüyor';

  let detail: string | null = null;
  if (state.stage === 'queued') {
    detail = `Sıra #${state.position ?? 1} · Önünüzde ${state.ahead ?? 0} iş`;
  } else if (state.stage === 'running') {
    detail = `Dosya ${currentIndex || 1}/${total}${
      state.progress.currentName ? ` · ${state.progress.currentName}` : ''
    }`;
  }

  const message =
    state.stage === 'error'
      ? (state.message ?? 'Dönüştürme başarısız.')
      : state.stage === 'cancelled'
        ? 'Dönüştürme iptal edildi.'
        : state.stage === 'done'
          ? (state.message ?? 'Dosya indirildi.')
          : null;

  return (
    <div className="convert-overlay">
      <div
        ref={dialogRef}
        className="convert-overlay-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="convert-overlay-title"
        tabIndex={-1}
      >
        <h2 id="convert-overlay-title" className="convert-overlay-title">
          {title}
        </h2>
        {detail && <p className="convert-overlay-detail">{detail}</p>}
        {state.stage === 'queued' ? (
          <div
            className="convert-progress indeterminate"
            role="progressbar"
            aria-label="Dönüştürme ilerlemesi"
            aria-valuetext="Kuyrukta"
          >
            <div className="convert-progress-fill" />
          </div>
        ) : (
          <div
            className="convert-progress"
            role="progressbar"
            aria-label="Dönüştürme ilerlemesi"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={state.stage === 'done' ? total : done}
            aria-valuetext={`%${state.stage === 'done' ? 100 : percent}`}
          >
            <div
              className="convert-progress-fill"
              style={{ width: `${state.stage === 'done' ? 100 : percent}%` }}
            />
          </div>
        )}
        {message && <p className="convert-overlay-message">{message}</p>}
        <div className="convert-overlay-actions">
          {state.stage === 'queued' && state.jobId && onCancel && (
            <button
              type="button"
              className="udf-btn"
              onClick={onCancel}
            >
              İptal Et
            </button>
          )}
          {terminal && (
            <button
              type="button"
              className="udf-btn udf-btn-primary"
              onClick={onClose}
            >
              Kapat
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
