/**
 * Renderer-side database client.
 * All SQL runs in the Electron main process (electron/database.ts); this file is a
 * thin, typed proxy so views keep calling the same async functions as before.
 *
 * Formats returned by the API:  dates 'YYYY-MM-DD', months 'YYYY-MM'.
 * Month arguments accept either 'YYYY-MM' or 'June 2024'.
 */
import type {
  Member, CollectionRecord, Investment, Expense, AppUser, MasterCategory, BackupRecord,
  OverviewMetrics, AppSettings, AppNotification, OverviewData, MemberStats, CollectionStats,
  LedgerRow, AuditEntry, InvestmentReturn, ReturnsSummary, SettlementPreview, MemberSettlement, SnapshotFile, AppInfo, MemberStatement, UserProfile, ImportOptions, ImportPreview, ImportResult, SessionInfo, HealthReport,
  InvestmentReview, ReviewDecision, FineRegister, FundBooks, UserAccess, LicenseView, LicenseRecord, LicensePayment, LicenseUser, LicenseAdminState, EkotaState, GoogleStatus, GoogleProgress, SyncResult, RemoteCheck, DriveBackupItem, Loan, LoanDetail, LoanSummary, LoanPreview, LoanInput, LoanRepaymentQuote, GuarantorCheck, LoanApplication, LoanApplicationDetail,
} from '../types';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

interface ElectronAPI {
  isElectron: boolean;
  call: (method: string, args: unknown[]) => Promise<Result<any>>;
  appInfo: () => Promise<Result<AppInfo>>;
  hijriOnline: (iso: string) => Promise<Result<{ day: number; month: number; year: number }>>;
  backup: (pin: string) => Promise<Result<{ canceled: boolean; filePath?: string; fileName?: string; fileSize?: number }>>;
  restore: () => Promise<Result<{ canceled: boolean; needsPin?: boolean; masterRecovery?: boolean; fileName?: string; safetySnapshot?: string }>>;
  restoreMaster: (password: string, masterPin: string) => Promise<Result<{ canceled: boolean; fileName?: string; safetySnapshot?: string }>>;
  masterStatus: () => Promise<Result<{ enabled: boolean }>>;
  masterSetup: (password: string, masterPin: string) => Promise<Result<{ enabled: boolean }>>;
  restorePin: (pin: string) => Promise<Result<{ canceled: boolean; fileName?: string; safetySnapshot?: string }>>;
  restoreCancel: () => Promise<Result<null>>;
  restoreSnapshot: (fileName: string) => Promise<Result<{ canceled: boolean; fileName?: string; safetySnapshot?: string }>>;
  listSnapshots: () => Promise<Result<SnapshotFile[]>>;
  snapshotNow: () => Promise<Result<string>>;
  openBackupsFolder: () => Promise<Result<string>>;
  saveText: (name: string, content: string, filters?: { name: string; extensions: string[] }[]) => Promise<Result<{ canceled: boolean; filePath?: string }>>;
  savePdf: (name: string, landscape?: boolean) => Promise<Result<{ canceled: boolean; filePath?: string }>>;
  importTemplate: () => Promise<Result<{ canceled: boolean; filePath?: string }>>;
  importPick: (opts: ImportOptions) => Promise<Result<{ canceled: boolean; token?: string; fileName?: string; preview?: ImportPreview }>>;
  importPreview: (token: string, opts: ImportOptions) => Promise<Result<ImportPreview>>;
  importCommit: (token: string, opts: ImportOptions) => Promise<Result<ImportResult>>;
  exportMembersXlsx: () => Promise<Result<{ canceled: boolean; filePath?: string }>>;
  exportStatements: (memberId: number | null, format: 'pdf' | 'xlsx', lang?: string) => Promise<Result<{ canceled: boolean; filePath?: string; count?: number }>>;
  exportTable: (doc: unknown, format: 'pdf' | 'xlsx', fileName: string) => Promise<Result<{ canceled: boolean; filePath?: string }>>;
  exportVoucher: (v: unknown) => Promise<Result<{ canceled: boolean; filePath?: string }>>;
  googleCall: (method: string, args: unknown[]) => Promise<Result<any>>;
  licenseCall: (method: string, args: unknown[]) => Promise<Result<any>>;
  onLicenseChanged: (cb: () => void) => () => void;
  onGoogleProgress: (cb: (p: GoogleProgress) => void) => () => void;
  exportConsentPaper: (v: unknown) => Promise<Result<{ canceled: boolean; filePath?: string }>>;
  uploadLoanConsent: (kind: 'application' | 'loan', id: number) => Promise<Result<{ canceled: boolean; name?: string }>>;
  openLoanConsent: (kind: 'application' | 'loan', id: number) => Promise<Result<boolean>>;
}

