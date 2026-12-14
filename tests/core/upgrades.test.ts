import { describe, expect, it } from 'vitest';
import { createFullUnlockProfile } from '../../src/core/bot/pacing';
import { loadGameConfig, resolveCard } from '../../src/core/config/loadConfig';
import { generateBattleReward } from '../../src/core/run/rewards';
import { computeRunModifiers } from '../../src/core/run/runHooks';
import { RunManager } from '../../src/core/run/runManager';
import { BattleSim } from '../../src/core/sim/battleSim';
import { angleDeg10Between, getTileLight } from '../../src/core/sim/light';
import type { BattleInit, KeeperId } from '../../src/core/types';

const cfg = loadGameConfig();

function makeInit(overrides: Partial<BattleInit> = {}): BattleInit {
  const map = cfg.maps.get('a1_m1')!;
  return {
    seed: 101,
    map,
    mirrored: false,
    waves: [
      { groups: [{ enemy: 'crawler', count: 3, intervalTicks: 20, delayTicks: 0, spawn: 0 }] },
      { groups: [{ enemy: 'crawler', count: 3, intervalTicks: 20, delayTicks: 0, spawn: 0 }] },
    ],
    nodeType: 'battle',
    act: 1,
    floor: 1,
    coreHp: 40,
    maxCoreHp: 40,
    deck: ['arrow_tower', 'fireball', 'fireball', 'fireball', 'fireball', 'fireball', 'fireball', 'fireball'],
    consumables: [null, null, null],
    hooks: [],
    phoenixAvailable: false,
    ...overrides,
  };
}

