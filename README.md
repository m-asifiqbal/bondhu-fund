# Bondhu Fund Basic

A free, very simple edition of Bondhu Fund for a member savings society. It does only the basics:

- **Members**: add a member (with an **opening balance** if they had already deposited before using the app), rename or edit them, open their ledger. No final settlement.
- **Entries**: basic deposit accounting that follows the Swapno Bilash Ekota Songho documents (below).
- **Fines**: a late-payment fine book per member: charged, collected, waived, outstanding.
- **Expenses**: what the society spent, by month, with a total.
- **Home**: four plain numbers: **total collection**, **this month's collection**, **total expenses** and **balance in hand**. No graphs.
- **Sign-in and control**: a Supabase-backed login (admin and user), a remote on/off switch, per-user deactivation, 12-hour auto sign-out and a fresh sign-in on every start. See [docs/AUTH.md](docs/AUTH.md).
- **Portable**: one `.exe`, no installer, works offline. Data is kept in a folder beside the `.exe`. 64-bit and 32-bit files.
- **Backup**: local only. Nothing is ever sent over the internet. **Settings & backup** also has *Delete all data* (type DELETE to confirm; a safety backup is saved first and can be restored from the same screen).

Bangla by default, English at one click. The sign-in page and the sidebar carry the society's name (স্বপ্ন বিলাস একতা সংঘ / Shopno Bilash Ekota Shongho) and its motto ("স্বচ্ছতা, নিরপেক্ষতা ও জবাবদিহিতামূলক একটি আদর্শ সংগঠন" / "An exemplary organization characterized by transparency, impartiality, and accountability"); every printed sheet ends with the motto. Runs on Windows 10 and 11, 32-bit (`-ia32`) and 64-bit (`-x64`). Windows 7 is not supported (the app uses Electron 35, which needs Windows 10 or newer).

> This is the `basic_application_z` branch. It was written fresh on the same stack as Bondhu Fund (Electron, React,
> TypeScript, Tailwind) and shares **no code, data folder or app id** with the full app, so both can be installed on one
> PC without touching each other. The paid features (licensing, Google/cloud sync, loans, investments, fines module,
> charts, user roles, Excel import, settlement) are not in this branch at all.

## What follows the society's documents

| Document | In the app |
|---|---|
| Principles, rule 6: monthly subscription due by the **15th**; late payment **Tk 100** fine | *Settings* hold the due day (15) and fine (100). A deposit entered after the due day gets the fine added automatically, and the *Fines* screen tracks every fine until it is collected or waived. |
| Principles, rule 7: **3 months** unpaid in a row puts membership at risk | *Members* shows months unpaid per member, and a warning banner for anyone with 3 or more in a row. It only warns; the committee decides. |
| Principles, rule 8: no loans from the fund | There is no loan feature. |
| Monthly sheet "সদস্যের চাঁদা জমার হিসাব" (serial, name, date, amount, depositor no., total) | *Monthly entries*: one row per member for the chosen month, depositor number by order of deposit, month total, print / PDF / Excel. |
| Member ID sheet (month, date, method, monthly deposit, carried-forward total) | *Members → Ledger*: one member's deposits with the running total. Printable. |
| "Dutch-Bangla Bank" in the deposit method column | Payment method on every entry (default is editable). |
| Signature lines (President, General Secretary, Treasurer) | Printed at the foot of every sheet. |

The monthly sheet and ledger reproduce the society's figures: the November 2025 sheet totals ৳84,100 and member No. 1's
ledger runs ৳2,000 → 4,000 → 8,000 → 10,000 → 12,315 (both are in the test suite, with made-up names).

### Opening balance

