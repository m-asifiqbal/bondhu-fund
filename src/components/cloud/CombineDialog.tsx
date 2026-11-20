import React, { useEffect, useState } from 'react';
import { GitMerge, Laptop, Cloud, Check } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { useAgo } from './CloudUi';
import type { SyncCounts, SyncResult } from '../../types';

export type CombineChoice = 'merge' | 'remote' | 'local';

/**
 * Both this computer and Google Drive have data. Nothing has been changed yet: the user sees what each side holds and picks one of three
 * outcomes. "Combine" is the recommended one: the Google Drive data comes back and what is only on this computer is added to it.
 */
export const CombineDialog: React.FC<{ conflict: SyncResult | null; onClose: () => void; onChoose: (c: CombineChoice) => void }> = ({ conflict, onClose, onChoose }) => {
  const { t, toBanglaDigits, language } = useApp();
  const ago = useAgo();
  const n = (v: number | string) => (language === 'bn' ? toBanglaDigits(v) : String(v));
  const [choice, setChoice] = useState<CombineChoice>('merge');
  useEffect(() => { if (conflict) setChoice('merge'); }, [conflict]);
  const c = conflict?.conflict;
  const lines = (k: SyncCounts) => [
    t('gd.c_members', 'Members: {n}').replace('{n}', n(k.members ?? 0)),
    t('gd.c_payments', 'Payments: {n}').replace('{n}', n(k.collections ?? 0)),
    t('gd.c_expenses', 'Expenses: {n}').replace('{n}', n(k.expenses ?? 0)),
    ...((k.loans ?? 0) > 0 ? [t('gd.c_loans', 'Loans: {n}').replace('{n}', n(k.loans ?? 0))] : []),
  ];
  const side = (icon: React.ReactNode, title: string, counts: SyncCounts, meta: string) => (
    <div className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-night-12202a p-3.5">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{icon}{title}</div>
      <ul className="mt-2 space-y-0.5 text-[13px] font-semibold text-slate-900 dark:text-white">{lines(counts).map(l => <li key={l}>{l}</li>)}</ul>
      {meta && <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 truncate">{meta}</div>}
    </div>
  );
  const option = (id: CombineChoice, title: string, body: string, badge?: string) => {
    const on = choice === id;
    return (
      <button key={id} type="button" role="radio" aria-checked={on} onClick={() => setChoice(id)}
        className={`w-full text-left rounded-xl border p-3.5 flex items-start gap-3 transition-colors ${on ? 'border-accent-600 dark:border-accent-500 bg-accent-50/60 dark:bg-accent-950/25 ring-1 ring-accent-600/30' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'}`}>
        <span className={`mt-0.5 w-[18px] h-[18px] shrink-0 rounded-full border-2 flex items-center justify-center ${on ? 'border-accent-600 dark:border-accent-500 bg-accent-600 dark:bg-accent-500' : 'border-slate-300 dark:border-slate-600'}`}>{on && <Check size={11} className="text-white" strokeWidth={3.5} />}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-[13px] font-bold text-slate-900 dark:text-white">{title}{badge && <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300">{badge}</span>}</span>
          <span className="block mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{body}</span>
        </span>
      </button>
    );
  };
  return (
    <Modal open={!!c} onClose={onClose} size="md" icon={<GitMerge size={18} />} title={t('gd.c_title', 'Two sets of data found')} subtitle={t('gd.c_sub', 'This computer and Google Drive both have data. Nothing has been changed yet.')}
      footer={<div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-cancel">{t('common.cancel', 'Cancel')}</button><button type="button" onClick={() => onChoose(choice)} className="btn btn-primary">{t('gd.c_continue', 'Continue')}</button></div>}>
      {c && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            {side(<Laptop size={13} />, t('gd.c_here', 'This computer'), c.local.counts, c.local.dirtyAt ? t('gd.c_changed', 'changed {when}').replace('{when}', ago(c.local.dirtyAt)) : '')}
            {side(<Cloud size={13} />, t('gd.c_cloud', 'Google Drive'), c.remote.counts, `${c.remote.deviceName} · ${ago(c.remote.at)}`)}
          </div>
          <div role="radiogroup" className="space-y-2">
            {option('merge', t('gd.c_opt_merge', 'Combine both'), t('gd.c_opt_merge_d', 'Bring back the Google Drive data and add what is only on this computer.'), t('gd.recommended', 'Recommended'))}
            {option('remote', t('gd.c_opt_cloud', 'Use Google Drive\'s data'), t('gd.c_opt_cloud_d', 'Replace the data on this computer. A safety copy of it is kept.'))}
            {option('local', t('gd.c_opt_local', 'Use this computer\'s data'), t('gd.c_opt_local_d', 'Replace the copy in Google Drive. The older copy stays as an earlier version.'))}
          </div>
        </div>
      )}
    </Modal>
  );
};
