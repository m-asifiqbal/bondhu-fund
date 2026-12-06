import React from 'react';
import { Plus, Users } from 'lucide-react';
import { useApp } from '../lib/app';
import { fundBalance, monthCollection, monthExpenses, monthOf, totalCollection, totalExpenses, totalOpening } from '../../shared/accounting';

/** Deliberately bare: four plain numbers and a button to record a deposit. No charts. */
export function Home() {
  const { snap, t, f, today, go, entryForm } = useApp();
  const month = monthOf(today);
  const balance = fundBalance(snap.entries, snap.expenses, snap.members);
  const opening = totalOpening(snap.members);

  const Tile = ({ label, value, sub, id, tone = 'text-brand-700' }: { label: string; value: string; sub: string; id: string; tone?: string }) => (
    <div className="card p-6">
      <div className="text-[13px] font-bold text-slate-600">{label}</div>
      <div className={`mt-2 text-[38px] leading-none font-black tabular-nums ${tone}`} data-testid={id}>{value}</div>
      <div className="mt-3 text-[12px] text-slate-500">{sub}</div>
    </div>
  );

  return (
    <div className="p-8 max-w-4xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-black">{t('home.title')}</h1>
        {snap.members.length > 0 && <button className="btn btn-primary" onClick={() => entryForm.show({ month })}><Plus size={16} />{t('home.add_entry')}</button>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Tile id="total" label={t('home.total')} value={f.money(totalCollection(snap.entries, snap.members))} sub={opening > 0 ? t('home.total_sub_opening', { amount: f.money(opening) }) : t('home.total_sub')} />
        <Tile id="month" label={t('home.month')} value={f.money(monthCollection(snap.entries, month))} sub={t('home.month_sub', { month: f.month(month) })} />
        <Tile id="expenses" label={t('home.expenses')} value={f.money(totalExpenses(snap.expenses))} sub={t('home.expenses_sub', { amount: f.money(monthExpenses(snap.expenses, month)) })} tone="text-slate-800" />
        <Tile id="balance" label={t('home.balance')} value={(balance < 0 ? '−' : '') + f.money(Math.abs(balance))} sub={t('home.balance_sub')} tone={balance < 0 ? 'text-rose-700' : 'text-brand-700'} />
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
