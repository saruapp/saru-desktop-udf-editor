import Link from 'next/link';
import { IS_LINUX_BUILD } from '@/lib/desktop';

/**
 * Masaüstü uygulamasının Gizlilik Politikası (docs/UDF_EDITOR.md §13).
 *
 * Metin uygulamanın gerçek davranışını anlatır; internet bağlantısı, reklam,
 * istatistik veya saklama davranışı değişirse bu metin de güncellenmelidir.
 */
export function DesktopPrivacyContent() {
  return (
    <article className="udf-editor-root legal-doc">
      <h1 className="page-title">Gizlilik Politikası</h1>
      <p className="legal-meta">Son güncelleme: 26.12.2026</p>

      <p>
        Bu politika, UDF Editör’ün {IS_LINUX_BUILD ? 'Linux' : 'Windows'} masaüstü
        uygulaması içindir. Uygulama ücretsizdir ve üyelik istemez. Çerez, reklam ve kullanım istatistiği
        içermez.
      </p>

      <h2>Belgeleriniz</h2>
      <p>
        Belge açma, düzenleme, şablon doldurma, dönüştürme ve indirme
        işlemlerinin tamamı bilgisayarınızda yapılır. Belgeleriniz bize veya
        başka birine gönderilmez. Dönüştürme sonucu yalnızca geçici bellekte
        tutulur ve en geç 15 dakika içinde silinir. Dosyalarınız sizin
        kaydettiğiniz yerde kalır; bizde kopyası bulunmaz.
      </p>

      <h2>E-imza</h2>
      <p>
        Belge bilgisayarınızda imzalanır. Sertifikanız ve PIN’iniz bize
        gönderilmez, PIN kaydedilmez. İmzaladığınız dosyada, sertifikanızda yer
        alan adınız, soyadınız ve T.C. kimlik numaranız gibi bilgiler bulunur;
        dosyayı paylaştığınız kişiler bunları görebilir.
      </p>

      <h2>İnternet bağlantısı</h2>
      <p>
        Uygulama kendiliğinden internete bağlanmaz; dönüştürme, taranmış belge
        okuma ve yazım denetimi için gereken dosyalar uygulamayla birlikte
        gelir. Belgenize bir internet sayfasından resim yapıştırırsanız resim o
        siteden yüklenebilir. Uygulamadaki bir internet bağlantısına
        tıkladığınızda sayfa kendi tarayıcınızda açılır ve o sitenin kuralları
        geçerli olur.
      </p>

      <h2>Bilgisayarınızda tutulanlar</h2>
      <p>
        Açık veya koyu tema tercihiniz bilgisayarınızda saklanır ve bize
        gönderilmez.
      </p>

      <h2>Değişiklikler ve iletişim</h2>
      <p>
        Uygulamanın çalışma şekli değişirse bu metin de güncellenir. Sorularınız
        için: <a href="mailto:destek@saruapp.tech">destek@saruapp.tech</a>.
        Kişisel verilerinize ilişkin haklarınız{' '}
        <Link href="/kvkk">KVKK Aydınlatma Metni</Link>’nde yer alır.
      </p>
    </article>
  );
}
