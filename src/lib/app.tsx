import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Api } from '../../shared/api';
import type { Entry, Result, Snapshot } from '../../shared/types';
import { todayISO } from '../../shared/accounting';
import { makeT, hasKey, type TFn } from './i18n';
import { makeFmt, type Fmt } from './format';
import { orgDisplay } from './brand';
import { Modal } from '../components/Modal';

declare global { interface Window { api?: Api } }

export type View = 'home' | 'entries' | 'members' | 'fines' | 'expenses' | 'admin' | 'settings';

export interface EntryFormOpts { entry?: Entry; memberId?: number; month?: string; sub?: number; fine?: number }
interface ConfirmOpts { title: string; body: string; yes: string; danger?: boolean }

interface Ctx {
  snap: Snapshot;
  t: TFn;
  f: Fmt;
  today: string;
  view: View;
  go: (v: View) => void;
  api: Api;
  /** Runs a call, shows the error (translated) when it fails, and returns the value or null. */
  act: <T>(p: Promise<Result<T>>, okMsg?: string) => Promise<T | null>;
  adopt: (s: Snapshot) => void;
  toast: (msg: string, kind?: 'ok' | 'error') => void;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  entryForm: { open: EntryFormOpts | null; show: (o?: EntryFormOpts) => void; hide: () => void };
}

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside provider');
  return c;
};

export function AppProvider({ children }: { children: (ctx: Ctx) => React.ReactNode }) {
  const api = window.api;
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [view, setView] = useState<View>('home');
  const [today, setToday] = useState(todayISO());
  const [toastMsg, setToastMsg] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const [confirmState, setConfirmState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const [entryOpts, setEntryOpts] = useState<EntryFormOpts | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!api) return;
    api.snapshot().then(r => (r.ok ? setSnap(r.value) : setFatal(r.error)));
  }, [api]);

  // "today" changes at midnight and when the window is opened again after a long time
  useEffect(() => {
    const tick = () => setToday(todayISO());
    const id = window.setInterval(tick, 60_000);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(id); window.removeEventListener('focus', tick); };
  }, []);

  const lang = snap?.settings.language ?? 'bn';
  const t = useMemo(() => makeT(lang), [lang]);
  const f = useMemo(() => makeFmt(lang), [lang]);
  useEffect(() => { document.documentElement.lang = lang; try { localStorage.setItem('bfb.lang', lang); } catch { /* the sign-in page just uses Bangla */ } }, [lang]);

  // the window's title bar shows the society's name in the chosen language (never the product name)
  useEffect(() => { if (snap) document.title = orgDisplay(snap.settings.orgName, t); }, [snap, t]);

  const toast = useCallback((msg: string, kind: 'ok' | 'error' = 'ok') => {
    setToastMsg({ msg, kind });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), kind === 'error' ? 6000 : 2500);
  }, []);

  const act = useCallback(async <T,>(p: Promise<Result<T>>, okMsg?: string): Promise<T | null> => {
    const r = await p;
    if (!r.ok) { toast(hasKey('err.' + r.error) ? t('err.' + r.error) : t('err.unexpected'), 'error'); return null; }
    if (okMsg) toast(okMsg);
    return r.value;
  }, [t, toast]);

  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>(resolve => setConfirmState({ ...o, resolve })), []);
  const answer = (v: boolean) => { confirmState?.resolve(v); setConfirmState(null); };

  if (!api) return <div className="h-full flex items-center justify-center text-sm text-slate-600">{makeT('bn')('app.no_bridge')} / {makeT('en')('app.no_bridge')}</div>;
  if (fatal) return <div className="h-full flex items-center justify-center text-sm text-rose-700">{makeT('bn')('err.unexpected')}</div>;
  if (!snap) return <div className="h-full flex items-center justify-center text-sm text-slate-500">{makeT('bn')('app.loading')}</div>;

  const ctx: Ctx = {
    snap, t, f, today, view, go: setView, api, act, adopt: setSnap, toast, confirm,
    entryForm: { open: entryOpts, show: (o = {}) => setEntryOpts(o), hide: () => setEntryOpts(null) },
  };

  return (
    <AppCtx.Provider value={ctx}>
      {children(ctx)}
      {toastMsg && (
        <div role="status" className={`no-print fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] px-5 py-3 rounded-xl text-[13px] font-bold shadow-lg max-w-xl text-center ${toastMsg.kind === 'error' ? 'bg-rose-700 text-white' : 'bg-slate-900 text-white'}`}>
          {toastMsg.msg}
        </div>
      )}
      {confirmState && (
        <Modal title={confirmState.title} onClose={() => answer(false)} narrow
          footer={<>
            <button className="btn" onClick={() => answer(false)}>{t('common.cancel')}</button>
            <button className={`btn ${confirmState.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => answer(true)} autoFocus>{confirmState.yes}</button>
          </>}>
          <p className="text-[13px] text-slate-700 leading-relaxed">{confirmState.body}</p>
        </Modal>
      )}
    </AppCtx.Provider>
  );
}
