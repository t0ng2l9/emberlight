import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleSim } from '../../src/core/sim/battleSim';
import type { BattleInit, BattleState } from '../../src/core/types';

function makeInit(deck: string[]): BattleInit {
  const cfg = loadGameConfig();
  return {
    seed: 123,
    map: cfg.maps.get('a1_m1')!,
    mirrored: false,
    waves: [
      { groups: [{ enemy: 'crawler', count: 6, intervalTicks: 40, delayTicks: 0, spawn: 0 }] },
      { groups: [{ enemy: 'wisp', count: 4, intervalTicks: 20, delayTicks: 0, spawn: 0 }] },
    ],
    nodeType: 'battle',
    act: 1,
    floor: 0,
    coreHp: 50,
    maxCoreHp: 50,
    deck,
    consumables: [null, null, null],
    hooks: [],
    phoenixAvailable: false,
  };
}

describe('CR-03 build/wave responsibility split & zero wave auto-draw', () => {
  const cfg = loadGameConfig();

  it('adds +1 wave deploy cost for tower/trap/barricade cards in wave phase while keeping spell/boost unchanged', () => {
    const sim = new BattleSim(
      cfg,
      makeInit(['arrow_tower', 'spike_trap', 'wood_barricade', 'fireball', 'sharpen']),
    );
    const st = sim.state as BattleState;
    st.deck.hand = ['arrow_tower', 'spike_trap', 'wood_barricade', 'fireball', 'sharpen'];

    // Build phase: base costs
    expect(sim.effectiveCardCost(0).energy).toBe(2); // arrow_tower
    expect(sim.effectiveCardCost(1).energy).toBe(1); // spike_trap
    expect(sim.effectiveCardCost(2).energy).toBe(1); // wood_barricade
    expect(sim.effectiveCardCost(3).energy).toBe(2); // fireball
    expect(sim.effectiveCardCost(4).energy).toBe(1); // sharpen

    // Start wave -> deploy cards cost +1, spells/boosts unchanged
    expect(sim.dispatch({ type: 'startWave' }).ok).toBe(true);
    expect(sim.state.phase).toBe('wave');
    expect(sim.effectiveCardCost(0).energy).toBe(3); // arrow_tower +1
    expect(sim.effectiveCardCost(1).energy).toBe(2); // spike_trap +1
    expect(sim.effectiveCardCost(2).energy).toBe(2); // wood_barricade +1
    expect(sim.effectiveCardCost(3).energy).toBe(2); // fireball unchanged
    expect(sim.effectiveCardCost(4).energy).toBe(1); // sharpen unchanged
  });

  it('disables automatic periodic wave card draws (waveDrawTicks === 0)', () => {
    expect(cfg.balance.battle.waveDrawTicks).toBe(0);
    expect(cfg.balance.battle.targetingTimeScale).toBe(0.25);

    const sim = new BattleSim(
      cfg,
      makeInit([
        'arrow_tower',
        'arrow_tower',
        'fireball',
        'fireball',
        'sharpen',
        'quick_draw',
        'spark_bolt',
      ]),
    );
    const st = sim.state as BattleState;
    st.deck.hand = ['fireball'];
    st.deck.drawPile = ['arrow_tower', 'sharpen', 'spark_bolt'];

    expect(sim.dispatch({ type: 'startWave' }).ok).toBe(true);
    let drawEvents = 0;
    for (let t = 0; t < 200; t++) {
      const evs = sim.step();
      drawEvents += evs.filter((e) => e.type === 'cardDrawn').length;
      if (sim.state.phase !== 'wave') break;
    }

    expect(drawEvents).toBe(0);
    expect(sim.state.deck.hand).toHaveLength(1);
  });
});
