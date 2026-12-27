import type { ReactNode } from 'react';
import { AdsenseSlot } from './Ads';

/**
 * Sayfa kabuğu: ortada içerik, sağ/solda dikey reklam rayları (AdSense).
 *
 * Dar ekranda raylar içeriğin altına/üstüne iner (yatay banner).
 */
export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="page-shell">
      <aside className="ad-rail ad-rail-left" aria-label="Reklam (sol)">
        <AdsenseSlot side="left" />
      </aside>
      <div className="page-center">{children}</div>
      <aside className="ad-rail ad-rail-right" aria-label="Reklam (sağ)">
        <AdsenseSlot side="right" />
      </aside>
    </div>
  );
}
