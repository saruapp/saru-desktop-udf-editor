'use client';

import { useEffect, useRef } from 'react';
import { isDesktopApp } from '@/lib/desktop';
import { useConsent } from './ConsentProvider';

const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
const ADSENSE_SLOT = process.env.NEXT_PUBLIC_ADSENSE_SLOT;
const ADSENSE_SLOT_RIGHT =
  process.env.NEXT_PUBLIC_ADSENSE_SLOT_RIGHT ?? ADSENSE_SLOT;

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export interface AdsenseSlotProps {
  /** Ray tarafı: sağ şerit `NEXT_PUBLIC_ADSENSE_SLOT_RIGHT` (yoksa sol slot). */
  side?: 'left' | 'right';
}

/**
 * Dikey reklam alanı: Google AdSense.
 *
 * - Ray genişliği 170px → `data-ad-format="vertical"`.
 * - Yuva CSS'te sabit rezerve edilir (`.ad-rail .ad-slot { min-height: 600px }`)
 *   — reklam geç yüklenirse CLS oluşmaz.
 * - **Onay kapısı:** `saru:consent === 'granted'` değilse (veya yayın kimliği
 *   yoksa) reklam yüklenmez; yeri boş ve görünmez kalır. AdSense script'i
 *   yalnız onaydan sonra `ConsentProvider` tarafından eklenir. CMP modunda
 *   (`NEXT_PUBLIC_ADSENSE_CMP_SCRIPT`) onayı CMP yönetir.
 * - `<ins>` viewport'a yaklaşınca (IntersectionObserver, 400px rootMargin)
 *   `push({})` çağrılır.
 *
 * Reklam yokken alan yazısız ve çerçevesizdir (`.ad-slot-empty`); adblock/boş
 * durumda düzen bozulmaz.
 */
export function AdsenseSlot({ side = 'left' }: AdsenseSlotProps) {
  const insRef = useRef<HTMLElement | null>(null);
  const { consent, ready, cmpManaged } = useConsent();
  const allowed =
    !isDesktopApp() &&
    Boolean(ADSENSE_CLIENT) &&
    (cmpManaged || (ready && consent === 'granted'));

  useEffect(() => {
    if (!allowed) return;
    const node = insRef.current;
    let pushed = false;

    const push = () => {
      if (pushed) return;
      pushed = true;
      const run = () => {
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch {
          // AdSense yüklenmediyse sessiz geç.
        }
      };
      const idle = (
        window as unknown as {
          requestIdleCallback?: (
            callback: () => void,
            options?: { timeout: number },
          ) => number;
        }
      ).requestIdleCallback;
      if (typeof idle === 'function') idle(run, { timeout: 1500 });
      else run();
    };

    if (typeof IntersectionObserver !== 'undefined' && node) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            push();
            observer.disconnect();
          }
        },
        { rootMargin: '400px 0px' },
      );
      observer.observe(node);
      return () => observer.disconnect();
    }
    push();
    return undefined;
  }, [allowed]);

  if (!allowed) {
    return <div className="ad-slot ad-slot-empty" aria-hidden="true" />;
  }

  const slot = side === 'right' ? ADSENSE_SLOT_RIGHT : ADSENSE_SLOT;

  return (
    <ins
      ref={(node) => {
        insRef.current = node;
      }}
      className="adsbygoogle ad-slot"
      style={{ display: 'block' }}
      data-ad-client={ADSENSE_CLIENT}
      data-ad-slot={slot}
      data-ad-format="vertical"
    />
  );
}
