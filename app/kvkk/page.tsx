import type { Metadata } from 'next';
import { PageShell } from '@/components/PageShell';
import { JsonLd } from '@/components/JsonLd';
import { ConsentPreferencesButton } from '@/components/ConsentProvider';
import { DesktopKvkkContent } from '@/components/desktop/DesktopKvkkContent';
import { IS_DESKTOP_BUILD } from '@/lib/desktop';
import { pageMetadata } from '@/lib/seo';
import { breadcrumbJsonLd } from '@/lib/seo-content';

export const metadata: Metadata = pageMetadata({
  title: 'KVKK Aydınlatma Metni — UDF Editör',
  description: IS_DESKTOP_BUILD
    ? 'UDF Editör masaüstü uygulamasının KVKK aydınlatma metni, veri sorumlusu ve haklarınız.'
    : 'UDF Editör (editor.saruapp.tech) KVKK aydınlatma metni: belge işleme, teknik kayıtlar, çerezler, Google AdSense, saklama süreleri ve KVKK haklarınız.',
  path: '/kvkk',
});

export const dynamic = 'force-static';

/** 6698 sayılı KVKK m.10 uyarınca aydınlatma metni. */
export default function KvkkPage() {
  if (IS_DESKTOP_BUILD) {
    return (
      <PageShell>
        <DesktopKvkkContent />
      </PageShell>
    );
  }
  return (
    <PageShell>
      <article className="udf-editor-root legal-doc">
        <h1 className="page-title">KVKK Aydınlatma Metni</h1>
        <p className="legal-meta">
          Sürüm 1.0 · Yayım tarihi: 16.12.2026
        </p>
        <p className="legal-meta">
          <strong>Veri sorumlusu:</strong> İlteriş Kutluğ Kağan Yücel /
          Bilgisayar Mühendisi
          <br />
          <strong>Adres:</strong> Seyranbağları mahallesi, Serpil Sokak No:5/8
          Çankaya/Ankara
          <br />
          <strong>E-posta:</strong>{' '}
          <a href="mailto:destek@saruapp.tech">destek@saruapp.tech</a>
        </p>

        <p>
          Bu metin, editor.saruapp.tech adresindeki UDF Editör sitesinde işlenen
          kişisel veriler hakkında 6698 sayılı Kişisel Verilerin Korunması
          Kanunu&apos;nun (KVKK) 10. maddesi uyarınca hazırlanmıştır. Site
          üyelik gerektirmez; adınızı veya e-posta adresinizi istemeyiz.
          Aşağıdaki veriler, siteyi kullanmanız sırasında elektronik ortamda ve
          otomatik yollarla elde edilir.
        </p>

        <h2>1. Belgeleriniz</h2>
        <p>
          Belge açma, düzenleme, şablon doldurma ve PDF&apos;ten UDF&apos;e
          çevirme işlemleri tarayıcınızda yapılır; bu işlemlerde belge bize
          gönderilmez. Belgeyi UDF, PDF veya DOCX olarak indirdiğinizde ve
          Dönüştürücü&apos;yü kullandığınızda belge, şifreli bağlantıyla
          Türkiye&apos;deki sunucumuza gönderilir. Belge yalnızca dönüştürme
          için bellekte işlenir, size geri gönderilir ve kaydedilmez; iş
          sonucu en geç 15 dakika içinde bellekten silinir. İçeriğini okumaz,
          başka bir amaçla kullanmayız.
        </p>
        <p>
          Belgedeki kişisel verilerin (örneğin tarafların kimlik ve adres
          bilgileri) veri sorumlusu siz veya adına çalıştığınız kişidir; biz bu
          işlemde yalnızca sizin talebiniz üzerine dönüştürme yapan veri işleyen
          konumundayız. Arabuluculuk, avukatlık gibi gizlilik yükümlülüğü
          taşıyan belgeleri sunucuya göndermeden önce bu yükümlülüğü
          değerlendirin; belgenin cihazınızdan çıkmasını istemiyorsanız yalnızca
          tarayıcıda yapılan işlemleri kullanın.
        </p>

        <h2>2. Teknik kayıtlar ve iletişim</h2>
        <p>
          Siteyi kullandığınızda IP adresiniz, işlem tarihi ve saati, istenen
          sayfa ve tarayıcı bilgileriniz sunucu kayıtlarında oluşur. Bu verileri
          sitenin güvenliğini sağlamak, kötüye kullanımı ve aşırı yüklenmeyi
          önlemek amacıyla, KVKK m.5/2-f uyarınca meşru menfaatimize dayanarak
          işleriz.
        </p>
        <p>
          Bize e-posta ile yazarsanız e-posta adresiniz, adınız ve yazışma
          içeriği talebinizi yanıtlamak amacıyla, aynı meşru menfaat dayanağıyla
          işlenir. Tema tercihiniz (açık/koyu) yalnızca tarayıcınızda saklanır
          ve bize gönderilmez.
        </p>

        <h2>3. Çerezler ve reklamlar</h2>
        <p>
          Sitenin kendi çerezi yoktur. Site, ücretsiz sunulabilmesi için Google
          AdSense ile reklam gösterir. Google&apos;ın reklam çerezleri yalnızca
          çerez panelinden onay vermeniz hâlinde çalışır. Onay verirseniz
          Google; IP adresiniz, cihaz ve tarayıcı bilgileriniz, ziyaret ettiğiniz
          sayfa ve reklam etkileşimleriniz gibi verileri reklam göstermek,
          ölçmek ve kişiselleştirmek amacıyla işler ve yurt dışındaki
          sunucularına aktarır. Bu işlemenin ve aktarımın dayanağı açık
          rızanızdır (KVKK m.5/1 ve m.9). Onay vermemeniz sitenin kullanımını
          etkilemez; onayınızı &quot;
          <ConsentPreferencesButton className="consent-inline-link">
            Çerez tercihleri
          </ConsentPreferencesButton>
          &quot; bağlantısından her zaman geri alabilirsiniz. Google&apos;ın bu
          verileri nasıl kullandığı:{' '}
          <a
            href="https://policies.google.com/technologies/partner-sites"
            target="_blank"
            rel="noreferrer"
          >
            https://policies.google.com/technologies/partner-sites
          </a>
          .
        </p>
        <p>
          Ayrıca site, çerezsiz ve anonim kullanım istatistiği (self-hosted
          Umami) toplar; IP adresiniz saklanmaz, bu veriler çerez içermez ve
          reklam onayınızdan bağımsızdır.
        </p>

        <h2>4. Aktarım</h2>
        <p>
          Veriler, hizmetin sunulması amacıyla Türkiye&apos;deki barındırma ve
          e-posta hizmet sağlayıcılarımızda tutulur. Onay vermeniz hâlinde reklam
          verileri Google&apos;a aktarılır. Kanunen gerekli hâllerde, gereken
          kapsamla sınırlı olarak yetkili kamu kurumlarına ve yargı mercilerine
          bilgi verilir. Bunların dışında veriler üçüncü kişilere veya yurt
          dışına aktarılmaz.
        </p>

        <h2>5. Saklama</h2>
        <p>
          Belge içeriği saklanmaz. Sunucu kayıtları 1 yıl, e-posta yazışmaları
          talebin takibi için gereken süre boyunca saklanır. Süre dolduğunda
          veriler silinir, yok edilir veya anonim hâle getirilir.
        </p>

        <h2>6. Haklarınız ve başvuru</h2>
        <p>
          KVKK m.11 uyarınca; verilerinizin işlenip işlenmediğini öğrenme,
          işlenmişse bilgi isteme, işleme amacını ve amaca uygun kullanılıp
          kullanılmadığını öğrenme, yurt içinde veya dışında aktarıldığı üçüncü
          kişileri bilme, eksik veya yanlış işlenmişse düzeltilmesini, KVKK m.7
          koşullarında silinmesini veya yok edilmesini ve bu işlemlerin
          aktarılan kişilere bildirilmesini isteme, yalnızca otomatik sistemlerle
          yapılan analiz sonucu aleyhinize bir sonuca itiraz etme ve kanuna
          aykırı işleme nedeniyle uğradığınız zararın giderilmesini isteme
          haklarına sahipsiniz.
        </p>
        <p>
          Başvurunuzu yazılı olarak yukarıdaki adrese; ya da kayıtlı elektronik
          posta (KEP), güvenli elektronik imza, mobil imza veya bize daha önce
          bildirdiğiniz ve kayıtlarımızda bulunan e-posta adresinizle{' '}
          <a href="mailto:destek@saruapp.tech">destek@saruapp.tech</a> adresine
          iletebilirsiniz. Başvuruda adınızı, soyadınızı, T.C. kimlik
          numaranızı (yabancıysanız uyruğunuzu ve pasaport numaranızı), tebligat
          adresinizi ve talebinizi belirtin. Sitede hesap bulunmadığından,
          talebiniz teknik kayıtlarla ilgiliyse ilgili tarih, saat ve IP
          adresini de belirtmeniz incelemeyi kolaylaştırır.
        </p>
        <p>
          Başvurular en geç 30 gün içinde ücretsiz sonuçlandırılır; işlem
          ayrıca bir maliyet gerektirirse Kurul tarifesindeki ücret alınabilir.
          Başvurunuz reddedilir, yanıtı yetersiz bulursanız veya süresinde yanıt
          verilmezse; yanıtı öğrendiğiniz tarihten itibaren 30 gün, her hâlde
          başvuru tarihinden itibaren 60 gün içinde Kişisel Verileri Koruma
          Kuruluna şikâyette bulunabilirsiniz.
        </p>

        <div className="legal-actions">
          <ConsentPreferencesButton className="udf-btn">
            Çerez tercihlerinizi yönetin
          </ConsentPreferencesButton>
        </div>
      </article>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Editör', path: '/' },
          { name: 'KVKK Aydınlatma Metni', path: '/kvkk' },
        ])}
      />
    </PageShell>
  );
}
