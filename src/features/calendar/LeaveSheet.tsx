import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, Check, Coffee, Thermometer, Wallet } from 'lucide-react';
import { Sheet } from '../../components/ui/Sheet';
import { Button } from '../../components/ui/Button';
import { ListGroup, ListRow } from '../../components/ui/ListGroup';
import { setLeave } from '../../data/repositories/leaveRepo';
import type { LeaveRecord, LeaveType } from '../../domain/types';
import { formatDateKey } from '../../lib/format';
import { t, type TranslationKey } from '../../lib/i18n';
import { errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';

interface LeaveSheetProps {
  open: boolean;
  date: string | null;
  existing?: LeaveRecord;
  /** True when a work record already exists on this day. */
  hasRecord: boolean;
  onClose: () => void;
  onSaved: () => void;
}

interface LeaveOption {
  type: LeaveType;
  labelKey: TranslationKey;
  descKey: TranslationKey;
  icon: ReactNode;
  tone: 'purple' | 'orange' | 'green' | 'gray';
}

const LEAVE_OPTIONS: LeaveOption[] = [
  {
    type: 'annual',
    labelKey: 'calendar.leave.annual',
    descKey: 'calendar.leave.annualDesc',
    icon: <CalendarDays aria-hidden />,
    tone: 'purple',
  },
  {
    type: 'sick',
    labelKey: 'calendar.leave.sick',
    descKey: 'calendar.leave.sickDesc',
    icon: <Thermometer aria-hidden />,
    tone: 'orange',
  },
  {
    type: 'paid',
    labelKey: 'calendar.leave.paid',
    descKey: 'calendar.leave.paidDesc',
    icon: <Coffee aria-hidden />,
    tone: 'green',
  },
  {
    type: 'unpaid',
    labelKey: 'calendar.leave.unpaid',
    descKey: 'calendar.leave.unpaidDesc',
    icon: <Wallet aria-hidden />,
    tone: 'gray',
  },
];

/** Pick the leave type for a single day. One leave record per day. */
export function LeaveSheet({
  open,
  date,
  existing,
  hasRecord,
  onClose,
  onSaved,
}: LeaveSheetProps) {
  const pushToast = useUIStore((state) => state.pushToast);
  const [type, setType] = useState<LeaveType>('annual');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !date) {
      initRef.current = null;
      return;
    }
    const key = `${date}|${existing?.id ?? 'new'}`;
    if (initRef.current === key) return;
    initRef.current = key;
    setType(existing?.type ?? 'annual');
    setError(null);
  }, [open, date, existing]);

  async function handleSave(): Promise<void> {
    if (!date || saving) return;
    setSaving(true);
    setError(null);
    try {
      await setLeave({
        date,
        type,
        ...(existing?.note ? { note: existing.note } : {}),
      });
      pushToast(t('calendar.leaveCreated'), 'success');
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
      title={t('calendar.markLeave')}
      description={date ? formatDateKey(date, 'EEEE, MMM d, yyyy') : undefined}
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
      <div className="space-y-3 pb-2">
        {hasRecord && (
          <p className="rounded-2xl border border-[var(--orange-soft)] bg-[var(--orange-soft)] p-3 text-[12.5px] leading-5 text-label">
            {t('calendar.leaveRecordWarning')}
          </p>
        )}

        <ListGroup ariaLabel={t('calendar.leaveType')}>
          {LEAVE_OPTIONS.map((option) => (
            <ListRow
              key={option.type}
              icon={option.icon}
              iconTone={option.tone}
              title={t(option.labelKey)}
              subtitle={t(option.descKey)}
              onClick={() => setType(option.type)}
              accessory={
                type === option.type ? (
                  <Check className="h-5 w-5 shrink-0 text-accent" aria-hidden />
                ) : (
                  <span className="h-5 w-5 shrink-0" aria-hidden />
                )
              }
              ariaLabel={t(option.labelKey)}
            />
          ))}
        </ListGroup>

        {error && (
          <p className="text-[13px] font-medium text-red" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
