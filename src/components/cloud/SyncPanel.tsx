import React, { useState } from 'react';
import { CheckCircle2, CloudUpload, CloudDownload, AlertTriangle, GitMerge, RefreshCw, Info, X, ChevronDown, Cloud } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { googleSetAuto } from '../../services/db';
import { ProgressPanel, SettingRow, Switch, useAgo, type FlowKind } from './CloudUi';
import type { useSyncController } from './useSync';
import type { GoogleProgress, GoogleStatus, RemoteCheck, SyncResult } from '../../types';

type Ctl = ReturnType<typeof useSyncController>;

/** What the user reads after a sync: one plain sentence (plus what was added, when combining). */
function useResultText() {
  const { t, toBanglaDigits, language, formatDate } = useApp();
  const n = (v: number | string) => (language === 'bn' ? toBanglaDigits(v) : String(v));
  return (r: SyncResult): string => {
    if (r.status === 'merged' && r.merge) {
      const m = r.merge;
      const parts = [m.members && t('gd.add_members', '{n} members').replace('{n}', n(m.members)), m.payments && t('gd.add_payments', '{n} payments').replace('{n}', n(m.payments)),
        m.expenses && t('gd.add_expenses', '{n} expenses').replace('{n}', n(m.expenses)), m.investments && t('gd.add_investments', '{n} investments').replace('{n}', n(m.investments)),
        m.returns && t('gd.add_returns', '{n} investment returns').replace('{n}', n(m.returns))].filter(Boolean).join(', ');
      return t('gd.r_merged', 'Your Google Drive data was restored and {list} from this computer were added.').replace('{list}', parts);
    }
    if (r.status === 'pulled' && r.restoredFrom) return t('gd.r_earlier', 'The newest copy was empty, so the copy saved on {d} was restored.').replace('{d}', formatDate(r.restoredFrom));
    if (r.status === 'pulled' && r.merge) return t('gd.r_nothing_new', 'Your Google Drive data was restored. Nothing on this computer was new, so nothing was added.');
    if (r.status === 'pulled') return t('gd.r_pulled', 'Your data was restored from Google Drive.');
    if (r.status === 'pushed') return t('gd.r_pushed', 'Your data is saved in Google Drive.');
    if (r.status === 'up-to-date') return r.message.startsWith('Newer data') ? t('gd.r_newer', 'Newer data is waiting in Google Drive. Press Sync now to bring it here.') : r.message.startsWith('This computer has no data') ? t('gd.r_empty_here', 'This computer has no data yet. Press Sync now to bring your data from Google Drive.') : t('gd.r_uptodate', 'Everything was already up to date.');
    if (r.status === 'nothing') return t('gd.r_nothing', 'There is nothing to sync yet: no data here and none in Google Drive.');
    return r.message;
  };
}

