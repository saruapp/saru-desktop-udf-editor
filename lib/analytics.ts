'use client';

/**
 * Umami event yardımcıları (self-hosted; SPEC: docs/ANALYTICS.md).
 *
 * - `window.umami` yoksa sessiz no-op; hata fırlatmaz.
 * - Prop whitelist: kullanıcı/belge/dava verisi (PII) asla gönderilmez.
 */

export type AnalyticsValue = string | number | boolean;
export type AnalyticsProps = Record<string, AnalyticsValue>;

const ALLOWED_PROPS = new Set([
  'format',
  'batch',
  'stage',
  'type',
  'code',
  'mode',
  'source',
]);

interface UmamiGlobal {
  track?: (event: string, data?: Record<string, AnalyticsValue>) => void;
}

declare global {
  interface Window {
    umami?: UmamiGlobal;
  }
}

export function track(name: string, props?: AnalyticsProps): void {
  if (typeof window === 'undefined' || !name) return;
  try {
    const umami = window.umami;
    if (!umami || typeof umami.track !== 'function') return;
    if (!props) {
      umami.track(name);
      return;
    }
    const safe: Record<string, AnalyticsValue> = {};
    for (const [key, value] of Object.entries(props)) {
      if (ALLOWED_PROPS.has(key) && value !== undefined) safe[key] = value;
    }
    if (Object.keys(safe).length > 0) umami.track(name, safe);
    else umami.track(name);
  } catch {
    /* analytics hatası kullanıcı akışını bozmaz */
  }
}

/** Editör indirme düğmeleri (paket içi butonlar) için tıklama yakalama. */
export function trackEditorButtonClick(target: EventTarget | null): void {
  if (!(target instanceof Element)) return;
  const button = target.closest('button');
  const text = button?.textContent ?? '';
  if (text.includes('PDF indir')) track('pdf-print');
  else if (text.includes('DOCX indir')) track('docx-download', { format: 'docx' });
  else if (text.includes('UDF indir')) track('udf-export', { format: 'udf' });
}
