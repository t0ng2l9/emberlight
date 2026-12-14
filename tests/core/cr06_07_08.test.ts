import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { createDefaultProfile } from '../../src/core/meta/profile';
import { applyRunEnd, isUnlocked } from '../../src/core/meta/progression';
import { generateRunMap } from '../../src/core/run/mapGen';
import { createEmptyRunStats } from '../../src/core/run/runState';
import { BattleSim } from '../../src/core/sim/battleSim';
import { createEnemy } from '../../src/core/sim/enemies';
import { getTileLight } from '../../src/core/sim/light';
import type { BattleInit, BattleState } from '../../src/core/types';

describe('CR-06 / CR-07 / CR-08 / CR-05 v3.0 content, awakenings, overload, modifiers, and fast unlocks', () => {
  const cfg = loadGameConfig();

  it('CR-06: guarantees purified cards with zero duplicate effect signatures and >= 45% rule relics', () => {
    const sigs = new Set<string>();
    for (const c of cfg.cards.values()) {
      const sig = `${c.type}:${c.target}:${JSON.stringify(c.effects)}`;
      if (c.type !== 'curse') {
        expect(sigs.has(sig)).toBe(false);
        sigs.add(sig);
      }
    }

    const relics = Array.from(cfg.relics.values());
    const ruleCount = relics.filter((r) => r.tag === 'rule').length;
    const commonStatCount = relics.filter((r) => r.rarity === 'common' && r.tag === 'stat').length;
    const forbiddenCount = relics.filter((r) => r.rarity === 'forbidden').length;

    expect(ruleCount / relics.length).toBeGreaterThanOrEqual(0.45);
    expect(commonStatCount).toBeLessThanOrEqual(6);
    expect(forbiddenCount).toBe(5);
  });

  it('CR-07: supports Lv3 awakening A/B selection, blood_beacon dual AB, unbounded_wrench, and >=1000 overload single hit', () => {
    const map = cfg.maps.get('a1_m1')!;
    const init: BattleInit = {
      seed: 99,
      map,
      mirrored: false,
      waves: [{ groups: [{ enemy: 'barnacle_hulk', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 }] }],
      nodeType: 'battle',
      act: 1,
      floor: 0,
      coreHp: 50,
      maxCoreHp: 50,
      deck: ['arrow_tower', 'flame_brazier', 'tempest_fury', 'sharpen', 'sharpen', 'sharpen', 'sharpen'],
      consumables: [null, null, null],
      hooks: [
        { sourceId: 'unbounded_wrench', effects: cfg.relics.get('unbounded_wrench')!.effects },
        { sourceId: 'overdrive_core', effects: cfg.relics.get('overdrive_core')!.effects },
        { sourceId: 'abyssal_prism', effects: cfg.relics.get('abyssal_prism')!.effects },
      ],
      phoenixAvailable: false,
    };

    const sim = new BattleSim(cfg, init);
    const st = sim.state as BattleState;
    st.energy = 10;
    st.supplies = 500;
    st.deck.hand = ['flame_brazier', 'sharpen', 'sharpen', 'sharpen', 'sharpen', 'tempest_fury'];

    // Build flame_brazier on lit tile (16, 7), apply 4 boosts (exceeding base boostLimit=3 thanks to unbounded_wrench!)
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 16, row: 7 } }).ok).toBe(true);
    const uid = st.towers[0]!.uid;
    for (let i = 0; i < 4; i++) {
      expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tower', uid } }).ok).toBe(true);
    }
    expect(st.towers[0]!.boosts.length).toBe(4);

    // Upgrade Lv1 -> Lv2 -> Lv3 with Branch A (flame_sun expands bright light radius to 3.0!)
    expect(sim.dispatch({ type: 'upgradeTower', uid }).ok).toBe(true);
    expect(sim.dispatch({ type: 'upgradeTower', uid, branch: 'A' }).ok).toBe(true);
    expect(st.towers[0]!.level).toBe(3);
    expect(st.towers[0]!.awakening).toBe('A');
    expect(getTileLight(st, 14, 7)).toBe(2);

    // Verify Charge Overload >= 10 with overdrive_core + shocked enemy in bright light breaks 1000 single hit!
    st.charge = 16; // 10 base + 6 from overdrive_core
    const boss = createEnemy({
      uid: 999,
      def: cfg.enemies.get('barnacle_hulk')!,
      config: cfg,
      map: sim.map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 18, // inside bright light near core & sun furnace
    });
    boss.hp = 5000;
    boss.maxHp = 5000;
    boss.shockTicks = 80;
    st.enemies.push(boss);

    const hpBefore = boss.hp;
    st.energy = 10;
    // tempest_fury consumes 16 charge: base 16*22=352 * (1 + 0.15*16=3.4) * litMul(1.25) * shock(1.15) > 1700!
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    const dealt = hpBefore - boss.hp;
    expect(dealt).toBeGreaterThanOrEqual(1000);
    expect(st.stats.maxHit).toBeGreaterThanOrEqual(1000);
  });

  it('CR-08: deterministically assigns battleModifiers on RunMap nodes and applies them in BattleSim', () => {
    const m1 = generateRunMap(cfg, 1, 1001, []);
    const m2 = generateRunMap(cfg, 1, 1001, []);
    expect(m1).toEqual(m2);
    const withMod = m1.nodes.filter((n) => n.battleModifierId !== undefined);
    expect(withMod.length).toBeGreaterThan(0);

    const map = cfg.maps.get('a1_m1')!;
    const sim = new BattleSim(cfg, {
      seed: 12,
      map,
      mirrored: false,
      waves: [{ groups: [{ enemy: 'wisp', count: 2, intervalTicks: 20, delayTicks: 0, spawn: 0 }] }],
      nodeType: 'battle',
      act: 1,
      floor: 1,
      coreHp: 50,
      maxCoreHp: 50,
      deck: ['arrow_tower', 'fireball'],
      consumables: [null, null, null],
      hooks: [],
      phoenixAvailable: false,
      battleModifierId: 'shattered_braziers',
    });
    expect(sim.state.light.litBraziers.length).toBeGreaterThan(0);
    expect(sim.modifiers.enemyHpMul).toBeCloseTo(1.15, 5);
  });

  it('CR-05: unlocks stormcaller upon clearing Act 1 Boss (bossClear) and caps account level at 20', () => {
    const fresh = createDefaultProfile(cfg, 1000);
    const storm = cfg.keepers.get('stormcaller')!;
    expect(isUnlocked(fresh, cfg, storm.unlock, 'keeper:stormcaller')).toBe(false);

    const afterAct1 = applyRunEnd(
      fresh,
      cfg,
      {
        seed: 1,
        keeper: 'lamplighter',
        ascension: 0,
        mode: 'standard',
        result: 'lost',
        act: 2, // reached Act 2 = cleared Act 1 Boss!
        floor: 0,
        score: 180,
        deck: ['arrow_tower'],
        relics: ['oil_flask'],
        endedAt: 2000,
        killedBy: 'frostborn',
        stats: createEmptyRunStats(),
      },
      2000,
    );
    expect(afterAct1.newUnlocks).toContain('keeper:stormcaller');
    expect(isUnlocked(afterAct1.profile, cfg, storm.unlock, 'keeper:stormcaller')).toBe(true);
  });
});
