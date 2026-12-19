import { cn } from '../../lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  size?: 'sm' | 'md';
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  size = 'md',
}: SegmentedControlProps<T>) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const count = Math.max(1, options.length);

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'relative grid rounded-[11px] bg-[var(--fill-2)] p-[3px]',
        size === 'sm' ? 'h-8' : 'h-[38px]',
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      <div
        aria-hidden
        className="absolute bottom-[3px] top-[3px] rounded-[9px] bg-[var(--surface-2)] transition-transform duration-200 ease-ios"
        style={{
          width: `calc((100% - 6px) / ${count})`,
          transform: `translateX(calc(${index} * 100%))`,
          insetInlineStart: '3px',
        }}
      />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative z-10 flex min-h-0 items-center justify-center gap-1.5 rounded-[9px] px-2 font-semibold transition-colors',
              size === 'sm' ? 'text-[12px]' : 'text-[13px]',
              selected ? 'text-label' : 'text-[var(--secondary-label)]',
            )}
          >
            {option.icon}
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
