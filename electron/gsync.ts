/**
 * Google Drive sync engine (main process, no Electron or database imports — everything arrives through ports, so it is fully tested).
 *
 * WHAT IS SYNCED   the whole database as one snapshot, plus the signed consent-paper files it refers to.
 * HOW IT STAYS SAFE   every snapshot has a revision number. Each computer remembers the revision it last synced and whether it has changed data
 *                     since. Then:
 *   • cloud unchanged since my last sync, I changed things  → PUSH my data (new revision)
 *   • cloud is newer, I changed nothing (new computer, or a second PC) → PULL: replace my data with the cloud's
 *   • cloud is newer AND I changed things (two PCs edited separately)  → CONFLICT: nothing is overwritten until the user chooses
 *     which side to keep; the other side is never lost (a local safety copy is made first; older cloud snapshots stay in Drive)
 * Layout in the hidden Drive folder:
 *   bondhu-sync-head.json          which snapshot is current (revision, time, device, counts, documents)
 *   bondhu-snap-<rev>-<dev>.bfsnap the snapshot (gzip, or encrypted with the sync PIN when that is switched on)
 *   bondhu-doc-<sha256>            a signed consent paper
 *   bondhu-backup-<stamp>.bfbak    manual Drive backups (the app's normal PIN-encrypted backup file)
 */
import * as zlib from 'zlib';
import * as crypto from 'crypto';
import { DriveApi, DriveFile, failure } from './google';

export const HEAD_NAME = 'bondhu-sync-head.json';
export const SNAP_PREFIX = 'bondhu-snap-';
export const DOC_PREFIX = 'bondhu-doc-';
export const BACKUP_PREFIX = 'bondhu-backup-';
/** Only the newest 10 are kept in Google Drive (synced copies and backup files, each counted separately); the oldest is deleted when an 11th is saved. */
export const KEEP_SNAPSHOTS = 10;
export const KEEP_BACKUPS = 10;
/** A sync or backup that fails (no connection, a Google hiccup) is tried again automatically after this long, up to RETRY_MAX more times. */
export const RETRY_DELAY_MS = 10_000;
export const RETRY_MAX = 5;
export interface RetryPolicy { delayMs: number; max: number; sleep?: (ms: number) => Promise<void> }
/**
 * Google sync and Drive backup are a PREMIUM feature. Only the iqbal_labs account switches them on (or off) for a computer; while off, every Google
 * operation except these is refused for everybody, and the background sync does not run. The per-user permissions (Users & Roles → Access) still apply on top.
 */
export const PREMIUM_FREE_OPS = new Set(['status', 'setPremium', 'disconnect']);
export const PREMIUM_MESSAGE = 'Google sync and Drive backup are a premium feature that is not switched on for this computer. Ask the software provider (iqbal_labs) to enable it.';
export const premiumGate = (on: boolean, method: string): string | null => (on || PREMIUM_FREE_OPS.has(method) ? null : PREMIUM_MESSAGE);

/** Worth trying again: no connection, or Google did not accept the request this time. Not worth it: expired sign-in, full Drive, not signed in, cancelled. */
export const isTransient = (e: unknown): boolean => { const k = (e as { kind?: string } | null)?.kind; return k === 'offline' || k === 'unknown'; };   // by kind, not by class, so it holds however the code is bundled

/** Records that real data changed on this computer. Works whether or not Google is connected, so edits made while disconnected are never missed. */
export function markDirtyIn(store: { load(): SyncState; save(s: SyncState): void }) {
  const s = store.load();
  if (!s.dirty) { s.dirty = true; s.dirtyAt = new Date().toISOString(); store.save(s); }
}

