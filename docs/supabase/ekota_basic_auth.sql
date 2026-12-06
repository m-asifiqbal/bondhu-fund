-- Bondhu Fund Basic: sign-in, remote kill switch and per-user deactivation.
--
-- Run once in Supabase: project -> SQL Editor -> New query -> paste all -> Run.   Safe to run again (it never touches users or settings
-- that already exist, and it refreshes the functions).
--
-- This uses its own tables, all starting with "bfb_", so the licence tables of the full Bondhu Fund app (bf_*) are not touched.
--
-- How it is protected
--   * The desktop app holds only the PUBLISHABLE key. That key can do nothing but call the functions at the bottom of this file.
--   * The tables have row-level security switched on and no policies, so the key cannot read or change them directly.
--   * Passwords are stored only as bcrypt hashes (never as text), made here with pgcrypto's crypt().
--   * A session token is a random 64-character value; only its SHA-256 hash is stored.
--   * 5 wrong passwords lock that account for 10 minutes.
--   * You (the project owner) can always edit the tables in the Supabase Table Editor too.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------------------------- tables
create table if not exists public.bfb_users (
  id              uuid primary key default gen_random_uuid(),
  username        text not null unique check (username = lower(username)),
  email           text unique check (email is null or email = lower(email)),
  full_name       text not null,
  role            text not null default 'user' check (role in ('admin', 'user')),
  password_hash   text not null,                     -- bcrypt, never the password itself
  active          boolean not null default true,     -- false = cannot sign in, and is signed out at the next check
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  last_login_at   timestamptz,
  last_device     text,
  created_at      timestamptz not null default now()
);

-- One row only. disabled = true switches the app off for everyone except admins.
create table if not exists public.bfb_settings (
  id         int primary key default 1 check (id = 1),
  disabled   boolean not null default false,
  message    text not null default '',               -- shown on the sign-in screen when the app is switched off
  updated_at timestamptz not null default now()
);
insert into public.bfb_settings (id) values (1) on conflict do nothing;

create table if not exists public.bfb_sessions (
  token_hash text primary key,                       -- sha256 of the token the app holds
  user_id    uuid not null references public.bfb_users (id) on delete cascade,
  device     text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,                   -- 12 hours after sign-in
  last_seen  timestamptz not null default now(),
  ended_at   timestamptz
);
create index if not exists bfb_sessions_user_idx on public.bfb_sessions (user_id);

-- ---------------------------------------------------------------------------------------------- security
alter table public.bfb_users    enable row level security;
alter table public.bfb_settings enable row level security;
alter table public.bfb_sessions enable row level security;

-- no policies on purpose: only the functions below (security definer) and the project owner can reach these tables
revoke all on public.bfb_users, public.bfb_settings, public.bfb_sessions from anon, authenticated;

-- ---------------------------------------------------------------------------------------------- helper (not callable from the app)
-- the user id of a valid, unexpired, unended ADMIN session, or null
create or replace function public.bfb_admin_session(p_token text)
returns uuid language sql stable security definer set search_path = public, extensions as $$
  select u.id
    from public.bfb_sessions s join public.bfb_users u on u.id = s.user_id
   where s.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
     and s.ended_at is null and s.expires_at > now()
     and u.active and u.role = 'admin';
