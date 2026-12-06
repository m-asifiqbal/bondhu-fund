/** Types shared by the Electron main process, the preload bridge and the React screens. */

export type Lang = 'bn' | 'en';

export interface Settings {
  orgName: string;
  language: Lang;
  /** Default monthly subscription (Taka) offered when a member is added. */
  defaultMonthly: number;
  /** Subscription is due on or before this day of the month (the principles say the 15th). */
  dueDay: number;
  /** Fine (Taka) added when a month's subscription is paid after the due day (the principles say 100). */
  lateFine: number;
  /** Payment method pre-filled on a new entry. */
  defaultMethod: string;
  autoBackup: boolean;
  /** How many automatic daily backups to keep. */
  backupKeep: number;
}

export interface Member {
  id: number;
  /** Running ID number shown on the member's ledger ("ID No-01"). Never changes, even on rename. */
  no: number;
  name: string;
  mobile: string;
  occupation: string;
  /** First subscription month, YYYY-MM. Months before it are never counted as unpaid. */
  joined: string;
  /** Monthly subscription this member is expected to pay (Taka). */
  monthly: number;
  /** Money this member had already deposited before using the app (the carried-forward "জের"). It counts in the total collection and starts the ledger. */
  opening: number;
  /** An inactive member is hidden from the monthly sheet. Their history is kept. */
  active: boolean;
  createdAt: string;
}

/** One deposit. `amount` is the money actually received; `fine` is the part of it that is late fine. */
export interface Entry {
  id: number;
  memberId: number;
  /** The subscription month this payment is for, YYYY-MM. */
  month: string;
  /** Date the money was deposited, YYYY-MM-DD. */
  date: string;
  amount: number;
  fine: number;
  method: string;
  note: string;
  createdAt: string;
}

/** Money the society spent. */
export interface Expense {
  id: number;
  date: string;
  category: string;
  description: string;
  amount: number;
  createdAt: string;
}

export interface ExpenseInput {
  id?: number;
  date: string;
  category: string;
  description: string;
  amount: number;
}

/** A late fine the committee decided not to collect. `amount` is what was owed at that moment. */
export interface FineWaiver {
  id: number;
  memberId: number;
  month: string;
  amount: number;
  createdAt: string;
}

export interface MemberInput {
  id?: number;
  name: string;
  mobile: string;
  occupation: string;
  joined: string;
  monthly: number;
  opening?: number;
  active: boolean;
}

/** How a member is removed. "leave": history kept, member made inactive, optional refund recorded as an expense. "delete_all": the member and everything of theirs is removed. */
export type RemoveMode = 'leave' | 'delete_all';

export interface EntryInput {
  id?: number;
  memberId: number;
  month: string;
  date: string;
  amount: number;
  fine: number;
  method: string;
  note: string;
}

export interface Snapshot {
  members: Member[];
  entries: Entry[];
  expenses: Expense[];
  waivers: FineWaiver[];
  settings: Settings;
  dataDir: string;
  backupsDir: string;
  portable: boolean;
  version: string;
}

export type BackupKind = 'Auto' | 'Manual' | 'PreRestore' | 'PreDelete';

export interface BackupFile {
  fileName: string;
  kind: BackupKind;
  size: number;
  createdAt: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** The on-disk file (data.json and every backup). */
export interface DbFile {
  app: 'bondhu-fund-basic';
  schema: number;
  savedAt: string;
  settings: Settings;
  members: Member[];
  entries: Entry[];
  expenses: Expense[];
  waivers: FineWaiver[];
  seq: { member: number; entry: number; expense: number; waiver: number };
}

export const DEFAULT_SETTINGS: Settings = {
  orgName: 'স্বপ্ন বিলাস একতা সংঘ',
  language: 'bn',
  defaultMonthly: 2000,
  dueDay: 15,
  lateFine: 100,
  defaultMethod: 'Dutch-Bangla Bank',
  autoBackup: true,
  backupKeep: 14,
};