export interface SyncState {
  deviceId: string; deviceName: string; account: string | null;
  lastRev: number; lastHash: string; lastSyncAt: string | null;
  dirty: boolean; dirtyAt: string | null;
  auto: boolean; encrypt: boolean; lastResult: string | null;
}
export interface StateStore { load(): SyncState; save(s: SyncState): void }
export interface SecretVault { get(k: string): string | null; set(k: string, v: string): void; delete(k: string): void }
export interface CryptoPort { isEncrypted(b: Buffer): boolean; encrypt(plain: Buffer, pin: string): Buffer; decrypt(blob: Buffer, pin: string): Buffer; validatePin(pin: string): string }
export interface LocalDoc { name: string; sha256: string; size: number; read(): Buffer }
export interface LocalPort {
  exportBytes(): Buffer;
  replaceWith(bytes: Buffer): void;
  hasData(): boolean;
  counts(): Record<string, number>;
  /** a copy of the current data kept on this computer before it is replaced */
  safetySnapshot(label: string): void;
  docs(): LocalDoc[];
  hasDoc(name: string): boolean;
  saveDoc(name: string, bytes: Buffer): void;
  /** after a pull: point document paths at this computer and check the signed-in user still exists */
  afterPull(): void;
  /** the records on this computer, read before they are replaced (for "combine") */
  exportRecords(): unknown;
  /** adds those records to the data now loaded, without duplicating anything; says what was added */
  mergeRecords(records: unknown): MergeReportLike;
  /** the counts of a snapshot that is not open (null = unreadable); used to look for an earlier copy that still has data */
  countsOfBytes(bytes: Buffer): Record<string, number> | null;
}
/** What a combine added (the same shape the database returns). */
export interface MergeReportLike {
  members: number; payments: number; expenses: number; investments: number; returns: number; kept: number; skipped: string[];
  others: { loans: number; drafts: number; settlements: number };
}
/** Is there real fund data in these counts? (the users alone are not data) */
export const dataIn = (c?: Record<string, number> | null) => !!c && ['members', 'collections', 'expenses', 'investments', 'loans', 'drafts'].some(k => (c[k] || 0) > 0);

/** What the screen shows while a sync, a backup or a restore runs. */
export interface SyncProgress {
  flow: 'sync' | 'backup' | 'restore';
  /** check · compare · prepare · upload · finish · cleanup · download · verify · papers · restore · merge · retry · done · error */
  stage: string;
  /** overall progress, 0 to 100 */
  pct: number;
  detail?: string;
  retry?: { attempt: number; of: number; secondsLeft: number };
  done?: boolean; error?: string;
}

export interface Head {
  format: 1; revision: number; snapshotId: string; snapshotName: string; snapshotSha: string; encrypted: boolean; size: number;
  at: string; deviceId: string; deviceName: string; counts: Record<string, number>;
  docs: Array<{ name: string; sha256: string; size: number; id: string }>;
}

export type SyncStatus = 'up-to-date' | 'pushed' | 'pulled' | 'merged' | 'conflict' | 'needs-pin' | 'nothing' | 'wrong-pin';
export interface SyncResult {
  status: SyncStatus; message: string; revision?: number;
  /** the data on this computer was replaced: the screen must reload */
  replaced?: boolean;
  /** an earlier Google Drive copy was restored because the newest one was empty (ISO time it was saved) */
  restoredFrom?: string;
  /** what "combine" added to the restored copy */
  merge?: MergeReportLike;
  conflict?: { local: { dirtyAt: string | null; counts: Record<string, number> }; remote: { at: string; deviceName: string; revision: number; counts: Record<string, number> } };
}

const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');
const nowIso = () => new Date().toISOString();

export class SyncEngine {
  private busy = false;
  constructor(
    private drive: DriveApi, private local: LocalPort, private store: StateStore, private vault: SecretVault, private cx: CryptoPort,
    private account: () => string | null,
    private retry: RetryPolicy = { delayMs: RETRY_DELAY_MS, max: RETRY_MAX },
    private progress?: (p: SyncProgress) => void,
  ) {}

