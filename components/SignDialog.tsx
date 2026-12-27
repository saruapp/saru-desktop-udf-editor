'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import type { LocalBridgeCertificate } from 'js-udf-tools/signature';
import { DRIVER_URL, IS_LINUX_BUILD, isDesktopApp } from '@/lib/desktop';

const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:18725';
const DEFAULT_RELEASES_URL = 'https://github.com/saruapp/saru-eimza-bridge/releases';

function runtimeBridgeUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const value = (window as unknown as { saruDesktop?: { bridgeUrl?: string } }).saruDesktop
    ?.bridgeUrl;
  return typeof value === 'string' && value ? value : undefined;
}

function localBridgeUrl(): string {
  return (
    runtimeBridgeUrl() ??
    process.env.NEXT_PUBLIC_UDF_LOCAL_SIGNER_URL?.trim() ??
    DEFAULT_BRIDGE_URL
  );
}

/** Linux'ta kart sürücüsü kurulu mu? Yanıt alınamazsa kurulu sayılır. */
async function hasCardDriver(): Promise<boolean> {
  try {
    const response = await fetch(`${localBridgeUrl()}/health`);
    return ((await response.json()) as { driver?: boolean }).driver !== false;
  } catch {
    return true;
  }
}

/** Kullanıcının işletim sistemine göre GitHub Releases asset adı. */
function bridgeAssetName(userAgent: string): string {
  if (/Windows/i.test(userAgent)) return 'saru-eimza-bridge-windows-x64.exe';
  if (/Mac OS X|Macintosh/i.test(userAgent)) return 'saru-eimza-bridge-macos-x64.dmg';
  return 'saru-eimza-bridge-linux-x64.AppImage';
}

function bridgeDownloadUrl(userAgent: string): string {
  const base = (
    process.env.NEXT_PUBLIC_EIMZA_BRIDGE_RELEASES_URL?.trim() || DEFAULT_RELEASES_URL
  ).replace(/\/+$/, '');
  return `${base}/latest/download/${bridgeAssetName(userAgent)}`;
}

export interface SignDialogProps {
  udf: Uint8Array;
  onCancel: () => void;
  onSigned: (signSgn: Uint8Array) => void;
}

/**
 * USB e-imza diyaloğu (docs/E_IMZA.md).
 *
 * AKİS benzeri yerel köprü (`127.0.0.1:18725`) üzerinden bilgisayardaki
 * kart/USB token ile imzalar; PIN ve özel anahtar köprüde kalır. Tek sertifika
 * varsa kullanıcıdan ikinci bir seçim beklemeden imza akışını başlatır; köprü
 * kapalıysa veya kart takılı değilse "Yardımcıyı başlat" (saru-eimza://) ve
 * işletim sistemine uygun GitHub Releases indirme bağlantısı gösterilir.
 */
