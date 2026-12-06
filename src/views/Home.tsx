import React from 'react';
import { Plus, Users } from 'lucide-react';
import { useApp } from '../lib/app';
import { monthCollection, monthOf, totalCollection } from '../../shared/accounting';

/** Deliberately bare: the two numbers the landlord asked for, and a button to record a deposit. */
export function Home() {
  const { snap, t, f, today, go, entryForm } = useApp();
  const month = monthOf(today);
  const total = totalCollection(snap.entries);
  const thisMonth = monthCollection(snap.entries, month);

  return (
    <div className="p-8 max-w-4xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-black">{t('home.title')}</h1>
        {snap.members.length > 0 && <button className="btn btn-primary" onClick={() => entryForm.show({ month })}><Plus size={16} />{t('home.add_entry')}</button>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="card p-6">
          <div className="text-[13px] font-bold text-slate-600">{t('home.total')}</div>
          <div className="mt-2 text-[40px] leading-none font-black text-brand-700 tabular-nums" data-testid="total">{f.money(total)}</div>
          <div className="mt-3 text-[12px] text-slate-500">{t('home.total_sub')}</div>
        </div>
        <div className="card p-6">
          <div className="text-[13px] font-bold text-slate-600">{t('home.month')}</div>
          <div className="mt-2 text-[40px] leading-none font-black text-brand-700 tabular-nums" data-testid="month">{f.money(thisMonth)}</div>
          <div className="mt-3 text-[12px] text-slate-500">{t('home.month_sub', { month: f.month(month) })}</div>
        </div>
      </div>

      {snap.members.length === 0 && (
        <div className="card p-6 mt-6 flex items-center justify-between gap-4">
          <div className="text-[13px] text-slate-700">{t('home.no_members')}</div>
          <button className="btn btn-primary" onClick={() => go('members')}><Users size={16} />{t('home.go_members')}</button>
        </div>
      )}
    </div>
  );
}
