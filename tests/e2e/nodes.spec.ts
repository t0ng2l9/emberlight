import { expect, test } from '@playwright/test';
import { wrapEnvelope } from '../../src/core/save/checksum';

test('covers reward, shop (buy + remove + anti-SL), rest forge, treasure open, and event choice', async ({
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

  // 1. Battle -> Reward: claim embers + card + leave
  await page.evaluate(() => {
    const first = window.__EMBERLIGHT__!.buttons().find((b) => b.startsWith('map.node.'))!;
    window.__EMBERLIGHT__!.press(first);
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.debugWinBattle());
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RewardScene');

  const rewardCheck = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    const embersBefore = api.run()!.embers;
    const deckBefore = api.run()!.deck.length;
    api.press('reward.embers');
    api.press('reward.card.0');
    return {
      embersAfter: api.run()!.embers,
      embersBefore,
      deckAfter: api.run()!.deck.length,
      deckBefore,
    };
  });
  expect(rewardCheck.embersAfter).toBeGreaterThan(rewardCheck.embersBefore);
  expect(rewardCheck.deckAfter).toBe(rewardCheck.deckBefore + 1);

  await page.evaluate(() => window.__EMBERLIGHT__!.press('reward.continue'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  // Helper to inject a pending node into saved profile & reload into it (tests both UI & anti-SL)
  const injectPendingAndResume = async (pending: unknown, targetScene: string): Promise<void> => {
    const raw = await page.evaluate(() => window.localStorage.getItem('emberlight.profile')!);
    const env = JSON.parse(raw) as { payload: string };
    const prof = JSON.parse(env.payload) as { run: Record<string, unknown> };
    prof.run.embers = 500;
    prof.run.pending = pending;
    const wrapped = wrapEnvelope(prof);

    await page.evaluate((w) => {
      window.localStorage.setItem('emberlight.profile', w);
      window.localStorage.setItem('emberlight.profile.bak', w);
    }, wrapped);
    await page.reload();
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');
    await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.continue'));
    await page.waitForFunction((s) => window.__EMBERLIGHT__?.scene() === s, targetScene);
  };

  // 2. Shop: buy card + remove card + reload anti-SL verification
  const shopPending = {
    kind: 'shop',
    nodeId: 'test_shop',
    cards: [
      { card: 'arrow_tower', price: 25, sold: false },
      { card: 'fireball', price: 50, sold: false },
    ],
    relics: [{ relic: 'lucky_dice', price: 150, sold: false }],
    consumables: [{ id: 'pot_heal', price: 50, sold: false }],
    removeUsed: false,
  };
  await injectPendingAndResume(shopPending, 'ShopScene');

  const shopSnapshot1 = await page.evaluate(() => JSON.stringify(window.__EMBERLIGHT__!.run()!.pending));
  await page.reload();
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.continue'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'ShopScene');
  const shopSnapshot2 = await page.evaluate(() => JSON.stringify(window.__EMBERLIGHT__!.run()!.pending));
  expect(shopSnapshot2).toBe(shopSnapshot1);

  await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    api.press('shop.card.0');
    api.press('shop.remove');
    api.press('picker.card.0');
    api.press('picker.confirm');
    api.press('shop.leave');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  // 3. Rest: forge upgrade
  await injectPendingAndResume({ kind: 'rest', nodeId: 'test_rest', done: false }, 'RestScene');
  const upgradedCount = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    api.press('rest.forge');
    api.press('picker.card.0');
    api.press('picker.confirm');
    const plusCount = api.run()!.deck.filter((c) => c.endsWith('+')).length;
    api.press('rest.leave');
    return plusCount;
  });
  expect(upgradedCount).toBeGreaterThanOrEqual(1);
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  // 4. Treasure: open chest & claim relic
  await injectPendingAndResume(
    { kind: 'treasure', nodeId: 'test_tr', relic: 'quick_satchel', claimed: false },
    'TreasureScene',
  );
  const hasTreasureRelic = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    api.press('treasure.open');
    const has = api.run()!.relics.some((r) => r.id === 'quick_satchel');
    api.press('treasure.continue');
    return has;
  });
  expect(hasTreasureRelic).toBe(true);
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  // 5. Event: resolve choice & continue
  await injectPendingAndResume(
    { kind: 'event', nodeId: 'test_ev', eventId: 'ev_shrine', resolved: false, resultText: null },
    'EventScene',
  );
  await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    api.press('event.choice.1');
    api.press('event.continue');
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

  const errors = await page.evaluate(() => window.__EMBERLIGHT__!.errors);
  expect(errors).toEqual([]);
});
