import { expect, test } from '@playwright/test';

test('RunMap enters floor 0 battle, wins via debugWinBattle into RewardScene, and resumes RewardScene after reload', async ({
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

  await page.evaluate(() => {
    const first = window.__EMBERLIGHT__!.buttons().find((b) => b.startsWith('map.node.'))!;
    window.__EMBERLIGHT__!.press(first);
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');

  await page.evaluate(() => window.__EMBERLIGHT__!.debugWinBattle());
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RewardScene');

  // Reload page -> Continue Run must route directly back into pending RewardScene
  await page.reload();
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.continue'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RewardScene');

  const errors = await page.evaluate(() => window.__EMBERLIGHT__!.errors);
  expect(errors).toEqual([]);
});
