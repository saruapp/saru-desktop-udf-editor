import Link from 'next/link';
import { IS_DESKTOP_BUILD } from '@/lib/desktop';
import { ConsentPreferencesButton } from './ConsentProvider';

/** Landing tarzı alt bilgi — iç bağlantılar (SEO/KVKK) + SaruApp. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div>
          <p className="footer-brand">SaruApp</p>
          <p className="footer-note">
            UDF Editör — UYAP belgelerinizi{' '}
            {IS_DESKTOP_BUILD ? 'bilgisayarınızda' : 'tarayıcıda'} düzenleyin ve dönüştürün.
          </p>
        </div>
        <nav className="footer-links" aria-label="Alt menü">
          <Link href="/">Editör</Link>
          <Link href="/convert">Dönüştürücü</Link>
          <Link href="/sablonlar">Şablonlar</Link>
          <Link href="/e-imza">E-İmza</Link>
          <Link href="/kvkk">KVKK</Link>
          <Link href="/gizlilik">Gizlilik</Link>
          <ConsentPreferencesButton />
          <a href="https://saruapp.tech" target="_blank" rel="noreferrer">
            saruapp.tech
          </a>
        </nav>
      </div>
      <p className="footer-copy">© {new Date().getFullYear()} SaruApp</p>
    </footer>
  );
}
