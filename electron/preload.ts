import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from '../shared/api';

const call = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args);
import type { Result } from '../shared/types';
import type { AuthState, AdminState } from '../shared/auth';

const api: Api = {
  authState: () => call('auth:state') as Promise<Result<AuthState>>,
  signIn: (login, password) => call('auth:login', login, password) as Promise<Result<AuthState>>,
  signOut: () => call('auth:logout') as Promise<Result<true>>,
  adminState: () => call('admin:state') as Promise<Result<AdminState>>,
  adminSetActive: (username, active) => call('admin:setActive', username, active),
  adminSetDisabled: (disabled, message) => call('admin:setDisabled', disabled, message),
  onAuthEnded: cb => {
    const h = (_e: unknown, reason: string) => cb(String(reason));
    ipcRenderer.on('auth:ended', h);
    return () => { ipcRenderer.removeListener('auth:ended', h); };
  },

  snapshot: () => call('app:snapshot'),
  saveMember: m => call('member:save', m),
  deleteMember: id => call('member:delete', id),
  removeMember: (id, mode, refund) => call('member:remove', id, mode, refund),
  wipeAllData: () => call('data:wipe'),
  saveEntry: e => call('entry:save', e),
  deleteEntry: id => call('entry:delete', id),
  saveExpense: e => call('expense:save', e),
  deleteExpense: id => call('expense:delete', id),
  waiveFine: (memberId, month) => call('fine:waive', memberId, month),
  unwaiveFine: (memberId, month) => call('fine:unwaive', memberId, month),
  saveSettings: s => call('settings:save', s),

  listBackups: () => call('backup:list'),
  backupNow: () => call('backup:now'),
  saveBackupCopy: () => call('backup:saveCopy'),
  restoreFromFile: () => call('backup:restoreFile'),
  restoreBackup: fileName => call('backup:restore', fileName),
  openBackupFolder: () => call('backup:openFolder'),

  saveCsv: (defaultName, content) => call('export:csv', defaultName, content),
  savePdf: defaultName => call('export:pdf', defaultName),
  print: () => call('export:print'),
};

contextBridge.exposeInMainWorld('api', api);
