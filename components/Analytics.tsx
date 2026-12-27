'use client';

import { useEffect } from 'react';
import { isDesktopApp } from '@/lib/desktop';

const SCRIPT_URL = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
const WEBSITE_ID = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;

/**
 * Umami tracker (self-hosted; SPEC: docs/ANALYTICS.md).
 *
 * Env yoksa hiçbir script eklenmez (dev/test/Lighthouse temiz). Script async
 * + defer yüklenir; `data-domains` yalnız kendi host'umuzda çalışmasını,
 * `data-do-not-track` DNT'ye saygıyı sağlar. Çerez kullanmaz; reklam çerez
 * onayından bağımsızdır. Masaüstü uygulamasında env tanımlı olsa da yüklenmez.
 */
export function Analytics() {
  useEffect(() => {
    if (!SCRIPT_URL || !WEBSITE_ID || isDesktopApp()) return;
    if (document.querySelector('script[data-saru-umami]')) return;
    const script = document.createElement('script');
    script.async = true;
    script.defer = true;
    script.src = SCRIPT_URL;
    script.setAttribute('data-saru-umami', 'true');
    script.setAttribute('data-website-id', WEBSITE_ID);
    script.setAttribute('data-domains', window.location.hostname);
    script.setAttribute('data-do-not-track', 'true');
    document.head.appendChild(script);
  }, []);

  return null;
}
