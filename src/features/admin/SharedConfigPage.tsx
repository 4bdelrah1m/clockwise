import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { CalendarCheck2, Save, SlidersHorizontal } from 'lucide-react';
import { SubHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { useConfigs, useHolidays, useSettings } from '../../data/hooks';
import { updateSettings } from '../../data/repositories/settingsRepo';
import { sharedConfigSchema } from '../../data/schemas';
import type {
  AppSettings,
  DailyRateFormula,
  RoundingRule,
  SharedConfig,
  WeekStartsOn,
} from '../../domain/types';
import { isWeekendDate, monthDateKeys, toMonthKey } from '../../domain/dates';
import { currencySymbol, formatMoney, formatMonthKey } from '../../lib/format';
import { t, type TranslationKey } from '../../lib/i18n';
import { cn, errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';
import { ConfigPageSkeleton, FormSection, NumberField, SelectField, TextField } from './parts';

type FormulaType = DailyRateFormula['type'];

interface SharedDraft {
  baseSalary: string;
  currency: string;
  locale: string;
  dateFormat: string;
  formulaType: FormulaType;
  customDays: string;
  rounding: RoundingRule;
  weekStartsOn: string;
  weekendDays: number[];
}

type SharedField = keyof SharedDraft | 'form';
type SharedErrors = Partial<Record<SharedField, TranslationKey>>;

const DATE_FORMATS = [
  'MMM d, yyyy',
  'dd MMM yyyy',
  'MMMM d, yyyy',
  'MM/dd/yyyy',
  'dd/MM/yyyy',
  'yyyy-MM-dd',
  'd MMMM yyyy',
];

const WEEKDAY_KEYS = [
  'admin.shared.weekday.0',
  'admin.shared.weekday.1',
  'admin.shared.weekday.2',
  'admin.shared.weekday.3',
  'admin.shared.weekday.4',
  'admin.shared.weekday.5',
  'admin.shared.weekday.6',
] as const;

const WEEKDAY_SHORT_KEYS = [
  'admin.shared.weekdayShort.0',
  'admin.shared.weekdayShort.1',
  'admin.shared.weekdayShort.2',
  'admin.shared.weekdayShort.3',
  'admin.shared.weekdayShort.4',
  'admin.shared.weekdayShort.5',
  'admin.shared.weekdayShort.6',
] as const;

function toDraft(settings: AppSettings): SharedDraft {
  return {
    baseSalary: String(settings.baseSalary),
    currency: settings.currency,
    locale: settings.locale,
    dateFormat: settings.dateFormat,
    formulaType: settings.dailyRateFormula.type,
    customDays:
      settings.dailyRateFormula.type === 'customDays'
        ? String(settings.dailyRateFormula.days)
        : '26',
    rounding: settings.rounding,
    weekStartsOn: String(settings.weekStartsOn),
    weekendDays: [...settings.weekendDays],
  };
}

function toNumber(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === '') return Number.NaN;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : Number.NaN;
}

function isValidLocale(locale: string): boolean {
  try {
    new Intl.NumberFormat(locale);
    return locale.length >= 2 && locale.length <= 35;
  } catch {
    return false;
  }
}

function isValidCurrency(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat('en-US', { style: 'currency', currency: code });
    return true;
  } catch {
    return false;
  }
}