  // ---- progress (shown on the screen while it works) -----------------------------------------------------------------
  private flow: SyncProgress['flow'] = 'sync';
  private lastPct = 0;
  private lastEmit = 0;
  private lastStage = '';
  /** Tell the screen where we are. Download updates are thinned out so the window is not flooded. */
  report(stage: string, pct: number, detail?: string, extra: Partial<SyncProgress> = {}) {
    if (!this.progress) return;
    const now = Date.now();
    if (stage === 'download' && this.lastStage === 'download' && !extra.done && now - this.lastEmit < 90) return;      // thin out the stream of download updates, never the first one
    this.lastEmit = now; this.lastStage = stage; this.lastPct = Math.max(0, Math.min(100, Math.round(pct)));
    try { this.progress({ flow: this.flow, stage, pct: this.lastPct, detail, ...extra }); } catch { /* the screen must never break a sync */ }
  }
  /** Run a piece of work as a sync, a backup or a restore, and announce its start and end. */
  private async tracked<T>(flow: SyncProgress['flow'], fn: () => Promise<T>, first = 'check'): Promise<T> {
    this.flow = flow; this.lastPct = 0; this.report(first, 2);
    try { const r = await fn(); this.report('done', 100, undefined, { done: true }); return r; }
    catch (e: any) { this.report('error', this.lastPct, undefined, { done: true, error: String(e?.message || 'It did not finish.') }); throw e; }
  }
  private mb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  /** Run one attempt after another: a transient failure waits retry.delayMs and tries again (the screen counts down), anything else stops at once. */
  private async withRetry<T>(what: string, fn: () => Promise<T>): Promise<T> {
    const sleep = this.retry.sleep || ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
    for (let attempt = 0; ; attempt++) {
      try { return await fn(); }
      catch (e: any) {
        const msg = String(e?.message || `${what} failed`);
        if (!isTransient(e) || attempt >= this.retry.max) { this.patch({ lastResult: `failed: ${msg}` }); throw e; }
        this.patch({ lastResult: `retrying: ${msg} Trying again in ${Math.round(this.retry.delayMs / 1000)} seconds (${attempt + 1} of ${this.retry.max}).` });
        const secs = Math.round(this.retry.delayMs / 1000);
        if (!this.retry.sleep && secs >= 2) {
          for (let left = secs; left > 0; left--) { this.report('retry', this.lastPct, msg, { retry: { attempt: attempt + 1, of: this.retry.max, secondsLeft: left } }); await sleep(1000); }
        } else { this.report('retry', this.lastPct, msg, { retry: { attempt: attempt + 1, of: this.retry.max, secondsLeft: secs } }); await sleep(this.retry.delayMs); }
      }
    }
  }

  // ---- state ------------------------------------------------------------------------------------------------
  state(): SyncState {
    const s = this.store.load();
    const acct = this.account();
    if (acct && s.account && s.account !== acct) { s.lastRev = 0; s.lastHash = ''; s.account = acct; this.store.save(s); }   // a different Google account: start from scratch
    return s;
  }
  private patch(p: Partial<SyncState>) { const s = this.store.load(); Object.assign(s, p); this.store.save(s); return s; }
  /** Called whenever real data changed on this computer. */
  markDirty() { markDirtyIn(this.store); }
  setAuto(auto: boolean) { this.patch({ auto }); }
  hasPin() { return !!this.vault.get('syncPin'); }

  /** Switch the PIN protection of the cloud copy on or off. The next sync re-uploads the data in the new form. */
  setEncryption(enabled: boolean, pin?: string) {
    if (enabled) { this.vault.set('syncPin', this.cx.validatePin(pin)); this.patch({ encrypt: true, dirty: true, dirtyAt: nowIso() }); }
    else { this.vault.delete('syncPin'); this.patch({ encrypt: false, dirty: true, dirtyAt: nowIso() }); }
  }

  // ---- head -------------------------------------------------------------------------------------------------
  private async headFile(): Promise<DriveFile | null> { return (await this.drive.list({ name: HEAD_NAME }))[0] || null; }
  async readHead(): Promise<Head | null> {
    const f = await this.headFile();
    if (!f) return null;
    try { const h = JSON.parse((await this.drive.download(f.id)).toString('utf8')); return h && h.format === 1 ? h as Head : null; }
    catch { throw failure('unknown', 'head unreadable', 'The cloud copy\'s index could not be read. Try again, or restore from a Drive backup.'); }
  }
  private async writeHead(h: Head) {
    const f = await this.headFile();
    const bytes = Buffer.from(JSON.stringify(h));
    if (f) await this.drive.update(f.id, bytes); else await this.drive.create(HEAD_NAME, bytes, { kind: 'head' });
  }

  /** Cheap look at the cloud: is there newer data, and do I have unsynced changes? (does not change anything) */
  async checkRemote() {
    const st = this.state(); const head = await this.readHead();
    return {
      remote: head ? { revision: head.revision, at: head.at, deviceName: head.deviceName, counts: head.counts, encrypted: head.encrypted, mine: head.deviceId === st.deviceId } : null,
      remoteNewer: !!head && head.revision > st.lastRev && head.deviceId !== st.deviceId,
      localDirty: st.dirty,
    };
  }

