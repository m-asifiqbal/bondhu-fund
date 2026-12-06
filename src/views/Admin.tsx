import React, { useCallback, useEffect, useState } from 'react';
import { Power, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useApp } from '../lib/app';
import type { AdminState } from '../../shared/auth';
import { pad } from '../../shared/accounting';
import { useAuth } from '../lib/auth';

/** Admin only, and online only: the kill switch for the whole app and the on/off switch for each user. Nothing is ever deleted. */
export function Admin() {
  const { t, f, api, act, confirm } = useApp();
  const self = useAuth().user.username;
  const [st, setSt] = useState<AdminState | null>(null);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api.adminState();
    if (!r.ok) { setFailed(true); return; }
    setFailed(false); setSt(r.value); setMessage(r.value.message);
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  const when = (iso: string | null) => { if (!iso) return t('admin.never'); const d = new Date(iso); return `${f.date(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)} ${f.digits(pad(d.getHours()) + ':' + pad(d.getMinutes()))}`; };

  const setDisabled = async (disabled: boolean) => {
    if (disabled && !(await confirm({ title: t('admin.kill_confirm_title'), body: t('admin.kill_confirm_body'), yes: t('admin.kill_confirm_yes'), danger: true }))) return;
    setBusy(true);
    const ok = await act(api.adminSetDisabled(disabled, message), t('admin.saved'));
    setBusy(false);
    if (ok) void load();
  };
  const setActive = async (username: string, name: string, active: boolean) => {
    if (!active && !(await confirm({ title: t('admin.deact_title', { name }), body: t('admin.deact_body'), yes: t('admin.deactivate'), danger: true }))) return;
    const ok = await act(api.adminSetActive(username, active), t('admin.saved'));
    if (ok) void load();
  };

  return (
    <div className="p-6 max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-black">{t('admin.title')}</h1>
        <button className="btn" onClick={() => void load()}><RefreshCw size={15} />{t('admin.refresh')}</button>
      </div>

      {failed && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] font-bold text-rose-800">{t('admin.needs_online')}</div>}

      {st && (
        <>
          <div className="card p-6">
            <div className="text-[13px] font-black text-slate-900">{t('admin.kill_title')}</div>
            <div className={`mt-3 flex items-center gap-2 text-[13px] font-bold ${st.disabled ? 'text-rose-700' : 'text-emerald-700'}`} data-testid="kill-status">
              {st.disabled ? <ShieldAlert size={18} /> : <ShieldCheck size={18} />}{st.disabled ? t('admin.kill_on_status') : t('admin.kill_off_status')}
            </div>
            <div className="mt-4">
              <label className="label" htmlFor="k-msg">{t('admin.kill_message')}</label>
              <input id="k-msg" className="input" value={message} onChange={e => setMessage(e.target.value)} maxLength={300} />
            </div>
            <div className="mt-4 flex justify-end">
              {st.disabled
                ? <button className="btn btn-primary" disabled={busy} onClick={() => setDisabled(false)}><Power size={15} />{t('admin.kill_turn_on')}</button>
                : <button className="btn btn-danger" disabled={busy} onClick={() => setDisabled(true)}><Power size={15} />{t('admin.kill_turn_off')}</button>}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line text-[13px] font-black text-slate-900">{t('admin.users_title')}</div>
            <table className="tbl">
              <thead><tr><th>{t('admin.col_user')}</th><th>{t('admin.col_role')}</th><th>{t('admin.col_last')}</th><th>{t('admin.col_access')}</th><th /></tr></thead>
              <tbody>
                {st.users.map(u => {
                  const me = u.username === self;
                  return (
                    <tr key={u.username} data-user={u.username}>
                      <td>
                        <div className="font-semibold">{u.name} {me && <span className="text-slate-400 font-medium">{t('admin.you')}</span>}</div>
                        <div className="text-[11px] text-slate-500">{u.username}{u.email ? ` · ${u.email}` : ''}</div>
                      </td>
                      <td>{t('auth.role.' + u.role)}</td>
                      <td className="text-[12px]">{when(u.last_login_at)}{u.signed_in_now && <span className="badge b-paid ml-2">{t('admin.online_now')}</span>}</td>
                      <td><span className={`badge ${u.active ? 'b-paid' : 'b-over'}`}>{u.active ? t('admin.active') : t('admin.deactivated')}</span></td>
                      <td className="text-right">
                        {u.active
                          ? <button className="btn btn-sm btn-danger" disabled={me} onClick={() => setActive(u.username, u.name, false)}>{t('admin.deactivate')}</button>
                          : <button className="btn btn-sm" onClick={() => setActive(u.username, u.name, true)}>{t('admin.activate')}</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

