import { expect, test } from '@playwright/test';

test('new profile starts lamplighter run into RunMapScene and writes profile.run', async ({
  page,
}) => {
  await page.goto('/?debug=1');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('menu.newRun');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');

  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('keeper.lamplighter');
    window.__EMBERLIGHT__!.press('keeper.start');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  const runInfo = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    return {
      keeper: api.run()?.keeper,
      act: api.run()?.act,
      savedRaw: window.localStorage.getItem('emberlight.profile') !== null,
      errors: api.errors,
    };
  });

  expect(runInfo.keeper).toBe('lamplighter');
  expect(runInfo.act).toBe(1);
  expect(runInfo.savedRaw).toBe(true);
  expect(runInfo.errors).toEqual([]);
});

test('debugGrant unlocks all keepers, daily/custom modes, and Codex/Profile switch cleanly', async ({
  page,
}) => {
  await page.goto('/?debug=1');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  // Grant 9000 XP to reach level 30
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.debugGrant({ accountXp: 9000 });
  });

  // Check Codex tabs
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.codex'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'CodexScene');
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('codex.tab.relics');
    window.__EMBERLIGHT__!.press('codex.tab.enemies');
    window.__EMBERLIGHT__!.press('codex.tab.consumables');
    window.__EMBERLIGHT__!.press('codex.tab.events');
    window.__EMBERLIGHT__!.press('codex.back');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  // Check Profile tabs
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.profile'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'ProfileScene');
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.press('profile.tab.achievements');
    window.__EMBERLIGHT__!.press('profile.tab.history');
    window.__EMBERLIGHT__!.press('profile.tab.stats');
    window.__EMBERLIGHT__!.press('profile.back');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

  // Check all 4 keepers and daily/custom modes unlocked
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.newRun'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');

  const checkRes = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    const okStorm = api.press('keeper.stormcaller');
    const okMist = api.press('keeper.mistweaver');
    const okIron = api.press('keeper.ironwarden');
    const okDaily = api.press('keeper.mode.daily');
    const okCustom = api.press('keeper.mode.custom');
    return {
      okStorm,
      okMist,
      okIron,
      okDaily,
      okCustom,
      level: api.profile().account.level,
      errors: api.errors,
    };
  });

  expect(checkRes.level).toBe(20);
  expect(checkRes.okStorm).toBe(true);
  expect(checkRes.okMist).toBe(true);
  expect(checkRes.okIron).toBe(true);
  expect(checkRes.okDaily).toBe(true);
  expect(checkRes.okCustom).toBe(true);
  expect(checkRes.errors).toEqual([]);
});