function validate(draft: SharedDraft): { values: SharedConfig | null; errors: SharedErrors } {
  const errors: SharedErrors = {};
  const baseSalary = toNumber(draft.baseSalary);
  if (!Number.isFinite(baseSalary) || baseSalary < 0) errors.baseSalary = 'admin.shared.err.salary';

  const currency = draft.currency.trim().toUpperCase();
  if (!isValidCurrency(currency)) errors.currency = 'admin.shared.err.currency';

  const locale = draft.locale.trim();
  if (!isValidLocale(locale)) errors.locale = 'admin.shared.err.locale';

  if (!draft.dateFormat.trim()) errors.dateFormat = 'admin.shared.err.dateFormat';

  let customDays = 26;
  if (draft.formulaType === 'customDays') {
    customDays = toNumber(draft.customDays);
    if (!Number.isFinite(customDays) || customDays <= 0 || customDays > 366) {
      errors.customDays = 'admin.shared.err.customDays';
    }
  }

  const weekendDays = [...new Set(draft.weekendDays)].sort((a, b) => a - b);
  if (weekendDays.length === 0) errors.weekendDays = 'admin.shared.err.weekend';

  const weekStartsOn = Number(draft.weekStartsOn);
  if (!Number.isInteger(weekStartsOn) || weekStartsOn < 0 || weekStartsOn > 6) {
    errors.form = 'admin.config.invalid';
  }

  if (Object.keys(errors).length > 0) return { values: null, errors };

  const dailyRateFormula: DailyRateFormula =
    draft.formulaType === 'workingDays'
      ? { type: 'workingDays' }
      : draft.formulaType === 'fixed30'
        ? { type: 'fixed30' }
        : { type: 'customDays', days: customDays };

  const candidate = {
    baseSalary,
    currency,
    locale,
    dateFormat: draft.dateFormat,
    dailyRateFormula,
    rounding: draft.rounding,
    weekStartsOn: weekStartsOn as WeekStartsOn,
    weekendDays,
    annualLeaveBalance: 0,
    sickLeaveBalance: 0,
  };

  // Validate the shared fields against the same schema used for writes.
  const parsed = sharedConfigSchema.safeParse({ ...candidate, annualLeaveBalance: 0, sickLeaveBalance: 0 });
  if (!parsed.success) {
    return { values: null, errors: { form: 'admin.config.invalid' } };
  }
  return { values: parsed.data, errors };
}

