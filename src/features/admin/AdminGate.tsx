import { useEffect, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useSettings } from '../../data/hooks';
import { IDLE_LOCK_MS, useSecurityStore } from '../../store/security';
import { PinLockScreen } from './PinLockScreen';
import { PageHeader } from '../../components/ui/PageHeader';
import { t } from '../../lib/i18n';

/**
 * Protects every Admin route with the PIN. Locks again when the app is
 * backgrounded, after five minutes without input, or when leaving Admin.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const settings = useSettings();
  const unlocked = useSecurityStore((state) => state.unlocked);
  const hasPin = Boolean(settings?.pinHash && settings.pinSalt);

  // Leaving the Admin area always relocks it.
  useEffect(() => {
    return () => {
      useSecurityStore.getState().lock();
    };
  }, []);

  useEffect(() => {
    if (!hasPin || !unlocked) return undefined;
    const touch = () => useSecurityStore.getState().touch();
    const activityEvents: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    activityEvents.forEach((event) => window.addEventListener(event, touch, { passive: true }));

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') useSecurityStore.getState().lock();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const interval = window.setInterval(() => {
      const state = useSecurityStore.getState();
      if (state.unlocked && Date.now() - state.lastActivity > IDLE_LOCK_MS) state.lock();
    }, 10_000);

    return () => {
      activityEvents.forEach((event) => window.removeEventListener(event, touch));
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [hasPin, unlocked]);

  if (!settings) {
    return (
      <>
        <PageHeader title={t('admin.title')} />
        <div className="flex justify-center py-24 text-[var(--secondary-label)]">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        </div>
      </>
    );
  }

  if (hasPin && !unlocked) {
    return <PinLockScreen settings={settings} />;
  }

  return <>{children}</>;
}
