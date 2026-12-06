/**
 * The data store: one JSON file (data.json) plus local backups. No Electron imports, so it can be tested with plain Node.
 *
 * Safety rules:
 *  - every change is applied to a copy, written to a temp file, then renamed over data.json, so a crash or power cut
 *    can never leave a half-written file and a failed write never changes what is in memory;
 *  - every input is validated here (the screens validate too, but this is the authority);
 *  - errors are short codes (e.g. "name_required") that the screens translate.
 */
import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_SETTINGS } from '../shared/types';
import type { BackupFile, BackupKind, DbFile, Entry, EntryInput, Expense, ExpenseInput, FineWaiver, Member, MemberInput, RemoveMode, Settings } from '../shared/types';
import { fineRows, isValidDate, isValidMonth, todayISO } from '../shared/accounting';

export const SCHEMA = 1;
export const DATA_FILE = 'data.json';
const MAX_MONEY = 99_999_999;

export class StoreError extends Error {
  constructor(public code: string) { super(code); }
}
const fail = (code: string): never => { throw new StoreError(code); };

const isInt = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const nowISO = () => new Date().toISOString();
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

export function emptyDb(): DbFile {
  return { app: 'bondhu-fund-basic', schema: SCHEMA, savedAt: nowISO(), settings: { ...DEFAULT_SETTINGS }, members: [], entries: [], expenses: [], waivers: [], seq: { member: 0, entry: 0, expense: 0, waiver: 0 } };
}

/** Checks a whole file (data.json or a backup). Throws "restore_invalid" when anything is wrong, so bad data is never loaded. */
export function parseDb(raw: string): DbFile {
  let o: any;
  try { o = JSON.parse(raw.replace(/^﻿/, '')); } catch { return fail('restore_invalid'); }
  if (!o || o.app !== 'bondhu-fund-basic' || !isInt(o.schema, 1, SCHEMA)) return fail('restore_invalid');
  if (!Array.isArray(o.members) || !Array.isArray(o.entries) || !o.settings || typeof o.settings !== 'object') return fail('restore_invalid');
  const settings = checkSettings({ ...DEFAULT_SETTINGS, ...o.settings });
  const ids = new Set<number>();
  const members: Member[] = o.members.map((m: any): Member => {
    if (!m || !isInt(m.id, 1, 1e9) || ids.has(m.id) || !isInt(m.no, 1, 1e9)) return fail('restore_invalid');
    ids.add(m.id);
    if (!clean(m.name, 100) || !isValidMonth(m.joined) || !isInt(m.monthly, 0, MAX_MONEY)) return fail('restore_invalid');
    return { id: m.id, no: m.no, name: clean(m.name, 100), mobile: clean(m.mobile, 20), occupation: clean(m.occupation, 100), joined: m.joined, monthly: m.monthly, opening: m.opening === undefined ? 0 : isInt(m.opening, 0, MAX_MONEY) ? m.opening : fail('restore_invalid'), active: m.active !== false, createdAt: String(m.createdAt || nowISO()) };
  });
  const entryIds = new Set<number>();
  const entries: Entry[] = o.entries.map((e: any): Entry => {
    if (!e || !isInt(e.id, 1, 1e9) || entryIds.has(e.id) || !ids.has(e.memberId)) return fail('restore_invalid');
    entryIds.add(e.id);
    if (!isValidMonth(e.month) || !isValidDate(e.date) || !isInt(e.amount, 1, MAX_MONEY) || !isInt(e.fine, 0, e.amount)) return fail('restore_invalid');
    return { id: e.id, memberId: e.memberId, month: e.month, date: e.date, amount: e.amount, fine: e.fine, method: clean(e.method, 60), note: clean(e.note, 200), createdAt: String(e.createdAt || nowISO()) };
  });
  // expenses and waivers arrived after the first release: older files and backups simply have none
  const expenseIds = new Set<number>();
  const expenses: Expense[] = (Array.isArray(o.expenses) ? o.expenses : []).map((x: any): Expense => {
    if (!x || !isInt(x.id, 1, 1e9) || expenseIds.has(x.id) || !isValidDate(x.date) || !isInt(x.amount, 1, MAX_MONEY)) return fail('restore_invalid');
    expenseIds.add(x.id);
    return { id: x.id, date: x.date, category: clean(x.category, 60), description: clean(x.description, 200), amount: x.amount, createdAt: String(x.createdAt || nowISO()) };
  });
  const waiverIds = new Set<number>();
  const waivers: FineWaiver[] = (Array.isArray(o.waivers) ? o.waivers : []).map((w: any): FineWaiver => {
    if (!w || !isInt(w.id, 1, 1e9) || waiverIds.has(w.id) || !ids.has(w.memberId) || !isValidMonth(w.month) || !isInt(w.amount, 1, MAX_MONEY)) return fail('restore_invalid');
    waiverIds.add(w.id);
    return { id: w.id, memberId: w.memberId, month: w.month, amount: w.amount, createdAt: String(w.createdAt || nowISO()) };
  });
  if (!Array.isArray(o.expenses ?? []) || !Array.isArray(o.waivers ?? [])) return fail('restore_invalid');
  const seq = {
    member: Math.max(isInt(o.seq?.member, 0, 1e9) ? o.seq.member : 0, ...members.map(m => m.id)),
    entry: Math.max(isInt(o.seq?.entry, 0, 1e9) ? o.seq.entry : 0, ...entries.map(e => e.id)),
    expense: Math.max(isInt(o.seq?.expense, 0, 1e9) ? o.seq.expense : 0, ...expenses.map(e => e.id)),
    waiver: Math.max(isInt(o.seq?.waiver, 0, 1e9) ? o.seq.waiver : 0, ...waivers.map(w => w.id)),
  };
  return { app: 'bondhu-fund-basic', schema: SCHEMA, savedAt: String(o.savedAt || nowISO()), settings, members, entries, expenses, waivers, seq };
}

