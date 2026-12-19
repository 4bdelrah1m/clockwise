import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Coins, HeartPulse, Save, Wallet } from 'lucide-react';
import { SubHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { useLeavesForYear, useSettings } from '../../data/hooks';
import { updateSettings } from '../../data/repositories/settingsRepo';
import type { LeaveType } from '../../domain/types';
import { t, type TranslationKey } from '../../lib/i18n';
import { errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';
import { ConfigPageSkeleton, FormSection, NumberField } from './parts';

interface BalanceDraft {
  annual: string;
  sick: string;
}

type BalanceField = keyof BalanceDraft;

const LEAVE_TYPES: {
  type: LeaveType;
  icon: typeof Wallet;
  tone: 'green' | 'red' | 'orange' | 'purple';
  paid: boolean;
}[] = [
  { type: 'annual', icon: CalendarDays, tone: 'purple', paid: true },
  { type: 'paid', icon: Wallet, tone: 'green', paid: true },
  { type: 'sick', icon: HeartPulse, tone: 'orange', paid: true },
  { type: 'unpaid', icon: Coins, tone: 'red', paid: false },
];

const TONE_CLASSES: Record<string, string> = {
  green: 'bg-[var(--green-soft)] text-green',
  red: 'bg-[var(--red-soft)] text-red',
  orange: 'bg-[var(--orange-soft)] text-orange',
  purple: 'bg-[var(--purple-soft)] text-purple',
};

export function LeaveBalancesPage() {
  const navigate = useNavigate();
  const settings = useSettings();
  const year = new Date().getFullYear();
  const leaves = useLeavesForYear(year);
  const pushToast = useUIStore((state) => state.pushToast);

  const [draft, setDraft] = useState<BalanceDraft | null>(null);
  const [errors, setErrors] = useState<Partial<Record<BalanceField | 'form', TranslationKey>>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings && draft === null) {
      setDraft({
        annual: String(settings.annualLeaveBalance),
        sick: String(settings.sickLeaveBalance),
      });
    }
  }, [settings, draft]);

  const used = useMemo(() => {
    const result: Record<LeaveType, number> = { annual: 0, paid: 0, sick: 0, unpaid: 0 };
    for (const leave of leaves ?? []) result[leave.type] += 1;
    return result;
  }, [leaves]);

  if (!settings || !draft || leaves === undefined) {
    return (
      <>
        <SubHeader title={t('admin.leaves.title')} onBack={() => navigate('/admin')} />
        <ConfigPageSkeleton />
      </>
    );
  }

  function update(field: BalanceField, value: string): void {
    setDraft((previous) => (previous ? { ...previous, [field]: value } : previous));
    setErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }

  async function handleSave(): Promise<void> {
    if (!draft) return;
    const nextErrors: Partial<Record<BalanceField | 'form', TranslationKey>> = {};
    const annual = Number(draft.annual.trim() === '' ? Number.NaN : draft.annual);
    const sick = Number(draft.sick.trim() === '' ? Number.NaN : draft.sick);
    if (!Number.isFinite(annual) || annual < 0 || annual > 366) {
      nextErrors.annual = 'admin.leaves.err';
    }
    if (!Number.isFinite(sick) || sick < 0 || sick > 366) {
      nextErrors.sick = 'admin.leaves.err';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      pushToast(t('admin.config.invalid'), 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await updateSettings({ annualLeaveBalance: annual, sickLeaveBalance: sick });
      setDraft({ annual: String(saved.annualLeaveBalance), sick: String(saved.sickLeaveBalance) });
      pushToast(t('admin.leaves.saved'), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SubHeader title={t('admin.leaves.title')} onBack={() => navigate('/admin')} />

      <div className="space-y-5 px-4 pb-6 pt-4">
        <p className="px-1 text-[13px] leading-5 text-[var(--secondary-label)]">
          {t('admin.leaves.hint')}
        </p>

        <FormSection title={t('admin.leaves.balancesTitle')}>
          <div className="space-y-1">
            <NumberField
              label={t('admin.leaves.annual')}
              value={draft.annual}
              onChange={(value) => update('annual', value)}
              unit={t('common.days')}
              error={errors.annual ? t(errors.annual) : undefined}
            />
            <p className="text-[12px] text-[var(--tertiary-label)]">
              {t('admin.leaves.balance', {
                used: used.annual,
                total: settings.annualLeaveBalance,
                year,
              })}
            </p>
          </div>
          <div className="space-y-1 border-t border-[var(--separator)] pt-4">
            <NumberField
              label={t('admin.leaves.sick')}
              value={draft.sick}
              onChange={(value) => update('sick', value)}
              unit={t('common.days')}
              error={errors.sick ? t(errors.sick) : undefined}
            />
            <p className="text-[12px] text-[var(--tertiary-label)]">
              {t('admin.leaves.balance', {
                used: used.sick,
                total: settings.sickLeaveBalance,
                year,
              })}
            </p>
          </div>
          <Button
            variant="primary"
            fullWidth
            loading={saving}
            icon={<Save className="h-4 w-4" aria-hidden />}
            onClick={() => {
              void handleSave();
            }}
          >
            {t('common.save')}
          </Button>
        </FormSection>

        <section className="space-y-2">
          <h2 className="ms-4 text-[13px] font-medium uppercase tracking-[0.02em] text-[var(--secondary-label)]">
            {t('admin.leaves.typesTitle')}
          </h2>
          <Card padded={false}>
            <ul className="divide-y divide-[var(--separator)]">
              {LEAVE_TYPES.map(({ type, icon: Icon, tone, paid }) => (
                <li key={type} className="flex items-center gap-3 px-4 py-3">
                  <span
                    className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] ${TONE_CLASSES[tone]}`}
                    aria-hidden
                  >
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-[15px] font-medium text-label">
                        {t(`calendar.leave.${type}` as TranslationKey)}
                      </p>
                      <Chip tone={paid ? 'green' : 'red'}>
                        {paid ? t('admin.leaves.paid') : t('admin.leaves.unpaid')}
                      </Chip>
                    </div>
                    <p className="mt-0.5 text-[12px] leading-4 text-[var(--secondary-label)]">
                      {type === 'unpaid'
                        ? t('admin.leaves.unpaidDesc')
                        : type === 'paid'
                          ? t('admin.leaves.paidDesc')
                          : t('admin.leaves.balance', {
                              used: used[type],
                              total: type === 'annual' ? settings.annualLeaveBalance : settings.sickLeaveBalance,
                              year,
                            })}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
    </>
  );
}
