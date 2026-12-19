import { useEffect, useState, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '../../lib/utils';
import { t } from '../../lib/i18n';

function useScrolled(threshold = 24): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const container = document.getElementById('app-scroll');
    if (!container) return undefined;
    const onScroll = () => setScrolled(container.scrollTop > threshold);
    onScroll();
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [threshold]);
  return scrolled;
}

export function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  const compact = useScrolled();
  return (
    <>
      <div className="sticky top-0 z-30">
        <div
          className={cn(
            'pt-safe transition-colors duration-200',
            compact && 'glass-header border-b border-[var(--separator)]',
          )}
        >
          <div className="flex h-11 items-center gap-2 px-3">
            <span
              className={cn(
                'min-w-0 flex-1 truncate px-1 text-[17px] font-semibold tracking-[-0.01em] transition-opacity duration-200',
                compact ? 'opacity-100' : 'opacity-0',
              )}
              aria-hidden={!compact}
            >
              {title}
            </span>
            <div className="flex shrink-0 items-center gap-1">{right}</div>
          </div>
        </div>
      </div>
      <div className="px-4 pb-3 pt-1">
        <h1 className="text-[34px] font-bold leading-[1.12] tracking-[-0.035em]">{title}</h1>
        {subtitle && (
          <p className="mt-1 text-[14px] leading-5 text-[var(--secondary-label)]">{subtitle}</p>
        )}
      </div>
    </>
  );
}

export function SubHeader({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack: () => void;
  right?: ReactNode;
}) {
  return (
    <div className="sticky top-0 z-30 glass-header border-b border-[var(--separator)]">
      <div className="pt-safe">
        <div className="flex h-11 items-center gap-1 px-2">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('common.back')}
            className="pressable flex h-11 w-11 items-center justify-center rounded-full text-accent"
          >
            <ChevronLeft className="h-6 w-6 rtl:rotate-180" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-center text-[17px] font-semibold tracking-[-0.01em]">
            {title}
          </h1>
          <div className="flex h-11 w-11 items-center justify-center">{right}</div>
        </div>
      </div>
    </div>
  );
}

export function IconButton({
  children,
  label,
  onClick,
  className,
}: {
  children: ReactNode;
  label: string;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        'pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--secondary-label)]',
        'hover:bg-[var(--fill-2)] hover:text-label',
        className,
      )}
    >
      {children}
    </button>
  );
}