  // ---- the sync ---------------------------------------------------------------------------------------------
  async syncNow(opts: { resolve?: 'local' | 'remote' | 'merge'; pin?: string; auto?: boolean; pushOnly?: boolean } = {}): Promise<SyncResult> {
    if (this.busy) throw failure('unknown', 'busy', 'A sync is already running. Wait a moment.');
    this.busy = true;
    try { const r = await this.tracked('sync', () => this.withRetry('The sync', () => this.run(opts))); this.patch({ lastResult: `${r.status}: ${r.message}` }); return r; }
    finally { this.busy = false; }
  }

  /**
   * The decision. The first thing it does is look at Google Drive. Rules, in this order:
   *   1. Nothing here, nothing there: nothing to do.
   *   2. THIS COMPUTER HAS NO DATA: it is never uploaded (that would replace a good copy with an empty one). Whatever Google Drive has is
   *      brought here; if the newest copy there is empty (an earlier mistake), the newest earlier copy that still has data is used.
   *   3. Google Drive has no data: this computer's data is uploaded.
   *   4. Both have data: unchanged → nothing; only this computer changed → upload; only Google Drive changed → download;
   *      both changed (or the two have never been synced together) → the user chooses: combine (recommended), keep Drive's, or keep this computer's.
   */
  private async run(opts: { resolve?: 'local' | 'remote' | 'merge'; pin?: string; auto?: boolean; pushOnly?: boolean }): Promise<SyncResult> {
    const st = this.state();
    this.report('check', 4, 'Looking at Google Drive');
    const head = await this.readHead();
    const hasData = this.local.hasData();
    this.report('compare', 12);
    if (!hasData) {
      if (!head) return { status: 'nothing', message: 'There is no data here or in Google Drive yet.' };
      if (opts.pushOnly) return { status: 'up-to-date', message: 'This computer has no data yet. Press Sync now to bring your data from Google Drive.', revision: head.revision };
      return this.restore(head, st, opts.pin);
    }
    if (!head || !dataIn(head.counts)) return this.push(head, st);
    if (head.revision === st.lastRev) return st.dirty ? this.push(head, st) : { status: 'up-to-date', message: 'Everything is already in sync.', revision: head.revision };
    if (head.revision < st.lastRev) return this.push(head, st);          // the cloud was rolled back: this computer holds the newer data
    // Google Drive has a revision this computer has not seen, and both sides have data
    const independent = st.lastRev === 0;                                  // two separate histories (data entered here before it was ever synced)
    const bothChanged = st.dirty && st.lastRev > 0;
    if (independent || bothChanged) {
      if (opts.resolve === 'local') return this.push(head, st);
      if (opts.resolve === 'merge') return this.mergePull(head, st, opts.pin);
      if (opts.resolve !== 'remote') {
        return {
          status: 'conflict', message: 'This computer and Google Drive both have data the other does not. Choose what to do; nothing has been changed.',
          conflict: { local: { dirtyAt: st.dirtyAt, counts: this.local.counts() }, remote: { at: head.at, deviceName: head.deviceName, revision: head.revision, counts: head.counts } },
        };
      }
    }
    // background syncing never replaces data while someone may be working: it only uploads
    if (opts.pushOnly) return { status: 'up-to-date', message: 'Newer data is waiting in Google Drive. Press Sync now to bring it here.', revision: head.revision };
    return this.pull(head, st, opts.pin);
  }

