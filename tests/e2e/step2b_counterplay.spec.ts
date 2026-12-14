import { expect, test } from '@playwright/test';

test.describe('Phase 2B: Enemy counterplay visuals, reward anchor & reroll, and prologue 1-tap skip', () => {
  test('renders prologue 1-tap skip into KeeperSelect, enemy hit-shield/channeling/stagger visuals, and Floor-0 anchor + free reward reroll', async ({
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

    // 1. Open Prologue briefing -> verify 1-tap skip directly to KeeperSelectScene
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.press('menu.prologue');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'PrologueScene');

    const hasSkipToRun = await page.evaluate(() =>
      window.__EMBERLIGHT__!.buttons().includes('prologue.skipToRun'),
    );
    expect(hasSkipToRun).toBe(true);
    if (process.env.CAPTURE_STEP2B_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_STEP2B_SHOTS}/step2b_prologue_skip.png`,
      });
    }

    // Enter prologue battle -> verify in-battle 1-tap skip button -> jumps straight to KeeperSelectScene!
    await page.evaluate(() => window.__EMBERLIGHT__!.press('prologue.startBattle'));
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');
    const hasBattleSkip = await page.evaluate(() =>
      window.__EMBERLIGHT__!.buttons().includes('battle.skipPrologue'),
    );
    expect(hasBattleSkip).toBe(true);
    await page.evaluate(() => window.__EMBERLIGHT__!.press('battle.skipPrologue'));
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'KeeperSelectScene');

    // 2. Start standard run -> enter Floor 0 battle -> inspect counterplay enemy visuals
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      api.debugGrant({ unlockAll: true });
      api.press('keeper.start');
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RunMapScene');
    await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const firstNode = api.buttons().find((b) => b.startsWith('map.node.'))!;
      api.press(firstNode);
    });
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'BattleScene');

    // Start wave and spawn counterplay showcase enemies (hitShield pips + 2.5s channeling bar + stagger stars)
    const counterplayState = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const sim = api.sim()!;
      api.dispatch({ type: 'startWave' });
      for (let i = 0; i < 35; i++) sim.step();
      const st = sim.state as unknown as {
        energy: number;
        deck: { hand: string[] };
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
          channeling?: { abilityIndex: number; abilityKind: string; ticksLeft: number; totalTicks: number };
          staggerTicks?: number;
          staggerVulnMul?: number;
        }>;
      };
      // Configure live enemies with real counterplay states to visually inspect overlays
      if (st.enemies[0]) {
        st.enemies[0].defId = 'prism_jelly';
        st.enemies[0].pos = { x: 6.5, y: 5.5 };
        st.enemies[0].hp = 48;
        st.enemies[0].maxHp = 48;
        st.enemies[0].hitShield = 4;
        st.enemies[0].hitShieldMax = 4;
      }
      if (st.enemies[1]) {
        st.enemies[1].defId = 'eclipse_priest';
        st.enemies[1].pos = { x: 9.5, y: 5.5 };
        st.enemies[1].hp = 155;
        st.enemies[1].maxHp = 155;
        st.enemies[1].channeling = {
          abilityIndex: 0,
          abilityKind: 'backlineAnchor',
          ticksLeft: 20,
          totalTicks: 50,
        };
      }
      if (st.enemies[2]) {
        st.enemies[2].defId = 'tide_shieldcrab';
        st.enemies[2].pos = { x: 12.0, y: 5.5 };
        st.enemies[2].hp = 96;
        st.enemies[2].maxHp = 96;
        st.enemies[2].shield = 44;
        st.enemies[2].staggerTicks = 35;
        st.enemies[2].staggerVulnMul = 1.4;
      }
      return { count: st.enemies.length };
    });
    expect(counterplayState.count).toBeGreaterThanOrEqual(2);
    await page.waitForTimeout(160);

    if (process.env.CAPTURE_STEP2B_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_STEP2B_SHOTS}/step2b_counterplay_battle.png`,
      });
    }

    // 3. Win Floor 0 battle -> verify Floor 0 Soft Archetype Anchor + Free Deterministic Reward Reroll!
    await page.evaluate(() => window.__EMBERLIGHT__!.debugWinBattle());
    await page.waitForFunction(() => window.__EMBERLIGHT__?.scene() === 'RewardScene');

    const rewardCheck = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const run = api.run()!;
      const pending = run.pending;
      return {
        hasRerollBtn: api.buttons().includes('reward.reroll'),
        isAnchor: pending?.kind === 'reward' ? Boolean(pending.isAnchorReward) : false,
        cardsBefore: pending?.kind === 'reward' ? [...pending.cards] : [],
      };
    });
    expect(rewardCheck.hasRerollBtn).toBe(true);
    expect(rewardCheck.isAnchor).toBe(true);

    if (process.env.CAPTURE_STEP2B_SHOTS) {
      await page.screenshot({
        path: `${process.env.CAPTURE_STEP2B_SHOTS}/step2b_reward_reroll.png`,
      });
    }

    // Click free reroll -> verify cards change deterministically with 0 ember cost
    const afterReroll = await page.evaluate(() => {
      const api = window.__EMBERLIGHT__!;
      const embersBefore = api.run()!.embers;
      api.press('reward.reroll');
      const run = api.run()!;
      const pending = run.pending;
      return {
        embersAfter: run.embers,
        embersBefore,
        cardsAfter: pending?.kind === 'reward' ? [...pending.cards] : [],
        rerollsUsed: pending?.kind === 'reward' ? pending.rerollsUsed : -1,
      };
    });
    expect(afterReroll.embersAfter).toBe(afterReroll.embersBefore);
    expect(afterReroll.rerollsUsed).toBe(1);
    expect(afterReroll.cardsAfter).not.toEqual(rewardCheck.cardsBefore);

    expect(errors).toEqual([]);
  });
});
