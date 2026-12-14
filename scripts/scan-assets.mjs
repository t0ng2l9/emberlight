import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, '..');
const PUBLIC_DIR = join(ROOT_DIR, 'public');
const ASSETS_DIR = join(PUBLIC_DIR, 'assets');
const SCAN_DIRS = [join(ASSETS_DIR, 'sprites'), join(ASSETS_DIR, 'audio')];
const OUTPUT_FILE = join(ASSETS_DIR, 'available.json');
const EXCLUDED_NAMES = new Set(['.gitkeep', 'available.json']);

/**
 * Recursively collect files inside a directory as forward-slash paths relative to public/.
 * @param {string} dir
 * @param {string[]} acc
 */
function collectFiles(dir, acc) {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (EXCLUDED_NAMES.has(entry.name)) {
      continue;
    }
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(fullPath, acc);
    } else if (entry.isFile()) {
      const rel = relative(PUBLIC_DIR, fullPath).split('\\').join('/');
      acc.push(rel);
    }
  }
}

mkdirSync(ASSETS_DIR, { recursive: true });
for (const dir of SCAN_DIRS) {
  mkdirSync(dir, { recursive: true });
}

const files = [];
for (const dir of SCAN_DIRS) {
  collectFiles(dir, files);
}

files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

writeFileSync(OUTPUT_FILE, `${JSON.stringify(files, null, 2)}\n`, 'utf8');
