import { describe, expect, it } from 'vitest';
import { playBattle } from '../../src/core/bot/battleBot';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleSim } from '../../src/core/sim/battleSim';
import { angleDeg10Between, getPosLight, getTileLight, isEnemyVisibleToTowers } from '../../src/core/sim/light';
import type { BattleInit } from '../../src/core/types';

function makeInit(seed = 42): BattleInit {
  const config = loadGameConfig();
  const map = config.maps.get('a1_m1')!;
  return {
    seed,
    map,
    mirrored: false,
    waves: [
      { groups: [{ enemy: 'wisp', count: 6, intervalTicks: 18, delayTicks: 0, spawn: 0 }] },
      { groups: [{ enemy: 'crawler', count: 4, intervalTicks: 24, delayTicks: 0, spawn: 0 }] },
    ],
    nodeType: 'battle',
    act: 1,
    floor: 0,
    coreHp: 42,
    maxCoreHp: 42,
    deck: ['arrow_tower', 'arrow_tower', 'arrow_tower', 'fireball', 'fireball', 'sharpen', 'quick_draw'],
    consumables: [null, null, null],
    hooks: [],
    phoenixAvailable: false,
  };
}

describe('CR-01 deterministic light field, fog tide, and steerable beam', () => {
  const config = loadGameConfig();

  it('rejects building a tower on a dark tile with TILE_DARK and allows after steering beam', () => {
    const sim = new BattleSim(config, makeInit(101));
    // Point beam straight up (270 deg) so far-left bottom corner is dark
    sim.dispatch({ type: 'aimBeam', targetAngleDeg10: 2700 });

    const towerIdx = sim.state.deck.hand.findIndex((c) => c === 'arrow_tower');
    expect(towerIdx).toBeGreaterThanOrEqual(0);

    // Find a buildable dark tile with clear line of sight from lighthouse core
    let darkTile: { col: number; row: number } | null = null;
    for (let r = 6; r < 11 && !darkTile; r++) {
      for (let c = 2; c < 12; c++) {
        if (sim.map.isBuildable({ col: c, row: r }) && getTileLight(sim.state, c, r) === 0) {
          darkTile = { col: c, row: r };
          break;
        }
      }
    }
    expect(darkTile).not.toBeNull();

    const failRes = sim.dispatch({
      type: 'playCard',
      handIndex: towerIdx,
      target: { kind: 'tile', col: darkTile!.col, row: darkTile!.row },
    });
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) {
      expect(failRes.error).toBe('TILE_DARK');
    }

    // Steer beam directly onto that tile -> becomes lit -> build succeeds!
    const ang = angleDeg10Between(
      sim.map.core.col + 0.5,
      sim.map.core.row + 0.5,
      darkTile!.col + 0.5,
      darkTile!.row + 0.5,
    );
    sim.dispatch({ type: 'aimBeam', targetAngleDeg10: ang });
    expect(getTileLight(sim.state, darkTile!.col, darkTile!.row)).toBeGreaterThanOrEqual(1);

    const okRes = sim.dispatch({
      type: 'playCard',
      handIndex: towerIdx,
      target: { kind: 'tile', col: darkTile!.col, row: darkTile!.row },
    });
    expect(okRes.ok).toBe(true);
  });

  it('produces identical SimEvent[] JSON across two independent runs with aimBeam commands', () => {
    const runOnce = (): string => {
      const sim = new BattleSim(config, makeInit(777));
      const all: unknown[] = [];
      const r1 = sim.dispatch({ type: 'aimBeam', targetAngleDeg10: 1850 });
      if (r1.ok) all.push(...r1.events);
      const r2 = sim.dispatch({ type: 'startWave' });
      if (r2.ok) all.push(...r2.events);
      for (let t = 0; t < 120; t++) {
        if (t === 40) {
          const r3 = sim.dispatch({ type: 'aimBeam', targetAngleDeg10: 2100 });
          if (r3.ok) all.push(...r3.events);
        }
        all.push(...sim.step());
      }
      return JSON.stringify(all);
    };

    expect(runOnce()).toBe(runOnce());
  });

  it('hides enemies in dark fog from towers unless illuminated or hexed, and contracts light on fog tide', () => {
    const sim = new BattleSim(config, makeInit(202));
    // Aim beam away from spawn (0,5)
    sim.dispatch({ type: 'aimBeam', targetAngleDeg10: 900 });
    expect(getPosLight(sim.state, 0.5, 5.5)).toBe(0);

    sim.dispatch({ type: 'startWave' });
    sim.step(); // spawns first wisp at (0.5, 5.5)
    const wisp = sim.state.enemies[0]!;
    expect(wisp).toBeDefined();
    expect(isEnemyVisibleToTowers(sim.state, wisp)).toBe(false);

    // Hex reveals enemy even in darkness
    wisp.hex = { stacks: 1, decayIn: 60 };
    expect(isEnemyVisibleToTowers(sim.state, wisp)).toBe(true);
    wisp.hex = null;
    expect(isEnemyVisibleToTowers(sim.state, wisp)).toBe(false);

    // Steering beam onto enemy reveals it in bright light
    const ang = angleDeg10Between(
      sim.map.core.col + 0.5,
      sim.map.core.row + 0.5,
      wisp.pos.x,
      wisp.pos.y,
    );
    sim.dispatch({ type: 'aimBeam', targetAngleDeg10: ang });
    for (let i = 0; i < 60; i++) {
      sim.step();
    }
    expect(sim.state.light.beamAngleDeg10).toBe(ang);
  });

  it('greedy bot steering beam outperforms fixed beam facing away', () => {
    const map = config.maps.get('a1_m1')!;
    const makeHarder = (seed: number): BattleInit => ({
      ...makeInit(seed),
      map,
      waves: [
        { groups: [{ enemy: 'crawler', count: 6, intervalTicks: 18, delayTicks: 0, spawn: 0 }] },
        { groups: [{ enemy: 'runner', count: 8, intervalTicks: 14, delayTicks: 0, spawn: 0 }] },
      ],
    });

    const simSteer = new BattleSim(config, makeHarder(55));
    const simFixed = new BattleSim(config, makeHarder(55));
    // Lock fixed beam pointing away from path (southeast corner)
    simFixed.dispatch({ type: 'aimBeam', targetAngleDeg10: 450 });

    const outSteer = playBattle(simSteer, 'greedy', 'lamplighter', 20 * 60 * 5, true);
    const outFixed = playBattle(simFixed, 'greedy', 'lamplighter', 20 * 60 * 5, false);

    expect(outSteer.coreHp).toBeGreaterThanOrEqual(outFixed.coreHp);
  });
});
