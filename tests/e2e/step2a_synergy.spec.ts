import { expect, test } from '@playwright/test';

test.describe('Phase 2A synergy, placement preview, finisher cards & combo VFX', () => {
  test('renders live tower linkages, placement preview badge, and combust reaction without errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(String(err)));

    await page.setViewportSize({ width: 960, height: 540 });
    await page.goto('/?debug=1');
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

    // Start a fresh run as lamplighter and enter the first battle node
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.debugGrant({ unlockAll: true });
      api.press('menu.newRun');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');
    await page.evaluate(() => {
      window.__EMBERLIGHT__!.press('keeper.start');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.debugGrant({ relic: 'ash_fuse' });
      const firstNode = api.buttons().find((b) => b.startsWith('map.node.'))!;
      api.press(firstNode);
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');

    // Inject Phase 2A synergy cards and find 3 adjacent lit buildable tiles
    const setup = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const sim = api.sim()!;
      const st = sim.state as unknown as {
        energy: number;
        supplies: number;
        deck: { hand: string[] };
      };
      st.energy = 10;
      st.supplies = 200;
      st.deck.hand.splice(
        0,
        st.deck.hand.length,
        'repeater_tower',
        'flame_brazier',
        'frost_totem',
        'thermal_core',
        'combust_surge',
      );

      // Find 3 lit buildable tiles within 2.5 tiles of each other
      const litTiles: Array<{ col: number; row: number }> = [];
      for (let r = 2; r < 10; r++) {
        for (let c = 2; c < 18; c++) {
          if (sim.map.isBuildable({ col: c, row: r }) && (sim.state.light.grid[r * 20 + c] ?? 0) >= 1) {
            litTiles.push({ col: c, row: r });
          }
        }
      }
      let cluster: Array<{ col: number; row: number }> = [];
      for (const a of litTiles) {
        const near = litTiles.filter(
          (b) => (b.col !== a.col || b.row !== a.row) && Math.hypot(b.col - a.col, b.row - a.row) <= 2.4,
        );
        if (near.length >= 2) {
          cluster = [a, near[0]!, near[1]!];
          break;
        }
      }
      if (cluster.length < 3) {
        throw new Error(`Could not find 3 adjacent lit tiles (found ${litTiles.length})`);
      }

      // Build repeater_tower at cluster[0] and flame_brazier at cluster[1]
      const r1 = api.dispatch({
        type: 'playCard',
        handIndex: 0,
        target: { kind: 'tile', ...cluster[0]! },
      });
      const r2 = api.dispatch({
        type: 'playCard',
        handIndex: 0, // flame_brazier shifted to index 0
        target: { kind: 'tile', ...cluster[1]! },
      });

      const activeLinks = sim.getActiveTowerLinks();
      const rect = document.querySelector('canvas')!.getBoundingClientRect();
      return {
        cluster,
        r1Ok: r1?.ok ?? false,
        r2Ok: r2?.ok ?? false,
        linkKinds: activeLinks.map((l) => l.kind),
        handNow: [...sim.state.deck.hand],
        rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      };
    });

    expect(setup.r1Ok).toBe(true);
    expect(setup.r2Ok).toBe(true);
    expect(setup.linkKinds).toContain('emberEnchant');
    expect(setup.handNow[0]).toBe('frost_totem');

    // Select frost_totem via keyboard '1' and hover cluster[2] to trigger placement synergy preview!
    await page.keyboard.press('1');
    await page.waitForTimeout(100);
    const hoverTile = setup.cluster[2]!;
    const hoverUiX = (4 + hoverTile.col * 24 + 12) * 1.5;
    const hoverUiY = (4 + hoverTile.row * 24 + 12) * 1.5;
    await page.mouse.move(
      setup.rect.left + (hoverUiX / 960) * setup.rect.width,
      setup.rect.top + (hoverUiY / 540) * setup.rect.height,
    );
    await page.waitForTimeout(180);

    if (process.env.CAPTURE_STEP2A_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_STEP2A_SHOTS}/step2a_synergy_preview.png`,
      });
    }

    // Place frost_totem at cluster[2], boost repeater_tower with 1-cost thermal_core, start wave
    const combatRes = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const sim = api.sim()!;
      const st = sim.state as unknown as {
        energy: number;
        enemies: Array<{ alive: boolean; pos: { x: number; y: number }; hp: number; maxHp: number; burn: { stacks: number; ticksLeft: number; tickIn: number; sourceTowerUid: number | null } | null }>;
      };
      // Cancel targeting, then dispatch frost_totem & thermal_core cleanly
      const tile2 = sim.state.towers[0]!;
      const frostTile = (() => {
        for (let r = 2; r < 10; r++) {
          for (let c = 2; c < 18; c++) {
            if (
              sim.map.isBuildable({ col: c, row: r }) &&
              (sim.state.light.grid[r * 20 + c] ?? 0) >= 1 &&
              !sim.state.towers.some((tw) => tw.tile.col === c && tw.tile.row === r) &&
              Math.hypot(c - sim.state.towers[1]!.tile.col, r - sim.state.towers[1]!.tile.row) <= 2.5
            ) {
              return { col: c, row: r };
            }
          }
        }
        return null;
      })();
      if (!frostTile) throw new Error('No frost tile');
      st.energy = 10;
      api.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tile', ...frostTile } });
      api.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tower', uid: tile2.uid } });
      const linksAfter = sim.getActiveTowerLinks().map((l) => l.kind);
      api.dispatch({ type: 'startWave' });
      // Advance 60 ticks so enemies appear and engage
      for (let i = 0; i < 60; i++) sim.step();
      // Apply burn stacks to visible enemies and cast combust_surge for dramatic VFX capture
      for (const e of st.enemies) {
        if (e.alive) {
          e.burn = { stacks: 4, ticksLeft: 100, tickIn: 10, sourceTowerUid: tile2.uid };
        }
      }
      const surgeIdx = sim.state.deck.hand.indexOf('combust_surge');
      const surgeRes = surgeIdx >= 0 ? api.dispatch({ type: 'playCard', handIndex: surgeIdx }) : null;
      return {
        linksAfter,
        surgeOk: surgeRes?.ok ?? false,
        sawCombustEvent:
          surgeRes?.ok === true &&
          surgeRes.events.some((ev) => ev.type === 'comboReaction' && ev.kind === 'combust'),
      };
    });

    expect(combatRes.linksAfter).toContain('emberEnchant');
    expect(combatRes.linksAfter).toContain('thermalResonance');
    expect(combatRes.surgeOk).toBe(true);
    expect(combatRes.sawCombustEvent).toBe(true);

    // Click repeater_tower to display active synergy badge in TowerPanel while VFX is visible
    const t0 = setup.cluster[0]!;
    await page.mouse.click(
      setup.rect.left + (((4 + t0.col * 24 + 12) * 1.5) / 960) * setup.rect.width,
      setup.rect.top + (((4 + t0.row * 24 + 12) * 1.5) / 540) * setup.rect.height,
    );
    await page.waitForTimeout(100);

    if (process.env.CAPTURE_STEP2A_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_STEP2A_SHOTS}/step2a_combust_battle.png`,
      });
    }

    expect(errors).toEqual([]);
  });
});
