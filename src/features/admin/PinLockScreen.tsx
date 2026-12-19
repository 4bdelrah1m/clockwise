import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Lock } from 'lucide-react';
import type { AppSettings } from '../../domain/types';
import { verifyPin } from '../../lib/crypto';
import { useSecurityStore } from '../../store/security';
import { PinKeypad } from './PinKeypad';
import { t } from '../../lib/i18n';
import { cn, haptic } from '../../lib/utils';

export function PinLockScreen({ settings }: { settings: AppSettings }) {
  const unlock = useSecurityStore((state) => state.unlock);
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pinRef = useRef('');
  const busyRef = useRef(false);
  const length = Math.min(6, Math.max(4, settings.pinLength ?? 4));

  function setPinValue(value: string): void {
    pinRef.current = value;
    setPin(value);
  }

  async function handleDigit(digit: string): Promise<void> {
    if (busyRef.current || pinRef.current.length >= length) return;
    const next = pinRef.current + digit;
    setPinValue(next);
    setError(false);
    if (next.length < length) return;

    busyRef.current = true;
    setChecking(true);
    try {
      const ok = await verifyPin(next, {
        hash: settings.pinHash ?? '',
        salt: settings.pinSalt ?? '',
        iterations: settings.pinIterations,
      });
      if (ok) {
        haptic(12);
        setChecking(false);
        unlock();
        return;
      }
      haptic(40);
      setError(true);
      setAttempt((value) => value + 1);
      setPinValue('');
      setChecking(false);
    } catch {
      setError(true);
      setAttempt((value) => value + 1);
      setPinValue('');
      setChecking(false);
    } finally {
      busyRef.current = false;
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-var(--tabbar-height)-28px)] flex-col items-center justify-center px-6 pb-6 pt-10">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-accent">
        <Lock className="h-7 w-7" aria-hidden />
      </div>
      <h1 className="text-[24px] font-bold tracking-[-0.025em]">{t('admin.locked.title')}</h1>
      <p className="mt-1 text-[14px] text-[var(--secondary-label)]">{t('admin.locked.subtitle')}</p>

      <motion.div
        key={attempt}
        animate={error ? { x: [0, -10, 10, -8, 8, 0] } : { x: 0 }}
        transition={{ duration: 0.38 }}
        className="mb-5 mt-7 flex items-center gap-3.5"
        role="status"
        aria-live="polite"
      >
        {Array.from({ length }).map((_, index) => (
          <span
            key={index}
            className={cn(
              'h-3.5 w-3.5 rounded-full border-2 transition-all',
              index < pin.length
                ? 'scale-110 border-accent bg-accent'
                : error
                  ? 'border-red bg-transparent'
                  : 'border-[var(--separator-strong)] bg-transparent',
            )}
          />
        ))}
        {checking && <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden />}
      </motion.div>

      <div className="h-6">
        {error && (
          <p className="text-[13px] font-medium text-red" role="alert">
            {t('admin.locked.wrong')}
          </p>
        )}
      </div>

      <PinKeypad
        disabled={checking}
        onDigit={(digit) => {
          void handleDigit(digit);
        }}
        onBackspace={() => {
          if (busyRef.current) return;
          setError(false);
          setPinValue(pinRef.current.slice(0, -1));
        }}
        onClear={() => {
          if (busyRef.current) return;
          setError(false);
          setPinValue('');
        }}
      />
    </div>
  );
}
