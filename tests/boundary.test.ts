import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = resolve(process.cwd());
const CORE_DIR = join(ROOT_DIR, 'src', 'core');

const FORBIDDEN_PATTERNS: readonly string[] = [
  'phaser',
  '../render',
  'window.',
  'document.',
  'Math.random(',
  'Date.now(',
  'setTimeout(',
];

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('core layer boundary isolation', () => {
  it('src/core/**/*.ts contains no forbidden render, DOM, or non-deterministic APIs', () => {
    const files = collectTsFiles(CORE_DIR);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const rel = relative(ROOT_DIR, file).split('\\').join('/');
      for (const pattern of FORBIDDEN_PATTERNS) {
        if (content.includes(pattern)) {
          violations.push(`${rel} contains forbidden token "${pattern}"`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('src/render/zoom.ts has no import statements', () => {
    const zoomSource = readFileSync(join(ROOT_DIR, 'src', 'render', 'zoom.ts'), 'utf8');
    expect(zoomSource).not.toMatch(/\bimport\b/);
  });
});
