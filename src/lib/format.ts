import type { Lang } from '../../shared/types';
import { isValidDate } from '../../shared/accounting';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export interface Fmt {
  /** 12315 → ৳১২,৩১৫ (Bangla digits and lakh grouping in Bangla, ৳12,315 in English). */
  money(n: number): string;
  num(n: number): string;
  /** YYYY-MM-DD → dd/mm/yyyy, in the language's digits. */
  date(iso: string): string;
  /** YYYY-MM → "ডিসেম্বর ২০২৬" / "December 2026". */
  month(ym: string): string;
  /** Just the month's name ("অক্টোবর" / "October") from its number 1-12. */
  monthName(n: number): string;
  /** Latin digits → Bangla digits in Bangla, unchanged in English. */
  digits(s: string): string;
}

export function makeFmt(lang: Lang): Fmt {
  const loc = lang === 'bn' ? 'bn-BD' : 'en-IN';   // en-IN groups as 1,20,000 like the Bangla style
  const nf = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  const mf = new Intl.DateTimeFormat(loc, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const nameFmt = new Intl.DateTimeFormat(loc, { month: 'long', timeZone: 'UTC' });
  const digits = (s: string) => (lang === 'bn' ? s.replace(/[0-9]/g, d => BN_DIGITS[+d]) : s);
  return {
    money: n => '৳' + nf.format(n),
    num: n => nf.format(n),
    date: iso => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? digits(`${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`) : iso),
    month: ym => (/^\d{4}-\d{2}$/.test(ym) ? mf.format(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1)) : ym),
    monthName: n => nameFmt.format(Date.UTC(2000, n - 1, 1)),
    digits,
  };
}

/** One CSV cell, quoted when needed, and protected against spreadsheet formulas (a name starting with = or +). */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (typeof v === 'string' && /^(=|@|[+-](?![0-9]))/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export const toCsv = (rows: (string | number)[][]) => rows.map(r => r.map(csvCell).join(',')).join('\r\n');

/** Bangla digits → Latin digits, so people can type dates and numbers either way. */
export const latinDigits = (s: string) => s.replace(/[০-৯]/g, d => String(BN_DIGITS.indexOf(d)));

/**
 * Reads a typed date such as "15/10/2026", "5-1-2026" or "১৫/১০/২০২৬" (always day, then month, then year).
 * Returns YYYY-MM-DD, or '' when it is not a real date.
 */
export function parseDateInput(s: string): string {
  const parts = latinDigits(s.trim()).split(/[\/\-.\s]+/);
  if (parts.length !== 3 || parts.some(p => !/^\d+$/.test(p)) || parts[2].length !== 4 || parts[0].length > 2 || parts[1].length > 2) return '';
  const [d, m, y] = parts.map(Number);
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isValidDate(iso) ? iso : '';
}
