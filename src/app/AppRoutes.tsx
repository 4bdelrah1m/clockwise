import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Clock3, Loader2 } from 'lucide-react';
import { AppShell } from './layout/AppShell';
import { TodayPage } from '../features/today/TodayPage';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { SalaryPage } from '../features/salary/SalaryPage';
import { AdminPage } from '../features/admin/AdminPage';
import { OnboardingPage } from '../features/onboarding/OnboardingPage';
import { useSettings } from '../data/hooks';
import { t } from '../lib/i18n';

/** Shown while the settings row is loading or seeding for the first time. */
function BootScreen() {
  return (
    <div className="app-shell flex flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-[22px] bg-accent text-white shadow-[0_18px_50px_-16px_var(--accent)]">
        <Clock3 className="h-8 w-8" aria-hidden />
      </span>
      <p className="flex items-center gap-2 text-[14px] font-medium text-[var(--secondary-label)]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        {t('common.loading')}
      </p>
    </div>
  );
}

/** Sends first-run users to onboarding until setup has been completed once. */
function RequireOnboarding({ children }: { children: ReactNode }) {
  const settings = useSettings();
  if (settings === undefined) return <BootScreen />;
  if (!settings.onboardingComplete) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

/** Keeps completed users out of the onboarding wizard. */
function OnboardingRoute() {
  const settings = useSettings();
  if (settings === undefined) return <BootScreen />;
  if (settings.onboardingComplete) return <Navigate to="/today" replace />;
  return <OnboardingPage />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/onboarding"
        element={
          <OnboardingRoute />
        }
      />
      <Route
        element={
          <RequireOnboarding>
            <AppShell />
          </RequireOnboarding>
        }
      >
        <Route index element={<Navigate to="/today" replace />} />
        <Route path="/today" element={<TodayPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/salary" element={<SalaryPage />} />
        <Route path="/admin/*" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/today" replace />} />
      </Route>
    </Routes>
  );
}
