/**
 * Screenshots of the colour themes (day and night) on the real screens, into the folder given as the first argument.
 *   BONDHU_SYSTEM_PASSWORD=<iqbal_labs password> npm run build:all
 *   BONDHU_SYSTEM_PASSWORD=... electron scripts/capture-themes.js <outDir>
 * Isolated throw-away profile with demo data.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');

const root = path.resolve(__dirname, '..');
const outDir = path.resolve(process.argv[2] || path.join(root, 'docs', 'showcase', 'themes'));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bondhu-themes-'));
fs.mkdirSync(outDir, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const problems = [];

require(path.join(root, 'dist-electron', 'main.js'));
app.setPath('userData', profile);
app.on('browser-window-created', (_e, win) => {
  win.webContents.on('console-message', (_ev, level, msg) => { if (level >= 2) problems.push(msg); });
  win.webContents.once('did-finish-load', () => run(win).catch(e => { problems.push(e.stack); done(1); }));
});
function done(code) {
  console.log(problems.length ? `Console warnings/errors:\n${problems.slice(0, 12).join('\n')}` : 'No console errors.');
  console.log('Screenshots:', outDir);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* temp */ }
  app.exit(code || 0);
}

async function run(win) {
  const pw = process.env.BONDHU_SYSTEM_PASSWORD;
  if (!pw) throw new Error('Set BONDHU_SYSTEM_PASSWORD');
  win.unmaximize(); win.setContentSize(1440, 900);
  const js = code => win.webContents.executeJavaScript(code, true);
  const call = (m, ...a) => js(`window.electronAPI.call(${JSON.stringify(m)}, ${JSON.stringify(a)})`);
  const shot = async name => { await sleep(900); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(outDir, name + '.png'), img.resize({ width: 1440 }).toPNG()); console.log('  shot', name); };
  const nav = re => js(`(() => { const b=[...document.querySelectorAll('aside nav button')].find(b => new RegExp(${JSON.stringify(re)}, 'i').test(b.textContent||'')); if (b) b.click(); return !!b; })()`);
  const set = async (theme, dark, lang = 'en', custom = '') => {
    await js(`localStorage.setItem('bondhu_theme','${theme}'); ${custom ? `localStorage.setItem('bondhu_theme_custom','${custom}');` : ''} localStorage.setItem('bondhu_dark_mode','${dark}'); localStorage.setItem('bondhu_language','${lang}'); localStorage.setItem('bondhu_sidebar_collapsed','false'); location.reload()`);
    await sleep(3500);
  };

  await js(`localStorage.setItem('bondhu_language','en')`); await sleep(1500);
  await call('login', 'iqbal_labs', pw);
  await call('loadDemoData');
  await set('emerald', false);
  const bad = await js(`[...document.documentElement.style].filter(k => k.startsWith('--')).length`);
  console.log('theme variables set on <html>:', bad);

  await nav('overview'); await shot('01-emerald-day-overview');
  for (const [id, dark] of [['ocean', false], ['ocean', true], ['rose', false], ['plum', true], ['sunset', false], ['amber', true], ['graphite', false], ['indigo', true]]) {
    await set(id, dark); await nav('overview'); await shot(`02-${id}-${dark ? 'night' : 'day'}-overview`);
  }
  await set('teal', false); await nav('collections'); await shot('03-teal-day-collections');
  await set('violet', true); await nav('collections'); await shot('04-violet-night-collections');
  await set('custom', false, 'en', '#0d9488'); await nav('settings'); await sleep(1500); await js(`(() => { const h=[...document.querySelectorAll('h3')].find(h => /appearance|চেহারা/i.test(h.textContent)); if (h) h.scrollIntoView({block:'start'}); })()`); await sleep(500); await shot('05-custom-day-settings');
  await set('ocean', true); await nav('settings'); await sleep(1500); await js(`(() => { const h=[...document.querySelectorAll('h3')].find(h => /appearance|চেহারা/i.test(h.textContent)); if (h) h.scrollIntoView({block:'start'}); })()`); await sleep(500); await shot('06-ocean-night-settings');
  await set('rose', false, 'bn'); await nav('settings|সেটিং'); await sleep(1500); await js(`(() => { const h=[...document.querySelectorAll('h3')].find(h => /appearance|চেহারা/i.test(h.textContent)); if (h) h.scrollIntoView({block:'start'}); })()`); await sleep(500); await shot('07-rose-day-bangla-settings');
  await set('emerald', false); await nav('backup|ব্যাক'); await shot('08-emerald-day-backup');
  done(0);
}
