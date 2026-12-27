import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { JsonLd } from '@/components/JsonLd';
import { DesktopEimzaContent } from '@/components/desktop/DesktopEimzaContent';
import { IS_DESKTOP_BUILD } from '@/lib/desktop';
import { pageMetadata } from '@/lib/seo';
import {
  EIMZA_FAQ_ITEMS,
  breadcrumbJsonLd,
  eimzaFaqJsonLd,
  eimzaHowToJsonLd,
} from '@/lib/seo-content';

const RELEASES = 'https://github.com/saruapp/saru-eimza-bridge/releases/latest/download';
const DOWNLOADS = [
  {
    os: 'Windows',
    arch: 'x64',
    file: 'saru-eimza-bridge-windows-x64.exe',
    note: '.exe kurulum dosyası',
  },
  {
    os: 'macOS',
    arch: 'x64',
    file: 'saru-eimza-bridge-macos-x64.dmg',
    note: '.dmg — Apple Silicon’da Rosetta',
  },
  {
    os: 'Linux',
    arch: 'x64',
    file: 'saru-eimza-bridge-linux-x64.AppImage',
    note: 'AppImage',
  },
];

export const metadata: Metadata = pageMetadata({
  title: 'UDF E-İmza — USB akıllı kart ile belge imzalama | UDF Editör',
  description: IS_DESKTOP_BUILD
    ? 'UDF Editör masaüstü uygulamasında belgeyi e-imzayla imzalama adımları, kart sürücüsü ve SSS.'
    : 'UDF belgelerini USB akıllı kart veya token ile elektronik imzayla imzalayın. Saru E-İmza Köprüsü kurulumu, güvenlik ve SSS.',
  path: '/e-imza',
});

export const dynamic = 'force-static';

