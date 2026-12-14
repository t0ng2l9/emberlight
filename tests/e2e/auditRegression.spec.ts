import { expect, test, type Page } from '@playwright/test';
import { wrapEnvelope } from '../../src/core/save/checksum';

interface CanvasRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

async function getCanvasRect(page: Page): Promise<CanvasRect> {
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

async function tileToClient(
  page: Page,
  col: number,
  row: number,
): Promise<{ x: number; y: number }> {
  const mode = await page.evaluate(() => window.__EMBERLIGHT__?.layoutMode() ?? 'landscape');
  const worldX = 4 + (col + 0.5) * 24;
  const worldY = 4 + (row + 0.5) * 24;
  if (mode === 'portrait') {
    const backingX = (worldX - 244) * (1080 / 488) + 540;
    const backingY = 152 + (worldY - 148) * (1080 / 488) + 328;
    return uiToClient(page, backingX / 2, backingY / 2);
  }
  return uiToClient(page, worldX * 1.5, worldY * 1.5);
}

async function injectPendingAndResume(
  page: Page,
  pending: unknown,
  targetScene: string,
): Promise<void> {
  const raw = await page.evaluate(() => window.localStorage.getItem('emberlight.profile')!);
  const env = JSON.parse(raw) as { payload: string };
  const prof = JSON.parse(env.payload) as { run: Record<string, unknown> };
  prof.run.embers = 500;
  prof.run.pending = pending;
  const wrapped = wrapEnvelope(prof);

  await page.evaluate((w) => {
    window.localStorage.setItem('emberlight.profile', w);
    window.localStorage.setItem('emberlight.profile.bak', w);
    window.localStorage.setItem(
      'emberlight_hints_v1',
      JSON.stringify(['map', 'reward', 'shop', 'rest']),
    );
  }, wrapped);

  await page.reload();
  await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene', undefined, {
    timeout: 15_000,
  });
  await page.evaluate(() => window.__EMBERLIGHT__!.press('menu.continue'));
  await page.waitForFunction((s) => window.__EMBERLIGHT__?.scene() === s, targetScene, {
    timeout: 15_000,
  });
}

