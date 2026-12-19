import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { TabBar } from './TabBar';
import { Toaster } from '../../components/ui/Toaster';
import { useUIStore } from '../../store/ui';
import { t } from '../../lib/i18n';

export function AppShell() {
  const online = useUIStore((state) => state.online);
  const setOnline = useUIStore((state) => state.setOnline);
  const location = useLocation();

  // Each screen starts at the top, like a native navigation push.
  useEffect(() => {
    const container = document.getElementById('app-scroll');
    if (container) container.scrollTop = 0;
  }, [location.pathname]);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setOnline]);

  return (
    <div className="app-shell">
      <main id="app-scroll" className="scroll-area tabbar-space">
        <Outlet />
      </main>

      {!online && (
        <div
          className="pointer-events-none fixed inset-x-0 top-[calc(var(--safe-top)+8px)] z-50 flex justify-center"
          role="status"
        >
          <span className="flex items-center gap-1.5 rounded-full border border-[var(--separator)] bg-[var(--surface-glass)] px-3 py-1 text-[11px] font-medium text-[var(--secondary-label)] backdrop-blur-xl">
            <WifiOff className="h-3 w-3" aria-hidden />
            {t('offline.indicator')}
          </span>
        </div>
      )}

      <TabBar />
      <Toaster />
    </div>
  );
}
