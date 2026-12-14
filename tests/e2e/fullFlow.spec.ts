import { expect, test } from '@playwright/test';

test('full end-to-end flow: fresh save -> skip prologue -> lamplighter -> battle/reward/map -> abandon summary -> codex & profile', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => consoleErrors.push(String(e)));

  await page.goto('/?debug=1');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  // 1. Fresh MainMenu -> open prologue -> skip back to MainMenu
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.prologue'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'PrologueScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('prologue.skip'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  // 2. Select lamplighter -> start run -> RunMapScene
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.newRun'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('keeper.lamplighter');
    window.__EMBERLIGHT__!.press('keeper.start');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  // 3. Enter floor 0 battle -> win -> claim reward -> back to map
  await page.evaluate(() => {
    const node = window.__EMBERLIGHT__!.buttons().find((b) => b.startsWith('map.node.'))!;
    window.__EMBERLIGHT__!.press(node);
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.debugWinBattle());
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RewardScene');
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('reward.embers');
    window.__EMBERLIGHT__!.press('reward.card.0');
    window.__EMBERLIGHT__!.press('reward.continue');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  // 4. Abandon run -> RunSummaryScene -> return to MainMenu
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('map.abandon');
    window.__EMBERLIGHT__!.press('dialog.confirm');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunSummaryScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('summary.continue'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  // 5. Inspect Codex and Profile after run
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.codex'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'CodexScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('codex.back'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.profile'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'ProfileScene');
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('profile.tab.history');
    window.__EMBERLIGHT__!.press('profile.tab.stats');
    window.__EMBERLIGHT__!.press('profile.back');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  const finalCheck = await page.evaluate(() => ({
    historyLen: window.__EMBERLIGHT__!.profile().history.length,
    codexCardsSeen: window.__EMBERLIGHT__!.profile().codex.cardsSeen.length,
    run: window.__EMBERLIGHT__!.profile().run,
    errors: window.__EMBERLIGHT__!.errors,
  }));

  expect(finalCheck.historyLen).toBe(1);
  expect(finalCheck.codexCardsSeen).toBeGreaterThan(0);
  expect(finalCheck.run).toBeNull();
  expect(finalCheck.errors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
