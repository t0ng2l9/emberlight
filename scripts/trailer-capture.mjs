/* eslint-disable no-console */
/* global window */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('artifacts/trailer');
fs.mkdirSync(OUT_DIR, { recursive: true });
const PORT = 4183;

const srv = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  shell: true,
  stdio: 'ignore',
});

async function waitReady(url, ms = 15000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry until preview server listens
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Preview server failed to start');
}

try {
  await waitReady(`http://localhost:${PORT}/`);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(`http://localhost:${PORT}/?trailer=1&debug=1`);
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, '01_title_lighthouse_1080p.png') });

  await page.evaluate(() => window.__EMBERLIGHT__.press('menu.newRun'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');
  await page.evaluate(() => {
    window.__EMBERLIGHT__.press('keeper.lamplighter');
    window.__EMBERLIGHT__.press('keeper.start');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT_DIR, '02_nautical_map_1080p.png') });

  await page.evaluate(() => {
    const first = window.__EMBERLIGHT__.buttons().find((b) => b.startsWith('map.node.'));
    window.__EMBERLIGHT__.press(first);
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');
  await page.evaluate(() => {
    const api = window.__EMBERLIGHT__;
    const sim = api.sim();
    api.dispatch({ type: 'aimBeam', targetAngleDeg10: 1900 });
    const tIdx = sim.state.deck.hand.findIndex((c) => c.startsWith('arrow_tower'));
    if (tIdx >= 0) {
      for (let r = 3; r < 10; r++) {
        let done = false;
        for (let c = 12; c < 18; c++) {
          if (sim.map.isBuildable({ col: c, row: r }) && (sim.state.light.grid[r * 20 + c] ?? 0) >= 1) {
            api.dispatch({ type: 'playCard', handIndex: tIdx, target: { kind: 'tile', col: c, row: r } });
            done = true;
            break;
          }
        }
        if (done) break;
      }
    }
    api.press('battle.startWave');
    api.setSpeed(2);
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT_DIR, '03_beam_sweep_combat_1080p.png') });
  console.log('Captured 3 trailer frames into', OUT_DIR);
  await browser.close();
} finally {
  srv.kill();
}
