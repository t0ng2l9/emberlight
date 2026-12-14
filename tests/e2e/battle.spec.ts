import { expect, test } from '@playwright/test';

test('battle build, upgrade, spell, wave 1 clear checkpoint reload, and consumable usage', async ({
  page,
}) => {
  test.setTimeout(60_000);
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

  // Grant consumable before entering battle
  await page.evaluate(() => {
    window.__EMBERLIGHT__!.debugGrant({ consumable: 'pot_supplies' });
    const btns = window.__EMBERLIGHT__!.buttons();
    const firstNode = btns.find((b) => b.startsWith('map.node.'))!;
    window.__EMBERLIGHT__!.press(firstNode);
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');

  // Use consumable pot_supplies (+30 supplies), build tower, upgrade it, start Wave 1 at 8x speed
  const beforeReload = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    const sim = api.sim()!;
    const supBefore = sim.state.supplies;
    api.press('battle.consumable.0');
    const supAfterCons = sim.state.supplies;
    const slot0After = sim.state.consumables[0];

    // Find any playable tower card in hand and a valid buildable tile
    const hand = sim.state.deck.hand;
    const towerIdx = hand.findIndex((c, idx) => {
      const base = c.endsWith('+') ? c.slice(0, -1) : c;
      const def = sim.gameConfig.cards.get(base);
      if (def?.type !== 'tower') return false;
      const cost = sim.effectiveCardCost(idx);
      return cost.energy <= sim.state.energy && cost.supplies <= sim.state.supplies;
    });
    let builtTile = { col: 0, row: 0 };
    outer: for (let r = 0; r < 12; r++) {
      for (let c = 0; c < 20; c++) {
        if (sim.map.isBuildable({ col: c, row: r }) && (sim.state.light.grid[r * 20 + c] ?? 0) >= 1) {
          builtTile = { col: c, row: r };
          break outer;
        }
      }
    }
    if (towerIdx >= 0) {
      api.dispatch({ type: 'playCard', handIndex: towerIdx, target: { kind: 'tile', ...builtTile } });
    }
    const builtUid = sim.state.towers[0]?.uid;
    if (builtUid !== undefined) {
      api.dispatch({ type: 'upgradeTower', uid: builtUid });
    }

    api.setSpeed(8);
    api.press('battle.startWave');

    return {
      supBefore,
      supAfterCons,
      slot0After,
      towerCount: sim.state.towers.length,
      towerLevel: sim.state.towers[0]?.level ?? 0,
    };
  });

  expect(beforeReload.supAfterCons).toBeGreaterThan(beforeReload.supBefore);
  expect(beforeReload.slot0After).toBeNull();
  expect(beforeReload.towerCount).toBe(1);
  expect(beforeReload.towerLevel).toBe(2);

  // Wait for Wave 1 to finish and enter Wave 2 build phase (auto-checkpoint saved)
  await page.waitForFunction(
    () => {
      const s = window.__EMBERLIGHT__?.sim()?.state;
      return s && s.phase === 'build' && s.waveIndex >= 1;
    },
    undefined,
    { timeout: 40_000 },
  );

  const preReloadSnap = await page.evaluate(() => {
    const s = window.__EMBERLIGHT__!.sim()!.state;
    return {
      waveIndex: s.waveIndex,
      supplies: s.supplies,
      towers: s.towers.map((t) => ({ defId: t.defId, level: t.level, tile: t.tile })),
    };
  });

  // Reload page and continue run -> must restore exact Wave 2 build checkpoint!
  await page.reload();
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.continue'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');

  const postReloadSnap = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    const s = api.sim()!.state;
    return {
      phase: s.phase,
      waveIndex: s.waveIndex,
      supplies: s.supplies,
      towers: s.towers.map((t) => ({ defId: t.defId, level: t.level, tile: t.tile })),
      errors: api.errors,
    };
  });

  expect(postReloadSnap.phase).toBe('build');
  expect(postReloadSnap.waveIndex).toBe(preReloadSnap.waveIndex);
  expect(postReloadSnap.supplies).toBe(preReloadSnap.supplies);
  expect(postReloadSnap.towers).toEqual(preReloadSnap.towers);
  expect(postReloadSnap.errors).toEqual([]);
});

