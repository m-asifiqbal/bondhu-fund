import React, { useEffect, useState } from 'react';
import { useApp, type EntryFormOpts } from '../lib/app';
import { Modal } from './Modal';
import { DateField, MonthField } from './Fields';
import { dueDateOf, isLate, isValidDate, isValidMonth, monthOf, suggestFine } from '../../shared/accounting';

/** Record or edit one deposit. The late fine is suggested from the due-day rule and can be changed. */
export function EntryModal({ opts, onClose }: { opts: EntryFormOpts; onClose: () => void }) {
  const { snap, t, f, today, api, act, adopt, confirm } = useApp();
  const { settings } = snap;
  const editing = opts.entry;

  const firstMember = editing ? snap.members.find(m => m.id === editing.memberId) : snap.members.find(m => m.id === opts.memberId);
  const [memberId, setMemberId] = useState<number | ''>(editing?.memberId ?? opts.memberId ?? '');
  const [month, setMonth] = useState(editing?.month ?? opts.month ?? monthOf(today));
  const [date, setDate] = useState(editing?.date ?? today);
  const [sub, setSub] = useState(editing ? String(editing.amount - editing.fine) : String(opts.sub ?? firstMember?.monthly ?? settings.defaultMonthly));
  const [fine, setFine] = useState(editing ? String(editing.fine) : String(opts.fine ?? suggestFine(today, opts.month ?? monthOf(today), settings)));
  const [subTouched, setSubTouched] = useState(!!editing || opts.sub !== undefined);
  const [fineTouched, setFineTouched] = useState(!!editing || opts.fine !== undefined);
  const [method, setMethod] = useState(editing?.method ?? settings.defaultMethod);
  const [note, setNote] = useState(editing?.note ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setError(''), [memberId, month, date, sub, fine]);   // an old message disappears as soon as the field is fixed

  const members = snap.members
    .filter(m => m.active || m.id === editing?.memberId)
    .sort((a, b) => a.no - b.no);

  const refine = (d: string, m: string) => { if (!fineTouched) setFine(String(suggestFine(d, m, settings))); };
  const pickMember = (v: string) => {
    const id = v ? Number(v) : '';
    setMemberId(id);
    const m = snap.members.find(x => x.id === id);
    if (m && !subTouched) setSub(String(m.monthly));
  };

  const subN = Number(sub || 0), fineN = Number(fine || 0);
  const total = Number.isFinite(subN) && Number.isFinite(fineN) ? subN + fineN : 0;
  const late = isValidDate(date) && isValidMonth(month) && isLate(date, month, settings.dueDay);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad = (k: string) => { setError(t('err.' + k)); };
    if (memberId === '') return setError(t('entry.choose'));
    if (!isValidMonth(month)) return bad('month_invalid');
    if (!isValidDate(date)) return bad('date_invalid');
    if (!Number.isInteger(subN) || !Number.isInteger(fineN) || subN < 0 || fineN < 0 || subN + fineN < 1) return bad('amount_invalid');
    setError('');
    const member = snap.members.find(m => m.id === memberId)!;
    if (!editing && subN > 0 && snap.entries.some(x => x.memberId === memberId && x.month === month && x.amount - x.fine > 0)) {
      const ok = await confirm({ title: t('entry.duplicate_title'), body: t('entry.duplicate_body', { name: member.name, month: f.month(month) }), yes: t('entry.add_anyway') });
      if (!ok) return;
    }
    setBusy(true);
    const next = await act(api.saveEntry({ id: editing?.id, memberId, month, date, amount: subN + fineN, fine: fineN, method, note }), t('common.saved'));
    setBusy(false);
    if (next) { adopt(next); onClose(); }
  };

  return (
    <Modal title={editing ? t('entry.edit') : t('entry.new')} onClose={onClose}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" form="entry-form" className="btn btn-primary" disabled={busy}>{t('common.save')}</button>
      </>}>
      <form id="entry-form" onSubmit={submit} className="grid grid-cols-2 gap-4" noValidate>
        <div className="col-span-2">
          <label className="label" htmlFor="e-member">{t('entry.member')}</label>
          <select id="e-member" className="input" value={memberId} onChange={e => pickMember(e.target.value)} autoFocus={!editing}>
            <option value="">{t('entry.choose')}</option>
            {members.map(m => <option key={m.id} value={m.id}>{f.digits(String(m.no))}. {m.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="e-month-m">{t('entry.month')}</label>
          <MonthField id="e-month" value={month} onChange={v => { setMonth(v); refine(date, v); }} />
        </div>
        <div>
          <label className="label" htmlFor="e-date">{t('entry.date')}</label>
          <DateField id="e-date" value={date} onChange={v => { setDate(v); refine(v, month); }} />
        </div>
        <div>
          <label className="label" htmlFor="e-sub">{t('entry.sub')}</label>
          <input id="e-sub" type="number" min={0} step={1} inputMode="numeric" className="input" value={sub} onChange={e => { setSub(e.target.value); setSubTouched(true); }} />
        </div>
        <div>
          <label className="label" htmlFor="e-fine">{t('entry.fine')}</label>
          <input id="e-fine" type="number" min={0} step={1} inputMode="numeric" className="input" value={fine} onChange={e => { setFine(e.target.value); setFineTouched(true); }} />
        </div>
        <div className="col-span-2 -mt-2">
          {isValidMonth(month) && isValidDate(date) && (late
            ? <span className="hint text-amber-700">{t('entry.fine_late', { date: f.date(dueDateOf(month, settings.dueDay)), fine: f.num(settings.lateFine) })}</span>
            : <span className="hint">{t('entry.fine_ok')}</span>)}
        </div>
        {subN === 0 && fineN > 0 && <div className="col-span-2 -mt-2"><span className="hint text-amber-700">{t('entry.fine_only')}</span></div>}
        <div className="col-span-2 flex items-center justify-between rounded-lg bg-brand-50 border border-brand-100 px-4 py-2.5">
          <span className="text-[13px] font-bold text-slate-700">{t('entry.total')}</span>
          <span className="text-lg font-black text-brand-700 tabular-nums">{f.money(total)}</span>
        </div>
        <div>
          <label className="label" htmlFor="e-method">{t('entry.method')}</label>
          <input id="e-method" className="input" list="methods" value={method} onChange={e => setMethod(e.target.value)} maxLength={60} />
          <datalist id="methods"><option value="Dutch-Bangla Bank" /><option value="bKash" /><option value="Nagad" /><option value="Cash" /></datalist>
        </div>
        <div>
          <label className="label" htmlFor="e-note">{t('entry.note')} <span className="font-medium text-slate-400">({t('common.optional')})</span></label>
          <input id="e-note" className="input" value={note} onChange={e => setNote(e.target.value)} maxLength={200} />
        </div>
        {error && <div role="alert" className="col-span-2 text-[12px] font-bold text-rose-700">{error}</div>}
      </form>
    </Modal>
  );
}
