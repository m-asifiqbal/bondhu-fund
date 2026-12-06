import { app, BrowserWindow, dialog, ipcMain, Menu, net, powerMonitor, session, shell } from 'electron';
import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import { Store, StoreError } from './store';
import { portableDataDir } from './datadir';
import { AuthClient, NetworkError, SetupError } from './auth';
import { SessionManager } from './session';
import type { AdminState } from '../shared/auth';
import type { EntryInput, ExpenseInput, MemberInput, RemoveMode, Result, Settings, Snapshot } from '../shared/types';
import { todayISO } from '../shared/accounting';

// Visible name: the society's own. DATA_NAME is only the hidden folder under %APPDATA% (kept so existing data and settings are never orphaned).
const TITLE = 'স্বপ্ন বিলাস একতা সংঘ';
const DATA_NAME = 'Bondhu Fund Basic';
const isDev = !app.isPackaged && process.env.NODE_ENV === 'development';

// Own name and own folders: this edition never reads or writes the data of the full Bondhu Fund app.
app.setName('Shopno Bilash Ekota Shongho');
app.commandLine.appendSwitch('lang', 'en-GB');   // dd/mm/yyyy in date fields
app.setPath('userData', path.join(app.getPath('appData'), DATA_NAME));
// Software rendering: a forms-and-tables app must never be left without a window by a faulty graphics driver.
if (process.env.BF_ALLOW_GPU !== '1') app.disableHardwareAcceleration();

let win: BrowserWindow | null = null;
let store: Store;
let portable = false;

// ---- sign-in ---------------------------------------------------------------------------------------------------------------
// The Supabase address and PUBLISHABLE key are compiled in by scripts/bundle-electron.js (from config/supabase.json). In an installed
// app nothing in the environment can point sign-in at another server; only a development run may (for tests).
/** Timing overrides for automated tests. Honoured only when running from source: an installed app always uses the real values. */
function devNumber(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return !app.isPackaged && Number.isFinite(n) && n > 0 ? n : fallback;
}
const built = { url: process.env.BF_SUPABASE_URL_BUILT || '', key: process.env.BF_SUPABASE_KEY_BUILT || '' };
const authCfg = !app.isPackaged && process.env.BFB_AUTH_URL ? { url: process.env.BFB_AUTH_URL, key: process.env.BFB_AUTH_KEY || '' } : built;
const authClient = new AuthClient(authCfg, (url, init) => net.fetch(url, init as any) as any);   // Chromium's network stack: honours the PC's proxy settings
/** The session lives only in memory: closing the app always means signing in again. */
const auth = new SessionManager(
  authClient,
  { wall: () => Date.now(), mono: () => Number(process.hrtime.bigint() / 1_000_000n) },
  `${os.hostname()} · Basic ${app.getVersion()}`,
  reason => { try { win?.webContents.send('auth:ended', reason); } catch { /* window is closing */ } },
  devNumber('BFB_SESSION_SECONDS', 12 * 60 * 60) * 1000,
);

function log(msg: string) {
  try {
    const f = path.join(app.getPath('userData'), 'startup.log');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    try { if (fs.statSync(f).size > 100_000) fs.writeFileSync(f, ''); } catch { /* new file */ }
    fs.appendFileSync(f, `${new Date().toISOString()}  ${msg}\n`);
  } catch { /* logging must never break the app */ }
}
process.on('uncaughtException', err => {
  log('uncaughtException: ' + (err?.stack || err));
  try { dialog.showErrorBox(TITLE, String(err?.stack || err)); } catch { /* ignore */ }
});

/**
 * Where the data lives.
 *  - Portable .exe: in "EkotaShongho-Data" next to the .exe (an older "BondhuFundBasic-Data" folder is renamed), so the whole app can be carried on a USB stick.
 *    (If that folder cannot be written, e.g. the .exe sits in a protected folder, it falls back to the user profile.)
 *  - Anything else: %APPDATA%\Bondhu Fund Basic\data.
 */
function pickDataDir(): string {
  const forced = process.env.BF_DATA_DIR;
  if (forced) return forced;
  const exeDir = process.env.PORTABLE_EXECUTABLE_DIR;
  if (app.isPackaged && exeDir) {
    const dir = portableDataDir(exeDir);
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, '.write-test');
      fs.writeFileSync(probe, 'x');
      fs.unlinkSync(probe);
      portable = true;
      return dir;
    } catch (e) { log('portable folder not writable, using profile: ' + e); }
  }
  return path.join(app.getPath('appData'), DATA_NAME, 'data');
}