export function SignDialog({ udf, onCancel, onSigned }: SignDialogProps) {
  const [certificates, setCertificates] = useState<LocalBridgeCertificate[]>([]);
  const [certificateId, setCertificateId] = useState('');
  const [desktop] = useState(() => isDesktopApp());
  const [driverMissing, setDriverMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);
  const autoStartedRef = useRef(false);
  const [downloadUrl] = useState(() =>
    bridgeDownloadUrl(typeof navigator === 'undefined' ? '' : navigator.userAgent),
  );

  const loadCertificates = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setSignError(null);
    autoStartedRef.current = false;
    try {
      const { listLocalBridgeCertificates } = await import('js-udf-tools/signature');
      const list = await listLocalBridgeCertificates({ bridgeUrl: localBridgeUrl() });
      setDriverMissing(IS_LINUX_BUILD && list.length === 0 && !(await hasCardDriver()));
      setCertificates(list);
      setCertificateId((current) =>
        current && list.some((item) => item.id === current)
          ? current
          : (list[0]?.id ?? ''),
      );
    } catch (err) {
      setCertificates([]);
      setCertificateId('');
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Yerel imza köprüsüne ulaşılamadı.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCertificates();
  }, [loadCertificates]);

  const submit = useCallback(
    async (selectedId?: string) => {
      const id = selectedId ?? certificateId;
      if (!id) {
        setSignError('Takılı sertifika bulunamadı.');
        return;
      }
      setSigning(true);
      setSignError(null);
      try {
        const signature = await import('js-udf-tools/signature');
        const signer = await signature.createLocalBridgeSigner({
          bridgeUrl: localBridgeUrl(),
          certificateId: id,
        });
        const signed = await signature.signUdfDocument(udf, signer);
        const zip = await JSZip.loadAsync(signed);
        const file = zip.file('sign.sgn');
        if (!file) throw new Error('İmza oluşturulamadı.');
        onSigned(new Uint8Array(await file.async('uint8array')));
      } catch (err) {
        setSignError(err instanceof Error ? err.message : 'Belge imzalanamadı.');
      } finally {
        setSigning(false);
      }
    },
    [certificateId, onSigned, udf],
  );

  useEffect(() => {
    if (loading || loadError || signing || signError) return;
    if (certificates.length !== 1 || autoStartedRef.current) return;
    autoStartedRef.current = true;
    void submit(certificates[0].id);
  }, [certificates, loadError, loading, signError, signing, submit]);

  const retryLoad = () => {
    void loadCertificates();
  };

  const noCertificates = !loading && !loadError && certificates.length === 0;
  const showHelperLinks = Boolean(loadError) || noCertificates;
  const linuxMessage = driverMissing
    ? 'Kart sürücüsü bulunamadı. AKİS kartı kullanıyorsanız "AKİS sürücüsünü indir" bağlantısından kurup yeniden deneyin.'
    : 'Takılı kart bulunamadı. Kartınızı takıp yeniden deneyin. Kart takılıysa kart okuyucu hizmetinin (pcscd) kurulu olduğuna bakın.';
  const helperMessage =
    loadError ??
    (noCertificates
      ? IS_LINUX_BUILD
        ? linuxMessage
        : desktop
        ? 'Windows sertifika mağazasında veya kart sürücüsünde kullanılabilir imza sertifikası bulunamadı. Kartınızı takın; sürücü kurulu değilse "Sürücü kurulumu" bağlantısını kullanın.'
        : 'E-imza yardımcısı açık ancak takılı sertifika bulunamadı. USB token/kartınızı takıp tekrar deneyin.'
      : null);

  return (
    <div className="sign-dialog-backdrop">
      <div
        className="sign-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Belgeyi imzala"
      >
        <h2>Belgeyi imzala</h2>
        <p className="sign-hint">
          {IS_LINUX_BUILD ? (
            <>
              Belge, bilgisayarınıza takılı <strong>e-imza kartınızla</strong> imzalanır.
              PIN&apos;i UDF Editör&apos;ün kendi penceresi sorar, kaydedilmez.
            </>
          ) : desktop ? (
            <>
              Belge, Windows sertifika mağazasındaki <strong>e-imza sertifikanızla</strong>{' '}
              imzalanır (UYAP Döküman Editörü gibi). PIN&apos;i Windows&apos;un kendi penceresi
              sorar.
            </>
          ) : (
            <>
              Belge, bilgisayarınızdaki <strong>USB token / akıllı kart</strong> ile imzalanır.
              PIN ve özel anahtar bilgisayarınızdan çıkmaz.
            </>
          )}
        </p>

        {loading && (
          <p className="sign-hint">
            {desktop ? 'Sertifikalar okunuyor…' : 'E-imza yardımcısına bağlanılıyor…'}
          </p>
        )}

        {!loading && helperMessage && (
          <div className="sign-error" role="alert">
            {helperMessage}
          </div>
        )}

        {!loading && !loadError && certificates.length > 1 && (
          <div className="sign-section">
            <label className="sign-field" htmlFor="sign-certificate">
              Sertifika
            </label>
            <select
              id="sign-certificate"
              aria-label="Sertifika"
              value={certificateId}
              onChange={(event) => setCertificateId(event.target.value)}
              disabled={signing}
            >
              {certificates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.subject ?? item.id}
                </option>
              ))}
            </select>
          </div>
        )}

        {!loading && !loadError && certificates.length === 1 && (
          <p className="sign-hint">
            Sertifika: <strong>{certificates[0].subject ?? certificates[0].id}</strong>
          </p>
        )}

        {signing && (
          <p className="sign-hint" role="status">
            {IS_LINUX_BUILD
              ? 'PIN penceresinde onay bekleniyor…'
              : desktop
              ? 'Windows PIN penceresinde onay bekleniyor…'
              : 'İmza yardımcısının penceresinde PIN onayı bekleniyor…'}
          </p>
        )}

        {signError && (
          <div className="sign-error" role="alert">
            {signError}
          </div>
        )}

        {showHelperLinks && (
          <div className="sign-helper-actions">
            <button
              type="button"
              className="sign-secondary-button"
              onClick={retryLoad}
              disabled={loading}
            >
              Tekrar dene
            </button>
            {desktop && (
              <a
                className="sign-helper-link"
                href={DRIVER_URL}
                target="_blank"
                rel="noreferrer"
              >
                {IS_LINUX_BUILD ? 'AKİS sürücüsünü indir' : 'Sürücü kurulumu'}
              </a>
            )}
            {!desktop && (
              <>
                <a className="sign-helper-link" href="saru-eimza://health">
                  Yardımcıyı başlat
                </a>
                <a
                  className="sign-helper-link"
                  href={downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Yardımcıyı indir
                </a>
              </>
            )}
          </div>
        )}

        <div className="sign-dialog-actions">
          <button
            type="button"
            className="sign-secondary-button"
            onClick={onCancel}
            disabled={signing}
          >
            Vazgeç
          </button>
          {!loading &&
            !loadError &&
            !noCertificates &&
            !showHelperLinks &&
            certificates.length > 1 && (
              <button
                type="button"
                className="sign-primary-button"
                onClick={() => void submit()}
                disabled={signing || !certificateId}
              >
                {signing ? 'İmzalanıyor…' : desktop ? 'Sertifikayla imzala' : 'USB ile imzala'}
              </button>
            )}
          {signError && !signing && (
            <button
              type="button"
              className="sign-primary-button"
              onClick={() => void submit()}
              disabled={!certificateId}
            >
              Tekrar imzala
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
