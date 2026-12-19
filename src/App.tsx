import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { AppRoutes } from './app/AppRoutes';
import { ThemeProvider } from './app/providers/ThemeProvider';
import { ErrorBoundary } from './app/providers/ErrorBoundary';
import { ensureSeeded } from './data/bootstrap';
import { useSettings } from './data/hooks';
import { useUIStore } from './store/ui';
import { setI18nLocale } from './lib/i18n';

/**
 * Keeps non-React side effects in sync with persisted settings: theme, locale
 * direction, and a best-effort request for persistent storage so the browser
 * does not evict attendance data under storage pressure.
 */
function AppBootstrap() {
  const settings = useSettings();
  const setTheme = useUIStore((state) => state.setTheme);
  const theme = settings?.theme;
  const locale = settings?.locale;
  const [seedError, setSeedError] = useState<unknown>(null);

  // Seed the database once, outside liveQuery: Dexie runs queriers in a
  // read-only transaction, so the seeding writes cannot happen inside them.
  useEffect(() => {
    let cancelled = false;
    ensureSeeded().catch((error: unknown) => {
      if (!cancelled) setSeedError(error);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (theme) setTheme(theme);
  }, [theme, setTheme]);

  useEffect(() => {
    if (!locale) return;
    setI18nLocale(locale);
    const lower = locale.toLowerCase();
    const rtl = lower.startsWith('ar') || lower.startsWith('he') || lower.startsWith('fa') || lower.startsWith('ur');
    document.documentElement.lang = lower.startsWith('ar') ? 'ar' : lower.split('-')[0] || 'en';
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [locale]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => undefined);
    }
  }, []);

  if (seedError) throw seedError;
  return null;
}

export function App() {
  useEffect(() => {
    registerSW({ immediate: true });
  }, []);

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AppBootstrap />
        <AppRoutes />
      </ThemeProvider>
    </ErrorBoundary>
  );
}
