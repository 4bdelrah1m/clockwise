import { Building2, House } from 'lucide-react';
import type { Job } from '../../domain/types';
import { t } from '../../lib/i18n';
import { cn } from '../../lib/utils';

interface JobPickerProps {
  jobs: Job[];
  value: string;
  onChange: (job: Job) => void;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

/** Selectable pills for the named remote/onsite jobs. */
export function JobPicker({ jobs, value, onChange, ariaLabel, disabled, className }: JobPickerProps) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel ?? t('today.job')}
      className={cn('flex flex-wrap gap-2', className)}
    >
      {jobs.map((job) => {
        const selected = job.id === value;
        const Icon = job.mode === 'onsite' ? Building2 : House;
        return (
          <button
            key={job.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => {
              if (!selected) onChange(job);
            }}
            className={cn(
              'pressable-sm inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors disabled:opacity-50',
              selected
                ? 'border-accent bg-[var(--accent-soft)] text-accent'
                : 'border-[var(--separator)] bg-[var(--fill)] text-[var(--secondary-label)]',
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">{job.name}</span>
          </button>
        );
      })}
    </div>
  );
}
