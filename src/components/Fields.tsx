import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/app';
import { latinDigits, parseDateInput } from '../lib/format';
import { pad } from '../../shared/accounting';

/**
 * A date typed as day/month/year. The browser's own date box follows the computer's region (often month/day/year),
 * which for a fund ledger is a quiet way to record the wrong date, so this one is always day first.
 * `value` and `onChange` use YYYY-MM-DD; an unfinished or impossible date reports ''.
 */
export function DateField({ id, value, onChange, autoFocus }: { id?: string; value: string; onChange: (iso: string) => void; autoFocus?: boolean }) {
  const { t, f } = useApp();
  const show = (iso: string) => (iso ? f.digits(`${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`) : '');
  const [txt, setTxt] = useState(show(value));
  // follow the parent when it sets a different, valid date from outside (the field itself never does that)
  useEffect(() => { if (value && parseDateInput(txt) !== value) setTxt(show(value)); }, [value]);   // eslint-disable-line react-hooks/exhaustive-deps

  const bad = txt.trim() !== '' && parseDateInput(txt) === '';
  const change = (raw: string) => {
    let v = raw;
    // typing "15" or "15/10" adds the slash for you
    if (v.length > txt.length && /^[0-9০-৯]{2}$|^[0-9০-৯]{2}\/[0-9০-৯]{2}$/.test(v)) v += '/';
    setTxt(v);
    onChange(parseDateInput(v));
  };
  return (
    <>
      <input id={id} className="input tabular-nums" inputMode="numeric" autoComplete="off" maxLength={10} autoFocus={autoFocus}
        placeholder={t('field.date_ph')} value={txt} aria-invalid={bad} onChange={e => change(e.target.value)}
        onBlur={() => { const iso = parseDateInput(txt); if (iso) setTxt(show(iso)); }} />
      {bad && <span className="hint text-rose-700">{t('field.date_bad')}</span>}
    </>
  );
}

/** A month and a year, picked from lists, with the month names in the chosen language. Value is YYYY-MM. */
export function MonthField({ id, value, onChange, compact }: { id?: string; value: string; onChange: (ym: string) => void; compact?: boolean }) {
  const { f, today } = useApp();
  const y = +value.slice(0, 4) || +today.slice(0, 4);
  const m = +value.slice(5, 7) || 1;
  const thisYear = +today.slice(0, 4);
  const years: number[] = [];
  for (let k = Math.min(2020, y); k <= Math.max(thisYear + 3, y); k++) years.push(k);
  const size = compact ? '!h-8 !text-xs !px-2' : '';
  return (
    <div className="flex gap-2">
      <select id={id ? id + '-m' : undefined} aria-label="Month" className={`input ${size}`} value={m} onChange={e => onChange(`${y}-${pad(+e.target.value)}`)}>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{f.monthName(i + 1)}</option>)}
      </select>
      <select id={id ? id + '-y' : undefined} aria-label="Year" className={`input !w-28 ${size}`} value={y} onChange={e => onChange(`${e.target.value}-${pad(m)}`)}>
        {years.map(k => <option key={k} value={k}>{f.digits(String(k))}</option>)}
      </select>
    </div>
  );
}

/**
 * A whole-number field for money and counts. It is a plain text box on purpose: the browser's own number box changes its value when the
 * mouse wheel is turned over it or an arrow key is pressed (2000 quietly becomes 1998). This one never changes by itself, takes only digits
 * (Bangla digits too, shown in the chosen language) and keeps the value as a string of Latin digits for the caller.
 */
export function MoneyField({ id, value, onChange, maxLength = 9, autoFocus, disabled }: { id?: string; value: string; onChange: (digits: string) => void; maxLength?: number; autoFocus?: boolean; disabled?: boolean }) {
  const { f } = useApp();
  return (
    <input id={id} className="input tabular-nums" type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={maxLength} autoFocus={autoFocus} disabled={disabled}
      value={f.digits(value)} onChange={e => onChange(latinDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, maxLength))} />
  );
}