export function checkSettings(s: Settings): Settings {
  if (!s || (s.language !== 'bn' && s.language !== 'en')) return fail('settings_invalid');
  if (!isInt(s.defaultMonthly, 0, MAX_MONEY) || !isInt(s.dueDay, 1, 31) || !isInt(s.lateFine, 0, MAX_MONEY) || !isInt(s.backupKeep, 1, 365)) return fail('settings_invalid');
  return {
    orgName: clean(s.orgName, 100) || DEFAULT_SETTINGS.orgName,
    language: s.language,
    defaultMonthly: s.defaultMonthly,
    dueDay: s.dueDay,
    lateFine: s.lateFine,
    defaultMethod: clean(s.defaultMethod, 60),
    autoBackup: s.autoBackup !== false,
    backupKeep: s.backupKeep,
  };
}

export class Store {
  db: DbFile = emptyDb();
  readonly file: string;

  constructor(public readonly dataDir: string, public readonly backupsDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(backupsDir, { recursive: true });
    this.file = path.join(dataDir, DATA_FILE);
  }

  /**
   * Opens data.json. If it is damaged, it is set aside (never deleted) and the newest readable backup is used instead.
   * Returns what happened so the app can tell the user.
   */
  load(): { status: 'ok' | 'new' | 'recovered' | 'empty'; from?: string; setAside?: string } {
    if (!fs.existsSync(this.file)) { this.db = emptyDb(); return { status: 'new' }; }
    try {
      this.db = parseDb(fs.readFileSync(this.file, 'utf8'));
      return { status: 'ok' };
    } catch {
      const setAside = `data.damaged-${stamp()}.json`;
      try { fs.renameSync(this.file, path.join(this.dataDir, setAside)); } catch { /* keep going: we only need a good in-memory copy */ }
      for (const b of this.listBackups()) {
        try {
          this.db = parseDb(fs.readFileSync(path.join(this.backupsDir, b.fileName), 'utf8'));
          this.write(this.db);
          return { status: 'recovered', from: b.fileName, setAside };
        } catch { /* try the next one */ }
      }
      this.db = emptyDb();
      return { status: 'empty', setAside };
    }
  }

