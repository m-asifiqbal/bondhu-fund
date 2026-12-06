/**
 * The signed-in session, held in the main process's memory only. It is never written to disk, so closing the app always means signing in again.
 *
 *  - Signing in needs the internet (Supabase checks the password, the account's switch and the app's kill switch).
 *  - A session lasts 12 hours, online or offline. Elapsed time is the LARGER of the wall clock and a monotonic timer, so setting the
 *    PC clock back never extends it, and a computer that slept (wall clock moved on) still counts that time.
 *  - While online, a check every minute signs the user out at once if the account was deactivated or the app was switched off.
 *    Offline, the session simply runs until its 12 hours are over (or the next successful check).
 * No Electron imports: unit-tested with a fake client and a fake clock.
 */
import { SESSION_MS } from '../shared/auth';
import type { AuthState, AuthUser } from '../shared/auth';
import type { Result } from '../shared/types';
import { NetworkError, SetupError } from './auth';

export interface ClientLike {
  readonly configured: boolean;
  login(login: string, password: string, device: string): Promise<any>;
  check(token: string): Promise<any>;
  logout(token: string): Promise<any>;
}
export interface Clock { wall(): number; mono(): number }

interface Live { user: AuthUser; token: string; startWall: number; startMono: number; limitMs: number }

export class SessionManager {
  private cur: Live | null = null;
  private checking: Promise<'ok' | 'offline' | 'ended'> | null = null;

  constructor(private client: ClientLike, private clock: Clock, private device: string, private onEnded: (reason: string) => void, private sessionMs: number = SESSION_MS) {}

  user(): AuthUser | null { return this.cur?.user ?? null; }
  token(): string | null { return this.cur?.token ?? null; }

  private elapsed(c: Live) { return Math.max(0, this.clock.wall() - c.startWall, this.clock.mono() - c.startMono); }
  remainingMs(): number { return this.cur ? Math.max(0, this.cur.limitMs - this.elapsed(this.cur)) : 0; }

  state(): AuthState {
    return { signedIn: !!this.cur, user: this.cur?.user ?? null, remainingMs: this.remainingMs(), configured: this.client.configured };
  }

  /** Errors are short codes; some carry detail after a "|" (locked_out|600 seconds, app_disabled|the message). */
  async login(who: string, password: string): Promise<Result<AuthState>> {
    if (!this.client.configured) return { ok: false, error: 'not_configured' };
    let r: any;
    try { r = await this.client.login(String(who ?? '').trim(), String(password ?? ''), this.device); }
    catch (e) { return { ok: false, error: e instanceof NetworkError ? 'offline' : e instanceof SetupError ? 'not_set_up' : 'unexpected' }; }

    if (!r || r.ok !== true) {
      const code = String(r?.error || 'unexpected');
      if (code === 'locked_out') return { ok: false, error: `locked_out|${Math.max(1, Math.floor(Number(r.retry_seconds) || 600))}` };
      if (code === 'app_disabled') return { ok: false, error: `app_disabled|${String(r.message ?? '')}` };
      return { ok: false, error: ['invalid', 'inactive'].includes(code) ? code : 'unexpected' };
    }
    const u = r.user;
    if (typeof r.token !== 'string' || r.token.length < 40 || !u || typeof u.username !== 'string' || (u.role !== 'admin' && u.role !== 'user')) return { ok: false, error: 'unexpected' };

    const fromServer = Date.parse(r.expires_at) - Date.parse(r.server_time);       // the server's own measure of what is left
    const limitMs = Number.isFinite(fromServer) ? Math.min(this.sessionMs, Math.max(0, fromServer)) : this.sessionMs;
    const old = this.cur;
    this.cur = { user: { username: u.username, name: String(u.name ?? u.username), role: u.role }, token: r.token, startWall: this.clock.wall(), startMono: this.clock.mono(), limitMs };
    if (old) void this.client.logout(old.token).catch(() => undefined);
    return { ok: true, value: this.state() };
  }

  /** True (and the session is ended) when the 12 hours are over. Called every few seconds. */
  expireIfDue(): boolean {
    if (this.cur && this.remainingMs() <= 0) { this.end('expired'); return true; }
    return false;
  }

  /** Asks Supabase whether this session may go on. Only one check runs at a time. */
  check(): Promise<'ok' | 'offline' | 'ended'> {
    if (!this.cur) return Promise.resolve('ended');
    if (this.checking) return this.checking;
    const token = this.cur.token;
    this.checking = (async () => {
      try {
        const r = await this.client.check(token);
        if (this.cur?.token !== token) return 'ended';                               // signed out or in again meanwhile
        if (r && r.ok === true) return 'ok';
        const code = String(r?.error || 'invalid');
        this.end(code === 'app_disabled' ? `app_disabled|${String(r.message ?? '')}` : code);
        return 'ended';
      } catch {
        return 'offline';                                                              // no connection: the session runs on until its 12 hours end
      } finally {
        this.checking = null;
      }
    })();
    return this.checking;
  }

  async logout(): Promise<void> {
    const c = this.cur;
    this.cur = null;
    if (c) { try { await this.client.logout(c.token); } catch { /* the server's own expiry covers it */ } }
  }

  private end(reason: string) {
    const c = this.cur;
    this.cur = null;
    if (c) { void this.client.logout(c.token).catch(() => undefined); this.onEnded(reason); }
  }
}

// re-exported so tests can use the very same error classes
export { NetworkError, SetupError } from './auth';
