/**
 * Bundles the Electron main process and preload into single files in dist-electron/ (no node_modules ship in the app).
 * Type checking is done separately by `tsc -p tsconfig.electron.json --noEmit`.
 */
const path = require('path');
const esbuild = require('esbuild');
const fs = require('fs');
const root = path.resolve(__dirname, '..');

// The Supabase address and PUBLISHABLE key are compiled into the app (config/supabase.json is git-ignored; see config/supabase.example.json).
// Without them the build still runs, but nobody can sign in (it fails closed). BF_SUPABASE_CONFIG points at another file (used for test builds).
const define = { 'process.env.BF_SUPABASE_URL_BUILT': '""', 'process.env.BF_SUPABASE_KEY_BUILT': '""' };
try {
  const cfg = JSON.parse(fs.readFileSync(process.env.BF_SUPABASE_CONFIG || path.join(root, 'config', 'supabase.json'), 'utf8'));
  if (cfg.SUPABASE_URL && cfg.SUPABASE_PUBLISHABLE_KEY) {
    define['process.env.BF_SUPABASE_URL_BUILT'] = JSON.stringify(cfg.SUPABASE_URL);
    define['process.env.BF_SUPABASE_KEY_BUILT'] = JSON.stringify(cfg.SUPABASE_PUBLISHABLE_KEY);
    console.log('Supabase address compiled in:', cfg.SUPABASE_URL);
  } else console.warn('WARNING: config/supabase.json has no SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY: this build cannot sign anyone in');
} catch { console.warn('WARNING: no config/supabase.json: this build cannot sign anyone in'); }

esbuild.buildSync({
  absWorkingDir: root,
  entryPoints: ['electron/main.ts', 'electron/preload.ts'],
  outdir: process.env.BF_OUTDIR || 'dist-electron',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['electron'],
  legalComments: 'none',
  define,
  logLevel: 'warning',
});
console.log('electron bundle ready');