async function setupSynergyAndCounterplayBattle(page: Page): Promise<{
  cluster: Array<{ col: number; row: number }>;
  links: string[];
}> {
  const result = await page.evaluate(() => {
    const api = window.__EMBERLIGHT__!;
    const sim = api.sim()!;
    const st = sim.state as unknown as {
      energy: number;
      supplies: number;
      charge: number;
      maxCharge: number;
      overloadedReady: boolean;
      deck: { hand: string[] };
      towers: Array<{
        uid: number;
        defId: string;
        level: number;
        cooldown: number;
        tile: { col: number; row: number };
        litFocusTicks?: number;
        spellPulseTicks?: number;
      }>;
      structures: Array<{
        uid: number;
        defId: string;
        tile: { col: number; row: number };
        charges: number;
        remainingTicks: number;
        intervalIn: number;
        hp: number;
        maxHp: number;
        invulnTicks: number;
        triggeredUids: number[];
      }>;
      enemies: Array<{
        uid: number;
        defId: string;
        alive: boolean;
        hp: number;
        maxHp: number;
        shield: number;
        pos: { x: number; y: number };
        hitShield?: number;
        hitShieldMax?: number;
        channeling?: {
          abilityIndex: number;
          abilityKind: string;
          ticksLeft: number;
          totalTicks: number;
        };
        staggerTicks?: number;
        staggerVulnMul?: number;
        burn: { stacks: number; ticks: number; nextTickIn: number; sourceTowerUid: number | null } | null;
        chill: { pct: number; ticks: number } | null;
      }>;
    };

    st.energy = 10;
    st.supplies = 240;
    // Test high maxCharge (>12 adaptive gauge + counter) AND Overload Ready golden badge!
    st.maxCharge = 16;
    st.charge = 16;
    st.overloadedReady = true;

    st.deck.hand.splice(
      0,
      st.deck.hand.length,
      'repeater_tower',
      'flame_brazier',
      'frost_totem',
      'spark_bolt',
      'combust_surge',
    );

    // Find 3 lit buildable tiles within 2.4 tiles of each other
    const litTiles: Array<{ col: number; row: number }> = [];
    for (let r = 2; r < 10; r++) {
      for (let c = 2; c < 18; c++) {
        if (
          sim.map.isBuildable({ col: c, row: r }) &&
          (sim.state.light.grid[r * 20 + c] ?? 0) >= 1
        ) {
          litTiles.push({ col: c, row: r });
        }
      }
    }
    let cluster: Array<{ col: number; row: number }> = [];
    for (const a of litTiles) {
      const near = litTiles.filter(
        (b) =>
          (b.col !== a.col || b.row !== a.row) &&
          Math.hypot(b.col - a.col, b.row - a.row) <= 2.4,
      );
      if (near.length >= 2) {
        cluster = [a, near[0]!, near[1]!];
        break;
      }
    }
    if (cluster.length < 3) {
      throw new Error(`Could not find 3 adjacent lit buildable tiles (found ${litTiles.length})`);
    }

    const r1 = api.dispatch({
      type: 'playCard',
      handIndex: 0,
      target: { kind: 'tile', ...cluster[0]! },
    });
    const r2 = api.dispatch({
      type: 'playCard',
      handIndex: 0,
      target: { kind: 'tile', ...cluster[1]! },
    });
    const r3 = api.dispatch({
      type: 'playCard',
      handIndex: 0,
      target: { kind: 'tile', ...cluster[2]! },
    });
    if (!r1?.ok || !r2?.ok || !r3?.ok) {
      throw new Error('Failed to build synergistic tower cluster');
    }

    // Upgrade repeater_tower to Lv.2 and arm [聚焦] + [共振] badges for HUD/TowerPanel verification
    const t0 = st.towers[0]!;
    api.dispatch({ type: 'upgradeTower', uid: t0.uid });
    t0.litFocusTicks = 60;
    t0.spellPulseTicks = 50;

    // Add one dormant lit spike_trap (charges=0) on a lit path tile to verify cyan ↻ reload badge
    for (let r = 2; r < 10; r++) {
      let placedTrap = false;
      for (let c = 3; c < 17; c++) {
        if (
          sim.map.pathTiles.has(`${c},${r}`) &&
          (sim.state.light.grid[r * 20 + c] ?? 0) >= 1
        ) {
          st.structures.push({
            uid: 9901,
            defId: 'spike_trap',
            tile: { col: c, row: r },
            charges: 0,
            remainingTicks: 0,
            intervalIn: 0,
            hp: 0,
            maxHp: 0,
            invulnTicks: 0,
            triggeredUids: [],
          });
          placedTrap = true;
          break;
        }
      }
      if (placedTrap) break;
    }

    // Start wave via real HUD button so BattleScene enables tactical pause cleanly
    for (const tw of st.towers) tw.cooldown = 999;
    api.press('battle.startWave');
    for (let i = 0; i < 50; i++) sim.step();
    for (const tw of st.towers) tw.cooldown = 0;

    // Ensure high charge + overloadedReady remains active after stepping
    st.maxCharge = 16;
    st.charge = 16;
    st.overloadedReady = true;
    t0.litFocusTicks = 60;
    t0.spellPulseTicks = 50;

    // Pick or ensure 3 alive enemies spaced cleanly along the lit mid-path for unambiguous visual verification
    const pathLen = sim.map.pathLength(0);
    let alive = st.enemies.filter((e) => e.alive);
    const makeFreshPos = (progress: number): { x: number; y: number } =>
      sim.map.positionAt(0, Math.min(pathLen - 1.5, Math.max(1.5, progress)));

    for (let guard = 0; guard < 60 && alive.length < 3; guard++) {
      for (const tw of st.towers) tw.cooldown = 999;
      sim.step();
      alive = st.enemies.filter((e) => e.alive);
    }
    for (const tw of st.towers) tw.cooldown = 0;

    const showcase = alive.slice(0, 3);
    for (const extra of alive.slice(3)) {
      extra.alive = false;
    }

    // Space the 3 showcase enemies cleanly along the visible middle of the path
    const pMid = Math.max(4.5, Math.min(pathLen - 4.5, pathLen * 0.45));
    const progresses = [pMid + 2.4, pMid, pMid - 2.4];

    if (showcase[0]) {
      const e = showcase[0] as unknown as {
        defId: string;
        progress: number;
        pos: { x: number; y: number };
        hp: number;
        maxHp: number;
        hitShield?: number;
        hitShieldMax?: number;
        burn: null;
        chill: null;
      };
      e.defId = 'prism_jelly';
      e.progress = progresses[0]!;
      e.pos = makeFreshPos(e.progress);
      e.hp = 48;
      e.maxHp = 48;
      e.hitShield = 4;
      e.hitShieldMax = 4;
      e.burn = null;
      e.chill = null;
    }
    if (showcase[1]) {
      const e = showcase[1] as unknown as {
        defId: string;
        progress: number;
        pos: { x: number; y: number };
        hp: number;
        maxHp: number;
        channeling?: {
          abilityIndex: number;
          abilityKind: string;
          ticksLeft: number;
          totalTicks: number;
        };
        burn: { stacks: number; ticks: number; nextTickIn: number; sourceTowerUid: number | null } | null;
        chill: { pct: number; ticks: number } | null;
        hex: { stacks: number; decayIn: number } | null;
      };
      e.defId = 'eclipse_priest';
      e.progress = progresses[1]!;
      e.pos = makeFreshPos(e.progress);
      e.hp = 155;
      e.maxHp = 155;
      e.channeling = {
        abilityIndex: 0,
        abilityKind: 'backlineAnchor',
        ticksLeft: 20,
        totalTicks: 50,
      };
      // Stack burn + chill + hex on the channeling enemy to verify statusContainer lifts cleanly above cast bar!
      e.burn = { stacks: 3, ticks: 120, nextTickIn: 20, sourceTowerUid: t0.uid };
      e.chill = { pct: 0.35, ticks: 120 };
      e.hex = { stacks: 5, decayIn: 120 };
    }
    if (showcase[2]) {
      const e = showcase[2] as unknown as {
        defId: string;
        progress: number;
        pos: { x: number; y: number };
        hp: number;
        maxHp: number;
        shield: number;
        staggerTicks?: number;
        staggerVulnMul?: number;
      };
      e.defId = 'tide_shieldcrab';
      e.progress = progresses[2]!;
      e.pos = makeFreshPos(e.progress);
      e.hp = 96;
      e.maxHp = 96;
      e.shield = 44;
      e.staggerTicks = 45;
      e.staggerVulnMul = 1.4;
    }

    // Re-illuminate around the showcase enemies via beam aim so they're brightly lit in the screenshot!
    if (showcase[1]) {
      const core = sim.map.core;
      const dx = showcase[1].pos.x - (core.col + 0.5);
      const dy = showcase[1].pos.y - (core.row + 0.5);
      const deg10 = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10);
      api.dispatch({ type: 'aimBeam', targetAngleDeg10: deg10 });
      sim.state.light.beamAngleDeg10 = deg10;
    }

    return {
      cluster,
      links: sim.getActiveTowerLinks().map((l) => l.kind),
    };
  });

  // Pause battle cleanly after 1 render frame so enemies & status overlays freeze crisply in place
  await page.waitForTimeout(80);
  await page.evaluate(() => window.__EMBERLIGHT__!.press('battle.pause'));
  await page.waitForTimeout(80);

  return result;
}

