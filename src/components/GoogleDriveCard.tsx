import React, { useCallback, useEffect, useState } from 'react';
import { Cloud, LogOut, Lock, KeyRound, Settings2, Sparkles, LogIn, Loader2, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Modal } from './common/Modal';
import { PasswordInput } from './common/PasswordInput';
import { PinDialog } from './modals/PinDialog';
import { MoreMenu, ProgressPanel, useGoogleProgress } from './cloud/CloudUi';
import { SyncPanel } from './cloud/SyncPanel';
import { BackupFilesPanel } from './cloud/BackupFilesPanel';
import { CombineDialog, type CombineChoice } from './cloud/CombineDialog';
import { useSyncController } from './cloud/useSync';
import { googleStatus, googleSaveConfig, googleConnect, googleDisconnect, googleCheck, googleSync, googleSetPremium, googleSetEncryption } from '../services/db';
import type { GoogleStatus, RemoteCheck } from '../types';

/**
 * Google Drive, in one place: keep this computer's data in step with the user's own Drive (Sync), and PIN-protected backup files (Backup files).
 * It shows ONE honest status at a time, a real progress panel while it works, and only the two settings people use; the rest is folded away.
 */
export const GoogleDriveCard: React.FC = () => {
  const { t, can, showToast } = useApp();
  const canSync = can('google_sync', 'view'), canFiles = can('drive_backup', 'view');
  const editSync = can('google_sync', 'edit'), editFiles = can('drive_backup', 'edit');
  const [st, setSt] = useState<GoogleStatus | null>(null);
  const [remote, setRemote] = useState<RemoteCheck | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<'sync' | 'files'>(canSync ? 'sync' : 'files');
  const [connecting, setConnecting] = useState(false);
  const [encDlg, setEncDlg] = useState<null | 'on' | 'off'>(null);
  const [cfgOpen, setCfgOpen] = useState(false);
  const [cfgId, setCfgId] = useState('');
  const [cfgSecret, setCfgSecret] = useState('');
  const [cfgBusy, setCfgBusy] = useState(false);
  const prog = useGoogleProgress();

  const load = useCallback(async () => {
    try {
      const s = await googleStatus(); setSt(s); setLoadError(null);
      if (s.account && s.premium && can('google_sync', 'view')) { try { setRemote(await googleCheck()); } catch { setRemote(null); } } else setRemote(null);
    } catch (e: any) { setLoadError(e.message); }
  }, [can]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (prog.p?.done) void load(); }, [prog.p?.done, load]);      // the screen follows what the app did (also for background syncs)
  const ctl = useSyncController(load);

  const connect = async () => {
    setConnecting(true); ctl.setError(null);
    try {
      const a = await googleConnect();
      showToast(t('google.connected_as', 'Connected as {email}').replace('{email}', a.email));
      if (a.sync) ctl.handle(a.sync); else if (a.syncError) ctl.setError(`${a.syncError} ${t('gd.first_failed', 'Press Sync now to try again.')}`);
    } catch (e: any) { ctl.setError(e.message); } finally { setConnecting(false); void load(); }
  };
  const disconnect = async () => { try { await googleDisconnect(); showToast(t('google.disconnected', 'Google account disconnected from this computer. Your data stays here and in Drive.')); void load(); } catch (e: any) { showToast(e.message, 'error'); } };
  const setPremium = async (on: boolean) => {
    if (!on && !window.confirm(t('google.premium_off_confirm', 'Switch Google sync off for this computer? Nobody will be able to use it and background uploads stop. The data in Google Drive is not touched.'))) return;
    try { await googleSetPremium(on); showToast(on ? t('google.premium_on_toast', 'Google sync is switched on for this computer.') : t('google.premium_off_toast', 'Google sync is switched off for this computer.')); void load(); } catch (e: any) { showToast(e.message, 'error'); }
  };
  const saveCfg = async (e?: React.FormEvent) => {
    e?.preventDefault(); setCfgBusy(true);
    try { await googleSaveConfig(cfgId, cfgSecret); showToast(t('google.cfg_saved', 'Google credentials saved on this computer.')); setCfgOpen(false); setCfgId(''); setCfgSecret(''); void load(); }
    catch (err: any) { showToast(err.message, 'error'); } finally { setCfgBusy(false); }
  };
  const choose = (c: CombineChoice) => { ctl.setConflict(null); void ctl.run({ resolve: c }); };

  const connected = !!st?.account;
  const body = (() => {
    if (loadError) return <p className="py-6 text-sm font-semibold text-rose-600 dark:text-rose-400">{loadError}</p>;
    if (!st) return <div className="py-10 flex justify-center text-slate-400"><Loader2 className="animate-spin" size={22} /></div>;
    const centred = (icon: React.ReactNode, title: string, text: string, action?: React.ReactNode, note?: string) => (
      <div className="py-8 sm:py-10 text-center max-w-md mx-auto">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">{icon}</div>
        <h4 className="mt-4 text-base font-bold text-slate-900 dark:text-white">{title}</h4>
        <p className="mt-1.5 text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">{text}</p>
        {action && <div className="mt-5">{action}</div>}
        {note && <p className="mt-4 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5"><ShieldCheck size={13} />{note}</p>}
      </div>
    );
    if (!st.premium) return centred(<Lock size={24} />, t('gd.premium_title', 'Premium feature'), t('gd.premium_body', 'Google Drive backup is not switched on for this computer. Ask the software provider (iqbal_labs) to enable it.'),
      st.canConfigure ? <button type="button" onClick={() => setPremium(true)} className="btn btn-primary"><Sparkles size={15} />{t('gd.premium_on', 'Switch on')}</button> : undefined);
    if (!st.configured) return centred(<Settings2 size={24} />, t('gd.setup_title', 'One-time setup needed'), t('gd.setup_body', 'This copy of the app needs Google credentials before anyone can sign in.'),
      st.canConfigure ? <button type="button" onClick={() => setCfgOpen(true)} className="btn btn-primary"><Settings2 size={15} />{t('gd.setup_btn', 'Set up Google')}</button> : <span className="text-xs font-semibold text-slate-500">{t('gd.setup_ask', 'Ask the Super User (iqbal_labs) to set it up.')}</span>);
    if (!connected) return (
      <>
        {centred(<Cloud size={26} />, t('gd.empty_title', 'Back up your fund to Google Drive'),
          t('gd.empty_body', 'Sign in once. Your data is then saved automatically, and a new computer gets everything back by signing in with the same account.'),
          <button type="button" onClick={connect} disabled={!editSync || connecting} className="btn btn-primary">{connecting ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />}{connecting ? t('gd.waiting', 'Waiting for Google…') : t('gd.sign_in', 'Sign in with Google')}</button>,
          t('gd.empty_note', 'Only a private app folder in your Drive is used. Nothing else is read.'))}
        {connecting && !prog.p && <p className="-mt-4 text-center text-xs text-slate-500 dark:text-slate-400">{t('gd.browser_hint', 'Finish signing in in your browser, then come back here.')}</p>}
        {connecting && prog.p && <div className="max-w-md mx-auto -mt-3"><ProgressPanel p={prog.p} kind={prog.kind} /></div>}
        {(ctl.error) && <p className="text-center text-xs font-semibold text-rose-600 dark:text-rose-400 mt-3">{ctl.error}</p>}
      </>
    );
    return tab === 'sync' && canSync
      ? <SyncPanel st={st} remote={remote} ctl={ctl} prog={prog} canEdit={editSync} reload={load} onPin={on => setEncDlg(on ? 'on' : 'off')} />
      : <BackupFilesPanel canEdit={editFiles} prog={prog} />;
  })();

  return (
    <div className="card-base overflow-hidden">
      <div className="px-5 sm:px-6 pt-5 pb-4 flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0"><Cloud size={22} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('gd.title', 'Google Drive')}</h3>
            {st?.premium && (connected
              ? <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{t('gd.connected', 'Connected')}</span>
              : <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400"><span className="w-1.5 h-1.5 rounded-full bg-slate-400" />{t('gd.not_connected', 'Not connected')}</span>)}
            {st && !st.premium && <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-900/40 text-violet-800 dark:text-violet-300"><Sparkles size={10} />{t('gd.premium_badge', 'Premium')}</span>}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{connected ? `${st?.account?.name ? st.account.name + ' · ' : ''}${st?.account?.email}` : t('gd.sub_off', 'Keep your fund safe online and on every computer.')}</div>
        </div>
        {st?.premium && (
          <MoreMenu label={t('gd.menu_more', 'More')} items={[
            { label: t('gd.sign_out', 'Sign out of Google'), icon: <LogOut size={15} />, onClick: disconnect, hidden: !connected || !editSync },
            { label: t('gd.credentials', 'Google credentials'), icon: <KeyRound size={15} />, onClick: () => setCfgOpen(true), hidden: !st.canConfigure },
            { label: t('gd.premium_off', 'Switch off for this computer'), icon: <Sparkles size={15} />, onClick: () => setPremium(false), hidden: !st.canConfigure, danger: true },
          ]} />
        )}
      </div>

      {connected && st?.premium && canSync && canFiles && (
        <div role="tablist" className="px-5 sm:px-6 flex gap-6 border-b border-slate-200 dark:border-slate-800">
          {([['sync', t('gd.tab_sync', 'Sync')], ['files', t('gd.tab_files', 'Backup files')]] as const).map(([id, label]) => (
            <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
              className={`-mb-px pb-3 text-[13px] font-semibold border-b-2 transition-colors ${tab === id ? 'border-accent-600 dark:border-accent-500 text-slate-900 dark:text-white' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}`}>{label}</button>
          ))}
        </div>
      )}
      <div className={`px-5 sm:px-6 pb-6 ${connected && st?.premium && canSync && canFiles ? 'pt-5' : 'pt-1'}`}>{body}</div>

      <CombineDialog conflict={ctl.conflict} onClose={() => ctl.setConflict(null)} onChoose={choose} />

      {/* the cloud copy is PIN protected */}
      <PinDialog open={!!ctl.pinFor} mode="enter" fileName={t('google.pin_file', 'Google Drive copy')} onClose={() => ctl.setPinFor(null)}
        onSubmit={async pin => { try { const r = await googleSync({ pin, resolve: ctl.pinFor?.resolve }); if (r.status === 'wrong-pin') return r.message; ctl.setPinFor(null); ctl.handle(r); void load(); return null; } catch (e: any) { return e.message; } }} />
      <PinDialog open={encDlg === 'on'} mode="set" onClose={() => setEncDlg(null)}
        onSubmit={async pin => { try { await googleSetEncryption(true, pin); setEncDlg(null); showToast(t('google.pin_on', 'Sync PIN set. The cloud copy is now encrypted. Remember this PIN: a new computer asks for it.')); void load(); void ctl.run(); return null; } catch (e: any) { return e.message; } }} />
      <Modal open={encDlg === 'off'} onClose={() => setEncDlg(null)} size="sm" icon={<KeyRound size={18} />} title={t('google.pin_off_title', 'Remove the sync PIN?')}
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setEncDlg(null)} className="btn btn-cancel">{t('common.cancel', 'Cancel')}</button>
          <button type="button" className="btn btn-primary" onClick={async () => { try { await googleSetEncryption(false); setEncDlg(null); void load(); void ctl.run(); } catch (e: any) { showToast(e.message, 'error'); } }}>{t('common.remove', 'Remove')}</button></div>}>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{t('google.pin_off_body', 'The next sync stores the cloud copy without a PIN (it is still private to your Google account). New computers will no longer ask for it.')}</p>
      </Modal>

      {/* iqbal_labs only: the Google credentials */}
      <Modal open={cfgOpen} onClose={() => !cfgBusy && setCfgOpen(false)} size="sm" locked={cfgBusy} icon={<KeyRound size={18} />} title={t('google.cfg_title', 'Google credentials')}
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setCfgOpen(false)} disabled={cfgBusy} className="btn btn-cancel">{t('common.cancel', 'Cancel')}</button>
          <button type="submit" form="gd-cfg-form" disabled={cfgBusy || !cfgId.trim() || !cfgSecret.trim()} className="btn btn-primary">{cfgBusy ? t('common.saving', 'Saving…') : t('common.save', 'Save')}</button></div>}>
        <form id="gd-cfg-form" onSubmit={saveCfg} className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{t('google.cfg_body', 'Paste the Client ID and Client secret of the "Desktop app" credential from the Google Cloud console (steps are in docs/google_setup.md). They are stored encrypted by Windows on this computer.')}</p>
          <div><label className="form-label">{t('google.cfg_id', 'Client ID')}</label><input className="form-input font-mono text-[11px]" value={cfgId} onChange={e => setCfgId(e.target.value)} placeholder="123456789012-abc….apps.googleusercontent.com" autoComplete="off" /></div>
          <div><label className="form-label">{t('google.cfg_secret', 'Client secret')}</label><PasswordInput value={cfgSecret} onChange={e => setCfgSecret(e.target.value)} autoComplete="off" /></div>
        </form>
      </Modal>
    </div>
  );
};
