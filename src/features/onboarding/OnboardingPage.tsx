import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calculator,
  Clock3,
  House,
  KeyRound,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Field, TextInput } from '../../components/ui/Field';
import {
  CONFIG_EPOCH,
  defaultConfigFor,
  REMOTE_JOB_ID,
  ONSITE_JOB_ID,
  saveModeConfigVersion,
} from '../../data/repositories/configRepo';
import { updateSettings } from '../../data/repositories/settingsRepo';
import type { AppSettings } from '../../domain/types';
import { hashPin, isValidPin, PIN_ITERATIONS } from '../../lib/crypto';
import { t, type TranslationKey } from '../../lib/i18n';
import { cn, roundTo } from '../../lib/utils';
import { useUIStore } from '../../store/ui';

const TOTAL_STEPS = 4;
const LOCALE_SUGGESTIONS = ['en-US', 'en-GB', 'ar-EG', 'fr-FR', 'de-DE', 'es-ES'];

const FEATURES: Array<{ key: TranslationKey; icon: ReactNode; tone: string }> = [
  {
    key: 'onboarding.feature.private',
    icon: <ShieldCheck aria-hidden />,
    tone: 'bg-[var(--accent-soft)] text-accent',
  },
  {
    key: 'onboarding.feature.offline',
    icon: <WifiOff aria-hidden />,
    tone: 'bg-[var(--green-soft)] text-green',
  },
  {
    key: 'onboarding.feature.salary',
    icon: <Calculator aria-hidden />,
    tone: 'bg-[var(--purple-soft)] text-purple',
  },
];

const WEEKDAY_SHORT_KEYS: Record<number, TranslationKey> = {
  0: 'admin.shared.weekdayShort.0',
  1: 'admin.shared.weekdayShort.1',
  2: 'admin.shared.weekdayShort.2',
  3: 'admin.shared.weekdayShort.3',
  4: 'admin.shared.weekdayShort.4',
  5: 'admin.shared.weekdayShort.5',
  6: 'admin.shared.weekdayShort.6',
};

/** Monday-first ordering of weekday toggles. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

type Step = 0 | 1 | 2 | 3;

interface SalaryErrors {
  salary?: string;
  currency?: string;
  locale?: string;
}

function parseNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function StepHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em]">{title}</h1>
      <p className="mt-1.5 text-[14px] leading-5 text-[var(--secondary-label)]">{subtitle}</p>
    </div>
  );
}

/**
 * First-run setup. Four short steps collect the salary base, default work
 * hours, weekend days and (optionally) an Admin PIN, then persist everything
 * and mark onboarding complete. Lives outside the tabbed AppShell.
 */
