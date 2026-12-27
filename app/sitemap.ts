import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';
import { SITE_TEMPLATES } from '@/lib/templates';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date('2026-12-16T00:00:00.000Z');
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: absoluteUrl('/'),
      lastModified,
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: absoluteUrl('/convert'),
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: absoluteUrl('/sablonlar'),
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: absoluteUrl('/e-imza'),
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: absoluteUrl('/kvkk'),
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: absoluteUrl('/gizlilik'),
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];
  const templateRoutes: MetadataRoute.Sitemap = SITE_TEMPLATES.map(
    (template) => ({
      url: absoluteUrl(`/sablonlar/${template.type}`),
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.7,
    }),
  );
  return [...staticRoutes, ...templateRoutes];
}