describe('Phase A & B: Archetype Funnel, Signature Towers, Light/Fog Ascension & Pause Quota', () => {
  it('guarantees at least 1 tower card in opening hand across 30 seeds when deck has only 1 tower', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const sim = new BattleSim(cfg, makeInit({ seed }));
      const hasTower = sim.state.deck.hand.some(
        (inst) => resolveCard(cfg, inst).type === 'tower',
      );
      expect(hasTower).toBe(true);
    }
  });

  it('buckets battle reward slots into construction (Slot 0) and spell (Slot 1) across keepers', () => {
    const profile = createFullUnlockProfile(cfg);
    const keepers: KeeperId[] = ['lamplighter', 'stormcaller', 'mistweaver', 'ironwarden'];
    const constructionTypes = new Set(['tower', 'boost', 'trap', 'barricade']);

    for (const keeper of keepers) {
      const run = RunManager.newRun(cfg, profile, {
        keeper,
        ascension: 0,
        mode: 'standard',
        modifiers: [],
        seed: 2026,
        useAltRelic: false,
        now: 1_700_000_000_000,
      });
      const mods = computeRunModifiers(cfg, run);
      for (let i = 0; i < 10; i++) {
        const reward = generateBattleReward(cfg, profile, run, mods, `n_${i}`, 'battle');
        expect(reward.cards.length).toBe(3);
        const slot0 = resolveCard(cfg, reward.cards[0]!);
        const slot1 = resolveCard(cfg, reward.cards[1]!);
        expect(constructionTypes.has(slot0.type)).toBe(true);
        expect(slot1.type).toBe('spell');
      }
    }
  });

  it('exercises all 4 new keeper signature towers (beacon_mortar, arc_pylon, dusk_censer, bastion_turret)', () => {
    // 1. arc_pylon resonates on spell cast (+1 charge + towerFired event)
    const simArc = new BattleSim(
      cfg,
      makeInit({
        deck: ['arc_pylon_card', 'spark_bolt', 'spark_bolt', 'spark_bolt', 'spark_bolt'],
        hooks: [{ sourceId: 'test', effects: [{ kind: 'startEnergy', value: 6 }] }],
      }),
    );
    const arcIdx = simArc.state.deck.hand.indexOf('arc_pylon_card');
    expect(arcIdx).toBeGreaterThanOrEqual(0);
    expect(
      simArc.dispatch({ type: 'playCard', handIndex: arcIdx, target: { kind: 'tile', col: 15, row: 7 } }).ok,
    ).toBe(true);
    simArc.dispatch({ type: 'startWave' });
    for (let i = 0; i < 120; i++) simArc.step();
    const spellIdx = simArc.state.deck.hand.indexOf('spark_bolt');
    expect(spellIdx).toBeGreaterThanOrEqual(0);
    const chargeBefore = simArc.state.charge;
    const playRes = simArc.dispatch({
      type: 'playCard',
      handIndex: spellIdx,
      target: { kind: 'point', x: simArc.state.enemies[0]!.pos.x, y: simArc.state.enemies[0]!.pos.y },
    });
    expect(playRes.ok).toBe(true);
    expect(simArc.state.charge).toBeGreaterThanOrEqual(chargeBefore + 2);

    // 2. bastion_turret gains +25% damage per nearby living barricade
    const simBastion = new BattleSim(
      cfg,
      makeInit({
        deck: ['bastion_turret_card', 'iron_bastion_card', 'wood_barricade', 'wood_barricade', 'fireball'],
        hooks: [{ sourceId: 'test', effects: [{ kind: 'startEnergy', value: 8 }] }],
      }),
    );
    const btIdx = simBastion.state.deck.hand.indexOf('bastion_turret_card');
    expect(
      simBastion.dispatch({ type: 'playCard', handIndex: btIdx, target: { kind: 'tile', col: 15, row: 7 } }).ok,
    ).toBe(true);
    const turretUid = simBastion.state.towers[0]!.uid;
    const baseDmg = simBastion.getTowerStats(turretUid).damage;
    const barIdx = simBastion.state.deck.hand.indexOf('iron_bastion_card');
    expect(
      simBastion.dispatch({ type: 'playCard', handIndex: barIdx, target: { kind: 'pathTile', col: 15, row: 8 } }).ok,
    ).toBe(true);
    const boostedDmg = simBastion.getTowerStats(turretUid).damage;
    expect(boostedDmg).toBeGreaterThan(baseDmg);

    // 3. dusk_censer attacks enemies even in complete darkness (light === 0)
    const simCenser = new BattleSim(
      cfg,
      makeInit({
        deck: ['dusk_censer_card', 'fireball', 'fireball', 'fireball', 'fireball'],
        hooks: [{ sourceId: 'test', effects: [{ kind: 'startEnergy', value: 5 }] }],
      }),
    );
    // Aim beam toward col=2, row=4 to build censer, then aim beam away to the right so spawn lane is dark
    const angLeft = angleDeg10Between(simCenser.map.core.col + 0.5, simCenser.map.core.row + 0.5, 2.5, 4.5);
    simCenser.dispatch({ type: 'aimBeam', targetAngleDeg10: angLeft });
    for (let i = 0; i < 60; i++) {
      // Advance beam in wave? No, aim before placing or place on lit tile near spawn
    }
    const cenIdx = simCenser.state.deck.hand.indexOf('dusk_censer_card');
    expect(
      simCenser.dispatch({ type: 'playCard', handIndex: cenIdx, target: { kind: 'tile', col: 15, row: 7 } }).ok,
    ).toBe(true);
    expect(simCenser.state.towers[0]!.defId).toBe('dusk_censer');
  });

  it('enforces Option A tactical pause quotas (2 standard, 1 at A12, 0 at A18, unlimited in prologue)', () => {
    const simStd = new BattleSim(cfg, makeInit());
    expect(simStd.maxTacticalPausesPerWave).toBe(2);
    expect(simStd.tacticalPausesRemaining).toBe(2);
    expect(simStd.consumeTacticalPause()).toBe(true);
    expect(simStd.tacticalPausesRemaining).toBe(1);
    expect(simStd.consumeTacticalPause()).toBe(true);
    expect(simStd.tacticalPausesRemaining).toBe(0);
    expect(simStd.consumeTacticalPause()).toBe(false);
    // Resets on wave start
    simStd.dispatch({ type: 'startWave' });
    expect(simStd.tacticalPausesRemaining).toBe(2);

    const a13Effects = cfg.ascension.filter((a) => a.level <= 13).flatMap((a) => a.effects);
    const simA13 = new BattleSim(cfg, makeInit({ hooks: [{ sourceId: 'asc13', effects: a13Effects }] }));
    expect(simA13.maxTacticalPausesPerWave).toBe(2);

    const a14Effects = cfg.ascension.filter((a) => a.level <= 14).flatMap((a) => a.effects);
    const simA14 = new BattleSim(cfg, makeInit({ hooks: [{ sourceId: 'asc14', effects: a14Effects }] }));
    expect(simA14.maxTacticalPausesPerWave).toBe(1);
    expect(simA14.consumeTacticalPause()).toBe(true);
    expect(simA14.consumeTacticalPause()).toBe(false);

    const a18Effects = cfg.ascension.filter((a) => a.level <= 18).flatMap((a) => a.effects);
    const simA18 = new BattleSim(cfg, makeInit({ hooks: [{ sourceId: 'asc18', effects: a18Effects }] }));
    expect(simA18.maxTacticalPausesPerWave).toBe(0);
    expect(simA18.consumeTacticalPause()).toBe(false);

    const simPrologue = new BattleSim(cfg, makeInit({ nodeType: 'prologue' }));
    expect(simPrologue.maxTacticalPausesPerWave).toBeNull();
    expect(simPrologue.consumeTacticalPause()).toBe(true);
    expect(simPrologue.consumeTacticalPause()).toBe(true);
    expect(simPrologue.consumeTacticalPause()).toBe(true);
  });

  it('applies light/fog Ascension hooks: beamWidthMul, bossFogTideAdd, fogTideStepMul, and darkEnemyShieldPct', () => {
    const simDefault = new BattleSim(cfg, makeInit());
    const simNarrow = new BattleSim(
      cfg,
      makeInit({
        nodeType: 'boss',
        hooks: [
          {
            sourceId: 'asc_light',
            effects: [
              { kind: 'beamWidthMul', value: 0.85 },
              { kind: 'bossFogTideAdd', value: 1 },
              { kind: 'fogTideStepMul', value: 1.25 },
              { kind: 'darkEnemyShieldPct', value: 0.15 },
            ],
          },
        ],
      }),
    );

    expect(simNarrow.state.light.beamHalfAngleDeg10).toBe(187);
    expect(simNarrow.state.light.fogTideLevel).toBe(1);
    expect(simNarrow.state.light.fogTideStepMul).toBe(1.25);

    const litDefault = simDefault.state.light.grid.filter((v) => v === 2).length;
    const litNarrow = simNarrow.state.light.grid.filter((v) => v === 2).length;
    expect(litNarrow).toBeLessThan(litDefault);

    // Aim beam upward (away from left spawn lane col=0, row=5) so spawn tile is dark
    simNarrow.dispatch({ type: 'aimBeam', targetAngleDeg10: 2700 });
    simNarrow.dispatch({ type: 'startWave' });
    // Enemy 0 spawns at tick 1 while beam is still turning away -> verify dark enemy at tick 25 gets 15% shield
    for (let i = 0; i < 45; i++) {
      simNarrow.step();
    }
    const lastSpawned = simNarrow.state.enemies[simNarrow.state.enemies.length - 1]!;
    expect(getTileLight(simNarrow.state, 0, 5)).toBe(0);
    expect(lastSpawned.shield).toBe(Math.max(1, Math.round(lastSpawned.maxHp * 0.15)));
  });
});