declare global {
  interface Window { electronAPI?: ElectronAPI }
}

function bridge(): ElectronAPI {
  if (!window.electronAPI) throw new Error('Bondhu Fund must run inside the desktop app (Electron).');
  return window.electronAPI;
}

async function unwrap<T>(p: Promise<Result<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error((r as { error: string }).error);
  return (r as { data: T }).data;
}

const call = <T = any>(method: string, ...args: unknown[]): Promise<T> => unwrap(bridge().call(method, args));

/** Kept for backward compatibility; the database is opened by the main process. */
export async function initDatabase(): Promise<void> { /* no-op */ }
export async function persistDatabase(): Promise<void> { /* main process saves automatically */ }

// Settings -------------------------------------------------------------------
export const getAppSettings = () => call<AppSettings>('getAppSettings');
export const saveAppSettings = (s: Partial<AppSettings>) => call<void>('saveAppSettings', s);
export const setActor = (name: string, id?: number) => call<void>('setActor', name, id);

// Members --------------------------------------------------------------------
export const getNextMemberCode = (extra?: Set<string> | string[]) => call<string>('getNextMemberCode', extra ? [...extra] : undefined);
export const getMembers = (search = '', status = 'All', page = 1, limit = 10, month?: string, startDate?: string, endDate?: string, sortBy = 'newest') =>
  call<{ members: Member[]; total: number; stats: MemberStats }>('getMembers', search, status, page, limit, month, startDate, endDate, sortBy);
export const getAllMembersLite = () => call<Pick<Member, 'id' | 'member_code' | 'name' | 'name_bn' | 'phone' | 'monthly_due' | 'status' | 'avatar_initials'>[]>('getAllMembersLite');
export const addMember = (d: Partial<Member>) => call<number>('addMember', d);
export const updateMember = (id: number, d: Partial<Member>) => call<void>('updateMember', id, d);
export const deleteMember = (id: number) => call<void>('deleteMember', id);
export const getMemberHistory = (memberId: number) => call<CollectionRecord[]>('getMemberHistory', memberId);
export const getMemberStatement = (memberId: number) => call<MemberStatement>('getMemberStatement', memberId);
export const bulkAddMembers = (list: Array<{ name: string; nid?: string; phone?: string; email?: string; monthly_due?: number; join_date?: string; designation?: string; opening_balance?: number; notes?: string }>) => call<number>('bulkAddMembers', list);

// Collections ----------------------------------------------------------------
export const getCollections = (month?: string, statusTab = 'All', startDate?: string, endDate?: string, search = '', sortBy = 'newest') =>
  call<{ records: CollectionRecord[]; stats: CollectionStats }>('getCollections', month, statusTab, startDate, endDate, search, sortBy);
/**
 * Two questions the program asks before it does something unusual, instead of doing it silently:
 *   "a payment for this member and month already exists: replace it?"   and   "this spends more than the cash on hand: record it anyway?"
 * The main process refuses with DUPLICATE: / OVERDRAFT: and the same call is repeated with replace / allow_overdraft once the user agrees.
 */
async function callConfirmed<T>(method: string, d: object): Promise<T> {
  try { return await call<T>(method, d); }
  catch (e: any) {
    const m = String(e?.message || '');
    const dup = m.startsWith('DUPLICATE: '), over = m.startsWith('OVERDRAFT: ');
    if (!dup && !over) throw e;
    const text = m.replace(/^(DUPLICATE|OVERDRAFT): /, '');
    const yes = window.confirm(dup ? `${text}\n\nReplace the earlier payment with this one? (The earlier amount stays in the activity log.)` : `${text}\n\nThe books will then show negative cash. Record it anyway?`);
    if (!yes) throw new Error(dup ? 'Nothing was changed: the earlier payment is kept.' : 'Nothing was recorded.');
    return call<T>(method, { ...d, ...(dup ? { replace: true } : { allow_overdraft: true }) });
  }
}
export const recordPayment = (d: {
  member_id: number; payment_month: string; payment_date: string; contribution_amount: number;
  late_fee: number; payment_method: string; trx_id?: string; note?: string;
}) => callConfirmed<number>('recordPayment', d);
export const deletePayment = (id: number) => call<void>('deletePayment', id);
export const suggestLateFee = (month: string, paymentDate?: string) => call<number>('suggestLateFee', month, paymentDate);

