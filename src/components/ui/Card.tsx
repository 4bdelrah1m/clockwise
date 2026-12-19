import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padded?: boolean;
  children: ReactNode;
}

export function Card({ className, padded = true, children, ...props }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-card border border-[var(--separator)] bg-[var(--surface)]',
        padded && 'p-4',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
