/**
 * Tests for the accounting rules and the data store. Run with `npm test`.
 * Several expected values come straight from the Swapno Bilash deposit sheets and member ID ledger.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bfb-test-'));
esbuild.buildSync({
  absWorkingDir: root,
  entryPoints: { accounting: 'shared/accounting.ts', store: 'electron/store.ts', format: 'src/lib/format.ts', session: 'electron/session.ts', authclient: 'electron/auth.ts', datadir: 'electron/datadir.ts' },
  outdir: out, bundle: true, platform: 'node', format: 'cjs', target: 'node20', logLevel: 'warning',
});
const A = require(path.join(out, 'accounting.js'));
const S = require(path.join(out, 'store.js'));
const F = require(path.join(out, 'format.js'));
const SES = require(path.join(out, 'session.js'));
const AC = require(path.join(out, 'authclient.js'));
const DD = require(path.join(out, 'datadir.js'));

let passed = 0;
const failures = [];
let chain = Promise.resolve();   // async tests run one after another, in order
function test(name, fn) {
  const ok = () => { passed++; console.log('  ok   ' + name); };
  const bad = e => { failures.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message || e)); };
  chain = chain.then(() => { try { const r = fn(); return r && r.then ? r.then(ok, bad) : ok(); } catch (e) { bad(e); } });
}
const code = fn => { try { fn(); } catch (e) { return e.code || e.message; } return null; };

// ---------------------------------------------------------------- dates & the 15th rule
console.log('Dates and the due-day rule');
test('due date is the 15th, and a due day of 31 means the last day of a short month', () => {
  assert.equal(A.dueDateOf('2025-11', 15), '2025-11-15');
  assert.equal(A.dueDateOf('2026-02', 31), '2026-02-28');
  assert.equal(A.dueDateOf('2028-02', 31), '2028-02-29');
});
test('paying ON the 15th is on time, the 16th is late', () => {
  assert.equal(A.isLate('2025-11-15', '2025-11', 15), false);   // paid on 15/11/2025 for November 2025, Tk 2,000 (from the sheet)
  assert.equal(A.isLate('2025-11-16', '2025-11', 15), true);
});
test('early payment in the previous month is not late (sheets list 29/09/2025 on the October sheet)', () => {
  assert.equal(A.isLate('2025-09-29', '2025-10', 15), false);
});
test('late payments from the real sheets get a Tk 100 fine, on-time ones none', () => {
  const s = { dueDay: 15, lateFine: 100 };
  assert.equal(A.suggestFine('2025-12-02', '2025-11', s), 100);   // paid 02/12/2025 for November 2025, Tk 2,100 (from the sheet)
  assert.equal(A.suggestFine('2026-04-15', '2026-03', s), 100);   // a late March 2026 payment (paid in April)
  assert.equal(A.suggestFine('2026-06-13', '2026-04', s), 100);   // very late is still one flat Tk 100 on the sheets
  assert.equal(A.suggestFine('2025-11-11', '2025-11', s), 0);     // paid 11/11/2025 for November 2025
  assert.equal(A.suggestFine('', '2025-11', s), 0);
});
test('month arithmetic', () => {
  assert.equal(A.addMonths('2025-12', 1), '2026-01');
  assert.equal(A.addMonths('2026-01', -1), '2025-12');
  assert.equal(A.addMonths('2026-01', -13), '2024-12');
  assert.deepEqual(A.monthsBetween('2025-11', '2026-02'), ['2025-11', '2025-12', '2026-01', '2026-02']);
  assert.deepEqual(A.monthsBetween('2026-02', '2026-01'), []);
});
test('date and month validation', () => {
  assert.equal(A.isValidDate('2026-02-29'), false);
  assert.equal(A.isValidDate('2028-02-29'), true);
  assert.equal(A.isValidDate('2026-13-01'), false);
  assert.equal(A.isValidDate('26-01-01'), false);
  assert.equal(A.isValidMonth('2026-00'), false);
  assert.equal(A.isValidMonth('2026-12'), true);
});

// ---------------------------------------------------------------- totals, sheet, ledger
console.log('Totals, monthly sheet and member ledger');
const mk = (id, memberId, month, date, amount, fine = 0) => ({ id, memberId, month, date, amount, fine, method: 'Dutch-Bangla Bank', note: '', createdAt: '' });
const member = (id, no, name, joined = '2025-10', active = true) => ({ id, no, name, mobile: '', occupation: '', joined, monthly: 2000, active, createdAt: '' });

test('November 2025 sheet from the document totals Tk 84,100', () => {
  // rows 1-28 paid 2,000 (row 18 paid 2,100 late); the member in rows 29-30 made one deposit of 4,000; rows 31-36 paid 4,000 each
  const entries = [];
  let id = 1;
  for (let no = 1; no <= 28; no++) entries.push(mk(id++, no, '2025-11', '2025-11-10', no === 18 ? 2100 : 2000, no === 18 ? 100 : 0));
  entries.push(mk(id++, 29, '2025-11', '2025-11-14', 4000));
  for (let no = 31; no <= 36; no++) entries.push(mk(id++, no, '2025-11', '2025-11-10', 4000));
  assert.equal(A.monthCollection(entries, '2025-11'), 84100);
  assert.equal(A.sumFine(entries.filter(e => e.month === '2025-11')), 100);
});
test('total collection adds every month, this-month collection only that month', () => {
  const entries = [mk(1, 1, '2025-10', '2025-09-29', 2000), mk(2, 1, '2025-11', '2025-11-11', 2000), mk(3, 2, '2025-11', '2025-11-12', 2100, 100)];
  assert.equal(A.totalCollection(entries), 6100);
  assert.equal(A.monthCollection(entries, '2025-10'), 2000);
  assert.equal(A.monthCollection(entries, '2025-11'), 4100);
  assert.equal(A.monthCollection(entries, '2026-01'), 0);
  assert.equal(A.totalCollection([]), 0);
});
test("member No. 1's ID ledger runs 2,000 → 4,000 → 8,000 → 10,000 → 12,315", () => {
  const entries = [
    mk(5, 1, '2026-02', '2026-02-14', 2000), mk(1, 1, '2025-10', '2025-09-29', 2000), mk(2, 1, '2025-11', '2025-11-11', 2000),
    mk(4, 1, '2026-01', '2026-01-10', 4000), mk(6, 1, '2026-03', '2026-03-10', 2315), mk(9, 2, '2026-03', '2026-03-10', 99999),
  ];
  const rows = A.ledgerOf(entries, 1);
  assert.deepEqual(rows.map(r => r.running), [2000, 4000, 8000, 10000, 12315]);
  assert.deepEqual(rows.map(r => r.entry.month), ['2025-10', '2025-11', '2026-01', '2026-02', '2026-03']);
});
test('depositor numbers follow the order the money came in; ties keep entry order', () => {
  const e = [mk(1, 1, '2025-10', '2025-09-29', 2000), mk(2, 2, '2025-10', '2025-09-29', 2000), mk(3, 3, '2025-10', '2025-09-30', 2000), mk(4, 4, '2025-10', '2025-09-28', 2000)];
  const n = A.depositNumbers(e);
  assert.deepEqual([4, 1, 2, 3].map(i => n.get(i)), [1, 2, 3, 4]);
});
test('monthly sheet lists active members, hides inactive and not-yet-joined, repeats a member with two deposits', () => {
  const members = [member(1, 1, 'A'), member(2, 2, 'B'), member(3, 3, 'C', '2025-10', false), member(4, 4, 'D', '2025-12'), member(5, 5, 'E', '2025-10', false)];
  const entries = [mk(1, 1, '2025-11', '2025-11-02', 1000), mk(2, 1, '2025-11', '2025-11-09', 1000), mk(3, 5, '2025-11', '2025-11-03', 2000)];
  const rows = A.sheetRows(members, entries, '2025-11');
  assert.deepEqual(rows.map(r => [r.member.name, r.entry ? r.entry.id : null]), [['A', 1], ['A', 2], ['B', null], ['E', 3]]);
  assert.deepEqual(rows.map(r => r.deposit), [1, 3, null, 2]);
});
test('totals per member', () => {
  const m = A.totalsByMember([mk(1, 1, '2025-10', '2025-10-01', 2000), mk(2, 1, '2025-11', '2025-11-01', 2100), mk(3, 2, '2025-11', '2025-11-01', 5)]);
  assert.equal(m.get(1), 4100); assert.equal(m.get(2), 5); assert.equal(m.get(3), undefined);
});

console.log('Missed months (rule 7: three in a row)');
test('only months whose 15th has passed count as unpaid', () => {
  const m = member(1, 1, 'A', '2026-01');
  const e = [mk(1, 1, '2026-01', '2026-01-10', 2000)];
  assert.deepEqual(A.unpaidMonths(m, e, '2026-05-10', 15), ['2026-02', '2026-03', '2026-04']);   // May is not overdue yet
  assert.deepEqual(A.unpaidMonths(m, e, '2026-05-15', 15), ['2026-02', '2026-03', '2026-04']);   // the 15th itself is still on time
  assert.deepEqual(A.unpaidMonths(m, e, '2026-05-16', 15), ['2026-02', '2026-03', '2026-04', '2026-05']);
  assert.equal(A.missedInARow(m, e, '2026-05-10', 15), 3);
  assert.equal(A.missedInARow(m, e, '2026-05-16', 15), 4);
});
test('a payment breaks the run; months before joining are never counted', () => {
  const m = member(1, 1, 'A', '2026-01');
  const e = [mk(1, 1, '2026-01', '2026-01-10', 2000), mk(2, 1, '2026-03', '2026-03-10', 2000)];
  assert.equal(A.missedInARow(m, e, '2026-05-10', 15), 1);
  assert.deepEqual(A.unpaidMonths(member(2, 2, 'B', '2026-04'), [], '2026-05-10', 15), ['2026-04']);
  assert.equal(A.missedInARow(member(3, 3, 'C', '2026-06'), [], '2026-05-10', 15), 0);
});
test('status of a month nobody has paid yet', () => {
  assert.equal(A.dueStatus('2026-06', '2026-05-10', 15), 'upcoming');
  assert.equal(A.dueStatus('2026-05', '2026-05-10', 15), 'due');
  assert.equal(A.dueStatus('2026-05', '2026-05-16', 15), 'overdue');
  assert.equal(A.dueStatus('2026-04', '2026-05-01', 15), 'overdue');
});


// ---------------------------------------------------------------- typed dates, numbers, CSV
console.log('Typed dates, Bangla formatting and CSV');
test('typed dates are always day/month/year, in Latin or Bangla digits', () => {
  assert.equal(F.parseDateInput('15/10/2026'), '2026-10-15');
  assert.equal(F.parseDateInput('5-1-2026'), '2026-01-05');
  assert.equal(F.parseDateInput('05.01.2026'), '2026-01-05');
  assert.equal(F.parseDateInput('১৫/১০/২০২৬'), '2026-10-15');
  assert.equal(F.parseDateInput('10/20/2026'), '');          // month 20 does not exist: US order is never guessed
  assert.equal(F.parseDateInput('12/10/2026'), '2026-10-12'); // ...and 12/10 is the 12th of October, not December 10th
  assert.equal(F.parseDateInput('31/02/2026'), '');
  assert.equal(F.parseDateInput('15/10/26'), '');
  assert.equal(F.parseDateInput('15/10'), '');
  assert.equal(F.parseDateInput(''), '');
  assert.equal(F.parseDateInput('abc'), '');
});
test('money, dates and months in Bangla and English', () => {
  const bn = F.makeFmt('bn'), en = F.makeFmt('en');
  assert.equal(bn.money(84100), '৳৮৪,১০০');
  assert.equal(bn.money(120000), '৳১,২০,০০০');               // lakh grouping, as people write it
  assert.equal(en.money(12315), '৳12,315');
  assert.equal(bn.date('2025-11-14'), '১৪/১১/২০২৫');
  assert.equal(en.date('2025-11-14'), '14/11/2025');
  assert.equal(bn.month('2025-10'), 'অক্টোবর ২০২৫');
  assert.equal(en.month('2025-10'), 'October 2025');
  assert.match(bn.monthName(1), /^জানুয়ার[িী]$/);               // the system's locale data picks either spelling
  assert.equal(bn.monthName(10), 'অক্টোবর');
  assert.equal(en.monthName(12), 'December');
});
test('CSV cells are quoted correctly and cannot run as spreadsheet formulas', () => {
  assert.equal(F.csvCell('plain'), 'plain');
  assert.equal(F.csvCell('a,b'), '"a,b"');
  assert.equal(F.csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(F.csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(F.csvCell('+8801700000000'), '+8801700000000');   // a phone number stays a phone number
  assert.equal(F.csvCell(-5), '-5');
  assert.equal(F.toCsv([['No', 'Name'], [1, 'স্বপ্ন']]), 'No,Name\r\n1,স্বপ্ন');
});


// ---------------------------------------------------------------- sign-in session
console.log('Sign-in session (12 hours, online or offline)');
const H = 3600 * 1000;
const goodReply = (over = {}) => ({ ok: true, token: 't'.repeat(64), expires_at: '2026-12-07T04:00:00Z', server_time: '2026-12-06T16:00:00Z', user: { username: 'test_user', name: 'Test User', role: 'user' }, ...over });
function rig(opts = {}) {
  const calls = { login: 0, check: 0, logout: [] };
  const clock = { w: 1_000_000_000_000, m: 5_000, wall() { return this.w; }, mono() { return this.m; } };
  const ended = [];
  const client = {
    configured: opts.configured !== false,
    reply: opts.reply !== undefined ? opts.reply : goodReply(), checkReply: { ok: true }, loginErr: null, checkErr: null, delay: 0,
    async login() { calls.login++; if (this.loginErr) throw this.loginErr; return this.reply; },
    async check() { calls.check++; if (this.delay) await new Promise(r => setTimeout(r, this.delay)); if (this.checkErr) throw this.checkErr; return this.checkReply; },
    async logout(t) { calls.logout.push(t); return { ok: true }; },
  };
  const sm = new SES.SessionManager(client, clock, 'TEST-PC', r => ended.push(r));
  const tick = ms => { clock.w += ms; clock.m += ms; };
  return { sm, client, clock, calls, ended, tick };
}
test('a good sign-in starts a session of 12 hours', async () => {
  const { sm } = rig();
  const r = await sm.login('  test_user ', 'pw');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value.user, { username: 'test_user', name: 'Test User', role: 'user' });
  assert.equal(r.value.signedIn, true);
  assert.equal(r.value.remainingMs, 12 * H);
  assert.equal(sm.user().username, 'test_user');
});
test('failures are short codes; a stranger learns nothing extra', async () => {
  const cases = [
    [{ ok: false, error: 'invalid' }, 'invalid'], [{ ok: false, error: 'inactive' }, 'inactive'],
    [{ ok: false, error: 'locked_out', retry_seconds: 540 }, 'locked_out|540'], [{ ok: false, error: 'app_disabled', message: 'Call Iqbal Labs' }, 'app_disabled|Call Iqbal Labs'],
    [{ ok: false, error: 'something_new' }, 'unexpected'], [null, 'unexpected'],
    [goodReply({ token: 'short' }), 'unexpected'], [goodReply({ user: { username: 'x', role: 'root' } }), 'unexpected'], [goodReply({ user: null }), 'unexpected'],
  ];
  for (const [reply, want] of cases) {
    const { sm, client } = rig({ reply });
    const r = await sm.login('u', 'p');
    assert.deepEqual([r.ok, r.error], [false, want]);
    assert.equal(sm.user(), null);
    assert.equal(client.configured, true);
  }
});
test('no connection, an unset-up server and an unconfigured build each have their own message', async () => {
  let t = rig(); t.client.loginErr = new SES.NetworkError('down');
  assert.equal((await t.sm.login('u', 'p')).error, 'offline');
  t = rig(); t.client.loginErr = new SES.SetupError('missing');
  assert.equal((await t.sm.login('u', 'p')).error, 'not_set_up');
  t = rig(); t.client.loginErr = new Error('weird');
  assert.equal((await t.sm.login('u', 'p')).error, 'unexpected');
  t = rig({ configured: false });
  assert.equal((await t.sm.login('u', 'p')).error, 'not_configured');
  assert.equal(t.calls.login, 0);
  assert.equal(t.sm.state().configured, false);
});
test('the session ends exactly at 12 hours, and says so', async () => {
  const { sm, tick, ended } = rig();
  await sm.login('u', 'p');
  tick(12 * H - 1);
  assert.equal(sm.expireIfDue(), false);
  assert.equal(sm.state().remainingMs, 1);
  tick(1);
  assert.equal(sm.expireIfDue(), true);
  assert.deepEqual(ended, ['expired']);
  assert.equal(sm.user(), null);
  assert.equal(sm.state().signedIn, false);
  assert.equal(sm.expireIfDue(), false);
});
test('setting the PC clock back does not extend the session', async () => {
  const { sm, clock, ended } = rig();
  await sm.login('u', 'p');
  clock.m += 6 * H; clock.w -= 5 * H;                        // 6 real hours pass while the date is moved back 5 hours
  assert.equal(sm.remainingMs(), 6 * H);
  clock.m += 6 * H; clock.w -= 5 * H;
  assert.equal(sm.expireIfDue(), true);
  assert.deepEqual(ended, ['expired']);
});
test('a computer that sleeps through the 12 hours is signed out when it wakes', async () => {
  const { sm, clock } = rig();
  await sm.login('u', 'p');
  clock.w += 13 * H; clock.m += 60_000;                      // the monotonic timer barely moved (sleep), the date jumped
  assert.equal(sm.expireIfDue(), true);
});
test('a server that grants less than 12 hours is respected', async () => {
  const { sm } = rig({ reply: goodReply({ expires_at: '2026-12-06T17:00:00Z', server_time: '2026-12-06T16:00:00Z' }) });
  await sm.login('u', 'p');
  assert.equal(sm.remainingMs(), 1 * H);
  const long = rig({ reply: goodReply({ expires_at: '2027-01-01T00:00:00Z' }) });
  await long.sm.login('u', 'p');
  assert.equal(long.sm.remainingMs(), 12 * H);               // never more than 12 hours
});
test('an online check keeps a good session; each refusal reason signs the user out with that reason', async () => {
  for (const [reply, want] of [[{ ok: false, error: 'inactive' }, 'inactive'], [{ ok: false, error: 'expired' }, 'expired'], [{ ok: false, error: 'ended' }, 'ended'],
    [{ ok: false, error: 'invalid' }, 'invalid'], [{ ok: false, error: 'app_disabled', message: 'Off for now' }, 'app_disabled|Off for now'], [null, 'invalid']]) {
    const t = rig();
    await t.sm.login('u', 'p');
    assert.equal(await t.sm.check(), 'ok');
    assert.equal(t.sm.user().username, 'test_user');
    t.client.checkReply = reply;
    assert.equal(await t.sm.check(), 'ended');
    assert.deepEqual(t.ended, [want]);
    assert.equal(t.sm.user(), null);
    assert.equal(t.calls.logout.length, 1);                  // the server is told, best effort
  }
});
test('offline: a failed check keeps the session going until its 12 hours', async () => {
  const t = rig();
  await t.sm.login('u', 'p');
  t.client.checkErr = new SES.NetworkError('down');
  assert.equal(await t.sm.check(), 'offline');
  assert.equal(await t.sm.check(), 'offline');
  assert.equal(t.sm.user().username, 'test_user');
  assert.deepEqual(t.ended, []);
  t.tick(12 * H);
  assert.equal(t.sm.expireIfDue(), true);
});
test('only one check runs at a time, and a check that finishes after sign-out changes nothing', async () => {
  const t = rig();
  await t.sm.login('u', 'p');
  t.client.delay = 20;
  const [a, b] = await Promise.all([t.sm.check(), t.sm.check()]);
  assert.deepEqual([a, b], ['ok', 'ok']);
  assert.equal(t.calls.check, 1);
  t.client.checkReply = { ok: false, error: 'inactive' };
  const late = t.sm.check();
  await t.sm.logout();
  assert.equal(await late, 'ended');
  assert.deepEqual(t.ended, []);                              // signing out was the user's own doing, so no "ended" notice
});
test('sign-out clears the session and tells the server; checking with no session says ended', async () => {
  const t = rig();
  await t.sm.login('u', 'p');
  await t.sm.logout();
  assert.equal(t.sm.user(), null);
  assert.equal(t.sm.token(), null);
  assert.equal(t.calls.logout.length, 1);
  assert.equal(await t.sm.check(), 'ended');
  assert.deepEqual(t.sm.state(), { signedIn: false, user: null, remainingMs: 0, configured: true });
});
test('signing in again replaces the old session and releases its token', async () => {
  const t = rig();
  await t.sm.login('u', 'p');
  const first = t.sm.token();
  t.client.reply = goodReply({ token: 'n'.repeat(64) });
  await t.sm.login('u', 'p');
  assert.equal(t.sm.token(), 'n'.repeat(64));
  assert.deepEqual(t.calls.logout, [first]);
});

console.log('Supabase client');
const okFetch = (status, body, seen = []) => async (url, init) => { seen.push({ url, init }); return { status, ok: status >= 200 && status < 300, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) }; };
test('the client sends only the public key, to the right address, with named arguments', async () => {
  const seen = [];
  const c = new AC.AuthClient({ url: 'https://abc.supabase.co/', key: 'sb_publishable_x' }, okFetch(200, { ok: true }, seen));
  assert.equal(c.configured, true);
  await c.login('me', 'pw', 'PC');
  assert.equal(seen[0].url, 'https://abc.supabase.co/rest/v1/rpc/bfb_login');
  assert.deepEqual(JSON.parse(seen[0].init.body), { p_login: 'me', p_password: 'pw', p_device: 'PC' });
  assert.deepEqual(Object.keys(seen[0].init.headers).sort(), ['apikey', 'content-type']);   // no Authorization header, no other secret
  assert.equal(seen[0].init.headers.apikey, 'sb_publishable_x');
  await c.adminSetDisabled('tok', true, 'm');
  assert.deepEqual(JSON.parse(seen[1].init.body), { p_token: 'tok', p_disabled: true, p_message: 'm' });
});
test('an address that is missing, not a URL, or not encrypted means "not configured"', () => {
  const f = okFetch(200, {});
  assert.equal(new AC.AuthClient({ url: '', key: 'k' }, f).configured, false);
  assert.equal(new AC.AuthClient({ url: 'not a url', key: 'k' }, f).configured, false);
  assert.equal(new AC.AuthClient({ url: 'http://evil.example.com', key: 'k' }, f).configured, false);   // plain http to the internet is refused
  assert.equal(new AC.AuthClient({ url: 'https://abc.supabase.co', key: '' }, f).configured, false);
  assert.equal(new AC.AuthClient({ url: 'http://127.0.0.1:54321', key: 'k' }, f).configured, true);       // this computer only (tests)
});
test('errors: missing function, server down, no network, timeout and nonsense each map to the right kind', async () => {
  const mk = f => new AC.AuthClient({ url: 'https://abc.supabase.co', key: 'k' }, f, 40);
  await assert.rejects(mk(okFetch(404, { code: 'PGRST202' })).check('t'), e => e instanceof AC.SetupError);
  await assert.rejects(mk(okFetch(503, 'x')).check('t'), e => e instanceof AC.NetworkError);
  await assert.rejects(mk(okFetch(429, 'x')).check('t'), e => e instanceof AC.NetworkError);
  await assert.rejects(mk(async () => { throw new TypeError('fetch failed'); }).check('t'), e => e instanceof AC.NetworkError);
  await assert.rejects(mk((u, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))))).check('t'), e => e instanceof AC.NetworkError);
  await assert.rejects(mk(okFetch(200, 'not json')).check('t'), e => !(e instanceof AC.NetworkError) && !(e instanceof AC.SetupError));
  await assert.rejects(mk(okFetch(401, { message: 'Invalid API key' })).check('t'), e => !(e instanceof AC.NetworkError));
});

// ---------------------------------------------------------------- the store
console.log('Data store');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bfb-store-'));
const open = (dir = tmp()) => { const s = new S.Store(dir, path.join(dir, 'Backups')); const r = s.load(); return { s, dir, r }; };
const mi = (o = {}) => ({ name: 'Test Member One', mobile: '01700-000001', occupation: 'Engineer', joined: '2025-10', monthly: 2000, active: true, ...o });
const ei = (memberId, o = {}) => ({ memberId, month: '2025-10', date: '2025-09-29', amount: 2000, fine: 0, method: 'Dutch-Bangla Bank', note: '', ...o });

test('a new data folder starts empty with the defaults from the principles', () => {
  const { s, r } = open();
  assert.equal(r.status, 'new');
  assert.deepEqual([s.db.settings.dueDay, s.db.settings.lateFine, s.db.settings.defaultMonthly], [15, 100, 2000]);
});
test('add member, ID numbers count up, rename keeps the ID number and the history', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  const b = s.saveMember(mi({ name: 'Test Member Two' }));
  assert.deepEqual([a.no, b.no], [1, 2]);
  s.saveEntry(ei(a.id));
  const renamed = s.saveMember({ ...mi({ name: 'Test Member One (renamed)' }), id: a.id });
  assert.equal(renamed.no, 1);
  assert.equal(s.db.members.find(m => m.id === a.id).name, 'Test Member One (renamed)');
  assert.equal(s.db.entries.length, 1);
});
test('member rules: name required, no duplicate names, mobile and monthly checked', () => {
  const { s } = open();
  s.saveMember(mi());
  assert.equal(code(() => s.saveMember(mi({ name: '   ' }))), 'name_required');
  assert.equal(code(() => s.saveMember(mi({ name: ' test  member one ' }))), 'name_duplicate');
  assert.equal(code(() => s.saveMember(mi({ name: 'X', mobile: 'abc' }))), 'mobile_invalid');
  assert.equal(code(() => s.saveMember(mi({ name: 'X', monthly: -1 }))), 'monthly_invalid');
  assert.equal(code(() => s.saveMember(mi({ name: 'X', monthly: 10.5 }))), 'monthly_invalid');
  assert.equal(code(() => s.saveMember(mi({ name: 'X', joined: '2025-13' }))), 'joined_invalid');
  assert.equal(code(() => s.saveMember({ ...mi({ name: 'X' }), id: 999 })), 'member_not_found');
  assert.equal(s.db.members.length, 1);
});
test('a member can be renamed to their own name, and a member without deposits can be deleted', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  s.saveMember({ ...mi(), id: a.id });
  s.deleteMember(a.id);
  assert.equal(s.db.members.length, 0);
});
test('a member with deposits cannot be deleted (history must stay complete)', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  s.saveEntry(ei(a.id));
  assert.equal(code(() => s.deleteMember(a.id)), 'member_has_entries');
  assert.equal(s.db.members.length, 1);
});
test('entry rules: amount, fine, month, date, member', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  assert.equal(code(() => s.saveEntry(ei(a.id, { amount: 0 }))), 'amount_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { amount: 12.5 }))), 'amount_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { amount: 1e10 }))), 'amount_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { fine: 2001 }))), 'fine_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { fine: -1 }))), 'fine_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { month: '2025-1' }))), 'month_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { date: '2025-02-30' }))), 'date_invalid');
  assert.equal(code(() => s.saveEntry(ei(777))), 'member_not_found');
  assert.equal(s.db.entries.length, 0);
  const e = s.saveEntry(ei(a.id, { amount: 2100, fine: 100, date: '2025-10-20' }));
  assert.deepEqual([e.amount, e.fine], [2100, 100]);
});
test('edit and delete an entry', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  const e = s.saveEntry(ei(a.id));
  s.saveEntry({ ...ei(a.id, { amount: 2500 }), id: e.id });
  assert.equal(s.db.entries[0].amount, 2500);
  assert.equal(code(() => s.saveEntry({ ...ei(a.id), id: 999 })), 'entry_not_found');
  s.deleteEntry(e.id);
  assert.equal(s.db.entries.length, 0);
  assert.equal(code(() => s.deleteEntry(e.id)), 'entry_not_found');
});
test('data survives closing and reopening; no temp file is left behind; ids never get reused', () => {
  const { s, dir } = open();
  const a = s.saveMember(mi());
  const e = s.saveEntry(ei(a.id));
  s.deleteEntry(e.id);
  const e2 = s.saveEntry(ei(a.id));
  assert.ok(e2.id > e.id);
  assert.equal(fs.existsSync(path.join(dir, 'data.json.tmp')), false);
  const again = open(dir);
  assert.equal(again.r.status, 'ok');
  assert.equal(again.s.db.members.length, 1);
  assert.equal(again.s.db.entries.length, 1);
  assert.ok(again.s.saveEntry(ei(a.id)).id > e2.id);
});
test('a failed save changes nothing in memory', () => {
  const { s } = open();
  s.saveMember(mi());
  const before = JSON.stringify(s.db.members);
  fs.mkdirSync(s.file + '.tmp');                                  // a folder where the temp file should go: the write must fail
  assert.throws(() => s.saveMember(mi({ name: 'Another' })));
  assert.equal(JSON.stringify(s.db.members), before);
});
test('settings are validated and saved', () => {
  const { s, dir } = open();
  s.saveSettings({ ...s.db.settings, orgName: '  My   Fund ', lateFine: 150, dueDay: 10, language: 'en' });
  assert.deepEqual([s.db.settings.orgName, s.db.settings.lateFine, s.db.settings.dueDay, s.db.settings.language], ['My Fund', 150, 10, 'en']);
  assert.equal(code(() => s.saveSettings({ ...s.db.settings, dueDay: 0 })), 'settings_invalid');
  assert.equal(code(() => s.saveSettings({ ...s.db.settings, dueDay: 32 })), 'settings_invalid');
  assert.equal(code(() => s.saveSettings({ ...s.db.settings, lateFine: -5 })), 'settings_invalid');
  assert.equal(code(() => s.saveSettings({ ...s.db.settings, language: 'fr' })), 'settings_invalid');
  assert.equal(open(dir).s.db.settings.lateFine, 150);
});

console.log('Local backup and restore');
test('manual backup, listing, and the automatic once-a-day backup', () => {
  const { s } = open();
  assert.equal(s.listBackups().length, 0);
  const a = s.saveMember(mi());                                    // first change of the day
  s.saveEntry(ei(a.id));
  const autos = s.listBackups().filter(b => b.kind === 'Auto');
  assert.equal(autos.length, 1);                                   // ...but only one for the day
  assert.equal(autos[0].fileName, `Auto_${A.todayISO()}.json`);
  assert.equal(S.parseDb(fs.readFileSync(path.join(s.backupsDir, autos[0].fileName), 'utf8')).entries.length, 1);   // and it holds the newest state, not the first
  s.saveEntry(ei(a.id, { month: '2025-11', date: '2025-11-02' }));
  assert.equal(S.parseDb(fs.readFileSync(path.join(s.backupsDir, autos[0].fileName), 'utf8')).entries.length, 2);
  const m = s.backupNow('Manual');
  assert.ok(m.fileName.startsWith('Manual_'));
  assert.equal(s.listBackups().filter(b => b.kind === 'Manual').length, 1);
});
test('automatic backup can be switched off', () => {
  const { s } = open();
  s.saveSettings({ ...s.db.settings, autoBackup: false });
  s.saveMember(mi());
  assert.equal(s.listBackups().filter(b => b.kind === 'Auto').length, 0);
});
test('restore brings the old data back and first saves today\'s data as a PreRestore backup', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  s.saveEntry(ei(a.id));
  const b = s.backupNow('Manual');
  s.saveEntry(ei(a.id, { month: '2025-11', date: '2025-11-02' }));
  s.saveMember(mi({ name: 'Later Member' }));
  assert.equal(s.db.entries.length, 2);
  s.restoreBackup(b.fileName);
  assert.equal(s.db.entries.length, 1);
  assert.equal(s.db.members.length, 1);
  assert.equal(s.listBackups().filter(x => x.kind === 'PreRestore').length, 1);
  const pre = s.listBackups().find(x => x.kind === 'PreRestore');
  assert.equal(S.parseDb(fs.readFileSync(path.join(s.backupsDir, pre.fileName), 'utf8')).entries.length, 2);   // nothing was lost by restoring
  assert.equal(s.saveEntry(ei(a.id, { month: '2025-12', date: '2025-12-02' })).id, 2);                             // numbering continues from the restored data
});
test('bad restore files are refused and change nothing', () => {
  const { s, dir } = open();
  const a = s.saveMember(mi());
  s.saveEntry(ei(a.id));
  const bad = [
    ['not json', 'hello'],
    ['wrong app', JSON.stringify({ app: 'other', schema: 1, members: [], entries: [], settings: {} })],
    ['entry of unknown member', JSON.stringify({ app: 'bondhu-fund-basic', schema: 1, settings: {}, members: [], entries: [{ id: 1, memberId: 5, month: '2025-10', date: '2025-10-01', amount: 5, fine: 0 }] })],
    ['fine bigger than amount', JSON.stringify({ app: 'bondhu-fund-basic', schema: 1, settings: {}, members: [{ id: 1, no: 1, name: 'A', joined: '2025-10', monthly: 1 }], entries: [{ id: 1, memberId: 1, month: '2025-10', date: '2025-10-01', amount: 5, fine: 9 }] })],
    ['from the future', JSON.stringify({ app: 'bondhu-fund-basic', schema: 99, settings: {}, members: [], entries: [] })],
  ];
  for (const [name, body] of bad) {
    const f = path.join(dir, 'bad.json');
    fs.writeFileSync(f, body);
    assert.equal(code(() => s.restoreFrom(f)), 'restore_invalid', name);
  }
  assert.equal(code(() => s.restoreFrom(path.join(dir, 'missing.json'))), 'file_not_found');
  assert.equal(code(() => s.restoreBackup('../data.json')), 'file_not_found');                                  // only files inside Backups
  assert.equal(s.db.members.length, 1);
  assert.equal(s.db.entries.length, 1);
});
test('a copy saved elsewhere (USB stick) can be restored on another computer', () => {
  const one = open(); const a = one.s.saveMember(mi()); one.s.saveEntry(ei(a.id));
  const usb = path.join(tmp(), 'copy.json');
  one.s.exportTo(usb);
  const two = open();
  two.s.restoreFrom(usb);
  assert.equal(two.s.db.members[0].name, 'Test Member One');
  assert.equal(two.s.db.entries.length, 1);
});
test('a damaged data file is set aside and the newest good backup is used', () => {
  const { s, dir } = open();
  const a = s.saveMember(mi());
  s.saveEntry(ei(a.id));
  fs.writeFileSync(s.file, '{ this is broken');
  const again = open(dir);
  assert.equal(again.r.status, 'recovered');
  assert.equal(again.s.db.entries.length, 1);
  assert.ok(fs.readdirSync(dir).some(f => f.startsWith('data.damaged-')));
  assert.equal(S.parseDb(fs.readFileSync(again.s.file, 'utf8')).members.length, 1);                              // and the recovered data was written back
});
test('a damaged data file with no backup starts empty but keeps the damaged file', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'data.json'), 'garbage');
  const { r, s } = open(dir);
  assert.equal(r.status, 'empty');
  assert.equal(s.db.members.length, 0);
  assert.ok(fs.readdirSync(dir).some(f => f.startsWith('data.damaged-')));
});
test('automatic backups are pruned to the number to keep', () => {
  const { s } = open();
  s.saveSettings({ ...s.db.settings, backupKeep: 2 });
  s.saveMember(mi());
  for (const d of ['2026-01-01', '2026-01-02', '2026-01-03']) {
    fs.writeFileSync(path.join(s.backupsDir, `Auto_${d}.json`), JSON.stringify(s.db));
    fs.utimesSync(path.join(s.backupsDir, `Auto_${d}.json`), new Date(d), new Date(d));
  }
  s.backupNow('Auto');
  assert.equal(s.listBackups().filter(b => b.kind === 'Auto').length, 2);
});


// ---------------------------------------------------------------- expenses and the fund balance
console.log('Expenses and fund balance');
const ex = (id, date, amount, category = 'Other') => ({ id, date, category, description: '', amount, createdAt: '' });
test('balance = everything collected (fines included) minus everything spent', () => {
  const entries = [mk(1, 1, '2026-10', '2026-10-10', 2000), mk(2, 2, '2026-10', '2026-10-20', 2100, 100)];
  const expenses = [ex(1, '2026-10-05', 500), ex(2, '2026-11-02', 300)];
  assert.equal(A.totalCollection(entries), 4100);
  assert.equal(A.totalExpenses(expenses), 800);
  assert.equal(A.fundBalance(entries, expenses), 3300);
  assert.equal(A.monthExpenses(expenses, '2026-10'), 500);
  assert.equal(A.monthExpenses(expenses, '2026-12'), 0);
  assert.equal(A.fundBalance([], [ex(1, '2026-10-05', 500)]), -500);      // overspending shows as a negative balance, never hidden
});

// ---------------------------------------------------------------- late fines
console.log('Late fines');
const rules = { dueDay: 15, lateFine: 100 };
const fr = (members, entries, waivers = [], today = '2026-12-06') => A.fineRows(members, entries, waivers, today, rules);
const row = (rows, id, month) => rows.find(r => r.member.id === id && r.month === month);
test('on-time payment owes no fine; late payment owes Tk 100; unpaid month past its 15th owes Tk 100', () => {
  const m = member(1, 1, 'A', '2026-09');
  const rows = fr([m], [mk(1, 1, '2026-09', '2026-09-15', 2000), mk(2, 1, '2026-10', '2026-10-16', 2000)]);   // Sep on the 15th, Oct on the 16th, Nov never
  assert.equal(row(rows, 1, '2026-09'), undefined);
  const oct = row(rows, 1, '2026-10');
  assert.deepEqual([oct.reason, oct.charged, oct.paid, oct.balance, oct.status], ['late', 100, 0, 100, 'due']);
  const nov = row(rows, 1, '2026-11');
  assert.deepEqual([nov.reason, nov.charged, nov.balance, nov.status], ['unpaid', 100, 100, 'due']);
  assert.equal(row(rows, 1, '2026-12'), undefined);                      // December's 15th has not come
});
test('paying the fine with the deposit clears it (the sheets show 2,000 + 100 = 2,100)', () => {
  const rows = fr([member(1, 1, 'A', '2026-10')], [mk(1, 1, '2026-10', '2026-10-20', 2100, 100)]);
  const r = row(rows, 1, '2026-10');
  assert.deepEqual([r.charged, r.paid, r.balance, r.status], [100, 100, 0, 'paid']);
});
test('a fine paid later on its own clears the fine but does NOT count as the month\'s subscription', () => {
  const m = member(1, 1, 'A', '2026-10');
  const entries = [mk(1, 1, '2026-10', '2026-10-20', 2000), mk(2, 1, '2026-10', '2026-11-02', 100, 100)];   // subscription late, fine paid separately
  const r = row(fr([m], entries), 1, '2026-10');
  assert.deepEqual([r.charged, r.paid, r.balance, r.status], [100, 100, 0, 'paid']);
  const onlyFine = [mk(1, 1, '2026-10', '2026-11-02', 100, 100)];
  assert.deepEqual(A.unpaidMonths(m, onlyFine, '2026-12-06', 15), ['2026-10', '2026-11']);                    // October is still unpaid
  assert.equal(row(fr([m], onlyFine), 1, '2026-10').reason, 'unpaid');
  assert.equal(A.missedInARow(m, onlyFine, '2026-12-06', 15), 2);
});
test('part-paid fine, then written off: the balance is always charged - paid - waived', () => {
  const m = member(1, 1, 'A', '2026-10');
  const entries = [mk(1, 1, '2026-10', '2026-10-20', 2040, 40)];
  let r = row(fr([m], entries), 1, '2026-10');
  assert.deepEqual([r.charged, r.paid, r.balance, r.status], [100, 40, 60, 'partial']);
  r = row(fr([m], entries, [{ id: 1, memberId: 1, month: '2026-10', amount: 60, createdAt: '' }]), 1, '2026-10');
  assert.deepEqual([r.charged, r.paid, r.waived, r.balance, r.status], [100, 40, 60, 0, 'paid']);
});
test('a fully waived fine shows as waived and drops out of what is owed', () => {
  const m = member(1, 1, 'A', '2026-10');
  const rows = fr([m], [mk(1, 1, '2026-10', '2026-10-20', 2000)], [{ id: 1, memberId: 1, month: '2026-10', amount: 100, createdAt: '' }], '2026-11-10');   // before November's 15th
  const r = row(rows, 1, '2026-10');
  assert.deepEqual([r.waived, r.balance, r.status], [100, 0, 'waived']);
  assert.deepEqual(A.fineTotals(rows), { charged: 100, paid: 0, waived: 100, balance: 0 });
});
test('fine received by hand above the rule is never shown as a negative balance', () => {
  const rows = fr([member(1, 1, 'A', '2026-10')], [mk(1, 1, '2026-10', '2026-10-10', 2150, 150)]);   // on time, but 150 of fine was taken
  const r = row(rows, 1, '2026-10');
  assert.deepEqual([r.charged, r.paid, r.balance], [150, 150, 0]);
});
test('an inactive member stops being charged for months with no deposits; members who joined later are not charged for earlier months', () => {
  const left = member(1, 1, 'Left', '2026-08', false);
  const late = member(2, 2, 'Joined late', '2026-11');
  const rows = fr([left, late], [mk(1, 1, '2026-08', '2026-08-10', 2000)]);
  assert.equal(rows.filter(r => r.member.id === 1).length, 0);
  assert.deepEqual(rows.filter(r => r.member.id === 2).map(r => r.month), ['2026-11']);
});
test('a zero fine setting charges nothing, and totals add up across members', () => {
  const m = member(1, 1, 'A', '2026-10');
  assert.equal(A.fineRows([m], [], [], '2026-12-06', { dueDay: 15, lateFine: 0 }).length, 0);
  const rows = fr([m, member(2, 2, 'B', '2026-11')], [mk(1, 1, '2026-10', '2026-10-30', 2100, 100)]);
  const t = A.fineTotals(rows);
  assert.deepEqual(t, { charged: 300, paid: 100, waived: 0, balance: 200 });   // A: Oct 100 paid, Nov 100 owed; B: Nov 100 owed
  assert.equal(t.charged - t.paid - t.waived, t.balance);
});
test('the monthly sheet still lists a member whose only deposit is a fine', () => {
  const rows = A.sheetRows([member(1, 1, 'A', '2026-10')], [mk(1, 1, '2026-10', '2026-11-02', 100, 100)], '2026-10');
  assert.deepEqual(rows.map(r => r.entry ? r.entry.id : null), [1, null]);
});

console.log('Expenses and fines in the store');
test('expense rules and edit/delete', () => {
  const { s } = open();
  const e = s.saveExpense({ date: '2026-10-05', category: ' Meeting ', description: 'Tea and snacks', amount: 850 });
  assert.equal(e.category, 'Meeting');
  assert.equal(code(() => s.saveExpense({ date: '2026-02-30', category: 'x', description: '', amount: 5 })), 'date_invalid');
  assert.equal(code(() => s.saveExpense({ date: '2026-10-05', category: 'x', description: '', amount: 0 })), 'amount_invalid');
  assert.equal(code(() => s.saveExpense({ date: '2026-10-05', category: 'x', description: '', amount: 5.5 })), 'amount_invalid');
  assert.equal(code(() => s.saveExpense({ date: '2026-10-05', category: '  ', description: '', amount: 5 })), 'category_required');
  s.saveExpense({ id: e.id, date: '2026-10-06', category: 'Meeting', description: 'x', amount: 900 });
  assert.equal(s.db.expenses.length, 1);
  assert.equal(s.db.expenses[0].amount, 900);
  assert.equal(code(() => s.saveExpense({ id: 99, date: '2026-10-06', category: 'a', description: '', amount: 1 })), 'expense_not_found');
  s.deleteExpense(e.id);
  assert.equal(s.db.expenses.length, 0);
  assert.equal(code(() => s.deleteExpense(e.id)), 'expense_not_found');
});
test('waive writes off exactly what is owed; unwaive brings it back; nothing owed cannot be waived', () => {
  const { s } = open();
  const a = s.saveMember(mi({ joined: '2020-01' }));
  const owed = () => A.fineTotals(A.fineRows(s.db.members, s.db.entries, s.db.waivers, A.todayISO(), s.db.settings)).balance;
  const before = owed();
  assert.ok(before >= 100 * 12);                                     // years of unpaid months, Tk 100 each
  assert.equal(code(() => s.waiveFine(a.id, '2020-01')), null);      // owed, so it can be written off
  assert.equal(s.db.waivers[0].amount, 100);
  assert.equal(owed(), before - 100);
  assert.equal(code(() => s.waiveFine(a.id, '2020-01')), 'waive_invalid');                                   // already written off
  s.unwaiveFine(a.id, '2020-01');
  assert.equal(owed(), before);
  assert.equal(code(() => s.unwaiveFine(a.id, '2020-01')), 'waive_invalid');
  assert.equal(code(() => s.waiveFine(a.id, '2999-13')), 'month_invalid');
  assert.equal(code(() => s.waiveFine(555, '2020-02')), 'waive_invalid');
});
test('deleting a member with no deposits also removes their waivers', () => {
  const { s } = open();
  const a = s.saveMember(mi({ joined: '2020-01' }));
  s.waiveFine(a.id, '2020-01');
  assert.equal(s.db.waivers.length, 1);
  s.deleteMember(a.id);
  assert.equal(s.db.waivers.length, 0);
});
test('expenses and waivers survive reopening and are part of backups and restores', () => {
  const { s, dir } = open();
  const a = s.saveMember(mi({ joined: '2020-01' }));
  s.saveExpense({ date: '2026-10-05', category: 'Bank charge', description: '', amount: 50 });
  s.waiveFine(a.id, '2020-01');
  const again = open(dir).s;
  assert.equal(again.db.expenses.length, 1);
  assert.equal(again.db.waivers.length, 1);
  const b = s.backupNow('Manual');
  s.saveExpense({ date: '2026-10-06', category: 'Other', description: '', amount: 70 });
  s.restoreBackup(b.fileName);
  assert.equal(s.db.expenses.length, 1);
  assert.equal(s.db.waivers.length, 1);
  assert.equal(s.saveExpense({ date: '2026-10-07', category: 'Other', description: '', amount: 5 }).id, 2);
});
test('a data file or backup from the first release (no expenses or waivers) still opens', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ app: 'bondhu-fund-basic', schema: 1, settings: {}, members: [{ id: 1, no: 1, name: 'Old Member', joined: '2025-10', monthly: 2000 }], entries: [{ id: 1, memberId: 1, month: '2025-10', date: '2025-10-01', amount: 2000, fine: 0 }], seq: { member: 1, entry: 1 } }));
  const { s, r } = open(dir);
  assert.equal(r.status, 'ok');
  assert.deepEqual([s.db.members.length, s.db.entries.length, s.db.expenses.length, s.db.waivers.length], [1, 1, 0, 0]);
  assert.equal(s.saveExpense({ date: '2026-10-07', category: 'Other', description: '', amount: 5 }).id, 1);
});
test('bad expenses or waivers in a restore file are refused', () => {
  const base = { app: 'bondhu-fund-basic', schema: 1, settings: {}, members: [{ id: 1, no: 1, name: 'A', joined: '2025-10', monthly: 1 }], entries: [] };
  assert.equal(code(() => S.parseDb(JSON.stringify({ ...base, expenses: [{ id: 1, date: '2026-10-01', amount: -5 }] }))), 'restore_invalid');
  assert.equal(code(() => S.parseDb(JSON.stringify({ ...base, waivers: [{ id: 1, memberId: 9, month: '2026-10', amount: 5 }] }))), 'restore_invalid');
  assert.equal(code(() => S.parseDb(JSON.stringify({ ...base, expenses: 'nope' }))), 'restore_invalid');
});


// ---------------------------------------------------------------- opening balance
console.log('Opening balance (money a member had deposited before the app)');
const mo = (id, no, opening, extra = {}) => ({ ...member(id, no, 'M' + id), opening, ...extra });
test('opening balances count in the total collection and the fund balance, but not in any month', () => {
  const members = [mo(1, 1, 4000), mo(2, 2, 0), mo(3, 3, 1500)];
  const entries = [mk(1, 1, '2026-10', '2026-10-05', 2000), mk(2, 2, '2026-10', '2026-10-06', 2100, 100)];
  assert.equal(A.totalOpening(members), 5500);
  assert.equal(A.totalCollection(entries, members), 9600);                 // 5,500 opening + 4,100 deposits
  assert.equal(A.totalCollection(entries), 4100);                          // old call without members still works
  assert.equal(A.monthCollection(entries, '2026-10'), 4100);               // this month's collection is deposits only
  assert.equal(A.fundBalance(entries, [ex(1, '2026-10-07', 600)], members), 9000);
  assert.equal(A.totalOpening([member(1, 1, 'No field')]), 0);             // members saved before this feature
});
test("a member's ledger and total start from the opening balance (the carry-forward on the ID sheet)", () => {
  const entries = [mk(1, 1, '2026-01', '2026-01-10', 4000), mk(2, 1, '2026-02', '2026-02-14', 2000), mk(3, 2, '2026-01', '2026-01-10', 99)];
  const rows = A.ledgerOf(entries, 1, 4000);
  assert.deepEqual(rows.map(r => r.running), [8000, 10000]);               // jer 4,000 -> 8,000 -> 10,000 as on the ID sheet
  assert.deepEqual(A.ledgerOf(entries, 1).map(r => r.running), [4000, 6000]);
  const totals = A.totalsByMember(entries, [mo(1, 1, 4000), mo(2, 2, 0), mo(3, 3, 700)]);
  assert.deepEqual([totals.get(1), totals.get(2), totals.get(3)], [10000, 99, 700]);
});
test('an opening balance does not hide or change unpaid months or fines', () => {
  const m = mo(1, 1, 50000, { joined: '2026-10' });
  assert.deepEqual(A.unpaidMonths(m, [], '2026-12-06', 15), ['2026-10', '2026-11']);
  assert.equal(A.fineRows([m], [], [], '2026-12-06', { dueDay: 15, lateFine: 100 }).length, 2);
});
test('adding a member with an opening balance; it defaults to 0; it can be corrected; bad values are refused', () => {
  const { s, dir } = open();
  const a = s.saveMember(mi({ opening: 4000 }));
  assert.equal(a.opening, 4000);
  assert.equal(s.saveMember(mi({ name: 'No Opening Given' })).opening, 0);
  assert.equal(code(() => s.saveMember(mi({ name: 'Neg', opening: -1 }))), 'opening_invalid');
  assert.equal(code(() => s.saveMember(mi({ name: 'Frac', opening: 10.5 }))), 'opening_invalid');
  assert.equal(code(() => s.saveMember(mi({ name: 'Str', opening: '5' }))), 'opening_invalid');
  assert.equal(code(() => s.saveMember(mi({ name: 'Huge', opening: 1e10 }))), 'opening_invalid');
  assert.equal(s.db.members.length, 2);
  assert.equal(s.saveMember({ ...mi({ opening: 5500 }), id: a.id }).opening, 5500);
  assert.equal(open(dir).s.db.members[0].opening, 5500);                    // survives reopening
});
test('opening balances are part of backups and restores; old files without them open as 0; bad ones are refused', () => {
  const { s } = open();
  const a = s.saveMember(mi({ opening: 4000 }));
  const b = s.backupNow('Manual');
  s.saveMember({ ...mi({ opening: 1 }), id: a.id });
  s.restoreBackup(b.fileName);
  assert.equal(s.db.members[0].opening, 4000);
  const base = { app: 'bondhu-fund-basic', schema: 1, settings: {}, entries: [] };
  assert.equal(S.parseDb(JSON.stringify({ ...base, members: [{ id: 1, no: 1, name: 'Old', joined: '2025-10', monthly: 1 }] })).members[0].opening, 0);
  assert.equal(code(() => S.parseDb(JSON.stringify({ ...base, members: [{ id: 1, no: 1, name: 'Bad', joined: '2025-10', monthly: 1, opening: -5 }] }))), 'restore_invalid');
});


// ---------------------------------------------------------------- removing a member, with the accounting made explicit
console.log('Removing a member (leave with refund, or delete everything)');
const seedBooks = () => {
  const { s, dir } = open();
  const a = s.saveMember(mi({ name: 'Alpha Member', opening: 4000 }));
  const b = s.saveMember(mi({ name: 'Beta Member' }));
  s.saveEntry(ei(a.id, { month: '2026-10', date: '2026-10-05' }));
  s.saveEntry(ei(a.id, { month: '2026-11', date: '2026-11-20', amount: 2100, fine: 100 }));
  s.saveEntry(ei(b.id, { month: '2026-10', date: '2026-10-06' }));
  s.saveExpense({ date: '2026-10-07', category: 'Meeting', description: '', amount: 500 });
  return { s, dir, a, b };
};
const books = s => ({ coll: A.totalCollection(s.db.entries, s.db.members), exp: A.totalExpenses(s.db.expenses), bal: A.fundBalance(s.db.entries, s.db.expenses, s.db.members) });
test('delete everything: the member, all their deposits, opening balance and waivers go; collection and balance fall by exactly their total', () => {
  const { s, a, b } = seedBooks();
  s.waiveFine(a.id, '2025-12');                                               // Alpha joined in 2025-10 and paid nothing for December
  const before = books(s);
  assert.deepEqual(before, { coll: 4000 + 2000 + 2100 + 2000, exp: 500, bal: 10100 - 500 });
  s.removeMember(a.id, 'delete_all');
  const after = books(s);
  assert.equal(after.coll, before.coll - 8100);                              // 4,000 opening + 2,000 + 2,100 deposits
  assert.equal(after.bal, before.bal - 8100);
  assert.equal(after.exp, before.exp);                                       // expenses are not touched
  assert.deepEqual(s.db.members.map(m => m.id), [b.id]);
  assert.equal(s.db.entries.every(e => e.memberId === b.id), true);
  assert.equal(s.db.waivers.length, 0);
});
test('delete everything keeps a safety backup that brings it all back', () => {
  const { s, a } = seedBooks();
  const before = books(s);
  s.removeMember(a.id, 'delete_all');
  const pre = s.listBackups().filter(x => x.kind === 'PreDelete');
  assert.equal(pre.length, 1);
  assert.ok(pre[0].fileName.startsWith('PreDelete_'));
  assert.equal(S.parseDb(fs.readFileSync(path.join(s.backupsDir, pre[0].fileName), 'utf8')).members.length, 2);
  s.restoreBackup(pre[0].fileName);
  assert.deepEqual(books(s), before);
  assert.equal(s.db.members.find(m => m.id === a.id).opening, 4000);
});
test('leave with a refund: history and collection stay, the member goes inactive, the refund is an expense so the balance falls by exactly it', () => {
  const { s, a } = seedBooks();
  const before = books(s);
  s.removeMember(a.id, 'leave', 3000);
  const after = books(s);
  assert.equal(after.coll, before.coll);
  assert.equal(after.exp, before.exp + 3000);
  assert.equal(after.bal, before.bal - 3000);
  const m = s.db.members.find(x => x.id === a.id);
  assert.equal(m.active, false);
  assert.equal(m.opening, 4000);
  assert.equal(s.db.entries.filter(e => e.memberId === a.id).length, 2);     // the ledger is intact
  const x = s.db.expenses.find(e => e.category === 'Member refund');
  assert.deepEqual([x.amount, x.date, x.description], [3000, A.todayISO(), 'Refund to Alpha Member (ID 1)']);
});
test('leave with no refund records nothing in expenses', () => {
  const { s, a } = seedBooks();
  const before = books(s);
  s.removeMember(a.id, 'leave', 0);
  s.removeMember(a.id, 'leave');
  assert.deepEqual(books(s), before);
  assert.equal(s.db.expenses.length, 1);
  assert.equal(s.db.members.find(x => x.id === a.id).active, false);
});
test('bad removals are refused and change nothing', () => {
  const { s, a } = seedBooks();
  const snap = JSON.stringify(s.db.members) + JSON.stringify(s.db.entries) + JSON.stringify(s.db.expenses);
  for (const r of [-1, 1.5, '5', 1e10, NaN]) assert.equal(code(() => s.removeMember(a.id, 'leave', r)), 'refund_invalid');
  assert.equal(code(() => s.removeMember(a.id, 'explode')), 'mode_invalid');
  assert.equal(code(() => s.removeMember(999, 'leave')), 'member_not_found');
  assert.equal(code(() => s.removeMember(999, 'delete_all')), 'member_not_found');
  assert.equal(JSON.stringify(s.db.members) + JSON.stringify(s.db.entries) + JSON.stringify(s.db.expenses), snap);
  assert.equal(s.listBackups().filter(x => x.kind === 'PreDelete').length, 0);   // a refused delete does not even make a backup
});
test('the plain delete refuses a member who holds money, including one with only an opening balance (it must not just vanish)', () => {
  const { s } = open();
  const onlyOpening = s.saveMember(mi({ name: 'Only Opening', opening: 1500 }));
  assert.equal(code(() => s.deleteMember(onlyOpening.id)), 'member_has_entries');
  assert.equal(A.totalCollection([], s.db.members), 1500);
  const empty = s.saveMember(mi({ name: 'Nothing Yet' }));
  s.deleteMember(empty.id);
  assert.equal(s.db.members.length, 1);
  s.removeMember(onlyOpening.id, 'delete_all');                               // the explicit way works, with a backup
  assert.equal(A.totalCollection([], s.db.members), 0);
});
test('removal survives reopening the data folder', () => {
  const { s, dir, a } = seedBooks();
  s.removeMember(a.id, 'leave', 1000);
  const again = open(dir).s;
  assert.equal(again.db.members.find(x => x.id === a.id).active, false);
  assert.equal(again.db.expenses.some(e => e.category === 'Member refund' && e.amount === 1000), true);
});

// ---------------------------------------------------------------- accounting audit: random books checked against an independent tally
console.log('Accounting audit (randomised)');
function rng(seed) { let x = seed >>> 0; return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296); }
test('over 300 random sets of books, every total agrees with every other way of adding the same money', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed), pick = n => Math.floor(r() * n);
    const members = Array.from({ length: 1 + pick(12) }, (_, i) => ({ ...member(i + 1, i + 1, 'M' + i, A.addMonths('2026-01', pick(6)), r() > 0.15), opening: r() > 0.5 ? pick(20) * 500 : 0 }));
    const entries = []; let id = 1;
    for (let k = 0, n = pick(60); k < n; k++) { const fine = r() > 0.7 ? 100 * (1 + pick(2)) : 0; const sub = r() > 0.1 ? 500 * (1 + pick(8)) : 0; if (sub + fine === 0) continue; entries.push(mk(id++, members[pick(members.length)].id, A.addMonths('2026-01', pick(12)), '2026-' + String(1 + pick(12)).padStart(2, '0') + '-' + String(1 + pick(28)).padStart(2, '0'), sub + fine, fine)); }
    const expenses = Array.from({ length: pick(10) }, (_, i) => ex(i + 1, '2026-' + String(1 + pick(12)).padStart(2, '0') + '-10', 100 * (1 + pick(50))));
    let want = 0; for (const e of entries) want += e.amount; for (const m of members) want += m.opening;
    let spent = 0; for (const e of expenses) spent += e.amount;
    assert.equal(A.totalCollection(entries, members), want, 'seed ' + seed);
    assert.equal(A.fundBalance(entries, expenses, members), want - spent, 'seed ' + seed);
    assert.ok(Number.isInteger(want) && Number.isInteger(spent));
    const months = new Set(entries.map(e => e.month));
    assert.equal([...months].reduce((a, m) => a + A.monthCollection(entries, m), 0), A.sumAmount(entries), 'months add up, seed ' + seed);
    const per = A.totalsByMember(entries, members); let sumPer = 0; per.forEach(v => (sumPer += v));
    assert.equal(sumPer, want, 'members add up, seed ' + seed);
    for (const m of members) {
      const rows = A.ledgerOf(entries, m.id, m.opening);
      assert.equal(rows.length ? rows[rows.length - 1].running : m.opening, per.get(m.id) ?? 0, 'ledger end = member total, seed ' + seed);
      assert.equal(rows.length, entries.filter(e => e.memberId === m.id).length);
    }
    let onSheets = 0, rowsSeen = 0;
    for (const mo of months) { const sh = A.sheetRows(members, entries, mo); for (const x of sh) if (x.entry) { onSheets += x.entry.amount; rowsSeen++; } }
    assert.equal(onSheets, A.sumAmount(entries), 'every deposit appears on exactly one monthly sheet, seed ' + seed);
    assert.equal(rowsSeen, entries.length);
    for (const e of entries) assert.equal(A.subPart(e) + e.fine, e.amount);
    const fr = A.fineRows(members, entries, [], '2026-12-06', { dueDay: 15, lateFine: 100 }); let paid = 0;
    for (const x of fr) { assert.equal(x.charged - x.paid - x.waived, x.balance); assert.ok(x.balance >= 0); paid += x.paid; }
    assert.equal(paid, A.sumFine(entries), 'every taka of fine received shows in the fine book, seed ' + seed);
  }
});
test('800 random operations on a real store: the totals always equal an independent running tally, and nothing is left dangling', () => {
  const { s } = open();
  const r = rng(2026), pick = n => Math.floor(r() * n);
  const shadow = { members: new Map(), entries: new Map(), expenses: new Map() };     // id -> { opening, amount }
  const check = (op) => {
    let coll = 0, spent = 0;
    shadow.members.forEach(m => (coll += m.opening)); shadow.entries.forEach(e => (coll += e.amount)); shadow.expenses.forEach(e => (spent += e));
    const got = books(s);
    assert.deepEqual([got.coll, got.exp, got.bal], [coll, spent, coll - spent], 'after ' + op);
    assert.equal(s.db.members.length, shadow.members.size, 'member count after ' + op);
    assert.equal(s.db.entries.length, shadow.entries.size, 'entry count after ' + op);
    const ids = new Set(s.db.members.map(m => m.id));
    assert.ok(s.db.entries.every(e => ids.has(e.memberId)), 'no deposit without a member after ' + op);
    assert.ok(s.db.waivers.every(w => ids.has(w.memberId)), 'no waiver without a member after ' + op);
  };
  let nameN = 0;
  for (let i = 0; i < 800; i++) {
    const mids = [...shadow.members.keys()], eids = [...shadow.entries.keys()], xids = [...shadow.expenses.keys()], dice = r();
    let op;
    if (dice < 0.14 || mids.length === 0) { op = 'addMember'; const opening = r() > 0.5 ? pick(10) * 500 : 0; const m = s.saveMember(mi({ name: 'Fuzz ' + (++nameN), opening })); shadow.members.set(m.id, { opening }); }
    else if (dice < 0.22) { op = 'editOpening'; const id = mids[pick(mids.length)]; const opening = pick(10) * 500; const cur = s.db.members.find(m => m.id === id); s.saveMember({ ...mi({ name: cur.name, opening }), id }); shadow.members.get(id).opening = opening; }
    else if (dice < 0.50) { op = 'addEntry'; const id = mids[pick(mids.length)]; const fine = r() > 0.7 ? 100 : 0, sub = 500 * (1 + pick(6)); const e = s.saveEntry(ei(id, { month: A.addMonths('2026-01', pick(12)), date: '2026-06-10', amount: sub + fine, fine })); shadow.entries.set(e.id, { amount: sub + fine, memberId: id }); }
    else if (dice < 0.60 && eids.length) { op = 'editEntry'; const id = eids[pick(eids.length)]; const cur = s.db.entries.find(e => e.id === id); const amount = 100 * (1 + pick(40)); s.saveEntry({ ...ei(cur.memberId, { amount, fine: 0, month: cur.month, date: cur.date }), id }); shadow.entries.get(id).amount = amount; }
    else if (dice < 0.68 && eids.length) { op = 'deleteEntry'; const id = eids[pick(eids.length)]; s.deleteEntry(id); shadow.entries.delete(id); }
    else if (dice < 0.76) { op = 'addExpense'; const amount = 100 * (1 + pick(30)); const x = s.saveExpense({ date: '2026-06-11', category: 'Fuzz', description: '', amount }); shadow.expenses.set(x.id, amount); }
    else if (dice < 0.80 && xids.length) { op = 'deleteExpense'; const id = xids[pick(xids.length)]; s.deleteExpense(id); shadow.expenses.delete(id); }
    else if (dice < 0.90) { op = 'leave'; const id = mids[pick(mids.length)]; const refund = r() > 0.5 ? 100 * pick(20) : 0; s.removeMember(id, 'leave', refund); if (refund > 0) { const x = s.db.expenses.find(e => e.category === 'Member refund' && !shadow.expenses.has(e.id)); shadow.expenses.set(x.id, refund); } }
    else if (dice < 0.95) { op = 'deleteAll'; const id = mids[pick(mids.length)]; s.removeMember(id, 'delete_all'); shadow.members.delete(id); for (const [eid, e] of [...shadow.entries]) if (e.memberId === id) shadow.entries.delete(eid); }
    else { op = 'waive'; try { s.waiveFine(mids[pick(mids.length)], A.addMonths('2026-01', pick(12))); } catch (e) { assert.equal(e.code, 'waive_invalid'); } }
    check(op + ' #' + i);
  }
  const again = open(s.dataDir).s;                                           // and what was saved to disk equals what is in memory
  assert.deepEqual(books(again), books(s));
});


// ---------------------------------------------------------------- delete all data, and the portable folder name
console.log('Delete all data');
test('delete all data empties every list, restarts numbering and keeps the settings', () => {
  const { s, dir, a } = seedBooks();
  s.waiveFine(a.id, '2025-12');
  s.saveSettings({ ...s.db.settings, orgName: 'My Society', lateFine: 150, dueDay: 10 });
  assert.ok(books(s).coll > 0);
  s.deleteAllData();
  assert.deepEqual([s.db.members.length, s.db.entries.length, s.db.expenses.length, s.db.waivers.length], [0, 0, 0, 0]);
  assert.deepEqual(books(s), { coll: 0, exp: 0, bal: 0 });
  assert.deepEqual([s.db.settings.orgName, s.db.settings.lateFine, s.db.settings.dueDay], ['My Society', 150, 10]);   // settings stay
  const fresh = s.saveMember(mi({ name: 'First After Wipe' }));
  assert.deepEqual([fresh.id, fresh.no], [1, 1]);                                                                   // numbering starts again
  const again = open(dir).s;                                                                                         // and it is what was saved to disk
  assert.equal(again.db.members.length, 1);
  assert.equal(again.db.settings.orgName, 'My Society');
});
test('delete all data first saves a safety backup, and restoring it brings every taka back', () => {
  const { s } = seedBooks();
  const before = books(s);
  const nMembers = s.db.members.length, nEntries = s.db.entries.length;
  s.deleteAllData();
  const pre = s.listBackups().filter(x => x.kind === 'PreDelete');
  assert.equal(pre.length, 1);
  const saved = S.parseDb(fs.readFileSync(path.join(s.backupsDir, pre[0].fileName), 'utf8'));
  assert.deepEqual([saved.members.length, saved.entries.length, saved.expenses.length], [nMembers, nEntries, 1]);
  s.restoreBackup(pre[0].fileName);
  assert.deepEqual(books(s), before);
  assert.equal(s.db.members.find(m => m.name === 'Alpha Member').opening, 4000);
});
test('deleting when there is nothing to delete does no harm and makes no backup; backups already saved are left alone', () => {
  const { s } = open();
  s.deleteAllData();
  assert.equal(s.listBackups().filter(x => x.kind === 'PreDelete').length, 0);
  const seeded = seedBooks().s;
  const manual = seeded.backupNow('Manual');
  seeded.deleteAllData();
  assert.ok(seeded.listBackups().some(b => b.fileName === manual.fileName));                                         // existing backups are not deleted
  seeded.deleteAllData();                                                                                           // a second wipe: nothing to lose, no second safety backup
  assert.equal(seeded.listBackups().filter(x => x.kind === 'PreDelete').length, 1);
});
test('the portable data folder: new name, and an old "BondhuFundBasic-Data" folder is renamed with its contents intact', () => {
  const exeDir = tmp();
  assert.equal(DD.portableDataDir(exeDir), path.join(exeDir, 'EkotaShongho-Data'));                                  // nothing yet: the new name
  const old = path.join(exeDir, 'BondhuFundBasic-Data');
  fs.mkdirSync(path.join(old, 'Backups'), { recursive: true });
  fs.writeFileSync(path.join(old, 'data.json'), '{"keep":"me"}');
  fs.writeFileSync(path.join(old, 'Backups', 'Manual_x.json'), '{}');
  const dir = DD.portableDataDir(exeDir);
  assert.equal(dir, path.join(exeDir, 'EkotaShongho-Data'));
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), '{"keep":"me"}');
  assert.equal(fs.existsSync(path.join(dir, 'Backups', 'Manual_x.json')), true);
  assert.equal(DD.portableDataDir(exeDir), dir);                                                                      // asking again changes nothing
});
test('if both folders exist the new one is used and the old one is never touched', () => {
  const exeDir = tmp();
  const old = path.join(exeDir, 'BondhuFundBasic-Data'), next = path.join(exeDir, 'EkotaShongho-Data');
  fs.mkdirSync(old); fs.mkdirSync(next);
  fs.writeFileSync(path.join(old, 'data.json'), 'OLD'); fs.writeFileSync(path.join(next, 'data.json'), 'NEW');
  assert.equal(DD.portableDataDir(exeDir), next);
  assert.equal(fs.readFileSync(path.join(old, 'data.json'), 'utf8'), 'OLD');
  assert.equal(fs.readFileSync(path.join(next, 'data.json'), 'utf8'), 'NEW');
});

chain.then(() => {
  fs.rmSync(out, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) { console.log('Failed: ' + failures.join('; ')); process.exit(1); }
});
