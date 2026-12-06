import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../lib/app';
import { addMonths, dueStatus, isLate, monthOf, sheetRows, subPart, sumAmount, sumFine } from '../../shared/accounting';
import { ExportBar, PrintHeader, PrintSignatures } from '../components/Print';
import { MonthField } from '../components/Fields';
import type { Entry } from '../../shared/types';

/** The monthly deposit sheet: one row per member, like the society's printed "চাঁদা জমার হিসাব". */
export function Entries() {
  const { snap, t, f, today, entryForm, api, act, adopt, confirm } = useApp();
  const { members, entries, settings } = snap;
  const [month, setMonth] = useState(monthOf(today));

  const rows = useMemo(() => sheetRows(members, entries, month), [members, entries, month]);
  const monthEntries = useMemo(() => entries.filter(e => e.month === month), [entries, month]);
  const total = sumAmount(monthEntries);
  const fines = sumFine(monthEntries);
  const paid = new Set(monthEntries.map(e => e.memberId)).size;
  const listed = new Set(rows.map(r => r.member.id)).size;
  const title = t('entries.print_title', { month: f.month(month) });

  const statusOf = (entry: Entry | null) => {
    if (entry && subPart(entry) === 0) return 'fine';
    if (entry) return isLate(entry.date, month, settings.dueDay) ? 'late' : 'paid';
    return dueStatus(month, today, settings.dueDay);
  };
  const badge: Record<string, string> = { paid: 'b-paid', fine: 'b-late', late: 'b-late', due: 'b-due', overdue: 'b-over', upcoming: 'b-due' };

  const remove = async (entry: Entry, name: string) => {
    const ok = await confirm({ title: t('entries.delete_title'), body: t('entries.delete_body', { name, month: f.month(entry.month), amount: f.money(entry.amount) }), yes: t('common.yes_delete'), danger: true });
    if (!ok) return;
    const next = await act(api.deleteEntry(entry.id), t('entries.deleted'));
    if (next) adopt(next);
  };

  const csv = () => [
    ['No', 'Name', 'Month', 'Deposit date', 'Amount', 'Fine', 'Depositor no', 'Method', 'Note'],
    ...rows.map(r => [r.member.no, r.member.name, month, r.entry?.date ?? '', r.entry?.amount ?? '', r.entry?.fine ?? '', r.deposit ?? '', r.entry?.method ?? '', r.entry?.note ?? '']),
    ['', 'Total', month, '', total, fines, '', '', ''],
  ];

  return (
    <div className="p-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-5">
        <h1 className="text-xl font-black">{t('entries.title')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <ExportBar fileName={`Deposits_${month}`} rows={csv} />
          <button className="btn btn-primary" onClick={() => entryForm.show({ month })} disabled={members.length === 0}><Plus size={16} />{t('entries.add')}</button>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center gap-2 mb-4">
        <button className="btn btn-sm" aria-label={t('entries.prev')} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={16} /></button>
        <MonthField id="sheet-month" compact value={month} onChange={setMonth} />
        <button className="btn btn-sm" aria-label={t('entries.next')} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={16} /></button>
        <button className="btn btn-sm" onClick={() => setMonth(monthOf(today))}>{t('entries.this_month')}</button>
        <span className="ml-2 text-[13px] font-bold text-slate-700">{f.month(month)}</span>
        {listed > 0 && <span className="text-[12px] text-slate-500">· {t('entries.paid_of', { paid: f.num(paid), all: f.num(listed) })}</span>}
      </div>

      <PrintHeader title={title} />

      <div className="card overflow-hidden">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t('col.no')}</th><th>{t('col.name')}</th><th>{t('col.date')}</th>
              <th className="num">{t('col.amount')}</th><th className="num">{t('col.fine')}</th>
              <th className="num">{t('col.dep')}</th><th>{t('col.status')}</th>
              <th className="no-print" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="text-center text-slate-500 py-8">{t('entries.none')}</td></tr>}
            {rows.map(r => {
              const st = statusOf(r.entry);
              return (
                <tr key={r.entry ? 'e' + r.entry.id : 'm' + r.member.id}>
                  <td className="tabular-nums">{f.digits(String(r.member.no))}</td>
                  <td className="font-semibold">{r.member.name}</td>
                  <td>{r.entry ? f.date(r.entry.date) : ''}</td>
                  <td className="num font-semibold">{r.entry ? f.money(r.entry.amount) : ''}</td>
                  <td className="num">{r.entry && r.entry.fine > 0 ? f.money(r.entry.fine) : ''}</td>
                  <td className="num">{r.deposit ? f.digits(String(r.deposit)) : ''}</td>
                  <td><span className={`badge ${badge[st]}`}>{t('status.' + st)}</span></td>
                  <td className="no-print text-right whitespace-nowrap">
                    {r.entry ? (
                      <>
                        <button className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" aria-label={t('common.edit')} title={t('common.edit')} onClick={() => entryForm.show({ entry: r.entry! })}><Pencil size={15} /></button>
                        <button className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50" aria-label={t('common.delete')} title={t('common.delete')} onClick={() => remove(r.entry!, r.member.name)}><Trash2 size={15} /></button>
                      </>
                    ) : (
                      <button className="btn btn-sm" onClick={() => entryForm.show({ memberId: r.member.id, month })}><Plus size={14} />{t('entries.add_for')}</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="bg-slate-50 font-black">
                <td colSpan={3} className="px-3 py-3 text-right">{t('entries.total')}</td>
                <td className="num px-3 py-3" data-testid="sheet-total">{f.money(total)}</td>
                <td className="num px-3 py-3">{fines > 0 ? f.money(fines) : ''}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <PrintSignatures />
    </div>
  );
}
