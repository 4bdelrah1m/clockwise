import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Plus, Trash2 } from 'lucide-react';
import { SubHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { useHolidays, useSettings } from '../../data/hooks';
import { addHoliday, removeHoliday } from '../../data/repositories/holidayRepo';
import { dateKeySchema } from '../../data/schemas';
import { formatDateKey } from '../../lib/format';
import { t } from '../../lib/i18n';
import { errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';
import { ConfigPageSkeleton, FormSection, TextField } from './parts';

export function HolidaysPage() {
  const navigate = useNavigate();
  const holidays = useHolidays();
  const settings = useSettings();
  const pushToast = useUIStore((state) => state.pushToast);

  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);

  if (!settings || holidays === undefined) {
    return (
      <>
        <SubHeader title={t('admin.holidays')} onBack={() => navigate('/admin')} />
        <ConfigPageSkeleton />
      </>
    );
  }

  const sorted = [...holidays].sort((a, b) => a.date.localeCompare(b.date));

  async function handleAdd(): Promise<void> {
    const trimmedName = name.trim();
    if (!trimmedName || !dateKeySchema.safeParse(date).success) {
      pushToast(t('admin.holidays.invalid'), 'error');
      return;
    }
    setAdding(true);
    try {
      await addHoliday({ date, name: trimmedName });
      setName('');
      setDate('');
      pushToast(t('admin.holidays.added'), 'success');
    } catch (error) {
      if (errorMessage(error) === 'duplicate-holiday') {
        pushToast(t('admin.holidays.duplicate'), 'error');
      } else {
        pushToast(errorMessage(error), 'error');
      }
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(id: number | undefined): Promise<void> {
    if (id === undefined) return;
    setRemovingId(id);
    try {
      await removeHoliday(id);
      pushToast(t('admin.holidays.removed'));
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <>
      <SubHeader title={t('admin.holidays')} onBack={() => navigate('/admin')} />

      <div className="space-y-5 px-4 pb-6 pt-4">
        <p className="px-1 text-[13px] leading-5 text-[var(--secondary-label)]">
          {t('admin.holidays.hint')}
        </p>

        <FormSection>
          <TextField
            label={t('admin.holidays.name')}
            value={name}
            onChange={setName}
            placeholder={t('admin.holidays.namePlaceholder')}
            maxLength={80}
          />
          <TextField
            label={t('admin.holidays.date')}
            value={date}
            onChange={setDate}
            type="date"
          />
          <Button
            variant="primary"
            fullWidth
            loading={adding}
            disabled={!name.trim() || !date}
            icon={<Plus className="h-4 w-4" aria-hidden />}
            onClick={() => {
              void handleAdd();
            }}
          >
            {t('admin.holidays.add')}
          </Button>
        </FormSection>

        <section className="space-y-2">
          {sorted.length === 0 ? (
            <Card>
              <EmptyState icon={<CalendarDays />} title={t('admin.holidays.empty')} />
            </Card>
          ) : (
            <div className="inset-list" role="list">
              {sorted.map((holiday) => (
                <div key={holiday.id ?? holiday.date} className="flex items-center gap-3 px-4 py-3" role="listitem">
                  <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] bg-[var(--yellow-soft)] text-yellow" aria-hidden>
                    <CalendarDays className="h-[18px] w-[18px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium text-label">{holiday.name}</p>
                    <p className="text-[12.5px] text-[var(--secondary-label)]">
                      {formatDateKey(holiday.date, 'EEEE, MMM d, yyyy')}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`${t('common.remove')} ${holiday.name}`}
                    disabled={removingId === holiday.id}
                    onClick={() => {
                      void handleRemove(holiday.id);
                    }}
                    className="pressable flex h-10 w-10 items-center justify-center rounded-full text-[var(--secondary-label)] hover:bg-[var(--red-soft)] hover:text-red"
                  >
                    <Trash2 className="h-[18px] w-[18px]" aria-hidden />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