test('CR-03 targeting 0.25x bullet-time and tactical pause allow mid-wave card targeting & play', async ({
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
    const firstNode = window.__EMBERLIGHT__!.buttons().find((b) => b.startsWith('map.node.'))!;
    window.__EMBERLIGHT__!.press(firstNode);
  });
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');

  // In build phase, pressing P must NOT trigger tactical pause
  await page.keyboard.press('p');
  const buildPauseCheck = await page.evaluate(() => window.__EMBERLIGHT__!.isPaused());
  expect(buildPauseCheck).toBe(false);

  // Start wave 1
  await page.evaluate(() => window.__EMBERLIGHT__!.press('battle.startWave'));
  await page.waitForFunction(() => window.__EMBERLIGHT__?.sim()?.state.phase === 'wave');

  // Press a targeting card button -> timeScale must drop to 0.25, then restore to 1 on cancel button
  const slowMoCheck = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    const sim = api.sim()!;
    // Find any playable targeting card in hand (target !== 'none')
    let targetIdx = -1;
    const targetingIds = new Set(['arrow_tower', 'fireball', 'frost_totem', 'flame_brazier', 'sharpen', 'spark_bolt', 'spike_trap']);
    for (let i = 0; i < sim.state.deck.hand.length; i++) {
      const raw = sim.state.deck.hand[i]!;
      const base = raw.endsWith('+') ? raw.slice(0, -1) : raw;
      if (!targetingIds.has(base)) continue;
      const cost = sim.effectiveCardCost(i);
      if (cost.energy <= sim.state.energy && cost.supplies <= sim.state.supplies) {
        targetIdx = i;
        break;
      }
    }
    const tsBefore = api.timeScale();
    if (targetIdx >= 0) {
      api.press(`battle.card.${targetIdx}`);
    }
    const tsDuring = api.timeScale();
    // Click on-screen ✕ 取消 button -> must cancel targeting and restore timeScale to 1
    api.press('battle.cancelTarget');
    const tsAfterBtnCancel = api.timeScale();
    if (targetIdx >= 0) {
      api.press(`battle.card.${targetIdx}`);
    }
    return { targetIdx, tsBefore, tsDuring, tsAfterBtnCancel };
  });

  expect(slowMoCheck.targetIdx).toBeGreaterThanOrEqual(0);
  expect(slowMoCheck.tsBefore).toBe(1);
  expect(slowMoCheck.tsDuring).toBe(0.25);
  expect(slowMoCheck.tsAfterBtnCancel).toBe(1);

  // Cancel targeting with Escape -> timeScale returns to 1
  await page.keyboard.press('Escape');
  const tsAfterCancel = await page.evaluate(() => window.__EMBERLIGHT__!.timeScale());
  expect(tsAfterCancel).toBe(1);

  // Press P for tactical pause -> paused is true, quota drops 2 -> 1, preserved across Esc pause menu, and card targeting still works
  await page.keyboard.press('p');
  await page.keyboard.press('Escape'); // opens PauseOverlay
  await page.evaluate(() => window.__EMBERLIGHT__!.press('pause.resume')); // closes PauseOverlay
  const pauseCheck = await page.evaluate((idx) => {
    const api = window.__EMBERLIGHT__!;
    const paused = api.isPaused();
    const sim = api.sim()!;
    const pauseCount = sim.state.stats.tacticalPauses ?? 0;
    const remAfter1 = sim.state.tacticalPausesRemainingThisWave;
    api.press(`battle.card.${idx}`);
    const tsWhilePaused = api.timeScale();
    return { paused, pauseCount, remAfter1, tsWhilePaused, errors: api.errors };
  }, slowMoCheck.targetIdx);

  expect(pauseCheck.paused).toBe(true);
  expect(pauseCheck.pauseCount).toBe(1);
  expect(pauseCheck.remAfter1).toBe(1);
  expect(pauseCheck.tsWhilePaused).toBe(0.25);
  expect(pauseCheck.errors).toEqual([]);

  // Option A quota verification: resume -> 2nd pause succeeds (rem=0) -> resume -> 3rd pause rejected while targeting bullet-time stays free
  await page.keyboard.press('Escape'); // cancel targeting
  await page.keyboard.press('p'); // unpause
  await page.keyboard.press('p'); // 2nd pause (consumes final charge)
  await page.keyboard.press('p'); // unpause
  await page.keyboard.press('p'); // 3rd pause attempt -> must NOT pause!
  const quotaCheck = await page.evaluate((idx) => {
    const api = window.__EMBERLIGHT__!;
    const sim = api.sim()!;
    const pausedAfter3rd = api.isPaused();
    const remAfter3rd = sim.state.tacticalPausesRemainingThisWave;
    api.press(`battle.card.${idx}`);
    const bulletTimeFree = api.timeScale();
    return { pausedAfter3rd, remAfter3rd, bulletTimeFree, errors: api.errors };
  }, slowMoCheck.targetIdx);

  expect(quotaCheck.pausedAfter3rd).toBe(false);
  expect(quotaCheck.remAfter3rd).toBe(0);
  expect(quotaCheck.bulletTimeFree).toBe(0.25);
  expect(quotaCheck.errors).toEqual([]);
});