// Investments ----------------------------------------------------------------
export const getInvestments = (sortBy = 'newest', status = 'All', startDate?: string, endDate?: string, search = '') =>
  call<Investment[]>('getInvestments', sortBy, status, startDate, endDate, search);
export const addInvestment = (d: Partial<Investment>) => callConfirmed<number>('addInvestment', d);
export const updateInvestment = (id: number, d: Partial<Investment>) => call<void>('updateInvestment', id, d);
export const updateInvestmentValuation = (id: number, value: number) => call<void>('updateInvestmentValuation', id, value);
/** The Fines page: every late fee and loan penalty, the totals, who is late without a fine, who is overdue, and where the money sits. */
export const getFineRegister = (f: { start_date?: string; end_date?: string; member_id?: number | string; source?: string; search?: string; sort_by?: string } = {}) => call<FineRegister>('getFineRegister', f);
/** The books-balance proof: fund balance = what members are owed + the fund's own reserve. */
export const getFundBooks = () => call<FundBooks>('getFundBooks');
/** The history of committee reviews of one investment (newest first). */
export const getInvestmentReviews = (id: number) => call<InvestmentReview[]>('getInvestmentReviews', id);
/** After a committee meeting: record the decision and the notes; the review stops showing as due and the next one is scheduled. */
export const completeInvestmentReview = (d: { investment_id: number; meeting_date: string; decision: ReviewDecision; notes?: string; attendees?: string; new_value?: number; next_review_date?: string }) => call<number>('completeInvestmentReview', d);
export const deleteInvestment = (id: number) => call<void>('deleteInvestment', id);

// Expenses -------------------------------------------------------------------
export const getExpenses = (category = 'All', status = 'All', startDate?: string, endDate?: string, search = '', sortBy = 'newest') =>
  call<Expense[]>('getExpenses', category, status, startDate, endDate, search, sortBy);
export const addExpense = (d: Partial<Expense>) => callConfirmed<number>('addExpense', d);
export const updateExpense = (id: number, d: Partial<Expense>) => call<void>('updateExpense', id, d);
export const verifyExpenseReceipt = (id: number, receiptRef: string) => call<void>('verifyExpenseReceipt', id, receiptRef);
export const deleteExpense = (id: number) => call<void>('deleteExpense', id);

// Users & master data ----------------------------------------------------------
export const getUsers = () => call<AppUser[]>('getUsers');
export const getUserProfile = (id: number) => call<UserProfile>('getUserProfile', id);
export const addUser = (u: Omit<Partial<AppUser>, 'permissions'> & { permissions?: Partial<Record<ModuleKey, AccessLevel>> }) => call<number>('addUser', u);
/** Default, custom and effective module access of one user. */
export const getUserPermissions = (id: number) => call<UserAccess>('getUserPermissions', id);
export const getRoleDefaults = () => call<Record<string, Record<ModuleKey, AccessLevel>>>('getRoleDefaults');
/** iqbal_labs only. null = back to the role default. */
export const setUserPermissions = (id: number, perms: Partial<Record<ModuleKey, AccessLevel>> | null) => call<void>('setUserPermissions', id, perms);
export const updateUser = (id: number, u: Partial<AppUser>) => call<void>('updateUser', id, u);
export const deleteUser = (id: number) => call<void>('deleteUser', id);
export const getMasterData = (type?: MasterCategory['type'], activeOnly = false) => call<MasterCategory[]>('getMasterData', type, activeOnly);
export const addMasterItem = (d: Partial<MasterCategory>) => call<number>('addMasterItem', d);
export const updateMasterItem = (id: number, d: Partial<MasterCategory>) => call<void>('updateMasterItem', id, d);
export const deleteMasterItem = (id: number) => call<void>('deleteMasterItem', id);

