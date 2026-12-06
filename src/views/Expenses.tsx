import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../lib/app';
import { Modal } from '../components/Modal';
import { DateField, MonthField } from '../components/Fields';
import { ExportBar, PrintHeader, PrintSignatures } from '../components/Print';
import { addMonths, isValidDate, monthOf, totalExpenses } from '../../shared/accounting';
import type { Expense } from '../../shared/types';

const SUGGESTED = ['Meeting', 'Stationery', 'Bank charge', 'Printing', 'Transport', 'Land / property', 'Other'];

/** Money the society spent, by month, with a total. The fund balance on Home is collection minus these. */
export function Expenses() {
  const { snap, t, f, today, api, act, adopt, confirm } = useApp();
  const [month, setMonth] = useState(monthOf(today));
  const [edit, setEdit] = useState<Expense | 'new' | null>(null);

  const rows = useMemo(() => snap.expenses.filter(e => monthOf(e.date) === month).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id), [snap.expenses, month]);
  const total = totalExpenses(rows);
  const title = t('expenses.print_title', { month: f.month(month) });

  const remove = async (e: Expense) => {
    const ok = await confirm({ title: t('expenses.delete_title'), body: t('expenses.delete_body', { category: e.category, date: f.date(e.date), amount: f.money(e.amount) }), yes: t('common.yes_delete'), danger: true });
    if (!ok) return;
    const next = await act(api.deleteExpense(e.id), t('expenses.deleted'));
    if (next) adopt(next);
  };

  const csv = () => [['Date', 'Category', 'Description', 'Amount'], ...rows.map(e => [e.date, e.category, e.description, e.amount]), ['', 'Total', '', total]];

  return (
    <div className="p-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-5">
        <h1 className="text-xl font-black">{t('expenses.title')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <ExportBar fileName={`Expenses_${month}`} rows={csv} />
          <button className="btn btn-primary" onClick={() => setEdit('new')}><Plus size={16} />{t('expenses.add')}</button>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center gap-2 mb-4">
        <button className="btn btn-sm" aria-label={t('entries.prev')} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={16} /></button>
        <MonthField id="exp-month" compact value={month} onChange={setMonth} />
        <button className="btn btn-sm" aria-label={t('entries.next')} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={16} /></button>
        <button className="btn btn-sm" onClick={() => setMonth(monthOf(today))}>{t('entries.this_month')}</button>
        <span className="ml-2 text-[12px] text-slate-500">{t('expenses.all_time', { amount: f.money(totalExpenses(snap.expenses)) })}</span>
      </div>

      <PrintHeader title={title} />

      <div className="card overflow-hidden">
        <table className="tbl">
          <thead><tr><th>{t('expense.date')}</th><th>{t('col.category')}</th><th>{t('col.desc')}</th><th className="num">{t('col.amount')}</th><th className="no-print" /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="text-center text-slate-500 py-8">{t('expenses.none')}</td></tr>}
            {rows.map(e => (
              <tr key={e.id}>
                <td className="tabular-nums whitespace-nowrap">{f.date(e.date)}</td>
                <td className="font-semibold">{e.category}</td>
                <td className="text-slate-600">{e.description}</td>
                <td className="num font-semibold">{f.money(e.amount)}</td>
                <td className="no-print text-right whitespace-nowrap">
                  <button className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" aria-label={t('common.edit')} title={t('common.edit')} onClick={() => setEdit(e)}><Pencil size={15} /></button>
                  <button className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50" aria-label={t('common.delete')} title={t('common.delete')} onClick={() => remove(e)}><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot><tr className="bg-slate-50 font-black">
              <td colSpan={3} className="px-3 py-3 text-right">{t('expenses.total')}</td>
              <td className="num px-3 py-3" data-testid="expense-total">{f.money(total)}</td><td className="no-print" />
            </tr></tfoot>
          )}
        </table>
      </div>
      <PrintSignatures />
      {edit && <ExpenseModal expense={edit === 'new' ? null : edit} defaultDate={monthOf(today) === month ? today : `${month}-01`} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ExpenseModal({ expense, defaultDate, onClose }: { expense: Expense | null; defaultDate: string; onClose: () => void }) {
  const { t, api, act, adopt } = useApp();
  const [date, setDate] = useState(expense?.date ?? defaultDate);
  const [category, setCategory] = useState(expense?.category ?? '');
  const [description, setDescription] = useState(expense?.description ?? '');
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  React.useEffect(() => setError(''), [date, category, amount]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(amount);
    if (!isValidDate(date)) return setError(t('err.date_invalid'));
    if (!category.trim()) return setError(t('err.category_required'));
    if (!Number.isInteger(n) || n < 1) return setError(t('err.amount_invalid'));
    setBusy(true);
    const next = await act(api.saveExpense({ id: expense?.id, date, category, description, amount: n }), t('common.saved'));
    setBusy(false);
    if (next) { adopt(next); onClose(); }
  };

  return (
    <Modal title={expense ? t('expense.edit') : t('expense.new')} onClose={onClose}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" form="expense-form" className="btn btn-primary" disabled={busy}>{t('common.save')}</button>
      </>}>
      <form id="expense-form" onSubmit={submit} className="grid grid-cols-2 gap-4" noValidate>
        <div>
          <label className="label" htmlFor="x-date">{t('expense.date')}</label>
          <DateField id="x-date" value={date} onChange={setDate} />
        </div>
        <div>
          <label className="label" htmlFor="x-amount">{t('expense.amount')}</label>
          <input id="x-amount" type="number" min={1} step={1} inputMode="numeric" className="input" value={amount} onChange={e => setAmount(e.target.value)} autoFocus />
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="x-cat">{t('expense.category')}</label>
          <input id="x-cat" className="input" list="expense-cats" value={category} onChange={e => setCategory(e.target.value)} maxLength={60} />
          <datalist id="expense-cats">{SUGGESTED.map(c => <option key={c} value={c} />)}</datalist>
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="x-desc">{t('expense.desc')} <span className="font-medium text-slate-400">({t('common.optional')})</span></label>
          <input id="x-desc" className="input" value={description} onChange={e => setDescription(e.target.value)} maxLength={200} />
        </div>
        {error && <div role="alert" className="col-span-2 text-[12px] font-bold text-rose-700">{error}</div>}
      </form>
    </Modal>
  );
}

