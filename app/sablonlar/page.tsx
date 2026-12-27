import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { JsonLd } from '@/components/JsonLd';
import { pageMetadata } from '@/lib/seo';
import { breadcrumbJsonLd, howToJsonLd } from '@/lib/seo-content';
import { SITE_TEMPLATES } from '@/lib/templates';

export const metadata: Metadata = pageMetadata({
  title: 'Arabuluculuk Belge Şablonları — ücretsiz UYAP şablonları',
  description:
    'Ücretsiz arabuluculuk belge şablonları: davet mektubu, ilk toplantı tutanağı, son tutanak, anlaşma belgesi, dilekçe ve makbuz talep yazısı. Düzenleyip UDF, PDF veya DOCX indirin.',
  path: '/sablonlar',
});

export const dynamic = 'force-static';

/** Verisiz belge şablonları listesi. */
export default function TemplatesPage() {
  return (
    <PageShell>
      <div className="udf-editor-root">
        <h1 className="page-title">Şablonlar</h1>
        <p className="page-subtitle">
          Hazır belge şablonları — verisiz hâliyle açın, köşeli parantezli
          alanları doldurup UDF, PDF ya da DOCX olarak indirin.
        </p>
        <div className="template-grid">
          {SITE_TEMPLATES.map((template) => (
            <Link
              key={template.type}
              href={`/sablonlar/${template.type}`}
              className="template-card"
            >
              <strong>{template.label}</strong>
              <span>Düzenle ve indir →</span>
            </Link>
          ))}
        </div>
        <section className="seo-content" aria-label="Şablonlar hakkında">
          <p>
            UYAP uyumlu arabuluculuk tutanak ve dilekçe şablonları, 6325 sayılı
            Hukuk Uyuşmazlıklarında Arabuluculuk Kanunu’na uygun biçimde
            hazırlanmıştır. Formdaki alanları doldurup belgeyi hazırladıktan
            sonra editörde serbestçe düzenleyebilir, sekme duraklarını ve sayfa
            düzenini koruyarak UDF, PDF veya DOCX olarak indirebilirsiniz.
            Toplu dönüştürme için{' '}
            <Link href="/convert">Belge Dönüştürücü</Link>, sıfırdan belge
            hazırlamak için <Link href="/">UDF Editör</Link> sayfasını
            kullanın.
          </p>
        </section>
      </div>
      <JsonLd data={howToJsonLd()} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Editör', path: '/' },
          { name: 'Şablonlar', path: '/sablonlar' },
        ])}
      />
    </PageShell>
  );
}
