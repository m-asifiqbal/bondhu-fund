import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Globe, Loader2, LockKeyhole, LogIn, ShieldCheck, User } from 'lucide-react';
import type { AuthState } from '../../shared/auth';
import type { Lang } from '../../shared/types';
import { makeT } from '../lib/i18n';
import logo from '../assets/logo.jpg';

export const readLang = (): Lang => { try { return localStorage.getItem('bfb.lang') === 'en' ? 'en' : 'bn'; } catch { return 'bn'; } };

/** Why the last session ended, shown above the form. `app_disabled|message` carries the administrator's own words. */
export function endedText(t: ReturnType<typeof makeT>, reason: string) {
  const [code, detail] = [reason.split('|')[0], reason.split('|').slice(1).join('|')];
  const base = code === 'expired' ? t('auth.ended.expired') : code === 'inactive' ? t('auth.ended.inactive') : code === 'app_disabled' ? t('auth.ended.disabled') : t('auth.ended.other');
  return code === 'app_disabled' && detail ? `${base} ${detail}` : base;
}

export function failText(t: ReturnType<typeof makeT>, error: string) {
  const [code, ...rest] = error.split('|');
  const detail = rest.join('|');
  switch (code) {
    case 'invalid': return t('auth.err.invalid');
    case 'locked_out': return t('auth.err.locked', { min: Math.max(1, Math.ceil((Number(detail) || 600) / 60)) });
    case 'inactive': return t('auth.err.inactive');
    case 'app_disabled': return detail ? `${t('auth.err.disabled')} ${detail}` : t('auth.err.disabled');
    case 'offline': return t('auth.err.offline');
    case 'not_set_up': return t('auth.err.not_set_up');
    case 'not_configured': return t('auth.err.not_configured');
    default: return t('auth.err.unexpected');
  }
}

/** The sign-in page. It is the only thing the app shows until Supabase has accepted a username and password. */
export function Login({ reason, onSignedIn }: { reason: string; onSignedIn: (s: AuthState) => void }) {
  const [lang, setLang] = useState<Lang>(readLang());
  const t = useMemo(() => makeT(lang), [lang]);
  const [who, setWho] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const userRef = useRef<HTMLInputElement>(null);
  useEffect(() => { userRef.current?.focus(); }, []);
  useEffect(() => { document.title = t('brand.org'); }, [t]);
  useEffect(() => { document.documentElement.lang = lang; try { localStorage.setItem('bfb.lang', lang); } catch { /* ignore */ } }, [lang]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!who.trim() || !password) return setError(t('auth.fill'));
    setBusy(true); setError('');
    try {
      const r = await window.api!.signIn(who.trim(), password);
      if (r.ok) { setPassword(''); onSignedIn(r.value); return; }
      setError(failText(t, r.error));
      setPassword('');
    } catch { setError(t('auth.err.unexpected')); }
    finally { setBusy(false); }
  };

  return (
    <div className="h-full w-full flex bg-page">
      <div className="hidden lg:flex w-[42%] bg-gradient-to-br from-brand-800 via-brand-700 to-side text-white p-12 flex-col justify-between relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-96 h-96 rounded-full bg-white/5" />
        <div className="absolute -left-16 bottom-10 w-72 h-72 rounded-full bg-brand-200/10" />
        <div className="relative flex items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-white p-1.5"><img src={logo} alt="" className="w-full h-full object-contain" /></div>
          <div className="text-xl font-black leading-tight">{t('brand.org')}</div>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-[30px] font-black leading-snug">{t('brand.motto')}</h1>
          <p className="mt-4 text-sm text-emerald-100/80 leading-relaxed">{lang === 'bn' ? 'সদস্য, মাসিক চাঁদা, জরিমানা ও খরচ: সহজ ও নির্ভুল।' : 'Members, monthly subscriptions, fines and expenses: simple and exact.'}</p>
        </div>
        <div className="relative flex items-center gap-2 text-xs text-emerald-100/70"><ShieldCheck size={15} />{lang === 'bn' ? 'শুধু অনুমোদিত ব্যবহারকারীরা প্রবেশ করতে পারেন।' : 'Authorised users only.'}</div>
      </div>

      <div className="flex-1 flex flex-col">
        <div className="flex justify-end p-5">
          <button type="button" onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')} className="btn btn-sm"><Globe size={14} />{lang === 'bn' ? 'English' : 'বাংলা'}</button>
        </div>
        <div className="flex-1 flex items-center justify-center px-6 pb-16">
          <form onSubmit={submit} className="w-full max-w-sm" noValidate>
            <div className="lg:hidden mb-6 flex flex-col items-center text-center">
              <div className="w-16 h-16 rounded-2xl bg-white p-1.5 shadow"><img src={logo} alt="" className="w-full h-full object-contain" /></div>
              <div className="mt-3 text-lg font-black text-slate-900">{t('brand.org')}</div>
              <div className="mt-1 text-[11px] text-slate-500 leading-snug">{t('brand.motto')}</div>
            </div>
            <h2 className="text-2xl font-black text-slate-900">{t('auth.title')}</h2>
            <p className="mt-1 text-[13px] text-slate-600">{t('auth.sub')}</p>

            {reason && <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] font-bold text-amber-900 leading-relaxed">{endedText(t, reason)}</div>}

            <div className="mt-6">
              <label className="label" htmlFor="l-user">{t('auth.user')}</label>
              <div className="relative">
                <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input id="l-user" ref={userRef} className="input !pl-9" autoComplete="username" spellCheck={false} autoCapitalize="none" value={who} onChange={e => { setWho(e.target.value); setError(''); }} maxLength={200} />
              </div>
            </div>
            <div className="mt-4">
              <label className="label" htmlFor="l-pass">{t('auth.password')}</label>
              <div className="relative">
                <LockKeyhole size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input id="l-pass" className="input !pl-9 !pr-10" type={show ? 'text' : 'password'} autoComplete="current-password" value={password}
                  onChange={e => { setPassword(e.target.value); setError(''); }} onKeyUp={e => setCaps(e.getModifierState?.('CapsLock') ?? false)} maxLength={200} />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? t('auth.hide') : t('auth.show')} title={show ? t('auth.hide') : t('auth.show')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </div>
              {caps && <span className="hint text-amber-700">{t('auth.caps')}</span>}
            </div>

            {error && <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-[12px] font-bold text-rose-800 leading-relaxed">{error}</div>}

            <button type="submit" disabled={busy} className="btn btn-primary w-full !h-11 mt-5 text-sm">
              {busy ? <><Loader2 size={16} className="animate-spin" />{t('auth.busy')}</> : <><LogIn size={16} />{t('auth.submit')}</>}
            </button>
            <p className="mt-4 text-[11px] text-slate-500 leading-relaxed">{t('auth.needs_internet')}</p>
          </form>
        </div>
      </div>
    </div>
  );
}
