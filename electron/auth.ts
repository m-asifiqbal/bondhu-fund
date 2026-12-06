/**
 * The Supabase client: calls the bfb_* functions over HTTPS with the PUBLISHABLE key (the only key the app ever holds).
 * No Electron imports, so it is unit-tested with a fake fetch. The key can do nothing but call those functions (see supabase/basic_auth.sql).
 */
export class NetworkError extends Error {}   // no connection, timeout, or the server is down
export class SetupError extends Error {}     // the function does not exist: supabase/basic_auth.sql has not been run

export interface AuthConfig { url: string; key: string }
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) =>
  Promise<{ status: number; ok: boolean; text(): Promise<string> }>;

const isLocal = (host: string) => host === '127.0.0.1' || host === 'localhost';

export class AuthClient {
  private readonly base: string;

  constructor(private readonly cfg: AuthConfig, private readonly fetchFn: FetchLike, private readonly timeoutMs = 15_000) {
    let base = '';
    try {
      const u = new URL(String(cfg.url || '').trim());
      // the sign-in must never travel unencrypted (plain http is allowed only to this very computer, for tests)
      if (u.protocol === 'https:' || (u.protocol === 'http:' && isLocal(u.hostname))) base = u.origin;
    } catch { /* not a URL */ }
    this.base = base;
  }

  get configured() { return !!this.base && !!this.cfg.key; }

  private async rpc(name: string, body: Record<string, unknown>): Promise<any> {
    if (!this.configured) throw new SetupError('not configured');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(`${this.base}/rest/v1/rpc/${name}`, {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', apikey: this.cfg.key },
        body: JSON.stringify(body),
      });
      if (res.status === 404) throw new SetupError('function missing');
      if (res.status >= 500 || res.status === 429 || res.status === 408) throw new NetworkError('server unavailable');
      const text = await res.text();
      let json: any = null;
      try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
      if (!res.ok || json === null || typeof json !== 'object') throw new Error(`unexpected answer (${res.status})`);
      return json;
    } catch (e) {
      if (e instanceof SetupError || e instanceof NetworkError) throw e;
      if ((e as Error)?.name === 'AbortError' || e instanceof TypeError || /fetch|network|ECONN|ENOTFOUND|ETIMEDOUT|ERR_/i.test(String((e as Error)?.message))) throw new NetworkError(String((e as Error)?.message));
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  login(login: string, password: string, device: string) { return this.rpc('bfb_login', { p_login: login, p_password: password, p_device: device }); }
  check(token: string) { return this.rpc('bfb_check', { p_token: token }); }
  logout(token: string) { return this.rpc('bfb_logout', { p_token: token }); }
  adminState(token: string) { return this.rpc('bfb_admin_state', { p_token: token }); }
  adminSetActive(token: string, username: string, active: boolean) { return this.rpc('bfb_admin_set_active', { p_token: token, p_username: username, p_active: active }); }
  adminSetDisabled(token: string, disabled: boolean, message: string) { return this.rpc('bfb_admin_set_disabled', { p_token: token, p_disabled: disabled, p_message: message }); }
}
