import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleMap } from '../../src/core/sim/battleMap';
import { BattleSim } from '../../src/core/sim/battleSim';
import type { BattleInit } from '../../src/core/types';
import { generateWaves } from '../../src/core/waves/waveGen';

describe('generateWaves (SPEC §2.4)', () => {
  const cfg = loadGameConfig();

  it('produces identical waves for identical inputs', () => {
    const act = cfg.acts[0]!;
    const map = new BattleMap(cfg.maps.get('a1_m5')!, false);
    const params = {
      config: cfg,
      act,
      floor: 4,
      nodeType: 'battle' as const,
      map,
      bossIds: [act.bosses[0]!],
      ascEffects: [],
      seed: 2026,
    };

    const w1 = generateWaves(params);
    const w2 = generateWaves(params);
    expect(w1).toEqual(w2);
    expect(w1).toHaveLength(3);
  });

  it('places elites in wave 2 and final wave (wave 4) with 1 affix normally and 2 distinct affixes at Ascension 5', () => {
    const act = cfg.acts[1]!;
    const map = new BattleMap(cfg.maps.get('a2_m1')!, false);

    const wNormal = generateWaves({
      config: cfg,
      act,
      floor: 3,
      nodeType: 'elite',
      map,
      bossIds: [act.bosses[0]!],
      ascEffects: [],
      seed: 77,
    });
    expect(wNormal).toHaveLength(4);
    const w2Elites = wNormal[1]!.groups.filter((g) => g.elite !== undefined);
    const wLastElites = wNormal[3]!.groups.filter((g) => g.elite !== undefined);
    expect(w2Elites).toHaveLength(1);
    expect(wLastElites).toHaveLength(1);
    expect(w2Elites[0]!.elite!.affixes).toHaveLength(1);
    expect(wLastElites[0]!.elite!.affixes).toHaveLength(1);

    // Ascension 1..5 cumulative effects include eliteAffixAdd(1)
    const asc5Effects = cfg.ascension.slice(0, 5).flatMap((a) => a.effects);
    const wAsc5 = generateWaves({
      config: cfg,
      act,
      floor: 3,
      nodeType: 'elite',
      map,
      bossIds: [act.bosses[0]!],
      ascEffects: asc5Effects,
      seed: 77,
    });
    const ascW2 = wAsc5[1]!.groups.find((g) => g.elite !== undefined)!;
    const ascWLast = wAsc5[3]!.groups.find((g) => g.elite !== undefined)!;
    expect(ascW2.elite!.affixes).toHaveLength(2);
    expect(new Set(ascW2.elite!.affixes).size).toBe(2);
    expect(ascWLast.elite!.affixes).toHaveLength(2);
    expect(new Set(ascWLast.elite!.affixes).size).toBe(2);
  });

  it('spawns double Act 3 bosses each with hpMul=0.75 on Ascension 20', () => {
    const act3 = cfg.acts[2]!;
    const map = new BattleMap(cfg.maps.get(act3.bossMap)!, false);
    const asc20Effects = cfg.ascension.flatMap((a) => a.effects);

    const waves = generateWaves({
      config: cfg,
      act: act3,
      floor: 6,
      nodeType: 'boss',
      map,
      bossIds: [...act3.bosses],
      ascEffects: asc20Effects,
      seed: 999,
    });
    expect(waves).toHaveLength(6);
    const finalWave = waves[5]!;
    const bossGroups = finalWave.groups.filter((g) => act3.bosses.includes(g.enemy));
    expect(bossGroups).toHaveLength(2);
    expect(bossGroups.map((g) => g.enemy)).toEqual(act3.bosses);
    expect(bossGroups[0]!.hpMul).toBe(0.75);
    expect(bossGroups[1]!.hpMul).toBe(0.75);
    // Plus escort group
    expect(finalWave.groups.length).toBe(3);
  });

  it('feeds generated waves for all node types across Acts 1-4 into BattleSim without error', () => {
    for (const act of cfg.acts) {
      const nodeTypes: Array<'battle' | 'elite' | 'boss'> =
        act.index === 4 ? ['elite', 'boss'] : ['battle', 'elite', 'boss'];

      for (const nodeType of nodeTypes) {
        const mapDef =
          nodeType === 'boss'
            ? cfg.maps.get(act.bossMap)!
            : cfg.maps.get(act.normalMaps[0]!)!;
        const battleMap = new BattleMap(mapDef, false);
        const floor = nodeType === 'boss' ? (act.index === 4 ? 3 : 10) : 5;
        const waves = generateWaves({
          config: cfg,
          act,
          floor,
          nodeType,
          map: battleMap,
          bossIds: [act.bosses[0]!],
          ascEffects: [],
          seed: act.index * 100 + floor,
        });

        const init: BattleInit = {
          seed: 42,
          map: mapDef,
          mirrored: false,
          waves,
          nodeType,
          act: act.index,
          floor,
          coreHp: 50,
          maxCoreHp: 50,
          deck: ['arrow_tower', 'arrow_tower', 'fireball', 'sharpen', 'quick_draw'],
          consumables: [null, null, null],
          hooks: [],
          phoenixAvailable: false,
        };
        const sim = new BattleSim(cfg, init);
        expect(sim.dispatch({ type: 'startWave' }).ok).toBe(true);
        for (let t = 0; t < 60; t++) {
          sim.step();
        }
        expect(['wave', 'build', 'won', 'lost']).toContain(sim.state.phase);
      }
    }
  });
});
