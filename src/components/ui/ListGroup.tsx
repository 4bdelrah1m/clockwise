import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';

export function ListGroup({
  children,
  className,
  ariaLabel,
}: {
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div className={cn('inset-list', className)} role="group" aria-label={ariaLabel}>
      {children}
    </div>
  );
}

export function ListSectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-2 ms-4 text-[13px] font-medium uppercase tracking-[0.02em] text-[var(--secondary-label)]">
      {children}
    </h2>
  );
}

export interface ListRowProps {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  iconTone?: 'accent' | 'green' | 'orange' | 'red' | 'purple' | 'yellow' | 'gray';
  value?: ReactNode;
  accessory?: ReactNode;
  chevron?: boolean;
  onClick?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

const toneClasses: Record<NonNullable<ListRowProps['iconTone']>, string> = {
  accent: 'bg-[var(--accent-soft)] text-accent',
  green: 'bg-[var(--green-soft)] text-green',
  orange: 'bg-[var(--orange-soft)] text-orange',
  red: 'bg-[var(--red-soft)] text-red',
  purple: 'bg-[var(--purple-soft)] text-purple',
  yellow: 'bg-[var(--yellow-soft)] text-yellow',
  gray: 'bg-[var(--gray-soft)] text-[var(--secondary-label)]',
};

export function ListRow({
  title,
  subtitle,
  icon,
  iconTone = 'gray',
  value,
  accessory,
  chevron = false,
  onClick,
  destructive = false,
  disabled = false,
  className,
  ariaLabel,
}: ListRowProps) {
  const content = (
    <>
      {icon && (
        <span
          className={cn(
            'flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px] [&>svg]:h-[17px] [&>svg]:w-[17px]',
            toneClasses[iconTone],
          )}
          aria-hidden
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1 text-start">
        <span
          className={cn(
            'block truncate text-[16px] font-medium tracking-[-0.01em]',
            destructive ? 'text-red' : 'text-label',
          )}
        >
          {title}
        </span>
        {subtitle && (
          <span className="mt-0.5 block text-[12.5px] leading-4 text-[var(--secondary-label)]">
            {subtitle}
          </span>
        )}
      </span>
      {value && (
        <span className="shrink-0 text-[15px] tabular-nums text-[var(--secondary-label)]">
          {value}
        </span>
      )}
      {accessory}
      {chevron && (
        <ChevronRight
          className="h-4 w-4 shrink-0 text-[var(--tertiary-label)] rtl:rotate-180"
          aria-hidden
        />
      )}
    </>
  );

  const classes = cn(
    'flex w-full items-center gap-3 bg-transparent px-4 py-[11px] text-start',
    onClick && !disabled && 'pressable-sm cursor-pointer hover:bg-[var(--fill-2)]',
    disabled && 'opacity-40',
    className,
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={classes}
        aria-label={ariaLabel}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={classes} aria-label={ariaLabel}>
      {content}
    </div>
  );
}
