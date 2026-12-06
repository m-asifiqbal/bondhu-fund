/**
 * Tests the real Supabase SQL (supabase/basic_auth.sql) on a real Postgres engine. Run with `npm run test:sql`.
 * Passwords here are made up; the real accounts are never in the repository.
 */
const assert = require('node:assert/strict');
const { startFakeSupabase, TEST_SEED } = require('./fake-supabase');

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failures.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message || e)); }
}

(async () => {
  const fake = await startFakeSupabase({ extraSql: TEST_SEED });
  const q = (sql, args) => fake.db.query(sql, args).then(r => r.rows);
  const rpc = async (name, ...args) => {
    const marks = args.map((_, i) => `$${i + 1}`).join(', ');
    return (await q(`select public.${name}(${marks}) as r`, args))[0].r;
  };
  const login = (who, pw) => rpc('bfb_login', who, pw, 'TEST-PC');
  const reset = async () => {
    await q("update public.bfb_users set active = true, failed_attempts = 0, locked_until = null");
    await q("update public.bfb_settings set disabled = false, message = ''");
    await q('delete from public.bfb_sessions');
  };

  console.log('Sign in');
  await test('the SQL can be run a second time without harm, and keeps users', async () => {
    await fake.db.exec(require('fs').readFileSync(require('path').join(__dirname, '..', 'supabase', 'basic_auth.sql'), 'utf8'));
    assert.equal((await q('select count(*)::int n from public.bfb_users'))[0].n, 2);
  });
  await test('correct username and password sign in; username and e-mail work in any letter case', async () => {
    const a = await login('test_admin', 'AdminPass#1');
    assert.equal(a.ok, true);
    assert.deepEqual(a.user, { username: 'test_admin', name: 'Test Admin', role: 'admin' });
    assert.ok(a.token.length >= 64);
    assert.equal((await login('  TEST_ADMIN ', 'AdminPass#1')).ok, true);
    assert.equal((await login('Admin@Example.Test', 'AdminPass#1')).ok, true);
    const u = await login('test_user', 'UserPass#1');
    assert.equal(u.user.role, 'user');
  });
  await test('the session lasts 12 hours', async () => {
    await reset();
    const a = await login('test_user', 'UserPass#1');
    const [{ hours }] = await q("select round(extract(epoch from (expires_at - created_at)) / 3600)::int as hours from public.bfb_sessions");
    assert.equal(hours, 12);
    assert.ok(Math.abs(new Date(a.expires_at) - new Date(a.server_time) - 12 * 3600 * 1000) < 5000);
  });
  await test('wrong password and unknown user look exactly the same', async () => {
    const wrong = await login('test_user', 'nope');
    const unknown = await login('nobody', 'nope');
    assert.deepEqual(wrong, { ok: false, error: 'invalid' });
    assert.deepEqual(unknown, { ok: false, error: 'invalid' });
    assert.deepEqual(await login('', 'x'), { ok: false, error: 'invalid' });
    assert.deepEqual(await login('test_user', ''), { ok: false, error: 'invalid' });
    assert.deepEqual(await login('test_user', "' or 1=1 --"), { ok: false, error: 'invalid' });
  });
  await test('5 wrong passwords lock the account for 10 minutes, even for the right password; it opens again afterwards', async () => {
    await reset();
    for (let i = 0; i < 4; i++) assert.deepEqual(await login('test_user', 'bad' + i), { ok: false, error: 'invalid' });
    const fifth = await login('test_user', 'bad5');
    assert.equal(fifth.error, 'locked_out');
    assert.equal(fifth.retry_seconds, 600);
    const during = await login('test_user', 'UserPass#1');
    assert.equal(during.error, 'locked_out');
    assert.ok(during.retry_seconds > 590 && during.retry_seconds <= 600);
    await q("update public.bfb_users set locked_until = now() - interval '1 second' where username = 'test_user'");
    assert.equal((await login('test_user', 'UserPass#1')).ok, true);
  });
  await test('a good sign-in resets the wrong-password count', async () => {
    await reset();
    for (let i = 0; i < 3; i++) await login('test_user', 'bad');
    assert.equal((await login('test_user', 'UserPass#1')).ok, true);
    for (let i = 0; i < 4; i++) assert.equal((await login('test_user', 'bad')).error, 'invalid');   // would be locked if the count had not reset
  });
  await test('a deactivated account cannot sign in, and is only told so when the password is right', async () => {
    await reset();
    await q("update public.bfb_users set active = false where username = 'test_user'");
    assert.deepEqual(await login('test_user', 'UserPass#1'), { ok: false, error: 'inactive' });
    assert.deepEqual(await login('test_user', 'wrong'), { ok: false, error: 'invalid' });    // a stranger learns nothing
    assert.equal((await q('select count(*)::int n from public.bfb_sessions'))[0].n, 0);
  });

  console.log('Checks, expiry and sign-out');
  await test('a signed-in session passes the check', async () => {
    await reset();
    const a = await login('test_user', 'UserPass#1');
    const c = await rpc('bfb_check', a.token);
    assert.equal(c.ok, true);
    assert.equal(c.role, 'user');
  });
  await test('garbage, short and unknown tokens are refused', async () => {
    assert.deepEqual(await rpc('bfb_check', 'x'), { ok: false, error: 'invalid' });
    assert.deepEqual(await rpc('bfb_check', 'a'.repeat(64)), { ok: false, error: 'invalid' });
    assert.deepEqual(await rpc('bfb_check', null), { ok: false, error: 'invalid' });
  });
  await test('after 12 hours the session is expired and stays ended', async () => {
    await reset();
    const a = await login('test_user', 'UserPass#1');
    await q("update public.bfb_sessions set expires_at = now() - interval '1 minute'");
    assert.deepEqual(await rpc('bfb_check', a.token), { ok: false, error: 'expired' });
    assert.deepEqual(await rpc('bfb_check', a.token), { ok: false, error: 'ended' });
  });
  await test('sign-out ends the session', async () => {
    await reset();
    const a = await login('test_user', 'UserPass#1');
    assert.equal((await rpc('bfb_logout', a.token)).ok, true);
    assert.deepEqual(await rpc('bfb_check', a.token), { ok: false, error: 'ended' });
  });
  await test('deactivating a user ends their running session at the next check', async () => {
    await reset();
    const u = await login('test_user', 'UserPass#1');
    const a = await login('test_admin', 'AdminPass#1');
    assert.equal((await rpc('bfb_admin_set_active', a.token, 'test_user', false)).ok, true);
    assert.deepEqual(await rpc('bfb_check', u.token), { ok: false, error: 'ended' });
    assert.equal((await login('test_user', 'UserPass#1')).error, 'inactive');
    assert.equal((await rpc('bfb_admin_set_active', a.token, 'test_user', true)).ok, true);
    assert.equal((await login('test_user', 'UserPass#1')).ok, true);
  });
  await test('deactivating directly in the table also stops a running session', async () => {
    await reset();
    const u = await login('test_user', 'UserPass#1');
    await q("update public.bfb_users set active = false where username = 'test_user'");
    assert.deepEqual(await rpc('bfb_check', u.token), { ok: false, error: 'inactive' });
  });

  console.log('The kill switch');
  await test('switched off: users cannot sign in and see the message; the admin still can', async () => {
    await reset();
    const a = await login('test_admin', 'AdminPass#1');
    assert.equal((await rpc('bfb_admin_set_disabled', a.token, true, 'Contact Iqbal Labs')).ok, true);
    assert.deepEqual(await login('test_user', 'UserPass#1'), { ok: false, error: 'app_disabled', message: 'Contact Iqbal Labs' });
    assert.equal((await login('test_admin', 'AdminPass#1')).ok, true);
    assert.deepEqual(await login('test_user', 'wrong'), { ok: false, error: 'invalid' });
  });
  await test('switched off: a running user session ends at the next check, the admin session does not', async () => {
    await reset();
    const u = await login('test_user', 'UserPass#1');
    const a = await login('test_admin', 'AdminPass#1');
    await rpc('bfb_admin_set_disabled', a.token, true, 'Off');
    assert.equal((await rpc('bfb_check', u.token)).ok, false);
    assert.equal((await rpc('bfb_check', a.token)).ok, true);
  });
  await test('switched back on: users can sign in again', async () => {
    const a = await login('test_admin', 'AdminPass#1');
    await rpc('bfb_admin_set_disabled', a.token, false, '');
    assert.equal((await login('test_user', 'UserPass#1')).ok, true);
  });
  await test('a switch flipped directly in the table works too', async () => {
    await reset();
    const u = await login('test_user', 'UserPass#1');
    await q("update public.bfb_settings set disabled = true, message = 'Paused'");
    assert.deepEqual(await rpc('bfb_check', u.token), { ok: false, error: 'app_disabled', message: 'Paused' });
  });

  console.log('Admin functions');
  await test('only an admin session may use them: users, garbage, expired and ended tokens are all forbidden', async () => {
    await reset();
    const u = await login('test_user', 'UserPass#1');
    const a = await login('test_admin', 'AdminPass#1');
    for (const tok of [u.token, 'z'.repeat(64), '', null]) {
      assert.deepEqual(await rpc('bfb_admin_state', tok), { ok: false, error: 'forbidden' });
      assert.deepEqual(await rpc('bfb_admin_set_active', tok, 'test_user', false), { ok: false, error: 'forbidden' });
      assert.deepEqual(await rpc('bfb_admin_set_disabled', tok, true, 'x'), { ok: false, error: 'forbidden' });
    }
    await q("update public.bfb_sessions set expires_at = now() - interval '1 minute' where user_id = (select id from public.bfb_users where username = 'test_admin')");
    assert.equal((await rpc('bfb_admin_state', a.token)).error, 'forbidden');
    assert.equal((await q("select disabled from public.bfb_settings"))[0].disabled, false);   // nothing was changed by any refused call
    assert.equal((await q("select active from public.bfb_users where username = 'test_user'"))[0].active, true);
  });
  await test('admin state lists the users and never shows password hashes or tokens', async () => {
    await reset();
    const a = await login('test_admin', 'AdminPass#1');
    await login('test_user', 'UserPass#1');
    const s = await rpc('bfb_admin_state', a.token);
    assert.equal(s.ok, true);
    assert.deepEqual(s.users.map(x => x.username), ['test_admin', 'test_user']);
    assert.equal(s.users.find(x => x.username === 'test_user').signed_in_now, true);
    const text = JSON.stringify(s);
    assert.ok(!/password|\$2[aby]\$|token/i.test(text), text);
  });
  await test('an admin cannot deactivate themselves; unknown users are reported', async () => {
    await reset();
    const a = await login('test_admin', 'AdminPass#1');
    assert.deepEqual(await rpc('bfb_admin_set_active', a.token, 'test_admin', false), { ok: false, error: 'self' });
    assert.deepEqual(await rpc('bfb_admin_set_active', a.token, 'ghost', false), { ok: false, error: 'not_found' });
    assert.equal((await rpc('bfb_check', a.token)).ok, true);
  });

  console.log('What the public key can and cannot do');
  await test('the public (anon) role cannot read or change any table directly', async () => {
    for (const sql of ['select * from public.bfb_users', 'select * from public.bfb_sessions', 'select * from public.bfb_settings',
      "update public.bfb_users set role = 'admin'", "update public.bfb_settings set disabled = false", 'delete from public.bfb_users']) {
      await q('reset role');
      await q('set role anon');
      let denied = false;
      try { await q(sql); } catch (e) { denied = /permission denied/i.test(e.message); }
      await q('reset role');
      assert.ok(denied, 'should be denied: ' + sql);
    }
  });
  await test('the public role cannot call the internal admin-session helper, but can call the public functions', async () => {
    await q('set role anon');
    let denied = false;
    try { await q("select public.bfb_admin_session('x')"); } catch (e) { denied = /permission denied/i.test(e.message); }
    let ok = true;
    try { await q("select public.bfb_check('x')"); } catch { ok = false; }
    await q('reset role');
    assert.ok(denied, 'helper must be private');
    assert.ok(ok, 'bfb_check must be callable');
  });
  await test('passwords and tokens are stored only as hashes', async () => {
    await reset();
    const u = await login('test_user', 'UserPass#1');
    const [user] = await q("select password_hash from public.bfb_users where username = 'test_user'");
    assert.match(user.password_hash, /^\$2[aby]\$/);
    assert.ok(!user.password_hash.includes('UserPass'));
    const [sess] = await q('select token_hash from public.bfb_sessions');
    assert.notEqual(sess.token_hash, u.token);
    assert.equal(sess.token_hash.length, 64);
  });
  await test('the HTTP layer needs the right key and only exposes the bfb functions', async () => {
    const call = (fn, body, key) => fetch(`${fake.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { apikey: key } : {}) }, body: JSON.stringify(body) });
    assert.equal((await call('bfb_login', { p_login: 'test_user', p_password: 'UserPass#1' })).status, 401);
    assert.equal((await call('bfb_login', { p_login: 'test_user', p_password: 'UserPass#1' }, 'wrong-key')).status, 401);
    const r = await call('bfb_login', { p_login: 'test_user', p_password: 'UserPass#1' }, fake.key);
    assert.equal((await r.json()).ok, true);
    assert.ok([403, 404].includes((await call('bfb_admin_session', { p_token: 'x' }, fake.key)).status));   // the private helper is not reachable
    assert.equal((await call('pg_sleep', { p_x: 1 }, fake.key)).status, 404);
  });


  console.log('Owner control (from the full Bondhu Fund app, with the Supabase owner login)');
  const owner = (name, bearer, body) => fetch(`${fake.url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: fake.key, ...(bearer ? { authorization: 'Bearer ' + bearer } : {}) }, body: JSON.stringify(body || {}) })
    .then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
  await test('the owner can read the state, switch the app off and on, and activate or deactivate a user', async () => {
    await reset();
    const u = await login('test_user', 'UserPass#1');
    const st = await owner('bfb_owner_state', 'owner-token');
    assert.equal(st.body.ok, true);
    assert.deepEqual(st.body.users.map(x => x.username), ['test_admin', 'test_user']);
    assert.ok(!/password|$2[aby]$|token/i.test(JSON.stringify(st.body)));
    assert.equal((await owner('bfb_owner_set_disabled', 'owner-token', { p_disabled: true, p_message: 'Owner says stop' })).body.ok, true);
    assert.deepEqual(await login('test_user', 'UserPass#1'), { ok: false, error: 'app_disabled', message: 'Owner says stop' });
    assert.equal((await rpc('bfb_check', u.token)).ok, false);
    assert.equal((await login('test_admin', 'AdminPass#1')).ok, true);
    assert.equal((await owner('bfb_owner_set_disabled', 'owner-token', { p_disabled: false, p_message: '' })).body.ok, true);
    const u2 = await login('test_user', 'UserPass#1');
    assert.equal(u2.ok, true);
    assert.equal((await owner('bfb_owner_set_active', 'owner-token', { p_username: 'test_user', p_active: false })).body.ok, true);
    assert.equal((await rpc('bfb_check', u2.token)).ok, false);
    assert.equal((await login('test_user', 'UserPass#1')).error, 'inactive');
    assert.equal((await owner('bfb_owner_set_active', 'owner-token', { p_username: 'test_user', p_active: true })).body.ok, true);
    assert.equal((await login('test_user', 'UserPass#1')).ok, true);
    assert.deepEqual((await owner('bfb_owner_set_active', 'owner-token', { p_username: 'ghost', p_active: false })).body, { ok: false, error: 'not_found' });
  });
  await test('a signed-in Supabase user who is not the owner is refused, and changes nothing', async () => {
    await reset();
    for (const [fn, body] of [['bfb_owner_state', {}], ['bfb_owner_set_disabled', { p_disabled: true, p_message: 'x' }], ['bfb_owner_set_active', { p_username: 'test_user', p_active: false }]]) {
      const r = await owner(fn, 'user-token', body);
      assert.deepEqual(r.body, { ok: false, error: 'forbidden' }, fn);
    }
    assert.equal((await q('select disabled from public.bfb_settings'))[0].disabled, false);
    assert.equal((await q("select active from public.bfb_users where username = 'test_user'"))[0].active, true);
  });
  await test('the public (publishable) key alone cannot use the owner functions at all', async () => {
    for (const [fn, body] of [['bfb_owner_state', {}], ['bfb_owner_set_disabled', { p_disabled: true, p_message: 'x' }], ['bfb_owner_set_active', { p_username: 'test_user', p_active: false }]]) {
      const r = await owner(fn, '', body);
      assert.ok([401, 403, 404].includes(r.status), fn + ' answered ' + r.status);
    }
    assert.equal((await q('select disabled from public.bfb_settings'))[0].disabled, false);
  });
  await test('the admin page and the owner page show the same state (one shared builder)', async () => {
    await reset();
    const a = await login('test_admin', 'AdminPass#1');
    const x = await rpc('bfb_admin_state', a.token);
    const y = (await owner('bfb_owner_state', 'owner-token')).body;
    assert.deepEqual(Object.keys(x).sort(), Object.keys(y).sort());
    assert.deepEqual(x.users.map(u => u.username), y.users.map(u => u.username));
  });

  await fake.close();
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) { console.log('Failed: ' + failures.join('; ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
