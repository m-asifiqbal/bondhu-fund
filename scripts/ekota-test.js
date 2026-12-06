/**
 * Shopno Bilash Ekota Shongho (the free Basic app) control in the owner panel: LicenseAdmin.ekotaState / ekotaSetDisabled / ekotaSetActive,
 * against a fake fetch (request shapes, error mapping, input checks). npm run test:ekota
 * The server side (supabase/basic_auth.sql in the basic_application_z branch) is tested there, on a real Postgres engine.
 */
const path = require('path');
const assert = require('node:assert/strict');
const proj = path.resolve(__dirname, '..');
const L = require(path.join(proj, process.env.BF_DIST || 'dist-electron', 'license.js'));

let passed = 0; const failed = [];
async function test(name, fn) { try { await fn(); passed++; console.log('PASS  ' + name); } catch (e) { failed.push(name); console.log('FAIL  ' + name + '\n      ' + (e && e.message || e)); } }

const cfg = { url: 'https://abc.supabase.co', key: 'sb_publishable_test' };
const NOW = 1_800_000_000_000;
const sessions = (signedIn = true) => { let s = signedIn ? { email: 'owner@example.test', access: 'ACCESS-TOKEN', refresh: 'r', expiresAt: NOW + 3_600_000 } : null; return { load: () => s, save: x => { s = x; }, clear: () => { s = null; } }; };
const fakeFetch = (replies, log = []) => async (url, init) => {
  log.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
  const r = typeof replies === 'function' ? replies(url, init) : replies;
  return { ok: r.status < 400, status: r.status, text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) };
};
const admin = (replies, opts = {}) => { const log = []; return { a: new L.LicenseAdmin(cfg, fakeFetch(replies, log), sessions(opts.signedIn), () => NOW), log }; };
const rejects = async (fn, re) => { let err; try { await fn(); } catch (e) { err = e; } assert.ok(err, 'should have failed'); assert.match(err.message + ' ' + (err.code || ''), re); return err; };

(async () => {
  await test('state: calls bfb_owner_state with the owner\'s Supabase login and reads the answer', async () => {
    const { a, log } = admin({ status: 200, body: { ok: true, disabled: true, message: 'Back Monday', users: [{ username: 'zakir', name: 'Z', email: null, role: 'user', active: true, last_login_at: null, last_device: null, signed_in_now: false }] } });
    const s = await a.ekotaState();
    assert.deepEqual([s.disabled, s.message, s.users.length, s.users[0].username], [true, 'Back Monday', 1, 'zakir']);
    assert.equal(log[0].url, 'https://abc.supabase.co/rest/v1/rpc/bfb_owner_state');
    assert.equal(log[0].init.headers.authorization, 'Bearer ACCESS-TOKEN');      // the owner's login, not the public key alone
    assert.equal(log[0].init.headers.apikey, 'sb_publishable_test');
    assert.equal(log[0].init.method, 'POST');
  });
  await test('state: odd answers become safe defaults', async () => {
    const { a } = admin({ status: 200, body: { ok: true } });
    assert.deepEqual(await a.ekotaState(), { disabled: false, message: '', users: [] });
  });
  await test('switch: sends the flag and the message (cut to 300 characters)', async () => {
    const { a, log } = admin({ status: 200, body: { ok: true } });
    assert.equal(await a.ekotaSetDisabled(true, 'x'.repeat(500)), true);
    assert.equal(log[0].url, 'https://abc.supabase.co/rest/v1/rpc/bfb_owner_set_disabled');
    assert.equal(log[0].body.p_disabled, true);
    assert.equal(log[0].body.p_message.length, 300);
    await a.ekotaSetDisabled(false, undefined);
    assert.deepEqual(log[1].body, { p_disabled: false, p_message: '' });
  });
  await test('user: sends a lower-case username and the flag; bad usernames never reach the server', async () => {
    const { a, log } = admin({ status: 200, body: { ok: true } });
    await a.ekotaSetActive('  Zakir_Hossain ', false);
    assert.equal(log[0].url, 'https://abc.supabase.co/rest/v1/rpc/bfb_owner_set_active');
    assert.deepEqual(log[0].body, { p_username: 'zakir_hossain', p_active: false });
    await a.ekotaSetActive('iqbal_labs', true);
    assert.equal(log[1].body.p_active, true);
    for (const bad of ['', 'ab', "x'; drop table users;--", 'a b c', null, undefined, 'x'.repeat(65)]) await rejects(() => a.ekotaSetActive(bad, true), /valid username|input/);
    assert.equal(log.length, 2);
  });
  await test('a Supabase user who is not in bf_admins is told nothing was changed', async () => {
    const { a } = admin({ status: 200, body: { ok: false, error: 'forbidden' } });
    await rejects(() => a.ekotaState(), /bf_admins|denied/);
    await rejects(() => a.ekotaSetDisabled(true, ''), /bf_admins|denied/);
    await rejects(() => a.ekotaSetActive('zakir_hossain', false), /bf_admins|denied/);
  });
  await test('unknown user and other refusals have clear messages', async () => {
    await rejects(() => admin({ status: 200, body: { ok: false, error: 'not_found' } }).a.ekotaSetActive('ghost_user', false), /does not exist/);
    await rejects(() => admin({ status: 200, body: { ok: false, error: 'weird' } }).a.ekotaSetDisabled(true, ''), /refused/);
    await rejects(() => admin({ status: 200, body: null }).a.ekotaState(), /refused|denied|Nothing/i);
  });
  await test('when the SQL has not been run, the message says where to find it', async () => {
    const e = await rejects(() => admin({ status: 404, body: { code: 'PGRST202', message: 'Could not find the function' } }).a.ekotaState(), /basic_auth\.sql/);
    assert.equal(e.code, 'not_installed');
  });
  await test('not signed in to Supabase, or a signed-out session, asks to sign in and sends nothing', async () => {
    const { a, log } = admin({ status: 200, body: { ok: true } }, { signedIn: false });
    await rejects(() => a.ekotaState(), /Sign in/);
    await rejects(() => a.ekotaSetDisabled(true, ''), /Sign in/);
    assert.equal(log.length, 0);
  });
  await test('an expired Supabase login (401) clears the session and asks to sign in again', async () => {
    const { a } = admin({ status: 401, body: { message: 'JWT expired' } });
    await rejects(() => a.ekotaState(), /Sign in/);
    assert.equal(a.account(), null);
  });
  await test('no network gives the usual connection message', async () => {
    const a = new L.LicenseAdmin(cfg, async () => { throw new TypeError('fetch failed'); }, sessions(), () => NOW);
    await rejects(() => a.ekotaState(), /Cannot reach Supabase/);
  });
  console.log(`\n${passed} passed, ${failed.length} failed`);
  if (failed.length) { console.log('Failed: ' + failed.join('; ')); process.exit(1); }
})();
