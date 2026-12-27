'use client';

/** Çerez/reklam rızası — localStorage anahtarı ve değerleri. */
export const CONSENT_KEY = 'saru:consent';

export type ConsentValue = 'granted' | 'denied' | null;

export function readConsent(): ConsentValue {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(CONSENT_KEY);
    if (stored === 'granted' || stored === 'denied') return stored;
  } catch {
    /* storage unavailable */
  }
  return null;
}

export function writeConsent(value: 'granted' | 'denied'): void {
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
  } catch {
    /* storage unavailable */
  }
}

const SCRIPT_ATTR = 'data-saru-adsense';

/**
 * AdSense script'ini yalnız kullanıcı onayı verdiğinde `<head>`'e ekler
 * (tek kopya, async). `NPA` açıksa kişiselleştirilmemiş reklam bayrağı
 * script'ten önce ayarlanır.
 */
export function ensureAdsenseScript(client: string, npa: boolean): void {
  if (typeof document === 'undefined' || !client) return;
  const windowWithAds = window as unknown as {
    adsbygoogle?: unknown[] & { requestNonPersonalizedAds?: number };
  };
  windowWithAds.adsbygoogle = windowWithAds.adsbygoogle || [];
  if (npa) windowWithAds.adsbygoogle.requestNonPersonalizedAds = 1;
  if (document.querySelector(`script[${SCRIPT_ATTR}]`)) return;
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  script.setAttribute(SCRIPT_ATTR, 'true');
  document.head.appendChild(script);
}
