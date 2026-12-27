/** Masaüstü derlemesi mi? Derleme anında sabittir; sunucu ve worker'da da geçerlidir. */
export const IS_DESKTOP_BUILD = process.env.NEXT_PUBLIC_IS_DESKTOP === '1';

/** Masaüstü derlemesinin işletim sistemi; e-imza ve gizlilik metinleri buna göre seçilir (§19.4). */
export const IS_LINUX_BUILD =
  IS_DESKTOP_BUILD && process.env.NEXT_PUBLIC_DESKTOP_PLATFORM === 'linux';

/** Kart sürücüsünün resmî indirme sayfası. */
export const DRIVER_URL = IS_LINUX_BUILD
  ? 'https://akiskart.bilgem.tubitak.gov.tr/destek/'
  : 'https://kamusm.bilgem.tubitak.gov.tr/islemler/surucu_yukleme_servisi/';

/** Masaüstü uygulamasının `package.json` sürümü; site derlemesinde boştur (§18). */
export const DESKTOP_VERSION = IS_DESKTOP_BUILD
  ? (process.env.NEXT_PUBLIC_DESKTOP_VERSION ?? '')
  : '';

/**
 * Masaüstü (Electron) kabuğunda mı çalışıyoruz?
 *
 * - Masaüstü derlemesinde (`prepare-editor.mjs`) `NEXT_PUBLIC_IS_DESKTOP=1`
 *   build'e gömülür; SSR ve ilk boyamada sabit sonuç verir (çerez banner'ı /
 *   reklam alanları hiç render edilmez, titreme olmaz).
 * - Web derlemesinde çalışma anında preload'un açtığı `window.saruDesktop`
 *   köprüsü kontrol edilir (yedek).
 */
export function isDesktopApp(): boolean {
  if (IS_DESKTOP_BUILD) return true;
  return (
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { saruDesktop?: { udfEditor?: boolean } }).saruDesktop?.udfEditor,
    )
  );
}
