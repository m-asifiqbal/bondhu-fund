import type { AdminState, AuthState } from './auth';
import type { BackupFile, EntryInput, ExpenseInput, MemberInput, RemoveMode, Result, Settings, Snapshot } from './types';

/** What the preload script exposes to the screens as `window.api`. Every call resolves to a Result, never throws. */
export interface Api {
  /** Signing in. The session lives in the main process only; closing the app signs out, and it ends by itself after 12 hours. */
  authState(): Promise<Result<AuthState>>;
  signIn(login: string, password: string): Promise<Result<AuthState>>;
  signOut(): Promise<Result<true>>;
  /** Called when the session ends by itself (12 hours, deactivated, app switched off). Returns an unsubscribe function. */
  onAuthEnded(cb: (reason: string) => void): () => void;
  /** Admin only, and needs the internet. */
  adminState(): Promise<Result<AdminState>>;
  adminSetActive(username: string, active: boolean): Promise<Result<true>>;
  adminSetDisabled(disabled: boolean, message: string): Promise<Result<true>>;

  snapshot(): Promise<Result<Snapshot>>;
  saveMember(m: MemberInput): Promise<Result<Snapshot>>;
  deleteMember(id: number): Promise<Result<Snapshot>>;
  /** Removes a member with accounting: see RemoveMode. */
  removeMember(id: number, mode: RemoveMode, refund?: number): Promise<Result<Snapshot>>;
  /** Deletes every member, deposit, expense and waiver (settings kept) after saving a safety backup. */
  wipeAllData(): Promise<Result<Snapshot>>;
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
