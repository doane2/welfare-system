'use client';
import { useEffect, type ReactNode } from 'react';
import { I18nProvider } from '../lib/i18n';

export default function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    // The service worker only runs in production builds, so development never serves stale pages.
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  return <I18nProvider>{children}</I18nProvider>;
}
