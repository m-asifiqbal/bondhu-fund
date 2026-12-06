/**
 * A stand-in for Supabase, for tests only. It runs the real supabase/basic_auth.sql on a real Postgres engine (PGlite, in WebAssembly)
 * and answers the same HTTP calls the app makes: POST /rest/v1/rpc/<function> with an "apikey" header.
 * It also has /__sql (run any SQL) so tests can flip flags or move time, which the real publishable key can never do.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

async function startFakeSupabase({ port = 0, key = 'test-publishable-key', extraSql = '' } = {}) {
  const { PGlite } = require('@electric-sql/pglite');
  const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec('create role anon nologin; create role authenticated nologin; create schema if not exists extensions;');
  await db.exec(fs.readFileSync(path.join(__dirname, '..', 'supabase', 'basic_auth.sql'), 'utf8'));
  // stand-in for the full app's bf_is_admin() (docs/supabase/license.sql): true only for the fake owner token below
  await db.exec("create or replace function public.bf_is_admin() returns boolean language sql stable as $$ select coalesce(current_setting('test.owner', true), '') = 'yes' $$; grant execute on function public.bf_is_admin() to anon, authenticated;");
  if (extraSql) await db.exec(extraSql);
  // PGlite is single-connection: run one query at a time
  let chain = Promise.resolve();
  const exclusive = fn => { const p = chain.then(fn, fn); chain = p.catch(() => undefined); return p; };

  const server = http.createServer((req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    let raw = '';
    req.on('data', c => (raw += c));
    req.on('end', () => {
      const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(req.url || '');
      if (req.url === '/__sql' && req.method === 'POST') {
        exclusive(async () => (await db.query(JSON.parse(raw).sql)).rows).then(rows => send(200, rows), e => send(500, { message: String(e.message) }));
        return;
      }
      if (!m || req.method !== 'POST') return send(404, { message: 'not found' });
      if (req.headers.apikey !== key) return send(401, { message: 'Invalid API key' });
      const name = m[1];
      let args;
      try { args = JSON.parse(raw || '{}'); } catch { return send(400, { message: 'bad json' }); }
      const keys = Object.keys(args);
      if (!/^bfb_[a-z_]+$/.test(name) || keys.some(k => !/^p_[a-z_]+$/.test(k))) return send(404, { code: 'PGRST202', message: 'Could not find the function' });
      // like PostgREST: the call runs as the "anon" role, or as "authenticated" when a Supabase user's token is sent.
      // Test tokens: "owner-token" is a signed-in owner (bf_is_admin() true), "user-token" a signed-in non-owner.
      const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const role = bearer ? 'authenticated' : 'anon';
      exclusive(async () => {
        const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
        await db.exec(`set role ${role}`);
        await db.query("select set_config('test.owner', $1, false)", [bearer === 'owner-token' ? 'yes' : 'no']);
        try { return (await db.query(sql, keys.map(k => args[k]))).rows[0].r; }
        finally { await db.exec('reset role'); await db.exec("select set_config('test.owner', '', false)"); }
      }).then(v => send(200, v), e => (/does not exist|No function/i.test(e.message) ? send(404, { code: 'PGRST202', message: e.message })
        : /permission denied/i.test(e.message) ? send(403, { message: e.message }) : send(400, { message: String(e.message) })));
    });
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  return {
    db, key, port: server.address().port, url: `http://127.0.0.1:${server.address().port}`,
    sql: sql => exclusive(() => db.query(sql)).then(r => r.rows),
    close: () => new Promise(r => { server.close(() => r()); if (server.closeAllConnections) server.closeAllConnections(); }),
  };
}

/** Test accounts only (made-up passwords). The real accounts are in the git-ignored supabase/seed.local.sql. */
const TEST_SEED = `
insert into public.bfb_users (username, email, full_name, role, password_hash) values
  ('test_admin', 'admin@example.test', 'Test Admin', 'admin', crypt('AdminPass#1', gen_salt('bf', 6))),
  ('test_user',  null,                 'Test User',  'user',  crypt('UserPass#1',  gen_salt('bf', 6)));
`;

module.exports = { startFakeSupabase, TEST_SEED };

if (require.main === module) {
  startFakeSupabase({ port: Number(process.env.PORT) || 54321, extraSql: TEST_SEED }).then(s => console.log('fake supabase on', s.url, 'key', s.key));
}
