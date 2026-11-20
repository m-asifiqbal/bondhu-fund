import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, MoreHorizontal, AlertTriangle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { onGoogleProgress } from '../../services/db';
import type { GoogleProgress } from '../../types';

/** An on/off switch (immediate effect), the control the OS settings pages use. */
export const Switch: React.FC<{ on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }> = ({ on, onChange, disabled, label }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0f1a20] disabled:opacity-50 disabled:cursor-not-allowed ${on ? 'bg-accent-600 dark:bg-accent-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
    <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
  </button>
);

/** One line of a settings list: what it is, one short sentence, and the control on the right. */
export const SettingRow: React.FC<{ title: string; sub?: string; control: React.ReactNode }> = ({ title, sub, control }) => (
  <div className="flex items-center justify-between gap-4 py-3.5">
    <div className="min-w-0">
      <div className="text-[13px] font-semibold text-slate-900 dark:text-white">{title}</div>
      {sub && <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sub}</div>}
    </div>
    {control}
  </div>
);

/** Small "…" menu for the rare actions (sign out, credentials), so they do not crowd the screen. */
export const MoreMenu: React.FC<{ label: string; items: Array<{ label: string; icon?: React.ReactNode; onClick: () => void; danger?: boolean; hidden?: boolean }> }> = ({ label, items }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const shown = items.filter(i => !i.hidden);
  if (!shown.length) return null;
  return (
    <div className="relative" ref={ref}>
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)} className="btn btn-outline btn-sm btn-icon"><MoreHorizontal size={16} /></button>
      {open && (
        <div role="menu" className="absolute right-0 mt-1.5 z-30 min-w-[13rem] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-night-16252d shadow-xl py-1.5 text-[13px]">
          {shown.map(i => (
            <button key={i.label} type="button" role="menuitem" onClick={() => { setOpen(false); i.onClick(); }}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-left font-medium hover:bg-slate-50 dark:hover:bg-night-1b2c34 ${i.danger ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}`}>
              {i.icon}{i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/** "5 minutes ago", "yesterday", or a date once it is older than a week; digits follow the app language. */
export function useAgo() {
  const { language, formatDate, toBanglaDigits } = useApp();
  return useCallback((iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(iso); if (Number.isNaN(d.getTime())) return String(iso);
    const sec = Math.round((d.getTime() - Date.now()) / 1000), abs = Math.abs(sec);
    const rtf = new Intl.RelativeTimeFormat(language === 'bn' ? 'bn' : 'en', { numeric: 'auto' });
    if (abs < 45) return language === 'bn' ? 'এইমাত্র' : 'just now';
    if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
    if (abs < 7 * 86400) return rtf.format(Math.round(sec / 86400), 'day');
    return language === 'bn' ? toBanglaDigits(formatDate(iso)) : formatDate(iso);
  }, [language, formatDate, toBanglaDigits]);
}

// ---------------------------------------------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------------------------------------------
export type FlowKind = 'push' | 'pull' | 'merge' | 'backup' | 'restore';
/** The steps a person sees. Each lists the engine stages that belong to it. */
const STEPS: Record<FlowKind, Array<{ id: string; stages: string[] }>> = {
  push: [{ id: 'check', stages: ['check', 'compare'] }, { id: 'prepare', stages: ['prepare'] }, { id: 'upload', stages: ['upload'] }, { id: 'finish', stages: ['finish', 'cleanup'] }],
  pull: [{ id: 'check', stages: ['check', 'compare'] }, { id: 'download', stages: ['download', 'papers'] }, { id: 'verify', stages: ['verify'] }, { id: 'restore', stages: ['restore'] }],
  merge: [{ id: 'check', stages: ['check', 'compare'] }, { id: 'download', stages: ['download', 'papers', 'verify'] }, { id: 'restore', stages: ['restore'] }, { id: 'combine', stages: ['merge'] }, { id: 'upload', stages: ['prepare', 'upload', 'finish', 'cleanup'] }],
  backup: [{ id: 'prepare', stages: ['prepare'] }, { id: 'upload', stages: ['upload'] }, { id: 'finish', stages: ['cleanup', 'finish'] }],
  restore: [{ id: 'download', stages: ['download'] }, { id: 'restore', stages: ['restore'] }],
};
const STEP_EN: Record<string, string> = { check: 'Check', prepare: 'Prepare', upload: 'Upload', finish: 'Finish', download: 'Download', verify: 'Verify', restore: 'Restore', combine: 'Combine' };
const TITLE_EN: Record<FlowKind, string> = { push: 'Uploading to Google Drive', pull: 'Restoring from Google Drive', merge: 'Combining your data', backup: 'Saving a backup', restore: 'Restoring a backup' };

/**
 * Listens to the live progress of a sync, a backup or a restore. `p` is the latest event; it stays on screen for a moment after the end
 * (so the user sees 100 %, or the reason it failed) and then clears. `kind` is worked out from the steps seen: a sync that starts by
 * downloading is a restore, and one that then adds records is a combine.
 */
export function useGoogleProgress() {
  const [p, setP] = useState<GoogleProgress | null>(null);
  const [kind, setKind] = useState<FlowKind>('push');
  const kindRef = useRef<FlowKind>('push');
  useEffect(() => onGoogleProgress(ev => {
    if (ev.flow === 'backup') kindRef.current = 'backup';
    else if (ev.flow === 'restore') kindRef.current = 'restore';
    else if (ev.stage === 'check' && ev.pct <= 2) kindRef.current = 'push';
    else if (ev.stage === 'merge') kindRef.current = 'merge';
    else if (['download', 'papers', 'verify', 'restore'].includes(ev.stage) && kindRef.current === 'push') kindRef.current = 'pull';
    setKind(kindRef.current); setP(ev);
    if (ev.done) setTimeout(() => setP(cur => (cur === ev ? null : cur)), ev.error ? 9000 : 1400);
  }), []);
  return { p, kind, clear: () => setP(null) };
}

export const ProgressPanel: React.FC<{ p: GoogleProgress | null; kind: FlowKind; starting?: boolean }> = ({ p, kind, starting }) => {
  const { t, toBanglaDigits, language } = useApp();
  const n = (v: number | string) => (language === 'bn' ? toBanglaDigits(v) : String(v));
  const steps = STEPS[kind];
  const stage = p?.stage || 'check';
  const failed = !!p?.error;
  const retry = p?.stage === 'retry' ? p.retry : undefined;
  const currentIdx = Math.max(0, steps.findIndex(s => s.stages.includes(stage)));
  const doneAll = !!p?.done && !failed;
  const pct = doneAll ? 100 : (p?.pct ?? 0);
  const measurable = stage === 'download' || stage === 'papers';        // a download has real percentages; the rest glide
  const tone = failed ? 'rose' : retry ? 'amber' : 'emerald';
  const barCls = tone === 'rose' ? 'bg-rose-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-accent-600 dark:bg-accent-500';
  const sub = failed ? (p?.error || '')
    : retry ? t('gd.retry', 'Couldn\'t reach Google. Trying again in {n} s ({a} of {b}).').replace('{n}', n(retry.secondsLeft)).replace('{a}', n(retry.attempt)).replace('{b}', n(retry.of))
    : starting && !p ? t('gd.p_start', 'Starting…')
    : /\d/.test(p?.detail || '') ? String(p?.detail).replace(/[0-9.]+/g, m => n(m)) : t('gd.d_' + stage, '');
  return (
    <div role="status" aria-live="polite" className={`rounded-2xl border p-4 sm:p-5 ${failed ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20' : retry ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/20' : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-night-12202a'}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900 dark:text-white min-w-0">
          {failed ? <AlertTriangle size={17} className="text-rose-600 dark:text-rose-400 shrink-0" /> : doneAll ? <Check size={17} className="text-emerald-600 shrink-0" /> : <Loader2 size={17} className="animate-spin text-accent-600 dark:text-accent-400 shrink-0" />}
          <span className="truncate">{failed ? t('gd.p_failed', 'It did not finish') : (kind === 'push' && (stage === 'check' || stage === 'compare') ? t('gd.p_sync', 'Syncing with Google Drive') : t('gd.p_' + kind, TITLE_EN[kind]))}</span>
        </div>
        {!failed && <div className="text-sm font-bold tabular-nums text-slate-700 dark:text-slate-200">{n(pct)}%</div>}
      </div>
      <div className="mt-3 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className={`h-full rounded-full transition-[width] duration-500 ease-out ${barCls} ${!measurable && !failed && !doneAll ? 'bf-bar-glide' : ''}`} style={{ width: `${failed ? Math.max(6, pct) : Math.max(4, pct)}%` }} />
      </div>
      <ol className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-1.5">
        {steps.map((s, i) => {
          const done = doneAll || i < currentIdx, cur = !doneAll && !failed && i === currentIdx;
          return (
            <li key={s.id} className={`flex items-center gap-1.5 text-xs font-semibold ${done ? 'text-emerald-700 dark:text-emerald-400' : cur ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-slate-500'}`}>
              <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] ${done ? 'bg-accent-600 text-white' : cur ? 'ring-2 ring-accent-600 dark:ring-accent-500 bg-white dark:bg-night-16252d' : 'border border-slate-300 dark:border-slate-600'}`}>
                {done ? <Check size={10} strokeWidth={3} /> : cur ? <span className="w-1.5 h-1.5 rounded-full bg-accent-600 dark:bg-accent-400 animate-pulse" /> : null}
              </span>
              {t('gd.st_' + s.id, STEP_EN[s.id])}
            </li>
          );
        })}
      </ol>
      <div className={`mt-2.5 min-h-[18px] text-xs ${failed ? 'text-rose-700 dark:text-rose-300 font-semibold' : retry ? 'text-amber-800 dark:text-amber-300 font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>{sub}</div>
    </div>
  );
};
