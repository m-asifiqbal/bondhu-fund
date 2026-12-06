/** Types shared by the main process and the screens for signing in. */

export type Role = 'admin' | 'user';

export interface AuthUser {
  username: string;
  name: string;
  role: Role;
}

export interface AuthState {
  signedIn: boolean;
  user: AuthUser | null;
  /** Milliseconds until the 12-hour auto sign-out. */
  remainingMs: number;
  /** False when this build has no Supabase address (nobody can sign in). */
  configured: boolean;
}

export interface AdminUserRow {
  username: string;
  name: string;
  email: string | null;
  role: Role;
  active: boolean;
  last_login_at: string | null;
  last_device: string | null;
  signed_in_now: boolean;
}

export interface AdminState {
  /** The kill switch: true = the app is switched off for everyone except admins. */
  disabled: boolean;
  message: string;
  users: AdminUserRow[];
}

/** A session lasts 12 hours from sign-in, online or offline. */
export const SESSION_MS = 12 * 60 * 60 * 1000;