export const SyncPanel: React.FC<{
  st: GoogleStatus; remote: RemoteCheck | null; ctl: Ctl; prog: { p: GoogleProgress | null; kind: FlowKind }; canEdit: boolean; reload: () => void; onPin: (on: boolean) => void;
}> = ({ st, remote, ctl, prog, canEdit, reload, onPin }) => {
  const { t, showToast, toBanglaDigits, language } = useApp();
  const ago = useAgo();
  const resultText = useResultText();
  const n = (v: number | string) => (language === 'bn' ? toBanglaDigits(v) : String(v));
  const [how, setHow] = useState(false);
  const working = ctl.busy || !!prog.p;

  // ---- one honest status, in this order of importance
  const failed = /^failed:/.test(st.sync.lastResult || '');
  const failMsg = (st.sync.lastResult || '').replace(/^failed:\s*/, '');
  type Hero = { tone: 'ok' | 'wait' | 'info' | 'bad' | 'idle'; icon: React.ReactNode; title: string; sub: string; label: string; primary: boolean };
  const localEmpty = !((st.local?.members ?? 0) + (st.local?.collections ?? 0) + (st.local?.expenses ?? 0) + (st.local?.investments ?? 0) + (st.local?.loans ?? 0) + (st.local?.drafts ?? 0));
  const cloudData = remote?.remote ? (['members', 'collections', 'expenses', 'investments', 'loans', 'drafts'] as const).some(k => (remote.remote!.counts?.[k] ?? 0) > 0) : false;
  const hero: Hero = failed
    ? { tone: 'bad', icon: <AlertTriangle size={20} />, title: t('gd.s_failed', 'The last sync did not finish'), sub: failMsg, label: t('gd.try_again', 'Try again'), primary: true }
    : localEmpty && cloudData
      ? { tone: 'info', icon: <CloudDownload size={20} />, title: t('gd.s_empty', 'This computer has no data'), sub: t('gd.s_empty_sub', 'Google Drive has your data from {dev}, {when}. Bring it back here.').replace('{dev}', remote?.remote?.deviceName || '').replace('{when}', ago(remote?.remote?.at)), label: t('gd.restore_drive', 'Restore from Google Drive'), primary: true }
    : remote?.remoteNewer && remote.localDirty
      ? { tone: 'info', icon: <GitMerge size={20} />, title: t('gd.s_both', 'Both sides have changes'), sub: t('gd.s_both_sub', 'Choose how to combine them.'), label: t('gd.choose', 'Choose…'), primary: true }
      : remote?.remoteNewer
        ? { tone: 'info', icon: <CloudDownload size={20} />, title: t('gd.s_newer', 'Newer data in Google Drive'), sub: t('gd.s_newer_sub', 'From {dev}, {when}.').replace('{dev}', remote.remote?.deviceName || '').replace('{when}', ago(remote.remote?.at)), label: t('gd.sync_now', 'Sync now'), primary: true }
        : st.sync.dirty
          ? { tone: 'wait', icon: <CloudUpload size={20} />, title: t('gd.s_pending', 'Changes waiting to upload'), sub: st.sync.auto ? t('gd.s_pending_auto', 'They upload automatically, or you can back up now.') : t('gd.s_pending_manual', 'Automatic backup is off. Back up now to save them.'), label: t('gd.back_up_now', 'Back up now'), primary: true }
          : st.sync.lastSyncAt
            ? { tone: 'ok', icon: <CheckCircle2 size={20} />, title: t('gd.s_ok', 'Everything is saved in Google Drive'), sub: t('gd.s_ok_sub', 'Last synced {when}.').replace('{when}', ago(st.sync.lastSyncAt)), label: t('gd.sync_now', 'Sync now'), primary: false }
            : { tone: 'idle', icon: <Cloud size={20} />, title: t('gd.s_never', 'Not synced yet'), sub: t('gd.s_never_sub', 'Press Sync now to save your data, or to bring it back on a new computer.'), label: t('gd.sync_now', 'Sync now'), primary: true };
  const toneCls: Record<Hero['tone'], { box: string; icon: string }> = {
    ok: { box: 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/15', icon: 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300' },
    wait: { box: 'border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/15', icon: 'bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300' },
    info: { box: 'border-sky-200 dark:border-sky-900/60 bg-sky-50/50 dark:bg-sky-950/15', icon: 'bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300' },
    bad: { box: 'border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/15', icon: 'bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300' },
    idle: { box: 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-night-12202a', icon: 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300' },
  };

  const toggleAuto = async (on: boolean) => { try { await googleSetAuto(on); reload(); } catch (e: any) { showToast(e.message, 'error'); } };
  const members = st.local?.members ?? 0, payments = st.local?.collections ?? 0;
  const cloud = remote?.remote;

  return (
    <div className="space-y-5">
      {working ? (
        <ProgressPanel p={prog.p} kind={prog.kind} starting={ctl.busy} />
      ) : (
        <div className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border p-4 sm:p-5 ${toneCls[hero.tone].box}`}>
          <div className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${toneCls[hero.tone].icon}`}>{hero.icon}</div>
          <div className="min-w-0 flex-1 basis-56">
            <div className="text-[15px] font-bold text-slate-900 dark:text-white leading-snug">{hero.title}</div>
            {hero.sub && <div className="text-[13px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">{hero.sub}</div>}
          </div>
          <button type="button" onClick={() => ctl.run()} disabled={!canEdit} className={`btn ${hero.primary ? 'btn-primary' : 'btn-outline'}`}><RefreshCw size={15} />{hero.label}</button>
        </div>
      )}

      {/* the answer to the last sync, in one sentence */}
      {!working && ctl.result && (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-night-142026 px-4 py-3 text-[13px] text-slate-700 dark:text-slate-200">
          <Info size={16} className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{resultText(ctl.result)}</div>
            {ctl.result.merge && (ctl.result.merge.skipped.length > 0 || ctl.result.merge.others.loans + ctl.result.merge.others.drafts + ctl.result.merge.others.settlements > 0) && (
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {ctl.result.merge.skipped.length > 0 && t('gd.r_skipped', '{n} item(s) could not be added.').replace('{n}', n(ctl.result.merge.skipped.length)) + ' '}
                {ctl.result.merge.others.loans + ctl.result.merge.others.drafts + ctl.result.merge.others.settlements > 0 && t('gd.r_others', 'Loans and settlements on this computer are not combined. They stay in the safety copy.')}
              </div>
            )}
          </div>
          <button type="button" aria-label={t('common.close', 'Close')} onClick={() => ctl.setResult(null)} className="shrink-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"><X size={15} /></button>
        </div>
      )}
      {!working && ctl.error && !failed && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20 px-4 py-3 text-[13px] font-semibold text-rose-800 dark:text-rose-300"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{ctl.error}</div>
      )}

      {/* what each side holds */}
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('gd.f_here', 'This computer')}</dt>
          <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">{t('gd.f_here_v', 'Members {m} · Payments {p}').replace('{m}', n(members)).replace('{p}', n(payments))}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('gd.f_cloud', 'Google Drive')}</dt>
          <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
            {cloud ? <>{t('gd.f_cloud_v', 'Version {r}').replace('{r}', n(cloud.revision))}<span className="font-medium text-slate-500 dark:text-slate-400"> · {ago(cloud.at)} · {cloud.deviceName}</span></> : <span className="font-medium text-slate-500 dark:text-slate-400">{t('gd.f_none', 'No copy yet')}</span>}
          </dd>
        </div>
      </dl>

      {/* the two settings that matter */}
      <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
        <SettingRow title={t('gd.auto', 'Back up automatically')} sub={t('gd.auto_sub', 'Uploads your changes in the background.')}
          control={<Switch on={st.sync.auto} onChange={toggleAuto} disabled={!canEdit} label={t('gd.auto', 'Back up automatically')} />} />
        <SettingRow title={t('gd.pin', 'Protect with a PIN')} sub={t('gd.pin_sub', 'Encrypts the copy in Google Drive. A new computer asks for the PIN once.')}
          control={<Switch on={st.sync.encrypt} onChange={onPin} disabled={!canEdit} label={t('gd.pin', 'Protect with a PIN')} />} />
      </div>

      {/* the details most people never need, folded away */}
      <div>
        <button type="button" onClick={() => setHow(h => !h)} aria-expanded={how} className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200">
          <ChevronDown size={14} className={`transition-transform ${how ? 'rotate-180' : ''}`} />{t('gd.how', 'How it works')}
        </button>
        {how && (
          <ul className="mt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-5 leading-relaxed">
            <li>{t('gd.how1', 'Changes upload automatically every 10 minutes and when the app starts.')}</li>
            <li>{t('gd.how2', 'The newest 10 copies are kept; older ones are deleted.')}</li>
            <li>{t('gd.how3', 'If an upload fails it is tried again after 10 seconds.')}</li>
            <li>{t('gd.how4', 'On a new computer, signing in with the same account brings everything back.')}</li>
            <li>{t('gd.how5', 'An empty computer never replaces your Google Drive copy.')}</li>
          </ul>
        )}
      </div>
    </div>
  );
};
