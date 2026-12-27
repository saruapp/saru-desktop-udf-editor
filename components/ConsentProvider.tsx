'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  CONSENT_KEY,
  ensureAdsenseScript,
  readConsent,
  writeConsent,
  type ConsentValue,
} from '@/lib/consent';
import { track } from '@/lib/analytics';
import { isDesktopApp } from '@/lib/desktop';
import { ConsentBanner } from './ConsentBanner';

const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
const ADSENSE_NPA = process.env.NEXT_PUBLIC_ADSENSE_NPA === '1';
const CMP_MANAGED = Boolean(process.env.NEXT_PUBLIC_ADSENSE_CMP_SCRIPT);

interface ConsentContextValue {
  consent: ConsentValue;
  ready: boolean;
  cmpManaged: boolean;
  preferencesOpen: boolean;
  accept: () => void;
  deny: () => void;
  openPreferences: () => void;
  closePreferences: () => void;
  savePreference: (value: 'granted' | 'denied') => void;
}

const ConsentContext = createContext<ConsentContextValue | null>(null);

export function useConsent(): ConsentContextValue {
  const context = useContext(ConsentContext);
  if (!context) {
    throw new Error('useConsent, ConsentProvider içinde kullanılmalıdır.');
  }
  return context;
}

/**
 * Çerez/reklam onayı sağlayıcısı.
 *
 * - `saru:consent` localStorage: `granted` | `denied` | yok.
 * - AdSense script'i yalnız `granted` ise dinamik olarak eklenir (CMP modu
 *   hariç: `NEXT_PUBLIC_ADSENSE_CMP_SCRIPT` varsa onayı Google CMP yönetir).
 * - İlk karar banner'dan verilir; footer/KVKK'daki "Çerez tercihleri" modalı
 *   değişiklikte sayfayı yeniler (reklam script'i/DOM temizlenir).
 * - Masaüstü uygulamasında reklam/AdSense yoktur: banner, "Çerez tercihleri"
 *   düğmesi ve AdSense script'i hiç gösterilmez/yüklenmez.
 */
export function ConsentProvider({ children }: { children: ReactNode }) {
  const [consent, setConsentState] = useState<ConsentValue>(null);
  const [ready, setReady] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const desktop = isDesktopApp();

  useEffect(() => {
    setConsentState(readConsent());
    setReady(true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === CONSENT_KEY) setConsentState(readConsent());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (CMP_MANAGED || isDesktopApp()) return;
    if (consent === 'granted' && ADSENSE_CLIENT) {
      ensureAdsenseScript(ADSENSE_CLIENT, ADSENSE_NPA);
    }
  }, [consent]);

  const accept = useCallback(() => {
    writeConsent('granted');
    setConsentState('granted');
    track('consent-accept');
  }, []);

  const deny = useCallback(() => {
    writeConsent('denied');
    setConsentState('denied');
    track('consent-deny');
  }, []);

  const savePreference = useCallback((value: 'granted' | 'denied') => {
    const previous = readConsent();
    writeConsent(value);
    if (previous !== value) {
      track(value === 'granted' ? 'consent-accept' : 'consent-deny');
    }
    if (previous !== null && previous !== value) {
      window.location.reload();
      return;
    }
    setConsentState(value);
    setPreferencesOpen(false);
  }, []);

  const openPreferences = useCallback(() => setPreferencesOpen(true), []);
  const closePreferences = useCallback(() => setPreferencesOpen(false), []);

  const value = useMemo<ConsentContextValue>(
    () => ({
      consent,
      ready,
      cmpManaged: CMP_MANAGED,
      preferencesOpen,
      accept,
      deny,
      openPreferences,
      closePreferences,
      savePreference,
    }),
    [
      consent,
      ready,
      preferencesOpen,
      accept,
      deny,
      openPreferences,
      closePreferences,
      savePreference,
    ],
  );

  const showBanner =
    !desktop && !CMP_MANAGED && ready && consent === null && !preferencesOpen;

  return (
    <ConsentContext.Provider value={value}>
      {children}
      {showBanner && (
        <ConsentBanner mode="banner" onAccept={accept} onDeny={deny} />
      )}
      {!desktop && !CMP_MANAGED && preferencesOpen && (
        <ConsentBanner
          mode="preferences"
          consent={consent}
          onAccept={() => savePreference('granted')}
          onDeny={() => savePreference('denied')}
          onClose={closePreferences}
        />
      )}
    </ConsentContext.Provider>
  );
}

/** Footer / KVKK sayfası için "Çerez tercihleri" düğmesi. */
export function ConsentPreferencesButton({
  className = 'footer-link-button',
  children = 'Çerez tercihleri',
}: {
  className?: string;
  children?: ReactNode;
}) {
  const { cmpManaged, openPreferences } = useConsent();
  if (cmpManaged || isDesktopApp()) return null;
  return (
    <button type="button" className={className} onClick={openPreferences}>
      {children}
    </button>
  );
}