  private async push(head: Head | null, st: SyncState): Promise<SyncResult> {
    if (!this.local.hasData()) return { status: 'nothing', message: 'This computer has no data, so nothing was uploaded.' };       // the last line of defence: an empty copy is never uploaded
    this.report('prepare', 18, 'Packing your data');
    const dbBytes = this.local.exportBytes();
    let blob: Buffer; let encrypted = false;
    if (st.encrypt) {
      const pin = this.vault.get('syncPin');
      if (!pin) return { status: 'needs-pin', message: 'Enter the sync PIN to keep the cloud copy protected.' };
      blob = this.cx.encrypt(dbBytes, pin); encrypted = true;
    } else blob = zlib.gzipSync(dbBytes);
    const rev = (head?.revision || 0) + 1;
    const snapName = `${SNAP_PREFIX}${String(rev).padStart(6, '0')}-${st.deviceId.slice(0, 6)}.bfsnap`;
    this.report('upload', 30, `${this.mb(blob.length)}`);
    const snap = await this.drive.create(snapName, blob, { kind: 'snap', rev: String(rev), enc: encrypted ? '1' : '0' });
    // anything that goes wrong from here on removes the half-uploaded snapshot, so a retry starts clean and no stray copy is left in Drive
    const newHead: Head = await (async () => {
      try {
        // signed papers: upload those the cloud does not have yet
        const have = new Map((head?.docs || []).map(d => [d.sha256, d.id]));
        const docs: Head['docs'] = [];
        const localDocs = this.local.docs();
        const fresh = localDocs.filter(d => !have.has(d.sha256)).length; let k = 0;
        for (const d of localDocs) {
          let id = have.get(d.sha256);
          if (!id) { this.report('upload', 55 + 25 * (k / Math.max(1, fresh)), `Signed papers ${++k} of ${fresh}`); const f = await this.drive.create(`${DOC_PREFIX}${d.sha256}`, d.read(), { kind: 'doc', name: d.name }); id = f.id; have.set(d.sha256, id); }
          docs.push({ name: d.name, sha256: d.sha256, size: d.size, id });
        }
        // another computer may have pushed while this one was uploading: never overwrite a revision we have not seen
        this.report('finish', 84, 'Making it the current copy');
        const again = await this.readHead();
        if ((again?.revision || 0) !== (head?.revision || 0)) { await this.drive.remove(snap.id).catch(() => undefined); return null as unknown as Head; }
        const h: Head = { format: 1, revision: rev, snapshotId: snap.id, snapshotName: snapName, snapshotSha: sha(blob), encrypted, size: blob.length, at: nowIso(), deviceId: st.deviceId, deviceName: st.deviceName, counts: this.local.counts(), docs };
        await this.writeHead(h);
        return h;
      } catch (e) { try { await this.drive.remove(snap.id); } catch { /* best effort */ } throw e; }
    })();
    if (!newHead) return { status: 'conflict', message: 'Another computer synced a moment ago. Press Sync again.', conflict: undefined };
    this.patch({ lastRev: rev, lastHash: newHead.snapshotSha, lastSyncAt: newHead.at, dirty: false, dirtyAt: null, account: this.account() });
    this.report('cleanup', 94, 'Removing the oldest copies');
    await this.prune(newHead);
    return { status: 'pushed', message: `Your data was uploaded to Google Drive (revision ${rev}).`, revision: rev };
  }

  /** Download a copy from Google Drive, check it, and open it: the data and any signed papers this computer does not have. Nothing here is changed yet. */
  private async fetchCopy(head: Head, pinGiven?: string): Promise<{ db: Buffer; papers: Array<{ name: string; bytes: Buffer }>; pin: string | null } | SyncResult> {
    let pin: string | null = null;
    if (head.encrypted) {
      pin = pinGiven || this.vault.get('syncPin');
      if (!pin) return { status: 'needs-pin', message: 'The cloud copy is protected with a sync PIN. Enter it to continue.' };
    }
    this.report('download', 16, 'Starting the download');
    const blob = await this.drive.download(head.snapshotId, (loaded, total) => this.report('download', 16 + 40 * (total ? loaded / total : 0.5), total ? `${this.mb(loaded)} of ${this.mb(total)}` : this.mb(loaded)));
    this.report('verify', 58, 'Checking the copy');
    if (sha(blob) !== head.snapshotSha) throw failure('unknown', 'hash mismatch', 'The downloaded data is damaged. Try again.');
    let db: Buffer;
    try { db = head.encrypted ? this.cx.decrypt(blob, pin!) : zlib.gunzipSync(blob); }
    catch (e: any) { if (head.encrypted) return { status: 'wrong-pin', message: 'That sync PIN is not correct.' }; throw failure('unknown', String(e?.message), 'The downloaded data could not be opened.'); }
    // the papers first (if one fails, nothing has been replaced yet)
    const papers: Array<{ name: string; bytes: Buffer }> = [];
    const missing = head.docs.filter(d => !this.local.hasDoc(d.name)); let i = 0;
    for (const d of missing) {
      this.report('papers', 62 + 18 * (i / Math.max(1, missing.length)), `Signed papers ${++i} of ${missing.length}`);
      const b = await this.drive.download(d.id);
      if (sha(b) !== d.sha256) throw failure('unknown', 'doc hash mismatch', `The signed paper "${d.name}" came back damaged. Try again.`);
      papers.push({ name: d.name, bytes: b });
    }
    return { db, papers, pin };
  }

