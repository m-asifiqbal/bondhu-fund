import type { BackupFile, EntryInput, ExpenseInput, MemberInput, Result, Settings, Snapshot } from './types';

/** What the preload script exposes to the screens as `window.api`. Every call resolves to a Result, never throws. */
export interface Api {
  snapshot(): Promise<Result<Snapshot>>;
  saveMember(m: MemberInput): Promise<Result<Snapshot>>;
  deleteMember(id: number): Promise<Result<Snapshot>>;
  saveEntry(e: EntryInput): Promise<Result<Snapshot>>;
  deleteEntry(id: number): Promise<Result<Snapshot>>;
  saveExpense(e: ExpenseInput): Promise<Result<Snapshot>>;
  deleteExpense(id: number): Promise<Result<Snapshot>>;
  /** Writes off what a member still owes in late fine for one month. */
  waiveFine(memberId: number, month: string): Promise<Result<Snapshot>>;
  unwaiveFine(memberId: number, month: string): Promise<Result<Snapshot>>;
  saveSettings(s: Settings): Promise<Result<Snapshot>>;

  /** Local backups only: nothing here ever leaves this computer unless the user saves a copy somewhere. */
  listBackups(): Promise<Result<BackupFile[]>>;
  backupNow(): Promise<Result<BackupFile[]>>;
  saveBackupCopy(): Promise<Result<{ saved: boolean; path?: string }>>;
  /** Opens a file picker and restores from the chosen file. `null` means the user cancelled. */
  restoreFromFile(): Promise<Result<Snapshot | null>>;
  restoreBackup(fileName: string): Promise<Result<Snapshot>>;
  openBackupFolder(): Promise<Result<true>>;

  saveCsv(defaultName: string, content: string): Promise<Result<{ saved: boolean }>>;
  savePdf(defaultName: string): Promise<Result<{ saved: boolean }>>;
  print(): Promise<Result<true>>;
}
