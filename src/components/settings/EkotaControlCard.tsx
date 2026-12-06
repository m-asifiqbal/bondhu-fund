import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Loader2, Power, RefreshCw, ShieldCheck, ShieldOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { licenseAdminState, ekotaState, ekotaSetDisabled, ekotaSetActive } from '../../services/db';
import type { EkotaState } from '../../types';

type Phase = 'loading' | 'noconfig' | 'nosignin' | 'ready' | 'error';
type Ask = null | { kind: 'off' } | { kind: 'deactivate'; username: string; name: string };

/**
 * iqbal_labs only. The on/off switch of Shopno Bilash Ekota Shongho (the free "Basic" app) and of each of its users.
 * It talks to the same Supabase project as License Control, with the same owner login, so no extra password is needed.
 * Inactive = nobody but that app's own admin can sign in, and everyone else is signed out within about a minute. No data is deleted.
 */
export const EkotaControlCard: React.FC = () => {
  const { t, showToast, setActiveTab } = useApp();
  const [phase, setPhase] = useState<Phase>('loading');
  const [st, setSt] = useState<EkotaState | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);

  const load = useCallback(async () => {
    setPhase('loading'); setErr('');
    try {
      const a = await licenseAdminState();
      if (!a.configured) { setPhase('noconfig'); return; }
      if (!a.account) { setPhase('nosignin'); return; }
      const s = await ekotaState();
      setSt(s); setMsg(s.message); setPhase('ready');
    } catch (e: any) {
      if (/Sign in/i.test(String(e?.message))) setPhase('nosignin');
      else { setErr(String(e?.message || e)); setPhase('error'); }
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); showToast(done); await load(); }
    catch (e: any) { showToast(String(e?.message || e), 'error'); }
    finally { setBusy(false); setAsk(null); }
  };

  const active = st ? !st.disabled : false;
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : t('ekota.never', 'Never'));

  return (
    <div className="card-base p-6" data-testid="ekota-card">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${phase === 'ready' && !active ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50' : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50'}`}>
            {phase === 'ready' && !active ? <ShieldOff size={20} /> : <ShieldCheck size={20} />}
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">{t('ekota.title', 'Shopno Bilash Ekota Shongho: free Basic app')}</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-xl leading-relaxed">{t('ekota.sub', 'Switch the whole app on or off, and each of its users. Inactive means nobody except that app\'s own admin can sign in, and people already signed in are signed out within about a minute. No data is deleted.')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {phase === 'ready' && (
            <span data-testid="ekota-status" className={`px-2.5 py-1 rounded-full text-[11px] font-black ${active ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'}`}>
              {active ? t('ekota.active', 'Active') : t('ekota.inactive', 'Inactive')}
            </span>
          )}
          <button type="button" className="btn btn-sm" onClick={() => void load()} disabled={busy || phase === 'loading'} aria-label={t('ekota.refresh', 'Refresh')} title={t('ekota.refresh', 'Refresh')}><RefreshCw size={13} /></button>
        </div>
      </div>

      {phase === 'loading' && <div className="mt-5 flex items-center gap-2 text-xs text-slate-500"><Loader2 size={14} className="animate-spin" />{t('common.loading', 'Loading…')}</div>}

      {phase === 'noconfig' && <p className="mt-5 text-xs text-amber-700 dark:text-amber-300">{t('ekota.noconfig', 'This build has no Supabase project configured (config/supabase.json).')}</p>}

      {phase === 'nosignin' && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-3">
          <p className="text-xs text-amber-800 dark:text-amber-200">{t('ekota.nosignin', 'Sign in with your Supabase admin account in License Control first. The same sign-in is used here.')}</p>
          <button type="button" className="btn btn-sm" onClick={() => setActiveTab('license')}><KeyRound size={13} />{t('nav.license', 'License Control')}</button>
        </div>
      )}

      {phase === 'error' && (
        <div className="mt-5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200" role="alert">{err}</div>
      )}

      {phase === 'ready' && st && (
        <>
          <div className="mt-5">
            <label className="form-label" htmlFor="ekota-msg">{t('ekota.message', 'Message shown to users while it is inactive')}</label>
            <input id="ekota-msg" className="form-input" value={msg} maxLength={300} onChange={e => setMsg(e.target.value)} />
          </div>
          <div className="mt-4 flex justify-end">
            {active
              ? <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setAsk({ kind: 'off' })}><Power size={14} />{t('ekota.set_inactive', 'Set Inactive for everyone')}</button>
              : <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run(() => ekotaSetDisabled(false, msg), t('ekota.now_active', 'The app is Active again.'))}><Power size={14} />{t('ekota.set_active', 'Set Active')}</button>}
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/60 text-left text-[10px] uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2">{t('ekota.user', 'User')}</th><th className="px-3 py-2">{t('ekota.last', 'Last sign-in')}</th><th className="px-3 py-2">{t('ekota.access', 'Access')}</th><th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {st.users.map(u => (
                  <tr key={u.username} className="border-t border-slate-100 dark:border-slate-800" data-user={u.username}>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-slate-900 dark:text-white">{u.name}</div>
                      <div className="text-[10px] text-slate-500">{u.username}{u.email ? ` · ${u.email}` : ''} · {u.role === 'admin' ? t('ekota.role_admin', 'Admin') : t('ekota.role_user', 'User')}</div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{when(u.last_login_at)}{u.signed_in_now && <span className="ml-2 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">{t('ekota.online', 'Signed in now')}</span>}</td>
                    <td className="px-3 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${u.active ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>{u.active ? t('ekota.active', 'Active') : t('ekota.inactive', 'Inactive')}</span></td>
                    <td className="px-3 py-2.5 text-right">
                      {u.active
                        ? <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setAsk({ kind: 'deactivate', username: u.username, name: u.name })}>{t('ekota.deactivate', 'Deactivate')}</button>
                        : <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run(() => ekotaSetActive(u.username, true), t('ekota.user_activated', 'User activated.'))}>{t('ekota.activate', 'Activate')}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={!!ask} onClose={() => !busy && setAsk(null)} size="sm" tone="danger" locked={busy}
        title={ask?.kind === 'off' ? t('ekota.confirm_off_title', 'Set the app Inactive for everyone?') : t('ekota.confirm_deact_title', 'Deactivate {name}?').replace('{name}', ask?.kind === 'deactivate' ? ask.name : '')}
        footer={<div className="flex justify-end gap-2">
          <button type="button" className="btn" disabled={busy} onClick={() => setAsk(null)}>{t('common.cancel', 'Cancel')}</button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => {
            if (ask?.kind === 'off') void run(() => ekotaSetDisabled(true, msg), t('ekota.now_inactive', 'The app is Inactive.'));
            else if (ask?.kind === 'deactivate') void run(() => ekotaSetActive(ask.username, false), t('ekota.user_deactivated', 'User deactivated.'));
          }}>{ask?.kind === 'off' ? t('ekota.set_inactive_yes', 'Yes, set Inactive') : t('ekota.deactivate', 'Deactivate')}</button>
        </div>}
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {ask?.kind === 'off'
            ? t('ekota.confirm_off_body', 'Everyone except that app\'s own admin is signed out within about a minute and cannot sign in again. No data is deleted. You can set it Active again at any time.')
            : t('ekota.confirm_deact_body', 'They are signed out within about a minute and cannot sign in until you activate them again. No data is deleted.')}
        </p>
      </Modal>
    </div>
  );
};