  /** Replace this computer's data with the copy that was fetched (after a safety copy of what is here). */
  private install(copy: { db: Buffer; papers: Array<{ name: string; bytes: Buffer }>; pin: string | null }, label: string) {
    this.report('restore', 88, 'Restoring on this computer');
    this.local.safetySnapshot(label);                              // the data being replaced is always kept on this computer first
    this.local.replaceWith(copy.db);
    for (const p of copy.papers) this.local.saveDoc(p.name, p.bytes);
    this.local.afterPull();
    if (copy.pin && !this.vault.get('syncPin')) this.vault.set('syncPin', copy.pin);
  }

  private async pull(head: Head, st: SyncState, pinGiven?: string): Promise<SyncResult> {
    const copy = await this.fetchCopy(head, pinGiven);
    if ('status' in copy) return copy;
    this.install(copy, 'PreSync');
    this.patch({ lastRev: head.revision, lastHash: head.snapshotSha, lastSyncAt: nowIso(), dirty: false, dirtyAt: null, account: this.account(), encrypt: head.encrypted });
    return { status: 'pulled', message: `Data from Google Drive (revision ${head.revision}, saved on ${head.deviceName}) is now on this computer.`, revision: head.revision, replaced: true };
  }

  /** This computer has no data. Bring Google Drive's data here, never the other way. If the newest copy is empty, look for an earlier one that is not. */
  private async restore(head: Head, st: SyncState, pin?: string): Promise<SyncResult> {
    if (dataIn(head.counts)) return this.pull(head, st, pin);
    const found = await this.findEarlierCopy(head, pin);
    if ('status' in found) return found;
    if (!found.db) return { status: 'nothing', message: 'Google Drive has no saved data yet, and this computer has none.' };
    this.install({ db: found.db, papers: [], pin: found.pin }, 'PreSync');
    // the restored data is now newer than the (empty) newest copy in Drive: the next sync makes it the current copy
    this.patch({ lastRev: head.revision, lastHash: head.snapshotSha, lastSyncAt: nowIso(), dirty: true, dirtyAt: nowIso(), account: this.account(), encrypt: head.encrypted });
    return { status: 'pulled', message: `The newest copy in Google Drive was empty, so the copy saved on ${new Date(found.at).toLocaleDateString()} was restored.`, revision: head.revision, replaced: true, restoredFrom: found.at };
  }

  /** The newest earlier snapshot in Drive that still holds data (at most the 10 that are kept). */
  private async findEarlierCopy(head: Head, pinGiven?: string): Promise<{ db: Buffer | null; at: string; pin: string | null } | SyncResult> {
    const snaps = (await this.drive.list({ prefix: SNAP_PREFIX })).filter(f => f.id !== head.snapshotId).sort((a, b) => b.name.localeCompare(a.name)).slice(0, KEEP_SNAPSHOTS);
    let n = 0;
    for (const f of snaps) {
      this.report('download', 16 + 40 * (n++ / Math.max(1, snaps.length)), `Looking for an earlier copy (${n} of ${snaps.length})`);
      const enc = f.props.enc === '1';
      const pin = enc ? (pinGiven || this.vault.get('syncPin')) : null;
      if (enc && !pin) return { status: 'needs-pin', message: 'The cloud copy is protected with a sync PIN. Enter it to continue.' };
      let db: Buffer;
      try { const blob = await this.drive.download(f.id); db = enc ? this.cx.decrypt(blob, pin!) : zlib.gunzipSync(blob); }
      catch { if (enc) return { status: 'wrong-pin', message: 'That sync PIN is not correct.' }; continue; }
      if (dataIn(this.local.countsOfBytes(db))) return { db, at: f.props.at || f.createdTime, pin };
    }
    return { db: null, at: '', pin: null };
  }

