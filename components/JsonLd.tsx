import type { Thing, WithContext } from 'schema-dts';

/** JSON-LD betiği (sunucu bileşeni) — schema-dts tipli yapılandırılmış veri. */
export function JsonLd({ data }: { data: WithContext<Thing> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