/** E-imza rehberi (SEO): USB akıllı kart + Saru E-İmza Köprüsü ile UDF imzalama. */
export default function EImzaPage() {
  if (IS_DESKTOP_BUILD) {
    return (
      <PageShell>
        <DesktopEimzaContent />
      </PageShell>
    );
  }
  return (
    <PageShell>
      <div className="udf-editor-root seo-content eimza-page">
        <header className="eimza-hero">
          <span className="eimza-badge">USB akıllı kart · Nitelikli e-imza</span>
          <h1 className="page-title">UDF E-İmza ile belgeyi güvenle imzalayın</h1>
          <p className="page-subtitle">
            5070 sayılı Elektronik İmza Kanunu’na uygun nitelikli elektronik imza ile
            UYAP UDF belgelerinizi tarayıcıdan, belgeyi sunucuya göndermeden imzalayın.
          </p>
          <div className="eimza-hero-actions">
            <Link className="eimza-button eimza-button-primary" href="/">
              Editörde imzala
            </Link>
            <a className="eimza-button" href="#kopru-indir">
              Yardımcıyı indir
            </a>
          </div>
        </header>

        <section>
          <h2 className="seo-heading">E-imza nasıl çalışır?</h2>
          <p>
            UDF Editör, belgeyi bilgisayarınızda çalışan açık kaynak{' '}
            <a
              href="https://github.com/saruapp/saru-eimza-bridge"
              target="_blank"
              rel="noreferrer"
            >
              Saru E-İmza Köprüsü
            </a>{' '}
            yardımcı uygulaması üzerinden takılı USB akıllı kart veya token ile imzalar.
            Köprü <code>127.0.0.1:18725</code> adresinde dinler; PIN kodunuz ve özel
            anahtarınız bilgisayarınızdan çıkmaz, belge sunucuya yüklenmez. İmza zarfı
            UYAP’ın beklediği detached CAdES-BES <code>sign.sgn</code> yapısında
            tarayıcıda üretilir ve <code>content.xml</code> baytları değiştirilmez.
          </p>
        </section>

        <section>
          <h2 className="seo-heading">UDF belgesini e-imza ile nasıl imzalarım?</h2>
          <ol className="eimza-steps">
            <li className="eimza-step">
              <strong>Yardımcıyı kurun:</strong> Saru E-İmza Köprüsü’nü indirip kurun;
              uygulama tepside açılır ve oturum açılışında otomatik başlar. İlk açılışta
              Ayarlar penceresinde kartınızın PKCS#11 modül yolunu girin.
            </li>
            <li className="eimza-step">
              <strong>Belgeyi hazırlayın:</strong> UDF Editör’de belgeyi açın veya yeni
              belge oluşturup düzenleyin, ardından <strong>İmzala</strong> düğmesine
              basın.
            </li>
            <li className="eimza-step">
              <strong>Kartı takın ve izin verin:</strong> USB akıllı kart veya tokenı
              takın; ilk kullanımda köprünün site erişim izni penceresini onaylayın.
            </li>
            <li className="eimza-step">
              <strong>PIN girin ve indirin:</strong> Köprünün PIN penceresinde kart PIN
              kodunuzu girin; imzalı UDF dosyası{' '}
              <code>&lt;ad&gt;-imzali.udf</code> olarak iner.
            </li>
          </ol>
        </section>

        <section id="kopru-indir">
          <h2 className="seo-heading">Saru E-İmza Köprüsü’nü indirin</h2>
          <p>
            Yardımcı uygulama Windows, macOS ve Linux için GitHub Releases sayfasından
            indirilebilir. Paketler imzasızdır: Windows’ta SmartScreen uyarısı çıkabilir,
            macOS’ta ilk açılışta sağ tık → <strong>Aç</strong> gerekir.
          </p>
          <div className="eimza-download-grid">
            {DOWNLOADS.map((item) => (
              <a
                key={item.file}
                className="eimza-download-card"
                href={`${RELEASES}/${item.file}`}
                rel="noreferrer"
              >
                <span className="eimza-download-os">
                  {item.os} <small>{item.arch}</small>
                </span>
                <span className="eimza-download-note">{item.note}</span>
              </a>
            ))}
          </div>
          <div className="eimza-callout">
            <span>Köprü zaten kuruluysa uygulamayı buradan açabilirsiniz:</span>
            <a className="eimza-button" href="saru-eimza://health">
              Yardımcıyı başlat
            </a>
          </div>
        </section>

        <section>
          <h2 className="seo-heading">Güvenlik ve KVKK</h2>
          <ul className="eimza-list">
            <li>
              PIN ve özel anahtar tarayıcıya veya sunucuya gönderilmez; PIN her imzada
              köprünün kendi penceresinde sorulur.
            </li>
            <li>
              Yalnız kullanıcının onayladığı siteler köprüye erişebilir; izin listesi
              köprü Ayarlar penceresinden yönetilir.
            </li>
            <li>
              Kart imzasında belge hiçbir sunucuya yüklenmez; imza tamamen cihazınızda
              üretilir.
            </li>
            <li>
              Detaylar için <Link href="/gizlilik">Gizlilik Politikası</Link> ve{' '}
              <Link href="/kvkk">KVKK Aydınlatma Metni</Link> sayfalarına bakın.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="seo-heading">Sıkça Sorulan Sorular</h2>
          <div className="faq-list">
            {EIMZA_FAQ_ITEMS.map((item) => (
              <details key={item.question} className="faq-item">
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <p className="eimza-cta">
          Hemen başlayın: <Link href="/">UDF Editörü aç</Link> ·{' '}
          <Link href="/convert">belge dönüştürücü</Link> ·{' '}
          <Link href="/sablonlar">arabuluculuk belge şablonları</Link>
        </p>
      </div>
      <JsonLd data={eimzaFaqJsonLd()} />
      <JsonLd data={eimzaHowToJsonLd()} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Editör', path: '/' },
          { name: 'E-İmza', path: '/e-imza' },
        ])}
      />
    </PageShell>
  );
}
