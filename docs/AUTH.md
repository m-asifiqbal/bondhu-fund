# Sign-in, remote control and auto sign-out

Bondhu Fund Basic starts on a **sign-in page**. Supabase checks the password, and you stay in control from Supabase (or from the
**Admin** page inside the app) after the app has been handed out.

## One-time setup (about 3 minutes)

1. Supabase → your project → **SQL Editor** → **New query** → paste all of [`supabase/basic_auth.sql`](../supabase/basic_auth.sql) → **Run**.
   It is safe to run again at any time. It only adds tables whose names start with `bfb_`; the full app's `bf_*` licence tables are not touched.
2. New query → paste `supabase/seed.local.sql` → **Run**. This creates the accounts (one admin, one user). That file is git-ignored because it holds
   the passwords in plain text, so it never goes into the repository. **Remove it from the computer afterwards.** The database keeps only bcrypt
   hashes, and running the seed again changes nothing.
3. Build the app with `config/supabase.json` present (copy `config/supabase.example.json` and fill it in). The project address and the
   **publishable** key are compiled in. That key is meant to be public: it can do nothing except call the functions in `basic_auth.sql`.

There is no "change password" feature: passwords are set by the seed. To change one, update `password_hash` in the `bfb_users` table with
`crypt('the new password', gen_salt('bf', 10))` in the Supabase SQL Editor.

The admin account is never blocked by the kill switch and is the only one that sees the **Admin** page.

## What each rule does

| Rule | Behaviour |
|---|---|
| **Sign in on every start** | The session is kept in memory only. Closing the app, or its window, always means signing in again. |
| **Internet to sign in** | Supabase must confirm the password, the account switch and the app switch. With no internet the sign-in page says so. |
| **12-hour auto sign-out, online or offline** | A session lasts 12 hours from sign-in. The app enforces it itself, with a timer that changing the PC's date cannot stretch (it also counts time a computer spent asleep). Supabase enforces the same 12 hours. When it ends, the app returns to the sign-in page and the data is untouched. |
| **Deactivate a user** (`bfb_users.active = false`) | They cannot sign in. If already signed in, they are signed out within about a minute (the next online check, or when the PC wakes up). |
| **Kill switch** (`bfb_settings.disabled = true`) | Nobody except admins can sign in, and everyone else is signed out within about a minute. A message you type is shown on the sign-in page. Switch it off again to restore access. |
| **Wrong passwords** | 5 in a row lock that account for 10 minutes. |
| **Nothing is deleted** | Deactivating or switching off never touches the data on any computer. |

Control from **inside this app**: sign in as the admin → **Admin**. From the **full Bondhu Fund app**: Settings → *Shopno Bilash Ekota Shongho: free Basic app*
(only the owner, `iqbal_labs`; it reuses the Supabase login of License Control, so no extra password; branch `feature/ekota-remote-control`).
From **Supabase**: Table Editor → `bfb_users.active`, or `bfb_settings.disabled` and `bfb_settings.message`. All three do the same thing.

The owner functions (`bfb_owner_state`, `bfb_owner_set_disabled`, `bfb_owner_set_active`) are part of `basic_auth.sql`; run the file again after updating to get them.
They can be called only by a signed-in Supabase user and each call checks `bf_is_admin()`, so neither the app's public key nor another Supabase user can use them.

## What it cannot do

- **An offline session cannot be stopped from outside.** If a user is already signed in and the PC has no internet, a deactivation or the
  kill switch takes effect only when it reconnects, or when the 12 hours end, whichever comes first.
- **It protects the app, not the file.** `data.json` is an ordinary file next to the `.exe`; someone who copies it can read it in a text
  editor without the app. Keep the folder on a trusted PC or USB stick.
- **Old copies.** Versions 1.0.0 and 1.1.0 have no sign-in and can never be controlled. Do not hand them out.
- **Supabase must stay reachable.** The free plan pauses a project after about 7 days without activity. While it is paused nobody can sign in
  until you restore it in the Supabase dashboard (open sessions keep running until their 12 hours end).
- Anyone who knows an account's name can lock it for 10 minutes by typing wrong passwords. That is the price of stopping password guessing.
- A short, simple password is weak. The lock-out and the on/off switch limit the damage, but they do not make it strong.

## Testing

- `npm run test:sql` runs the real SQL on a real Postgres engine (PGlite): sign-in, lock-out, deactivation, kill switch, expiry, the admin-only
  functions, and that the public key cannot read or change any table.
- `npm run test:unit` covers the 12-hour session logic with a fake clock (clock set back, sleep, offline) and the Supabase client.
- `scripts/fake-supabase.js` is the stand-in server used for end-to-end runs. It is test-only code and uses made-up accounts.