  private write(db: DbFile) {
    db.savedAt = nowISO();
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1), 'utf8');
    try { fs.renameSync(tmp, this.file); }
    catch { fs.copyFileSync(tmp, this.file); try { fs.unlinkSync(tmp); } catch { /* ignore */ } }   // rename can be refused briefly by antivirus
  }

  /** Apply a change to a copy, save it, and only then adopt it. */
  private mutate<T>(fn: (db: DbFile) => T): T {
    const copy: DbFile = structuredClone(this.db);
    const result = fn(copy);
    this.write(copy);
    this.db = copy;
    this.refreshDailyBackup();
    return result;
  }

  // ---- members ----------------------------------------------------------

  saveMember(input: MemberInput): Member {
    const name = clean(input.name, 100);
    if (!name) fail('name_required');
    const mobile = clean(input.mobile, 20);
    if (mobile && !/^[0-9+\-\s()]{6,20}$/.test(mobile)) fail('mobile_invalid');
    if (!isInt(input.monthly, 0, MAX_MONEY)) fail('monthly_invalid');
    const opening = input.opening ?? 0;
    if (!isInt(opening, 0, MAX_MONEY)) fail('opening_invalid');
    if (!isValidMonth(input.joined)) fail('joined_invalid');
    return this.mutate(db => {
      const clash = db.members.find(m => m.id !== input.id && m.name.toLowerCase() === name.toLowerCase());
      if (clash) fail('name_duplicate');
      const fields = { name, mobile, occupation: clean(input.occupation, 100), joined: input.joined, monthly: input.monthly, opening, active: input.active !== false };
      if (input.id !== undefined) {
        const m = db.members.find(x => x.id === input.id);
        if (!m) return fail('member_not_found');
        Object.assign(m, fields);
        return m;
      }
      const member: Member = { id: ++db.seq.member, no: Math.max(0, ...db.members.map(m => m.no)) + 1, ...fields, createdAt: nowISO() };
      db.members.push(member);
      return member;
    });
  }

  /**
   * Deletes a member who holds no money at all (no deposits and no opening balance). Anyone else must go through removeMember(),
   * so money is never made to vanish from the totals by accident.
   */
  deleteMember(id: number) {
    this.mutate(db => {
      const m = db.members.find(x => x.id === id);
      if (!m) fail('member_not_found');
      if (db.entries.some(e => e.memberId === id) || (m!.opening || 0) > 0) fail('member_has_entries');
      db.members = db.members.filter(m => m.id !== id);
      db.waivers = db.waivers.filter(w => w.memberId !== id);
    });
  }

  /**
   * Removes a member, with the accounting made explicit:
   *  - "leave":      the member is made inactive and everything stays (deposits, opening balance, ledger), so total collection is unchanged.
   *                  `refund` (whole Taka, may be 0) is what was paid back to them; it is recorded as an expense in the category
   *                  "Member refund", dated today, so the balance in hand falls by exactly that amount.
   *  - "delete_all": for a member added by mistake. The member, all their deposits, their opening balance and their fine waivers are removed, so
   *                  total collection and the balance fall by exactly their total. A safety backup (PreDelete_*.json) is saved first.
   */
  removeMember(id: number, mode: RemoveMode, refund = 0) {
    const member = this.db.members.find(m => m.id === id);
    if (!member) fail('member_not_found');
    if (mode === 'leave') {
      if (!isInt(refund, 0, MAX_MONEY)) fail('refund_invalid');
      this.mutate(db => {
        const m = db.members.find(x => x.id === id)!;
        m.active = false;
        if (refund > 0) db.expenses.push({ id: ++db.seq.expense, date: todayISO(), category: 'Member refund', description: `Refund to ${m.name} (ID ${m.no})`, amount: refund, createdAt: nowISO() });
      });
    } else if (mode === 'delete_all') {
      this.backupNow('PreDelete');
      this.mutate(db => {
        db.members = db.members.filter(m => m.id !== id);
        db.entries = db.entries.filter(e => e.memberId !== id);
        db.waivers = db.waivers.filter(w => w.memberId !== id);
      });
    } else fail('mode_invalid');
  }

  /**
   * Deletes ALL data: every member, deposit, expense and fine waiver. Settings are kept, and numbering starts again from 1.
   * A safety backup (PreDelete_*.json, shown as "Before a delete") is saved first whenever there is anything to lose, so the
   * books can be brought back from the backup list. Existing backup files are not touched.
   */
  deleteAllData() {
    const db = this.db;
    if (db.members.length + db.entries.length + db.expenses.length + db.waivers.length > 0) this.backupNow('PreDelete');
    this.mutate(copy => {
      copy.members = []; copy.entries = []; copy.expenses = []; copy.waivers = [];
      copy.seq = { member: 0, entry: 0, expense: 0, waiver: 0 };
    });
  }

  // ---- entries ----------------------------------------------------------

  saveEntry(input: EntryInput): Entry {
    if (!isValidMonth(input.month)) fail('month_invalid');
    if (!isValidDate(input.date)) fail('date_invalid');
    if (!isInt(input.amount, 1, MAX_MONEY)) fail('amount_invalid');
    if (!isInt(input.fine, 0, input.amount)) fail('fine_invalid');
    return this.mutate(db => {
      if (!db.members.some(m => m.id === input.memberId)) fail('member_not_found');
      const fields = { memberId: input.memberId, month: input.month, date: input.date, amount: input.amount, fine: input.fine, method: clean(input.method, 60), note: clean(input.note, 200) };
      if (input.id !== undefined) {
        const e = db.entries.find(x => x.id === input.id);
        if (!e) return fail('entry_not_found');
        Object.assign(e, fields);
        return e;
      }
      const entry: Entry = { id: ++db.seq.entry, ...fields, createdAt: nowISO() };
      db.entries.push(entry);
      return entry;
    });
  }

  deleteEntry(id: number) {
    this.mutate(db => {
      if (!db.entries.some(e => e.id === id)) fail('entry_not_found');
      db.entries = db.entries.filter(e => e.id !== id);
    });
  }

  // ---- expenses ---------------------------------------------------------

  saveExpense(input: ExpenseInput): Expense {
    if (!isValidDate(input.date)) fail('date_invalid');
    if (!isInt(input.amount, 1, MAX_MONEY)) fail('amount_invalid');
    const category = clean(input.category, 60);
    if (!category) fail('category_required');
    return this.mutate(db => {
      const fields = { date: input.date, category, description: clean(input.description, 200), amount: input.amount };
      if (input.id !== undefined) {
        const x = db.expenses.find(e => e.id === input.id);
        if (!x) return fail('expense_not_found');
        Object.assign(x, fields);
        return x;
      }
      const expense: Expense = { id: ++db.seq.expense, ...fields, createdAt: nowISO() };
      db.expenses.push(expense);
      return expense;
    });
  }

  deleteExpense(id: number) {
    this.mutate(db => {
      if (!db.expenses.some(e => e.id === id)) fail('expense_not_found');
      db.expenses = db.expenses.filter(e => e.id !== id);
    });
  }

  // ---- fine waivers -----------------------------------------------------

  /** Writes off everything the member still owes in fine for that month. */
  waiveFine(memberId: number, month: string) {
    if (!isValidMonth(month)) fail('month_invalid');
    const row = fineRows(this.db.members, this.db.entries, this.db.waivers, todayISO(), this.db.settings).find(r => r.member.id === memberId && r.month === month);
    if (!row || row.balance <= 0) fail('waive_invalid');
    this.mutate(db => { db.waivers.push({ id: ++db.seq.waiver, memberId, month, amount: row!.balance, createdAt: nowISO() }); });
  }

  /** Takes a waiver back, so the fine is owed again. */
  unwaiveFine(memberId: number, month: string) {
    this.mutate(db => {
      if (!db.waivers.some(w => w.memberId === memberId && w.month === month)) fail('waive_invalid');
      db.waivers = db.waivers.filter(w => !(w.memberId === memberId && w.month === month));
    });
  }

  // ---- settings ---------------------------------------------------------

  saveSettings(s: Settings): Settings {
    const checked = checkSettings(s);
    this.mutate(db => { db.settings = checked; });
    return checked;
  }

  // ---- backups (local only) ---------------------------------------------

  listBackups(): BackupFile[] {
    if (!fs.existsSync(this.backupsDir)) return [];
    return fs.readdirSync(this.backupsDir)
      .map(fileName => {
        const kind = (['Auto', 'Manual', 'PreRestore', 'PreDelete'] as BackupKind[]).find(k => fileName.startsWith(k + '_'));
        if (!kind || !fileName.endsWith('.json')) return null;
        const st = fs.statSync(path.join(this.backupsDir, fileName));
        return { fileName, kind, size: st.size, createdAt: st.mtime.toISOString() } as BackupFile;
      })
      .filter((b): b is BackupFile => b !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.fileName.localeCompare(a.fileName));
  }

  private prune(kind: BackupKind, keep: number) {
    for (const b of this.listBackups().filter(x => x.kind === kind).slice(keep)) {
      try { fs.unlinkSync(path.join(this.backupsDir, b.fileName)); } catch { /* ignore */ }
    }
  }

  /** Writes a backup of the current data into the backups folder. */
  backupNow(kind: BackupKind = 'Manual'): BackupFile {
    const fileName = kind === 'Auto' ? `Auto_${todayISO()}.json` : `${kind}_${stamp()}.json`;
    const full = path.join(this.backupsDir, fileName);
    const copy = structuredClone(this.db);
    copy.savedAt = nowISO();
    fs.writeFileSync(full, JSON.stringify(copy, null, 1), 'utf8');
    if (kind === 'Auto') this.prune('Auto', this.db.settings.backupKeep);
    if (kind === 'PreRestore') this.prune('PreRestore', 10);
    if (kind === 'PreDelete') this.prune('PreDelete', 20);
    if (kind === 'Manual') this.prune('Manual', 30);
    const st = fs.statSync(full);
    return { fileName, kind, size: st.size, createdAt: st.mtime.toISOString() };
  }

  /** At start-up: make sure today has an automatic backup (when switched on). */
  ensureDailyBackup() {
    if (fs.existsSync(path.join(this.backupsDir, `Auto_${todayISO()}.json`))) return;
    this.refreshDailyBackup();
  }

  /**
   * The automatic backup is one file per day (Auto_YYYY-MM-DD.json) that always holds the newest state of that day,
   * so a damaged data file never costs more than the change in progress. Earlier days' files are kept (see "backupKeep")
   * for undoing a mistake made today.
   */
  private refreshDailyBackup() {
    if (!this.db.settings.autoBackup) return;
    if (this.db.members.length === 0 && this.db.entries.length === 0 && this.db.expenses.length === 0) return;   // nothing worth keeping yet
    try { this.backupNow('Auto'); } catch { /* a backup problem must never stop the user's work */ }
  }

  /** Writes a copy of the current data to any file the user picked (a USB stick, another folder …). */
  exportTo(target: string) {
    fs.writeFileSync(target, JSON.stringify(this.db, null, 1), 'utf8');
  }

  /** Replaces all data with a backup file. The file is fully checked first, and today's data is saved as a PreRestore backup. */
  restoreFrom(file: string) {
    if (!fs.existsSync(file)) fail('file_not_found');
    const incoming = parseDb(fs.readFileSync(file, 'utf8'));
    this.backupNow('PreRestore');
    this.write(incoming);
    this.db = incoming;
    this.refreshDailyBackup();
  }

  restoreBackup(fileName: string) {
    if (path.basename(fileName) !== fileName) fail('file_not_found');   // only files inside the backups folder
    this.restoreFrom(path.join(this.backupsDir, fileName));
  }
}
