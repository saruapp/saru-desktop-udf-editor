'use client';

import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import type { ConsentValue } from '@/lib/consent';

export interface ConsentDialogProps {
  mode: 'banner' | 'preferences';
  consent?: ConsentValue;
  onAccept: () => void;
  onDeny: () => void;
  onClose?: () => void;
}

/**
 * Çerez onayı: ilk ziyarette alt bildirim (banner), footer/KVKK'daki
 * "Çerez tercihleri" ile tercih modalı. Tema token'ları (açık/koyu) kullanılır.
 */
export function ConsentBanner({
  mode,
  consent,
  onAccept,
  onDeny,
  onClose,
}: ConsentDialogProps) {
  const titleId = useId();
  const textId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (mode !== 'preferences') return;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onClose]);

  const actions = (
    <div className="consent-actions">
      <button
        type="button"
        className="udf-btn"
        onClick={onDeny}
        aria-pressed={mode === 'preferences' ? consent === 'denied' : undefined}
      >
        Yalnızca gerekli
      </button>
      <button
        type="button"
        className="udf-btn udf-btn-primary"
        onClick={onAccept}
        aria-pressed={mode === 'preferences' ? consent === 'granted' : undefined}
      >
        Kabul Et
      </button>
      {mode === 'preferences' && onClose && (
        <button type="button" className="udf-btn" onClick={onClose}>
          Kapat
        </button>
      )}
    </div>
  );

  if (mode === 'banner') {
    return (
      <section
        className="consent-banner"
        role="region"
        aria-label="Çerez onayı"
        aria-describedby={textId}
      >
        <div className="consent-banner-text">
          <p id={textId} className="consent-text">
            Bu sitede ücretsiz hizmet için Google AdSense reklamları gösterilir.
            Reklam çerezleri yalnızca onay verirseniz çalışır; “Yalnızca
            gerekli” seçerseniz reklam yüklenmez ve siteyi kullanmaya devam
            edebilirsiniz. Ayrıntılar:{' '}
            <Link href="/kvkk" className="consent-link">
              KVKK Aydınlatma Metni
            </Link>
            .
          </p>
        </div>
        {actions}
      </section>
    );
  }

  return (
    <div className="consent-modal-backdrop">
      <div
        ref={dialogRef}
        className="consent-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        tabIndex={-1}
      >
        <h2 id={titleId} className="consent-modal-title">
          Çerez Tercihleri
        </h2>
        <p id={textId} className="consent-text">
          Reklam çerezleri durumu:{' '}
          <strong>
            {consent === 'granted'
              ? 'Kabul edildi'
              : consent === 'denied'
                ? 'Reddedildi (yalnızca gerekli)'
                : 'Henüz seçim yapılmadı'}
          </strong>
          . Onay vermezseniz Google AdSense script'i yüklenmez. Seçiminizi
          değiştirdiğinizde sayfa yenilenir. Metin:{' '}
          <Link href="/kvkk" className="consent-link">
            KVKK Aydınlatma Metni
          </Link>
          .
        </p>
        {actions}
      </div>
    </div>
  );
}