export function SharedConfigPage() {
  const navigate = useNavigate();
  const settings = useSettings();
  const holidays = useHolidays();
  const configs = useConfigs();
  const pushToast = useUIStore((state) => state.pushToast);

  const [draft, setDraft] = useState<SharedDraft | null>(null);
  const [errors, setErrors] = useState<SharedErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings && draft === null) setDraft(toDraft(settings));
  }, [settings, draft]);

  const currentMonth = toMonthKey(new Date());
  const holidayKeys = useMemo(
    () => new Set((holidays ?? []).map((holiday) => holiday.date)),
    [holidays],
  );

  if (!settings || !configs || !draft) {
    return (
      <>
        <SubHeader title={t('admin.sharedConfig')} onBack={() => navigate('/admin')} />
        <ConfigPageSkeleton />
      </>
    );
  }

  const errorCount = Object.keys(errors).length;

  function update<K extends keyof SharedDraft>(key: K, value: SharedDraft[K]): void {
    setDraft((previous) => (previous ? { ...previous, [key]: value } : previous));
    setErrors((previous) => {
      if (!(key in previous) && !('form' in previous)) return previous;
      const next: SharedErrors = { ...previous };
      delete next[key as SharedField];
      delete next.form;
      return next;
    });
  }

  function errorFor(field: SharedField): string | undefined {
    const key = errors[field];
    return key ? t(key) : undefined;
  }

  // Live example: working days and daily rate in the current month.
  const weekendPreview = draft.weekendDays.length > 0 ? draft.weekendDays : settings.weekendDays;
  const workingDays = monthDateKeys(currentMonth).filter(
    (date) => !isWeekendDate(date, weekendPreview) && !holidayKeys.has(date),
  ).length;
  const basePreview = Number.isFinite(toNumber(draft.baseSalary))
    ? Math.max(0, toNumber(draft.baseSalary))
    : 0;
  const customDaysPreview =
    draft.formulaType === 'customDays' && toNumber(draft.customDays) > 0
      ? toNumber(draft.customDays)
      : workingDays;
  const divisorPreview =
    draft.formulaType === 'workingDays' || draft.formulaType === 'customDays'
      ? workingDays > 0
        ? draft.formulaType === 'workingDays'
          ? workingDays
          : customDaysPreview
        : 0
      : 30;
  const dailyRatePreview = divisorPreview > 0 ? basePreview / divisorPreview : 0;
  const previewCurrency = isValidCurrency(draft.currency.trim().toUpperCase())
    ? draft.currency.trim().toUpperCase()
    : settings.currency;
  const previewLocale = isValidLocale(draft.locale.trim()) ? draft.locale.trim() : settings.locale;
  const symbol = currencySymbol(previewCurrency, previewLocale);

  async function handleSave(): Promise<void> {
    if (!draft || !settings) return;
    const result = validate(draft);
    setErrors(result.errors);
    setAttempted(true);
    if (!result.values) {
      pushToast(t('admin.config.invalid'), 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await updateSettings({
        ...result.values,
        // Leave balances are edited on their own page; keep the stored values.
        annualLeaveBalance: settings.annualLeaveBalance,
        sickLeaveBalance: settings.sickLeaveBalance,
      });
      setDraft(toDraft(saved));
      setErrors({});
      setAttempted(false);
      pushToast(t('admin.shared.saved'), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  const weekOrder = Array.from({ length: 7 }, (_, index) => (Number(draft.weekStartsOn) + index) % 7);

  return (
    <>
      <SubHeader title={t('admin.sharedConfig')} onBack={() => navigate('/admin')} />

      <div className="space-y-5 px-4 pb-6 pt-4">
        <div className="flex items-start gap-3 px-1">
          <span
            className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-accent"
            aria-hidden
          >
            <SlidersHorizontal className="h-5 w-5" />
          </span>
          <p className="text-[13px] leading-5 text-[var(--secondary-label)]">
            {t('admin.config.futureNote')}
          </p>
        </div>

        {attempted && errorCount > 0 && (
          <div
            className="rounded-2xl border border-[var(--red-soft)] bg-[var(--red-soft)] px-4 py-3 text-[13px] font-medium text-red"
            role="alert"
          >
            {errors.form ? t(errors.form) : t('admin.config.invalid')}
          </div>
        )}

        <FormSection>
          <NumberField
            label={t('admin.shared.baseSalary')}
            value={draft.baseSalary}
            onChange={(value) => update('baseSalary', value)}
            unit={symbol}
            error={errorFor('baseSalary')}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label={t('admin.shared.currency')}
              value={draft.currency}
              onChange={(value) =>
                update(
                  'currency',
                  value
                    .toUpperCase()
                    .replace(/[^A-Z]/g, '')
                    .slice(0, 3),
                )
              }
              hint={t('admin.shared.currencyHint')}
              error={errorFor('currency')}
              maxLength={3}
              placeholder="USD"
            />
            <TextField
              label={t('admin.shared.locale')}
              value={draft.locale}
              onChange={(value) => update('locale', value)}
              hint={t('admin.shared.localeHint')}
              error={errorFor('locale')}
              placeholder="en-US"
              maxLength={35}
            />
          </div>
        </FormSection>

        <FormSection title={t('admin.shared.dailyRateFormula')}>
          <SelectField
            label={t('admin.shared.dailyRateFormula')}
            value={draft.formulaType}
            onChange={(value) => update('formulaType', value as FormulaType)}
            options={[
              { value: 'workingDays', label: t('admin.shared.formula.workingDays') },
              { value: 'fixed30', label: t('admin.shared.formula.fixed30') },
              { value: 'customDays', label: t('admin.shared.formula.customDays') },
            ]}
          />
          {draft.formulaType === 'customDays' && (
            <NumberField
              label={t('admin.shared.customDays')}
              value={draft.customDays}
              onChange={(value) => update('customDays', value)}
              unit={t('common.days')}
              error={errorFor('customDays')}
            />
          )}
          <div className="rounded-2xl bg-[var(--fill-2)] px-4 py-3">
            <div className="flex items-start gap-2.5">
              <CalendarCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
              <div className="space-y-1 text-[13px] leading-5">
                {workingDays > 0 ? (
                  <p className="text-label">
                    {t('admin.shared.workingDaysExample', {
                      month: formatMonthKey(currentMonth, 'MMMM yyyy'),
                      working: workingDays,
                      rate: formatMoney(dailyRatePreview, previewCurrency, previewLocale),
                    })}
                  </p>
                ) : (
                  <p className="text-orange">{t('admin.shared.workingDaysZero')}</p>
                )}
                <p className="text-[12px] text-[var(--secondary-label)]">
                  {t('admin.shared.salaryPreview', {
                    rate: formatMoney(dailyRatePreview, previewCurrency, previewLocale),
                    base: formatMoney(basePreview, previewCurrency, previewLocale),
                  })}
                </p>
              </div>
            </div>
          </div>
        </FormSection>

        <FormSection title={t('admin.shared.rounding')}>
          <SelectField
            label={t('admin.shared.rounding')}
            value={draft.rounding}
            onChange={(value) => update('rounding', value as RoundingRule)}
            options={[
              { value: 'nearest', label: t('admin.shared.rounding.nearest') },
              { value: 'up', label: t('admin.shared.rounding.up') },
              { value: 'down', label: t('admin.shared.rounding.down') },
              { value: 'none', label: t('admin.shared.rounding.none') },
            ]}
            hint={t('admin.shared.roundingHint')}
          />
          <SelectField
            label={t('admin.shared.dateFormat')}
            value={draft.dateFormat}
            onChange={(value) => update('dateFormat', value)}
            options={DATE_FORMATS.map((pattern) => {
              let example = pattern;
              try {
                example = format(new Date(), pattern);
              } catch {
                // Keep the raw pattern if date-fns rejects it.
              }
              return { value: pattern, label: `${pattern} · ${example}` };
            })}
            hint={t('admin.shared.dateFormatHint')}
            error={errorFor('dateFormat')}
          />
        </FormSection>

        <FormSection title={t('admin.shared.weekend')} footer={t('admin.shared.weekendHint')}>
          <div>
            <p className="mb-2 text-[13px] font-medium text-[var(--secondary-label)]">
              {t('admin.shared.weekend')}
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('admin.shared.weekend')}>
              {weekOrder.map((day) => {
                const selected = draft.weekendDays.includes(day);
                const shortKey = WEEKDAY_SHORT_KEYS[day] ?? 'admin.shared.weekdayShort.0';
                const longKey = WEEKDAY_KEYS[day] ?? 'admin.shared.weekday.0';
                return (
                  <button
                    key={day}
                    type="button"
                    role="switch"
                    aria-checked={selected}
                    aria-label={t(longKey)}
                    onClick={() =>
                      update(
                        'weekendDays',
                        selected
                          ? draft.weekendDays.filter((value) => value !== day)
                          : [...draft.weekendDays, day],
                      )
                    }
                    className={cn(
                      'pressable h-11 min-w-[46px] rounded-xl px-3 text-[14px] font-semibold transition-colors',
                      selected
                        ? 'bg-accent text-white'
                        : 'bg-[var(--fill-2)] text-[var(--secondary-label)]',
                    )}
                  >
                    {t(shortKey)}
                  </button>
                );
              })}
            </div>
            {errors.weekendDays && (
              <p className="mt-2 text-[12px] text-red" role="alert">
                {t(errors.weekendDays)}
              </p>
            )}
          </div>

          <SelectField
            label={t('admin.shared.weekStartsOn')}
            value={draft.weekStartsOn}
            onChange={(value) => update('weekStartsOn', value)}
            options={[0, 1, 2, 3, 4, 5, 6].map((day) => ({
              value: String(day),
              label: t(WEEKDAY_KEYS[day] ?? 'admin.shared.weekday.0'),
            }))}
          />
        </FormSection>

        <div className="space-y-2 pt-1">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={saving}
            icon={<Save className="h-4 w-4" aria-hidden />}
            onClick={() => {
              void handleSave();
            }}
          >
            {t('common.save')}
          </Button>
          <p className="px-2 text-center text-[12px] leading-4 text-[var(--tertiary-label)]">
            {t('admin.config.futureNote')}
          </p>
        </div>
      </div>
    </>
  );
}
