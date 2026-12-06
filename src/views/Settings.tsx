import React, { useCallback, useEffect, useState } from 'react';
import { FolderOpen, HardDrive, History, Save, Trash2, Upload } from 'lucide-react';
import { useApp } from '../lib/app';
import { MoneyField } from '../components/Fields';
import { Modal } from '../components/Modal';
import { pad, todayISO, totalCollection } from '../../shared/accounting';
import type { BackupFile } from '../../shared/types';

export function Settings() {
  const { snap, t, f, api, act, adopt, toast, confirm } = useApp();
  const s = snap.settings;
  const [orgName, setOrgName] = useState(s.orgName);
  const [defaultMonthly, setDefaultMonthly] = useState(String(s.defaultMonthly));
  const [dueDay, setDueDay] = useState(String(s.dueDay));
  const [lateFine, setLateFine] = useState(String(s.lateFine));
  const [defaultMethod, setDefaultMethod] = useState(s.defaultMethod);
  const [autoBackup, setAutoBackup] = useState(s.autoBackup);
  const [backupKeep, setBackupKeep] = useState(String(s.backupKeep));
  const [error, setError] = useState('');
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [wiping, setWiping] = useState(false);
  const hasData = snap.members.length + snap.entries.length + snap.expenses.length + snap.waivers.length > 0;
  const WORD = 'DELETE';
  const wipe = async () => {
    setWiping(true);
    const next = await act(api.wipeAllData(), t('wipe.done'));
    setWiping(false);
    if (next) { adopt(next); setWipeOpen(false); setTyped(''); void reload(); }
  };

  const reload = useCallback(async () => { const r = await api.listBackups(); if (r.ok) setBackups(r.value); }, [api]);
  useEffect(() => { void reload(); }, [reload, snap.entries.length, snap.members.length]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const nums = { defaultMonthly: Number(defaultMonthly), dueDay: Number(dueDay), lateFine: Number(lateFine), backupKeep: Number(backupKeep) };
    if (!Number.isInteger(nums.dueDay) || nums.dueDay < 1 || nums.dueDay > 31 || !Number.isInteger(nums.backupKeep) || nums.backupKeep < 1 || nums.backupKeep > 365
      || !Number.isInteger(nums.defaultMonthly) || nums.defaultMonthly < 0 || !Number.isInteger(nums.lateFine) || nums.lateFine < 0) return setError(t('err.settings_invalid'));
    setError('');
    const next = await act(api.saveSettings({ ...s, orgName, defaultMethod, autoBackup, ...nums }), t('settings.saved'));
    if (next) adopt(next);
  };

  const backupNow = async () => { const list = await act(api.backupNow(), t('backup.done')); if (list) setBackups(list); };
  const saveCopy = async () => { const r = await act(api.saveBackupCopy()); if (r?.saved) toast(t('backup.copy_done')); };
  const askRestore = () => confirm({ title: t('backup.restore_title'), body: t('backup.restore_body'), yes: t('backup.restore_yes'), danger: true });
  const restoreFile = async () => {
    if (!(await askRestore())) return;
    const next = await act(api.restoreFromFile());
    if (next) { adopt(next); toast(t('backup.restored')); void reload(); }
  };
  const restoreOne = async (b: BackupFile) => {
    if (!(await askRestore())) return;
    const next = await act(api.restoreBackup(b.fileName));
    if (next) { adopt(next); toast(t('backup.restored')); void reload(); }
  };

  const when = (iso: string) => { const d = new Date(iso); return `${f.date(todayISO(d))} ${f.digits(pad(d.getHours()) + ':' + pad(d.getMinutes()))}`; };

  return (
    <div className="p-8 max-w-3xl space-y-6">
      <h1 className="text-xl font-black">{t('settings.title')}</h1>

      <form onSubmit={save} className="card p-6 space-y-5" noValidate>
        <div>
          <label className="label" htmlFor="s-org">{t('settings.org')}</label>
          <input id="s-org" className="input" value={orgName} onChange={e => setOrgName(e.target.value)} maxLength={100} />
          <span className="hint">{t('settings.org_hint')}</span>
        </div>

        <div className="pt-1 text-[13px] font-black text-slate-900 border-t border-line pt-5">{t('settings.rules')}</div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="s-monthly">{t('settings.default_monthly')}</label>
            <MoneyField id="s-monthly" value={defaultMonthly} onChange={setDefaultMonthly} />
          </div>
          <div>
            <label className="label" htmlFor="s-method">{t('settings.method')}</label>
            <input id="s-method" className="input" value={defaultMethod} onChange={e => setDefaultMethod(e.target.value)} maxLength={60} />
          </div>
          <div>
            <label className="label" htmlFor="s-due">{t('settings.due_day')}</label>
            <MoneyField id="s-due" value={dueDay} onChange={setDueDay} maxLength={2} />
            <span className="hint">{t('settings.due_hint')}</span>
          </div>
          <div>
            <label className="label" htmlFor="s-fine">{t('settings.late_fine')}</label>
            <MoneyField id="s-fine" value={lateFine} onChange={setLateFine} />
            <span className="hint">{t('settings.late_hint')}</span>
          </div>
        </div>

        <div className="pt-1 text-[13px] font-black text-slate-900 border-t border-line pt-5">{t('backup.title')}</div>
        <div className="grid grid-cols-2 gap-4 items-end">
          <label className="flex items-center gap-2 text-[13px] font-bold text-slate-800 cursor-pointer pb-2.5">
            <input type="checkbox" className="w-4 h-4 accent-brand-600" checked={autoBackup} onChange={e => setAutoBackup(e.target.checked)} />
            {t('backup.auto')}
          </label>
          <div>
            <label className="label" htmlFor="s-keep">{t('backup.keep')}</label>
            <MoneyField id="s-keep" value={backupKeep} onChange={setBackupKeep} maxLength={3} />
          </div>
        </div>

        {error && <div role="alert" className="text-[12px] font-bold text-rose-700">{error}</div>}
        <div className="flex justify-end"><button type="submit" className="btn btn-primary"><Save size={15} />{t('common.save')}</button></div>
      </form>

      <div className="card p-6 space-y-4">
        <div>
          <div className="text-[13px] font-black text-slate-900">{t('backup.title')}</div>
          <p className="hint">{t('backup.note')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={backupNow}><History size={15} />{t('backup.now')}</button>
          <button className="btn" onClick={saveCopy}><HardDrive size={15} />{t('backup.copy')}</button>
          <button className="btn" onClick={restoreFile}><Upload size={15} />{t('backup.restore_file')}</button>
          <button className="btn" onClick={() => void api.openBackupFolder()}><FolderOpen size={15} />{t('backup.open')}</button>
        </div>

        <div>
          <div className="label">{t('backup.list')}</div>
          <div className="border border-line rounded-lg overflow-hidden">
            <table className="tbl">
              <tbody>
                {backups.length === 0 && <tr><td className="text-center text-slate-500 py-5">{t('backup.none')}</td></tr>}
                {backups.slice(0, 12).map(b => (
                  <tr key={b.fileName}>
                    <td className="font-semibold">{t('backup.kind.' + b.kind)}</td>
                    <td className="tabular-nums">{when(b.createdAt)}</td>
                    <td className="text-slate-500 tabular-nums">{f.num(Math.max(1, Math.round(b.size / 1024)))} KB</td>
                    <td className="text-right"><button className="btn btn-sm" onClick={() => restoreOne(b)}>{t('backup.restore')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card p-6 border-rose-200">
        <div className="text-[13px] font-black text-rose-800">{t('wipe.title')}</div>
        <p className="hint">{t('wipe.desc')}</p>
        <p className="hint">{t('wipe.keeps')}</p>
        <div className="mt-3"><button type="button" className="btn btn-danger" onClick={() => { setTyped(''); setWipeOpen(true); }}><Trash2 size={15} />{t('wipe.btn')}</button></div>
      </div>

      {wipeOpen && (
        <Modal title={t('wipe.modal_title')} onClose={() => !wiping && setWipeOpen(false)} narrow
          footer={<>
            <button type="button" className="btn" disabled={wiping} onClick={() => setWipeOpen(false)}>{t('common.cancel')}</button>
            {hasData && <button type="button" className="btn btn-danger" disabled={wiping || typed.trim().toUpperCase() !== WORD} onClick={wipe}>{t('wipe.go')}</button>}
          </>}>
          <div className="space-y-3" data-testid="wipe-dialog">
            {!hasData ? <p className="text-[13px] text-slate-700">{t('wipe.empty')}</p> : (
              <>
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-[12px] font-bold text-rose-900">
                  {t('wipe.summary', { members: f.num(snap.members.length), entries: f.num(snap.entries.length), expenses: f.num(snap.expenses.length), total: f.money(totalCollection(snap.entries, snap.members)) })}
                </div>
                <p className="text-[12px] text-slate-700 leading-relaxed">{t('wipe.keeps')}</p>
                <div>
                  <label className="label" htmlFor="wipe-word">{t('wipe.type', { word: WORD })}</label>
                  <input id="wipe-word" className="input" autoComplete="off" spellCheck={false} value={typed} onChange={e => setTyped(e.target.value)} autoFocus />
                </div>
              </>
            )}
          </div>
        </Modal>
      )}

      <div className="card p-6">
        <div className="text-[13px] font-black text-slate-900">{t('settings.data')}</div>
        <p className="mt-1.5 text-[12px] font-mono text-slate-700 break-all select-text">{snap.dataDir}</p>
        <p className="hint">{snap.portable ? t('settings.data_portable') : t('settings.data_profile')}</p>
        <p className="mt-4 text-[11px] text-slate-400">{t('settings.about', { v: snap.version })}</p>
      </div>
    </div>
  );
}