  /**
   * Combine: bring Google Drive's data here, then add what exists only on this computer, then make the result the current copy.
   * A safety copy of this computer's data is made first. If this computer has nothing to add, the outcome is simply the restored copy.
   */
  private async mergePull(head: Head, st: SyncState, pinGiven?: string): Promise<SyncResult> {
    const copy = await this.fetchCopy(head, pinGiven);
    if ('status' in copy) return copy;
    const mine = this.local.exportRecords();                       // read BEFORE anything is replaced
    this.install(copy, 'PreMerge');
    this.report('merge', 91, 'Adding the records that are only on this computer');
    const report = this.local.mergeRecords(mine);
    const added = report.members + report.payments + report.expenses + report.investments + report.returns;
    this.patch({ lastRev: head.revision, lastHash: head.snapshotSha, lastSyncAt: nowIso(), dirty: added > 0, dirtyAt: added > 0 ? nowIso() : null, account: this.account(), encrypt: head.encrypted });
    if (added === 0) return { status: 'pulled', message: `Data from Google Drive (revision ${head.revision}) is now on this computer. Nothing here was new, so nothing was added.`, revision: head.revision, replaced: true, merge: report };
    const pushed = await this.push(head, this.store.load());
    const parts = [report.members && `${report.members} member(s)`, report.payments && `${report.payments} payment(s)`, report.expenses && `${report.expenses} expense(s)`, report.investments && `${report.investments} investment(s)`, report.returns && `${report.returns} return(s)`].filter(Boolean).join(', ');
    return { ...pushed, status: pushed.status === 'pushed' ? 'merged' : pushed.status, replaced: true, merge: report, message: `Your Google Drive data was restored and ${parts} from this computer were added to it.` };
  }

  /** Keep only the newest snapshots, and drop papers no longer used. */
  private async prune(head: Head) {
    try {
      const snaps = (await this.drive.list({ prefix: SNAP_PREFIX })).sort((a, b) => b.name.localeCompare(a.name));
      for (const f of snaps.slice(KEEP_SNAPSHOTS)) if (f.id !== head.snapshotId) await this.drive.remove(f.id);
      const used = new Set(head.docs.map(d => `${DOC_PREFIX}${d.sha256}`));
      for (const f of await this.drive.list({ prefix: DOC_PREFIX })) if (!used.has(f.name)) await this.drive.remove(f.id);
    } catch { /* clean-up is best effort: the sync itself already succeeded */ }
  }

  // ---- manual Drive backups (the normal PIN-encrypted backup file, kept in Drive) -----------------------------------
  async uploadBackup(bytes: Buffer, meta: { device: string; encrypted: boolean }): Promise<DriveFile> {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 19);   // to the millisecond, so "oldest" is always the really oldest
    const name = `${BACKUP_PREFIX}${stamp}-${crypto.randomBytes(2).toString('hex')}.bfbak`;
    return this.tracked('backup', async () => {
      this.report('upload', 40, this.mb(bytes.length));
      const f = await this.withRetry('The backup', () => this.drive.create(name, bytes, { kind: 'backup', device: meta.device, enc: meta.encrypted ? '1' : '0', at: nowIso() }));
      this.report('cleanup', 85, 'Removing the oldest copies');
      try {
        const all = (await this.drive.list({ prefix: BACKUP_PREFIX })).sort((a, b) => b.name.localeCompare(a.name));
        for (const old of all.slice(KEEP_BACKUPS)) await this.drive.remove(old.id);
      } catch { /* best effort */ }
      return f;
    }, 'prepare');
  }
  async listBackups(): Promise<Array<{ id: string; name: string; size: number; at: string; device: string; encrypted: boolean }>> {
    return (await this.drive.list({ prefix: BACKUP_PREFIX })).sort((a, b) => b.name.localeCompare(a.name))
      .map(f => ({ id: f.id, name: f.name, size: f.size, at: f.props.at || f.createdTime, device: f.props.device || '', encrypted: f.props.enc !== '0' }));
  }
  downloadBackup(id: string) { this.flow = 'restore'; return this.drive.download(id, (loaded, total) => this.report('download', 10 + 60 * (total ? loaded / total : 0.5), total ? `${this.mb(loaded)} of ${this.mb(total)}` : this.mb(loaded))); }
  deleteBackup(id: string) { return this.drive.remove(id); }
}

/** Does this computer's data differ from the last sync? (used to show "unsynced changes") */
export const describeResult = (r: SyncResult) => `${r.status}: ${r.message}`;
