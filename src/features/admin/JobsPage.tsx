import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, House, Plus } from 'lucide-react';
import { ReactNode } from 'react';
import { SubHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { t } from '../../lib/i18n';
import { useUIStore } from '../../store/ui';
import { useJobs } from '../../data/hooks';
import { createJob, renameJob, deleteJob } from '../../data/repositories/jobRepo';

export function JobsPage() {
  const navigate = useNavigate();
  const jobs = useJobs();
  const pushToast = useUIStore((state) => state.pushToast);

  const [newJobName, setNewJobName] = useState('');
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameNewName, setRenameNewName] = useState('');
  // Track if the user has typed a space (to enable space-containing names)
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [showNewJobSheet, setShowNewJobSheet] = useState(false);
  const [showRenameSheet, setShowRenameSheet] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [filterMode, setFilterMode] = useState<'remote' | 'onsite' | ''>('');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);

  async function handleCreateJob(): Promise<void> {
    const name = prompt(t('admin.jobs.addTitle'));
    if (!name) return;
    try {
      await createJob({ name, mode: 'remote' });
      pushToast(t('admin.jobs.created'), 'success');
      navigate('/admin/jobs', { replace: true });
    } catch (caught: any) {
      pushToast(t('error.boundary.body'), 'error');
    }
  }

  async function handleRenameJob(jobId: string, currentName: string): Promise<void> {
    setRenameId(jobId);
    setRenameNewName(currentName);
    setShowRenameSheet(true);
  }

  async function handleConfirmRename(): Promise<void> {
    if (!renameId || !renameNewName.trim()) return;
    try {
      await renameJob(renameId, renameNewName);
      pushToast(t('admin.jobs.renamed'), 'success');
      setShowRenameSheet(false);
      setRenameId(null);
      setRenameNewName('');
      navigate('/admin/jobs', { replace: true });
    } catch (caught: any) {
      pushToast(t('error.boundary.body'), 'error');
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!deleteId) return;
    setShowDeleteConfirm(false);
    try {
      await deleteJob(deleteId);
      pushToast(t('admin.jobs.deleted'), 'success');
      setDeleteId(null);
      navigate('/admin/jobs', { replace: true });
    } catch (caught: any) {
      pushToast(t('error.boundary.body'), 'error');
    }
  }

  function getUsedByCount(jobId: string): number {
    if (!jobs) return 0;
    return jobs.filter((_j) => _j.id !== jobId).reduce((count, _j) => count + 1, 0);
  }

  const filteredJobs = filterMode
    ? jobs?.filter((j) => j.mode === filterMode) ?? []
    : jobs ?? [];

  return (
    <>
      <SubHeader title={t('admin.jobs.title')} onBack={() => navigate('/admin')} />

      <div className="px-4 pb-6">
        {jobs?.length === 0 && !showNewJobSheet && !showRenameSheet && !showDeleteConfirm ? (
          <EmptyState
            icon={<Plus />}
            title={t('admin.jobs.empty')}
            body={t('admin.jobs.hint')}
            action={
              <Button variant="primary" onClick={() => setShowNewJobSheet(true)}>
                {t('admin.jobs.add')}
              </Button>
            }
          />
        ) : null}

        {showNewJobSheet && (
          <Card className="p-4 space-y-3 max-w-md">
            <h3>{t('admin.jobs.addTitle')}</h3>
            <div>
              <label>{t('admin.jobs.name')}:</label>
              <input
                value={newJobName}
                onChange={(e) => setNewJobName(e.target.value)}
                maxLength={60}
                className="mt-1 block w-full rounded-md border border-[var(--fill-2)] px-3 py-2 text-[13px] shadow-sm focus:border-accent focus:outline-none"
                placeholder={t('admin.jobs.namePlaceholder')}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setFilterMode('remote')}>
                remote
              </button>
              <button onClick={() => setFilterMode('onsite')}>
                onsite
              </button>
            </div>
            <div className="mt-4 flex gap-2">
              <Button variant="secondary" onClick={() => setShowNewJobSheet(false)}>
                cancel
              </Button>
              <Button variant="primary" onClick={handleCreateJob}>
                add
              </Button>
            </div>
          </Card>
        )}

        <section className="mt-6 space-y-4">
          <h2>{filterMode ? `${filterMode.toUpperCase()} Jobs` : 'All Jobs'}</h2>

          {filteredJobs.length === 0 ? (
            <EmptyState
              icon={filterMode === 'remote' ? <House /> as ReactNode : <Building2 /> as ReactNode}
              title={filterMode ? 'Empty' : 'All Jobs'}
              body={filterMode ? 'Hint' : 'Hint'}
            />
          ) : (
            <div className="inset-list" role="list">
              {filteredJobs.map((job) => {
                const usedCount = getUsedByCount(job.id);
                return (
                  <div key={job.id} className="flex items-center gap-3 px-4 py-3" role="listitem">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[9px] ${
                      job.mode === 'remote' ? 'bg-[var(--accent-soft)] text-accent' : 'bg-[var(--green-soft)] text-green'
                    }" aria-hidden>
                      {job.mode === 'remote' ? <House className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium text-label">{job.name}</p>
                      <p className="text-[12.5px] text-[var(--secondary-label)]">
                        {job.mode === 'remote' ? 'Remote config' : 'Onsite config'}
                      </p>
                    </div>
                    <span className="shrink-0 text-[13px] tabular-nums text-[var(--secondary-label)]">
                      {usedCount > 0 ? `${usedCount} used` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/admin/jobs/${job.id}`, { replace: true })}
                      className="pressable flex h-10 w-10 items-center justify-center rounded-full text-[var(--secondary-label)] hover:bg-[var(--fill-2)] hover:text-label"
                    >
                      <svg
                        className="h-4 w-4"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        aria-hidden
                      >
                        <path d="M19 13h-6v6h-2v-6H5l7-7 7 7z" />
                      </svg>
                    </button>
                    {usedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleRenameJob(job.id, job.name)}
                        className="pressable flex h-10 w-10 items-center justify-center rounded-full text-[var(--secondary-label)] hover:bg-[var(--fill-2)] hover:text-label"
                      >
                        <svg
                          className="h-4 w-4"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          aria-hidden
                        >
                          <path d="M10 3l6.06 6.06-1.42 1.42-4.43-4.43L10 3zM3 10l6.06 6.06L18.18 3z" />
                        </svg>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {showRenameSheet && (
          <Card className="p-4 space-y-3 max-w-md">
            <h3>{renameId ? 'Edit' : 'Add'}</h3>
            <div>
              <label>{t('admin.jobs.name')}:</label>
              <input
                value={renameNewName}
                onChange={(e) => setRenameNewName(e.target.value)}
                maxLength={60}
                className="mt-1 block w-full rounded-md border border-[var(--fill-2)] px-3 py-2 text-[13px] shadow-sm focus:border-accent focus:outline-none"
                placeholder={t('admin.jobs.namePlaceholder')}
                required
              />
            </div>
            <div className="mt-4 flex gap-2">
              <Button variant="secondary" onClick={() => { setShowRenameSheet(false); setRenameNewName(''); }}>{t('common.cancel')}</Button>
              <Button variant="primary" onClick={handleConfirmRename}>
                {renameId ? 'Rename' : 'Add'}
              </Button>
            </div>
          </Card>
        )}

        {showDeleteConfirm && deleteId && (
          <Card className="p-4 space-y-3 max-w-md">
            <h3>{t('admin.jobs.deleteTitle')}</h3>
            <p>{t('admin.jobs.deleteBody', { count: getUsedByCount(deleteId) })}</p>
            <div className="mt-4 flex gap-2">
              <Button variant="secondary" onClick={() => { setShowDeleteConfirm(false); setDeleteId(null); }}>{t('common.cancel')}</Button>
              <Button variant="danger" onClick={handleConfirmDelete}>
                {t('admin.jobs.deleteConfirm')}
              </Button>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}