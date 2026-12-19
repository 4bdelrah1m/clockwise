import { useEffect } from 'react';
import { useUIStore } from '../../store/ui';

const THEME_COLORS: Record<'dark' | 'light', string> = {
  dark: '#0B0B0F',
  light: '#F2F2F7',
};

function resolveTheme(preference: 'dark' | 'light' | 'system'): 'dark' | 'light' {
  if (preference !== 'system') return preference;
  if (typeof window === 'undefined') return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** Applies the persisted theme preference to <html> and keeps System in sync. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useUIStore((state) => state.theme);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const resolved = resolveTheme(theme);
      document.documentElement.dataset.theme = resolved;
      document.documentElement.style.colorScheme = resolved;
      const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) meta.content = THEME_COLORS[resolved];
    };
    apply();
    if (theme === 'system') {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
    return undefined;
  }, [theme]);

  return children;
}