function snapshot(): Snapshot {
  return {
    members: store.db.members,
    entries: store.db.entries,
    expenses: store.db.expenses,
    waivers: store.db.waivers,
    settings: store.db.settings,
    dataDir: store.dataDir,
    backupsDir: store.backupsDir,
    portable,
    version: app.getVersion(),
  };
}

/** Runs a handler and always answers with a Result. Known problems become short codes the screens translate. */
type Gate = 'user' | 'admin' | 'open';
function handle<A extends unknown[], T>(channel: string, fn: (...args: A) => T | Promise<T>, gate: Gate = 'user') {
  ipcMain.handle(channel, async (_e, ...args): Promise<Result<T>> => {
    // Nothing about the data is answered without a signed-in session, whatever the screen asks.
    if (gate !== 'open') {
      const who = auth.user();
      if (!who) return { ok: false, error: 'not_signed_in' };
      if (gate === 'admin' && who.role !== 'admin') return { ok: false, error: 'forbidden' };
    }
    try {
      return { ok: true, value: await fn(...(args as A)) };
    } catch (err) {
      if (err instanceof StoreError) return { ok: false, error: err.code };
      if (err instanceof NetworkError) return { ok: false, error: 'offline' };
      if (err instanceof SetupError) return { ok: false, error: 'not_set_up' };
      log(`${channel} failed: ${(err as Error)?.stack || err}`);
      return { ok: false, error: 'unexpected' };
    }
  });
}

