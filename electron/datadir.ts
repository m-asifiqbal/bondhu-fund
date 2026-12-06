/**
 * Where the portable copy keeps its data: "EkotaShongho-Data" next to the .exe.
 * Earlier versions called the folder "BondhuFundBasic-Data". If only that old folder exists it is renamed (one atomic step, same disk),
 * so nobody's data is lost or duplicated. If the rename is refused (a locked file, a read-only disk) the old folder simply keeps being used.
 * No Electron imports, so it is unit-tested.
 */
import * as fs from 'fs';
import * as path from 'path';

export const PORTABLE_DIR = 'EkotaShongho-Data';
export const LEGACY_PORTABLE_DIR = 'BondhuFundBasic-Data';

export function portableDataDir(exeDir: string): string {
  const next = path.join(exeDir, PORTABLE_DIR);
  const old = path.join(exeDir, LEGACY_PORTABLE_DIR);
  if (!fs.existsSync(next) && fs.existsSync(old)) {
    try { fs.renameSync(old, next); } catch { return old; }
  }
  return next;
}
