import Link from 'next/link';
import { DRIVER_URL, IS_LINUX_BUILD } from '@/lib/desktop';
import { EIMZA_FAQ_ITEMS } from '@/lib/seo-content';

/**
 * Masaüstü uygulamasının e-imza rehberi (docs/UDF_EDITOR.md §13).
 *
 * İmzayı uygulamanın kendisi atar; sitedeki ayrı köprü kurulumu burada anlatılmaz.
 */
export function DesktopEimzaContent() {
  return (
    <div className="udf-editor-root seo-content eimza-page">
      <header className="eimza-hero">
        <span className="eimza-badge">Akıllı kart · Nitelikli e-imza</span>
        <h1 className="page-title">UDF belgenizi e-imzanızla imzalayın</h1>
        <p className="page-subtitle">
          Belgeyi doğrudan bu uygulamadan imzalayabilirsiniz. Ayrı bir program
          kurmanız gerekmez; yalnız kartınızın sürücüsü bilgisayarınızda kurulu
          olmalıdır.
        </p>
        <div className="eimza-hero-actions">
          <Link className="eimza-button eimza-button-primary" href="/">
            Editörde imzala
          </Link>
          <a className="eimza-button" href={DRIVER_URL} target="_blank" rel="noreferrer">
            Kart sürücüsünü kur
          </a>
        </div>
      </header>

      <section>
        <h2 className="seo-heading">Nasıl imzalarım?</h2>
        <ol className="eimza-steps">
          <li className="eimza-step">
            <strong>Kartınızı takın:</strong> E-imza kartınızı veya USB
            tokenınızı bilgisayara takın.
          </li>
          <li className="eimza-step">
            <strong>Belgeyi hazırlayın:</strong> Belgeyi editörde açın veya yeni
            belge oluşturun, ardından <strong>İmzala</strong> düğmesine basın.
          </li>
          <li className="eimza-step">
            <strong>Sertifikanızı seçin:</strong> Tek sertifikanız varsa imza
            kendiliğinden başlar. Birden fazlaysa listeden seçip{' '}
            <strong>Sertifikayla imzala</strong> düğmesine basın.
          </li>
          <li className="eimza-step">
            <strong>PIN kodunuzu girin:</strong> Açılan pencerede PIN kodunuzu
            girin; imzalı belge <code>&lt;ad&gt;-imzali.udf</code> adıyla
            indirilir.
          </li>
        </ol>
      </section>

      <section>
        <h2 className="seo-heading">Sertifikam görünmüyor</h2>
        <p>
          Kartın takılı olduğunu kontrol edip <strong>Tekrar dene</strong>{' '}
          düğmesine basın. Yine görünmüyorsa kart sürücüsü kurulu olmayabilir;{' '}
          <a href={DRIVER_URL} target="_blank" rel="noreferrer">
            {IS_LINUX_BUILD ? 'AKİS indirme sayfasından' : 'Kamu SM sürücü yükleme sayfasından'}
          </a>{' '}
          kurup uygulamayı yeniden açın. Kartınızı başka bir kurumdan aldıysanız o
          kurumun sürücüsünü kurun.
        </p>
      </section>

      <section>
        <h2 className="seo-heading">Güvenlik ve KVKK</h2>
        <ul className="eimza-list">
          <li>İmza bilgisayarınızda atılır, belge hiçbir yere gönderilmez.</li>
          <li>PIN kodunuz kaydedilmez, özel anahtarınız dışarı aktarılmaz.</li>
          <li>
            Ayrıntılar için <Link href="/gizlilik">Gizlilik Politikası</Link> ve{' '}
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
    </div>
  );
}
