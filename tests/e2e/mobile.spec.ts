import { expect, test, type Page } from '@playwright/test';

async function getCanvasRect(page: Page): Promise<{
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}> {
  return page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) throw new Error('canvas not found');
    const r = c.getBoundingClientRect();
    return {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    };
  });
}

async function uiToClient(
  page: Page,
  uiX: number,
  uiY: number,
): Promise<{ x: number; y: number }> {
  const mode = await page.evaluate(() => window.__EMBERLIGHT__?.layoutMode() ?? 'landscape');
  const uiW = mode === 'portrait' ? 540 : 960;
  const uiH = mode === 'portrait' ? 960 : 540;
  const rect = await getCanvasRect(page);
  return {
    x: rect.left + (uiX / uiW) * rect.width,
    y: rect.top + (uiY / uiH) * rect.height,
  };
}

async function dispatchTouchDrag(
  page: Page,
  points: Array<{ x: number; y: number }>,
): Promise<void> {
  if (points.length === 0) return;
  const cdp = await page.context().newCDPSession(page);
  const first = points[0]!;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: Math.round(first.x), y: Math.round(first.y) }],
  });
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: Math.round(p.x), y: Math.round(p.y) }],
    });
    await page.waitForTimeout(25);
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await cdp.detach();
}

test.describe('mobile responsive portrait, landscape, touch, and live rotation', () => {
  test('portrait 390x664 fits cleanly, supports real touch navigation, map drag-scroll, 0-offset touch-hold placement, and menu button', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 664 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));

    await page.goto('/?debug=1');
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene', undefined, {
      timeout: 15_000,
    });

    // 1. Canvas fits 100% inside portrait viewport with zero clipping and fills width/height
    const mode = await page.evaluate(() => window.__EMBERLIGHT__!.layoutMode());
    expect(mode).toBe('portrait');
    const rect = await getCanvasRect(page);
    expect(rect.left).toBeGreaterThanOrEqual(-0.5);
    expect(rect.top).toBeGreaterThanOrEqual(-0.5);
    expect(rect.right).toBeLessThanOrEqual(390.5);
    expect(rect.bottom).toBeLessThanOrEqual(664.5);
    expect(Math.max(rect.width / 390, rect.height / 664)).toBeGreaterThanOrEqual(0.95);

    // 2. Real touch tap on "新远征" row in portrait MainMenuScene (row index 1 -> y = 474 + 62 + 14 = 550)
    const newRunPt = await uiToClient(page, 270, 550);
    await page.touchscreen.tap(newRunPt.x, newRunPt.y);
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene', undefined, {
      timeout: 10_000,
    });

    // 3. Real touch tap on "启程远征" CTA button in portrait KeeperSelectScene (cx=270, y=960-48-14+24=922)
    const startRunPt = await uiToClient(page, 270, 922);
    await page.touchscreen.tap(startRunPt.x, startRunPt.y);
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene', undefined, {
      timeout: 10_000,
    });

    // 4. Touch swipe down inside RunMapScene ScrollList must scroll without accidentally entering a node
    const swipeTop = await uiToClient(page, 260, 320);
    const swipeBot = await uiToClient(page, 260, 620);
    await dispatchTouchDrag(page, [swipeTop, { x: swipeTop.x, y: (swipeTop.y + swipeBot.y) / 2 }, swipeBot]);
    await page.waitForTimeout(120);
    expect(await page.evaluate(() => window.__EMBERLIGHT__!.scene())).toBe('RunMapScene');

    // Enter first battle node cleanly
    const nodeBtn = await page.evaluate(() =>
      window.__EMBERLIGHT__!.buttons().find((id) => id.startsWith('map.node.')),
    );
    expect(nodeBtn).toBeTruthy();
    await page.evaluate((id) => window.__EMBERLIGHT__!.press(id!), nodeBtn);
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene', undefined, {
      timeout: 10_000,
    });

    // 5. Tap a tower card in portrait hand (upper half!) -> must NOT bleed through & cast onto map
    const towerCardInfo = await page.evaluate(() => {
      const sim = window.__EMBERLIGHT__!.sim()!;
      const hand = sim.state.deck.hand;
      const idx = hand.findIndex((c) => c.startsWith('arrow_tower') || c.startsWith('frost_totem') || c.startsWith('ember_beacon'));
      // Compute a valid lit buildable tile for test placement
      let tile: { col: number; row: number } | null = null;
      for (let r = 0; r < 12 && !tile; r++) {
        for (let c = 0; c < 20 && !tile; c++) {
          if (sim.validatePlay(idx, { kind: 'tile', col: c, row: r }) === null) {
            tile = { col: c, row: r };
          }
        }
      }
      return { idx, count: hand.length, tile };
    });
    expect(towerCardInfo.idx).toBeGreaterThanOrEqual(0);
    expect(towerCardInfo.tile).toBeTruthy();

    // Compute upper-half coordinate of that card in portrait hand (<=5 cards: row y=736, step=104)
    const count = towerCardInfo.count;
    const totalW = count * 96 + Math.max(0, count - 1) * 8;
    const startX = Math.max(8, Math.round((540 - totalW) / 2));
    const cardCenterX = startX + towerCardInfo.idx * 104 + 48;
    const cardUpperY = count <= 5 ? 736 + 16 : 684 + 16;
    const cardTapPt = await uiToClient(page, cardCenterX, cardUpperY);
    await page.touchscreen.tap(cardTapPt.x, cardTapPt.y);
    await page.waitForTimeout(80);

    // Zero premature cast on tap; cancel button is visible (targeting active)
    const afterTap = await page.evaluate(() => ({
      towers: window.__EMBERLIGHT__!.sim()!.state.towers.length,
      hasCancel: window.__EMBERLIGHT__!.buttons().includes('battle.cancelTarget'),
    }));
    expect(afterTap.towers).toBe(0);
    expect(afterTap.hasCancel).toBe(true);

    // 6. Touch-hold on target tile and release -> builds tower at EXACT 0-offset tile
    const tgt = towerCardInfo.tile!;
    const worldX = 4 + (tgt.col + 0.5) * 24;
    const worldY = 4 + (tgt.row + 0.5) * 24;
    const backingX = (worldX - 244) * (1080 / 488) + 540;
    const backingY = 152 + (worldY - 148) * (1080 / 488) + 328;
    const tileClientPt = await uiToClient(page, backingX / 2, backingY / 2);

    await dispatchTouchDrag(page, [
      { x: tileClientPt.x - 1, y: tileClientPt.y - 1 },
      tileClientPt,
    ]);
    await page.waitForTimeout(120);

    const placedTower = await page.evaluate(() => {
      const tw = window.__EMBERLIGHT__!.sim()!.state.towers[0];
      return tw ? { col: tw.tile.col, row: tw.tile.row } : null;
    });
    expect(placedTower).toEqual(tgt);

    // 7. Tap ☰ menu button in portrait HUD (488..526, 8..40) -> opens PauseOverlay without Esc key
    const menuPt = await uiToClient(page, 507, 24);
    await page.touchscreen.tap(menuPt.x, menuPt.y);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => window.__EMBERLIGHT__!.buttons().includes('pause.resume'))).toBe(true);
    await page.evaluate(() => window.__EMBERLIGHT__!.press('pause.resume'));
    await page.waitForTimeout(80);

    // 8. Start wave and rotate live Portrait -> Landscape -> Portrait without losing wave/tower state!
    await page.evaluate(() => window.__EMBERLIGHT__!.press('battle.startWave'));
    await page.waitForTimeout(150);
    const beforeRotate = await page.evaluate(() => {
      const sim = window.__EMBERLIGHT__!.sim()!;
      return { phase: sim.state.phase, towers: sim.state.towers.length, waveIndex: sim.state.waveIndex };
    });
    expect(beforeRotate.phase).toBe('wave');
    expect(beforeRotate.towers).toBe(1);

    await page.setViewportSize({ width: 780, height: 330 });
    await page.waitForTimeout(420);

    const landscapeCheck = await page.evaluate(() => {
      const c = document.querySelector('canvas')!;
      const r = c.getBoundingClientRect();
      const sim = window.__EMBERLIGHT__!.sim()!;
      return {
        mode: window.__EMBERLIGHT__!.layoutMode(),
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        phase: sim.state.phase,
        towers: sim.state.towers.length,
        hasMenuBtn: window.__EMBERLIGHT__!.buttons().includes('battle.menu'),
      };
    });
    expect(landscapeCheck.mode).toBe('landscape');
    expect(landscapeCheck.left).toBeGreaterThanOrEqual(-0.5);
    expect(landscapeCheck.top).toBeGreaterThanOrEqual(-0.5);
    expect(landscapeCheck.right).toBeLessThanOrEqual(780.5);
    expect(landscapeCheck.bottom).toBeLessThanOrEqual(330.5);
    expect(landscapeCheck.phase).toBe('wave');
    expect(landscapeCheck.towers).toBe(1);
    expect(landscapeCheck.hasMenuBtn).toBe(true);

    // Rotate back to Portrait
    await page.setViewportSize({ width: 390, height: 664 });
    await page.waitForTimeout(420);
    const backPortrait = await page.evaluate(() => {
      const sim = window.__EMBERLIGHT__!.sim()!;
      return {
        mode: window.__EMBERLIGHT__!.layoutMode(),
        phase: sim.state.phase,
        towers: sim.state.towers.length,
        errors: window.__EMBERLIGHT__!.errors,
      };
    });
    expect(backPortrait.mode).toBe('portrait');
    expect(backPortrait.phase).toBe('wave');
    expect(backPortrait.towers).toBe(1);
    expect(backPortrait.errors).toEqual([]);
    expect(consoleErrors).toEqual([]);

    await context.close();
  });

  test('mobile landscape 780x330 boots cleanly with zero top/bottom clipping', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 780, height: 330 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));

    await page.goto('/?debug=1');
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene', undefined, {
      timeout: 15_000,
    });

    expect(await page.evaluate(() => window.__EMBERLIGHT__!.layoutMode())).toBe('landscape');
    const rect = await getCanvasRect(page);
    expect(rect.left).toBeGreaterThanOrEqual(-0.5);
    expect(rect.top).toBeGreaterThanOrEqual(-0.5);
    expect(rect.right).toBeLessThanOrEqual(780.5);
    expect(rect.bottom).toBeLessThanOrEqual(330.5);
    expect(rect.height).toBeGreaterThanOrEqual(320);

    expect(await page.evaluate(() => window.__EMBERLIGHT__!.errors)).toEqual([]);
    expect(consoleErrors).toEqual([]);

    await context.close();
  });
});
