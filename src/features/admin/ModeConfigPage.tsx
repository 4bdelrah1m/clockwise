import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Building2, House, LocateFixed, Save } from 'lucide-react';
import { SubHeader } from '../../components/ui/PageHeader';
import { Chip } from '../../components/ui/Chip';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { useConfigs, useJobs, useSettings } from '../../data/hooks';
import {
  defaultConfigFor,
  resolveConfigForDate,
  saveModeConfigVersion,
} from '../../data/repositories/configRepo';
import type { ModeConfigValues, WorkMode } from '../../domain/types';
import { todayKey } from '../../domain/dates';
import { currencySymbol, formatDateKey } from '../../lib/format';
import { t, type TranslationKey } from '../../lib/i18n';
import { errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';
import { getCurrentPosition } from '../../lib/geo';
import {
  ConfigPageSkeleton,
  FormSection,
  NumberField,
  SelectField,
  ToggleRow,
} from './parts';
import {
  PENALTY_TYPES,
  penaltyTypeLabelKey,
  toDraft,
  validateModeDraft,
  type DraftErrors,
  type DraftField,
  type ModeConfigDraft,
  type PenaltyType,
} from './modeConfigForm';

export function ModeConfigPage() {
  const params = useParams<{ jobId: string }>();
  const jobId = params.jobId ?? '';
  const navigate = useNavigate();
  const settings = useSettings();
  const configs = useConfigs();
  const jobs = useJobs();
  const pushToast = useUIStore((state) => state.pushToast);

  const [draft, setDraft] = useState<ModeConfigDraft | null>(null);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  const job = useMemo(() => (jobs ?? []).find((item) => item.id === jobId), [jobs, jobId]);
  const mode: WorkMode = job?.mode ?? 'remote';

  const today = todayKey();
  const versions = useMemo(
    () => (configs ?? []).filter((version) => version.jobId === jobId),
    [configs, jobId],
  );
  const active = useMemo(
    () => (configs ? resolveConfigForDate(configs, jobId, today) : undefined),
    [configs, jobId, today],
  );
  const sourceValues = useMemo<ModeConfigValues>(
    () => active?.values ?? defaultConfigFor(mode),
    [active, mode],
  );

  useEffect(() => {
    if (draft === null) setDraft(toDraft(sourceValues));
  }, [draft, sourceValues]);

  // Reset the form when switching between jobs.
  useEffect(() => {
    setDraft(null);
    setErrors({});
    setAttempted(false);
  }, [jobId]);

  if (!settings || !configs || !jobs || !job) {
    if (settings && configs && jobs && !job) {
      return (
        <>
          <SubHeader title={t('admin.jobs.title')} onBack={() => navigate('/admin/jobs')} />
          <div className="px-4 pt-6">
            <Card>
              <EmptyState
                icon={<Building2 />}
                title={t('admin.jobs.notFound')}
                body={t('admin.jobs.hint')}
                action={
                  <Button variant="primary" onClick={() => navigate('/admin/jobs')}>
                    {t('admin.jobs.title')}
                  </Button>
                }
              />
            </Card>
          </div>
        </>
      );
    }
    return (
      <>
        <SubHeader title={t('admin.jobs.title')} onBack={() => navigate('/admin/jobs')} />
        <ConfigPageSkeleton />
      </>
    );
  }

  if (!draft) {
    return (
      <>
        <SubHeader title={job.name} onBack={() => navigate('/admin/jobs')} />
        <ConfigPageSkeleton />
      </>
    );
  }

  const dateFormat = settings.dateFormat;
  const symbol = currencySymbol(settings.currency, settings.locale);
  const title = job.name;
  const errorCount = Object.keys(errors).length;

  function update<K extends keyof ModeConfigDraft>(key: K, value: ModeConfigDraft[K]): void {
    setDraft((previous) => (previous ? { ...previous, [key]: value } : previous));
    setErrors((previous) => {
      if (!(key in previous) && !('form' in previous)) return previous;
      const next: DraftErrors = { ...previous };
      delete next[key as DraftField];
      delete next.form;
      return next;
    });
  }

  function errorFor(field: DraftField): string | undefined {
    const key: TranslationKey | undefined = errors[field];
    return key ? t(key) : undefined;
  }

  async function handleSave(): Promise<void> {
    if (!draft) return;
    const result = validateModeDraft(draft, mode);
    setErrors(result.errors);
    setAttempted(true);
    if (!result.values) {
      pushToast(t('admin.config.invalid'), 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveModeConfigVersion(jobId, mode, result.values, todayKey());
      setDraft(toDraft(saved.values));
      setErrors({});
      setAttempted(false);
      pushToast(t('admin.config.saved'), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleLocate(): Promise<void> {
    setLocating(true);
    try {
      const point = await getCurrentPosition();
      update('geofenceLatitude', point.latitude.toFixed(6));
      update('geofenceLongitude', point.longitude.toFixed(6));
      setErrors((previous) => {
        const next = { ...previous };
        delete next.geofenceLatitude;
        delete next.geofenceLongitude;
        return next;
      });
      pushToast(t('admin.config.locationSet'), 'success');
    } catch {
      pushToast(t('admin.config.locationFailed'), 'error');
    } finally {
      setLocating(false);
    }
  }

  const penaltyOptions = PENALTY_TYPES.map((type) => ({
    value: type,
    label: t(penaltyTypeLabelKey(type)),
  }));

  const penaltyUnit = (type: PenaltyType): string =>
    type === 'percentDailyRate' ? '%' : symbol;

  return (
    <>
      <SubHeader title={title} onBack={() => navigate('/admin/jobs')} />

      <div className="space-y-5 px-4 pb-6 pt-4">
        <div className="flex items-start gap-3 px-1">
          <span
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              mode === 'remote'
                ? 'bg-[var(--purple-soft)] text-purple'
                : 'bg-[var(--green-soft)] text-green'
            }`}
            aria-hidden
          >
            {mode === 'remote' ? <House className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}
          </span>
          <div className="min-w-0">
            <p className="text-[13px] leading-5 text-[var(--secondary-label)]">
              {`${t('admin.jobs.configSub', { name: job.name })}. ${t('admin.config.versionNote')}`}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {active && (
                <Chip tone={mode === 'remote' ? 'purple' : 'green'}>
                  {t('admin.config.activeSince', {
                    date: formatDateKey(active.effectiveFrom, dateFormat),
                  })}
                </Chip>
              )}
              <Chip tone="gray">{t('admin.config.versions', { count: versions.length })}</Chip>
            </div>
          </div>
        </div>

        {attempted && errorCount > 0 && (
          <div
            className="rounded-2xl border border-[var(--red-soft)] bg-[var(--red-soft)] px-4 py-3 text-[13px] font-medium text-red"
            role="alert"
          >
            {errors.form ? t(errors.form) : t('admin.config.invalid')}
          </div>
        )}

        <FormSection title={t('admin.config.section.schedule')}>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label={t('admin.config.startTime')}
              value={draft.startTime}
              onChange={(value) => update('startTime', value)}
              placeholder="09:00"
              inputMode="text"
              error={errorFor('startTime')}
            />
            <NumberField
              label={t('admin.config.endTime')}
              value={draft.endTime}
              onChange={(value) => update('endTime', value)}
              placeholder="17:00"
              inputMode="text"
              error={errorFor('endTime')}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label={t('admin.config.requiredHours')}
              value={draft.requiredHours}
              onChange={(value) => update('requiredHours', value)}
              unit={t('admin.config.hoursUnit')}
              hint={t('admin.config.requiredHoursHint')}
              error={errorFor('requiredHours')}
            />
            <NumberField
              label={t('admin.config.graceMinutes')}
              value={draft.graceMinutes}
              onChange={(value) => update('graceMinutes', value)}
              unit={t('admin.config.unit.min')}
              inputMode="numeric"
              hint={t('admin.config.graceHint')}
              error={errorFor('graceMinutes')}
            />
          </div>
        </FormSection>

        <FormSection title={t('admin.config.section.penalties')}>
          <div className="space-y-3">
            <SelectField
              label={t('admin.config.latePenalty')}
              value={draft.latePenaltyType}
              onChange={(value) => {
                update('latePenaltyType', value as PenaltyType);
                if (value === 'none') update('latePenaltyValue', '');
              }}
              options={penaltyOptions}
            />
            {draft.latePenaltyType !== 'none' && (
              <NumberField
                label={t('admin.config.penaltyValue')}
                value={draft.latePenaltyValue}
                onChange={(value) => update('latePenaltyValue', value)}
                unit={penaltyUnit(draft.latePenaltyType)}
                error={errorFor('latePenaltyValue')}
              />
            )}
          </div>
          <div className="space-y-3 border-t border-[var(--separator)] pt-4">
            <SelectField
              label={t('admin.config.earlyLeavePenalty')}
              value={draft.earlyLeavePenaltyType}
              onChange={(value) => {
                update('earlyLeavePenaltyType', value as PenaltyType);
                if (value === 'none') update('earlyLeavePenaltyValue', '');
              }}
              options={penaltyOptions}
            />
            {draft.earlyLeavePenaltyType !== 'none' && (
              <NumberField
                label={t('admin.config.penaltyValue')}
                value={draft.earlyLeavePenaltyValue}
                onChange={(value) => update('earlyLeavePenaltyValue', value)}
                unit={penaltyUnit(draft.earlyLeavePenaltyType)}
                error={errorFor('earlyLeavePenaltyValue')}
              />
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 border-t border-[var(--separator)] pt-4">
            <NumberField
              label={t('admin.config.absenceMultiplier')}
              value={draft.absenceMultiplier}
              onChange={(value) => update('absenceMultiplier', value)}
              unit="×"
              hint={t('admin.config.absenceHint')}
              error={errorFor('absenceMultiplier')}
            />
            <NumberField
              label={t('admin.config.minPresent')}
              value={draft.minHoursToCountPresent}
              onChange={(value) => update('minHoursToCountPresent', value)}
              unit={t('admin.config.hoursUnit')}
              hint={t('admin.config.minPresentHint')}
              error={errorFor('minHoursToCountPresent')}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label={t('admin.config.halfDayThreshold')}
              value={draft.halfDayThresholdHours}
              onChange={(value) => update('halfDayThresholdHours', value)}
              unit={t('admin.config.hoursUnit')}
              hint={t('admin.config.halfDayHint')}
              error={errorFor('halfDayThresholdHours')}
            />
            <NumberField
              label={t('admin.config.halfDayRatio')}
              value={draft.halfDayDeductionRatio}
              onChange={(value) => update('halfDayDeductionRatio', value)}
              hint={t('admin.config.halfDayRatioHint')}
              error={errorFor('halfDayDeductionRatio')}
            />
          </div>
        </FormSection>

        <FormSection title={t('admin.config.section.overtime')} footer={t('admin.config.overtimeHint')}>
          <ToggleRow
            label={t('admin.config.overtimeEnabled')}
            checked={draft.overtimeEnabled}
            onChange={(value) => update('overtimeEnabled', value)}
          />
          {draft.overtimeEnabled && (
            <div className="grid grid-cols-2 gap-3 border-t border-[var(--separator)] pt-4">
              <NumberField
                label={t('admin.config.overtimeThresholdLabel')}
                value={draft.overtimeThresholdMinutes}
                onChange={(value) => update('overtimeThresholdMinutes', value)}
                unit={t('admin.config.unit.min')}
                inputMode="numeric"
                hint={t('admin.config.overtimeThresholdHint')}
                error={errorFor('overtimeThresholdMinutes')}
              />
              <NumberField
                label={t('admin.config.overtimeMultiplier')}
                value={draft.overtimeMultiplier}
                onChange={(value) => update('overtimeMultiplier', value)}
                unit="×"
                error={errorFor('overtimeMultiplier')}
              />
            </div>
          )}
        </FormSection>

        <FormSection title={t('admin.config.section.allowance')} footer={t('admin.config.allowanceHint')}>
          <NumberField
            label={t('admin.config.dailyAllowance')}
            value={draft.dailyAllowance}
            onChange={(value) => update('dailyAllowance', value)}
            unit={symbol}
            error={errorFor('dailyAllowance')}
          />
          <ToggleRow
            label={t('admin.config.allowanceOnlyPresent')}
            checked={draft.allowanceOnlyWhenPresent}
            onChange={(value) => update('allowanceOnlyWhenPresent', value)}
          />
        </FormSection>

        {mode === 'onsite' ? (
          <FormSection title={t('admin.config.geofence')} footer={t('admin.config.geofenceHint')}>
            <ToggleRow
              label={t('admin.config.geofenceEnable')}
              checked={draft.geofenceEnabled}
              onChange={(value) => update('geofenceEnabled', value)}
            />
            {draft.geofenceEnabled && (
              <>
                <div className="border-t border-[var(--separator)] pt-4">
                  <ToggleRow
                    label={t('admin.config.geofenceRequire')}
                    checked={draft.geofenceRequire}
                    onChange={(value) => update('geofenceRequire', value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <NumberField
                    label={t('admin.config.latitude')}
                    value={draft.geofenceLatitude}
                    onChange={(value) => update('geofenceLatitude', value)}
                    error={errorFor('geofenceLatitude')}
                  />
                  <NumberField
                    label={t('admin.config.longitude')}
                    value={draft.geofenceLongitude}
                    onChange={(value) => update('geofenceLongitude', value)}
                    error={errorFor('geofenceLongitude')}
                  />
                </div>
                <NumberField
                  label={t('admin.config.radius')}
                  value={draft.geofenceRadius}
                  onChange={(value) => update('geofenceRadius', value)}
                  unit="m"
                  inputMode="numeric"
                  error={errorFor('geofenceRadius')}
                />
                <Button
                  variant="secondary"
                  fullWidth
                  loading={locating}
                  icon={<LocateFixed className="h-4 w-4" aria-hidden />}
                  onClick={() => {
                    void handleLocate();
                  }}
                >
                  {locating ? t('admin.config.locating') : t('admin.config.useLocation')}
                </Button>
              </>
            )}
          </FormSection>
        ) : (
          <p className="px-4 text-[12px] text-[var(--tertiary-label)]">
            {t('admin.config.modeRemoteHint')}
          </p>
        )}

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
