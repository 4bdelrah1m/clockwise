import { NavLink } from 'react-router-dom';
import { CalendarDays, Clock3, ShieldCheck, Wallet } from 'lucide-react';
import { t } from '../../lib/i18n';
import { cn } from '../../lib/utils';

const tabs = [
  { to: '/today', labelKey: 'nav.today', icon: Clock3 },
  { to: '/calendar', labelKey: 'nav.calendar', icon: CalendarDays },
  { to: '/salary', labelKey: 'nav.salary', icon: Wallet },
  { to: '/admin', labelKey: 'nav.admin', icon: ShieldCheck },
] as const;

export function TabBar() {
  return (
    <nav
      aria-label="Primary"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center"
    >
      <div className="pointer-events-auto w-full max-w-[560px] border-t border-[var(--separator)] glass">
        <div className="flex h-[var(--tabbar-height)] items-stretch px-1 pb-[var(--safe-bottom)]">
          {tabs.map(({ to, labelKey, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'relative flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-medium tracking-[0.01em] transition-colors',
                  isActive ? 'text-accent' : 'text-[var(--secondary-label)]',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className="h-[23px] w-[23px]"
                    strokeWidth={isActive ? 2.1 : 1.7}
                    aria-hidden
                  />
                  <span>{t(labelKey)}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </div>
    </nav>
  );
}
