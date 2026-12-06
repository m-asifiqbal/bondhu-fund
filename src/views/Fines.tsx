import React, { useMemo, useState } from 'react';
import { Coins } from 'lucide-react';
import { useApp } from '../lib/app';
import { ExportBar, PrintHeader, PrintSignatures } from '../components/Print';
import { fineRows, fineTotals, type FineRow } from '../../shared/accounting';

/**
 * The fine book. A fine is charged for each month whose subscription came in after the due day or is still unpaid after it.
 * It is cleared by collecting it (a deposit that is only a fine) or by waiving it. Balance = charged − collected − waived.
 */
export function Fines() {
  const { snap, t, f, today, api, act, adopt, confirm, entryForm } = useApp();
  const { settings } = snap;
  const [outstandingOnly, setOutstandingOnly] = useState(true);

  const all = useMemo(() => fineRows(snap.members, snap.entries, snap.waivers, today, settings), [snap, today, settings]);
  const rows = useMemo(() => all.filter(r => !outstandingOnly || r.balance > 0).sort((a, b) => a.member.no - b.member.no || a.month.localeCompare(b.month)), [all, outstandingOnly]);
  const tot = fineTotals(all);

  const reason = (r: FineRow) => r.reason === 'late' ? t('reason.late', { date: f.date(r.paidOn!) }) : r.reason === 'unpaid' ? t('reason.unpaid') : t('reason.manual');
  const badge: Record<string, string> = { due: 'b-over', partial: 'b-late', paid: 'b-paid', waived: 'b-due' };

  const waive = async (r: FineRow) => {
    const ok = await confirm({ title: t('fines.waive_title'), body: t('fines.waive_body', { name: r.member.name, month: f.month(r.month), amount: f.money(r.balance) }), yes: t('fines.waive'), danger: true });
    if (!ok) return;
    const next = await act(api.waiveFine(r.member.id, r.month), t('fines.waived_done'));
    if (next) adopt(next);
  };
  const unwaive = async (r: FineRow) => {
    const next = await act(api.unwaiveFine(r.member.id, r.month), t('fines.unwaived_done'));
    if (next) adopt(next);
  };

  const csv = () => [
    ['ID No', 'Name', 'Month', 'Reason', 'Charged', 'Collected', 'Waived', 'Balance', 'Status'],
    ...rows.map(r => [r.member.no, r.member.name, r.month, r.reason ?? 'manual', r.charged, r.paid, r.waived, r.balance, r.status]),
    ['', 'Total', '', '', ...(() => { const x = fineTotals(rows); return [x.charged, x.paid, x.waived, x.balance, '']; })()],
  ];

  return (
    <div className="p-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-3">
        <h1 className="text-xl font-black">{t('fines.title')}</h1>
        <ExportBar fileName="Fines" rows={csv} />
      </div>
      <p className="no-print text-[12px] text-slate-600 max-w-3xl leading-relaxed">{t('fines.intro', { day: f.digits(String(settings.dueDay)), fine: f.num(settings.lateFine) })}</p>
      <div className="mt-3 mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="text-[13px] font-bold text-slate-800" data-testid="fine-summary">
          {t('fines.summary', { charged: f.money(tot.charged), paid: f.money(tot.paid), waived: f.money(tot.waived), balance: f.money(tot.balance) })}
        </div>
        <label className="no-print flex items-center gap-2 text-[13px] font-semibold text-slate-700 cursor-pointer">
          <input type="checkbox" className="w-4 h-4 accent-brand-600" checked={outstandingOnly} onChange={e => setOutstandingOnly(e.target.checked)} />
          {t('fines.outstanding_only')}
        </label>
      </div>

      <PrintHeader title={t('fines.print_title')} />

      <div className="card overflow-hidden">
        <table className="tbl">
          <thead><tr>
            <th>{t('col.name')}</th><th>{t('col.month')} / {t('col.reason')}</th>
            <th className="num">{t('col.charged')}</th><th className="num">{t('col.fine_paid')}</th><th className="num">{t('col.waived')}</th><th className="num">{t('col.balance')}</th>
            <th>{t('col.status')}</th><th className="no-print" />
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="text-center text-slate-500 py-8">{t('fines.none')}</td></tr>}
            {rows.map(r => (
              <tr key={r.member.id + r.month}>
                <td className="font-semibold"><span className="tabular-nums text-slate-400 font-medium mr-1.5">{f.digits(String(r.member.no))}.</span>{r.member.name}</td>
                <td><div className="font-semibold whitespace-nowrap">{f.month(r.month)}</div><div className="text-slate-500 text-[11px]">{reason(r)}</div></td>
                <td className="num">{f.money(r.charged)}</td>
                <td className="num">{r.paid ? f.money(r.paid) : ''}</td>
                <td className="num">{r.waived ? f.money(r.waived) : ''}</td>
                <td className="num font-bold">{r.balance ? f.money(r.balance) : ''}</td>
                <td><span className={`badge ${badge[r.status]}`}>{t('fstatus.' + r.status)}</span></td>
                <td className="no-print text-right whitespace-nowrap">
                  {r.balance > 0 && (
                    <>
                      <button className="btn btn-sm !px-2" onClick={() => entryForm.show({ memberId: r.member.id, month: r.month, sub: 0, fine: r.balance })}><Coins size={14} />{t('fines.collect')}</button>
                      <button className="btn btn-sm btn-danger !px-2 ml-1" onClick={() => waive(r)}>{t('fines.waive')}</button>
                    </>
                  )}
                  {r.waived > 0 && <button className="btn btn-sm ml-1" onClick={() => unwaive(r)}>{t('fines.unwaive')}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PrintSignatures />
    </div>
  );
}
