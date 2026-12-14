import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleSim } from '../../src/core/sim/battleSim';
import { cloneJson } from '../../src/core/sim/checkpoint';
import { createEnemy } from '../../src/core/sim/enemies';
import type { BattleInit, BattleState } from '../../src/core/types';

describe('consumables', () => {
  const cfg = loadGameConfig();

  function makeSim(consumables: (string | null)[]): BattleSim {
    const init: BattleInit = {
      seed: 99,
      map: cfg.maps.get('a1_m1')!,
      mirrored: false,
      waves: [{ groups: [{ enemy: 'crawler', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 }] }],
      nodeType: 'battle',
      act: 1,
      floor: 0,
      coreHp: 30,
      maxCoreHp: 50,
      deck: ['arrow_tower', 'arrow_tower', 'fireball', 'fireball', 'sharpen'],
      consumables,
      hooks: [],
      phoenixAvailable: false,
    };
    return new BattleSim(cfg, init);
  }

  it('validates slots and target, consumes slot, and does NOT add spell charge', () => {
    const sim = makeSim(['pot_energy', 'pot_fire', 'pot_upgrade']);
    const state = sim.state as BattleState;
    state.energy = 2;
    state.charge = 2;

    // Invalid slot leaves state untouched
    const snap = cloneJson(sim.state);
    expect(sim.dispatch({ type: 'useConsumable', slot: 3 })).toEqual({ ok: false, error: 'INVALID_SLOT' });
    expect(sim.state).toEqual(snap);

    // Use pot_energy (slot 0) -> +4 energy, slot cleared, charge unchanged (still 2!)
    expect(sim.dispatch({ type: 'useConsumable', slot: 0 }).ok).toBe(true);
    expect(state.energy).toBe(6);
    expect(state.consumables[0]).toBeNull();
    expect(state.charge).toBe(2);

    // Reusing empty slot fails
    expect(sim.dispatch({ type: 'useConsumable', slot: 0 })).toEqual({ ok: false, error: 'INVALID_SLOT' });

    // Use pot_fire on enemy -> deals fire damage + 2 burn, charge still 2
    const enemy = createEnemy({
      uid: 50,
      def: cfg.enemies.get('crawler')!,
      config: cfg,
      map: sim.map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 3,
    });
    enemy.hp = 200;
    enemy.maxHp = 200;
    state.enemies.push(enemy);

    expect(
      sim.dispatch({ type: 'useConsumable', slot: 1, target: { kind: 'point', x: enemy.pos.x, y: enemy.pos.y } }).ok,
    ).toBe(true);
    expect(enemy.hp).toBeLessThan(200);
    expect(enemy.burn?.stacks).toBe(2);
    expect(state.charge).toBe(2);

    // Build tower and use pot_upgrade (slot 2)
    const arrowIdx = state.deck.hand.indexOf('arrow_tower');
    expect(sim.dispatch({ type: 'playCard', handIndex: arrowIdx, target: { kind: 'tile', col: 1, row: 1 } }).ok).toBe(true);
    const uid = state.towers[0]!.uid;
    expect(sim.dispatch({ type: 'useConsumable', slot: 2, target: { kind: 'tower', uid } }).ok).toBe(true);
    expect(state.towers[0]!.level).toBe(2);
    expect(state.consumables[2]).toBeNull();
  });
});
