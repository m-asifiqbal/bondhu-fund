/**
 * Bundles the Electron main process and preload into single files in dist-electron/ (no node_modules ship in the app).
 * Type checking is done separately by `tsc -p tsconfig.electron.json --noEmit`.
 */
const path = require('path');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '..');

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
  logLevel: 'warning',
});
console.log('electron bundle ready');