// Analytics & reports -----------------------------------------------------------
export const getOverviewMetrics = (month?: string) => call<OverviewMetrics>('getOverviewMetrics', month);
export const getOverviewData = (month?: string) => call<OverviewData>('getOverviewData', month);
export const getTransactions = (startDate?: string, endDate?: string, type: 'All' | 'collection' | 'expense' | 'investment' = 'All') =>
  call<LedgerRow[]>('getTransactions', startDate, endDate, type);
export const getAuditLog = (limit = 200) => call<AuditEntry[]>('getAuditLog', limit);
export const getDynamicNotifications = () => call<AppNotification[]>('getDynamicNotifications');

/** Hijri date for a (Dhaka) ISO date from the online calendar service, or null when offline. */
export async function fetchHijriOnline(iso: string): Promise<{ day: number; month: number; year: number } | null> {
  try { const r = await bridge().hijriOnline(iso); return r.ok ? r.data : null; } catch { return null; }
}

// Backup & restore ---------------------------------------------------------------
export const getBackupLogs = () => call<BackupRecord[]>('getBackupLogs');
export const getAppInfo = () => unwrap(bridge().appInfo());
export const listSnapshots = () => unwrap(bridge().listSnapshots());
export const snapshotNow = () => unwrap(bridge().snapshotNow());
export const openBackupsFolder = () => unwrap(bridge().openBackupsFolder());
export const resetDatabase = (keepSetup = true) => call<void>('resetDatabase', keepSetup);
export const loadDemoData = () => call<void>('loadDemoData');

