import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
type Size = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: ReactNode;
}

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:brightness-110',
  secondary: 'bg-[var(--fill)] text-label hover:bg-[var(--fill)]',
  ghost: 'bg-transparent text-accent hover:bg-[var(--fill-2)]',
  danger: 'bg-[var(--red-soft)] text-red hover:bg-[var(--red-soft)]',
  success: 'bg-[var(--green-soft)] text-green hover:bg-[var(--green-soft)]',
};

const sizes: Record<Size, string> = {
  sm: 'min-h-9 px-3 text-[13px] rounded-[10px]',
  md: 'min-h-11 px-4 text-[15px] rounded-btn',
  lg: 'min-h-[52px] px-5 text-[17px] rounded-[14px]',
  icon: 'h-11 w-11 rounded-full',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant = 'secondary',
    size = 'md',
    loading = false,
    fullWidth = false,
    icon,
    children,
    disabled,
    type = 'button',
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'pressable inline-flex items-center justify-center gap-2 font-semibold tracking-[-0.01em]',
        'transition-colors disabled:pointer-events-none disabled:opacity-40',
        variants[variant],
        sizes[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});
