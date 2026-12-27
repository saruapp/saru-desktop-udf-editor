import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageShell } from '@/components/PageShell';
import { TemplateEditorClient } from '@/components/TemplateEditorClient';
import { JsonLd } from '@/components/JsonLd';
import { pageMetadata } from '@/lib/seo';
import { breadcrumbJsonLd, templateHowToJsonLd } from '@/lib/seo-content';
import { findSiteTemplate, SITE_TEMPLATES } from '@/lib/templates';

interface PageProps {
  params: Promise<{ type: string }>;
}

export function generateStaticParams(): Array<{ type: string }> {
  return SITE_TEMPLATES.map((template) => ({ type: template.type }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { type } = await params;
  const template = findSiteTemplate(type);
  if (!template) {
    return pageMetadata({
      title: 'Şablon bulunamadı — UDF Editör',
      description: 'Aradığınız belge şablonu bulunamadı.',
      path: `/sablonlar/${type}`,
    });
  }
  return pageMetadata({
    title: `${template.label} şablonu — düzenle ve indir`,
    description: `${template.label} şablonunu ücretsiz doldurun, editörde düzenleyin ve UDF, PDF veya DOCX olarak indirin. UYAP uyumlu arabuluculuk belge şablonu.`,
    path: `/sablonlar/${template.type}`,
  });
}

export default async function TemplateEditorPage({ params }: PageProps) {
  const { type } = await params;
  const template = findSiteTemplate(type);
  if (!template) notFound();

  return (
    <PageShell>
      <TemplateEditorClient type={template.type} />
      <JsonLd data={templateHowToJsonLd(template.label)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Editör', path: '/' },
          { name: 'Şablonlar', path: '/sablonlar' },
          { name: template.label, path: `/sablonlar/${template.type}` },
        ])}
      />
    </PageShell>
  );
}
