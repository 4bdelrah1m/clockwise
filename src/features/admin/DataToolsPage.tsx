import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileUp, Sparkles, Trash2 } from 'lucide-react';
import { SubHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { ListGroup, ListRow, ListSectionLabel } from '../../components/ui/ListGroup';
import { Sheet } from '../../components/ui/Sheet';
import { useSettings } from '../../data/hooks';
import {
  BackupValidationError,
  createBackup,
  getDataStats,
  importBackup,
  parseBackup,
  resetAllData,
  serializeBackup,
} from '../../data/backup';
import { loadDemoData } from '../../data/demo';
import type { BackupFile } from '../../domain/types';
import { downloadText, timestampForFilename } from '../../lib/download';
import { formatIsoDate } from '../../lib/format';
import { setI18nLocale, t } from '../../lib/i18n';
import { errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';
import { useSecurityStore } from '../../store/security';

export function DataToolsPage() {
  const navigate = useNavigate();
  const settings = useSettings();
  const pushToast = useUIStore((state) => state.pushToast);
  const stats = useLiveQuery(() => getDataStats(), []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [reading, setReading] = useState(false);
  const [pendingImport, setPendingImport] = useState<BackupFile | null>(null);
  const [importing, setImporting] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [resetStage, setResetStage] = useState<0 | 1 | 2>(0);
  const [resetting, setResetting] = useState(false);

  const dateFormat = settings?.dateFormat ?? 'MMM d, yyyy';

  async function handleExport(): Promise<void> {
    setExporting(true);
    try {
      const backup = await createBackup();
      downloadText(`clockwise-backup-${timestampForFilename()}.json`, serializeBackup(backup));
      pushToast(t('admin.data.exported'), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setExporting(false);
    }
  }

  function openFilePicker(): void {
    if (reading) return;
    fileInputRef.current?.click();
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setReading(true);
    try {
      const text = await file.text();
      const raw: unknown = JSON.parse(text);
      const backup = parseBackup(raw);
      setPendingImport(backup);
    } catch (error) {
      if (error instanceof BackupValidationError || error instanceof SyntaxError) {
        pushToast(t('admin.data.importInvalid'), 'error');
      } else {
        pushToast(t('common.error'), 'error');
      }
    } finally {
      setReading(false);
    }
  }

  async function handleImport(): Promise<void> {
    if (!pendingImport) return;
    setImporting(true);
    try {
      const imported = pendingImport;
      await importBackup(imported);
      if (imported.settings) {
        useUIStore.getState().setTheme(imported.settings.theme);
        setI18nLocale(imported.settings.locale);
      }
      setPendingImport(null);
      pushToast(t('admin.data.imported'), 'success');
    } catch (error) {
      pushToast(t('admin.data.importError', { message: errorMessage(error) }), 'error');
    } finally {
      setImporting(false);
    }
  }

  async function handleDemo(): Promise<void> {
    setDemoLoading(true);
    try {
      await loadDemoData();
      useSecurityStore.getState().touch();
      setDemoOpen(false);
      pushToast(t('admin.data.demoLoaded'), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setDemoLoading(false);
    }
  }

  async function handleReset(): Promise<void> {
    setResetting(true);
    try {
      await resetAllData();
      useUIStore.getState().setTheme('dark');
      setI18nLocale('en-US');
      useSecurityStore.getState().lock();
      setResetStage(0);
      pushToast(t('admin.data.resetDone'), 'success');
      navigate('/onboarding');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
      setResetting(false);
    }
  }

  return (
    <>
      <SubHeader title={t('admin.data.title')} onBack={() => navigate('/admin')} />

      <div className="space-y-5 px-4 pb-6 pt-4">
        <Card>
          <p className="text-[13px] font-medium text-[var(--secondary-label)]">
            {t('admin.data.stats')}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {stats ? (
              <>
                <Chip tone="accent">{t('admin.data.stat.days', { count: stats.days })}</Chip>
                <Chip tone="purple">{t('admin.data.stat.snapshots', { count: stats.snapshots })}</Chip>
                <Chip tone="orange">{t('admin.data.stat.leaves', { count: stats.leaves })}</Chip>
                <Chip tone="green">{t('admin.data.stat.adjustments', { count: stats.adjustments })}</Chip>
                <Chip tone="yellow">{t('admin.data.stat.holidays', { count: stats.holidays })}</Chip>
              </>
            ) : (
              <span className="text-[13px] text-[var(--tertiary-label)]">{t('common.loading')}</span>
            )}
          </div>
        </Card>

        <section className="space-y-2">
          <ListSectionLabel>{t('admin.group.data')}</ListSectionLabel>
          <ListGroup ariaLabel={t('admin.group.data')}>
            <ListRow
              icon={<Download />}
              iconTone="accent"
              title={t('admin.data.export')}
              subtitle={t('admin.data.exportSub')}
              chevron
              onClick={() => {
                void handleExport();
              }}
              value={exporting ? t('common.loading') : undefined}
            />
            <ListRow
              icon={<FileUp />}
              iconTone="green"
              title={t('admin.data.import')}
              subtitle={reading ? t('admin.data.reading') : t('admin.data.importSub')}
              chevron
              onClick={openFilePicker}
            />
          </ListGroup>
        </section>

        <section className="space-y-2">
          <ListSectionLabel>{t('admin.data.demo')}</ListSectionLabel>
          <ListGroup>
            <ListRow
              icon={<Sparkles />}
              iconTone="purple"
              title={t('admin.data.demo')}
              subtitle={t('admin.data.demoSub')}
              chevron
              onClick={() => setDemoOpen(true)}
            />
          </ListGroup>
        </section>

        <section className="space-y-2">
          <ListSectionLabel>{t('admin.data.reset')}</ListSectionLabel>
          <ListGroup>
            <ListRow
              icon={<Trash2 />}
              iconTone="red"
              title={t('admin.data.reset')}
              subtitle={t('admin.data.resetSub')}
              destructive
              chevron
              onClick={() => setResetStage(1)}
            />
          </ListGroup>
        </section>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            void handleFile(event);
          }}
          aria-hidden
          tabIndex={-1}
        />
      </div>

      {/* Import confirmation */}
      <Sheet
        open={Boolean(pendingImport)}
        onClose={() => {
          if (!importing) setPendingImport(null);
        }}
        title={t('admin.data.importConfirmTitle')}
        description={
          pendingImport
            ? t('admin.data.importConfirmBody', {
                date: formatIsoDate(pendingImport.exportedAt, dateFormat),
              })
            : undefined
        }
      >
        {pendingImport && (
          <div className="space-y-3 pb-2">
            <div className="space-y-2 rounded-2xl bg-[var(--fill-2)] px-4 py-3 text-[13px]">
              <p className="font-semibold text-label">
                {t('admin.data.backupFrom', {
                  date: formatIsoDate(pendingImport.exportedAt, dateFormat),
                })}
              </p>
              <p className="text-[var(--secondary-label)]">
                {t('admin.data.importSummary', {
                  days: pendingImport.dayRecords.length,
                  snapshots: pendingImport.monthlySnapshots.length,
                  configs: pendingImport.modeConfigs.length,
                })}
              </p>
              <p className="font-medium text-red">{t('admin.data.importWarning')}</p>
            </div>
            <Button
              variant="danger"
              size="lg"
              fullWidth
              loading={importing}
              onClick={() => {
                void handleImport();
              }}
            >
              {t('admin.data.importConfirmAction')}
            </Button>
            <Button
              variant="ghost"
              size="lg"
              fullWidth
              disabled={importing}
              onClick={() => setPendingImport(null)}
            >
              {t('common.cancel')}
            </Button>
          </div>
        )}
      </Sheet>

      {/* Demo confirmation */}
      <Sheet
        open={demoOpen}
        onClose={() => {
          if (!demoLoading) setDemoOpen(false);
        }}
        title={t('admin.data.demoConfirmTitle')}
        description={t('admin.data.demoConfirmBody')}
      >
        <div className="space-y-2.5 pb-2">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={demoLoading}
            icon={<Sparkles className="h-4 w-4" aria-hidden />}
            onClick={() => {
              void handleDemo();
            }}
          >
            {t('admin.data.demo')}
          </Button>
          <Button variant="ghost" size="lg" fullWidth disabled={demoLoading} onClick={() => setDemoOpen(false)}>
            {t('common.cancel')}
          </Button>
        </div>
      </Sheet>

      {/* Reset: first confirmation */}
      <Sheet
        open={resetStage === 1}
        onClose={() => setResetStage(0)}
        title={t('admin.data.resetConfirmTitle')}
        description={t('admin.data.resetConfirmBody')}
      >
        <div className="space-y-2.5 pb-2">
          <Button
            variant="danger"
            size="lg"
            fullWidth
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => setResetStage(2)}
          >
            {t('common.continue')}
          </Button>
          <Button variant="ghost" size="lg" fullWidth onClick={() => setResetStage(0)}>
            {t('common.cancel')}
          </Button>
        </div>
      </Sheet>

      {/* Reset: double confirmation */}
      <Sheet
        open={resetStage === 2}
        onClose={() => {
          if (!resetting) setResetStage(0);
        }}
        title={t('admin.data.resetFinalTitle')}
        description={t('admin.data.resetFinalBody')}
      >
        <div className="space-y-2.5 pb-2">
          <Button
            variant="danger"
            size="lg"
            fullWidth
            loading={resetting}
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => {
              void handleReset();
            }}
          >
            {resetting ? t('admin.data.erasing') : t('admin.data.eraseEverything')}
          </Button>
          <Button variant="ghost" size="lg" fullWidth disabled={resetting} onClick={() => setResetStage(0)}>
            {t('common.cancel')}
          </Button>
        </div>
      </Sheet>
    </>
  );
}
