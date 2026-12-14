import { expect, test } from '@playwright/test';

test('completes streamlined 1-battle guided prologue via debugWinBattle -> prologueDone=true and Level 2 unlocked', async ({
  page,
}) => {
  await page.goto('/?debug=1');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.prologue'));

  for (let i = 0; i < 1; i++) {
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'PrologueScene');
    await page.evaluate(() => window.__EMBERLIGHT__!.press('prologue.startBattle'));
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');
    await page.evaluate(() => window.__EMBERLIGHT__!.debugWinBattle());
  }

  // Victory graduation screen appears with direct expedition & return-to-menu actions
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'PrologueScene');
  await page.waitForFunction(() =>
    window.__EMBERLIGHT__!.buttons().includes('prologue.startExpedition'),
  );
  await page.evaluate(() => window.__EMBERLIGHT__!.press('prologue.returnMenu'));

  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  const res = await page.evaluate(() => {
    const p = window.__EMBERLIGHT__!.profile();
    return {
      prologueDone: p.prologueDone,
      level: p.account.level,
      xp: p.account.xp,
      unlocks: p.unlocks,
      errors: window.__EMBERLIGHT__!.errors,
    };
  });

  expect(res.prologueDone).toBe(true);
  expect(res.level).toBe(2);
  expect(res.xp).toBeGreaterThanOrEqual(80);
  expect(res.unlocks).toContain('card:thermal_core');
  expect(res.unlocks).toContain('card:conductor');
  expect(res.errors).toEqual([]);
});

test('run summary persists score/XP/history and clears run so continue is disabled', async ({
  page,
}) => {
  await page.goto('/?debug=1');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.newRun'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('keeper.lamplighter');
    window.__EMBERLIGHT__!.press('keeper.start');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  // Win floor 0 battle so score > 0
  await page.evaluate(() => {
    const first = window.__EMBERLIGHT__!.buttons().find((b) => b.startsWith('map.node.'))!;
    window.__EMBERLIGHT__!.press(first);
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.debugWinBattle());
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RewardScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('reward.continue'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  // Abandon run into RunSummaryScene
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('map.abandon');
    window.__EMBERLIGHT__!.press('dialog.confirm');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunSummaryScene');

  await page.evaluate(() => window.__EMBERLIGHT__!.press('summary.continue'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  const endState = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    const p = api.profile();
    return {
      run: p.run,
      historyLen: p.history.length,
      xp: p.account.xp,
      errors: api.errors,
    };
  });

  expect(endState.run).toBeNull();
  expect(endState.historyLen).toBe(1);
  expect(endState.xp).toBeGreaterThan(0);
  expect(endState.errors).toEqual([]);
});
