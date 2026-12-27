'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DESKTOP_VERSION } from '@/lib/desktop';

const LINKS = [
  { href: '/', label: 'Editör' },
  { href: '/convert', label: 'Belge Dönüştürücü' },
  { href: '/sablonlar', label: 'Şablonlar' },
  { href: '/e-imza', label: 'E-İmza' },
];

/** Landing tarzı yapışkan üst bar: marka + gezinme + açık/koyu tema düğmesi. */
export function SiteHeader() {
  const pathname = usePathname();

  const toggleTheme = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try {
      localStorage.setItem('saru:theme', next);
    } catch {
      /* storage unavailable */
    }
  };

  return (
    <header className="site-header">
      <div className="brand-group">
        <Link className="brand" href="/" aria-label="UDF Editör ana sayfa">
          <img
            className="brand-logo brand-logo-light"
            src="/logo.svg"
            alt=""
            width={223}
            height={64}
          />
          <img
            className="brand-logo brand-logo-dark"
            src="/logo-dark.svg"
            alt=""
            width={223}
            height={64}
          />
        </Link>
        {DESKTOP_VERSION && (
          <span className="brand-version" title={`UDF Editör sürüm ${DESKTOP_VERSION}`}>
            <strong>UDF Editör</strong> {DESKTOP_VERSION}
          </span>
        )}
      </div>

      <nav className="site-nav" aria-label="Ana menü">
        {LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            aria-current={pathname === link.href ? 'page' : undefined}
          >
            {link.label}
          </Link>
        ))}
      </nav>

      <div className="header-actions">
        <a
          className="header-cta"
          href="https://saruapp.tech"
          target="_blank"
          rel="noreferrer"
          aria-label="SaruApp web sitesi"
          title="saruapp.tech"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle
              cx="12"
              cy="12"
              r="9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <path
              d="M3 12h18M12 3c2.8 2.5 4.2 5.5 4.2 9s-1.4 6.5-4.2 9c-2.8-2.5-4.2-5.5-4.2-9S9.2 5.5 12 3Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </a>
        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          aria-label="Açık/koyu temayı değiştir"
          title="Açık/koyu tema"
        >
          <svg className="icon-moon" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M21 12.8A8.5 8.5 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
          <svg className="icon-sun" viewBox="0 0 24 24" aria-hidden="true">
            <circle
              cx="12"
              cy="12"
              r="4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <path
              d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </header>
  );
}
