import type { Metadata } from 'next';
import './globals.css';
import 'udf-editor/styles.css';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { ConsentProvider } from '@/components/ConsentProvider';
import { Analytics } from '@/components/Analytics';
import { IS_DESKTOP_BUILD } from '@/lib/desktop';
import { SITE_NAME, SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: 'UDF Editör — ücretsiz UYAP belge düzenleyici',
  description:
    'UYAP UDF belgelerini tarayıcıda düzenleyin; UDF, PDF ve DOCX olarak indirin. USB akıllı kart ile e-imza ve toplu dönüştürme desteklenir.',
};

/**
 * Temayı boyamadan önce uygular (yanlış temanın parlamasını önler). Elle
 * seçilmiş tercih yoksa sistem teması yazılır ve değişimi izlenir; editör
 * paketi koyu renkleri yalnız `data-theme='dark'` ile açar. Sistem teması
 * tercih olarak saklanmaz.
 * Landing ile aynı `saru:theme` anahtarı kullanılır.
 */
const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
const ADSENSE_CMP_SCRIPT = process.env.NEXT_PUBLIC_ADSENSE_CMP_SCRIPT;
const ADSENSE_NPA = process.env.NEXT_PUBLIC_ADSENSE_NPA === '1';
/** CMP modunda onayı Google CMP yönetir; script'ler sunucudan async yüklenir. */
const CMP_MANAGED = Boolean(ADSENSE_CMP_SCRIPT);

const THEME_SCRIPT = `(function () {
  var root = document.documentElement;
  var stored = function () {
    try {
      var value = localStorage.getItem('saru:theme');
      return value === 'dark' || value === 'light' ? value : null;
    } catch (error) {
      return null;
    }
  };
  var system = window.matchMedia('(prefers-color-scheme: dark)');
  var apply = function () {
    root.dataset.theme = stored() || (system.matches ? 'dark' : 'light');
  };
  apply();
  if (system.addEventListener) system.addEventListener('change', apply);
})();`;

const NPA_SCRIPT = `window.adsbygoogle = window.adsbygoogle || [];
window.adsbygoogle.requestNonPersonalizedAds = 1;`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {!IS_DESKTOP_BUILD && ADSENSE_NPA && (
          <script dangerouslySetInnerHTML={{ __html: NPA_SCRIPT }} />
        )}
        {!IS_DESKTOP_BUILD && ADSENSE_CMP_SCRIPT && (
          <script async src={ADSENSE_CMP_SCRIPT} />
        )}
        {!IS_DESKTOP_BUILD && CMP_MANAGED && ADSENSE_CLIENT && (
          <script
            async
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
            crossOrigin="anonymous"
          />
        )}
      </head>
      <body>
        <ConsentProvider>
          <Analytics />
          <SiteHeader />
          <main className="udf-app-main">{children}</main>
          <SiteFooter />
        </ConsentProvider>
      </body>
    </html>
  );
}
