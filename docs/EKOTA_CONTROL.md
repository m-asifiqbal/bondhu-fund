# Shopno Bilash Ekota Shongho: on/off control from Bondhu Fund

Shopno Bilash Ekota Shongho uses the free **Bondhu Fund Basic** app (branch `basic_application_z`). That app signs in against this
same Supabase project and can be switched on or off from here. **Settings → Shopno Bilash Ekota Shongho: free Basic app**, visible
only to `iqbal_labs`.

## What it does

| Control | Effect in the Basic app |
|---|---|
| **Set Inactive for everyone** (with a message you type) | Nobody except the Basic app's own admin can sign in. People already signed in are signed out within about a minute (their next online check). The message is shown on the sign-in page. |
| **Set Active** | Sign-in works again. |
| **Deactivate / Activate** a user | That one user cannot sign in, or can again. A signed-in user is signed out within about a minute. |

Nothing is ever deleted, and the data on each computer is untouched. A copy that is already signed in but has **no internet** keeps
working until it reconnects or its 12-hour session ends.

## How it connects

It reuses the Supabase login already used by **License Control** (the account listed in `bf_admins`), so no extra password is needed.
If you are not signed in there yet, the card says so and has a button to open License Control. The three calls it makes are
`bfb_owner_state`, `bfb_owner_set_disabled` and `bfb_owner_set_active`. They are callable only by a signed-in Supabase user, and each one
checks `bf_is_admin()` on the server, so another Supabase user, or the app's public key alone, is refused.

## One-time setup

Run [`docs/supabase/ekota_basic_auth.sql`](supabase/ekota_basic_auth.sql) once in the Supabase SQL editor (a copy of `supabase/basic_auth.sql`
from the `basic_application_z` branch; safe to run again). It creates the Basic app's own tables, whose names start with `bfb_`; the
licence tables (`bf_*`) are not touched. Creating the Basic app's accounts is described in that branch's `docs/AUTH.md`.

If the SQL has not been run, the card says where to find it instead of failing quietly.

## Tests

`npm run test:ekota` checks the request shapes, input checks and every error message with a fake server. The server side is tested in the
`basic_application_z` branch on a real Postgres engine (`npm run test:sql`).
