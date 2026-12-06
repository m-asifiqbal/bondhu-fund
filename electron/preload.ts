import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from '../shared/api';

const call = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args);

const api: Api = {
  snapshot: () => call('app:snapshot'),
  saveMember: m => call('member:save', m),
  deleteMember: id => call('member:delete', id),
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