$$;
revoke all on function public.bfb_admin_session(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------- functions the app may call
-- Sign in with a username or e-mail and a password. Answers {ok:true, token, expires_at, user:{...}} or {ok:false, error}:
--   invalid | locked_out (retry_seconds) | inactive | app_disabled (message)
-- "inactive" and "app_disabled" are only told to someone who knows the password, so they reveal nothing to a stranger.
create or replace function public.bfb_login(p_login text, p_password text, p_device text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  u   public.bfb_users;
  s   public.bfb_settings;
  who text := lower(btrim(coalesce(p_login, '')));
  tok text;
  exp timestamptz;
begin
  if who = '' or coalesce(p_password, '') = '' or length(p_password) > 200 or length(who) > 200 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  select * into u from public.bfb_users where username = who or email = who for update;
  if not found then
    perform crypt(p_password, gen_salt('bf', 10));          -- spend the same time, so a stranger cannot tell which names exist
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if u.locked_until is not null and u.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked_out', 'retry_seconds', ceil(extract(epoch from (u.locked_until - now())))::int);
  end if;

  if crypt(p_password, u.password_hash) <> u.password_hash then
    if u.failed_attempts + 1 >= 5 then
      update public.bfb_users set failed_attempts = 0, locked_until = now() + interval '10 minutes' where id = u.id;
      return jsonb_build_object('ok', false, 'error', 'locked_out', 'retry_seconds', 600);
    end if;
    update public.bfb_users set failed_attempts = failed_attempts + 1 where id = u.id;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  update public.bfb_users set failed_attempts = 0, locked_until = null where id = u.id;

  if not u.active then
    return jsonb_build_object('ok', false, 'error', 'inactive');
  end if;

  select * into s from public.bfb_settings where id = 1;
  if s.disabled and u.role <> 'admin' then
    return jsonb_build_object('ok', false, 'error', 'app_disabled', 'message', s.message);
  end if;

  tok := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  exp := now() + interval '12 hours';
  insert into public.bfb_sessions (token_hash, user_id, device, expires_at)
    values (encode(digest(tok, 'sha256'), 'hex'), u.id, left(coalesce(p_device, ''), 120), exp);
  update public.bfb_users set last_login_at = now(), last_device = left(coalesce(p_device, ''), 120) where id = u.id;
  delete from public.bfb_sessions where created_at < now() - interval '3 days';   -- housekeeping

  return jsonb_build_object('ok', true, 'token', tok, 'expires_at', exp, 'server_time', now(), 'message', s.message,
                            'user', jsonb_build_object('username', u.username, 'name', u.full_name, 'role', u.role));
end $$;

-- The regular check while the app is open and online. {ok:true, ...} or {ok:false, error}:
--   invalid | ended | expired | inactive | app_disabled (message)
-- Any answer other than ok signs the user out in the app.
create or replace function public.bfb_check(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  ss public.bfb_sessions;
  u  public.bfb_users;
  s  public.bfb_settings;
begin
  if coalesce(length(p_token), 0) < 40 then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  select * into ss from public.bfb_sessions where token_hash = encode(digest(p_token, 'sha256'), 'hex') for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  if ss.ended_at is not null then return jsonb_build_object('ok', false, 'error', 'ended'); end if;
  if ss.expires_at <= now() then
    update public.bfb_sessions set ended_at = now() where token_hash = ss.token_hash;
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;
  select * into u from public.bfb_users where id = ss.user_id;
  select * into s from public.bfb_settings where id = 1;
  if not u.active then
    update public.bfb_sessions set ended_at = now() where token_hash = ss.token_hash;
    return jsonb_build_object('ok', false, 'error', 'inactive');
  end if;
  if s.disabled and u.role <> 'admin' then
    update public.bfb_sessions set ended_at = now() where token_hash = ss.token_hash;
    return jsonb_build_object('ok', false, 'error', 'app_disabled', 'message', s.message);
  end if;
  update public.bfb_sessions set last_seen = now() where token_hash = ss.token_hash;
  return jsonb_build_object('ok', true, 'expires_at', ss.expires_at, 'server_time', now(), 'role', u.role);
end $$;

create or replace function public.bfb_logout(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  update public.bfb_sessions set ended_at = now()
   where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and ended_at is null;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------------------------- admin functions (need an admin session)
-- the data the Admin page shows (private helper, shared by the admin and the owner functions)
create or replace function public.bfb_state_json()
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare s public.bfb_settings;
begin
  select * into s from public.bfb_settings where id = 1;
  return jsonb_build_object('ok', true, 'disabled', s.disabled, 'message', s.message,
    'users', coalesce((select jsonb_agg(jsonb_build_object(
        'username', u.username, 'name', u.full_name, 'email', u.email, 'role', u.role, 'active', u.active,
        'last_login_at', u.last_login_at, 'last_device', u.last_device,
        'signed_in_now', exists (select 1 from public.bfb_sessions x where x.user_id = u.id and x.ended_at is null and x.expires_at > now() and x.last_seen > now() - interval '5 minutes'))
      order by u.role, u.username) from public.bfb_users u), '[]'::jsonb));
end $$;
revoke all on function public.bfb_state_json() from public, anon, authenticated;

create or replace function public.bfb_admin_state(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if public.bfb_admin_session(p_token) is null then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  return public.bfb_state_json();
end $$;

-- Activate or deactivate a user. Deactivating signs them out at their next check. An admin cannot deactivate themselves.
create or replace function public.bfb_admin_set_active(p_token text, p_username text, p_active boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := public.bfb_admin_session(p_token); u public.bfb_users;
begin
  if me is null then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into u from public.bfb_users where username = lower(btrim(coalesce(p_username, '')));
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if u.id = me and not coalesce(p_active, false) then return jsonb_build_object('ok', false, 'error', 'self'); end if;
  update public.bfb_users set active = coalesce(p_active, false) where id = u.id;
  if not coalesce(p_active, false) then
    update public.bfb_sessions set ended_at = now() where user_id = u.id and ended_at is null;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- The kill switch. disabled = true: nobody but admins can sign in, and everyone else is signed out at their next check.
create or replace function public.bfb_admin_set_disabled(p_token text, p_disabled boolean, p_message text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if public.bfb_admin_session(p_token) is null then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  update public.bfb_settings set disabled = coalesce(p_disabled, false), message = left(coalesce(p_message, ''), 300), updated_at = now() where id = 1;
  if coalesce(p_disabled, false) then
    update public.bfb_sessions set ended_at = now()
     where ended_at is null and user_id in (select id from public.bfb_users where role <> 'admin');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------------------------- owner control (from the full Bondhu Fund app)
-- The owner of the Supabase project (a Supabase user listed in bf_admins, the same one used by License Control in the full app) can
-- switch this app on/off and activate/deactivate its users without any Basic-app password. These are callable only by a signed-in
-- Supabase user (role "authenticated"), never by the app's public key, and they check public.bf_is_admin() (created by the full app's
-- docs/supabase/license.sql) each time. If that function does not exist yet they simply refuse.
create or replace function public.bfb_owner_state()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not coalesce(public.bf_is_admin(), false) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  return public.bfb_state_json();
end $$;

create or replace function public.bfb_owner_set_disabled(p_disabled boolean, p_message text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not coalesce(public.bf_is_admin(), false) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  update public.bfb_settings set disabled = coalesce(p_disabled, false), message = left(coalesce(p_message, ''), 300), updated_at = now() where id = 1;
  if coalesce(p_disabled, false) then
    update public.bfb_sessions set ended_at = now()
     where ended_at is null and user_id in (select id from public.bfb_users where role <> 'admin');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bfb_owner_set_active(p_username text, p_active boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.bfb_users;
begin
  if not coalesce(public.bf_is_admin(), false) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into u from public.bfb_users where username = lower(btrim(coalesce(p_username, '')));
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  update public.bfb_users set active = coalesce(p_active, false) where id = u.id;
  if not coalesce(p_active, false) then
    update public.bfb_sessions set ended_at = now() where user_id = u.id and ended_at is null;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------------------------- who may call what
revoke all on function public.bfb_login(text, text, text), public.bfb_check(text), public.bfb_logout(text),
  public.bfb_admin_state(text), public.bfb_admin_set_active(text, text, boolean), public.bfb_admin_set_disabled(text, boolean, text),
  public.bfb_owner_state(), public.bfb_owner_set_disabled(boolean, text), public.bfb_owner_set_active(text, boolean) from public;
-- the desktop app (publishable key = role anon) may use these
grant execute on function public.bfb_login(text, text, text), public.bfb_check(text), public.bfb_logout(text),
  public.bfb_admin_state(text), public.bfb_admin_set_active(text, text, boolean), public.bfb_admin_set_disabled(text, boolean, text) to anon, authenticated;
-- only a signed-in Supabase user may use these (and each one still checks bf_is_admin())
grant execute on function public.bfb_owner_state(), public.bfb_owner_set_disabled(boolean, text), public.bfb_owner_set_active(text, boolean) to authenticated;
