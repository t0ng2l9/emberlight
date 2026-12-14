import { expect, test } from '@playwright/test';

test.describe('Step 1 Polish: Preload fallback, Ascension cumulative UI, Awakening preview, Hand sort', () => {
  test('recovers cleanly via manual skip when an external sprite request hangs forever', async ({
    page,
  }) => {
    test.setTimeout(30_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    // Simulate a permanently stalled Cloudflare asset request
    await page.route('**/assets/sprites/menu_keyart.png*', () => {
      // Intentionally never fulfill or abort to mimic a hung HTTP/2 stream
    });

    await page.goto('/?debug=1');

    // Wait for the 4s skip button to register while PreloadScene is stalled
    await page.waitForFunction(
      () => window.__EMBERLIGHT__?.buttons().includes('preload.skip') === true,
      undefined,
      { timeout: 10_000 },
    );

    await page.evaluate(() => {
      window.__EMBERLIGHT__!.press('preload.skip');
    });

    await page.waitForFunction(
      () => window.__EMBERLIGHT__?.scene() === 'MainMenuScene',
      undefined,
      { timeout: 10_000 },
    );

    const state = await page.evaluate(() => ({
      scene: window.__EMBERLIGHT__!.scene(),
      errors: window.__EMBERLIGHT__!.errors,
      hasCoreTex: window.__EMBERLIGHT__!.textures().some((t) => t.key === 'core'),
    }));

    expect(state.scene).toBe('MainMenuScene');
    expect(state.hasCoreTex).toBe(true);
    expect(state.errors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('displays cumulative Ascension modal in KeeperSelect and TopBar, plus Lv.2 awakening comparison & hand sort in Battle', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto('/?debug=1');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

    // Unlock Ascension 20 and open KeeperSelectScene
    await page.evaluate(() => {
      window.__EMBERLIGHT__!.debugGrant({ unlockAll: true });
      window.__EMBERLIGHT__!.press('menu.newRun');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');

    // Step Ascension up to 15 and open cumulative summary modal
    const modalButtons = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.press('keeper.lamplighter');
      for (let i = 0; i < 15; i++) {
        api.press('keeper.asc.inc');
      }
      api.press('keeper.asc.summary');
      return api.buttons();
    });
    expect(modalButtons).toContain('ascension.modal.close');

    // Capture screenshot of Ascension Cumulative Summary Modal when requested
    if (process.env.CAPTURE_STEP1_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_STEP1_SHOTS}/step1_ascension_modal.png`,
      });
    }

    // Close modal and start run at Ascension 15
    await page.evaluate(() => {
      window.__EMBERLIGHT__!.press('ascension.modal.close');
      window.__EMBERLIGHT__!.press('keeper.start');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

    // Verify TopBar clickable Ascension badge exists and opens summary modal
    const topBarCheck = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const hasBadge = api.buttons().includes('topbar.ascension');
      api.press('topbar.ascension');
      const modalOpened = api.buttons().includes('ascension.modal.close');
      api.press('ascension.modal.close');
      return { hasBadge, modalOpened, runAsc: api.run()?.ascension };
    });
    expect(topBarCheck.hasBadge).toBe(true);
    expect(topBarCheck.modalOpened).toBe(true);
    expect(topBarCheck.runAsc).toBe(15);

    // Enter first battle node
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.debugGrant({ consumable: 'pot_supplies' });
      const firstNode = api.buttons().find((b) => b.startsWith('map.node.'))!;
      api.press(firstNode);
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');

    // Test hand sort button: inject unsorted hand order and press battle.sortHand
    const sortRes = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const sim = api.sim()!;
      const mutableHand = sim.state.deck.hand as string[];
      mutableHand.splice(
        0,
        mutableHand.length,
        'curse_rust',
        'fireball',
        'spike_trap',
        'arrow_tower',
        'thermal_core',
        'repeater_tower',
      );
      api.press('battle.sortHand');
      return [...sim.state.deck.hand];
    });
    expect(sortRes[0]).toBe('arrow_tower');
    expect(sortRes[1]).toBe('repeater_tower');
    expect(sortRes[2]).toBe('thermal_core');
    expect(sortRes[3]).toBe('fireball');
    expect(sortRes[4]).toBe('spike_trap');
    expect(sortRes[5]).toBe('curse_rust');

    // Use pot_supplies consumable, build arrow_tower, upgrade to Lv.2, select it via map click
    const builtInfo = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const sim = api.sim()!;
      api.press('battle.consumable.0');
      let target = { col: 0, row: 0 };
      outer: for (let r = 2; r < 10; r++) {
        for (let c = 4; c < 16; c++) {
          if (sim.map.isBuildable({ col: c, row: r }) && (sim.state.light.grid[r * 20 + c] ?? 0) >= 1) {
            target = { col: c, row: r };
            break outer;
          }
        }
      }
      const playRes = api.dispatch({
        type: 'playCard',
        handIndex: 0,
        target: { kind: 'tile', ...target },
      });
      const uid = sim.state.towers[0]?.uid;
      const upgRes = uid !== undefined ? api.dispatch({ type: 'upgradeTower', uid }) : null;
      const rect = document.querySelector('canvas')!.getBoundingClientRect();
      return {
        target,
        playRes,
        upgRes,
        level: sim.state.towers[0]?.level ?? 0,
        rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      };
    });
    expect(builtInfo.level).toBe(2);
    await page.waitForTimeout(120);

    // Click the built Lv.2 tower on canvas (UI map coords: (4 + col*24 + 12) * 1.5 out of 960x540)
    const uiX = (4 + builtInfo.target.col * 24 + 12) * 1.5;
    const uiY = (4 + builtInfo.target.row * 24 + 12) * 1.5;
    const clickX = builtInfo.rect.left + (uiX / 960) * builtInfo.rect.width;
    const clickY = builtInfo.rect.top + (uiY / 540) * builtInfo.rect.height;
    await page.mouse.click(clickX, clickY);

    await page.waitForFunction(
      () =>
        window.__EMBERLIGHT__?.buttons().includes('tower.upgrade.A') === true &&
        window.__EMBERLIGHT__?.buttons().includes('tower.upgrade.B') === true,
      undefined,
      { timeout: 5000 },
    );

    if (process.env.CAPTURE_STEP1_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_STEP1_SHOTS}/step1_battle_awakening_landscape.png`,
      });
    }

    // Resize to mobile portrait 390x844 and capture portrait awakening + hand sort screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.layoutMode() === 'portrait');
    await page.waitForTimeout(250);

    if (process.env.CAPTURE_STEP1_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_STEP1_SHOTS}/step1_battle_awakening_portrait.png`,
      });
    }

    expect(pageErrors).toEqual([]);
  });
});
