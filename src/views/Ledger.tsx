import React, { useMemo } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useApp } from '../lib/app';
import { ExportBar, PrintHeader, PrintSignatures } from '../components/Print';
import { ledgerOf } from '../../shared/accounting';
import type { Member } from '../../shared/types';

/** One member's ledger, laid out like the society's ID sheet: month, deposit date, method, deposit, carried-forward total. */
export function Ledger({ member, onBack }: { member: Member; onBack: () => void }) {
  const { snap, t, f } = useApp();
  const rows = useMemo(() => ledgerOf(snap.entries, member.id, member.opening), [snap.entries, member.id, member.opening]);
  const total = rows.length ? rows[rows.length - 1].running : member.opening;
  const heading = t('ledger.for', { no: f.digits(String(member.no)), name: member.name });

  const csv = () => [
    ['ID No', 'Name', 'Month', 'Deposit date', 'Method', 'Amount', 'Fine', 'Running total'],
    ...(member.opening > 0 ? [[member.no, member.name, '', '', 'Opening balance', member.opening, '', member.opening]] : []),
    ...rows.map(r => [member.no, member.name, r.entry.month, r.entry.date, r.entry.method, r.entry.amount, r.entry.fine, r.running]),
  ];

  return (
    <div className="p-8">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <button className="btn btn-sm mb-2" onClick={onBack}><ArrowLeft size={14} />{t('ledger.back')}</button>
          <h1 className="text-xl font-black">{t('ledger.title')}</h1>
          <div className="text-[13px] font-bold text-slate-600 mt-0.5">{heading}</div>
        </div>
        <ExportBar fileName={`Ledger_${member.no}`} rows={csv} />
      </div>

      <PrintHeader title={`${t('ledger.title')} — ${heading}`} />

      <div className="card overflow-hidden">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t('col.month')}</th><th>{t('col.date')}</th><th>{t('col.method')}</th>
              <th className="num">{t('col.amount')}</th><th className="num">{t('col.fine')}</th><th className="num">{t('col.running')}</th>
            </tr>
          </thead>
          <tbody>
            {member.opening > 0 && (
              <tr data-testid="opening-row">
                <td className="font-semibold" colSpan={3}>{t('ledger.opening')}</td>
                <td className="num">{f.money(member.opening)}</td><td />
                <td className="num font-semibold">{f.money(member.opening)}</td>
              </tr>
            )}
            {rows.length === 0 && member.opening === 0 && <tr><td colSpan={6} className="text-center text-slate-500 py-8">{t('ledger.empty')}</td></tr>}
            {rows.map(({ entry, running }) => (
              <tr key={entry.id}>
                <td className="font-semibold">{f.month(entry.month)}</td>
                <td>{f.date(entry.date)}</td>
                <td className="text-slate-600">{entry.method}</td>
                <td className="num">{f.money(entry.amount)}</td>
                <td className="num">{entry.fine > 0 ? f.money(entry.fine) : ''}</td>
                <td className="num font-semibold">{f.money(running)}</td>
              </tr>
            ))}
          </tbody>
          {(rows.length > 0 || member.opening > 0) && (
            <tfoot>
              <tr className="bg-slate-50 font-black">
                <td colSpan={5} className="px-3 py-3 text-right">{t('ledger.total')}</td>
                <td className="num px-3 py-3" data-testid="ledger-total">{f.money(total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <PrintSignatures />
    </div>
  );
}