export function OnboardingPage() {
  const navigate = useNavigate();
  const pushToast = useUIStore((state) => state.pushToast);

  const [step, setStep] = useState<Step>(0);

  // Salary
  const [baseSalary, setBaseSalary] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [locale, setLocale] = useState('en-US');
  const [salaryErrors, setSalaryErrors] = useState<SalaryErrors>({});

  // Hours & weekend
  const [remoteHours, setRemoteHours] = useState('8');
  const [remoteAllowance, setRemoteAllowance] = useState('0');
  const [onsiteHours, setOnsiteHours] = useState('8');
  const [onsiteAllowance, setOnsiteAllowance] = useState('0');
  const [weekendDays, setWeekendDays] = useState<number[]>([0, 6]);
  const [hoursError, setHoursError] = useState<string | null>(null);

  // PIN
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [step]);

  function goTo(next: Step): void {
    setFinishError(null);
    setStep(next);
  }

  function validateSalary(): boolean {
    const errors: SalaryErrors = {};
    const parsed = parseNumber(baseSalary);
    if (parsed === null || parsed < 0) errors.salary = t('onboarding.err.salary');
    if (!/^[A-Z]{3}$/.test(currency.trim().toUpperCase())) {
      errors.currency = t('onboarding.err.currency');
    }
    const loc = locale.trim();
    let localeValid = false;
    if (loc) {
      try {
        new Intl.NumberFormat(loc);
        localeValid = true;
      } catch {
        localeValid = false;
      }
    }
    if (!localeValid) errors.locale = t('onboarding.err.locale');
    setSalaryErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function validateHours(): boolean {
    const remoteH = parseNumber(remoteHours);
    const onsiteH = parseNumber(onsiteHours);
    const remoteA = parseNumber(remoteAllowance);
    const onsiteA = parseNumber(onsiteAllowance);
    if (
      remoteH === null ||
      remoteH < 1 ||
      remoteH > 24 ||
      onsiteH === null ||
      onsiteH < 1 ||
      onsiteH > 24
    ) {
      setHoursError(t('onboarding.err.hours'));
      return false;
    }
    if (remoteA === null || remoteA < 0 || onsiteA === null || onsiteA < 0) {
      setHoursError(t('onboarding.err.allowance'));
      return false;
    }
    if (weekendDays.length === 0) {
      setHoursError(t('onboarding.err.weekend'));
      return false;
    }
    setHoursError(null);
    return true;
  }

  function handleContinue(): void {
    if (step === 0) {
      goTo(1);
    } else if (step === 1) {
      if (validateSalary()) {
        setPinError(null);
        goTo(2);
      }
    } else if (step === 2) {
      if (validateHours()) {
        setPinError(null);
        setFinishError(null);
        goTo(3);
      }
    }
  }

  function handleBack(): void {
    if (step === 1) goTo(0);
    else if (step === 2) goTo(1);
    else if (step === 3) {
      setPinError(null);
      goTo(2);
    }
  }

  function toggleWeekend(day: number): void {
    setHoursError(null);
    setWeekendDays((prev) => {
      if (prev.includes(day)) {
        return prev.length === 1 ? prev : prev.filter((value) => value !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  }

  async function handleFinish(skipPin: boolean): Promise<void> {
    if (saving) return;
    setFinishError(null);
    setPinError(null);

    if (!skipPin) {
      if (!isValidPin(pin)) {
        setPinError(t('onboarding.err.pin'));
        return;
      }
      if (pin !== confirmPin) {
        setPinError(t('onboarding.err.pinMismatch'));
        return;
      }
    }
    if (!validateSalary()) {
      setStep(1);
      return;
    }
    if (!validateHours()) {
      setStep(2);
      return;
    }

    setSaving(true);
    try {
      const remoteH = parseNumber(remoteHours) ?? 8;
      const onsiteH = parseNumber(onsiteHours) ?? 8;
      const remoteA = roundTo(parseNumber(remoteAllowance) ?? 0, 2);
      const onsiteA = roundTo(parseNumber(onsiteAllowance) ?? 0, 2);

await saveModeConfigVersion(
        REMOTE_JOB_ID,
        'remote',
        { ...defaultConfigFor('remote'), requiredHours: remoteH, dailyAllowance: remoteA },
        CONFIG_EPOCH,
      );
      await saveModeConfigVersion(
        ONSITE_JOB_ID,
        'onsite',
        { ...defaultConfigFor('onsite'), requiredHours: onsiteH, dailyAllowance: onsiteA },
        CONFIG_EPOCH,
      );

      let pinUpdate: Partial<AppSettings> = {};
      if (!skipPin) {
        const hashed = await hashPin(pin, PIN_ITERATIONS);
        pinUpdate = {
          pinHash: hashed.hash,
          pinSalt: hashed.salt,
          pinIterations: hashed.iterations,
          pinLength: pin.length,
        };
      }

      await updateSettings({
        baseSalary: roundTo(parseNumber(baseSalary) ?? 0, 2),
        currency: currency.trim().toUpperCase(),
        locale: locale.trim(),
        weekendDays: [...weekendDays].sort((a, b) => a - b),
        ...pinUpdate,
        onboardingComplete: true,
      });

      pushToast(t('onboarding.done'), 'success');
      navigate('/today', { replace: true });
    } catch {
      setFinishError(t('onboarding.finishError'));
    } finally {
      setSaving(false);
    }
  }

  /* ----------------------------- step bodies ----------------------------- */

  const modeCards: Array<{
    mode: 'remote' | 'onsite';
    label: string;
    icon: ReactNode;
    tone: string;
    hours: string;
    setHours: (value: string) => void;
    allowance: string;
    setAllowance: (value: string) => void;
  }> = [
    {
      mode: 'remote',
      label: t('onboarding.hours.remote'),
      icon: <House className="h-4 w-4" aria-hidden />,
      tone: 'bg-[var(--accent-soft)] text-accent',
      hours: remoteHours,
      setHours: setRemoteHours,
      allowance: remoteAllowance,
      setAllowance: setRemoteAllowance,
    },
    {
      mode: 'onsite',
      label: t('onboarding.hours.onsite'),
      icon: <Building2 className="h-4 w-4" aria-hidden />,
      tone: 'bg-[var(--green-soft)] text-green',
      hours: onsiteHours,
      setHours: setOnsiteHours,
      allowance: onsiteAllowance,
      setAllowance: setOnsiteAllowance,
    },
  ];

  function renderStep(): ReactNode {
    if (step === 0) {
      return (
        <div className="flex flex-col items-center text-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-[26px] bg-accent text-white shadow-[0_18px_50px_-16px_var(--accent)]">
            <Clock3 className="h-10 w-10" aria-hidden />
          </div>
          <h1 className="mt-5 text-balance text-[30px] font-bold leading-[1.12] tracking-[-0.035em]">
            {t('onboarding.welcome')}
          </h1>
          <p className="mt-2 max-w-[320px] text-[15px] leading-6 text-[var(--secondary-label)]">
            {t('onboarding.tagline')}
          </p>
          <ul className="mt-7 w-full space-y-2.5 text-start">
            {FEATURES.map((feature) => (
              <li
                key={feature.key}
                className="flex items-start gap-3 rounded-2xl border border-[var(--separator)] bg-[var(--surface)] px-4 py-3"
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] [&>svg]:h-[17px] [&>svg]:w-[17px]',
                    feature.tone,
                  )}
                  aria-hidden
                >
                  {feature.icon}
                </span>
                <span className="text-[13.5px] leading-5 text-label">{t(feature.key)}</span>
              </li>
            ))}
          </ul>
        </div>
      );
    }

    if (step === 1) {
      return (
        <div className="space-y-4">
          <StepHeading title={t('onboarding.salary.title')} subtitle={t('onboarding.salary.subtitle')} />

          <Card className="space-y-4">
            <Field
              label={t('onboarding.salary.base')}
              error={salaryErrors.salary}
              htmlFor="onboarding-base"
            >
              <TextInput
                id="onboarding-base"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={baseSalary}
                onChange={(event) => {
                  setBaseSalary(event.target.value);
                  setSalaryErrors((prev) => ({ ...prev, salary: undefined }));
                }}
                invalid={Boolean(salaryErrors.salary)}
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field
                label={t('onboarding.salary.currency')}
                error={salaryErrors.currency}
                htmlFor="onboarding-currency"
              >
                <TextInput
                  id="onboarding-currency"
                  value={currency}
                  onChange={(event) => {
                    setCurrency(
                      event.target.value
                        .toUpperCase()
                        .replace(/[^A-Z]/g, '')
                        .slice(0, 3),
                    );
                    setSalaryErrors((prev) => ({ ...prev, currency: undefined }));
                  }}
                  placeholder="USD"
                  maxLength={3}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  invalid={Boolean(salaryErrors.currency)}
                />
              </Field>

              <Field
                label={t('onboarding.salary.locale')}
                error={salaryErrors.locale}
                htmlFor="onboarding-locale"
              >
                <TextInput
                  id="onboarding-locale"
                  value={locale}
                  onChange={(event) => {
                    setLocale(event.target.value);
                    setSalaryErrors((prev) => ({ ...prev, locale: undefined }));
                  }}
                  placeholder="en-US"
                  list="onboarding-locales"
                  autoCapitalize="off"
                  autoComplete="off"
                  spellCheck={false}
                  invalid={Boolean(salaryErrors.locale)}
                />
                <datalist id="onboarding-locales">
                  {LOCALE_SUGGESTIONS.map((suggestion) => (
                    <option key={suggestion} value={suggestion} />
                  ))}
                </datalist>
              </Field>
            </div>
          </Card>

          <p className="rounded-2xl bg-[var(--fill-2)] px-4 py-3 text-[12.5px] leading-5 text-[var(--secondary-label)]">
            {t('onboarding.salary.demoHint')}
          </p>
        </div>
      );
    }

    if (step === 2) {
      return (
        <div className="space-y-4">
          <StepHeading title={t('onboarding.hours.title')} subtitle={t('onboarding.hours.subtitle')} />

          {modeCards.map((card) => (
            <Card key={card.mode} className="space-y-3">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-[10px]',
                    card.tone,
                  )}
                  aria-hidden
                >
                  {card.icon}
                </span>
                <h2 className="text-[15px] font-semibold">{card.label}</h2>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label={t('onboarding.hours.required')}
                  htmlFor={`onboarding-${card.mode}-hours`}
                >
                  <TextInput
                    id={`onboarding-${card.mode}-hours`}
                    type="number"
                    inputMode="decimal"
                    min="1"
                    max="24"
                    step="0.25"
                    value={card.hours}
                    onChange={(event) => {
                      card.setHours(event.target.value);
                      setHoursError(null);
                    }}
                  />
                </Field>
                <Field
                  label={t('onboarding.hours.allowance')}
                  htmlFor={`onboarding-${card.mode}-allowance`}
                  trailing={
                    <span className="text-[11.5px] font-medium text-[var(--tertiary-label)]">
                      {currency.trim().toUpperCase() || '—'}
                    </span>
                  }
                >
                  <TextInput
                    id={`onboarding-${card.mode}-allowance`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={card.allowance}
                    onChange={(event) => {
                      card.setAllowance(event.target.value);
                      setHoursError(null);
                    }}
                  />
                </Field>
              </div>
            </Card>
          ))}

          <Card className="space-y-3">
            <div>
              <h2 className="text-[15px] font-semibold">{t('onboarding.hours.weekend')}</h2>
              <p className="mt-0.5 text-[12px] leading-4 text-[var(--tertiary-label)]">
                {t('admin.shared.weekendHint')}
              </p>
            </div>
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label={t('onboarding.hours.weekend')}
            >
              {WEEK_ORDER.map((day) => {
                const selected = weekendDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleWeekend(day)}
                    className={cn(
                      'pressable min-h-11 min-w-[46px] rounded-full px-3 text-[13px] font-semibold',
                      selected
                        ? 'bg-accent text-white'
                        : 'bg-[var(--fill-2)] text-[var(--secondary-label)] hover:text-label',
                    )}
                  >
                    {t(WEEKDAY_SHORT_KEYS[day] ?? 'admin.shared.weekdayShort.0')}
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--purple-soft)] text-purple">
            <KeyRound className="h-8 w-8" aria-hidden />
          </div>
          <h1 className="mt-4 text-[28px] font-bold leading-tight tracking-[-0.03em]">
            {t('onboarding.pin.title')}
          </h1>
          <p className="mt-1.5 max-w-[320px] text-[14px] leading-5 text-[var(--secondary-label)]">
            {t('onboarding.pin.subtitle')}
          </p>
        </div>

        <Card className="space-y-3">
          <Field
            label={t('onboarding.pin.label')}
            error={pinError ?? undefined}
            htmlFor="onboarding-pin"
          >
            <TextInput
              id="onboarding-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="new-password"
              maxLength={6}
              value={pin}
              onChange={(event) => {
                setPin(event.target.value.replace(/\D/g, '').slice(0, 6));
                setPinError(null);
              }}
              placeholder="••••"
              className="text-center text-[22px] tracking-[0.5em] tnum"
              invalid={Boolean(pinError)}
            />
          </Field>
          <Field label={t('onboarding.pin.confirm')} htmlFor="onboarding-pin-confirm">
            <TextInput
              id="onboarding-pin-confirm"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="new-password"
              maxLength={6}
              value={confirmPin}
              onChange={(event) => {
                setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 6));
                setPinError(null);
              }}
              placeholder="••••"
              className="text-center text-[22px] tracking-[0.5em] tnum"
              invalid={Boolean(pinError)}
            />
          </Field>
          <p className="text-[12px] leading-4 text-[var(--tertiary-label)]">
            {t('admin.pin.hint')}
          </p>
        </Card>
      </div>
    );
  }

  /* -------------------------------- render ------------------------------- */

  return (
    <div className="app-shell flex flex-col">
      <div className="flex flex-1 flex-col px-5 pb-[calc(var(--safe-bottom)+20px)] pt-[calc(var(--safe-top)+18px)]">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-accent text-white">
              <Clock3 className="h-4 w-4" aria-hidden />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.01em]">{t('app.name')}</span>
          </div>
          {step > 0 && (
            <span className="text-[12px] font-medium text-[var(--secondary-label)]">
              {t('onboarding.step', { current: step + 1, total: TOTAL_STEPS })}
            </span>
          )}
        </header>

        <div className="mt-4 flex gap-1.5" aria-hidden>
          {Array.from({ length: TOTAL_STEPS }, (_, index) => (
            <span
              key={index}
              className={cn(
                'h-1 flex-1 rounded-full transition-colors duration-300',
                index <= step ? 'bg-accent' : 'bg-[var(--fill)]',
              )}
            />
          ))}
        </div>

        <main
          className={cn(
            'flex flex-1 flex-col py-6',
            step === 2 ? 'justify-start' : 'justify-center',
          )}
        >
          <MotionConfig reducedMotion="user">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
              >
                {renderStep()}
              </motion.div>
            </AnimatePresence>
          </MotionConfig>
        </main>

        <footer className="space-y-2.5 pt-2">
          {step === 0 && (
            <Button
              fullWidth
              size="lg"
              variant="primary"
              icon={<ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden />}
              onClick={handleContinue}
            >
              {t('onboarding.getStarted')}
            </Button>
          )}

          {step === 1 && (
            <div className="flex gap-2">
              <Button
                className="flex-1"
                size="lg"
                icon={<ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />}
                onClick={handleBack}
              >
                {t('common.back')}
              </Button>
              <Button className="flex-[1.4]" size="lg" variant="primary" onClick={handleContinue}>
                {t('common.continue')}
              </Button>
            </div>
          )}

          {step === 2 && (
            <>
              {hoursError && (
                <p className="text-center text-[13px] font-medium text-red" role="alert">
                  {hoursError}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  size="lg"
                  icon={<ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />}
                  onClick={handleBack}
                >
                  {t('common.back')}
                </Button>
                <Button
                  className="flex-[1.4]"
                  size="lg"
                  variant="primary"
                  onClick={handleContinue}
                >
                  {t('common.continue')}
                </Button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              {(pinError ?? finishError) && (
                <p className="text-center text-[13px] font-medium text-red" role="alert">
                  {pinError ?? finishError}
                </p>
              )}
              <Button
                fullWidth
                size="lg"
                variant="primary"
                loading={saving}
                onClick={() => {
                  void handleFinish(false);
                }}
              >
                {t('onboarding.finish')}
              </Button>
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  size="lg"
                  disabled={saving}
                  icon={<ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />}
                  onClick={handleBack}
                >
                  {t('common.back')}
                </Button>
                <Button
                  className="flex-1"
                  size="lg"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                    void handleFinish(true);
                  }}
                >
                  {t('onboarding.pin.skip')}
                </Button>
              </div>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
