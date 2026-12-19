import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

type Tone = 'accent' | 'green' | 'orange' | 'red' | 'purple' | 'yellow' | 'gray';

const tones: Record<Tone, string> = {
  accent: 'bg-[var(--accent-soft)] text-accent',
  green: 'bg-[var(--green-soft)] text-green',
  orange: 'bg-[var(--orange-soft)] text-orange',
  red: 'bg-[var(--red-soft)] text-red',
  purple: 'bg-[var(--purple-soft)] text-purple',
  yellow: 'bg-[var(--yellow-soft)] text-yellow',
  gray: 'bg-[var(--gray-soft)] text-[var(--secondary-label)]',
};

export function Chip({
  children,
  tone = 'gray',
  className,
  icon,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
  icon?: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold leading-none',
        tones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

export function Dot({ tone = 'gray', className }: { tone?: Tone; className?: string }) {
  const colors: Record<Tone, string> = {
    accent: 'bg-accent',
    green: 'bg-green',
    orange: 'bg-orange',
    red: 'bg-red',
    purple: 'bg-purple',
    yellow: 'bg-yellow',
    gray: 'bg-[var(--gray)]',
  };
  return <span className={cn('inline-block h-2 w-2 rounded-full', colors[tone], className)} />;
}
