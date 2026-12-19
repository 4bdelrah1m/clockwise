import { Delete } from 'lucide-react';
import { t } from '../../lib/i18n';

interface PinKeypadProps {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  disabled?: boolean;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function PinKeypad({ onDigit, onBackspace, onClear, disabled = false }: PinKeypadProps) {
  const keyClass =
    'pressable flex h-[60px] w-full max-w-[84px] items-center justify-center rounded-full bg-[var(--fill-2)] text-[26px] font-medium tabular-nums text-label active:bg-[var(--fill)] disabled:opacity-40';

  return (
    <div className="mx-auto grid w-full max-w-[300px] grid-cols-3 gap-x-5 gap-y-3" aria-label={t('pin.title')}>
      {KEYS.map((key) => (
        <button
          key={key}
          type="button"
          className={keyClass}
          disabled={disabled}
          onClick={() => onDigit(key)}
        >
          {key}
        </button>
      ))}
      <button type="button" className="pressable min-h-[44px] text-[13px] font-medium text-[var(--secondary-label)] disabled:opacity-40" disabled={disabled} onClick={onClear}>
        {t('pin.clear')}
      </button>
      <button type="button" className={keyClass} disabled={disabled} onClick={() => onDigit('0')}>
        0
      </button>
      <button
        type="button"
        aria-label={t('pin.delete')}
        className="pressable flex h-[60px] w-full max-w-[84px] items-center justify-center justify-self-center rounded-full text-[var(--secondary-label)] disabled:opacity-40"
        disabled={disabled}
        onClick={onBackspace}
      >
        <Delete className="h-6 w-6" aria-hidden />
      </button>
    </div>
  );
}