/** Encrypted backup: the PIN is required and is never stored. */
export async function performBackup(pin: string): Promise<{ success: boolean; canceled?: boolean; filePath?: string; error?: string }> {
  try {
    const r = await unwrap(bridge().backup(pin));
    return { success: !r.canceled, canceled: r.canceled, filePath: r.filePath };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

/** Picks a backup file. Encrypted files come back with needsPin; finish with restoreWithPin(). */
export async function performRestore(): Promise<{ success: boolean; canceled?: boolean; needsPin?: boolean; masterRecovery?: boolean; fileName?: string; safetySnapshot?: string; error?: string }> {
  try {
    const r = await unwrap(bridge().restore());
    return { success: !r.canceled && !r.needsPin, canceled: r.canceled, needsPin: r.needsPin, masterRecovery: r.masterRecovery, fileName: r.fileName, safetySnapshot: r.safetySnapshot };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function restoreWithPin(pin: string): Promise<{ success: boolean; fileName?: string; safetySnapshot?: string; error?: string }> {
  try {
    const r = await unwrap(bridge().restorePin(pin));
    return { success: true, fileName: r.fileName, safetySnapshot: r.safetySnapshot };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}
export async function restoreWithMaster(password: string, masterPin: string): Promise<{ success: boolean; fileName?: string; safetySnapshot?: string; error?: string }> {
  try {
    const r = await unwrap(bridge().restoreMaster(password, masterPin));
    return { success: true, fileName: r.fileName, safetySnapshot: r.safetySnapshot };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}
export const getMasterStatus = () => unwrap(bridge().masterStatus());
export const setupMasterRecovery = (password: string, masterPin: string) => unwrap(bridge().masterSetup(password, masterPin));
export const cancelPendingRestore = () => { void bridge().restoreCancel(); };

export async function restoreSnapshot(fileName: string) {
  try {
    const r = await unwrap(bridge().restoreSnapshot(fileName));
    return { success: true, fileName: r.fileName, safetySnapshot: r.safetySnapshot };
  } catch (e: any) {
    return { success: false, error: e.message as string };
  }
}

// Files ------------------------------------------------------------------------
/** Opens a native Save dialog and writes text (CSV gets a UTF-8 BOM for Excel). */
export async function saveTextFile(name: string, content: string, filters?: { name: string; extensions: string[] }[]) {
  return unwrap(bridge().saveText(name, content, filters));
}
export async function savePdf(name: string, landscape = false) {
  return unwrap(bridge().savePdf(name, landscape));
}

/** Builds RFC-4180 CSV. */
export function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map(r => r.map(esc).join(',')).join('\r\n');
}

/** Legacy helper kept for views that still filter client-side. */
export function matchesDateRange(dateStr: string | undefined | null, startDate?: string, endDate?: string): boolean {
  if (!startDate && !endDate) return true;
  if (!dateStr) return false;
  const d = String(dateStr).slice(0, 10);
  if (startDate && d < startDate) return false;
  if (endDate && d > endDate) return false;
  return true;
}

// Excel import / export (members + till-date payment history) -----------------------------
/** Native Save dialog → writes the bilingual .xlsx template and opens it in Excel. */
export const downloadImportTemplate = () => unwrap(bridge().importTemplate());
/** Native Open dialog → parses + validates; nothing is saved yet. */
export const pickImportFile = (opts: ImportOptions) => unwrap(bridge().importPick(opts));
/** Re-validate the picked file with different options (e.g. update existing members). */
export const previewImport = (token: string, opts: ImportOptions) => unwrap(bridge().importPreview(token, opts));
/** Imports all valid rows in one transaction (a PreImport snapshot is taken first). */
export const commitImport = (token: string, opts: ImportOptions) => unwrap(bridge().importCommit(token, opts));
export const exportMembersToExcel = () => unwrap(bridge().exportMembersXlsx());
/** Statement of one member (id) or of every member (null), as PDF or Excel. */
export const exportStatements = (memberId: number | null, format: 'pdf' | 'xlsx', lang?: string) => unwrap(bridge().exportStatements(memberId, format, lang));
/** Styled PDF / Excel of any list or report (see utils/exportDoc.ts). */
export const exportTable = (doc: unknown, format: 'pdf' | 'xlsx', fileName: string) => unwrap(bridge().exportTable(doc, format, fileName));
import type { ModuleKey, AccessLevel } from '../utils/access';
export const exportVoucher = (v: unknown) => unwrap(bridge().exportVoucher(v));
/** Loan consent & guarantee paper as a PDF (Save dialog, then opens it). */
export const exportConsentPaper = (v: unknown) => unwrap(bridge().exportConsentPaper(v));
/** Pick the signed paper (PDF/JPG/PNG) and attach it to a loan draft ('application') or a loan. */
export const uploadLoanConsent = (kind: 'application' | 'loan', id: number) => unwrap(bridge().uploadLoanConsent(kind, id));
export const openLoanConsent = (kind: 'application' | 'loan', id: number) => unwrap(bridge().openLoanConsent(kind, id));
// Sign-in & health --------------------------------------------------------------------------
export const login = (username: string, password: string) => call<SessionInfo>('login', username, password);
export const logout = () => call<void>('logout');
export const getSession = () => call<SessionInfo | null>('getSession');
export const changeOwnPassword = (current: string, next: string) => call<void>('changeOwnPassword', current, next);
/** Admin only; not allowed for the protected iqbal_labs account. */
export const setUserPassword = (userId: number, next: string) => call<void>('setUserPassword', userId, next);
export const checkAccountingHealth = () => call<HealthReport>('checkAccountingHealth');
// Investment returns & member settlements ---------------------------------------
export const getInvestmentReturns = (investmentId?: number, startDate?: string, endDate?: string) =>
  call<InvestmentReturn[]>('getInvestmentReturns', investmentId, startDate, endDate);
export const getReturnsSummary = () => call<ReturnsSummary>('getReturnsSummary');
export const addInvestmentReturn = (d: { investment_id: number; entry_type: 'Profit' | 'Loss'; amount: number; entry_date: string; payment_method?: string; reference?: string; note?: string }) =>
  call<number>('addInvestmentReturn', d);
export const deleteInvestmentReturn = (id: number) => call<void>('deleteInvestmentReturn', id);
export const previewMemberSettlement = (memberId: number, date?: string) => call<SettlementPreview>('previewMemberSettlement', memberId, date);
export const settleMember = (d: { member_id: number; settlement_date: string; payment_method: string; profit_share?: number; trx_id?: string; note?: string }) =>
  call<number>('settleMember', d);
export const getMemberSettlements = () => call<MemberSettlement[]>('getMemberSettlements');
export const cancelSettlement = (memberId: number) => call<void>('cancelSettlement', memberId);

// Personal loans ------------------------------------------------------------------------------
/** status: All | Open | Overdue | Running | Closed | Written off */
export const getLoans = (sortBy = 'newest', status = 'All', startDate?: string, endDate?: string, search = '', memberId?: number) =>
  call<Loan[]>('getLoans', sortBy, status, startDate, endDate, search, memberId);
export const getLoan = (id: number) => call<LoanDetail>('getLoan', id);
export const getLoanSummary = () => call<LoanSummary>('getLoanSummary');
/** Live schedule + totals + other terms + policy warnings. Never rejects for bad input: check `valid`. */
export const previewLoan = (d: Partial<LoanInput>) => call<LoanPreview>('previewLoan', d);
export const addLoan = (d: LoanInput) => call<number>('addLoan', d);
// Loan drafts: prepared and printed, but no money moves until the signed consent paper is uploaded
export const getLoanApplications = (search = '', memberId?: number, startDate?: string, endDate?: string) => call<LoanApplication[]>('getLoanApplications', search, memberId, startDate, endDate);
export const getLoanApplication = (id: number) => call<LoanApplicationDetail>('getLoanApplication', id);
export const createLoanApplication = (d: LoanInput) => call<number>('createLoanApplication', d);
export const updateLoanApplication = (id: number, d: LoanInput) => call<{ consentRemoved: boolean }>('updateLoanApplication', id, d);
export const deleteLoanApplication = (id: number) => call<void>('deleteLoanApplication', id);
/** Disburses the draft (needs the signed paper unless the policy switched that off). Returns the new loan id. */
export const activateLoanApplication = (d: { id: number; disbursed_date: string }) => call<number>('activateLoanApplication', d);
/** Same rules as saving: tells the form whether the guarantor details are complete and valid. */
export const previewGuarantor = (d: Partial<LoanInput> & { member_id?: number }) => call<GuarantorCheck>('previewGuarantor', d);
export const updateLoan = (id: number, d: { purpose?: string; notes?: string; reference?: string }) => call<void>('updateLoan', id, d);
export const deleteLoan = (id: number, reason: string) => call<void>('deleteLoan', id, reason);
export const previewLoanRepayment = (loanId: number, paidDate?: string, amount?: number | string, kind?: 'Installment' | 'Closure', interest?: number | string) =>
  call<LoanRepaymentQuote>('previewLoanRepayment', loanId, paidDate, amount, kind, interest);
export const recordLoanRepayment = (d: { loan_id: number; paid_date: string; kind?: 'Installment' | 'Closure'; amount?: number; interest?: number; penalty?: number; payment_method: string; trx_id?: string; note?: string }) =>
  call<number>('recordLoanRepayment', d);
export const deleteLoanRepayment = (id: number, reason: string) => call<void>('deleteLoanRepayment', id, reason);
/** Admin only. */
export const writeOffLoan = (d: { loan_id: number; date: string; reason: string }) => call<void>('writeOffLoan', d);
export const cancelLoanWriteOff = (loanId: number) => call<void>('cancelLoanWriteOff', loanId);

// Software licence ----------------------------------------------------------------------------
const lic = <T = any>(method: string, ...args: unknown[]) => unwrap<T>(bridge().licenseCall(method, args));
/** Works before sign-in: the lock screen and the expiry notice use it. */
export const licenseStatus = () => lic<LicenseView>('status');
export const licenseActivate = (pin: string, username?: string) => lic<LicenseView>('activate', pin, username);
export const licenseCheck = () => lic<LicenseView>('check');
/** A user signing in for the first time under a customer licence is counted against its user limit (online, no PIN). */
export const licenseRegisterUser = (username: string) => lic<LicenseView>('register', username);
/** live progress of a Google sync, backup or restore (events from the main process) */
export const onGoogleProgress = (cb: (p: GoogleProgress) => void): (() => void) => (window.electronAPI?.onGoogleProgress ? window.electronAPI.onGoogleProgress(cb) : () => undefined);
export const onLicenseChanged = (cb: () => void): (() => void) => (window.electronAPI?.onLicenseChanged ? window.electronAPI.onLicenseChanged(cb) : () => undefined);
/** iqbal_labs only: the License Control panel. */
export const licenseAdminState = () => lic<LicenseAdminState>('adminState');
export const licenseAdminSignIn = (email: string, password: string) => lic<string>('adminSignIn', email, password);
export const licenseAdminSignOut = () => lic<boolean>('adminSignOut');
export const licenseAdminList = () => lic<LicenseRecord[]>('adminList');
export const licenseAdminPayments = (id?: string) => lic<LicensePayment[]>('adminPayments', id);
export const licenseAdminCreate = (d: { customer: string; username?: string; contact?: string; notes?: string; monthly_fee?: number; message?: string; months?: number; days?: number; max_devices?: number; max_users?: number | null; restrict_users?: boolean; users?: string[] }) => lic<LicenseRecord>('adminCreate', d);
export const licenseAdminUpdate = (id: string, patch: Partial<Pick<LicenseRecord, 'customer' | 'username' | 'contact' | 'notes' | 'monthly_fee' | 'message' | 'status' | 'max_devices' | 'max_users' | 'restrict_users'>>) => lic<LicenseRecord>('adminUpdate', id, patch);
export const licenseAdminResetDevice = (id: string) => lic<LicenseRecord>('adminResetDevice', id);
export const licenseAdminExtend = (id: string, o: { months: number; days?: number; amount: number; method?: string; note?: string; paidOn?: string }) => lic<LicenseRecord>('adminExtend', id, o);
export const licenseAdminRemove = (id: string) => lic<boolean>('adminRemove', id);
export const licenseAdminRemoveDevice = (id: string) => lic<boolean>('adminRemoveDevice', id);
export const licenseAdminRemoveUser = (id: string) => lic<boolean>('adminRemoveUser', id);
/** Put a username on a customer's allowlist. */
/** iqbal_labs only: Shopno Bilash Ekota Shongho (the free Basic app) on/off switch and users. */
export const ekotaState = () => lic<EkotaState>('ekotaState');
export const ekotaSetDisabled = (disabled: boolean, message: string) => lic<boolean>('ekotaSetDisabled', disabled, message);
export const ekotaSetActive = (username: string, active: boolean) => lic<boolean>('ekotaSetActive', username, active);
export const licenseAdminAddUser = (licenseId: string, username: string, note?: string) => lic<LicenseUser>('adminAddUser', licenseId, username, note);

// Google account sync & Drive backup -----------------------------------------------------------
const google = <T = any>(method: string, ...args: unknown[]) => unwrap<T>(bridge().googleCall(method, args));
export const googleStatus = () => google<GoogleStatus>('status');
/** Super User: paste the Desktop-app OAuth client of the Google Cloud project. */
export const googleSaveConfig = (clientId: string, clientSecret: string) => google<boolean>('saveConfig', { clientId, clientSecret });
export const googleClearConfig = () => google<boolean>('clearConfig');
/** Opens the Google sign-in page in the browser and waits for it to finish. */
export const googleConnect = () => google<{ email: string; name: string; picture: string; sync?: SyncResult | null; syncError?: string | null }>('connect');
export const googleDisconnect = () => google<boolean>('disconnect');
/** Looks at Google Drive (changes nothing): is there newer data? */
export const googleCheck = () => google<RemoteCheck>('check');
/** Two-way sync. resolve = which side to keep when both changed; pin = the sync PIN of an encrypted cloud copy. */
export const googleSync = (opts?: { resolve?: 'local' | 'remote' | 'merge'; pin?: string }) => google<SyncResult>('sync', opts || {});
export const googleSetAuto = (on: boolean) => google<boolean>('setAuto', on);
export const googleSetPremium = (on: boolean) => google<boolean>('setPremium', on);
export const googleSetEncryption = (enabled: boolean, pin?: string) => google<boolean>('setEncryption', enabled, pin);
export const driveBackups = () => google<DriveBackupItem[]>('driveList');
export const driveBackupNow = (pin: string) => google<{ name: string; size: number }>('driveBackup', pin);
/** Encrypted backups answer with needsPin: finish with restoreWithPin(pin). */
export const driveRestore = (id: string) => google<{ canceled?: boolean; needsPin?: boolean; fileName?: string; masterRecovery?: boolean; safetySnapshot?: string }>('driveRestore', id);
export const driveDelete = (id: string) => google<boolean>('driveDelete', id);
