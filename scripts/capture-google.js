/**
 * Drives the REAL compiled app against the local fake Google (scripts/fake-google.js) and saves screenshots of the Google Drive section:
 * premium off, not connected, first upload with live progress, synced, backup files, backup progress, the "this computer was emptied" restore
 * (with real download progress), the combine dialog, and the same screens in dark mode and Bangla.
 *
 *   BONDHU_SYSTEM_PASSWORD=<iqbal_labs password>  npm run build:all
 *   BONDHU_SYSTEM_PASSWORD=... npx cross-env ELECTRON_RUN_AS_NODE= electron scripts/capture-google.js [outDir]
 *
 * Throw-away profile, demo data, fake Google: your real data and your real Google account are never touched.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const { app, shell } = require('electron');
const startFakeGoogle = require('./fake-google');

const root = path.resolve(__dirname, '..');
const outDir = path.resolve(process.argv[2] || path.join(root, 'docs', 'showcase', 'google'));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bondhu-google-'));
fs.mkdirSync(outDir, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const problems = [];
const checks = [];
const check = (name, ok, extra = '') => { checks.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

let fake = null;
function getUrl(url) { return new Promise((res, rej) => http.get(url, r => { r.resume(); res({ status: r.statusCode, location: r.headers.location }); }).on('error', rej)); }

(async () => {
  fake = await startFakeGoogle();
  process.env.BF_GOOGLE_TEST = JSON.stringify({ endpoints: fake.endpoints, clientId: 'test-client-id', clientSecret: 'test-secret' });
  // "open the browser": follow the fake consent page and hand the code to the app's loopback listener
  shell.openExternal = async url => { try { const a = await getUrl(url); if (a.location) await getUrl(a.location); } catch (e) { problems.push('openExternal: ' + e.message); } };
  require(path.join(root, 'dist-electron', 'main.js'));
  app.setPath('userData', profile);
  app.on('browser-window-created', (_e, win) => {
    win.webContents.on('console-message', (_ev, level, msg) => { if (level >= 2) problems.push(msg); });
    win.webContents.once('did-finish-load', () => run(win).catch(e => { problems.push(e.stack); finish(1); }));
  });
})();

function finish(code) {
  console.log(problems.length ? `\nConsole warnings/errors:\n${problems.slice(0, 15).join('\n')}` : '\nNo console errors.');
  console.log(`Screenshots: ${outDir}`);
  try { fake && fake.server.close(); } catch { /* closing */ }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* temp dir */ }
  app.exit(code || (checks.every(Boolean) ? 0 : 1));
}

