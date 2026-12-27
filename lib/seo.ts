import type { Metadata } from 'next';

/** editor.saruapp.tech — canonical origin (tek dil, hreflang yok). */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://editor.saruapp.tech'
).replace(/\/+$/, '');

export const SITE_NAME = 'SaruApp';

export const OG_IMAGE = {
  url: '/og/editor-og.png',
  width: 1200,
  height: 630,
  alt: 'UDF Editör — ücretsiz UYAP UDF düzenleyici',
} as const;

export function absoluteUrl(path: string): string {
  if (!path || path === '/') return `${SITE_URL}/`;
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export interface PageSeoInput {
  title: string;
  description: string;
  path: string;
}

/** Rota başına eşsiz metadata: canonical + OpenGraph + Twitter + robots. */
export function pageMetadata({ title, description, path }: PageSeoInput): Metadata {
  const url = absoluteUrl(path);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: 'website',
      siteName: SITE_NAME,
      locale: 'tr_TR',
      images: [
        {
          url: OG_IMAGE.url,
          width: OG_IMAGE.width,
          height: OG_IMAGE.height,
          alt: OG_IMAGE.alt,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [OG_IMAGE.url],
    },
    robots: { index: true, follow: true },
  };
}
