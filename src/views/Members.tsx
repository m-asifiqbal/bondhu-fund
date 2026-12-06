import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../lib/app';
import { Modal } from '../components/Modal';
import { MoneyField, MonthField } from '../components/Fields';
import { Ledger } from './Ledger';
import { isValidMonth, missedInARow, monthOf, sumAmount, totalCollection, totalExpenses, totalsByMember, unpaidMonths } from '../../shared/accounting';
import type { Member, RemoveMode } from '../../shared/types';

/** Add members, rename them, open their ledger. There is deliberately no settlement or exit process in the Basic edition. */
export function Members() {
  const { snap, t, f, today } = useApp();
  const [q, setQ] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [edit, setEdit] = useState<Member | 'new' | null>(null);
  const [ledgerId, setLedgerId] = useState<number | null>(null);

  const totals = useMemo(() => totalsByMember(snap.entries, snap.members), [snap.entries, snap.members]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...snap.members]
      .filter(m => (showInactive || m.active) && (!needle || m.name.toLowerCase().includes(needle) || m.mobile.includes(needle)))
      .sort((a, b) => a.no - b.no)
      .map(m => ({
        m,
        unpaid: m.active ? unpaidMonths(m, snap.entries, today, snap.settings.dueDay).length : 0,
        run: m.active ? missedInARow(m, snap.entries, today, snap.settings.dueDay) : 0,
      }));
  }, [snap, q, showInactive, today]);
  const atRisk = rows.filter(r => r.run >= 3);

  if (ledgerId !== null) {
    const m = snap.members.find(x => x.id === ledgerId);
    if (m) return <Ledger member={m} onBack={() => setLedgerId(null)} />;
  }

  return (
    <div className="p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-xl font-black">{t('members.title')}</h1>
          <div className="text-[12px] text-slate-500 mt-0.5">{t('members.count', { n: f.num(snap.members.filter(m => m.active).length) })}</div>
        </div>
        <button className="btn btn-primary" onClick={() => setEdit('new')}><Plus size={16} />{t('members.add')}</button>
      </div>

      <div className="flex flex-wrap items-center gap-4 mb-4">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input !w-72 !pl-9" placeholder={t('members.search')} value={q} onChange={e => setQ(e.target.value)} aria-label={t('members.search')} />
        </div>
        <label className="flex items-center gap-2 text-[13px] font-semibold text-slate-700 cursor-pointer">
          <input type="checkbox" className="w-4 h-4 accent-brand-600" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} />
          {t('members.show_inactive')}
        </label>
      </div>

      {atRisk.length > 0 && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] font-bold text-amber-900">
          <AlertTriangle size={16} className="mt-px shrink-0" />
          {t('members.at_risk_banner', { names: atRisk.map(r => r.m.name).join(', ') })}
        </div>
      )}

      <div className="card overflow-hidden">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t('col.id')}</th><th>{t('col.name')}</th><th>{t('col.mobile')}</th><th>{t('col.occ')}</th>
              <th className="num">{t('col.monthly')}</th><th className="num">{t('col.paid_total')}</th><th className="num">{t('col.missed')}</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="text-center text-slate-500 py-8">{snap.members.length === 0 ? t('members.none') : t('members.no_match')}</td></tr>}
            {rows.map(({ m, unpaid, run }) => (
              <tr key={m.id} className={m.active ? '' : 'opacity-60'}>
                <td className="tabular-nums">{f.digits(String(m.no))}</td>
                <td className="font-semibold">{m.name}{!m.active && <span className="badge b-due ml-2">{t('members.inactive')}</span>}</td>
                <td className="tabular-nums">{f.digits(m.mobile)}</td>
                <td className="text-slate-600">{m.occupation}</td>
                <td className="num">{f.money(m.monthly)}</td>
                <td className="num font-semibold">{f.money(totals.get(m.id) ?? 0)}</td>
                <td className="num">
                  {unpaid === 0 ? <span className="text-slate-400">—</span>
                    : <span className={`badge ${run >= 3 ? 'b-over' : 'b-late'}`} title={run >= 3 ? t('members.at_risk', { n: f.num(run) }) : undefined}>{f.num(unpaid)}</span>}
                </td>
                <td className="text-right whitespace-nowrap">
                  <button className="btn btn-sm" onClick={() => setLedgerId(m.id)}><BookOpen size={14} />{t('members.ledger')}</button>
                  <button className="p-1.5 ml-1 rounded-lg text-slate-500 hover:bg-slate-100" aria-label={t('common.edit')} title={t('common.edit')} onClick={() => setEdit(m)}><Pencil size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {edit && <MemberModal member={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function MemberModal({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const { snap, t, f, today, api, act, adopt, confirm } = useApp();
  const [name, setName] = useState(member?.name ?? '');
  const [mobile, setMobile] = useState(member?.mobile ?? '');
  const [occupation, setOccupation] = useState(member?.occupation ?? '');
  const [monthly, setMonthly] = useState(String(member?.monthly ?? snap.settings.defaultMonthly));
  const [joined, setJoined] = useState(member?.joined ?? monthOf(today));
  const [opening, setOpening] = useState(String(member?.opening ?? 0));
  const [active, setActive] = useState(member?.active ?? true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mine = member ? snap.entries.filter(e => e.memberId === member.id) : [];
  const [removing, setRemoving] = useState(false);
  const signed = (n: number) => (n < 0 ? '−' : n > 0 ? '+' : '') + f.money(Math.abs(n));
  const opNow = Number(opening === '' ? 0 : opening);
  const opDiff = member && Number.isInteger(opNow) && opNow >= 0 ? opNow - (member.opening || 0) : 0;
  const collBefore = totalCollection(snap.entries, snap.members);
  useEffect(() => setError(''), [name, monthly, joined, opening]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = Number(monthly);
    if (!name.trim()) return setError(t('err.name_required'));
    if (!Number.isInteger(m) || m < 0) return setError(t('err.monthly_invalid'));
    if (!isValidMonth(joined)) return setError(t('err.joined_invalid'));
    const op = Number(opening === '' ? 0 : opening);
    if (!Number.isInteger(op) || op < 0) return setError(t('err.opening_invalid'));
    setError(''); setBusy(true);
    const next = await act(api.saveMember({ id: member?.id, name, mobile, occupation, monthly: m, opening: op, joined, active }), t('members.saved'));
    setBusy(false);
    if (next) { adopt(next); onClose(); }
  };

  return (
    <Modal title={member ? t('members.edit') : t('members.add')} onClose={onClose}
      footer={<>
        {member && <button type="button" className="btn btn-danger mr-auto" onClick={() => setRemoving(true)}><Trash2 size={14} />{t('member.remove')}</button>}
        <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" form="member-form" className="btn btn-primary" disabled={busy}>{t('common.save')}</button>
      </>}>
      <form id="member-form" onSubmit={submit} className="grid grid-cols-2 gap-4" noValidate>
        {member && (
          <div className="col-span-2 rounded-lg bg-slate-50 border border-line px-3 py-2 text-[12px] text-slate-700">
            <div className="font-bold">{t('member.id_no')}: <span className="tabular-nums">{f.digits(String(member.no))}</span></div>
            <div className="mt-0.5">{t('member.summary', { count: f.num(mine.length), amount: f.money(sumAmount(mine)), opening: f.money(member.opening || 0), total: f.money(sumAmount(mine) + (member.opening || 0)) })}</div>
          </div>
        )}
        <div className="col-span-2">
          <label className="label" htmlFor="m-name">{t('member.name')}</label>
          <input id="m-name" className="input" value={name} onChange={e => setName(e.target.value)} maxLength={100} autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="m-mobile">{t('member.mobile')} <span className="font-medium text-slate-400">({t('common.optional')})</span></label>
          <input id="m-mobile" className="input" inputMode="tel" value={mobile} onChange={e => setMobile(e.target.value)} maxLength={20} />
        </div>
        <div>
          <label className="label" htmlFor="m-occ">{t('member.occ')} <span className="font-medium text-slate-400">({t('common.optional')})</span></label>
          <input id="m-occ" className="input" value={occupation} onChange={e => setOccupation(e.target.value)} maxLength={100} />
        </div>
        <div>
          <label className="label" htmlFor="m-monthly">{t('member.monthly')}</label>
          <MoneyField id="m-monthly" value={monthly} onChange={setMonthly} />
        </div>
        <div>
          <label className="label" htmlFor="m-joined-m">{t('member.joined')}</label>
          <MonthField id="m-joined" value={joined} onChange={setJoined} />
          <span className="hint">{t('member.joined_hint')}</span>
          {member && joined !== member.joined && <span className="hint text-amber-700">{t('member.joined_effect')}</span>}
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="m-opening">{t('member.opening')}</label>
          <MoneyField id="m-opening" value={opening} onChange={setOpening} />
          <span className="hint">{t('member.opening_hint')}</span>
          {member && opDiff !== 0 && <span className="hint font-bold text-amber-700" data-testid="opening-effect">{t('member.opening_effect', { diff: signed(opDiff), before: f.money(collBefore), after: f.money(collBefore + opDiff) })}</span>}
        </div>
        <div className="col-span-2">
          <label className="flex items-center gap-2 text-[13px] font-bold text-slate-800 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-brand-600" checked={active} onChange={e => setActive(e.target.checked)} />
            {t('member.active')}
          </label>
          <span className="hint">{t('member.active_hint')}</span>
        </div>
        {error && <div role="alert" className="col-span-2 text-[12px] font-bold text-rose-700">{error}</div>}
      </form>
      {removing && member && <RemoveMemberDialog member={member} onClose={() => setRemoving(false)} onDone={() => { setRemoving(false); onClose(); }} />}
    </Modal>
  );
}

/**
 * Removing a member, with the books shown before and after:
 *  - leave: history stays, collection is unchanged, an optional refund becomes an expense (balance falls by it);
 *  - delete everything (added by mistake): the member and all their money records go (collection and balance fall by their total), after a safety backup.
 */
function RemoveMemberDialog({ member, onClose, onDone }: { member: Member; onClose: () => void; onDone: () => void }) {
  const { snap, t, f, api, act, adopt } = useApp();
  const mine = snap.entries.filter(e => e.memberId === member.id);
  const deposits = sumAmount(mine);
  const total = (member.opening || 0) + deposits;
  const holds = total > 0 || mine.length > 0;
  const [mode, setMode] = useState<RemoveMode>(holds ? 'leave' : 'delete_all');
  const [refund, setRefund] = useState(String(total));
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const coll = totalCollection(snap.entries, snap.members);
  const bal = coll - totalExpenses(snap.expenses);
  const refundN = Number(refund === '' ? 0 : refund);
  const refundOk = Number.isInteger(refundN) && refundN >= 0;
  const after = mode === 'leave' ? { coll, bal: bal - (refundOk ? refundN : 0) } : { coll: coll - total, bal: bal - total };
  const money = (n: number) => (n < 0 ? '−' : '') + f.money(Math.abs(n));
  const canGo = !busy && (mode === 'leave' ? refundOk : !holds || sure);

  const go = async () => {
    setBusy(true);
    const next = await act(api.removeMember(member.id, mode, mode === 'leave' ? refundN : undefined), t(mode === 'leave' ? 'remove.done_leave' : 'remove.done_delete'));
    setBusy(false);
    if (next) { adopt(next); onDone(); }
  };

  return (
    <Modal title={t('remove.title')} onClose={onClose}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
        <button type="button" className={`btn ${mode === 'delete_all' ? 'btn-danger' : 'btn-primary'}`} disabled={!canGo} onClick={go}>{mode === 'leave' ? t('remove.btn_leave') : t('remove.btn_delete')}</button>
      </>}>
      <div className="space-y-4" data-testid="remove-dialog">
        <div className="rounded-lg bg-slate-50 border border-line px-3 py-2 text-[12px] font-bold text-slate-800">
          {t('remove.summary', { name: member.name, no: f.digits(String(member.no)), count: f.num(mine.length), amount: f.money(deposits), opening: f.money(member.opening || 0), total: f.money(total) })}
        </div>

        {!holds && <p className="text-[13px] text-slate-700">{t('remove.empty_note')}</p>}

        {holds && (
          <div className="space-y-3">
            <label className={`block rounded-lg border-[1.5px] p-3 cursor-pointer ${mode === 'leave' ? 'border-brand-600 bg-brand-50' : 'border-line'}`}>
              <span className="flex items-center gap-2 text-[13px] font-bold"><input type="radio" name="rm" className="accent-brand-600" checked={mode === 'leave'} onChange={() => setMode('leave')} />{t('remove.opt_leave')}</span>
              <span className="hint ml-6">{t('remove.opt_leave_hint')}</span>
              {mode === 'leave' && (
                <div className="ml-6 mt-3">
                  <label className="label" htmlFor="rm-refund">{t('remove.refund')}</label>
                  <MoneyField id="rm-refund" value={refund} onChange={setRefund} />
                  <span className="hint">{t('remove.refund_hint')}</span>
                  {refundOk && refundN > total && <span className="hint font-bold text-amber-700">{t('remove.refund_more', { total: f.money(total) })}</span>}
                </div>
              )}
            </label>
            <label className={`block rounded-lg border-[1.5px] p-3 cursor-pointer ${mode === 'delete_all' ? 'border-rose-500 bg-rose-50' : 'border-line'}`}>
              <span className="flex items-center gap-2 text-[13px] font-bold"><input type="radio" name="rm" className="accent-rose-600" checked={mode === 'delete_all'} onChange={() => setMode('delete_all')} />{t('remove.opt_delete')}</span>
              <span className="hint ml-6">{t('remove.opt_delete_hint', { count: f.num(mine.length) })}</span>
              {mode === 'delete_all' && (
                <label className="ml-6 mt-3 flex items-center gap-2 text-[12px] font-bold text-rose-800 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 accent-rose-600" checked={sure} onChange={e => setSure(e.target.checked)} />{t('remove.confirm_check')}
                </label>
              )}
            </label>
          </div>
        )}

        {holds && (
          <div className="rounded-lg border border-line px-3 py-2.5 text-[13px]" data-testid="remove-preview">
            <div className="text-[11px] font-black uppercase tracking-wide text-slate-500 mb-1">{t('remove.after_title')}</div>
            <div className="font-bold text-slate-800">{t('remove.after_collection', { before: money(coll), after: money(after.coll) })}</div>
            <div className="font-bold text-slate-800">{t('remove.after_balance', { before: money(bal), after: money(after.bal) })}</div>
          </div>
        )}
      </div>
    </Modal>
  );
}
