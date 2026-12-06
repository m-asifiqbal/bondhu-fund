/**
 * The accounting rules, as pure functions (no Electron, no React) so they can be tested on their own.
 *
 * They follow the Swapno Bilash Ekota Songho principles and deposit sheets:
 *  - the monthly subscription is due by the 15th of each month;
 *  - a month paid after the 15th carries a late fine of Tk 100 (the sheets show 2,000 + 100 = 2,100);
 *  - a member who misses 3 months in a row is at risk of losing membership (rule 7);
 *  - each month has one deposit sheet: serial, name, deposit date, amount, depositor number, total;
 *  - each member has one ledger: month, date, method, monthly deposit, running total.
 * Money is whole Taka. Dates are YYYY-MM-DD and months are YYYY-MM, so plain string comparison orders them.
 */
import type { Entry, Expense, FineWaiver, Member } from './types';

export const pad = (n: number) => String(n).padStart(2, '0');

/** Today's date in the computer's own time zone. */
export function todayISO(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const monthOf = (iso: string) => iso.slice(0, 7);

export function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (y < 2000 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function isValidMonth(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return false;
  const y = +s.slice(0, 4);
  return y >= 2000 && y <= 2100;
}

export function daysInMonth(month: string): number {
  return new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
}

/** The last day a month's subscription can be paid without a fine. A due day of 31 means the last day of a short month. */
export function dueDateOf(month: string, dueDay: number): string {
  return `${month}-${pad(Math.min(Math.max(1, Math.floor(dueDay)), daysInMonth(month)))}`;
}

export function addMonths(month: string, n: number): string {
  const idx = +month.slice(0, 4) * 12 + (+month.slice(5, 7) - 1) + n;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

/** Every month from `from` to `to`, both included. Empty when `from` is after `to`. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to && out.length < 1200; m = addMonths(m, 1)) out.push(m);
  return out;
}

/** Paid after the due day of the month it is for. Paying on the due day itself is on time. */
export function isLate(paidDate: string, month: string, dueDay: number): boolean {
  return paidDate > dueDateOf(month, dueDay);
}

/** The fine to suggest for a payment: the late fine when it is late, otherwise nothing. */
export function suggestFine(paidDate: string, month: string, s: { dueDay: number; lateFine: number }): number {
  if (!isValidDate(paidDate) || !isValidMonth(month)) return 0;
  return isLate(paidDate, month, s.dueDay) ? s.lateFine : 0;
}

/** The subscription part of a deposit (what is left after the fine). A deposit of only a fine has none. */
export const subPart = (e: Entry) => e.amount - e.fine;

export const sumAmount = (entries: Entry[]) => entries.reduce((a, e) => a + e.amount, 0);
export const sumFine = (entries: Entry[]) => entries.reduce((a, e) => a + e.fine, 0);

/** The opening balances members brought with them (money deposited before the app was used). */
export const totalOpening = (members: Member[]) => members.reduce((a, m) => a + (m.opening || 0), 0);

/** Everything ever collected: opening balances plus every deposit (fines included, as on the printed sheets). */
export const totalCollection = (entries: Entry[], members: Member[] = []) => sumAmount(entries) + totalOpening(members);

/** Collection for one subscription month, which is how the monthly deposit sheets are drawn up. */
export const monthCollection = (entries: Entry[], month: string) => sumAmount(entries.filter(e => e.month === month));

/** The "depositor number" column: deposits of one month numbered 1, 2, 3 … in the order the money came in. */
export function depositNumbers(monthEntries: Entry[]): Map<number, number> {
  const sorted = [...monthEntries].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  return new Map(sorted.map((e, i) => [e.id, i + 1]));
}

export interface LedgerRow { entry: Entry; running: number }

/** One member's ledger: oldest first, with the carried-forward total after each deposit. The total starts from the opening balance. */
export function ledgerOf(entries: Entry[], memberId: number, opening = 0): LedgerRow[] {
  const mine = entries
    .filter(e => e.memberId === memberId)
    .sort((a, b) => a.month.localeCompare(b.month) || a.date.localeCompare(b.date) || a.id - b.id);
  let running = opening;
  return mine.map(entry => ({ entry, running: (running += entry.amount) }));
}

/** Each member's total: opening balance plus all deposits. */
export function totalsByMember(entries: Entry[], members: Member[] = []): Map<number, number> {
  const m = new Map<number, number>();
  for (const x of members) if (x.opening) m.set(x.id, x.opening);
  for (const e of entries) m.set(e.memberId, (m.get(e.memberId) ?? 0) + e.amount);
  return m;
}

/** The newest month whose due day has already passed: this month once the due day is over, otherwise last month. */
export function lastDueMonth(today: string, dueDay: number): string {
  const thisMonth = monthOf(today);
  return today > dueDateOf(thisMonth, dueDay) ? thisMonth : addMonths(thisMonth, -1);
}

/** Months since joining whose due day has passed and that have no deposit at all. */
export function unpaidMonths(member: Member, entries: Entry[], today: string, dueDay: number): string[] {
  const paid = new Set(entries.filter(e => e.memberId === member.id && subPart(e) > 0).map(e => e.month));
  return monthsBetween(member.joined, lastDueMonth(today, dueDay)).filter(m => !paid.has(m));
}

/** Months missed in a row, counted back from the newest due month. Three or more puts membership at risk (rule 7). */
export function missedInARow(member: Member, entries: Entry[], today: string, dueDay: number): number {
  const paid = new Set(entries.filter(e => e.memberId === member.id && subPart(e) > 0).map(e => e.month));
  let n = 0;
  for (let m = lastDueMonth(today, dueDay); m >= member.joined && n < 1200; m = addMonths(m, -1)) {
    if (paid.has(m)) break;
    n++;
  }
  return n;
}

export type DueStatus = 'upcoming' | 'due' | 'overdue';

/** Status of a member who has not paid a month yet. */
export function dueStatus(month: string, today: string, dueDay: number): DueStatus {
  if (month > monthOf(today)) return 'upcoming';
  return today > dueDateOf(month, dueDay) ? 'overdue' : 'due';
}

export interface SheetRow { member: Member; entry: Entry | null; deposit: number | null }

/**
 * The monthly deposit sheet. Active members (and anyone who has paid that month) are listed in ID order.
 * A member with no deposit gets one empty row; a member with several deposits gets one row each.
 */
export function sheetRows(members: Member[], entries: Entry[], month: string): SheetRow[] {
  const monthEntries = entries.filter(e => e.month === month);
  const numbers = depositNumbers(monthEntries);
  const rows: SheetRow[] = [];
  for (const member of [...members].sort((a, b) => a.no - b.no)) {
    const mine = monthEntries.filter(e => e.memberId === member.id).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    for (const entry of mine) rows.push({ member, entry, deposit: numbers.get(entry.id) ?? null });
    const subscribed = mine.some(e => subPart(e) > 0);
    if (!subscribed && member.active && member.joined <= month) rows.push({ member, entry: null, deposit: null });
  }
  return rows;
}

// ---------------------------------------------------------------- expenses and the fund balance

export const totalExpenses = (expenses: Expense[]) => expenses.reduce((a, e) => a + e.amount, 0);
export const monthExpenses = (expenses: Expense[], month: string) => totalExpenses(expenses.filter(e => monthOf(e.date) === month));
/** Money in hand: everything collected (fines included) minus everything spent. */
export const fundBalance = (entries: Entry[], expenses: Expense[], members: Member[] = []) => totalCollection(entries, members) - totalExpenses(expenses);

// ---------------------------------------------------------------- late fines

export type FineStatus = 'due' | 'partial' | 'paid' | 'waived';

export interface FineRow {
  member: Member;
  month: string;
  /** Why the fine is owed: the subscription came in after the due day, or has not come in and the due day has passed. */
  reason: 'late' | 'unpaid' | null;
  /** When the month's subscription was paid (the earliest subscription deposit), if it was. */
  paidOn: string | null;
  charged: number;
  paid: number;
  waived: number;
  balance: number;
  status: FineStatus;
}

/**
 * The fine book. For each member and month, in plain terms:
 *   charged  = the late fine, if that month's subscription was paid after the due day or is overdue; otherwise nothing
 *   paid     = fine money actually received (the "fine" part of deposits)
 *   waived   = amount the committee wrote off
 *   balance  = charged - paid - waived          (what the member still owes)
 * A deposit that is only a fine does not count as the month's subscription. If more fine was received than the rule
 * asks for (it was entered by hand), the charge is raised to match so the balance is never negative.
 * Inactive members are charged only for months that have deposits, so a member who left does not keep building fines.
 */
export function fineRows(members: Member[], entries: Entry[], waivers: FineWaiver[], today: string, s: { dueDay: number; lateFine: number }): FineRow[] {
  const last = lastDueMonth(today, s.dueDay);
  const rows: FineRow[] = [];
  for (const member of [...members].sort((a, b) => a.no - b.no)) {
    const mine = entries.filter(e => e.memberId === member.id);
    const myWaivers = waivers.filter(w => w.memberId === member.id);
    const months = new Set<string>(member.active ? monthsBetween(member.joined, last) : []);
    mine.forEach(e => months.add(e.month));
    myWaivers.forEach(w => months.add(w.month));
    for (const month of [...months].sort()) {
      const inMonth = mine.filter(e => e.month === month);
      const subs = inMonth.filter(e => subPart(e) > 0);
      let reason: FineRow['reason'] = null;
      let paidOn: string | null = null;
      if (subs.length === 0) { if (month <= last) reason = 'unpaid'; }
      else {
        paidOn = subs.map(e => e.date).sort()[0];
        if (isLate(paidOn, month, s.dueDay)) reason = 'late';
      }
      const paid = sumFine(inMonth);
      const waived = myWaivers.filter(w => w.month === month).reduce((a, w) => a + w.amount, 0);
      const charged = Math.max(reason ? s.lateFine : 0, paid + waived);
      if (charged === 0) continue;
      const balance = charged - paid - waived;
      const status: FineStatus = balance === 0 ? (paid === 0 && waived > 0 ? 'waived' : 'paid') : paid > 0 || waived > 0 ? 'partial' : 'due';
      rows.push({ member, month, reason, paidOn, charged, paid, waived, balance, status });
    }
  }
  return rows;
}

export function fineTotals(rows: FineRow[]) {
  return rows.reduce((t, r) => ({ charged: t.charged + r.charged, paid: t.paid + r.paid, waived: t.waived + r.waived, balance: t.balance + r.balance }), { charged: 0, paid: 0, waived: 0, balance: 0 });
}