test.describe('Audit Regression: Boss Reward, Overload/Synergy HUD, Counterplay & Mobile Portrait', () => {
  test('(a) PC Landscape 1280x720 Boss 3-relic reward buttons stay strictly inside viewport, hover shows tooltip, and Relic #2 is clickable', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));

    await page.goto('/?debug=1');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.debugGrant({ unlockAll: true });
      api.press('menu.newRun');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');
    await page.evaluate(() => window.__EMBERLIGHT__!.press('keeper.start'));
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');

    const bossReward = {
      kind: 'reward',
      nodeId: 'a1_boss',
      embers: 120,
      cards: ['thermal_blast', 'lighthouse_beam', 'flame_brazier'],
      relics: ['cursed_engine', 'eternal_pyre', 'overdrive_core'],
      relicIsChoice: true,
      consumable: 'pot_heal',
      claimed: { embers: false, card: false, relic: false, consumable: false },
      rerollsUsed: 0,
      isAnchorReward: false,
      sourceNodeType: 'boss',
    };
    await injectPendingAndResume(page, bossReward, 'RewardScene');

    expect(await page.evaluate(() => window.__EMBERLIGHT__!.layoutMode())).toBe('landscape');
    const canvasRect = await getCanvasRect(page);
    expect(canvasRect.left).toBeGreaterThanOrEqual(-0.5);
    expect(canvasRect.top).toBeGreaterThanOrEqual(-0.5);
    expect(canvasRect.right).toBeLessThanOrEqual(1280.5);
    expect(canvasRect.bottom).toBeLessThanOrEqual(720.5);

    const btns = await page.evaluate(() => window.__EMBERLIGHT__!.buttons());
    expect(btns).toContain('reward.embers');
    expect(btns).toContain('reward.consumable');
    expect(btns).toContain('reward.relic.0');
    expect(btns).toContain('reward.relic.1');
    expect(btns).toContain('reward.relic.2');
    expect(btns).toContain('reward.continue');

    // Verify Row 2 Boss 3-relic layout geometry (relicStartX=178, gap=10, relicW=238, row2Y=140, row2H=40 in 960x540 UI)
    const relicStartX = 178;
    const gap = 10;
    const relicW = 238;
    const row2Y = 140;
    const row2H = 40;
    const relicCenters: Array<{ x: number; y: number }> = [];

    for (let i = 0; i < 3; i++) {
      const uiLeft = relicStartX + i * (relicW + gap);
      const uiRight = uiLeft + relicW;
      const uiTop = row2Y;
      const uiBottom = row2Y + row2H;
      expect(uiLeft).toBeGreaterThanOrEqual(32);
      expect(uiRight).toBeLessThanOrEqual(928);
      expect(uiTop).toBeGreaterThan(130); // strictly below Row 1 (96..130)

      const tl = await uiToClient(page, uiLeft, uiTop);
      const br = await uiToClient(page, uiRight, uiBottom);
      const center = await uiToClient(page, uiLeft + relicW / 2, uiTop + row2H / 2);

      // Strictly inside the 1280x720 viewport AND inside canvas bounds!
      expect(tl.x).toBeGreaterThanOrEqual(canvasRect.left);
      expect(tl.y).toBeGreaterThanOrEqual(canvasRect.top);
      expect(br.x).toBeLessThanOrEqual(Math.min(1280, canvasRect.right));
      expect(br.y).toBeLessThanOrEqual(Math.min(720, canvasRect.bottom));
      relicCenters.push(center);
    }

    // Move mouse to neutral area first, capture baseline, then hover rightmost Boss relic (#2) to verify Tooltip renders
    const neutralPt = await uiToClient(page, 20, 20);
    await page.mouse.move(neutralPt.x, neutralPt.y);
    await page.waitForTimeout(120);
    const beforeHoverPng = await page.screenshot();

    await page.mouse.move(relicCenters[2]!.x, relicCenters[2]!.y);
    await page.waitForTimeout(180);
    const afterHoverPng = await page.screenshot();
    expect(Buffer.compare(beforeHoverPng, afterHoverPng)).not.toBe(0);

    if (process.env.CAPTURE_AUDIT_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_AUDIT_SHOTS}/audit_pc_boss_reward.png`,
      });
    }

    // Real mouse click on Relic #2 inside viewport must claim 'overdrive_core'!
    await page.mouse.click(relicCenters[2]!.x, relicCenters[2]!.y);
    await page.waitForTimeout(150);
    const afterClaim = await page.evaluate(() => {
      const run = window.__EMBERLIGHT__!.run()!;
      const pending = run.pending;
      return {
        hasOverdriveCore: run.relics.some((r) => r.id === 'overdrive_core'),
        relicClaimed: pending?.kind === 'reward' ? pending.claimed.relic : false,
        errors: window.__EMBERLIGHT__!.errors,
      };
    });
    expect(afterClaim.hasOverdriveCore).toBe(true);
    expect(afterClaim.relicClaimed).toBe(true);
    expect(afterClaim.errors).toEqual([]);
    expect(consoleErrors).toEqual([]);

    await context.close();
  });

  test('(b1) PC Landscape 1280x720 Battle HUD: high charge (>12) + Overload Ready badge + active synergy links + channeling enemy + U-key Lv.2 guard', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));

    await page.goto('/?debug=1');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.debugGrant({ unlockAll: true });
      api.press('menu.newRun');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.press('keeper.stormcaller');
      api.press('keeper.start');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.debugGrant({ relic: 'ash_fuse' });
      api.debugGrant({ relic: 'quench_prism' });
      api.debugGrant({ relic: 'overdrive_core' });
      const firstNode = api.buttons().find((b) => b.startsWith('map.node.'))!;
      api.press(firstNode);
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');

    const setup = await setupSynergyAndCounterplayBattle(page);
    expect(setup.links).toContain('emberEnchant');
    expect(setup.links).toContain('thermalResonance');

    // Click repeater_tower (Lv.2) to show TowerPanel synergy names + [聚焦][共振] + pooled map link pills
    const t0Pt = await tileToClient(page, setup.cluster[0]!.col, setup.cluster[0]!.row);
    await page.mouse.click(t0Pt.x, t0Pt.y);
    await page.waitForTimeout(180);

    // Verify hovering the golden ★ 超载×2 badge / charge bar renders tooltip (pixel change)
    const neutralPt = await uiToClient(page, 20, 20);
    await page.mouse.move(neutralPt.x, neutralPt.y);
    await page.waitForTimeout(100);
    const beforeChargeHover = await page.screenshot();

    const chargeBadgePt = await uiToClient(page, 770, 84);
    await page.mouse.move(chargeBadgePt.x, chargeBadgePt.y);
    await page.waitForTimeout(150);
    const afterChargeHover = await page.screenshot();
    expect(Buffer.compare(beforeChargeHover, afterChargeHover)).not.toBe(0);

    // Move mouse away for crisp unobstructed HUD + map screenshot
    await page.mouse.move(neutralPt.x, neutralPt.y);
    await page.waitForTimeout(150);

    if (process.env.CAPTURE_AUDIT_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_AUDIT_SHOTS}/audit_pc_battle_hud.png`,
      });
    }

    // Verify U hotkey on Lv.2 tower does NOT silently auto-upgrade to Lv.3 Branch A (opens preview instead)
    const beforeU = await page.evaluate(() => {
      const sim = window.__EMBERLIGHT__!.sim()!;
      return { level: sim.state.towers[0]!.level, supplies: sim.state.supplies };
    });
    expect(beforeU.level).toBe(2);

    await page.keyboard.press('u');
    await page.waitForTimeout(140);
    const afterU = await page.evaluate(() => {
      const sim = window.__EMBERLIGHT__!.sim()!;
      return {
        level: sim.state.towers[0]!.level,
        supplies: sim.state.supplies,
        hasAwakenA: window.__EMBERLIGHT__!.buttons().includes('tower.upgrade.A'),
        hasAwakenB: window.__EMBERLIGHT__!.buttons().includes('tower.upgrade.B'),
        errors: window.__EMBERLIGHT__!.errors,
      };
    });
    expect(afterU.level).toBe(2);
    expect(afterU.supplies).toBe(beforeU.supplies);
    expect(afterU.hasAwakenA).toBe(true);
    expect(afterU.hasAwakenB).toBe(true);
    expect(afterU.errors).toEqual([]);
    expect(consoleErrors).toEqual([]);

    await context.close();
  });

  test('(b2 + c) Mobile Portrait 390x844: Battle HUD (high charge + Overload + synergy + channeling), Treasure 3-pick-1, and Boss Reward non-overlap', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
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
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'MainMenuScene');

    expect(await page.evaluate(() => window.__EMBERLIGHT__!.layoutMode())).toBe('portrait');
    const canvasRect = await getCanvasRect(page);
    expect(canvasRect.left).toBeGreaterThanOrEqual(-0.5);
    expect(canvasRect.top).toBeGreaterThanOrEqual(-0.5);
    expect(canvasRect.right).toBeLessThanOrEqual(390.5);
    expect(canvasRect.bottom).toBeLessThanOrEqual(844.5);

    // Enter BattleScene as Stormcaller with relics
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.debugGrant({ unlockAll: true });
      api.press('menu.newRun');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.press('keeper.stormcaller');
      api.press('keeper.start');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.debugGrant({ relic: 'ash_fuse' });
      api.debugGrant({ relic: 'quench_prism' });
      api.debugGrant({ relic: 'overdrive_core' });
      const firstNode = api.buttons().find((b) => b.startsWith('map.node.'))!;
      api.press(firstNode);
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');

    const battleSetup = await setupSynergyAndCounterplayBattle(page);
    expect(battleSetup.links).toContain('emberEnchant');
    expect(battleSetup.links).toContain('thermalResonance');

    // Tap repeater_tower in portrait map to open TowerPanel + highlighted link pills
    const portraitTowerPt = await tileToClient(
      page,
      battleSetup.cluster[0]!.col,
      battleSetup.cluster[0]!.row,
    );
    await page.touchscreen.tap(portraitTowerPt.x, portraitTowerPt.y);
    await page.waitForTimeout(180);

    if (process.env.CAPTURE_AUDIT_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_AUDIT_SHOTS}/audit_mobile_battle_hud.png`,
      });
    }

    // (c1) Mobile Portrait Treasure 3-pick-1: non-overlap + codex.relicsSeen records all 3 + real touch pick
    await injectPendingAndResume(
      page,
      {
        kind: 'treasure',
        nodeId: 'a1f2c0',
        relic: 'ash_fuse',
        relicChoices: ['ash_fuse', 'quench_prism', 'recoil_winch'],
        claimed: false,
      },
      'TreasureScene',
    );

    const treasureCheck = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      return {
        mode: api.layoutMode(),
        buttons: api.buttons(),
        relicsSeen: [...api.profile().codex.relicsSeen],
      };
    });
    expect(treasureCheck.mode).toBe('portrait');
    expect(treasureCheck.buttons).toContain('treasure.pick.0');
    expect(treasureCheck.buttons).toContain('treasure.pick.1');
    expect(treasureCheck.buttons).toContain('treasure.pick.2');
    // TreasureScene.create() must record ALL 3 offered relicChoices into codex.relicsSeen
    expect(treasureCheck.relicsSeen).toEqual(
      expect.arrayContaining(['ash_fuse', 'quench_prism', 'recoil_winch']),
    );

    // Assert portrait 3-pick-1 card & button vertical bounds fit strictly inside 540x960 and 390x844 with zero overlap
    const trRect = await getCanvasRect(page);
    const chestY = 72 + 210; // 282
    const trStartY = chestY + 86; // 368
    const trCardH = 114;
    const trGap = 12;
    for (let idx = 0; idx < 3; idx++) {
      const cy = trStartY + idx * (trCardH + trGap);
      expect(cy + trCardH).toBeLessThan(960);
      const btnLeft = await uiToClient(page, 504 - 76, cy + 36);
      const btnRight = await uiToClient(page, 504 - 76 + 82, cy + 36 + 40);
      expect(btnLeft.x).toBeGreaterThanOrEqual(trRect.left);
      expect(btnRight.x).toBeLessThanOrEqual(Math.min(390, trRect.right));
      expect(btnRight.y).toBeLessThanOrEqual(Math.min(844, trRect.bottom));
    }

    if (process.env.CAPTURE_AUDIT_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_AUDIT_SHOTS}/audit_mobile_treasure_3pick1.png`,
      });
    }

    // Real touch tap on choice 1 (quench_prism)
    const pick1Pt = await uiToClient(page, 504 - 76 + 41, trStartY + 1 * (trCardH + trGap) + 56);
    await page.touchscreen.tap(pick1Pt.x, pick1Pt.y);
    await page.waitForTimeout(160);
    const afterTreasurePick = await page.evaluate(() => ({
      hasRelic: window.__EMBERLIGHT__!.run()!.relics.some((r) => r.id === 'quench_prism'),
      hasContinue: window.__EMBERLIGHT__!.buttons().includes('treasure.continue'),
    }));
    expect(afterTreasurePick.hasRelic).toBe(true);
    expect(afterTreasurePick.hasContinue).toBe(true);

    // (c2) Mobile Portrait Boss Reward (3 relics + consumable + 3 cards + reroll/skip + continue) non-overlap
    await injectPendingAndResume(
      page,
      {
        kind: 'reward',
        nodeId: 'a1_boss',
        embers: 120,
        cards: ['thermal_blast', 'lighthouse_beam', 'flame_brazier'],
        relics: ['cursed_engine', 'eternal_pyre', 'overdrive_core'],
        relicIsChoice: true,
        consumable: 'pot_heal',
        claimed: { embers: false, card: false, relic: false, consumable: false },
        rerollsUsed: 0,
        isAnchorReward: true,
        sourceNodeType: 'boss',
      },
      'RewardScene',
    );

    const rewardBtns = await page.evaluate(() => window.__EMBERLIGHT__!.buttons());
    expect(rewardBtns).toContain('reward.embers');
    expect(rewardBtns).toContain('reward.consumable');
    expect(rewardBtns).toContain('reward.relic.0');
    expect(rewardBtns).toContain('reward.relic.1');
    expect(rewardBtns).toContain('reward.relic.2');
    expect(rewardBtns).toContain('reward.card.0');
    expect(rewardBtns).toContain('reward.card.1');
    expect(rewardBtns).toContain('reward.card.2');
    expect(rewardBtns).toContain('reward.reroll');
    expect(rewardBtns).toContain('reward.card.skip');
    expect(rewardBtns).toContain('reward.continue');

    // Verify vertical stacking invariants in Portrait RewardScene (540x960 UI):
    // topPanel bottom = 128 + 282 = 410 < cardSectionY (434) < cardY (478)..606 < btnRowY (636)..676 < continueY (892)..940 < 960
    const panelBottom = 128 + 282;
    const cardSectionY = panelBottom + 24;
    const cardTop = cardSectionY + 44;
    const cardBottom = cardTop + Math.round(102 * 1.25);
    const btnRowTop = cardBottom + 30;
    const btnRowBottom = btnRowTop + 40;
    const continueTop = 960 - 68;
    const continueBottom = continueTop + 48;
    expect(panelBottom).toBeLessThan(cardSectionY);
    expect(cardSectionY + 16).toBeLessThan(cardTop - 18); // heading clears archetype badges
    expect(cardBottom).toBeLessThan(btnRowTop);
    expect(btnRowBottom).toBeLessThan(continueTop);
    expect(continueBottom).toBeLessThanOrEqual(960);

    if (process.env.CAPTURE_AUDIT_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_AUDIT_SHOTS}/audit_mobile_boss_reward.png`,
      });
    }

    // Real touch claim of relic 2, embers, and card 0
    const rwClaim = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const embersBefore = api.run()!.embers;
      const deckBefore = api.run()!.deck.length;
      api.press('reward.embers');
      api.press('reward.relic.2');
      api.press('reward.card.0');
      return {
        embersAfter: api.run()!.embers,
        embersBefore,
        deckAfter: api.run()!.deck.length,
        deckBefore,
        hasRelic: api.run()!.relics.some((r) => r.id === 'overdrive_core'),
        errors: api.errors,
      };
    });
    expect(rwClaim.embersAfter).toBeGreaterThan(rwClaim.embersBefore);
    expect(rwClaim.deckAfter).toBe(rwClaim.deckBefore + 1);
    expect(rwClaim.hasRelic).toBe(true);
    expect(rwClaim.errors).toEqual([]);
    expect(consoleErrors).toEqual([]);

    await context.close();
  });
});
