import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Sheet } from '../../components/ui/Sheet';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Field, TextInput } from '../../components/ui/Field';
import { addAdjustment } from '../../data/repositories/adjustmentRepo';
import type { Adjustment } from '../../domain/types';
import { formatMonthKey } from '../../lib/format';
import { t } from '../../lib/i18n';
import { errorMessage, roundTo } from '../../lib/utils';
import { useUIStore } from '../../store/ui';

interface AdjustmentSheetProps {
  open: boolean;
  month: string;
  currency: string;
  onClose: () => void;
  onSaved: () => void;
}

type AdjustmentKind = Adjustment['kind'];

/** Add a manual bonus or deduction to a month. */
export function AdjustmentSheet({
  open,
  month,
  currency,
  onClose,
  onSaved,
}: AdjustmentSheetProps) {
  const pushToast = useUIStore((state) => state.pushToast);
  const [kind, setKind] = useState<AdjustmentKind>('bonus');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const initRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      initRef.current = null;
      return;
    }
    const key = month;
    if (initRef.current === key) return;
    initRef.current = key;
    setKind('bonus');
    setAmount('');
    setReason('');
    setError(null);
  }, [open, month]);

  async function handleSave(): Promise<void> {
    if (saving) return;
    setError(null);

    const parsed = Number(amount.trim().replace(',', '.'));
    const rounded = Number.isFinite(parsed) ? roundTo(parsed, 2) : 0;
    if (!(rounded > 0)) {
      setError(t('salary.amountInvalid'));
      return;
    }
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setError(t('salary.reasonRequired'));
      return;
    }

    setSaving(true);
    try {
      await addAdjustment({ month, kind, amount: rounded, reason: trimmedReason });
      pushToast(t('salary.adjustmentAdded'), 'success');
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('salary.addAdjustment')}
      description={formatMonthKey(month)}
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" size="lg" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button
            className="flex-1"
            size="lg"
            variant="primary"
            loading={saving}
            onClick={() => {
              void handleSave();
            }}
          >
            {t('common.save')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <SegmentedControl<AdjustmentKind>
          ariaLabel={t('common.status')}
          value={kind}
          onChange={setKind}
          options={[
            {
              value: 'bonus',
              label: t('salary.bonus'),
              icon: <Plus className="h-4 w-4" aria-hidden />,
            },
            {
              value: 'deduction',
              label: t('salary.deduction'),
              icon: <Minus className="h-4 w-4" aria-hidden />,
            },
          ]}
        />

        <Field
          label={t('salary.amount')}
          trailing={
            <span className="text-[12px] font-medium text-[var(--tertiary-label)]">{currency}</span>
          }
        >
          <TextInput
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="0.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            invalid={Boolean(error)}
          />
        </Field>

        <Field label={t('common.reason')}>
          <TextInput
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('salary.reasonPlaceholder')}
            maxLength={200}
            invalid={Boolean(error)}
          />
        </Field>

        {error && (
          <p className="text-[13px] font-medium text-red" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
