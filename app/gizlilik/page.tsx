import type { Metadata } from 'next';
import { PageShell } from '@/components/PageShell';
import { JsonLd } from '@/components/JsonLd';
import { ConsentPreferencesButton } from '@/components/ConsentProvider';
import { DesktopPrivacyContent } from '@/components/desktop/DesktopPrivacyContent';
import { IS_DESKTOP_BUILD } from '@/lib/desktop';
import { pageMetadata } from '@/lib/seo';
import { breadcrumbJsonLd } from '@/lib/seo-content';

export const metadata: Metadata = pageMetadata({
  title: 'Gizlilik Politikası — UDF Editör',
  description: IS_DESKTOP_BUILD
    ? 'UDF Editör masaüstü uygulamasının gizlilik politikası: belgeler, e-imza ve internet bağlantısı.'
    : 'UDF Editör gizlilik politikası: çerezler, Google AdSense reklamları, belge işleme ve KVKK kapsamındaki kişisel veri haklarınız.',
  path: '/gizlilik',
});

export const dynamic = 'force-static';

/** Gizlilik politikası (AdSense zorunlu şartı: çerez/reklam + veri işleme). */
export default function PrivacyPage() {
  if (IS_DESKTOP_BUILD) {
    return (
      <PageShell>
        <DesktopPrivacyContent />
      </PageShell>
    );
  }
  return (
    <PageShell>
      <div className="udf-editor-root seo-content">
        <h1 className="page-title">Gizlilik Politikası</h1>
        <p className="page-subtitle">Son güncelleme: 16 Aralık 2026</p>

        <h2 className="seo-heading">Veri sorumlusu</h2>
        <p>
          SaruApp tarafından sunulan UDF Editör (editor.saruapp.tech) ücretsiz ve
          üyelik gerektirmeyen bir hizmettir. Bu politika, hizmeti kullanırken
          hangi verilerin işlendiğini ve haklarınızı açıklar. İletişim:{' '}
          <a href="mailto:destek@saruapp.tech">destek@saruapp.tech</a>.
        </p>

        <h2 className="seo-heading">Belge işleme</h2>
        <p>
          PDF → UDF dönüşümü tamamen tarayıcınızda çalışır; dosyalarınız
          cihazınızdan çıkmaz. UDF → PDF, DOCX veya toplu dönüştürme işlemleri
          sunucumuzda gerçekleştirilir; yüklenen belge yalnızca isteği
          sonuçlandırmak için işlenir, kalıcı olarak saklanmaz ve dönüştürme
          sonucu bellekte en geç 15 dakika içinde silinir. Hizmet kötüye
          kullanımını önlemek amacıyla IP adresi bazlı geçici hız sınırı
          uygulanır.
        </p>

        <h2 className="seo-heading">Çerezler ve reklamlar</h2>
        <p>
          Sitenin kendi çerezi yoktur; tema tercihiniz ve çerez onayınız
          tarayıcı deposunda (localStorage) tutulur ve sunucuya gönderilmez.
          Ücretsiz hizmetin devamı için Google AdSense reklamları gösterilir;
          reklam çerezleri ve AdSense script&apos;i yalnızca çerez panelinden
          onay vermeniz hâlinde çalışır. Onay vermezseniz reklam yüklenmez ve
          siteyi kullanmaya devam edebilirsiniz. Tercihinizi{' '}
          <ConsentPreferencesButton className="consent-inline-link">
            Çerez tercihleri
          </ConsentPreferencesButton>{' '}
          bağlantısından her zaman değiştirebilir veya geri alabilirsiniz.
          Ayrıntılı aydınlatma metni için{' '}
          <a href="/kvkk">KVKK Aydınlatma Metni</a> sayfasına bakın. Google,
          reklamları kişiselleştirmek ve ölçmek amacıyla çerez kullanabilir; bu
          konudaki tercihlerinizi{' '}
          <a
            href="https://adssettings.google.com"
            target="_blank"
            rel="noreferrer"
          >
            Google Reklam Ayarları
          </a>{' '}
          üzerinden yönetebilir, ayrıntılar için{' '}
          <a
            href="https://policies.google.com/technologies/ads"
            target="_blank"
            rel="noreferrer"
          >
            Google reklam teknolojileri
          </a>{' '}
          sayfasına bakabilirsiniz. Avrupa Ekonomik Alanı kullanıcıları için
          onay yönetimi (CMP) veya kişiselleştirilmemiş reklam modu
          desteklenir.
        </p>

        <p>
          Site ayrıca çerezsiz ve anonim kullanım istatistiği (self-hosted
          Umami) toplar; IP adresiniz saklanmaz, bu veriler çerez içermez ve
          reklam onayınızdan bağımsızdır.
        </p>

        <h2 className="seo-heading">Haklarınız</h2>
        <p>
          6698 sayılı KVKK kapsamında verilerinizin işlenip işlenmediğini
          öğrenme, düzeltme, silme/yok etme ve zararın giderilmesini talep etme
          haklarına sahipsiniz. Talepleriniz için yukarıdaki e-posta adresinden
          bize ulaşabilirsiniz.
        </p>

        <h2 className="seo-heading">Değişiklikler</h2>
        <p>
          Bu politika gerektiğinde güncellenebilir; önemli değişiklikler bu
          sayfada yayımlanır. Sorularınız için bize e-posta ile ulaşabilirsiniz.
        </p>
      </div>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Editör', path: '/' },
          { name: 'Gizlilik Politikası', path: '/gizlilik' },
        ])}
      />
    </PageShell>
  );
}
