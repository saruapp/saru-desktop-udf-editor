import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { ConvertClient } from '@/components/ConvertClient';
import { JsonLd } from '@/components/JsonLd';
import { IS_DESKTOP_BUILD } from '@/lib/desktop';
import { pageMetadata } from '@/lib/seo';
import { breadcrumbJsonLd, howToJsonLd } from '@/lib/seo-content';

export const metadata: Metadata = pageMetadata({
  title: 'UYAP UDF Dönüştürücü — UDF → PDF/DOCX toplu',
  description:
    'UDF dosyalarını toplu olarak PDF, DOCX veya UDF’e çevirin; PDF ve DOCX belgelerini tarayıcıda UDF’e dönüştürün. Ücretsiz, kayıt gerekmez, tek ZIP indirme.',
  path: '/convert',
});

export const dynamic = 'force-static';

export default function ConvertPage() {
  return (
    <PageShell>
      <ConvertClient />
      <section className="seo-content" aria-label="Dönüştürücü hakkında">
        <p>
          {IS_DESKTOP_BUILD
            ? 'Bütün dönüşümler bilgisayarınızda yapılır, belgeleriniz cihazınızdan çıkmaz. A4 sayfa düzeni, kenar boşlukları ve sekme durakları korunur.'
            : 'UDF → PDF dönüştürme sunucuda Chromium ile yapılır; böylece A4 sayfa düzeni, kenar boşlukları ve sekme durakları korunur. PDF → UDF ve DOCX → UDF dönüşümleri tamamen tarayıcınızda çalışır, belgeleriniz cihazınızdan çıkmaz.'}{' '}
          DOCX → UDF’de kalın/italik stiller, tab
          durakları ve temel tablolar korunur. Tek bir belgeyi düzenlemek
          isterseniz{' '}
          <Link href="/">UDF Editör</Link> sayfasına dönebilir veya{' '}
          <Link href="/sablonlar">hazır belge şablonlarına</Link> göz
          atabilirsiniz.
        </p>
      </section>
      <JsonLd data={howToJsonLd()} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Editör', path: '/' },
          { name: 'Belge Dönüştürücü', path: '/convert' },
        ])}
      />
    </PageShell>
  );
}