const safeName = (n: unknown, fallback: string) => path.basename(String(n || fallback)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || fallback;

function registerIpc() {
  ipcMain.handle('auth:state', () => ({ ok: true, value: auth.state() }));
  ipcMain.handle('auth:login', (_e, who: unknown, password: unknown) => auth.login(String(who ?? ''), String(password ?? '')));
  ipcMain.handle('auth:logout', async () => { await auth.logout(); return { ok: true, value: true }; });
  const adminCall = async (r: Promise<any>) => { const x = await r; if (!x || x.ok !== true) throw new StoreError(String(x?.error || 'unexpected')); return x; };
  handle('admin:state', async (): Promise<AdminState> => {
    const x = await adminCall(authClient.adminState(auth.token()!));
    return { disabled: !!x.disabled, message: String(x.message ?? ''), users: Array.isArray(x.users) ? x.users : [] };
  }, 'admin');
  handle('admin:setActive', async (username: string, active: boolean) => { await adminCall(authClient.adminSetActive(auth.token()!, String(username), !!active)); return true as const; }, 'admin');
  handle('admin:setDisabled', async (disabled: boolean, message: string) => { await adminCall(authClient.adminSetDisabled(auth.token()!, !!disabled, String(message ?? ''))); return true as const; }, 'admin');

  handle('app:snapshot', () => snapshot());

  handle('member:save', (m: MemberInput) => { store.saveMember(m); return snapshot(); });
  handle('member:delete', (id: number) => { store.deleteMember(id); return snapshot(); });
  handle('data:wipe', () => { store.deleteAllData(); return snapshot(); });
  handle('member:remove', (id: number, mode: RemoveMode, refund?: number) => { store.removeMember(id, mode, refund); return snapshot(); });
  handle('entry:save', (e: EntryInput) => { store.saveEntry(e); return snapshot(); });
  handle('entry:delete', (id: number) => { store.deleteEntry(id); return snapshot(); });
  handle('expense:save', (e: ExpenseInput) => { store.saveExpense(e); return snapshot(); });
  handle('expense:delete', (id: number) => { store.deleteExpense(id); return snapshot(); });
  handle('fine:waive', (memberId: number, month: string) => { store.waiveFine(memberId, String(month)); return snapshot(); });
  handle('fine:unwaive', (memberId: number, month: string) => { store.unwaiveFine(memberId, String(month)); return snapshot(); });
  handle('settings:save', (s: Settings) => { store.saveSettings(s); return snapshot(); });

  handle('backup:list', () => store.listBackups());
  handle('backup:now', () => { store.backupNow('Manual'); return store.listBackups(); });
  handle('backup:saveCopy', async () => {
    const r = await dialog.showSaveDialog(win!, {
      title: TITLE,
      defaultPath: path.join(app.getPath('documents'), `Backup_${todayISO()}.json`),
      filters: [{ name: 'Backup', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return { saved: false };
    store.exportTo(r.filePath);
    return { saved: true, path: r.filePath };
  });
  handle('backup:restoreFile', async () => {
    const r = await dialog.showOpenDialog(win!, { title: TITLE, properties: ['openFile'], filters: [{ name: 'Backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    store.restoreFrom(r.filePaths[0]);
    return snapshot();
  });
  handle('backup:restore', (fileName: string) => { store.restoreBackup(String(fileName)); return snapshot(); });
  handle('backup:openFolder', async () => { await shell.openPath(store.backupsDir); return true as const; });

  handle('export:csv', async (defaultName: string, content: string) => {
    const r = await dialog.showSaveDialog(win!, {
      title: TITLE,
      defaultPath: path.join(app.getPath('documents'), safeName(defaultName, 'export.csv')),
      filters: [{ name: 'CSV (Excel)', extensions: ['csv'] }],
    });
    if (r.canceled || !r.filePath) return { saved: false };
    fs.writeFileSync(r.filePath, '﻿' + String(content), 'utf8');   // BOM so Excel reads Bangla correctly
    return { saved: true };
  });
  handle('export:pdf', async (defaultName: string) => {
    const r = await dialog.showSaveDialog(win!, {
      title: TITLE,
      defaultPath: path.join(app.getPath('documents'), safeName(defaultName, 'report.pdf')),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (r.canceled || !r.filePath) return { saved: false };
    const pdf = await win!.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
    fs.writeFileSync(r.filePath, pdf);
    return { saved: true };
  });
  handle('export:print', () => new Promise<true>((resolve, reject) => {
    win!.webContents.print({ printBackground: true }, (success, reason) => (success || /cancel/i.test(reason || '') ? resolve(true) : reject(new Error(reason))));
  }));
}

function createWindow() {
  const icon = path.join(__dirname, '../build/icon.ico');
  win = new BrowserWindow({
    width: 1180, height: 760, minWidth: 1000, minHeight: 600,
    title: TITLE,
    backgroundColor: '#f4f7f6',
    show: false,
    icon: fs.existsSync(icon) ? icon : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => { win = null; });

  // The app is one local page: no pop-up windows and no navigating away from it.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://') && !url.startsWith('http://localhost:5173')) e.preventDefault(); });
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

  if (!isDev) Menu.setApplicationMenu(null);
  if (isDev) void win.loadURL('http://localhost:5173');
  else void win.loadFile(path.join(__dirname, '../dist/index.html'));
}

async function start() {
  const dataDir = pickDataDir();
  store = new Store(dataDir, path.join(dataDir, 'Backups'));   // backups sit beside the data, so they travel with a portable copy
  const r = store.load();
  if (r.status === 'recovered') {
    dialog.showMessageBoxSync({
      type: 'warning', title: TITLE,
      message: `The data file was damaged, so the newest backup (${r.from}) was loaded instead.\nThe damaged file was kept as ${r.setAside}.\n\nডেটা ফাইলটি নষ্ট ছিল, তাই সর্বশেষ ব্যাকআপ (${r.from}) চালু করা হয়েছে।`,
    });
  } else if (r.status === 'empty') {
    dialog.showMessageBoxSync({
      type: 'error', title: TITLE,
      message: `The data file was damaged and no backup could be read. The damaged file was kept as ${r.setAside} in:\n${store.dataDir}\n\nডেটা ফাইলটি নষ্ট এবং কোনো ব্যাকআপ পাওয়া যায়নি।`,
    });
  }
  store.ensureDailyBackup();
  registerIpc();
  createWindow();
  // 12-hour limit (every 15 seconds, works offline) and the online check for deactivation / kill switch (every minute, and on waking from sleep)
  setInterval(() => { auth.expireIfDue(); }, devNumber('BFB_TICK_MS', 15_000));
  setInterval(() => { void auth.check(); }, devNumber('BFB_CHECK_MS', 60_000));
  powerMonitor.on('resume', () => { if (!auth.expireIfDue()) void auth.check(); });
  app.on('before-quit', () => { void auth.logout(); });
}

// Two copies writing the same data file would overwrite each other's changes.
if (!app.requestSingleInstanceLock()) {
  app.whenReady().then(() => {
    dialog.showErrorBox(TITLE, 'The app is already open.\nঅ্যাপটি ইতিমধ্যে চালু আছে।');
    app.quit();
  });
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start).catch(err => {
    log('start failed: ' + (err?.stack || err));
    dialog.showErrorBox(TITLE, String(err?.stack || err));
    app.exit(1);
  });
  app.on('window-all-closed', () => app.quit());
}