async function run(win) {
  const pw = process.env.BONDHU_SYSTEM_PASSWORD;
  if (!pw) throw new Error('Set BONDHU_SYSTEM_PASSWORD to the iqbal_labs password.');
  win.unmaximize(); win.setContentSize(1280, 1000);
  const js = code => win.webContents.executeJavaScript(code, true);
  const call = (m, ...a) => js(`window.electronAPI.call(${JSON.stringify(m)}, ${JSON.stringify(a)})`);
  const g = (m, ...a) => js(`window.electronAPI.googleCall(${JSON.stringify(m)}, ${JSON.stringify(a)})`);
  const val = async p => { const r = await p; if (r && r.ok === false) throw new Error(r.error || 'call failed'); return r && 'data' in r ? r.data : r; };
  const shot = async (name, wait = 600) => {
    await sleep(wait);
    await js(`(() => { const h=[...document.querySelectorAll('h3')].find(h => /google drive|গুগল ড্রাইভ/i.test(h.textContent)); if (h) h.closest('.card-base').scrollIntoView({block:'start'}); })()`);
    await sleep(150);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, `${name}.png`), img.toPNG());
    console.log('  shot', name);
  };
  const click = text => js(`(() => { const want=${JSON.stringify([].concat(text).map(x => x.toLowerCase()))}; const b=[...document.querySelectorAll('button')].find(b => want.includes((b.textContent||'').trim().toLowerCase())); if (b && !b.disabled) { b.click(); return true; } return false; })()`);
  const bodyText = () => js('document.body.innerText');
  const nav = label => js(`(() => { const b=[...document.querySelectorAll('aside nav button')].find(b => /backup|ব্যাকআপ/i.test(b.textContent||'')); if (b) b.click(); return !!b; })()`);
  const prefs = (dark, lang) => js(`localStorage.setItem('bondhu_language','${lang}'); localStorage.setItem('bondhu_dark_mode','${dark}'); localStorage.setItem('bondhu_sidebar_collapsed','false'); location.reload()`);
  const reloadTo = async (dark, lang) => { await prefs(dark, lang); await sleep(3500); await nav('backup'); await sleep(1200); };
  const status = () => val(g('status'));

  await js(`localStorage.setItem('bondhu_language','en'); localStorage.setItem('bondhu_dark_mode','false')`);
  await sleep(2000);
  await val(call('login', 'iqbal_labs', pw));
  await val(call('loadDemoData'));
  await reloadTo(false, 'en');
  const demo = (await status()).local;
  console.log('demo data:', JSON.stringify(demo));
  check('demo data is loaded', demo.members > 0 && demo.collections > 0);

  // 1. premium off, 2. not connected
  await shot('01-premium-off');
  await val(g('setPremium', true)); await reloadTo(false, 'en');
  await shot('02-not-connected');

  // 3. sign in: the first sync uploads the demo data, with live progress
  fake.state.latency = 700;
  await click('Sign in with Google');
  await sleep(2600);
  const mid = await bodyText();
  check('progress panel is visible while the first upload runs', /uploading to google drive|saving|prepare|upload/i.test(mid) && /%/.test(mid));
  await shot('03-first-upload-progress', 0);
  await sleep(6500);
  fake.state.latency = 0;
  await reloadTo(false, 'en');
  let st = await status();
  check('the first sign-in uploaded the data', st.sync.lastRev >= 1 && !st.sync.dirty, `rev ${st.sync.lastRev}`);
  await shot('04-synced');
  const revAfterFirst = st.sync.lastRev;

  // 5. backup files
  await click('Backup files'); await sleep(900);
  await shot('05-files-empty');
  fake.state.latency = 500;
  const bk = g('driveBackup', '123456');
  await sleep(1400);
  await shot('06-backup-progress', 0);
  await bk; fake.state.latency = 0;
  await val(g('driveBackup', '123456'));
  await reloadTo(false, 'en'); await click('Backup files'); await sleep(900);
  await shot('07-files-list');

  // 8. the computer is emptied (all files deleted) and the user presses Sync: it must RESTORE, never upload the empty data
  await val(call('resetDatabase', true));
  await reloadTo(false, 'en');
  const empty = (await status()).local;
  check('this computer now has no data', !(empty.members || empty.collections || empty.expenses));
  await shot('08-emptied-computer');
  fake.state.slowDownload = 300; fake.state.latency = 250;
  check('the emptied computer offers to restore', /restore from google drive/i.test(await bodyText()));
  await click(['Restore from Google Drive', 'Sync now']); await sleep(4600);
  await shot('09-restore-progress', 0);
  const txt = await bodyText();
  check('restore progress is shown with a percentage', /restoring|download/i.test(txt) && /%/.test(txt));
  await sleep(7000);
  fake.state.slowDownload = 0; fake.state.latency = 0;
  await sleep(2500);
  await reloadTo(false, 'en');
  st = await status();
  check('the data came back from Google Drive (nothing empty was uploaded)', st.local.members === demo.members && st.local.collections === demo.collections, `members ${st.local.members}/${demo.members}`);
  check('the Drive copy was not replaced by empty data', st.sync.lastRev >= revAfterFirst);
  await shot('10-restored');

  // 11. combine: this computer holds different data than Google Drive
  await val(call('resetDatabase', true)); await sleep(300);
  await val(call('addMember', { name: 'Local Only Member', nid: '1990123456789', status: 'Active' }));
  await reloadTo(false, 'en');
  fake.state.latency = 0;
  await click(['Sync now','Back up now','Restore from Google Drive','Choose…']); await sleep(3000);
  const t2 = await bodyText();
  const dialog = /two sets of data/i.test(t2);
  if (!dialog) { const q = await status(); console.log('DEBUG local', JSON.stringify(q.local), 'sync', JSON.stringify(q.sync)); console.log(t2.split(String.fromCharCode(10)).filter(Boolean).slice(0, 14).join(' | ')); await shot('11x-debug', 100); }
  check('a new history next to a Drive copy asks what to do (combine dialog)', dialog);
  if (dialog) {
    await shot('11-combine-dialog', 200);
    await click('Continue'); await sleep(9000); await reloadTo(false, 'en');
    const m = (await status()).local;
    check('combining kept the Drive data and added the new member', m.members === demo.members + 1 && m.collections === demo.collections, 'members ' + m.members);
    await shot('11b-combined', 200);
  }

  // dark + Bangla
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  await reloadTo(true, 'en'); await shot('12-dark', 300);
  await reloadTo(false, 'bn'); await shot('13-bangla', 300);
  await reloadTo(true, 'bn'); await shot('14-dark-bangla', 300);

  finish(0);
}
