import { expect, test } from '@playwright/test';

test('boots cleanly into MainMenuScene with zero console errors and all manifest textures generated', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(String(err));
  });

  await page.goto('/?debug=1');

  await page.waitForFunction(
    () => window.__EMBERLIGHT__?.scene() === 'MainMenuScene',
    undefined,
    { timeout: 15_000 },
  );

  const info = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    return {
      scene: api.scene(),
      errors: api.errors,
      textures: api.textures(),
    };
  });

  expect(info.scene).toBe('MainMenuScene');
  expect(info.errors).toEqual([]);
  expect(consoleErrors).toEqual([]);

  const texMap = new Map(info.textures.map((t) => [t.key, t.frameTotal]));
  expect(texMap.get('tileset_base')).toBe(8);
  expect(texMap.get('tileset_a1')).toBe(8);
  expect(texMap.get('tileset_a4')).toBe(8);
  expect(texMap.get('core')).toBe(2);
  expect(texMap.get('tower_arrow_tower')).toBe(3);
  expect(texMap.get('structure_spike_trap')).toBe(2);
  expect(texMap.get('enemy_wisp')).toBe(4);
  expect(texMap.get('enemy_extinguisher')).toBe(4);
  expect(texMap.get('card_icons')).toBe(110);
  expect(texMap.get('relic_icons')).toBe(48);
  expect(texMap.get('consumable_icons')).toBe(12);
  expect(texMap.get('achievement_icons')).toBe(40);
  expect(texMap.get('keeper_portraits')).toBe(4);
});
