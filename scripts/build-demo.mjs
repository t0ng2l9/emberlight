/* eslint-disable no-console */
import { spawnSync } from 'node:child_process';

console.log('[EMBERLIGHT] Building Steam Next Fest Demo target (VITE_BUILD_TARGET=demo -> dist-demo)...');
const scan = spawnSync('npm', ['run', 'assets:scan'], { stdio: 'inherit', shell: true });
if (scan.status !== 0) process.exit(scan.status ?? 1);

const res = spawnSync('npx', ['vite', 'build', '--outDir', 'dist-demo'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, VITE_BUILD_TARGET: 'demo' },
});
process.exit(res.status ?? 0);
