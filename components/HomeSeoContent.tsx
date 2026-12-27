import Link from 'next/link';
import { FAQ_ITEMS, HOME_SEO_PARAGRAPHS } from '@/lib/seo-content';

/** Ana sayfa SEO metni + görünür SSS bloğu (FAQPage JSON-LD ile birebir aynı). */
export function HomeSeoContent() {
  return (
    <section className="seo-content" aria-labelledby="seo-hakkinda">
      <h2 id="seo-hakkinda" className="seo-heading">
        Tarayıcıda UYAP UDF düzenleme
      </h2>
      {HOME_SEO_PARAGRAPHS.map((paragraph) => (
        <p key={paragraph.slice(0, 32)}>{paragraph}</p>
      ))}

      <h2 className="seo-heading">Sıkça Sorulan Sorular</h2>
      <div className="faq-list">
        {FAQ_ITEMS.map((item) => (
          <details key={item.question} className="faq-item">
            <summary>{item.question}</summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </div>
      <p className="seo-cta">
        Hemen başlayın:{' '}
        <Link href="/convert">UDF → PDF/DOCX dönüştürücü</Link> ·{' '}
        <Link href="/sablonlar">arabuluculuk belge şablonları</Link>
      </p>
    </section>
  );
}
