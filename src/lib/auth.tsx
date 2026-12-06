import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AuthState, AuthUser } from '../../shared/auth';
import { Login } from '../views/Login';
import { makeT } from './i18n';

interface AuthCtx { user: AuthUser; remainingMs: number; signOut: () => Promise<void> }
const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside the sign-in gate');
  return c;
};

/**
 * Holds the whole app behind the sign-in page. The data is only requested after a session exists (and the main process refuses
 * to answer without one), and it is dropped from memory the moment the session ends.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const api = window.api;
  const [phase, setPhase] = useState<'loading' | 'out' | 'in'>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [reason, setReason] = useState('');
  const [run, setRun] = useState(0);

  const adopt = (s: AuthState) => {
    if (s.signedIn && s.user) { setUser(s.user); setRemaining(s.remainingMs); setPhase('in'); }
    else { setUser(null); setPhase('out'); }
  };

  useEffect(() => {
    if (!api) return;
    api.authState().then(r => (r.ok ? adopt(r.value) : setPhase('out')), () => setPhase('out'));
    // the main process says so when a session ends by itself (12 hours, deactivated, app switched off)
    const off = api.onAuthEnded(why => { setReason(why); setUser(null); setPhase('out'); });
    // keeps the "time left" fresh, and is a safety net if the notice above was ever missed
    const id = window.setInterval(() => {
      api.authState().then(r => {
        if (!r.ok) return;
        if (r.value.signedIn) setRemaining(r.value.remainingMs);
        else setPhase(p => { if (p === 'in') { setReason('expired'); setUser(null); return 'out'; } return p; });
      }, () => undefined);
    }, 30_000);
    return () => { off(); window.clearInterval(id); };
  }, [api]);

  if (!api) return <div className="h-full flex items-center justify-center text-sm text-slate-600">{makeT('bn')('app.no_bridge')} / {makeT('en')('app.no_bridge')}</div>;
  if (phase === 'loading') return <div className="h-full flex items-center justify-center text-sm text-slate-500">{makeT('bn')('app.loading')}</div>;
  if (phase === 'out' || !user) return <Login reason={reason} onSignedIn={s => { setReason(''); setRun(n => n + 1); adopt(s); }} />;

  const signOut = async () => { await api.signOut(); setReason(''); setUser(null); setPhase('out'); };
  return <Ctx.Provider value={{ user, remainingMs: remaining, signOut }}><React.Fragment key={run}>{children}</React.Fragment></Ctx.Provider>;
}
