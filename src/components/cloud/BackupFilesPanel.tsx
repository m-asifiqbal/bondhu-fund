import React, { useCallback, useEffect, useState } from 'react';
import { HardDriveUpload, Trash2, RotateCcw, RefreshCw, Lock, FileArchive } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { PinDialog } from '../modals/PinDialog';
import { ProgressPanel, type FlowKind } from './CloudUi';
import { driveBackups, driveBackupNow, driveRestore, driveDelete, restoreWithPin, cancelPendingRestore } from '../../services/db';
import type { DriveBackupItem, GoogleProgress } from '../../types';

const kb = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** The PIN-protected backup files kept in Google Drive: save one, restore one on any computer, delete one. The newest 10 are kept. */
export const BackupFilesPanel: React.FC<{ canEdit: boolean; prog: { p: GoogleProgress | null; kind: FlowKind } }> = ({ canEdit, prog }) => {
  const { t, isAdmin, showToast, triggerRefresh, language, toBanglaDigits } = useApp();
  const n = (v: number | string) => (language === 'bn' ? toBanglaDigits(v) : String(v));
  const [list, setList] = useState<DriveBackupItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [setPin, setSetPin] = useState(false);
  const [restorePin, setRestorePin] = useState<null | { name: string }>(null);
  const [confirmRestore, setConfirmRestore] = useState<DriveBackupItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DriveBackupItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setList(await driveBackups()); } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (prog.p?.done && !prog.p.error && (prog.p.flow === 'backup')) void load(); }, [prog.p, load]);

  const when = (iso: string) => new Date(iso).toLocaleString(language === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const done = () => { showToast(t('google.restored', 'Backup restored. The app will reload.')); triggerRefresh(); setTimeout(() => window.location.reload(), 1600); };
  const restore = async (b: DriveBackupItem) => {
    setConfirmRestore(null); setBusy(true);
    try { const r = await driveRestore(b.id); if (r.needsPin) setRestorePin({ name: b.name }); else done(); }
    catch (e: any) { showToast(e.message, 'error'); } finally { setBusy(false); }
  };
  const remove = async (b: DriveBackupItem) => {
    setConfirmDelete(null); setBusy(true);
    try { await driveDelete(b.id); showToast(t('google.backup_deleted', 'Backup deleted from Google Drive.')); void load(); }
    catch (e: any) { showToast(e.message, 'error'); } finally { setBusy(false); }
  };
  const working = busy || !!prog.p;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[15px] font-bold text-slate-900 dark:text-white">{t('gd.b_title', 'Backup files')}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{list ? t('gd.b_count', '{n} of 10 kept. The oldest is deleted automatically.').replace('{n}', n(list.length)) : t('gd.b_sub', 'PIN-protected copies you can restore on any computer.')}</div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} disabled={loading || working} aria-label={t('google.refresh', 'Refresh')} className="btn btn-outline btn-sm btn-icon"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
          <button type="button" onClick={() => setSetPin(true)} disabled={!canEdit || working} className="btn btn-primary btn-sm"><HardDriveUpload size={14} />{t('gd.b_now', 'Back up now')}</button>
        </div>
      </div>

      {working && (prog.kind === 'backup' || prog.kind === 'restore' || busy) && <ProgressPanel p={prog.p} kind={prog.kind === 'restore' ? 'restore' : 'backup'} starting={busy} />}
      {error && <div className="text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</div>}

      {list && list.length === 0 && !error && (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 py-9 px-6 text-center">
          <FileArchive size={26} className="mx-auto text-slate-400" />
          <div className="mt-3 text-sm font-bold text-slate-900 dark:text-white">{t('gd.b_empty_t', 'No backup files yet')}</div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">{t('gd.b_empty', 'A backup file is a PIN-protected copy of the whole database that you can restore on any computer.')}</p>
        </div>
      )}
      {list && list.length > 0 && (
        <ul className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden bg-white dark:bg-night-142026">
          {list.map((b, i) => (
            <li key={b.id} className="flex items-center gap-3.5 px-4 py-3">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0"><FileArchive size={17} /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900 dark:text-white">
                  <span className="truncate">{when(b.at)}</span>
                  {i === 0 && <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300">{t('gd.b_latest', 'Latest')}</span>}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 truncate">
                  {t('gd.b_from', 'From {dev}').replace('{dev}', b.device || '—')} · {n(kb(b.size))}
                  {b.encrypted && <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><Lock size={11} />{t('gd.b_encrypted', 'Encrypted')}</span>}
                </div>
              </div>
              <button type="button" disabled={!canEdit || !isAdmin || working} onClick={() => setConfirmRestore(b)} title={isAdmin ? undefined : t('finance.backup_admin_only', 'Only an Admin can restore.')} className="btn btn-outline btn-sm"><RotateCcw size={13} />{t('google.restore', 'Restore')}</button>
              <button type="button" disabled={!canEdit || working} onClick={() => setConfirmDelete(b)} aria-label={t('common.delete', 'Delete')} className="btn btn-outline btn-sm btn-icon text-slate-500 hover:!text-rose-600"><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}

      <PinDialog open={setPin} mode="set" onClose={() => setSetPin(false)}
        onSubmit={async pin => { try { setSetPin(false); setBusy(true); const r = await driveBackupNow(pin); showToast(t('google.backup_done', 'Backup saved in Google Drive: {name}').replace('{name}', r.name)); void load(); return null; } catch (e: any) { return e.message; } finally { setBusy(false); } }} />
      <PinDialog open={!!restorePin} mode="enter" fileName={restorePin?.name} onClose={() => { setRestorePin(null); cancelPendingRestore(); }}
        onSubmit={async pin => { const r = await restoreWithPin(pin); if (!r.success) return r.error || t('google.wrong_pin', 'That PIN is not correct.'); setRestorePin(null); done(); return null; }} />

      <Modal open={!!confirmRestore} onClose={() => setConfirmRestore(null)} size="sm" tone="warning" icon={<RotateCcw size={18} />} title={t('gd.b_restore_title', 'Restore this backup?')}
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setConfirmRestore(null)} className="btn btn-cancel">{t('common.cancel', 'Cancel')}</button><button type="button" onClick={() => confirmRestore && restore(confirmRestore)} className="btn btn-primary">{t('google.restore', 'Restore')}</button></div>}>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{t('gd.b_restore_body', 'All data on this computer is replaced by this backup. A safety copy of the current data is kept first.')}</p>
      </Modal>
      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} size="sm" tone="danger" icon={<Trash2 size={18} />} title={t('gd.b_delete_title', 'Delete this backup?')}
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setConfirmDelete(null)} className="btn btn-cancel">{t('common.cancel', 'Cancel')}</button><button type="button" onClick={() => confirmDelete && remove(confirmDelete)} className="btn btn-danger">{t('common.delete', 'Delete')}</button></div>}>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{t('gd.b_delete_body', 'It is removed from Google Drive and cannot be recovered. Your other backups and the synced copy are not affected.')}</p>
      </Modal>
    </div>
  );
};