When adding a member you can enter what they had already deposited before the app (the carried-forward "জের" on the society's ID sheets). It is
added to **total collection** and to the **balance in hand**, it starts the member's **ledger** (the running total begins there), and it is
shown on its own line in the ledger. It is *not* part of any month's collection, and it does not change unpaid months or fines. It can be
corrected later by editing the member.

### Expenses and the balance

- An expense has a date, a category, an optional description and an amount (whole Taka). The Expenses screen shows one month at a time with its total, plus the all-time total.
- **Balance in hand** = total collection (fines included) − total expenses. If more has been spent than collected it shows as a negative number in red, never hidden.
- Expenses are part of every backup and restore.

### Late fines

A fine (default ৳100, set in Settings) is charged **per member per month** when that month's subscription was paid after the due day, or is still unpaid once the due day has passed. The Fines screen is the fine book:

```
balance = charged − collected − waived
```

- **Collect** opens an entry with subscription ৳0 and the fine amount filled in. A deposit that is only a fine never counts as that month's subscription, so the month stays unpaid until the subscription itself is paid.
- A fine paid together with the subscription (the sheets' 2,000 + 100 = 2,100) is the same thing: it is collected.
- **Waive** writes off what is still owed (after a confirmation); **Undo waiver** brings it back. Nothing is deleted, so the book always adds up.
- Fines use the amount currently in Settings. If more fine was taken by hand than the rule asks, the charge is raised to match so a balance is never negative.
- A member marked inactive is charged only for months that have deposits, so someone who left does not keep building fines.

### Typing amounts

Amount boxes are plain digit boxes (Bangla digits are accepted). They deliberately are *not* the browser's number boxes, which change a typed value by 1 for every mouse-wheel notch or arrow key, so a typed 2000 could silently become 1998.

### Removing or editing a member

- **Edit** shows the member's deposits and opening balance, and previews what a changed opening balance does to the total collection. Individual deposits are corrected or deleted from the member's **Ledger** or the monthly sheet.
- **Remove member** offers two outcomes and shows the books before and after: *the member is leaving* (history stays, the member becomes inactive; money paid back is recorded as an expense in the category *Member refund*, so the balance falls by exactly that amount) or *added by mistake* (the member and all their deposits, opening balance and waivers are deleted, so collection and balance fall by their total; a safety backup is saved first).
- A member who holds money (deposits or an opening balance) can never just vanish from the totals.

### How the numbers are defined

- **Total collection** = every deposit ever entered, fines included (as the printed sheets do).
- **This month's collection** = deposits whose *subscription month* is the current month. This matches the society's
  monthly sheets, which list money paid on 29/09 on the *October* sheet. The tile says which month it is.
- A member's month counts as **unpaid** once that month's due day has passed and the member has no deposit for it.
  A member's first subscription month can be set, so nothing earlier is counted against a new member.
- Paying on the due day itself is on time. Paying after it is late (one flat fine per late month's subscription, as on the sheets).
- A member who pays two months together enters two deposits (one per month); a member with two shares enters one larger deposit.
- A member who already has deposits cannot be deleted (their history must stay complete). Make them **inactive** instead;
  they disappear from the monthly list but keep their ledger.

## Using it

0. Once, by the administrator: set up Supabase (see [docs/AUTH.md](docs/AUTH.md)). Everyone then signs in with their own account, with the internet on.
1. Copy `EkotaShongho-<version>-x64.exe` (64-bit) or `...-ia32.exe` (32-bit) to a folder or a USB stick and double-click it. Not sure which? The `-both` file chooses by itself but is twice the size.
2. **Members → New member** for each member.
3. **Monthly entries → New entry** for every deposit (or **Add** beside a member's row).
4. **Settings & backup → Save a copy…** now and then, to a USB stick.

Windows may show a "Windows protected your PC" notice the first time because the file is not code-signed. Choose
*More info → Run anyway*.

### Where the data is

`EkotaShongho-Data\` beside the `.exe` holds `data.json` (everything) and `Backups\`. To move to another computer,
copy the `.exe` together with that folder. (Earlier versions called the folder `BondhuFundBasic-Data`; the app renames it by itself on first start, with everything inside.) If the `.exe` sits somewhere Windows does not allow writing, the data goes to
`%APPDATA%\Bondhu Fund Basic\data` instead (Settings shows the exact path).

### Backups (local only)

- **Delete all data** (Settings & backup, red section): removes every member, deposit, fine and expense and starts again from nothing. Settings and sign-in stay. It needs you to type `DELETE`, first saves a **Before a delete** backup (restorable from the list), and does not touch existing backup files.

- An automatic backup file for each day, keeping the newest 14 days (switch off or change in Settings).
- **Back up now**, **Save a copy…** (any folder or USB stick), **Restore from file…**, and a list of saved backups to restore from.
- Restoring checks the file first and keeps today's data as a "before restore" backup, so a restore can be undone.
- If `data.json` is ever damaged, it is set aside (never deleted) and the newest readable backup is loaded automatically.

## Developing

```bash
npm install
npm test            # accounting rules, data store, sign-in session logic, and the Supabase SQL on a real Postgres engine
npm run typecheck
npm run electron:dev   # live-reload dev app (uses %APPDATA%\Bondhu Fund Basic\data)
npm run dist        # builds release/EkotaShongho-<version>-x64.exe and -ia32.exe (and one combined file)
npm run dist:x64    # 64-bit only
npm run dist:ia32   # 32-bit only
```

Layout:

```
shared/accounting.ts   the rules (due day, fine, ledger, sheet, unpaid months), pure functions
shared/types.ts        data types and the defaults
electron/store.ts      data file, validation, atomic saves, backups (no Electron imports, unit-tested)
electron/main.ts       window, data folder choice, IPC, CSV/PDF/print
src/                   React screens (Home, Entries, Members, Ledger, Settings) and the Bangla/English text
scripts/run-tests.js   test suite
```

All text lives in `src/lib/i18n.ts` as `[Bangla, English]` pairs. Money is whole Taka. Dates are stored as `YYYY-MM-DD`
and months as `YYYY-MM`.

## Not included on purpose

Final
settlement and member exit, loans, investments, charts and dashboards, Excel member import, cloud or Google
backup, licensing.
