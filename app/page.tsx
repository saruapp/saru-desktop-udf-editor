import type { Metadata } from 'next';
import { PageShell } from '@/components/PageShell';
import { EditorClient } from '@/components/EditorClient';
import { HomeSeoContent } from '@/components/HomeSeoContent';
import { JsonLd } from '@/components/JsonLd';
import { pageMetadata } from '@/lib/seo';
import {
  breadcrumbJsonLd,
  faqJsonLd,
  softwareApplicationJsonLd,
  websiteJsonLd,
} from '@/lib/seo-content';

export const metadata: Metadata = pageMetadata({
  title: 'Ücretsiz UYAP UDF Editör — UDF dosyası düzenle, indir',
  description:
    'UYAP UDF dosyalarını tarayıcıda ücretsiz düzenleyin; UDF, PDF ve DOCX indirin. USB kartla e-imza, toplu dönüştürme ve hazır şablonlar.',
  path: '/',
});

export const dynamic = 'force-static';

export default function EditorPage() {
  return (
    <PageShell>
      <EditorClient />
      <HomeSeoContent />
      <JsonLd data={websiteJsonLd()} />
      <JsonLd data={softwareApplicationJsonLd()} />
      <JsonLd data={faqJsonLd()} />
      <JsonLd data={breadcrumbJsonLd([{ name: 'Editör', path: '/' }])} />
    </PageShell>
  );
}
